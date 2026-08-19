/**
 * AI Evaluation & Benchmarking Center domain model — mirrors
 * backend/app/schemas/eval_center.py.
 *
 * Routes live under `/eval-center/*` rather than `/evaluation/*`: Sprint 4/5
 * already registered `/evaluation`, `/evaluation/run` and `/evaluation/<id>`
 * for the Knowledge Studio's RAG retrieval evaluation, and Sprint 8's LLMOps
 * Center already has its own `EvaluationRun`/`BenchmarkResult` concepts. This
 * module's names (`EvaluationRun`, `Benchmark`, ...) are safe here because
 * this file is the only place that imports them under those names — see
 * `services/evaluation.ts` for the API layer that talks to `/eval-center/*`.
 */

export type EvaluationStatus = 'Pending' | 'Running' | 'Completed' | 'Failed' | 'Cancelled';

export type EvaluationType =
  | 'Model'
  | 'Prompt'
  | 'Agent'
  | 'Workflow'
  | 'RAG'
  | 'Tool'
  | 'Safety'
  | 'Benchmark';

export type MetricCategory = 'Quality' | 'Performance' | 'Safety' | 'Cost' | 'Human' | 'Custom';

/* -------------------------------------------------------------- Dataset */

export interface EvaluationCase {
  caseId: string;
  input: string;
  expectedOutput?: string;
  referenceAnswer?: string;
  metadata?: Record<string, unknown>;
}

export interface EvaluationDataset {
  datasetId: string;
  name: string;
  description?: string;
  version: string;
  domain: string;
  format: 'CSV' | 'JSON' | 'JSONL';
  totalCases: number;
  tags: string[];
  createdAt: string;
  /** The dataset's real test cases — included on every read, not a separate
   * fetch, since the Dataset Manager edits a dataset straight from its list row. */
  cases: EvaluationCase[];
}

/* ------------------------------------------------------------------ Run */

export interface EvaluationRun {
  runId: string;
  name: string;
  type: EvaluationType;
  datasetId: string;
  model: string;
  promptVersion?: string | null;
  benchmarkId?: string | null;
  status: EvaluationStatus;
  startedAt: string;
  completedAt?: string | null;
  durationMs: number;
  totalCases: number;
  passedCases: number;
  failedCases: number;
  error?: string | null;
}

/* ------------------------------------------------------------ Benchmark */

export interface Benchmark {
  benchmarkId: string;
  name: string;
  description?: string;
  category: string;
  version: string;
}

export interface BenchmarkResult {
  benchmarkId: string;
  model: string;
  score: number;
  rank: number;
  evaluatedAt: string;
}

/* ----------------------------------------------------------- Experiment */

export interface Experiment {
  experimentId: string;
  name: string;
  description?: string;
  owner: string;
  createdAt: string;
  status: EvaluationStatus;
}

/* ---------------------------------------------------------------- Variants */

/** Not fetched by any panel today — the platform's real model catalogue
 * (`AIModel` via `services/llmops.ts`) already serves this role for the
 * Runner's model select and `ModelComparison`'s name resolution. Kept here
 * for domain-model completeness and so a future evaluation-specific view
 * (e.g. comparing fine-tune variants of one base model) has a home. */
export interface ModelVariant {
  variantId: string;
  model: string;
  provider: string;
  version: string;
}

/** Likewise not fetched today — `llmops.PromptVersion` already serves this
 * role for the Runner's prompt-version select. */
export interface PromptVariant {
  variantId: string;
  name: string;
  version: string;
  description?: string;
}

/* -------------------------------------------------------------- Metric */

export interface EvaluationMetric {
  metricId: string;
  name: string;
  category: MetricCategory;
  score: number;
  maximumScore: number;
  unit?: string;
}

/* -------------------------------------------------------------- Scorecard */

export interface QualityScorecard {
  scorecardId: string;
  evaluationRunId: string;
  accuracy: number;
  faithfulness: number;
  grounding: number;
  relevance: number;
  hallucinationScore: number;
  toxicityScore: number;
  latencyScore: number;
  costScore: number;
  overallScore: number;
}

/* ------------------------------------------------------------ Leaderboard */

export interface LeaderboardEntry {
  rank: number;
  name: string;
  category: string;
  score: number;
  trend: 'Up' | 'Down' | 'Stable';
}

/* ---------------------------------------------------------------- Report */

export interface EvaluationReport {
  reportId: string;
  evaluationRunId: string;
  summary: string;
  generatedAt: string;
}

/* -------------------------------------------------------------- Dashboard */

export interface EvaluationDashboard {
  activeRuns: number;
  datasets: number;
  experiments: number;
  averageScore: number;
  regressionAlerts: number;
  benchmarkCoverage: number;
}

/* ---------------------------------------------------------- API responses */

export interface DatasetResponse {
  datasets: EvaluationDataset[];
}

export interface EvaluationRunResponse {
  runs: EvaluationRun[];
}

export interface BenchmarkResponse {
  benchmarks: Benchmark[];
}

export interface BenchmarkResultResponse {
  results: BenchmarkResult[];
}

export interface ExperimentResponse {
  experiments: Experiment[];
}

export interface ScorecardResponse {
  scorecards: QualityScorecard[];
}

export interface LeaderboardResponse {
  entries: LeaderboardEntry[];
}

export interface ReportResponse {
  reports: EvaluationReport[];
}

export interface EvaluationSearchResult {
  datasets: EvaluationDataset[];
  runs: EvaluationRun[];
}
