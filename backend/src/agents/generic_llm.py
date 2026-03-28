import structlog
from langchain_core.messages import HumanMessage, SystemMessage
from src.models import ResearchState, ResearchStatus, PhaseConfig, ProviderConfig
from src.utils.providers import resolve_llm

logger = structlog.get_logger()


def _build_context(state: ResearchState) -> str:
    """Build a rich context string from current pipeline state."""
    lines = [f"RESEARCH QUERY: {state.query}\n"]

    # Sub-questions explored
    if state.sub_queries:
        lines.append("SUB-QUESTIONS RESEARCHED:")
        for sq in state.sub_queries:
            lines.append(f"  - {sq.question}")
        lines.append("")

    # Search results
    if state.all_results:
        lines.append("SEARCH RESULTS (top sources):")
        for r in state.all_results[:12]:
            lines.append(f"\n[{r.title}]({r.url})")
            lines.append(f"{r.content[:500]}...")
        lines.append("")

    # Outputs from previous LLM phases
    if state.phase_outputs:
        lines.append("PREVIOUS PHASE OUTPUTS:")
        for phase_id, output in state.phase_outputs.items():
            lines.append(f"\n--- {phase_id.upper()} ---\n{output}")
        lines.append("")

    return "\n".join(lines)


def make_llm_node(phase: PhaseConfig, is_final: bool = False):
    """
    Factory: returns a generic LLM agent node.

    The node receives full pipeline context and stores its output in
    state['phase_outputs'][phase.id]. If is_final=True, it also sets
    state['report'] (the field returned to the API consumer).
    """

    async def llm_node(state: dict) -> dict:
        research_state = ResearchState(**state)
        logger.info("llm_node.start", phase=phase.id)

        context = _build_context(research_state)
        request_provider_raw = research_state.metadata.get("provider")
        request_provider = ProviderConfig(**request_provider_raw) if request_provider_raw else None
        llm = resolve_llm(phase.provider, request_provider)
        logger.info("llm_node.llm", phase=phase.id, provider=getattr(llm, "_llm_type", type(llm).__name__))

        messages = [
            SystemMessage(content=phase.system_prompt),
            HumanMessage(content=context),
        ]

        response = await llm.ainvoke(messages)
        output = response.content

        updated_outputs = {**research_state.phase_outputs, phase.id: output}

        # Extract sources from search results for the final phase
        sources = research_state.sources
        if is_final and not sources:
            seen: set[str] = set()
            sources = []
            for r in research_state.all_results:
                if r.url not in seen and r.title and r.url:
                    seen.add(r.url)
                    sources.append({"title": r.title, "url": r.url})
            sources = sources[:15]

        logger.info("llm_node.done", phase=phase.id, is_final=is_final)

        return {
            **state,
            "phase_outputs": updated_outputs,
            "report": output if is_final else research_state.report,
            "sources": sources,
            "current_phase": phase.id,
            "status": ResearchStatus.DONE if is_final else ResearchStatus.RUNNING,
        }

    llm_node.__name__ = phase.id
    return llm_node
