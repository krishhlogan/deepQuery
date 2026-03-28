import json
import pytest
from unittest.mock import AsyncMock, patch, MagicMock
from src.agents.planner import make_planner_node
from src.models import ResearchStatus, PhaseConfig, PhaseType
from src.utils.defaults import PLANNER_PROMPT


@pytest.fixture
def planner_phase():
    return PhaseConfig(id="planner", name="Planner", type=PhaseType.PLANNER, system_prompt=PLANNER_PROMPT)


@pytest.fixture
def base_state():
    return {
        "query": "What is the impact of AI on software development in 2025?",
        "pipeline": [],
        "sub_queries": [],
        "all_results": [],
        "phase_outputs": {},
        "report": "",
        "sources": [],
        "current_phase": "",
        "status": ResearchStatus.PLANNING,
        "error": None,
        "metadata": {"depth": 3},
    }


def _mock_llm(questions: list[str]) -> MagicMock:
    response = MagicMock()
    response.content = json.dumps(questions)
    llm = MagicMock()
    llm.ainvoke = AsyncMock(return_value=response)
    return llm


@pytest.mark.asyncio
async def test_planner_creates_sub_queries(planner_phase, base_state):
    mock_questions = [
        "How has AI changed software development workflows?",
        "What are the most popular AI coding tools in 2025?",
        "What are the risks of AI in software development?",
    ]
    with patch("src.agents.planner.resolve_llm", return_value=_mock_llm(mock_questions)):
        node = make_planner_node(planner_phase)
        result = await node(base_state)

    assert len(result["sub_queries"]) == 3
    assert result["status"] == ResearchStatus.RUNNING
    assert result["sub_queries"][0]["question"] == mock_questions[0]


@pytest.mark.asyncio
async def test_planner_respects_depth(planner_phase, base_state):
    base_state["metadata"]["depth"] = 2
    with patch("src.agents.planner.resolve_llm", return_value=_mock_llm(["Q1", "Q2", "Q3", "Q4"])):
        node = make_planner_node(planner_phase)
        result = await node(base_state)

    assert len(result["sub_queries"]) == 2


@pytest.mark.asyncio
async def test_planner_strips_markdown_codeblock(planner_phase, base_state):
    response = MagicMock()
    response.content = '```json\n["Question 1", "Question 2", "Question 3"]\n```'
    llm = MagicMock()
    llm.ainvoke = AsyncMock(return_value=response)

    with patch("src.agents.planner.resolve_llm", return_value=llm):
        node = make_planner_node(planner_phase)
        result = await node(base_state)

    assert len(result["sub_queries"]) == 3


@pytest.mark.asyncio
async def test_planner_uses_phase_provider_over_request(planner_phase, base_state):
    """Phase-level provider takes priority over request-level provider."""
    from src.models import ProviderConfig
    planner_phase_with_provider = planner_phase.model_copy(
        update={"provider": ProviderConfig(provider="groq", model="llama-3.3-70b-versatile")}
    )
    base_state["metadata"]["provider"] = {"provider": "anthropic", "model": "claude-sonnet-4-6"}

    captured = {}

    def capture_resolve(phase_provider, request_provider):
        captured["phase"] = phase_provider
        captured["request"] = request_provider
        return _mock_llm(["Q1", "Q2", "Q3"])

    with patch("src.agents.planner.resolve_llm", side_effect=capture_resolve):
        node = make_planner_node(planner_phase_with_provider)
        await node(base_state)

    assert captured["phase"].provider == "groq"
    assert captured["request"].provider == "anthropic"
