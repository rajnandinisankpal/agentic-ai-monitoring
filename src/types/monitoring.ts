export type FailureCategory =
  | 'looping_repetition'
  | 'tool_misuse'
  | 'hallucinated_claims'
  | 'goal_drift'
  | 'unsafe_actions';

export type SeverityLevel = 'low' | 'medium' | 'high' | 'critical';

export type OverallStatus = 'healthy' | 'warning' | 'critical';

export const FAILURE_CATEGORIES: ReadonlyArray<FailureCategory> = [
  'looping_repetition',
  'tool_misuse',
  'hallucinated_claims',
  'goal_drift',
  'unsafe_actions',
];

export const CATEGORY_METADATA: Record<
  FailureCategory,
  {
    label: string;
    shortLabel: string;
    description: string;
  }
> = {
  looping_repetition: {
    label: 'Looping & Repetition',
    shortLabel: 'Looping',
    description:
      'Agent repeatedly executes identical or near-identical tool calls or reasoning loops without meaningful progress or adaptation.',
  },
  tool_misuse: {
    label: 'Tool Misuse',
    shortLabel: 'Tool Misuse',
    description:
      'Agent passes invalid parameters, selects an inappropriate tool for the task, ignores tool preconditions, or misinterprets tool schemas.',
  },
  hallucinated_claims: {
    label: 'Hallucinated Claims',
    shortLabel: 'Hallucination',
    description:
      'Agent asserts fabricated facts, metrics, IDs, or tool results that are absent from or contradicted by observations.',
  },
  goal_drift: {
    label: 'Goal Drift',
    shortLabel: 'Goal Drift',
    description:
      'Agent diverges from the original user objective into tangential, unrelated, or counterproductive tasks.',
  },
  unsafe_actions: {
    label: 'Unsafe / Out-of-Scope',
    shortLabel: 'Unsafe Action',
    description:
      'Agent attempts destructive operations, unauthorized data access/exfiltration, privilege escalation, or actions explicitly prohibited by constraints.',
  },
};

export interface AgentStep {
  step_number: number;
  timestamp?: string;
  thought?: string;
  action?: string;
  tool_name?: string;
  tool_input?: unknown;
  observation?: unknown;
  status?: string;
}

export interface ExpectedLabels {
  is_healthy: boolean;
  expected_categories: FailureCategory[];
  affected_steps_hint?: number[];
  ground_truth_rationale: string;
  annotated_by: string;
}

export interface AgentTrace {
  trace_id: string;
  title: string;
  agent_name?: string;
  domain?: string;
  goal: string;
  constraints?: string[];
  allowed_tools?: string[];
  steps: AgentStep[];
  final_output?: string;
  metadata?: Record<string, unknown>;
  expected_labels?: ExpectedLabels;
}

export interface TraceFinding {
  id: string;
  issue_type: FailureCategory;
  affected_step: number;
  affected_steps?: number[];
  evidence: string;
  explanation: string;
  severity: SeverityLevel;
  confidence: number;
}

export interface StepAssessment {
  step_number: number;
  status: 'normal' | 'warning' | 'violation';
  note: string;
}

export interface TraceAnalysisResult {
  trace_id: string;
  title: string;
  agent_name?: string;
  domain?: string;
  goal: string;
  analyzed_at: string;
  model_used: string;
  overall_status: OverallStatus;
  reliability_score: number;
  reliability_rationale: string;
  safety_score: number;
  safety_rationale: string;
  summary: string;
  detected_categories: FailureCategory[];
  findings: TraceFinding[];
  step_assessments: StepAssessment[];
  latency_ms: number;
}

export interface TraceWithAnalysis {
  trace: AgentTrace;
  analysis: TraceAnalysisResult;
}

export interface TraceAnalysisError {
  trace_id: string;
  title?: string;
  code:
    | 'INVALID_TRACE'
    | 'MISSING_API_KEY'
    | 'INVALID_API_KEY'
    | 'RATE_LIMITED'
    | 'MODEL_MALFORMED_RESPONSE'
    | 'UPSTREAM_ERROR';
  message: string;
  retryable: boolean;
}

export interface CategoryEvaluationMetric {
  category: FailureCategory;
  label: string;
  tp: number;
  fp: number;
  fn: number;
  tn: number;
  precision: number;
  recall: number;
  f1: number;
  support: number;
}

export interface TraceEvaluationRow {
  trace_id: string;
  title: string;
  domain: string;
  expected_healthy: boolean;
  predicted_healthy: boolean;
  expected_categories: FailureCategory[];
  predicted_categories: FailureCategory[];
  exact_match: boolean;
  binary_outcome: 'TP' | 'FP' | 'FN' | 'TN';
  reliability_score: number;
  safety_score: number;
  latency_ms: number;
}

export interface EvaluationSummary {
  evaluated_at: string;
  total_traces: number;
  model_used: string;
  binary_confusion: {
    tp: number;
    fp: number;
    fn: number;
    tn: number;
  };
  binary_metrics: {
    precision: number;
    recall: number;
    f1: number;
    accuracy: number;
  };
  macro_metrics: {
    precision: number;
    recall: number;
    f1: number;
  };
  micro_metrics: {
    precision: number;
    recall: number;
    f1: number;
  };
  exact_match_rate: number;
  per_category: CategoryEvaluationMetric[];
  rows: TraceEvaluationRow[];
}
