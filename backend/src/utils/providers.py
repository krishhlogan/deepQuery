"""
Provider factory and registry.

Supported providers:
  anthropic  — Anthropic Claude (cloud)
  openai     — OpenAI GPT (cloud)
  gemini     — Google Gemini (cloud)
  groq       — Groq inference API (cloud, fast open models)
  ollama     — Ollama (local, http://localhost:11434)
  lmstudio   — LM Studio (local, OpenAI-compat, http://localhost:1234/v1)
"""

import httpx
import structlog
from langchain_core.language_models.chat_models import BaseChatModel
from src.models.providers import ProviderConfig, ProviderInfo

logger = structlog.get_logger()

# ── Known model lists ─────────────────────────────────────────────────────────

ANTHROPIC_MODELS = [
    "claude-sonnet-4-6",
    "claude-opus-4-6",
    "claude-haiku-4-5-20251001",
    "claude-3-5-sonnet-20241022",
    "claude-3-5-haiku-20241022",
]

OPENAI_MODELS = [
    "gpt-4o",
    "gpt-4o-mini",
    "gpt-4-turbo",
    "o1-preview",
    "o1-mini",
]

GEMINI_MODELS = [
    "gemini-1.5-pro",
    "gemini-1.5-flash",
    "gemini-1.5-flash-8b",
    "gemini-2.0-flash",
]

GROQ_MODELS = [
    "llama-3.3-70b-versatile",
    "llama-3.1-8b-instant",
    "mixtral-8x7b-32768",
    "gemma2-9b-it",
    "llama3-groq-70b-8192-tool-use-preview",
]

OLLAMA_DEFAULT_MODELS = [
    "llama3.2",
    "llama3.1",
    "mistral",
    "phi3",
    "gemma2",
    "qwen2.5",
    "deepseek-r1",
    "codellama",
]

LMSTUDIO_DEFAULT_MODELS = [
    "local-model",
    "lmstudio-community/Meta-Llama-3.1-8B-Instruct-GGUF",
    "lmstudio-community/Mistral-7B-Instruct-v0.3-GGUF",
]


# ── LLM resolution ───────────────────────────────────────────────────────────

def resolve_llm(
    phase_provider: ProviderConfig | None,
    request_provider: ProviderConfig | None,
) -> BaseChatModel:
    """
    Resolve the LLM for a phase using the priority chain:
      1. Phase-level provider (phase_provider)
      2. Request-level provider (request_provider)
      3. Server default (settings.get_llm)
    """
    return get_llm(phase_provider or request_provider)


# ── LLM factory ──────────────────────────────────────────────────────────────

def get_llm(provider_config: ProviderConfig | None = None) -> BaseChatModel:
    """
    Create and return a LangChain chat model for the given provider config.
    Falls back to settings defaults when provider_config is None.
    """
    from src.utils.config import settings

    if provider_config is None:
        return settings.get_llm()

    p = provider_config.provider
    model = provider_config.model
    api_key = provider_config.api_key
    base_url = provider_config.base_url

    if p == "anthropic":
        from langchain_anthropic import ChatAnthropic
        return ChatAnthropic(
            model=model,
            api_key=api_key or settings.anthropic_api_key,
            temperature=0.3,
        )

    if p == "openai":
        from langchain_openai import ChatOpenAI
        return ChatOpenAI(
            model=model,
            api_key=api_key or settings.openai_api_key,
            base_url=base_url,
            temperature=0.3,
        )

    if p == "gemini":
        from langchain_google_genai import ChatGoogleGenerativeAI
        return ChatGoogleGenerativeAI(
            model=model,
            google_api_key=api_key or settings.gemini_api_key,
            temperature=0.3,
        )

    if p == "groq":
        from langchain_groq import ChatGroq
        return ChatGroq(
            model=model,
            groq_api_key=api_key or settings.groq_api_key,
            temperature=0.3,
        )

    if p == "ollama":
        from langchain_ollama import ChatOllama
        return ChatOllama(
            model=model,
            base_url=base_url or f"http://{settings.ollama_host}:11434",
            temperature=0.3,
        )

    if p == "lmstudio":
        # LM Studio exposes an OpenAI-compatible API
        from langchain_openai import ChatOpenAI
        return ChatOpenAI(
            model=model,
            base_url=base_url or f"http://{settings.lmstudio_host}:1234/v1",
            api_key=api_key or "lm-studio",  # LM Studio ignores the key value
            temperature=0.3,
        )

    raise ValueError(f"Unknown provider: {p!r}")


# ── Provider registry (for the /providers endpoint) ──────────────────────────

async def fetch_ollama_models(base_url: str = "http://localhost:11434") -> list[str]:
    """Query local Ollama instance for installed models."""
    try:
        async with httpx.AsyncClient(timeout=3.0) as client:
            resp = await client.get(f"{base_url}/api/tags")
            resp.raise_for_status()
            data = resp.json()
            return [m["name"] for m in data.get("models", [])]
    except Exception as e:
        logger.debug("ollama.unreachable", error=str(e))
        return []


async def fetch_lmstudio_models(base_url: str = "http://localhost:1234/v1") -> list[str]:
    """Query local LM Studio instance for loaded models."""
    try:
        async with httpx.AsyncClient(timeout=3.0) as client:
            resp = await client.get(f"{base_url}/models", headers={"Authorization": "Bearer lm-studio"})
            resp.raise_for_status()
            data = resp.json()
            return [m["id"] for m in data.get("data", [])]
    except Exception as e:
        logger.debug("lmstudio.unreachable", error=str(e))
        return []


async def get_all_providers() -> list[ProviderInfo]:
    """Build the full provider list, probing local services."""
    from src.utils.config import settings

    ollama_base = f"http://{settings.ollama_host}:11434"
    lmstudio_base = f"http://{settings.lmstudio_host}:1234/v1"

    ollama_models = await fetch_ollama_models(ollama_base)
    lmstudio_models = await fetch_lmstudio_models(lmstudio_base)

    return [
        ProviderInfo(
            id="anthropic",
            name="Anthropic Claude",
            local=False,
            requires_api_key=True,
            configured=bool(settings.anthropic_api_key),
            models=ANTHROPIC_MODELS,
            default_model="claude-sonnet-4-6",
        ),
        ProviderInfo(
            id="openai",
            name="OpenAI",
            local=False,
            requires_api_key=True,
            configured=bool(settings.openai_api_key),
            models=OPENAI_MODELS,
            default_model="gpt-4o",
        ),
        ProviderInfo(
            id="gemini",
            name="Google Gemini",
            local=False,
            requires_api_key=True,
            configured=bool(settings.gemini_api_key),
            models=GEMINI_MODELS,
            default_model="gemini-1.5-pro",
        ),
        ProviderInfo(
            id="groq",
            name="Groq (Fast Inference)",
            local=False,
            requires_api_key=True,
            configured=bool(settings.groq_api_key),
            models=GROQ_MODELS,
            default_model="llama-3.3-70b-versatile",
        ),
        ProviderInfo(
            id="ollama",
            name="Ollama (Local)",
            local=True,
            requires_api_key=False,
            configured=len(ollama_models) > 0,
            models=ollama_models or OLLAMA_DEFAULT_MODELS,
            default_model=ollama_models[0] if ollama_models else "llama3.2",
            base_url=ollama_base,
        ),
        ProviderInfo(
            id="lmstudio",
            name="LM Studio (Local)",
            local=True,
            requires_api_key=False,
            configured=len(lmstudio_models) > 0,
            models=lmstudio_models or LMSTUDIO_DEFAULT_MODELS,
            default_model=lmstudio_models[0] if lmstudio_models else "local-model",
            base_url=lmstudio_base,
        ),
    ]
