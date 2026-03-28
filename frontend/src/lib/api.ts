const API_BASE = import.meta.env.VITE_API_URL || "http://localhost:8000";

// -- Provider types -----------------------------------------------------------

export type ProviderId = "anthropic" | "openai" | "gemini" | "groq" | "ollama" | "lmstudio";

export interface ProviderConfig {
  provider: ProviderId;
  model: string;
  base_url?: string;
  api_key?: string;
}

export interface ProviderInfo {
  id: ProviderId;
  name: string;
  local: boolean;
  requires_api_key: boolean;
  configured: boolean;
  models: string[];
  default_model: string;
  base_url?: string;
}

export async function fetchProviders(): Promise<ProviderInfo[]> {
  const res = await fetch(`${API_BASE}/api/v1/providers`);
  if (!res.ok) throw new Error("Failed to fetch providers");
  const data = await res.json();
  return data.providers;
}

export async function fetchOllamaModels(baseUrl?: string): Promise<string[]> {
  const url = new URL(`${API_BASE}/api/v1/providers/ollama/models`);
  if (baseUrl) url.searchParams.set("base_url", baseUrl);
  const res = await fetch(url.toString());
  if (!res.ok) return [];
  const data = await res.json();
  return data.models;
}

// -- Pipeline types -----------------------------------------------------------

export type PhaseType = "planner" | "searcher" | "llm" | "reflector";

export interface PhaseConfig {
  id: string;
  name: string;
  type: PhaseType;
  enabled: boolean;
  system_prompt: string;
  provider?: ProviderConfig | null;
}

export interface PipelineConfig {
  phases: PhaseConfig[];
}

export interface ResearchProgress {
  type: "progress" | "result" | "done" | "error" | "token" | "saved";
  phase_id?: string;
  phase_name?: string;
  status?: string;
  message?: string;
  sub_queries?: string[];
  report?: string;
  sources?: { title: string; url: string }[];
  phase_outputs?: Record<string, string>;
  token?: string;
  duration_ms?: number;
  iteration?: number;
  id?: string;        // research record id (on "saved" event)
}

export async function fetchDefaultPipeline(): Promise<PipelineConfig> {
  const res = await fetch(`${API_BASE}/api/v1/pipeline/default`);
  if (!res.ok) throw new Error("Failed to fetch default pipeline");
  return res.json();
}

// -- Search provider types ----------------------------------------------------

export interface SearchProviderInfo {
  id: string;
  name: string;
  description: string;
  requires_key: boolean;
  configured?: boolean;
}

export async function fetchSearchProviders(): Promise<{ active: string; providers: SearchProviderInfo[] }> {
  const res = await fetch(`${API_BASE}/api/v1/search-providers`);
  if (!res.ok) throw new Error("Failed to fetch search providers");
  return res.json();
}

// -- Research history ---------------------------------------------------------

export interface HistoryRecord {
  id: string;
  query: string;
  provider: string;
  search_provider: string;
  depth: number;
  duration_ms: number;
  created_at: number;
  report_length: number;
}

export interface FullResearchRecord {
  id: string;
  query: string;
  report: string;
  sources: { title: string; url: string }[];
  sub_queries: string[];
  phase_outputs: Record<string, string>;
  provider: string;
  search_provider: string;
  depth: number;
  duration_ms: number;
  created_at: number;
}

export async function fetchHistory(limit = 50): Promise<HistoryRecord[]> {
  const res = await fetch(`${API_BASE}/api/v1/research/history?limit=${limit}`);
  if (!res.ok) return [];
  const data = await res.json();
  return data.records;
}

export async function fetchResearchRecord(id: string): Promise<FullResearchRecord | null> {
  const res = await fetch(`${API_BASE}/api/v1/research/${id}`);
  if (!res.ok) return null;
  return res.json();
}

export async function deleteResearchRecord(id: string): Promise<boolean> {
  const res = await fetch(`${API_BASE}/api/v1/research/${id}`, { method: "DELETE" });
  return res.ok;
}

export function getExportUrl(id: string, format: "md" | "html" = "md"): string {
  return `${API_BASE}/api/v1/research/${id}/export?format=${format}`;
}

// -- Stream research ----------------------------------------------------------

export function streamResearch(
  query: string,
  depth: number,
  pipeline: PipelineConfig | null,
  provider: ProviderConfig | null,
  searchProvider: string | null,
  searchApiKey: string | null,
  onEvent: (event: ResearchProgress) => void,
  onError: (error: Error) => void
): () => void {
  const controller = new AbortController();

  (async () => {
    try {
      const body: Record<string, unknown> = { query, depth };
      if (pipeline) body.pipeline = pipeline;
      if (provider) body.provider = provider;
      if (searchProvider) body.search_provider = searchProvider;
      if (searchApiKey) body.search_api_key = searchApiKey;

      const response = await fetch(`${API_BASE}/api/v1/research/stream`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
        signal: controller.signal,
      });

      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      if (!response.body) throw new Error("No response body");

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";

        for (const line of lines) {
          if (line.startsWith("data: ")) {
            const data = JSON.parse(line.slice(6));
            onEvent(data);
          }
        }
      }
    } catch (err) {
      if ((err as Error).name !== "AbortError") {
        onError(err as Error);
      }
    }
  })();

  return () => controller.abort();
}
