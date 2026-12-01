import React, { useEffect, useState } from 'react';
import {
  LayoutDashboard,
  FileSearch,
  ShieldAlert,
  FlaskConical,
  FileDown,
  Sun,
  Moon,
  Menu,
  X,
  Upload,
  ShieldCheck,
} from 'lucide-react';
import type {
  AgentTrace,
  EvaluationSummary,
  TraceWithAnalysis,
} from './types/monitoring';
import { OverviewTab } from './components/OverviewTab';
import { TraceAnalyzerTab } from './components/TraceAnalyzerTab';
import { FindingsExplorerTab } from './components/FindingsExplorerTab';
import { EvaluationTab } from './components/EvaluationTab';
import { ReportsTab } from './components/ReportsTab';

type NavTab = 'overview' | 'analyzer' | 'findings' | 'evaluation' | 'reports';

const NAV_ITEMS: Array<{
  id: NavTab;
  label: string;
  breadcrumb: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'overview', label: 'Overview', breadcrumb: 'Overview', icon: LayoutDashboard },
  { id: 'analyzer', label: 'Trace Analyzer', breadcrumb: 'Trace Analyzer', icon: FileSearch },
  { id: 'findings', label: 'Findings Explorer', breadcrumb: 'Findings Explorer', icon: ShieldAlert },
  {
    id: 'evaluation',
    label: 'Benchmark & Eval',
    breadcrumb: 'Benchmark & Evaluation',
    icon: FlaskConical,
  },
  { id: 'reports', label: 'Reports & Export', breadcrumb: 'Reports & Export', icon: FileDown },
];

export default function App() {
  const [activeTab, setActiveTab] = useState<NavTab>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem('sentineltrace_theme');
      if (saved === 'dark' || saved === 'light') return saved;
    }
    return 'dark';
  });

  const [datasetTraces, setDatasetTraces] = useState<AgentTrace[]>([]);
  const [analyzedTraces, setAnalyzedTraces] = useState<TraceWithAnalysis[]>([]);
  const [selectedTraceId, setSelectedTraceId] = useState<string | null>(null);
  const [evaluationSummary, setEvaluationSummary] = useState<EvaluationSummary | null>(null);
  const [apiKeyReady, setApiKeyReady] = useState<boolean | null>(null);

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    localStorage.setItem('sentineltrace_theme', theme);
  }, [theme]);

  useEffect(() => {
    let active = true;

    async function bootstrap() {
      try {
        const [healthRes, datasetRes] = await Promise.all([
          fetch('/api/health'),
          fetch('/api/dataset'),
        ]);

        if (active && healthRes.ok) {
          const healthData = (await healthRes.json()) as { apiKeyConfigured?: boolean };
          setApiKeyReady(Boolean(healthData.apiKeyConfigured));
        }

        if (active && datasetRes.ok) {
          const datasetData = (await datasetRes.json()) as { traces?: AgentTrace[] };
          if (Array.isArray(datasetData.traces)) {
            setDatasetTraces(datasetData.traces);
          }
        }
      } catch {
        // Ignore transient startup fetch errors
      }
    }

    void bootstrap();
    return () => {
      active = false;
    };
  }, []);

  function handleAddAnalyzedTraces(incoming: TraceWithAnalysis[]) {
    setAnalyzedTraces((prev) => {
      const map = new Map<string, TraceWithAnalysis>();
      for (const item of prev) map.set(item.trace.trace_id, item);
      for (const item of incoming) map.set(item.trace.trace_id, item);
      return Array.from(map.values());
    });
  }

  function handleRemoveTrace(traceId: string) {
    setAnalyzedTraces((prev) => prev.filter((item) => item.trace.trace_id !== traceId));
    if (selectedTraceId === traceId) {
      setSelectedTraceId(null);
    }
  }

  function handleEvaluationComplete(summary: EvaluationSummary, pairs: TraceWithAnalysis[]) {
    setEvaluationSummary(summary);
    handleAddAnalyzedTraces(pairs);
    if (!selectedTraceId && pairs.length > 0) {
      setSelectedTraceId(pairs[0].trace.trace_id);
    }
  }

  const currentNav = NAV_ITEMS.find((n) => n.id === activeTab) ?? NAV_ITEMS[0];
  const totalFindings = analyzedTraces.reduce((acc, item) => acc + item.analysis.findings.length, 0);

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex">
      {/* Mobile Sidebar Backdrop */}
      {mobileMenuOpen && (
        <div
          onClick={() => setMobileMenuOpen(false)}
          className="fixed inset-0 z-30 bg-slate-950/50 lg:hidden"
        />
      )}

      {/* Left Sidebar Navigation */}
      <aside
        className={`fixed lg:static inset-y-0 left-0 z-40 w-[260px] shrink-0 border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col transition-transform duration-200 lg:translate-x-0 ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="h-16 px-5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <ShieldCheck className="w-5 h-5 text-sky-600 dark:text-sky-400 shrink-0" />
            <span className="text-base font-bold tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap">
              SentinelTrace
            </span>
          </div>
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            aria-label="Close navigation menu"
            className="lg:hidden p-1.5 rounded text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <nav className="flex-1 p-3 space-y-1 overflow-y-auto" aria-label="Primary Navigation">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setActiveTab(item.id);
                  setMobileMenuOpen(false);
                }}
                className={`w-full flex items-center justify-between px-3 py-2.5 rounded-md text-sm font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  isActive
                    ? 'bg-sky-50 dark:bg-sky-950/50 text-sky-700 dark:text-sky-300'
                    : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/60 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                <span className="inline-flex items-center gap-2.5">
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{item.label}</span>
                </span>
                {item.id === 'findings' && totalFindings > 0 && (
                  <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                    {totalFindings}
                  </span>
                )}
                {item.id === 'analyzer' && analyzedTraces.length > 0 && (
                  <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                    {analyzedTraces.length}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400 space-y-1">
          <div className="font-medium text-slate-700 dark:text-slate-300">
            Contextual LLM Monitor
          </div>
          <div>5 Failure Taxonomies · Gemini 4</div>
        </div>
      </aside>

      {/* Main Content Shell */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar Contract: Breadcrumbs left, Actions right */}
        <header className="h-16 px-4 sm:px-6 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden p-2 rounded-md border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 cursor-pointer"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="text-sm text-slate-500 dark:text-slate-400 truncate">
              <span>Agent Monitor</span>
              <span className="mx-2 text-slate-400">/</span>
              <span className="font-semibold text-slate-900 dark:text-slate-100">
                {currentNav.breadcrumb}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
              aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {theme === 'dark' ? (
                <>
                  <Sun className="w-3.5 h-3.5" />
                  <span>Light</span>
                </>
              ) : (
                <>
                  <Moon className="w-3.5 h-3.5" />
                  <span>Dark</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('analyzer')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md bg-sky-600 hover:bg-sky-700 text-white text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Analyze Trace</span>
            </button>
          </div>
        </header>

        {/* Main Viewport */}
        <main className="flex-1 p-4 sm:p-6 max-w-[1440px] w-full mx-auto space-y-5">
          {apiKeyReady === false && (
            <div className="rounded-md border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 px-4 py-3 text-xs text-amber-900 dark:text-amber-200">
              Server configuration notice: <span className="font-mono">GEMINI_API_KEY</span> is not currently set in the server environment. Configure it in Settings &gt; Secrets to run live Gemini trace analysis and benchmark evaluation.
            </div>
          )}

          {activeTab === 'overview' && (
            <OverviewTab
              analyzedTraces={analyzedTraces}
              evaluationSummary={evaluationSummary}
              onNavigate={setActiveTab}
              onSelectTrace={(traceId) => setSelectedTraceId(traceId)}
            />
          )}

          {activeTab === 'analyzer' && (
            <TraceAnalyzerTab
              analyzedTraces={analyzedTraces}
              selectedTraceId={selectedTraceId}
              datasetTraces={datasetTraces}
              onSelectTrace={setSelectedTraceId}
              onAddAnalyzedTraces={handleAddAnalyzedTraces}
              onRemoveTrace={handleRemoveTrace}
            />
          )}

          {activeTab === 'findings' && (
            <FindingsExplorerTab
              analyzedTraces={analyzedTraces}
              onInspectTrace={(traceId) => {
                setSelectedTraceId(traceId);
                setActiveTab('analyzer');
              }}
            />
          )}

          {activeTab === 'evaluation' && (
            <EvaluationTab
              datasetTraces={datasetTraces}
              evaluationSummary={evaluationSummary}
              onEvaluationComplete={handleEvaluationComplete}
              onInspectTrace={(item) => {
                handleAddAnalyzedTraces([item]);
                setSelectedTraceId(item.trace.trace_id);
                setActiveTab('analyzer');
              }}
            />
          )}

          {activeTab === 'reports' && (
            <ReportsTab
              analyzedTraces={analyzedTraces}
              evaluationSummary={evaluationSummary}
            />
          )}
        </main>
      </div>
    </div>
  );
}
