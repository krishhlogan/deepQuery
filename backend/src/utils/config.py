from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    # Cloud LLM API keys
    anthropic_api_key: str = ""
    openai_api_key: str = ""
    gemini_api_key: str = ""
    groq_api_key: str = ""

    # Default provider (used when no provider_config in request)
    llm_provider: str = "anthropic"
    llm_model: str = "claude-sonnet-4-6"

    # Local provider hosts — override when running inside Docker
    # Docker Desktop (Win/Mac): host.docker.internal resolves automatically
    # Linux Docker: set to host-gateway IP or use extra_hosts in compose
    ollama_host: str = "localhost"
    lmstudio_host: str = "localhost"

    # Search
    # Options: "tavily" | "duckduckgo" | "arxiv" | "wikipedia" | "searxng" | "auto"
    search_provider: str = "auto"
    tavily_api_key: str = ""
    searxng_url: str = ""          # e.g. http://localhost:8080
    bing_api_key: str = ""

    # App
    app_env: str = "development"
    log_level: str = "INFO"
    cors_origins: list[str] = ["http://localhost:3000", "http://localhost:5173"]

    def get_llm(self):
        """Return LLM using server-configured defaults."""
        if self.llm_provider == "anthropic":
            from langchain_anthropic import ChatAnthropic
            return ChatAnthropic(model=self.llm_model, api_key=self.anthropic_api_key, temperature=0.3)

        if self.llm_provider == "openai":
            from langchain_openai import ChatOpenAI
            return ChatOpenAI(model=self.llm_model or "gpt-4o", api_key=self.openai_api_key, temperature=0.3)

        if self.llm_provider == "gemini":
            from langchain_google_genai import ChatGoogleGenerativeAI
            return ChatGoogleGenerativeAI(model=self.llm_model or "gemini-1.5-pro", google_api_key=self.gemini_api_key, temperature=0.3)

        if self.llm_provider == "groq":
            from langchain_groq import ChatGroq
            return ChatGroq(model=self.llm_model or "llama-3.3-70b-versatile", groq_api_key=self.groq_api_key, temperature=0.3)

        if self.llm_provider == "ollama":
            from langchain_ollama import ChatOllama
            return ChatOllama(
                model=self.llm_model or "llama3.2",
                base_url=f"http://{self.ollama_host}:11434",
                temperature=0.3,
            )

        if self.llm_provider == "lmstudio":
            from langchain_openai import ChatOpenAI
            return ChatOpenAI(
                model=self.llm_model or "local-model",
                base_url=f"http://{self.lmstudio_host}:1234/v1",
                api_key="lm-studio",
                temperature=0.3,
            )

        raise ValueError(f"Unknown llm_provider: {self.llm_provider!r}")


settings = Settings()
