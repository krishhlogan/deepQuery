import type { useProvider } from "../hooks/useProvider";
import type { ProviderInfo, ProviderId } from "../lib/api";

type ProviderHook = ReturnType<typeof useProvider>;

interface Props extends ProviderHook {
  disabled?: boolean;
}

const PROVIDER_ICONS: Record<ProviderId, string> = {
  anthropic: "🟠",
  openai: "🟢",
  gemini: "🔵",
  groq: "⚡",
  ollama: "🦙",
  lmstudio: "🖥",
};

function ProviderBadge({ info }: { info: ProviderInfo }) {
  return (
    <div className="flex items-center gap-1.5">
      <span>{PROVIDER_ICONS[info.id]}</span>
      <span>{info.name}</span>
      {info.local && (
        <span className="text-xs px-1.5 py-0.5 rounded bg-emerald-100 dark:bg-emerald-900 text-emerald-700 dark:text-emerald-300">
          local
        </span>
      )}
      {!info.configured && (
        <span className="text-xs px-1.5 py-0.5 rounded bg-zinc-100 dark:bg-zinc-800 text-zinc-400">
          not configured
        </span>
      )}
    </div>
  );
}

export function ProviderSelector({
  providers, loading, disabled,
  selectedId, selectedModel, apiKey, baseUrl,
  currentProvider, selectProvider, setSelectedModel, setApiKey, setBaseUrl, refreshOllamaModels,
}: Props) {
  const [open, setOpen] = useState(false);

  if (loading || !providers.length) return null;

  const isLocal = currentProvider?.local ?? false;
  const needsKey = currentProvider?.requires_api_key ?? false;

  return (
    <div className="w-full max-w-3xl mx-auto">
      <button
        onClick={() => setOpen((o) => !o)}
        disabled={disabled}
        className="w-full flex items-center justify-between px-4 py-2.5 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-sm hover:border-indigo-400 transition-colors disabled:opacity-50"
      >
        <span className="flex items-center gap-2 text-zinc-600 dark:text-zinc-400">
          <span>🤖</span>
          <span>Model</span>
          {currentProvider && (
            <span className="text-xs px-2 py-0.5 rounded-full bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-400">
              {PROVIDER_ICONS[selectedId]} {currentProvider.name} · {selectedModel}
            </span>
          )}
        </span>
        <span className="text-zinc-400">{open ? "▲" : "▼"}</span>
      </button>

      {open && (
        <div className="mt-2 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 p-4 space-y-4">

          {/* Provider grid */}
          <div>
            <p className="text-xs font-semibold text-zinc-500 uppercase tracking-wide mb-2">Provider</p>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {providers.map((p) => (
                <button
                  key={p.id}
                  onClick={() => selectProvider(p.id)}
                  disabled={disabled}
                  className={`flex items-center gap-2 px-3 py-2 rounded-lg border text-sm transition-all text-left ${
                    selectedId === p.id
                      ? "border-indigo-500 bg-indigo-50 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300"
                      : "border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-zinc-700 dark:text-zinc-300 hover:border-zinc-400"
                  } ${!p.configured ? "opacity-60" : ""}`}
                >
                  <span className="text-base">{PROVIDER_ICONS[p.id]}</span>
                  <div className="min-w-0">
                    <div className="font-medium truncate">{p.name}</div>
                    {p.local && <div className="text-xs text-emerald-600 dark:text-emerald-400">local</div>}
                  </div>
                </button>
              ))}
            </div>
          </div>

          {/* Model selection */}
          {currentProvider && (
            <div>
              <p className="text-xs font-semibold text-zinc-500 uppercase tracking-wide mb-2">Model</p>
              <select
                value={selectedModel}
                onChange={(e) => setSelectedModel(e.target.value)}
                disabled={disabled}
                className="w-full px-3 py-2 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-sm text-zinc-800 dark:text-zinc-200 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              >
                {currentProvider.models.map((m) => (
                  <option key={m} value={m}>{m}</option>
                ))}
              </select>
              {/* Allow typing a custom model name */}
              <input
                value={selectedModel}
                onChange={(e) => setSelectedModel(e.target.value)}
                placeholder="Or type a custom model name..."
                disabled={disabled}
                className="mt-1.5 w-full px-3 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs text-zinc-500 focus:outline-none focus:ring-1 focus:ring-indigo-400 placeholder-zinc-400"
              />
            </div>
          )}

          {/* Local provider: base URL + refresh */}
          {isLocal && (
            <div>
              <p className="text-xs font-semibold text-zinc-500 uppercase tracking-wide mb-2">Server URL</p>
              <div className="flex gap-2">
                <input
                  value={baseUrl}
                  onChange={(e) => setBaseUrl(e.target.value)}
                  placeholder={selectedId === "ollama" ? "http://localhost:11434" : "http://localhost:1234/v1"}
                  disabled={disabled}
                  className="flex-1 px-3 py-2 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-sm text-zinc-800 dark:text-zinc-200 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
                {selectedId === "ollama" && (
                  <button
                    onClick={refreshOllamaModels}
                    disabled={disabled}
                    className="px-3 py-2 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-sm text-zinc-600 hover:text-indigo-600 hover:border-indigo-400 transition-colors"
                    title="Refresh Ollama models"
                  >
                    ↻
                  </button>
                )}
              </div>
              {!currentProvider?.configured && (
                <p className="mt-1.5 text-xs text-amber-600 dark:text-amber-400">
                  {selectedId === "ollama"
                    ? "Ollama not detected. Make sure it's running: ollama serve"
                    : "LM Studio not detected. Enable the local server in the app."}
                </p>
              )}
            </div>
          )}

          {/* Cloud provider: optional API key override */}
          {needsKey && (
            <div>
              <p className="text-xs font-semibold text-zinc-500 uppercase tracking-wide mb-2">
                API Key
                <span className="ml-1 font-normal text-zinc-400">(optional — uses server key if blank)</span>
              </p>
              <input
                type="password"
                value={apiKey}
                onChange={(e) => setApiKey(e.target.value)}
                placeholder="sk-... or leave blank to use server default"
                disabled={disabled}
                className="w-full px-3 py-2 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-sm text-zinc-800 dark:text-zinc-200 focus:outline-none focus:ring-2 focus:ring-indigo-500 font-mono"
              />
              <p className="mt-1 text-xs text-zinc-400">
                Keys entered here are sent directly to the backend and not stored.
              </p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// useState is used inside this component file
import { useState } from "react";
