import { useState } from "react";
import { SearchBar } from "./components/SearchBar";
import { ProgressPanel } from "./components/ProgressPanel";
import { ResearchConsole } from "./components/ResearchConsole";
import { ReportView } from "./components/ReportView";
import { ResearchHistory } from "./components/ResearchHistory";
import { PipelineEditor } from "./components/PipelineEditor";
import { ProviderSelector } from "./components/ProviderSelector";
import { useResearch, type ResearchResult } from "./hooks/useResearch";
import { usePipeline } from "./hooks/usePipeline";
import { useProvider } from "./hooks/useProvider";

export default function App() {
  const pipelineHook = usePipeline();
  const providerHook = useProvider();
  const { phase, currentPhaseId, completedPhases, subQueries, result, error, logs, streamingText, streamingPhase, run, cancel } = useResearch();

  // For loading past research from history
  const [viewingPast, setViewingPast] = useState<(ResearchResult & { query: string }) | null>(null);

  const isRunning = phase === "running";
  const showingReport = (phase === "done" && result) || viewingPast;

  const handleSubmit = (query: string, depth: number, searchProvider: string | null, searchApiKey: string | null) => {
    setViewingPast(null);
    const pipelinePayload = pipelineHook.isDefault ? null : pipelineHook.pipeline;
    run(query, depth, pipelinePayload, providerHook.providerConfig, searchProvider, searchApiKey);
  };

  const handleReset = () => {
    setViewingPast(null);
    window.location.reload();
  };

  const handleLoadPast = (record: ResearchResult & { query: string }) => {
    setViewingPast(record);
  };

  return (
    <div className="min-h-screen bg-zinc-50 dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100">
      <div className="max-w-4xl mx-auto px-4 py-16">

        {/* Header */}
        <header className="text-center mb-12">
          <h1 className="text-4xl font-bold tracking-tight text-zinc-900 dark:text-zinc-50">
            Deep<span className="text-indigo-600">Query</span>
          </h1>
          <p className="mt-2 text-zinc-500 dark:text-zinc-400">
            Self-hosted deep research. Your models, your search, your pipeline.
          </p>
        </header>

        {/* Idle / Input */}
        {!isRunning && !showingReport && (
          <div className="space-y-3">
            <SearchBar onSubmit={handleSubmit} disabled={isRunning} />
            <ProviderSelector {...providerHook} disabled={isRunning} />
            <PipelineEditor
              {...pipelineHook}
              disabled={isRunning}
              providers={providerHook.providers}
              globalProvider={providerHook.providerConfig}
              onApplyProviderToAll={() =>
                providerHook.providerConfig && pipelineHook.applyProviderToAll(providerHook.providerConfig)
              }
            />
            {error && (
              <p className="text-center text-red-500 text-sm mt-2">Error: {error}</p>
            )}
            <div className="pt-4 text-center">
              <ResearchHistory onLoad={handleLoadPast} />
            </div>
          </div>
        )}

        {/* Running */}
        {isRunning && (
          <div className="space-y-4">
            <ProgressPanel
              completedPhases={completedPhases}
              currentPhaseId={currentPhaseId}
              subQueries={subQueries}
              running={isRunning}
            />
            <ResearchConsole
              logs={logs}
              running={isRunning}
              currentPhase={completedPhases[completedPhases.length - 1]?.name}
              streamingText={streamingText}
              streamingPhase={streamingPhase}
            />
            <div className="text-center">
              <button onClick={cancel} className="text-sm text-zinc-500 hover:text-zinc-700 underline">
                Cancel
              </button>
            </div>
          </div>
        )}

        {/* Result — from live research or loaded from history */}
        {showingReport && (
          <ReportView
            result={viewingPast ?? result!}
            onReset={handleReset}
          />
        )}
      </div>
    </div>
  );
}
