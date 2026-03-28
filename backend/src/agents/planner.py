import json
import structlog
from langchain_core.messages import HumanMessage, SystemMessage
from src.models import ResearchState, SubQuery, ResearchStatus, PhaseConfig, ProviderConfig
from src.utils.providers import resolve_llm

logger = structlog.get_logger()


def make_planner_node(phase: PhaseConfig):
    """Factory: returns a planner node using the given phase config."""

    async def planner_node(state: dict) -> dict:
        research_state = ResearchState(**state)
        depth = research_state.metadata.get("depth", 3)

        logger.info("planner_node.start", query=research_state.query, depth=depth)

        system_prompt = phase.system_prompt.replace("{depth}", str(depth))
        request_provider_raw = research_state.metadata.get("provider")
        request_provider = ProviderConfig(**request_provider_raw) if request_provider_raw else None
        llm = resolve_llm(phase.provider, request_provider)
        logger.info("planner_node.llm", provider=getattr(llm, "_llm_type", type(llm).__name__))

        messages = [
            SystemMessage(content=system_prompt),
            HumanMessage(content=f"Research query: {research_state.query}"),
        ]

        response = await llm.ainvoke(messages)
        content = response.content.strip()

        # Strip markdown code blocks if present
        if content.startswith("```"):
            content = content.split("```")[1]
            if content.startswith("json"):
                content = content[4:]
            content = content.strip()

        questions: list[str] = json.loads(content)
        sub_queries = [SubQuery(question=q) for q in questions[:depth]]

        logger.info("planner_node.done", sub_queries_count=len(sub_queries))

        return {
            **state,
            "sub_queries": [sq.model_dump() for sq in sub_queries],
            "current_phase": phase.id,
            "status": ResearchStatus.RUNNING,
        }

    planner_node.__name__ = phase.id
    return planner_node
