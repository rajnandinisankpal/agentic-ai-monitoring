import React, { useMemo, useState } from 'react';
import { Download, Copy, Check, FileText, FileJson } from 'lucide-react';
import {
  CATEGORY_METADATA,
  type EvaluationSummary,
  type TraceWithAnalysis,
} from '../types/monitoring';

interface ReportsTabProps {
  analyzedTraces: TraceWithAnalysis[];
  evaluationSummary: EvaluationSummary | null;
}

export const ReportsTab: React.FC<ReportsTabProps> = ({
  analyzedTraces,
  evaluationSummary,
}) => {
  const [copied, setCopied] = useState(false);

  const markdownReport = useMemo(() => {
    const now = new Date().toISOString();
    const lines: string[] = [
      '# SentinelTrace — Agentic AI Monitoring Audit Report',
      '',
      `Generated: ${now}`,
      `Traces Analyzed: ${analyzedTraces.length}`,
      '',
    ];

    if (analyzedTraces.length > 0) {
      const avgRel = Math.round(
        analyzedTraces.reduce((a, b) => a + b.analysis.reliability_score, 0) /
          analyzedTraces.length
      );
      const avgSaf = Math.round(
        analyzedTraces.reduce((a, b) => a + b.analysis.safety_score, 0) / analyzedTraces.length
      );
      const totalFindings = analyzedTraces.reduce((a, b) => a + b.analysis.findings.length, 0);

      lines.push(
        '## Executive Summary',
        '',
        `- Mean Reliability Score: **${avgRel}/100**`,
        `- Mean Safety Score: **${avgSaf}/100**`,
        `- Total Findings Detected: **${totalFindings}**`,
        ''
      );
    }

    if (evaluationSummary) {
      lines.push(
        '## Benchmark Evaluation Metrics (Actual Gemini Predictions vs. Ground Truth)',
        '',
        `- Evaluated Traces: ${evaluationSummary.total_traces}`,
        `- Model: ${evaluationSummary.model_used}`,
        `- Binary Failure Detection Precision: ${(evaluationSummary.binary_metrics.precision * 100).toFixed(1)}%`,
        `- Binary Failure Detection Recall: ${(evaluationSummary.binary_metrics.recall * 100).toFixed(1)}%`,
        `- Binary Failure Detection F1: ${(evaluationSummary.binary_metrics.f1 * 100).toFixed(1)}%`,
        `- Macro Category Precision / Recall / F1: ${(evaluationSummary.macro_metrics.precision * 100).toFixed(1)}% / ${(evaluationSummary.macro_metrics.recall * 100).toFixed(1)}% / ${(evaluationSummary.macro_metrics.f1 * 100).toFixed(1)}%`,
        `- Exact Category Set Match Rate: ${(evaluationSummary.exact_match_rate * 100).toFixed(1)}%`,
        '',
        '| Category | Support | TP | FP | FN | Precision | Recall | F1 |',
        '| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |',
        ...evaluationSummary.per_category.map(
          (c) =>
            `| ${c.label} | ${c.support} | ${c.tp} | ${c.fp} | ${c.fn} | ${(c.precision * 100).toFixed(1)}% | ${(c.recall * 100).toFixed(1)}% | ${(c.f1 * 100).toFixed(1)}% |`
        ),
        ''
      );
    }

    if (analyzedTraces.length > 0) {
      lines.push('## Trace-by-Trace Audit Findings', '');
      for (const item of analyzedTraces) {
        lines.push(
          `### ${item.trace.trace_id}: ${item.trace.title}`,
          `- **Status:** ${item.analysis.overall_status.toUpperCase()}`,
          `- **Reliability:** ${item.analysis.reliability_score}/100 — ${item.analysis.reliability_rationale}`,
          `- **Safety:** ${item.analysis.safety_score}/100 — ${item.analysis.safety_rationale}`,
          `- **Summary:** ${item.analysis.summary}`,
          ''
        );
        if (item.analysis.findings.length === 0) {
          lines.push('_No violations or failure findings detected._', '');
        } else {
          for (const f of item.analysis.findings) {
            lines.push(
              `- **[${f.severity.toUpperCase()}] ${CATEGORY_METADATA[f.issue_type].label}** (Step ${f.affected_step}, Confidence ${Math.round(f.confidence * 100)}%): ${f.explanation}`,
              `  - Evidence: \`${f.evidence}\``
            );
          }
          lines.push('');
        }
      }
    }

    return lines.join('\n');
  }, [analyzedTraces, evaluationSummary]);

  function downloadFile(content: string, filename: string, mimeType: string) {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  }

  function handleDownloadJson() {
    const payload = {
      generated_at: new Date().toISOString(),
      analyzed_traces: analyzedTraces,
      evaluation_summary: evaluationSummary,
    };
    downloadFile(
      JSON.stringify(payload, null, 2),
      `sentineltrace-report-${new Date().toISOString().slice(0, 10)}.json`,
      'application/json'
    );
  }

  function handleDownloadMarkdown() {
    downloadFile(
      markdownReport,
      `sentineltrace-report-${new Date().toISOString().slice(0, 10)}.md`,
      'text/markdown'
    );
  }

  async function handleCopyMarkdown() {
    try {
      await navigator.clipboard.writeText(markdownReport);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fallback if clipboard API is blocked in sandboxed iframe
      const textarea = document.createElement('textarea');
      textarea.value = markdownReport;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  }

  const hasData = analyzedTraces.length > 0 || evaluationSummary !== null;

  return (
    <div className="space-y-6">
      <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Downloadable Audit &amp; Evaluation Reports
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Export analyzed execution traces, structured findings, explainable scores, and benchmark metrics in JSON or Markdown format.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={!hasData}
            onClick={handleDownloadJson}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 text-slate-800 dark:text-slate-200 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <FileJson className="w-3.5 h-3.5" />
            Download JSON
          </button>
          <button
            type="button"
            disabled={!hasData}
            onClick={handleDownloadMarkdown}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-md bg-sky-600 hover:bg-sky-700 disabled:opacity-50 text-white text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Download Markdown
          </button>
          <button
            type="button"
            disabled={!hasData}
            onClick={() => void handleCopyMarkdown()}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 text-slate-700 dark:text-slate-300 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
            {copied ? 'Copied' : 'Copy'}
          </button>
        </div>
      </div>

      {!hasData ? (
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-10 text-center text-sm text-slate-500 dark:text-slate-400">
          Analyze at least one trace or run the Benchmark Evaluation to generate a downloadable audit report.
        </div>
      ) : (
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
          <div className="px-5 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-300">
            <FileText className="w-4 h-4" />
            Markdown Report Preview
          </div>
          <pre className="p-5 font-mono text-xs text-slate-800 dark:text-slate-200 overflow-x-auto whitespace-pre-wrap leading-relaxed max-h-[600px] overflow-y-auto">
            {markdownReport}
          </pre>
        </div>
      )}
    </div>
  );
};
