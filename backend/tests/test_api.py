import pytest
from httpx import AsyncClient, ASGITransport
from unittest.mock import patch, AsyncMock, MagicMock
from src.main import app
from src.models import ResearchStatus


@pytest.fixture
def mock_final_state():
    return {
        "query": "Test query about AI agents",
        "pipeline": [],
        "sub_queries": [{"question": "Sub Q1", "results": []}, {"question": "Sub Q2", "results": []}],
        "all_results": [],
        "phase_outputs": {"analyst": "Mock analysis", "writer": "# Mock Report\n\nTest."},
        "report": "# Mock Report\n\nThis is a test report.",
        "sources": [{"title": "Source 1", "url": "https://example.com"}],
        "current_phase": "writer",
        "status": ResearchStatus.DONE,
        "error": None,
        "metadata": {"depth": 2},
    }


@pytest.fixture
def mock_graph(mock_final_state):
    g = MagicMock()
    g.ainvoke = AsyncMock(return_value=mock_final_state)
    return g


@pytest.mark.asyncio
async def test_health_endpoint():
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        response = await client.get("/api/v1/health")
    assert response.status_code == 200
    assert response.json()["status"] == "ok"


@pytest.mark.asyncio
async def test_research_endpoint_default_pipeline(mock_graph):
    # No custom pipeline → uses default_graph; patch it directly
    with patch("src.api.routes.default_graph", mock_graph):
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            response = await client.post(
                "/api/v1/research",
                json={"query": "What is the impact of AI on software development?", "depth": 2},
            )

    assert response.status_code == 200
    data = response.json()
    assert "report" in data
    assert "sources" in data
    assert "phase_outputs" in data


@pytest.mark.asyncio
async def test_research_query_too_short():
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        response = await client.post(
            "/api/v1/research",
            json={"query": "short", "depth": 2},
        )
    assert response.status_code == 422


@pytest.mark.asyncio
async def test_default_pipeline_endpoint():
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        response = await client.get("/api/v1/pipeline/default")
    assert response.status_code == 200
    data = response.json()
    assert "phases" in data
    phase_ids = [p["id"] for p in data["phases"]]
    assert "planner" in phase_ids
    assert "searcher" in phase_ids


@pytest.mark.asyncio
async def test_research_with_custom_pipeline(mock_graph):
    custom_pipeline = {
        "phases": [
            {"id": "planner", "name": "Planner", "type": "planner", "enabled": True,
             "system_prompt": "Break into {depth} questions. Return JSON array."},
            {"id": "searcher", "name": "Search", "type": "searcher", "enabled": True, "system_prompt": ""},
            {"id": "writer", "name": "Writer", "type": "llm", "enabled": True,
             "system_prompt": "Write a report."},
        ]
    }

    # Custom pipeline → build_graph is called; patch it
    with patch("src.api.routes.build_graph", return_value=mock_graph):
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            response = await client.post(
                "/api/v1/research",
                json={
                    "query": "What is the impact of AI on software development?",
                    "depth": 2,
                    "pipeline": custom_pipeline,
                },
            )

    assert response.status_code == 200


@pytest.mark.asyncio
async def test_providers_endpoint():
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        response = await client.get("/api/v1/providers")
    assert response.status_code == 200
    data = response.json()
    assert "providers" in data
    provider_ids = [p["id"] for p in data["providers"]]
    assert "anthropic" in provider_ids
    assert "ollama" in provider_ids
    assert "gemini" in provider_ids
