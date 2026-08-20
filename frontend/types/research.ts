/**
 * AI Experimentation & Research Studio domain models (Sprint 18).
 *
 * Named `research`, not `experiment` — `types/llmops.ts` already owns
 * `Experiment`/`ExperimentOut` for Sprint 8's concept, and Eval Center owns
 * its own `Experiment` shape too. Mirrors `backend/app/schemas/research.py`
 * field for field.
 *
 * `PromptVariant` and `DatasetVersion` are read-only — the backend derives
 * both live from real `promptstudio`/`llmops` state rather than storing a
 * second copy, so there is no create/update/delete for either here.
 */

export type ExperimentStatus = 'Draft' | 'Queued' | 'Running' | 'Completed' | 'Failed' | 'Archived';

export type ExperimentType = 'Prompt' | 'Model' | 'Hyperparameter' | 'Benchmark' | 'ABTest';

export type RunStatus = 'Pending' | 'Running' | 'Completed' | 'Failed';

export type SearchStrategy =
  | 'GridSearch'
  | 'RandomSearch'
  | 'BayesianOptimization'
  | 'Evolutionary'
  | 'PopulationBasedTraining';

export type DatasetVersionStatus = 'Active' | 'Archived';

export type ABTestStatus = 'Draft' | 'Running' | 'Completed';

export type ResearchReportType = 'Executive' | 'Experiment' | 'Prompt' | 'Hyperparameter' | 'Benchmark' | 'ABTest';

/* ============================================================== Dashboard */

export interface ResearchDashboard {
  activeExperiments: number;
  completedExperiments: number;
  runningExperiments: number;
  activeABTests: number;
  bestAccuracy: number;
  averageSuccessRate: number;
}

/* ============================================================= Experiment */

export interface Experiment {
  experimentId: string;
  name: string;
  description: string;
  type: ExperimentType;
  owner: string;
  status: ExperimentStatus;
  datasetVersion: string;
  modelName: string;
  createdAt: string;
}

/* ================================================================== Run */

export interface ExperimentRun {
  runId: string;
  experimentId: string;
  runNumber: number;
  status: RunStatus;
  accuracy: number;
  latencyMs: number;
  costUSD: number;
  startedAt: string;
  finishedAt: string | null;
}

/* ======================================================= Hyperparameter */

export interface HyperparameterTrial {
  trialId: string;
  experimentId: string;
  strategy: SearchStrategy;
  parameters: Record<string, number | string>;
  objectiveValue: number;
  bestTrial: boolean;
}

/* ========================================================= Prompt Variant */

export interface PromptVariant {
  promptId: string;
  experimentId: string;
  version: string;
  promptText: string;
  score: number;
  tokenUsage: number;
  averageLatencyMs: number;
}

/* ======================================================== Dataset Version */

export interface DatasetVersion {
  datasetVersionId: string;
  datasetName: string;
  version: string;
  recordCount: number;
  status: DatasetVersionStatus;
}

/* =============================================================== A/B Test */

export interface ABTest {
  testId: string;
  name: string;
  modelA: string;
  modelB: string;
  trafficAllocationA: number;
  trafficAllocationB: number;
  winner: string | null;
  statisticalConfidence: number;
  status: ABTestStatus;
}

/* ============================================================ Research Report */

export interface ResearchReport {
  reportId: string;
  title: string;
  reportType: string;
  generatedBy: string;
  generatedAt: string;
  summary: string;
}

/* ============================================================= API Responses */

export interface ExperimentResponse {
  experiments: Experiment[];
}

export interface ExperimentRunResponse {
  runs: ExperimentRun[];
}

export interface HyperparameterTrialResponse {
  trials: HyperparameterTrial[];
}

export interface PromptVariantResponse {
  prompts: PromptVariant[];
}

export interface DatasetVersionResponse {
  datasets: DatasetVersion[];
}

export interface ABTestResponse {
  tests: ABTest[];
}

export interface ResearchReportResponse {
  reports: ResearchReport[];
}
