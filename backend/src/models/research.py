from enum import Enum
from typing import Any
from pydantic import BaseModel, Field
from .providers import ProviderConfig


class ResearchStatus(str, Enum):
    PLANNING = "planning"
    SEARCHING = "searching"
    RUNNING = "running"
    DONE = "done"
    ERROR = "error"


class PhaseType(str, Enum):
    PLANNER = "planner"      # LLM → structured JSON output (sub-questions)
    SEARCHER = "searcher"    # Web search, no LLM
    LLM = "llm"              # Generic LLM phase with custom system prompt
    REFLECTOR = "reflector"  # LLM evaluates gaps → loops back to searcher or continues


class PhaseConfig(BaseModel):
    id: str = Field(..., description="Unique identifier for this phase")
    name: str = Field(..., description="Display name shown in the UI")
    type: PhaseType
    enabled: bool = True
    system_prompt: str = Field(default="", description="System prompt for LLM phases")
    provider: ProviderConfig | None = Field(
        default=None,
        description="Phase-level provider override. Falls back to request-level provider, then server default.",
    )


class PipelineConfig(BaseModel):
    phases: list[PhaseConfig] = Field(..., min_length=1)


class SearchResult(BaseModel):
    title: str
    url: str
    content: str
    score: float = 0.0


class SubQuery(BaseModel):
    question: str
    results: list[SearchResult] = Field(default_factory=list)


class ResearchState(BaseModel):
    """LangGraph state schema for the research pipeline."""
    query: str
    pipeline: list[dict] = Field(default_factory=list)   # serialized PipelineConfig phases
    sub_queries: list[SubQuery] = Field(default_factory=list)
    all_results: list[SearchResult] = Field(default_factory=list)
    phase_outputs: dict[str, str] = Field(default_factory=dict)  # phase_id → output text
    report: str = ""
    sources: list[dict[str, str]] = Field(default_factory=list)
    current_phase: str = ""
    status: ResearchStatus = ResearchStatus.PLANNING
    error: str | None = None
    metadata: dict[str, Any] = Field(default_factory=dict)
    iteration: int = 0
    max_iterations: int = 1


class ResearchRequest(BaseModel):
    query: str = Field(..., min_length=10, max_length=500, description="Research query")
    depth: int = Field(default=3, ge=1, le=5, description="Number of sub-questions to explore")
    pipeline: PipelineConfig | None = Field(default=None, description="Custom pipeline config; uses default if omitted")
    provider: ProviderConfig | None = Field(default=None, description="LLM provider override; uses server default if omitted")
    search_provider: str | None = Field(default=None, description="Search backend: 'tavily' | 'duckduckgo' | 'arxiv' | 'wikipedia' | 'searxng' | 'auto'")
    search_api_key: str | None = Field(default=None, description="User-supplied Tavily API key (overrides server key)")
    max_iterations: int = Field(default=1, ge=1, le=3, description="Max iterative deepening rounds (requires reflector phase)")


class StreamEvent(BaseModel):
    event: str
    data: Any
