import { useEffect, useRef } from "react";
import type { LogEntry } from "../hooks/useResearch";

interface Props {
  logs: LogEntry[];
  running: boolean;
  currentPhase?: string;
  streamingText?: string;
  streamingPhase?: string;
}

const STYLE: Record<LogEntry["type"], string> = {
  start:  "text-zinc-400",
  phase:  "text-zinc-300",
  done:   "text-emerald-400",
  query:  "text-indigo-300",
  result: "text-emerald-300",
  error:  "text-red-400",
};

const PREFIX: Record<LogEntry["type"], string> = {
  start:  "» ",
  phase:  "  ",
  done:   "✓ ",
  query:  "  · ",
  result: "✓ ",
  error:  "✗ ",
};

export function ResearchConsole({ logs, running, currentPhase, streamingText, streamingPhase }: Props) {
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [logs, streamingText]);

  return (
    <div className="w-full max-w-3xl mx-auto rounded-xl border border-zinc-700 bg-zinc-950 overflow-hidden shadow-lg">
      {/* Title bar */}
      <div className="flex items-center gap-1.5 px-3 py-2 border-b border-zinc-800 bg-zinc-900">
        <div className="w-3 h-3 rounded-full bg-red-600/60" />
        <div className="w-3 h-3 rounded-full bg-yellow-500/60" />
        <div className="w-3 h-3 rounded-full bg-emerald-500/60" />
        <span className="ml-2 text-xs text-zinc-500 font-mono">research.log</span>
        {running && (
          <span className="ml-auto flex items-center gap-1.5 text-xs text-indigo-400 font-mono">
            <span className="w-1.5 h-1.5 rounded-full bg-indigo-400 animate-pulse inline-block" />
            live
          </span>
        )}
      </div>

      {/* Log body */}
      <div className="h-52 overflow-y-auto p-3 font-mono text-xs space-y-0.5 scrollbar-thin">
        {logs.map((entry) => (
          <div key={entry.id} className={`flex gap-2 leading-5 ${STYLE[entry.type]}`}>
            <span className="text-zinc-600 shrink-0 select-none">[{entry.time}]</span>
            <span className="break-all">{PREFIX[entry.type]}{entry.text}</span>
          </div>
        ))}

        {/* Live LLM token stream */}
        {running && streamingText && (
          <div className="mt-1 border-t border-zinc-800 pt-1">
            <div className="text-zinc-500 text-[10px] mb-0.5 select-none">
              ◉ {streamingPhase || currentPhase || "thinking"}
            </div>
            <div className="text-indigo-200/70 break-all leading-5 whitespace-pre-wrap">
              {streamingText.slice(-600)}
              <span className="animate-pulse text-indigo-400">▋</span>
            </div>
          </div>
        )}

        {/* Idle cursor when running but no tokens yet */}
        {running && !streamingText && (
          <div className="flex gap-2 leading-5 text-zinc-600">
            <span className="shrink-0 select-none">[{new Date().toLocaleTimeString("en-US", { hour12: false })}]</span>
            <span>
              {currentPhase ? `${currentPhase} ` : ""}
              <span className="animate-pulse text-zinc-400">▋</span>
            </span>
          </div>
        )}

        <div ref={bottomRef} />
      </div>
    </div>
  );
}
