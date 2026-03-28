from pydantic import BaseModel, Field


class ProviderConfig(BaseModel):
    provider: str = Field(..., description="Provider ID: anthropic | openai | gemini | ollama | lmstudio | groq")
    model: str = Field(..., description="Model name for the selected provider")
    base_url: str | None = Field(default=None, description="Custom base URL (for ollama, lmstudio, or openai-compat)")
    api_key: str | None = Field(default=None, description="Optional API key override (never stored server-side)")


class ProviderInfo(BaseModel):
    id: str
    name: str
    local: bool
    requires_api_key: bool
    configured: bool
    models: list[str]
    default_model: str
    base_url: str | None = None
