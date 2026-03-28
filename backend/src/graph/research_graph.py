import structlog
from langgraph.graph import StateGraph, END
from src.models import PhaseConfig, PhaseType, PipelineConfig
from src.agents import make_planner_node, make_searcher_node, make_llm_node, make_reflector_node
from src.utils.defaults import DEFAULT_PIPELINE

logger = structlog.get_logger()


def build_graph(pipeline: PipelineConfig):
    """
    Dynamically compile a LangGraph pipeline from a PipelineConfig.

    Only enabled phases are included. The last LLM phase is marked as
    final so it sets state['report'] and status=DONE.

    REFLECTOR phases get conditional edges: they route to the first
    SEARCHER phase (for looping) or continue to the next phase.
    """
    active = [p for p in pipeline.phases if p.enabled]
    if not active:
        raise ValueError("Pipeline must have at least one enabled phase.")

    # Identify the last LLM phase (produces the final report)
    last_llm_id = None
    for phase in reversed(active):
        if phase.type in (PhaseType.LLM, PhaseType.PLANNER):
            last_llm_id = phase.id
            break

    # Find the first searcher (target for reflection loops)
    searcher_id = None
    for phase in active:
        if phase.type == PhaseType.SEARCHER:
            searcher_id = phase.id
            break

    graph = StateGraph(dict)

    for phase in active:
        node_fn = _make_node(phase, is_final=(phase.id == last_llm_id))
        graph.add_node(phase.id, node_fn)

    # Wire phases — linear edges for normal phases, conditional for reflectors
    graph.set_entry_point(active[0].id)

    for i in range(len(active) - 1):
        current = active[i]
        next_id = active[i + 1].id

        if current.type == PhaseType.REFLECTOR and searcher_id:
            # Conditional edge: loop back to searcher or continue
            graph.add_conditional_edges(
                current.id,
                _reflector_router,
                {"loop": searcher_id, "continue": next_id},
            )
        else:
            graph.add_edge(current.id, next_id)

    # Last phase → END
    last = active[-1]
    if last.type == PhaseType.REFLECTOR and searcher_id:
        graph.add_conditional_edges(
            last.id,
            _reflector_router,
            {"loop": searcher_id, "continue": END},
        )
    else:
        graph.add_edge(last.id, END)

    logger.info(
        "graph.compiled",
        phases=[p.id for p in active],
        final_phase=last_llm_id,
        has_reflection_loop=any(p.type == PhaseType.REFLECTOR for p in active),
    )
    return graph.compile()


def _reflector_router(state: dict) -> str:
    """Route based on reflector decision."""
    return state.get("_reflector_route", "continue")


def _make_node(phase: PhaseConfig, is_final: bool):
    if phase.type == PhaseType.PLANNER:
        return make_planner_node(phase)
    if phase.type == PhaseType.SEARCHER:
        return make_searcher_node(phase)
    if phase.type == PhaseType.REFLECTOR:
        return make_reflector_node(phase)
    return make_llm_node(phase, is_final=is_final)


# Default compiled graph (used when no custom pipeline is provided)
default_graph = build_graph(DEFAULT_PIPELINE)
