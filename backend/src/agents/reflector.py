"""
Reflector agent — evaluates research quality and decides whether to loop back
for more searching or continue to the next phase.
"""

import json
import structlog
from langchain_core.messages import HumanMessage, SystemMessage
from src.models import ResearchState, ResearchStatus, PhaseConfig, ProviderConfig, SubQuery
from src.utils.providers import resolve_llm

logger = structlog.get_logger()

REFLECTOR_PROMPT = """\
You are a research quality evaluator. Review the research conducted so far and decide
whether it is comprehensive enough to write a high-quality report, or if there are
significant gaps that require additional searching.

Rules:
- Only request more research if there are CLEAR, IMPORTANT gaps
- Be conservative — most research is good enough after one round
- If requesting more, provide 2-3 specific, searchable follow-up questions
- Consider: are key aspects of the topic covered? Are there conflicting claims that need resolution?

Respond with ONLY valid JSON (no markdown, no explanation):
- If satisfied: {"satisfied": true}
- If gaps found: {"satisfied": false, "gaps": ["specific question 1", "specific question 2"]}"""


def make_reflector_node(phase: PhaseConfig):
    """
    Factory: returns a reflector node that evaluates research quality.

    Sets state["_reflector_route"] to "loop" or "continue", which the graph
    uses for conditional routing.
    """

    async def reflector_node(state: dict) -> dict:
        research_state = ResearchState(**state)
        iteration = research_state.iteration
        max_iterations = research_state.max_iterations

        logger.info("reflector_node.start", phase=phase.id, iteration=iteration, max_iterations=max_iterations)

        # Auto-satisfy if we've hit the iteration limit
        if iteration >= max_iterations:
            logger.info("reflector_node.max_iterations", iteration=iteration)
            return {
                **state,
                "_reflector_route": "continue",
                "current_phase": phase.id,
                "status": ResearchStatus.RUNNING,
            }

        # Build context for the reflector
        context_lines = [f"RESEARCH QUERY: {research_state.query}\n"]
        if research_state.sub_queries:
            context_lines.append("SUB-QUESTIONS RESEARCHED:")
            for sq in research_state.sub_queries:
                context_lines.append(f"  - {sq.question} ({len(sq.results)} results)")
            context_lines.append("")
        context_lines.append(f"TOTAL SEARCH RESULTS: {len(research_state.all_results)}")
        if research_state.phase_outputs:
            context_lines.append("\nANALYSIS SO FAR:")
            for pid, output in research_state.phase_outputs.items():
                context_lines.append(f"\n--- {pid.upper()} ---\n{output[:1000]}")
        context_lines.append(f"\nITERATION: {iteration + 1} of {max_iterations}")

        context = "\n".join(context_lines)

        request_provider_raw = research_state.metadata.get("provider")
        request_provider = ProviderConfig(**request_provider_raw) if request_provider_raw else None
        llm = resolve_llm(phase.provider, request_provider)

        messages = [
            SystemMessage(content=phase.system_prompt or REFLECTOR_PROMPT),
            HumanMessage(content=context),
        ]

        response = await llm.ainvoke(messages)
        raw = response.content.strip()

        # Strip markdown code blocks if present
        if raw.startswith("```"):
            raw = raw.split("\n", 1)[-1].rsplit("```", 1)[0].strip()

        try:
            decision = json.loads(raw)
        except json.JSONDecodeError:
            logger.warning("reflector_node.json_parse_error", raw=raw[:200])
            decision = {"satisfied": True}

        satisfied = decision.get("satisfied", True)
        gaps = decision.get("gaps", [])

        if satisfied or not gaps:
            logger.info("reflector_node.satisfied")
            return {
                **state,
                "_reflector_route": "continue",
                "current_phase": phase.id,
                "status": ResearchStatus.RUNNING,
            }

        # Not satisfied — prepare new sub-queries and loop back to searcher
        new_sub_queries = [SubQuery(question=q) for q in gaps[:3]]
        logger.info("reflector_node.loop", new_queries=len(new_sub_queries))

        return {
            **state,
            "_reflector_route": "loop",
            "sub_queries": [sq.model_dump() for sq in new_sub_queries],
            "iteration": iteration + 1,
            "current_phase": phase.id,
            "status": ResearchStatus.RUNNING,
        }

    reflector_node.__name__ = phase.id
    return reflector_node
