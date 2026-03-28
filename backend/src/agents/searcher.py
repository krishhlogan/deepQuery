import asyncio
import structlog
from src.models import ResearchState, SubQuery, SearchResult, ResearchStatus, PhaseConfig
from src.utils.config import settings

logger = structlog.get_logger()


def _resolve_search_provider(state_provider: str | None) -> str:
    """
    Resolve which search backend to use.
    Priority: phase/request override -> config -> auto-detect from available keys.
    """
    provider = state_provider or settings.search_provider
    if provider == "auto":
        return "tavily" if settings.tavily_api_key else "duckduckgo"
    return provider


# -- Tavily -------------------------------------------------------------------

async def _search_tavily(questions: list[SubQuery], api_key: str | None = None) -> list[SubQuery]:
    from tavily import AsyncTavilyClient
    client = AsyncTavilyClient(api_key=api_key or settings.tavily_api_key)

    async def _one(sq: SubQuery) -> SubQuery:
        try:
            response = await client.search(
                query=sq.question,
                search_depth="advanced",
                max_results=5,
                include_raw_content=False,
            )
            results = [
                SearchResult(
                    title=r.get("title", ""),
                    url=r.get("url", ""),
                    content=r.get("content", ""),
                    score=r.get("score", 0.0),
                )
                for r in response.get("results", [])
            ]
            return SubQuery(question=sq.question, results=results)
        except Exception as e:
            logger.error("searcher.tavily_error", question=sq.question, error=str(e))
            return sq

    return list(await asyncio.gather(*[_one(sq) for sq in questions]))


# -- DuckDuckGo ---------------------------------------------------------------

async def _search_duckduckgo(questions: list[SubQuery]) -> list[SubQuery]:
    from ddgs import DDGS

    def _one_sync(sq: SubQuery) -> SubQuery:
        try:
            with DDGS() as ddgs:
                raw = list(ddgs.text(sq.question, max_results=5))
            results = [
                SearchResult(
                    title=r.get("title", ""),
                    url=r.get("href", ""),
                    content=r.get("body", ""),
                    score=0.5,
                )
                for r in raw
            ]
            return SubQuery(question=sq.question, results=results)
        except Exception as e:
            logger.error("searcher.ddg_error", question=sq.question, error=str(e))
            return sq

    loop = asyncio.get_event_loop()
    tasks = [loop.run_in_executor(None, _one_sync, sq) for sq in questions]
    return list(await asyncio.gather(*tasks))


# -- Arxiv ---------------------------------------------------------------------

async def _search_arxiv(questions: list[SubQuery]) -> list[SubQuery]:
    import arxiv

    def _one_sync(sq: SubQuery) -> SubQuery:
        try:
            client = arxiv.Client()
            search = arxiv.Search(query=sq.question, max_results=5, sort_by=arxiv.SortCriterion.Relevance)
            results = [
                SearchResult(
                    title=paper.title,
                    url=paper.entry_id,
                    content=paper.summary[:500],
                    score=0.7,
                )
                for paper in client.results(search)
            ]
            return SubQuery(question=sq.question, results=results)
        except Exception as e:
            logger.error("searcher.arxiv_error", question=sq.question, error=str(e))
            return sq

    loop = asyncio.get_event_loop()
    tasks = [loop.run_in_executor(None, _one_sync, sq) for sq in questions]
    return list(await asyncio.gather(*tasks))


# -- Wikipedia -----------------------------------------------------------------

async def _search_wikipedia(questions: list[SubQuery]) -> list[SubQuery]:
    import urllib.request
    import json as _json

    def _one_sync(sq: SubQuery) -> SubQuery:
        try:
            # Use Wikipedia's public search API (no key required)
            query_encoded = urllib.parse.quote(sq.question)
            url = f"https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch={query_encoded}&srlimit=5&format=json"
            req = urllib.request.Request(url, headers={"User-Agent": "DeepQuery/0.1"})
            with urllib.request.urlopen(req, timeout=10) as resp:
                data = _json.loads(resp.read())
            results = [
                SearchResult(
                    title=r["title"],
                    url=f"https://en.wikipedia.org/wiki/{urllib.parse.quote(r['title'].replace(' ', '_'))}",
                    content=r.get("snippet", "").replace("<span class=\"searchmatch\">", "").replace("</span>", ""),
                    score=0.6,
                )
                for r in data.get("query", {}).get("search", [])
            ]
            return SubQuery(question=sq.question, results=results)
        except Exception as e:
            logger.error("searcher.wikipedia_error", question=sq.question, error=str(e))
            return sq

    loop = asyncio.get_event_loop()
    tasks = [loop.run_in_executor(None, _one_sync, sq) for sq in questions]
    return list(await asyncio.gather(*tasks))


# -- SearXNG -------------------------------------------------------------------

async def _search_searxng(questions: list[SubQuery]) -> list[SubQuery]:
    import httpx

    base_url = settings.searxng_url.rstrip("/") if settings.searxng_url else "http://localhost:8080"

    async def _one(sq: SubQuery) -> SubQuery:
        try:
            async with httpx.AsyncClient(timeout=10.0) as client:
                resp = await client.get(
                    f"{base_url}/search",
                    params={"q": sq.question, "format": "json", "categories": "general", "engines": "google,bing,duckduckgo"},
                )
                resp.raise_for_status()
                data = resp.json()
            results = [
                SearchResult(
                    title=r.get("title", ""),
                    url=r.get("url", ""),
                    content=r.get("content", ""),
                    score=r.get("score", 0.5),
                )
                for r in data.get("results", [])[:5]
            ]
            return SubQuery(question=sq.question, results=results)
        except Exception as e:
            logger.error("searcher.searxng_error", question=sq.question, error=str(e))
            return sq

    return list(await asyncio.gather(*[_one(sq) for sq in questions]))


# -- Node factory --------------------------------------------------------------

def make_searcher_node(phase: PhaseConfig):

    async def searcher_node(state: dict) -> dict:
        research_state = ResearchState(**state)
        sub_queries = research_state.sub_queries or [SubQuery(question=research_state.query)]

        search_provider_override = research_state.metadata.get("search_provider")
        provider = _resolve_search_provider(search_provider_override)

        search_api_key = research_state.metadata.get("search_api_key")
        logger.info("searcher_node.start", provider=provider, sub_queries_count=len(sub_queries))

        if provider == "tavily":
            completed = await _search_tavily(sub_queries, api_key=search_api_key)
        elif provider == "arxiv":
            completed = await _search_arxiv(sub_queries)
        elif provider == "wikipedia":
            completed = await _search_wikipedia(sub_queries)
        elif provider == "searxng":
            completed = await _search_searxng(sub_queries)
        else:
            completed = await _search_duckduckgo(sub_queries)

        # Merge & deduplicate
        seen_urls: set[str] = set()
        all_results: list[SearchResult] = list(research_state.all_results)  # keep previous results
        for u in all_results:
            seen_urls.add(u.url)
        for sq in completed:
            for result in sq.results:
                if result.url not in seen_urls:
                    seen_urls.add(result.url)
                    all_results.append(result)

        all_results.sort(key=lambda r: r.score, reverse=True)
        logger.info("searcher_node.done", provider=provider, total_results=len(all_results))

        return {
            **state,
            "sub_queries": [sq.model_dump() for sq in completed],
            "all_results": [r.model_dump() for r in all_results],
            "current_phase": phase.id,
            "status": ResearchStatus.RUNNING,
        }

    searcher_node.__name__ = phase.id
    return searcher_node
