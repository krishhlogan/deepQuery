import { useState, type FormEvent } from "react";
import { SearchProviderBadge } from "./SearchProviderBadge";

interface Props {
  onSubmit: (query: string, depth: number, searchProvider: string | null, searchApiKey: string | null) => void;
  disabled?: boolean;
}

export function SearchBar({ onSubmit, disabled }: Props) {
  const [query, setQuery] = useState("");
  const [depth, setDepth] = useState(3);
  const [searchProvider, setSearchProvider] = useState<string | null>(null);
  const [searchApiKey, setSearchApiKey] = useState("");

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (query.trim().length < 10) return;
    onSubmit(query.trim(), depth, searchProvider, searchApiKey || null);
  };

  return (
    <form onSubmit={handleSubmit} className="w-full max-w-3xl mx-auto">
      <div className="flex flex-col gap-3">
        <textarea
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="What do you want to research? (e.g. What is the impact of AI agents on software engineering in 2025?)"
          disabled={disabled}
          rows={3}
          className="w-full px-4 py-3 rounded-xl border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 placeholder-zinc-400 resize-none focus:outline-none focus:ring-2 focus:ring-indigo-500 text-base"
        />
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <label className="flex items-center gap-2 text-sm text-zinc-600 dark:text-zinc-400">
              Depth:
              <select
                value={depth}
                onChange={(e) => setDepth(Number(e.target.value))}
                disabled={disabled}
                className="px-2 py-1 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100"
              >
                {[1, 2, 3, 4, 5].map((d) => (
                  <option key={d} value={d}>{d} sub-question{d > 1 ? "s" : ""}</option>
                ))}
              </select>
            </label>
            <SearchProviderBadge
              value={searchProvider}
              apiKey={searchApiKey}
              onChange={setSearchProvider}
              onApiKeyChange={setSearchApiKey}
              disabled={disabled}
            />
          </div>
          <button
            type="submit"
            disabled={disabled || query.trim().length < 10}
            className="px-6 py-2 rounded-xl bg-indigo-600 text-white font-semibold hover:bg-indigo-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
          >
            Research
          </button>
        </div>
      </div>
    </form>
  );
}
