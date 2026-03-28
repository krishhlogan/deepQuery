import { useState, useEffect, useRef } from "react";
import { fetchSearchProviders, type SearchProviderInfo } from "../lib/api";

interface Props {
  value: string | null;
  apiKey: string;
  onChange: (id: string | null) => void;
  onApiKeyChange: (key: string) => void;
  disabled?: boolean;
}

const ICONS: Record<string, string> = {
  auto: "⚡", tavily: "🔍", duckduckgo: "🦆",
  arxiv: "📄", wikipedia: "📚", searxng: "🔎",
};

export function SearchProviderBadge({ value, apiKey, onChange, onApiKeyChange, disabled }: Props) {
  const [providers, setProviders] = useState<SearchProviderInfo[]>([]);
  const [serverActive, setServerActive] = useState<string>("auto");
  const [open, setOpen] = useState(false);
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    fetchSearchProviders()
      .then(({ active, providers }) => { setProviders(providers); setServerActive(active); })
      .catch(() => {});
  }, []);

  // Close on outside click
  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (panelRef.current && !panelRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);

  if (!providers.length) return null;

  const selected = value ?? "auto";
  const selectedInfo = providers.find((p) => p.id === selected);
  const needsKey = selected === "tavily";
  const serverHasKey = providers.find((p) => p.id === "tavily")?.configured ?? false;
  const hasKey = needsKey && (apiKey.length > 0 || serverHasKey);
  const showWarning = needsKey && !hasKey;

  return (
    <div className="relative" ref={panelRef}>
      {/* Badge button */}
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        disabled={disabled}
        className="flex items-center gap-1.5 px-3 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-sm hover:border-indigo-400 transition-colors disabled:opacity-50"
      >
        <span>{ICONS[selected] ?? "🔍"}</span>
        <span className="text-zinc-600 dark:text-zinc-400 text-xs font-medium">
          {selectedInfo?.name ?? "Search"}
        </span>
        {showWarning && <span className="text-amber-500 text-xs">⚠</span>}
        {needsKey && hasKey && <span className="text-emerald-500 text-xs">✓</span>}
      </button>

      {open && (
        <div className="absolute bottom-full mb-2 left-0 w-80 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 shadow-xl z-20 p-3 space-y-2">
          <p className="text-xs font-semibold text-zinc-500 uppercase tracking-wide px-1">
            Search Provider
            <span className="ml-1 font-normal text-indigo-500">· server default: {serverActive}</span>
          </p>

          {/* Provider options */}
          {providers.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => onChange(p.id === "auto" ? null : p.id)}
              className={`w-full flex items-start gap-2.5 px-3 py-2 rounded-lg text-sm text-left transition-all ${
                selected === p.id
                  ? "bg-indigo-50 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300 ring-1 ring-indigo-300 dark:ring-indigo-700"
                  : "hover:bg-zinc-50 dark:hover:bg-zinc-800 text-zinc-700 dark:text-zinc-300"
              }`}
            >
              <span className="text-base mt-0.5">{ICONS[p.id] ?? "🔍"}</span>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5 font-medium flex-wrap">
                  <span>{p.name}</span>
                  {!p.requires_key && (
                    <span className="text-xs text-emerald-600 dark:text-emerald-400 font-normal">free · no key</span>
                  )}
                  {p.requires_key && p.configured && (
                    <span className="text-xs text-emerald-600 dark:text-emerald-400 font-normal">✓ server key set</span>
                  )}
                  {p.requires_key && !p.configured && (
                    <span className="text-xs text-amber-500 font-normal">no server key</span>
                  )}
                </div>
                <div className="text-xs text-zinc-400 mt-0.5 leading-snug">{p.description}</div>
              </div>
            </button>
          ))}

          {/* Tavily API key input — shown when Tavily is selected */}
          {needsKey && (
            <div className="pt-1 border-t border-zinc-100 dark:border-zinc-800">
              <label className="block text-xs font-medium text-zinc-500 mb-1.5">
                Tavily API Key
                {serverHasKey && (
                  <span className="ml-1 font-normal text-zinc-400">(server key in use if left blank)</span>
                )}
              </label>
              <input
                type="password"
                value={apiKey}
                onChange={(e) => onApiKeyChange(e.target.value)}
                placeholder={serverHasKey ? "Leave blank to use server key" : "tvly-...  · get free key at tavily.com"}
                className="w-full px-3 py-2 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 text-xs font-mono text-zinc-800 dark:text-zinc-200 focus:outline-none focus:ring-2 focus:ring-indigo-500 placeholder-zinc-400"
              />
              {showWarning && (
                <p className="mt-1.5 text-xs text-amber-600 dark:text-amber-400">
                  No Tavily key available. Enter one above or switch to DuckDuckGo (free).
                </p>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
