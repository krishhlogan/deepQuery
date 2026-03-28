import { useState } from "react";
import type { PhaseConfig, PhaseType, ProviderInfo, ProviderConfig, ProviderId } from "../lib/api";
import type { usePipeline } from "../hooks/usePipeline";
import { PHASE_TYPE_LABELS } from "../hooks/usePipeline";

type PipelineHook = ReturnType<typeof usePipeline>;

interface Props extends PipelineHook {
  disabled?: boolean;
  providers: ProviderInfo[];
  globalProvider: ProviderConfig | null;    // the request-level provider from ProviderSelector
  onApplyProviderToAll: () => void;         // callback to stamp globalProvider onto every LLM phase
}

const TYPE_COLORS: Record<PhaseType, string> = {
  planner: "bg-violet-100 text-violet-700 dark:bg-violet-900 dark:text-violet-300",
  searcher: "bg-sky-100 text-sky-700 dark:bg-sky-900 dark:text-sky-300",
  llm: "bg-emerald-100 text-emerald-700 dark:bg-emerald-900 dark:text-emerald-300",
  reflector: "bg-amber-100 text-amber-700 dark:bg-amber-900 dark:text-amber-300",
};

const PROVIDER_ICONS: Record<ProviderId, string> = {
  anthropic: "🟠", openai: "🟢", gemini: "🔵", groq: "⚡", ollama: "🦙", lmstudio: "🖥",
};

// ── Compact per-phase model picker ────────────────────────────────────────────

function PhaseModelPicker({
  phase,
  providers,
  globalProvider,
  disabled,
  onUpdate,
}: {
  phase: PhaseConfig;
  providers: ProviderInfo[];
  globalProvider: ProviderConfig | null;
  disabled?: boolean;
  onUpdate: (changes: Partial<PhaseConfig>) => void;
}) {
  const hasOverride = !!phase.provider;
  const activeProviderInfo = phase.provider
    ? providers.find((p) => p.id === phase.provider!.provider)
    : null;

  const setOverride = (providerId: ProviderId) => {
    const info = providers.find((p) => p.id === providerId);
    onUpdate({
      provider: { provider: providerId, model: info?.default_model ?? "" },
    });
  };

  const clearOverride = () => onUpdate({ provider: null });

  const setModel = (model: string) => {
    if (!phase.provider) return;
    onUpdate({ provider: { ...phase.provider, model } });
  };

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <label className="text-xs font-medium text-zinc-500">Model</label>
        {hasOverride ? (
          <button
            onClick={clearOverride}
            disabled={disabled}
            className="text-xs text-zinc-400 hover:text-red-500 transition-colors"
          >
            ✕ Use global
          </button>
        ) : (
          <span className="text-xs text-zinc-400 italic">
            {globalProvider
              ? `Using global: ${PROVIDER_ICONS[globalProvider.provider]} ${globalProvider.model}`
              : "Using server default"}
          </span>
        )}
      </div>

      {/* Provider tabs */}
      <div className="flex flex-wrap gap-1.5">
        {providers.map((p) => (
          <button
            key={p.id}
            onClick={() => setOverride(p.id)}
            disabled={disabled}
            className={`flex items-center gap-1 px-2 py-1 rounded-lg text-xs border transition-all ${
              hasOverride && phase.provider?.provider === p.id
                ? "border-indigo-500 bg-indigo-50 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300"
                : "border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-400 hover:border-zinc-400"
            } ${!p.configured ? "opacity-50" : ""}`}
          >
            <span>{PROVIDER_ICONS[p.id]}</span>
            <span>{p.name.split(" ")[0]}</span>
          </button>
        ))}
      </div>

      {/* Model selector — only shown when override is active */}
      {hasOverride && activeProviderInfo && (
        <div className="flex gap-2">
          <select
            value={phase.provider!.model}
            onChange={(e) => setModel(e.target.value)}
            disabled={disabled}
            className="flex-1 px-2 py-1 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs text-zinc-800 dark:text-zinc-200 focus:outline-none focus:ring-1 focus:ring-indigo-500"
          >
            {activeProviderInfo.models.map((m) => (
              <option key={m} value={m}>{m}</option>
            ))}
          </select>
          <input
            value={phase.provider!.model}
            onChange={(e) => setModel(e.target.value)}
            placeholder="custom model..."
            disabled={disabled}
            className="flex-1 px-2 py-1 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs text-zinc-500 focus:outline-none focus:ring-1 focus:ring-indigo-400 placeholder-zinc-400"
          />
        </div>
      )}
    </div>
  );
}

// ── Phase card ────────────────────────────────────────────────────────────────

function PhaseCard({
  phase, index, total, disabled, providers, globalProvider,
  onUpdate, onMove, onRemove,
}: {
  phase: PhaseConfig;
  index: number;
  total: number;
  disabled?: boolean;
  providers: ProviderInfo[];
  globalProvider: ProviderConfig | null;
  onUpdate: (changes: Partial<PhaseConfig>) => void;
  onMove: (dir: "up" | "down") => void;
  onRemove: () => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const isBuiltIn = ["planner", "searcher", "analyst", "writer"].includes(phase.id);
  const hasModelOverride = !!phase.provider;
  const hasLLM = phase.type !== "searcher";

  return (
    <div className={`rounded-xl border transition-all ${
      phase.enabled
        ? "border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900"
        : "border-zinc-100 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/50 opacity-60"
    }`}>
      {/* Header row */}
      <div className="flex items-center gap-3 px-4 py-3">
        {/* Reorder */}
        <div className="flex flex-col gap-0.5 shrink-0">
          <button onClick={() => onMove("up")} disabled={disabled || index === 0}
            className="text-zinc-400 hover:text-zinc-600 disabled:opacity-20 disabled:cursor-not-allowed leading-none text-xs">▲</button>
          <button onClick={() => onMove("down")} disabled={disabled || index === total - 1}
            className="text-zinc-400 hover:text-zinc-600 disabled:opacity-20 disabled:cursor-not-allowed leading-none text-xs">▼</button>
        </div>

        <span className="w-6 h-6 rounded-full bg-zinc-100 dark:bg-zinc-800 text-zinc-500 text-xs flex items-center justify-center font-bold shrink-0">
          {index + 1}
        </span>

        <input value={phase.name} onChange={(e) => onUpdate({ name: e.target.value })}
          disabled={disabled}
          className="flex-1 bg-transparent font-medium text-sm text-zinc-800 dark:text-zinc-200 focus:outline-none focus:ring-1 focus:ring-indigo-400 rounded px-1" />

        <span className={`text-xs px-2 py-0.5 rounded-full font-medium shrink-0 ${TYPE_COLORS[phase.type]}`}>
          {PHASE_TYPE_LABELS[phase.type]}
        </span>

        {/* Model override badge */}
        {hasModelOverride && phase.provider && (
          <span className="text-xs px-2 py-0.5 rounded-full bg-amber-100 dark:bg-amber-900 text-amber-700 dark:text-amber-300 shrink-0 font-medium">
            {PROVIDER_ICONS[phase.provider.provider]} {phase.provider.model.split("/").pop()?.split(":")[0]}
          </span>
        )}

        {/* Enable toggle */}
        <button onClick={() => onUpdate({ enabled: !phase.enabled })} disabled={disabled}
          className={`relative inline-flex h-5 w-9 shrink-0 rounded-full transition-colors ${phase.enabled ? "bg-indigo-600" : "bg-zinc-300 dark:bg-zinc-700"}`}>
          <span className={`inline-block h-4 w-4 rounded-full bg-white shadow transform transition-transform mt-0.5 ${phase.enabled ? "translate-x-4" : "translate-x-0.5"}`} />
        </button>

        {hasLLM && (
          <button onClick={() => setExpanded((e) => !e)}
            className="text-xs text-zinc-500 hover:text-zinc-700 dark:hover:text-zinc-300 underline shrink-0">
            {expanded ? "Close" : "Edit"}
          </button>
        )}

        {!isBuiltIn && (
          <button onClick={onRemove} disabled={disabled}
            className="text-zinc-300 hover:text-red-500 dark:text-zinc-600 dark:hover:text-red-400 text-sm shrink-0">✕</button>
        )}
      </div>

      {/* Expanded section: model picker + prompt editor */}
      {expanded && hasLLM && (
        <div className="px-4 pb-4 border-t border-zinc-100 dark:border-zinc-800 pt-3 space-y-4">

          {/* Per-phase model assignment */}
          <PhaseModelPicker
            phase={phase}
            providers={providers}
            globalProvider={globalProvider}
            disabled={disabled}
            onUpdate={onUpdate}
          />

          {/* System prompt */}
          <div>
            <label className="block text-xs font-medium text-zinc-500 mb-1">
              System Prompt
              {phase.type === "planner" && (
                <span className="ml-2 text-amber-500">(Keep {"{depth}"} placeholder)</span>
              )}
            </label>
            <textarea value={phase.system_prompt} onChange={(e) => onUpdate({ system_prompt: e.target.value })}
              disabled={disabled} rows={6}
              className="w-full text-xs font-mono px-3 py-2 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 text-zinc-800 dark:text-zinc-200 resize-y focus:outline-none focus:ring-2 focus:ring-indigo-500" />
          </div>
        </div>
      )}
    </div>
  );
}

// ── Main PipelineEditor ───────────────────────────────────────────────────────

export function PipelineEditor({
  pipeline, isDefault, loading, disabled,
  providers, globalProvider, onApplyProviderToAll,
  updatePhase, movePhase, addPhase, removePhase, resetToDefault,
}: Props) {
  const [open, setOpen] = useState(false);

  if (loading || !pipeline) return null;

  const enabledCount = pipeline.phases.filter((p) => p.enabled).length;
  const overrideCount = pipeline.phases.filter((p) => p.provider).length;

  return (
    <div className="w-full max-w-3xl mx-auto">
      <button onClick={() => setOpen((o) => !o)}
        className="w-full flex items-center justify-between px-4 py-2.5 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-sm hover:border-indigo-400 transition-colors">
        <span className="flex items-center gap-2 text-zinc-600 dark:text-zinc-400">
          <span>⚙</span>
          <span>Customize Pipeline</span>
          <span className="text-xs px-2 py-0.5 rounded-full bg-zinc-100 dark:bg-zinc-800 text-zinc-500">
            {enabledCount} phase{enabledCount !== 1 ? "s" : ""} active
          </span>
          {overrideCount > 0 && (
            <span className="text-xs px-2 py-0.5 rounded-full bg-amber-100 dark:bg-amber-900 text-amber-600 dark:text-amber-400">
              {overrideCount} model override{overrideCount !== 1 ? "s" : ""}
            </span>
          )}
          {!isDefault && (
            <span className="text-xs px-2 py-0.5 rounded-full bg-indigo-100 dark:bg-indigo-900 text-indigo-600 dark:text-indigo-400">
              Modified
            </span>
          )}
        </span>
        <span className="text-zinc-400">{open ? "▲" : "▼"}</span>
      </button>

      {open && (
        <div className="mt-2 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 p-4 space-y-3">

          {/* Apply global model to all phases */}
          {globalProvider && (
            <div className="flex items-center justify-between px-3 py-2 rounded-lg bg-amber-50 dark:bg-amber-950 border border-amber-200 dark:border-amber-800 text-sm">
              <span className="text-amber-700 dark:text-amber-300 text-xs">
                Global model: {PROVIDER_ICONS[globalProvider.provider]} {globalProvider.model}
              </span>
              <button
                onClick={onApplyProviderToAll}
                disabled={disabled}
                className="text-xs px-2 py-1 rounded bg-amber-600 text-white hover:bg-amber-700 transition-colors disabled:opacity-50"
              >
                Apply to all phases
              </button>
            </div>
          )}

          {/* Phase cards */}
          {pipeline.phases.map((phase, i) => (
            <PhaseCard
              key={phase.id}
              phase={phase}
              index={i}
              total={pipeline.phases.length}
              disabled={disabled}
              providers={providers}
              globalProvider={globalProvider}
              onUpdate={(changes) => updatePhase(phase.id, changes)}
              onMove={(dir) => movePhase(phase.id, dir)}
              onRemove={() => removePhase(phase.id)}
            />
          ))}

          {/* Bottom actions */}
          <div className="flex items-center justify-between pt-1">
            <button onClick={addPhase} disabled={disabled}
              className="text-sm px-3 py-1.5 rounded-lg border border-dashed border-indigo-400 text-indigo-600 hover:bg-indigo-50 dark:hover:bg-indigo-950 transition-colors disabled:opacity-50">
              + Add LLM Phase
            </button>
            {!isDefault && (
              <button onClick={resetToDefault} disabled={disabled}
                className="text-sm text-zinc-500 hover:text-zinc-700 dark:hover:text-zinc-300 underline">
                Reset to defaults
              </button>
            )}
          </div>

          {/* Legend */}
          <div className="flex items-center gap-4 pt-1 border-t border-zinc-200 dark:border-zinc-700">
            {(Object.entries(PHASE_TYPE_LABELS) as [PhaseType, string][]).map(([type, label]) => (
              <span key={type} className={`text-xs px-2 py-0.5 rounded-full font-medium ${TYPE_COLORS[type]}`}>
                {label}
              </span>
            ))}
            <span className="text-xs text-zinc-400 ml-auto">
              Click "Edit" on any phase to assign a model or customize its prompt
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
