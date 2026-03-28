import { useState, useEffect } from "react";
import { fetchHistory, fetchResearchRecord, deleteResearchRecord, type HistoryRecord } from "../lib/api";
import type { ResearchResult } from "../hooks/useResearch";

interface Props {
  onLoad: (result: ResearchResult & { query: string }) => void;
}

function timeAgo(ts: number): string {
  const diff = Date.now() / 1000 - ts;
  if (diff < 60) return "just now";
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
  return `${Math.floor(diff / 86400)}d ago`;
}

function formatDuration(ms: number): string {
  if (ms < 1000) return `${ms}ms`;
  return `${(ms / 1000).toFixed(1)}s`;
}

export function ResearchHistory({ onLoad }: Props) {
  const [records, setRecords] = useState<HistoryRecord[]>([]);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);

  const refresh = () => {
    setLoading(true);
    fetchHistory(20)
      .then(setRecords)
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    if (open) refresh();
  }, [open]);

  const handleLoad = async (id: string) => {
    const record = await fetchResearchRecord(id);
    if (record) {
      onLoad({
        query: record.query,
        report: record.report,
        sources: record.sources,
        subQueries: record.sub_queries,
        phaseOutputs: record.phase_outputs,
        savedId: record.id,
      });
    }
  };

  const handleDelete = async (id: string) => {
    await deleteResearchRecord(id);
    setRecords((prev) => prev.filter((r) => r.id !== id));
  };

  if (!open) {
    return (
      <button
        onClick={() => setOpen(true)}
        className="text-sm text-zinc-500 hover:text-indigo-500 transition-colors"
      >
        View past research ({records.length || "..."})
      </button>
    );
  }

  return (
    <div className="w-full max-w-3xl mx-auto">
      <div className="flex items-center justify-between mb-3">
        <h3 className="text-sm font-semibold text-zinc-500 uppercase tracking-wide">
          Research History
        </h3>
        <button
          onClick={() => setOpen(false)}
          className="text-xs text-zinc-400 hover:text-zinc-600"
        >
          Close
        </button>
      </div>

      {loading && <p className="text-sm text-zinc-400">Loading...</p>}

      {!loading && records.length === 0 && (
        <p className="text-sm text-zinc-400">No past research yet. Run your first query above.</p>
      )}

      <div className="space-y-2">
        {records.map((r) => (
          <div
            key={r.id}
            className="flex items-center gap-3 px-4 py-3 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 hover:border-indigo-300 dark:hover:border-indigo-700 transition-colors"
          >
            <div className="min-w-0 flex-1">
              <p className="text-sm text-zinc-700 dark:text-zinc-300 truncate">{r.query}</p>
              <div className="flex gap-3 mt-1 text-xs text-zinc-400">
                <span>{timeAgo(r.created_at)}</span>
                {r.duration_ms > 0 && <span>{formatDuration(r.duration_ms)}</span>}
                {r.provider && <span>{r.provider}</span>}
                <span>{Math.round(r.report_length / 1000)}k chars</span>
              </div>
            </div>
            <button
              onClick={() => handleLoad(r.id)}
              className="shrink-0 px-3 py-1.5 text-xs rounded-lg bg-indigo-600 text-white hover:bg-indigo-700 transition-colors"
            >
              View
            </button>
            <button
              onClick={() => handleDelete(r.id)}
              className="shrink-0 px-2 py-1.5 text-xs rounded-lg text-zinc-400 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-950 transition-colors"
            >
              Delete
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
