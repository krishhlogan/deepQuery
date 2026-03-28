import type { PhaseProgress } from "../hooks/useResearch";

interface Props {
  completedPhases: PhaseProgress[];
  currentPhaseId: string;
  subQueries: string[];
  running: boolean;
}

export function ProgressPanel({ completedPhases, currentPhaseId, subQueries, running }: Props) {
  return (
    <div className="w-full max-w-3xl mx-auto space-y-5">
      <div className="space-y-2">
        {/* Before first event: starting spinner */}
        {completedPhases.length === 0 && running && (
          <div className="flex items-center gap-3 px-4 py-2.5 rounded-xl border border-indigo-400 dark:border-indigo-500 bg-white dark:bg-zinc-900 shadow-sm">
            <div className="w-5 h-5 rounded-full border-2 border-indigo-500 border-t-transparent animate-spin shrink-0" />
            <span className="text-sm text-zinc-600 dark:text-zinc-400">Starting pipeline...</span>
          </div>
        )}

        {/* Completed / done phases */}
        {completedPhases.map((p) => (
          <div
            key={p.id}
            className="flex items-center gap-3 px-4 py-2.5 rounded-xl border border-indigo-200 dark:border-indigo-800 bg-indigo-50 dark:bg-indigo-950 transition-all"
          >
            <div className="w-5 h-5 rounded-full flex items-center justify-center text-xs font-bold shrink-0 bg-indigo-600 text-white">
              ✓
            </div>
            <span className="text-sm text-indigo-700 dark:text-indigo-300">{p.name}</span>
            <span className="ml-auto text-xs text-indigo-400">done</span>
          </div>
        ))}

        {/* "Processing next phase" row — shown while running after at least one phase completed */}
        {running && completedPhases.length > 0 && (
          <div className="flex items-center gap-3 px-4 py-2.5 rounded-xl border border-indigo-400 dark:border-indigo-500 bg-white dark:bg-zinc-900 shadow-sm">
            <div className="w-5 h-5 rounded-full border-2 border-indigo-500 border-t-transparent animate-spin shrink-0" />
            <span className="text-sm text-zinc-600 dark:text-zinc-400 animate-pulse">Processing...</span>
          </div>
        )}
      </div>

      {/* Sub-questions */}
      {subQueries.length > 0 && (
        <div className="space-y-2">
          <p className="text-xs font-semibold text-zinc-500 uppercase tracking-wide">Researching:</p>
          {subQueries.map((q, i) => (
            <div
              key={i}
              className="flex items-start gap-2 text-sm text-zinc-700 dark:text-zinc-300 bg-zinc-50 dark:bg-zinc-800 px-3 py-2 rounded-lg"
            >
              <span className="text-indigo-500 font-bold mt-0.5 shrink-0">{i + 1}.</span>
              {q}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
