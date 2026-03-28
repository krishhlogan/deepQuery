import json
import time
import asyncio
import structlog
from fastapi import APIRouter, HTTPException
from fastapi.responses import StreamingResponse, Response
from src.models import ResearchRequest, ResearchState, ResearchStatus, PipelineConfig
from src.graph import build_graph, default_graph
from src.utils.defaults import DEFAULT_PIPELINE
from src.utils.providers import get_all_providers, fetch_ollama_models, fetch_lmstudio_models
from src.db import save_research, list_research, get_research, delete_research

logger = structlog.get_logger()
router = APIRouter(prefix="/api/v1", tags=["research"])


def _resolve_graph_and_pipeline(request: ResearchRequest):
    if request.pipeline:
        return build_graph(request.pipeline), request.pipeline
    return default_graph, DEFAULT_PIPELINE


def _build_initial_state(request: ResearchRequest, pipeline: PipelineConfig) -> dict:
    metadata: dict = {"depth": request.depth}
    if request.provider:
        metadata["provider"] = request.provider.model_dump()
    if request.search_provider:
        metadata["search_provider"] = request.search_provider
    if request.search_api_key:
        metadata["search_api_key"] = request.search_api_key
    return ResearchState(
        query=request.query,
        pipeline=[p.model_dump() for p in pipeline.phases if p.enabled],
        metadata=metadata,
        max_iterations=request.max_iterations,
    ).model_dump()


def _extract_token(chunk) -> str:
    """Pull plain text out of an LLM stream chunk regardless of provider format."""
    c = chunk.content
    if isinstance(c, str):
        return c
    if isinstance(c, list):
        return "".join(item.get("text", "") if isinstance(item, dict) else "" for item in c)
    return ""


async def _stream_research(request: ResearchRequest, pipeline: PipelineConfig, graph):
    active_phases = [p for p in pipeline.phases if p.enabled]
    phase_names = {p.id: p.name for p in active_phases}
    initial_state = _build_initial_state(request, pipeline)

    start_time = time.time()
    phase_start: dict[str, float] = {}
    final_state: dict | None = None

    try:
        async for event in graph.astream_events(initial_state, version="v2"):
            kind = event["event"]
            meta = event.get("metadata", {})
            node_id: str = meta.get("langgraph_node", "")

            # Track phase start times
            if kind == "on_chain_start" and event.get("name") == node_id and node_id in phase_names:
                phase_start[node_id] = time.time()

            # -- LLM token streaming ----------------------------------------
            if kind == "on_chat_model_stream" and node_id in phase_names:
                token = _extract_token(event["data"]["chunk"])
                if token:
                    yield f"data: {json.dumps({'type': 'token', 'phase_id': node_id, 'token': token})}\n\n"
                    await asyncio.sleep(0)

            # -- Node completion --------------------------------------------
            elif kind == "on_chain_end" and event.get("name") == node_id and node_id in phase_names:
                output = event["data"].get("output", {})
                if not isinstance(output, dict):
                    continue
                try:
                    state = ResearchState(**output)
                except Exception:
                    continue

                duration_ms = int((time.time() - phase_start.get(node_id, start_time)) * 1000)

                payload: dict = {
                    "type": "progress",
                    "phase_id": node_id,
                    "phase_name": phase_names[node_id],
                    "status": state.status,
                    "message": f"{phase_names[node_id]} complete.",
                    "duration_ms": duration_ms,
                    "iteration": state.iteration,
                }

                if state.sub_queries and node_id != "searcher":
                    payload["sub_queries"] = [sq.question for sq in state.sub_queries]

                if state.status == ResearchStatus.DONE:
                    payload["type"] = "result"
                    payload["report"] = state.report
                    payload["sources"] = state.sources
                    payload["phase_outputs"] = state.phase_outputs
                    final_state = output

                yield f"data: {json.dumps(payload)}\n\n"
                await asyncio.sleep(0)

    except Exception as e:
        logger.error("stream.error", error=str(e))
        friendly = _friendly_error(e)
        yield f"data: {json.dumps({'type': 'error', 'message': friendly})}\n\n"
        return

    # Auto-save to history
    total_ms = int((time.time() - start_time) * 1000)
    if final_state:
        try:
            fs = ResearchState(**final_state)
            record_id = await save_research(
                query=fs.query,
                report=fs.report,
                sources=fs.sources,
                sub_queries=[sq.question for sq in fs.sub_queries],
                phase_outputs=fs.phase_outputs,
                provider=request.provider.provider if request.provider else "",
                search_provider=request.search_provider or "auto",
                depth=request.depth,
                duration_ms=total_ms,
            )
            yield f"data: {json.dumps({'type': 'saved', 'id': record_id})}\n\n"
        except Exception as e:
            logger.warning("stream.save_error", error=str(e))

    yield f"data: {json.dumps({'type': 'done', 'duration_ms': total_ms})}\n\n"


def _friendly_error(exc: Exception) -> str:
    msg = str(exc)
    if "Connection error" in msg or "ConnectError" in msg or "All connection attempts failed" in msg:
        return (
            "Could not connect to the local model server. "
            "Make sure Ollama or LM Studio is running on your host machine. "
            "If using Docker, set OLLAMA_HOST=host.docker.internal in your .env file."
        )
    if "authentication" in msg.lower() or "api_key" in msg.lower() or "401" in msg:
        return "Invalid or missing API key. Check your provider credentials."
    if "model" in msg.lower() and "not found" in msg.lower():
        return f"Model not found: {msg}"
    return f"Research failed: {msg}"


# -- Research endpoints --------------------------------------------------------

@router.post("/research/stream")
async def research_stream(request: ResearchRequest):
    """Stream research results as Server-Sent Events."""
    logger.info("research_stream.start", query=request.query, provider=request.provider and request.provider.provider)
    graph, pipeline = _resolve_graph_and_pipeline(request)
    return StreamingResponse(
        _stream_research(request, pipeline, graph),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )


@router.post("/research")
async def research(request: ResearchRequest):
    """Run full research pipeline, return complete result."""
    logger.info("research.start", query=request.query)
    graph, pipeline = _resolve_graph_and_pipeline(request)
    initial_state = _build_initial_state(request, pipeline)

    try:
        final_raw = await graph.ainvoke(initial_state)
        final = ResearchState(**final_raw)
    except Exception as e:
        logger.error("research.error", error=str(e))
        raise HTTPException(status_code=500, detail=str(e))

    if final.error:
        raise HTTPException(status_code=500, detail=final.error)

    return {
        "query": final.query,
        "report": final.report,
        "sources": final.sources,
        "sub_queries": [sq.question for sq in final.sub_queries],
        "phase_outputs": final.phase_outputs,
    }


# -- Research history ----------------------------------------------------------

@router.get("/research/history")
async def research_history(limit: int = 50, offset: int = 0):
    """List past research results (newest first)."""
    records = await list_research(limit=limit, offset=offset)
    return {"records": records}


@router.get("/research/{record_id}")
async def get_research_record(record_id: str):
    """Get a single past research result by ID."""
    record = await get_research(record_id)
    if not record:
        raise HTTPException(status_code=404, detail="Research record not found")
    return record


@router.delete("/research/{record_id}")
async def delete_research_record(record_id: str):
    """Delete a research record."""
    deleted = await delete_research(record_id)
    if not deleted:
        raise HTTPException(status_code=404, detail="Research record not found")
    return {"deleted": True}


@router.get("/research/{record_id}/export")
async def export_research(record_id: str, format: str = "md"):
    """Export a research report as Markdown or HTML."""
    record = await get_research(record_id)
    if not record:
        raise HTTPException(status_code=404, detail="Research record not found")

    report_md = record["report"]

    if format == "html":
        import markdown
        html_body = markdown.markdown(report_md, extensions=["tables", "fenced_code"])
        html = f"""<!DOCTYPE html>
<html><head><meta charset="utf-8"><title>DeepQuery Report</title>
<style>
body {{ font-family: system-ui, sans-serif; max-width: 800px; margin: 2rem auto; padding: 0 1rem; line-height: 1.6; }}
h1 {{ border-bottom: 2px solid #4f46e5; padding-bottom: 0.5rem; }}
h2 {{ color: #4f46e5; margin-top: 2rem; }}
a {{ color: #4f46e5; }}
blockquote {{ border-left: 3px solid #d1d5db; padding-left: 1rem; color: #6b7280; }}
code {{ background: #f3f4f6; padding: 0.2rem 0.4rem; border-radius: 3px; }}
</style></head><body>{html_body}</body></html>"""
        return Response(content=html, media_type="text/html",
                        headers={"Content-Disposition": f'attachment; filename="deepquery-report-{record_id}.html"'})

    # Default: Markdown
    return Response(content=report_md, media_type="text/markdown",
                    headers={"Content-Disposition": f'attachment; filename="deepquery-report-{record_id}.md"'})


# -- Pipeline endpoints -------------------------------------------------------

@router.get("/pipeline/default")
async def get_default_pipeline():
    return DEFAULT_PIPELINE.model_dump()


# -- Provider endpoints --------------------------------------------------------

@router.get("/providers")
async def list_providers():
    """Return all supported providers with availability and model lists."""
    providers = await get_all_providers()
    return {"providers": [p.model_dump() for p in providers]}


@router.get("/providers/ollama/models")
async def ollama_models(base_url: str = "http://localhost:11434"):
    """Live-fetch models from a running Ollama instance."""
    models = await fetch_ollama_models(base_url)
    return {"models": models, "connected": len(models) > 0}


@router.get("/providers/lmstudio/models")
async def lmstudio_models(base_url: str = "http://localhost:1234/v1"):
    """Live-fetch models from a running LM Studio instance."""
    models = await fetch_lmstudio_models(base_url)
    return {"models": models, "connected": len(models) > 0}


# -- Search provider info -----------------------------------------------------

@router.get("/search-providers")
async def list_search_providers():
    """Return available search providers and which one is active."""
    from src.agents.searcher import _resolve_search_provider
    from src.utils.config import settings as _settings
    active = _resolve_search_provider(None)
    return {
        "active": active,
        "providers": [
            {
                "id": "auto",
                "name": "Auto (recommended)",
                "description": "Uses Tavily if configured, otherwise DuckDuckGo",
                "requires_key": False,
            },
            {
                "id": "tavily",
                "name": "Tavily",
                "description": "High-quality AI-optimized search. Free tier at tavily.com",
                "requires_key": True,
                "configured": bool(_settings.tavily_api_key),
            },
            {
                "id": "duckduckgo",
                "name": "DuckDuckGo",
                "description": "Free web search, no API key required",
                "requires_key": False,
                "configured": True,
            },
            {
                "id": "arxiv",
                "name": "Arxiv",
                "description": "Academic papers and preprints. Free, no key required",
                "requires_key": False,
                "configured": True,
            },
            {
                "id": "wikipedia",
                "name": "Wikipedia",
                "description": "Encyclopedia articles. Free, no key required",
                "requires_key": False,
                "configured": True,
            },
            {
                "id": "searxng",
                "name": "SearXNG",
                "description": "Self-hosted meta-search engine (aggregates Google, Bing, DDG)",
                "requires_key": False,
                "configured": bool(_settings.searxng_url),
            },
        ],
    }


# -- Health --------------------------------------------------------------------

@router.get("/health")
async def health():
    return {"status": "ok", "service": "deepquery"}
