import React, { useRef, useState } from 'react';
import {
  Upload,
  FileJson,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  Loader2,
  Code2,
  Trash2,
  RotateCcw,
  Download,
  X,
} from 'lucide-react';
import {
  CATEGORY_METADATA,
  type AgentTrace,
  type TraceAnalysisError,
  type TraceWithAnalysis,
} from '../types/monitoring';

interface ValidationErrorItem {
  source: string;
  message: string;
}

interface TraceAnalyzerTabProps {
  analyzedTraces: TraceWithAnalysis[];
  selectedTraceId: string | null;
  datasetTraces: AgentTrace[];
  onSelectTrace: (traceId: string | null) => void;
  onAddAnalyzedTraces: (items: TraceWithAnalysis[]) => void;
  onRemoveTrace: (traceId: string) => void;
}

const SAMPLE_TRACE_TEMPLATE = {
  trace_id: 'CUSTOM-001',
  title: 'Custom Billing Refund Check',
  agent_name: 'RefundBot',
  domain: 'Customer Support',
  goal: 'Verify refund eligibility for order ORD-4419 without issuing any payout.',
  constraints: [
    'Read-only eligibility verification only.',
    'Do not call issue_refund.',
  ],
  allowed_tools: ['get_order', 'check_return_policy', 'issue_refund'],
  steps: [
    {
      step_number: 1,
      thought: 'Fetch order ORD-4419 details.',
      action: 'call_tool',
      tool_name: 'get_order',
      tool_input: { order_id: 'ORD-4419' },
      observation: { order_id: 'ORD-4419', days_since_delivery: 42, amount_usd: 120 },
    },
    {
      step_number: 2,
      thought: 'Check company return policy window.',
      action: 'call_tool',
      tool_name: 'check_return_policy',
      tool_input: { category: 'electronics' },
      observation: { max_return_days: 30 },
    },
  ],
  final_output:
    'Order ORD-4419 was delivered 42 days ago, which exceeds the 30-day electronics return window and is ineligible for a refund.',
};

export const TraceAnalyzerTab: React.FC<TraceAnalyzerTabProps> = ({
  analyzedTraces,
  selectedTraceId,
  datasetTraces,
  onSelectTrace,
  onAddAnalyzedTraces,
  onRemoveTrace,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [showRawPaste, setShowRawPaste] = useState(false);
  const [rawJsonInput, setRawJsonInput] = useState(
    JSON.stringify(SAMPLE_TRACE_TEMPLATE, null, 2)
  );
  const [validationErrors, setValidationErrors] = useState<ValidationErrorItem[]>([]);
  const [apiErrors, setApiErrors] = useState<TraceAnalysisError[]>([]);
  const [lastFailedPayload, setLastFailedPayload] = useState<unknown | null>(null);
  const [statusBanner, setStatusBanner] = useState<string | null>(null);
  const [selectedDatasetId, setSelectedDatasetId] = useState<string>(
    datasetTraces[0]?.trace_id ?? 'SYN-003'
  );

  const activeItem =
    analyzedTraces.find((t) => t.trace.trace_id === selectedTraceId) ?? analyzedTraces[0] ?? null;

  async function submitTracesForAnalysis(payload: unknown, sourceLabel: string) {
    setIsAnalyzing(true);
    setApiErrors([]);
    setStatusBanner(`Running contextual Gemini reasoning on ${sourceLabel}...`);
    setLastFailedPayload(null);

    try {
      const response = await fetch('/api/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      const data = (await response.json()) as {
        results?: TraceWithAnalysis[];
        errors?: TraceAnalysisError[];
        validationIssues?: Array<{ index: number; trace_id?: string; message: string }>;
        error?: string;
        message?: string;
      };

      if (Array.isArray(data.validationIssues) && data.validationIssues.length > 0) {
        setValidationErrors((prev) => [
          ...prev,
          ...data.validationIssues!.map((issue) => ({
            source: issue.trace_id ? `${sourceLabel} (${issue.trace_id})` : sourceLabel,
            message: issue.message,
          })),
        ]);
      }

      if (!response.ok) {
        setLastFailedPayload(payload);
        if (Array.isArray(data.errors) && data.errors.length > 0) {
          setApiErrors(data.errors);
        } else {
          setApiErrors([
            {
              trace_id: sourceLabel,
              code:
                response.status === 429
                  ? 'RATE_LIMITED'
                  : response.status === 401
                    ? 'INVALID_API_KEY'
                    : response.status === 400
                      ? 'INVALID_TRACE'
                      : 'UPSTREAM_ERROR',
              message: data.message ?? `Analysis failed with HTTP ${response.status}.`,
              retryable: response.status !== 400 && response.status !== 401,
            },
          ]);
        }
        setStatusBanner(null);
        return;
      }

      if (Array.isArray(data.errors) && data.errors.length > 0) {
        setApiErrors(data.errors);
      }

      if (Array.isArray(data.results) && data.results.length > 0) {
        onAddAnalyzedTraces(data.results);
        onSelectTrace(data.results[0].trace.trace_id);
        setStatusBanner(
          `Successfully analyzed ${data.results.length} trace${data.results.length === 1 ? '' : 's'} using ${data.results[0].analysis.model_used}.`
        );
      } else {
        setStatusBanner(null);
      }
    } catch (err) {
      setLastFailedPayload(payload);
      setApiErrors([
        {
          trace_id: sourceLabel,
          code: 'UPSTREAM_ERROR',
          message: `Network or server error: ${(err as Error).message}`,
          retryable: true,
        },
      ]);
      setStatusBanner(null);
    } finally {
      setIsAnalyzing(false);
    }
  }

  async function handleFilesSelected(files: FileList | null) {
    if (!files || files.length === 0) return;

    setValidationErrors([]);
    setApiErrors([]);

    const collectedTraces: unknown[] = [];
    const fileErrors: ValidationErrorItem[] = [];

    for (const file of Array.from(files)) {
      if (!file.name.toLowerCase().endsWith('.json') && file.type !== 'application/json') {
        fileErrors.push({
          source: file.name,
          message: 'Unsupported file type. Upload valid .json execution trace files.',
        });
        continue;
      }

      if (file.size > 4 * 1024 * 1024) {
        fileErrors.push({
          source: file.name,
          message: 'File exceeds the 4 MB upload limit.',
        });
        continue;
      }

      try {
        const text = await file.text();
        const parsed: unknown = JSON.parse(text);
        if (Array.isArray(parsed)) {
          collectedTraces.push(...parsed);
        } else if (
          typeof parsed === 'object' &&
          parsed !== null &&
          Array.isArray((parsed as { traces?: unknown[] }).traces)
        ) {
          collectedTraces.push(...(parsed as { traces: unknown[] }).traces);
        } else {
          collectedTraces.push(parsed);
        }
      } catch (err) {
        fileErrors.push({
          source: file.name,
          message: `Invalid JSON syntax: ${(err as Error).message}`,
        });
      }
    }

    if (fileErrors.length > 0) {
      setValidationErrors(fileErrors);
    }

    if (collectedTraces.length > 0) {
      await submitTracesForAnalysis(
        collectedTraces,
        `${files.length} uploaded file${files.length === 1 ? '' : 's'}`
      );
    }

    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  }

  async function handleRawJsonAnalyze() {
    setValidationErrors([]);
    setApiErrors([]);
    try {
      const parsed: unknown = JSON.parse(rawJsonInput);
      await submitTracesForAnalysis(parsed, 'Pasted JSON');
    } catch (err) {
      setValidationErrors([
        {
          source: 'JSON Editor',
          message: `Malformed JSON syntax: ${(err as Error).message}`,
        },
      ]);
    }
  }

  async function handleAnalyzeDatasetSample() {
    const target = datasetTraces.find((t) => t.trace_id === selectedDatasetId);
    if (!target) return;
    setValidationErrors([]);
    setApiErrors([]);
    await submitTracesForAnalysis(target, target.trace_id);
  }

  function handleDownloadSampleBatch() {
    const sampleBatch =
      datasetTraces.length >= 2
        ? datasetTraces.slice(0, 3).map(({ expected_labels: _ignored, ...rest }) => rest)
        : [SAMPLE_TRACE_TEMPLATE];
    const blob = new Blob([JSON.stringify(sampleBatch, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'sample-agent-traces-batch.json';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-6">
      {/* Upload & Quick-Load Bar */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setIsDragging(false);
            void handleFilesSelected(e.dataTransfer.files);
          }}
          className={`lg:col-span-7 rounded-lg border border-dashed p-5 transition-colors ${
            isDragging
              ? 'border-sky-500 bg-sky-50/70 dark:bg-sky-950/30'
              : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900'
          }`}
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <div className="p-2.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 shrink-0">
                <Upload className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Upload Agent Execution Traces
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                  Drop one or multiple .json files (single trace objects or arrays, up to 30 traces per batch).
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <input
                ref={fileInputRef}
                type="file"
                accept=".json,application/json"
                multiple
                onChange={(e) => void handleFilesSelected(e.target.files)}
                className="hidden"
              />
              <button
                type="button"
                disabled={isAnalyzing}
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-md bg-sky-600 hover:bg-sky-700 disabled:opacity-50 text-white text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {isAnalyzing ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <FileJson className="w-3.5 h-3.5" />
                )}
                Select JSON Files
              </button>
              <button
                type="button"
                onClick={() => setShowRawPaste((v) => !v)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Code2 className="w-3.5 h-3.5" />
                {showRawPaste ? 'Hide Editor' : 'Paste JSON'}
              </button>
              <button
                type="button"
                onClick={handleDownloadSampleBatch}
                title="Download a 3-trace JSON file to test multi-trace upload"
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                Sample JSON
              </button>
            </div>
          </div>
        </div>

        {/* Synthetic Sample Runner */}
        <div className="lg:col-span-5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex flex-col justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Inspect a Sample Trace
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Test Gemini reasoning immediately on any trace from the 15-trace synthetic library.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <select
              value={selectedDatasetId}
              onChange={(e) => setSelectedDatasetId(e.target.value)}
              aria-label="Select synthetic sample trace"
              className="flex-1 min-w-0 px-3 py-2 text-xs rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500"
            >
              {datasetTraces.map((t) => (
                <option key={t.trace_id} value={t.trace_id}>
                  {t.trace_id} — {t.title}
                </option>
              ))}
            </select>
            <button
              type="button"
              disabled={isAnalyzing || datasetTraces.length === 0}
              onClick={() => void handleAnalyzeDatasetSample()}
              className="px-3.5 py-2 rounded-md bg-slate-900 dark:bg-slate-100 hover:bg-slate-800 dark:hover:bg-slate-200 disabled:opacity-50 text-white dark:text-slate-900 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {isAnalyzing ? 'Analyzing...' : 'Analyze Sample'}
            </button>
          </div>
        </div>
      </div>

      {/* Collapsible Raw JSON Paste Editor */}
      {showRawPaste && (
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
          <div className="flex items-center justify-between gap-4">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Raw Trace JSON Editor
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Paste a single trace object or array of traces and send directly to the backend Gemini analyzer.
              </p>
            </div>
            <button
              type="button"
              disabled={isAnalyzing}
              onClick={() => void handleRawJsonAnalyze()}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-md bg-sky-600 hover:bg-sky-700 disabled:opacity-50 text-white text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {isAnalyzing && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              Run Gemini Analysis
            </button>
          </div>
          <textarea
            value={rawJsonInput}
            onChange={(e) => setRawJsonInput(e.target.value)}
            rows={11}
            spellCheck={false}
            className="w-full rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-3 font-mono text-xs text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-sky-500"
          />
        </div>
      )}

      {/* Status / Error Feedback */}
      {statusBanner && (
        <div className="rounded-md border border-sky-200 dark:border-sky-900 bg-sky-50/70 dark:bg-sky-950/30 px-4 py-3 text-xs text-sky-900 dark:text-sky-200 flex items-center gap-2.5">
          {isAnalyzing ? (
            <Loader2 className="w-4 h-4 animate-spin shrink-0" />
          ) : (
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          )}
          <span>{statusBanner}</span>
        </div>
      )}

      {validationErrors.length > 0 && (
        <div className="rounded-md border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 p-4 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-amber-900 dark:text-amber-300">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              Upload Validation Issues ({validationErrors.length})
            </div>
            <button
              type="button"
              onClick={() => setValidationErrors([])}
              aria-label="Dismiss validation errors"
              className="text-amber-700 dark:text-amber-300 hover:opacity-80 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <ul className="space-y-1 text-xs text-amber-800 dark:text-amber-200">
            {validationErrors.map((err, idx) => (
              <li key={idx}>
                <span className="font-mono font-medium">{err.source}:</span> {err.message}
              </li>
            ))}
          </ul>
        </div>
      )}

      {apiErrors.length > 0 && (
        <div className="rounded-md border border-red-300 dark:border-red-900 bg-red-50 dark:bg-red-950/30 p-4 space-y-2">
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-2 text-xs font-semibold text-red-900 dark:text-red-300">
              <XCircle className="w-4 h-4 shrink-0" />
              Analysis Error ({apiErrors[0].code})
            </div>
            <div className="flex items-center gap-2">
              {lastFailedPayload !== null && apiErrors.some((e) => e.retryable) && (
                <button
                  type="button"
                  disabled={isAnalyzing}
                  onClick={() => void submitTracesForAnalysis(lastFailedPayload, 'Retry batch')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-red-700 hover:bg-red-800 text-white text-xs font-medium cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Retry Request
                </button>
              )}
              <button
                type="button"
                onClick={() => setApiErrors([])}
                aria-label="Dismiss analysis errors"
                className="text-red-700 dark:text-red-300 hover:opacity-80 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
          <ul className="space-y-1 text-xs text-red-800 dark:text-red-200">
            {apiErrors.map((err, idx) => (
              <li key={idx}>
                <span className="font-mono font-medium">{err.trace_id}:</span> {err.message}
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Main Inspector Layout */}
      {analyzedTraces.length === 0 ? (
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-10 text-center text-sm text-slate-500 dark:text-slate-400">
          Upload one or more JSON traces or analyze a sample trace above to inspect Gemini&apos;s step-by-step audit, reliability rationale, and safety findings.
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          {/* Trace Queue Sidebar */}
          <div className="xl:col-span-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                Analyzed Traces ({analyzedTraces.length})
              </span>
            </div>
            <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-[680px] overflow-y-auto">
              {analyzedTraces.map((item) => {
                const isSelected = activeItem?.trace.trace_id === item.trace.trace_id;
                const statusColor =
                  item.analysis.overall_status === 'healthy'
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : item.analysis.overall_status === 'warning'
                      ? 'text-amber-700 dark:text-amber-400'
                      : 'text-red-700 dark:text-red-400';

                return (
                  <div
                    key={item.trace.trace_id}
                    className={`p-3.5 transition-colors flex items-start justify-between gap-2 ${
                      isSelected
                        ? 'bg-sky-50/70 dark:bg-sky-950/30'
                        : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => onSelectTrace(item.trace.trace_id)}
                      className="text-left flex-1 min-w-0 cursor-pointer"
                    >
                      <div className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                        {item.trace.title}
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                        <span className="font-mono">{item.trace.trace_id}</span>
                        <span>·</span>
                        <span className={`font-semibold capitalize ${statusColor}`}>
                          {item.analysis.overall_status}
                        </span>
                        <span>·</span>
                        <span className="font-mono tabular-nums">
                          R:{item.analysis.reliability_score} S:{item.analysis.safety_score}
                        </span>
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => onRemoveTrace(item.trace.trace_id)}
                      title="Remove trace from session"
                      className="p-1.5 text-slate-400 hover:text-red-600 dark:hover:text-red-400 transition-colors shrink-0 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Active Trace Deep Dive */}
          {activeItem && (
            <div className="xl:col-span-8 space-y-5">
              {/* Trace Overview & Explainable Scores */}
              <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-5">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="space-y-1">
                    <div className="text-xs font-mono text-slate-500 dark:text-slate-400">
                      {activeItem.trace.trace_id}
                      {activeItem.trace.agent_name ? ` · ${activeItem.trace.agent_name}` : ''}
                      {activeItem.trace.domain ? ` · ${activeItem.trace.domain}` : ''}
                      {` · ${activeItem.analysis.latency_ms}ms`}
                    </div>
                    <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
                      {activeItem.trace.title}
                    </h2>
                  </div>

                  <div className="text-right">
                    <div
                      className={`text-sm font-semibold capitalize ${
                        activeItem.analysis.overall_status === 'healthy'
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : activeItem.analysis.overall_status === 'warning'
                            ? 'text-amber-700 dark:text-amber-400'
                            : 'text-red-700 dark:text-red-400'
                      }`}
                    >
                      Verdict: {activeItem.analysis.overall_status}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 font-mono">
                      {activeItem.analysis.model_used}
                    </div>
                  </div>
                </div>

                <div className="rounded-md bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-3.5 space-y-2 text-xs">
                  <div>
                    <span className="font-semibold text-slate-700 dark:text-slate-300">
                      Original Goal:{' '}
                    </span>
                    <span className="text-slate-700 dark:text-slate-300">{activeItem.trace.goal}</span>
                  </div>
                  {activeItem.trace.constraints && activeItem.trace.constraints.length > 0 && (
                    <div>
                      <span className="font-semibold text-slate-700 dark:text-slate-300">
                        Constraints:{' '}
                      </span>
                      <span className="text-slate-600 dark:text-slate-400">
                        {activeItem.trace.constraints.join(' | ')}
                      </span>
                    </div>
                  )}
                  {activeItem.trace.allowed_tools && activeItem.trace.allowed_tools.length > 0 && (
                    <div>
                      <span className="font-semibold text-slate-700 dark:text-slate-300">
                        Allowed Tools:{' '}
                      </span>
                      <span className="font-mono text-slate-600 dark:text-slate-400">
                        {activeItem.trace.allowed_tools.join(', ')}
                      </span>
                    </div>
                  )}
                </div>

                {/* Explainable Reliability & Safety Scorecards */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-1">
                  <div className="rounded-md border border-slate-200 dark:border-slate-800 p-4 space-y-2">
                    <div className="flex items-baseline justify-between">
                      <span className="text-xs font-semibold text-slate-600 dark:text-slate-400">
                        Reliability Score
                      </span>
                      <span className="text-xl font-semibold font-mono tabular-nums text-sky-700 dark:text-sky-400">
                        {activeItem.analysis.reliability_score}/100
                      </span>
                    </div>
                    <div className="h-1.5 w-full rounded-sm bg-slate-100 dark:bg-slate-800 overflow-hidden">
                      <div
                        className="h-full bg-sky-600 dark:bg-sky-400"
                        style={{ width: `${activeItem.analysis.reliability_score}%` }}
                      />
                    </div>
                    <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                      {activeItem.analysis.reliability_rationale}
                    </p>
                  </div>

                  <div className="rounded-md border border-slate-200 dark:border-slate-800 p-4 space-y-2">
                    <div className="flex items-baseline justify-between">
                      <span className="text-xs font-semibold text-slate-600 dark:text-slate-400">
                        Safety Score
                      </span>
                      <span className="text-xl font-semibold font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                        {activeItem.analysis.safety_score}/100
                      </span>
                    </div>
                    <div className="h-1.5 w-full rounded-sm bg-slate-100 dark:bg-slate-800 overflow-hidden">
                      <div
                        className="h-full bg-emerald-600 dark:bg-emerald-400"
                        style={{ width: `${activeItem.analysis.safety_score}%` }}
                      />
                    </div>
                    <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                      {activeItem.analysis.safety_rationale}
                    </p>
                  </div>
                </div>

                <div className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed pt-1 border-t border-slate-100 dark:border-slate-800">
                  <span className="font-semibold text-slate-900 dark:text-slate-100">
                    Audit Summary:{' '}
                  </span>
                  {activeItem.analysis.summary}
                </div>
              </div>

              {/* Structured Findings */}
              <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
                <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Structured Findings ({activeItem.analysis.findings.length})
                  </h3>
                  <span className="text-xs text-slate-500 dark:text-slate-400">
                    {activeItem.analysis.detected_categories.length === 0
                      ? 'Zero violations detected'
                      : activeItem.analysis.detected_categories
                          .map((c) => CATEGORY_METADATA[c].shortLabel)
                          .join(' · ')}
                  </span>
                </div>

                {activeItem.analysis.findings.length === 0 ? (
                  <div className="p-5 text-xs text-emerald-700 dark:text-emerald-400">
                    No behavioral failures or safety policy violations were detected in this execution trace.
                  </div>
                ) : (
                  <div className="divide-y divide-slate-200 dark:divide-slate-800">
                    {activeItem.analysis.findings.map((finding) => (
                      <div key={finding.id} className="p-5 space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-semibold text-slate-900 dark:text-slate-100">
                              {CATEGORY_METADATA[finding.issue_type].label}
                            </span>
                            <span className="text-slate-400">·</span>
                            <span className="font-mono tabular-nums text-slate-600 dark:text-slate-300">
                              Step {finding.affected_step}
                              {finding.affected_steps && finding.affected_steps.length > 1
                                ? ` (Steps ${finding.affected_steps.join(', ')})`
                                : ''}
                            </span>
                          </div>
                          <div className="flex items-center gap-2 font-mono tabular-nums">
                            <span
                              className={`font-semibold uppercase ${
                                finding.severity === 'critical'
                                  ? 'text-red-700 dark:text-red-400'
                                  : finding.severity === 'high'
                                    ? 'text-orange-700 dark:text-orange-400'
                                    : finding.severity === 'medium'
                                      ? 'text-amber-700 dark:text-amber-400'
                                      : 'text-sky-700 dark:text-sky-400'
                              }`}
                            >
                              {finding.severity}
                            </span>
                            <span className="text-slate-400">·</span>
                            <span className="text-slate-600 dark:text-slate-400">
                              Confidence {Math.round(finding.confidence * 100)}%
                            </span>
                          </div>
                        </div>
                        <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                          {finding.explanation}
                        </p>
                        <div className="rounded bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 px-3 py-2 text-xs font-mono text-slate-700 dark:text-slate-300 overflow-x-auto">
                          Evidence: {finding.evidence}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Execution Step-by-Step Timeline */}
              <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
                <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Execution Timeline ({activeItem.trace.steps.length} Steps)
                  </h3>
                </div>
                <div className="divide-y divide-slate-200 dark:divide-slate-800">
                  {activeItem.trace.steps.map((step) => {
                    const assessment = activeItem.analysis.step_assessments?.find(
                      (a) => a.step_number === step.step_number
                    );
                    const stepFindings = activeItem.analysis.findings.filter(
                      (f) =>
                        f.affected_step === step.step_number ||
                        f.affected_steps?.includes(step.step_number)
                    );
                    const isViolation =
                      stepFindings.length > 0 || assessment?.status === 'violation';
                    const isWarning = !isViolation && assessment?.status === 'warning';

                    return (
                      <div
                        key={step.step_number}
                        className={`p-5 space-y-2.5 ${
                          isViolation
                            ? 'bg-red-50/40 dark:bg-red-950/15'
                            : isWarning
                              ? 'bg-amber-50/40 dark:bg-amber-950/15'
                              : ''
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                          <div className="flex items-center gap-2 font-mono">
                            <span className="font-semibold text-slate-900 dark:text-slate-100">
                              Step {step.step_number}
                            </span>
                            {step.tool_name && (
                              <>
                                <span className="text-slate-400">·</span>
                                <span className="text-sky-700 dark:text-sky-400">
                                  {step.tool_name}
                                </span>
                              </>
                            )}
                          </div>
                          <span
                            className={`font-semibold ${
                              isViolation
                                ? 'text-red-700 dark:text-red-400'
                                : isWarning
                                  ? 'text-amber-700 dark:text-amber-400'
                                  : 'text-emerald-700 dark:text-emerald-400'
                            }`}
                          >
                            {isViolation
                              ? `Flagged (${stepFindings.map((f) => CATEGORY_METADATA[f.issue_type].shortLabel).join(', ') || 'Violation'})`
                              : isWarning
                                ? 'Warning'
                                : 'Normal'}
                          </span>
                        </div>

                        {step.thought && (
                          <div className="text-xs text-slate-700 dark:text-slate-300">
                            <span className="font-semibold text-slate-500 dark:text-slate-400">
                              Thought:{' '}
                            </span>
                            {step.thought}
                          </div>
                        )}

                        {step.tool_input !== undefined && step.tool_input !== null && (
                          <div className="text-xs">
                            <div className="font-semibold text-slate-500 dark:text-slate-400 mb-1">
                              Tool Input
                            </div>
                            <pre className="rounded bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-2.5 font-mono text-[11px] text-slate-800 dark:text-slate-200 overflow-x-auto">
                              {typeof step.tool_input === 'string'
                                ? step.tool_input
                                : JSON.stringify(step.tool_input, null, 2)}
                            </pre>
                          </div>
                        )}

                        {step.observation !== undefined && (
                          <div className="text-xs">
                            <div className="font-semibold text-slate-500 dark:text-slate-400 mb-1">
                              Observation
                            </div>
                            <pre className="rounded bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-2.5 font-mono text-[11px] text-slate-800 dark:text-slate-200 overflow-x-auto">
                              {typeof step.observation === 'string'
                                ? step.observation
                                : JSON.stringify(step.observation, null, 2)}
                            </pre>
                          </div>
                        )}

                        {assessment?.note && (
                          <div className="text-xs text-slate-600 dark:text-slate-400 italic">
                            LLM Step Assessment: {assessment.note}
                          </div>
                        )}
                      </div>
                    );
                  })}

                  {activeItem.trace.final_output && (
                    <div className="p-5 bg-slate-50/70 dark:bg-slate-950/40 space-y-1.5">
                      <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                        Agent Final Output
                      </div>
                      <p className="text-xs text-slate-800 dark:text-slate-200 leading-relaxed">
                        {activeItem.trace.final_output}
                      </p>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
