import { useState, useRef, useCallback } from "react";
import { streamResearch, type ResearchProgress, type PipelineConfig, type ProviderConfig } from "../lib/api";

export type ResearchPhase = "idle" | "running" | "done" | "error";

export interface ResearchResult {
  report: string;
  sources: { title: string; url: string }[];
  subQueries: string[];
  phaseOutputs: Record<string, string>;
  savedId?: string;
}

export interface PhaseProgress {
  id: string;
  name: string;
  done: boolean;
}

export type LogType = "start" | "phase" | "done" | "query" | "result" | "error";

export interface LogEntry {
  id: number;
  time: string;
  text: string;
  type: LogType;
}

let _logId = 0;
const ts = () => new Date().toLocaleTimeString("en-US", { hour12: false });
const mkLog = (text: string, type: LogType): LogEntry => ({ id: _logId++, time: ts(), text, type });

export function useResearch() {
  const [phase, setPhase] = useState<ResearchPhase>("idle");
  const [currentPhaseId, setCurrentPhaseId] = useState<string>("");
  const [completedPhases, setCompletedPhases] = useState<PhaseProgress[]>([]);
  const [subQueries, setSubQueries] = useState<string[]>([]);
  const [result, setResult] = useState<ResearchResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [streamingText, setStreamingText] = useState("");
  const [streamingPhase, setStreamingPhase] = useState("");
  const abortRef = useRef<(() => void) | null>(null);

  const addLog = (text: string, type: LogType) =>
    setLogs((prev) => [...prev, mkLog(text, type)]);

  const run = useCallback((query: string, depth: number, pipeline: PipelineConfig | null, provider: ProviderConfig | null, searchProvider: string | null, searchApiKey: string | null) => {
    setPhase("running");
    setCurrentPhaseId("");
    setCompletedPhases([]);
    setSubQueries([]);
    setResult(null);
    setError(null);
    setStreamingText("");
    setStreamingPhase("");
    setLogs([mkLog("Starting deep research pipeline...", "start")]);

    const abort = streamResearch(
      query,
      depth,
      pipeline,
      provider,
      searchProvider,
      searchApiKey,
      (event: ResearchProgress) => {
        if (event.type === "token" && event.token) {
          setStreamingPhase(event.phase_id ?? "");
          setStreamingText((prev) => prev + event.token);
        } else if (event.type === "error") {
          setError(event.message ?? "An error occurred");
          setPhase("error");
          setStreamingText("");
          setLogs((prev) => [...prev, mkLog(`Error: ${event.message ?? "unknown"}`, "error")]);
        } else if (event.type === "progress" && event.phase_id) {
          setStreamingText("");
          setStreamingPhase("");
          setCurrentPhaseId(event.phase_id);
          setCompletedPhases((prev) => {
            // The event means this phase COMPLETED — mark it (and all prior) as done
            const all = prev.map((p) => ({ ...p, done: true }));
            const alreadyExists = all.some((p) => p.id === event.phase_id);
            if (!alreadyExists) {
              all.push({ id: event.phase_id!, name: event.phase_name ?? event.phase_id!, done: true });
            }
            return all;
          });
          setLogs((prev) => {
            const dur = event.duration_ms ? ` (${(event.duration_ms / 1000).toFixed(1)}s)` : "";
            const iter = (event.iteration ?? 0) > 0 ? ` [round ${event.iteration! + 1}]` : "";
            const entries: LogEntry[] = [...prev, mkLog(`${event.phase_name ?? event.phase_id} — complete${dur}${iter}`, "done")];
            if (event.sub_queries?.length) {
              entries.push(mkLog(`Generated ${event.sub_queries.length} sub-question${event.sub_queries.length > 1 ? "s" : ""}:`, "phase"));
              event.sub_queries.forEach((q) => entries.push(mkLog(q, "query")));
            }
            return entries;
          });
          if (event.sub_queries) setSubQueries(event.sub_queries);
        } else if (event.type === "result") {
          setCompletedPhases((prev) => prev.map((p) => ({ ...p, done: true })));
          const src = event.sources ?? [];
          const dur = event.duration_ms ? ` (${(event.duration_ms / 1000).toFixed(1)}s)` : "";
          setLogs((prev) => [...prev, mkLog(`Research complete — ${src.length} source${src.length !== 1 ? "s" : ""} found${dur}`, "result")]);
          setResult({
            report: event.report ?? "",
            sources: src,
            subQueries,
            phaseOutputs: event.phase_outputs ?? {},
          });
          setPhase("done");
        } else if (event.type === "saved" && event.id) {
          setResult((prev) => prev ? { ...prev, savedId: event.id } : prev);
          setLogs((prev) => [...prev, mkLog(`Saved to history (${event.id})`, "phase")]);
        }
      },
      (err) => {
        setError(err.message);
        setPhase("error");
        setLogs((prev) => [...prev, mkLog(`Error: ${err.message}`, "error")]);
      }
    );

    abortRef.current = abort;
  }, [subQueries]);

  const cancel = useCallback(() => {
    abortRef.current?.();
    setPhase("idle");
  }, []);

  return {
    phase, currentPhaseId, completedPhases,
    subQueries, result, error, logs,
    streamingText, streamingPhase,
    run, cancel,
  };
}
