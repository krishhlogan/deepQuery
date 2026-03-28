import ReactMarkdown from "react-markdown";
import type { ResearchResult } from "../hooks/useResearch";
import { getExportUrl } from "../lib/api";

interface Props {
  result: ResearchResult;
  onReset: () => void;
}

export function ReportView({ result, onReset }: Props) {
  const handleCopy = () => navigator.clipboard.writeText(result.report);

  const handleDownload = () => {
    const blob = new Blob([result.report], { type: "text/markdown" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "research-report.md";
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExportHtml = () => {
    if (result.savedId) {
      window.open(getExportUrl(result.savedId, "html"), "_blank");
    }
  };

  return (
    <div className="w-full max-w-3xl mx-auto">
      {/* Actions */}
      <div className="flex items-center justify-between mb-6">
        <button
          onClick={onReset}
          className="text-sm text-indigo-600 hover:text-indigo-800 font-medium"
        >
          New Research
        </button>
        <div className="flex gap-2">
          <button
            onClick={handleCopy}
            className="px-3 py-1.5 text-sm rounded-lg border border-zinc-300 dark:border-zinc-700 hover:bg-zinc-50 dark:hover:bg-zinc-800 transition-colors"
          >
            Copy
          </button>
          <button
            onClick={handleDownload}
            className="px-3 py-1.5 text-sm rounded-lg border border-zinc-300 dark:border-zinc-700 hover:bg-zinc-50 dark:hover:bg-zinc-800 transition-colors"
          >
            Export .md
          </button>
          {result.savedId && (
            <button
              onClick={handleExportHtml}
              className="px-3 py-1.5 text-sm rounded-lg bg-indigo-600 text-white hover:bg-indigo-700 transition-colors"
            >
              Export .html
            </button>
          )}
        </div>
      </div>

      {/* Report */}
      <article className="prose prose-zinc dark:prose-invert max-w-none bg-white dark:bg-zinc-900 rounded-2xl border border-zinc-200 dark:border-zinc-800 p-8">
        <ReactMarkdown>{result.report}</ReactMarkdown>
      </article>

      {/* Sources */}
      {result.sources.length > 0 && (
        <div className="mt-6">
          <h3 className="text-sm font-semibold text-zinc-500 uppercase tracking-wide mb-3">
            Sources ({result.sources.length})
          </h3>
          <div className="space-y-2">
            {result.sources.map((s, i) => (
              <a
                key={i}
                href={s.url}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-start gap-2 text-sm text-indigo-600 hover:text-indigo-800 hover:underline"
              >
                <span className="text-zinc-400 mt-0.5 shrink-0">[{i + 1}]</span>
                {s.title}
              </a>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
