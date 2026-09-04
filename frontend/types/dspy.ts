/**
 * DSPy pillar domain model — mirrors backend/app/schemas/dspy.py one-to-one.
 * Same camelCase-contract convention as `types/crewai.ts`.
 */

export type DspyModuleType = 'Predict' | 'ChainOfThought' | 'ReAct' | 'ProgramOfThought';
export type DspyProgramStatus = 'Draft' | 'Ready' | 'Running' | 'Failed';
export type DspyOptimizerName = 'BootstrapFewShot' | 'BootstrapFewShotWithRandomSearch' | 'MIPROv2' | 'COPRO';
export type DspyMetricName = 'exact_match' | 'contains' | 'f1';
export type DspyRunStatus = 'Running' | 'Completed' | 'Failed';
export type DspyDatasetKind = 'train' | 'dev' | 'test';
export type DspyFieldType = 'str' | 'int' | 'float' | 'bool' | 'list' | 'dict';

export interface DspyFieldSpec {
  name: string;
  description: string;
  type: DspyFieldType;
}

export interface DspySignature {
  signatureId: string;
  programId: string;
  name: string;
  instructions: string;
  inputFields: DspyFieldSpec[];
  outputFields: DspyFieldSpec[];
  createdAt: string;
  updatedAt: string;
}

export interface DspySignaturePayload {
  name: string;
  instructions: string;
  inputFields: DspyFieldSpec[];
  outputFields: DspyFieldSpec[];
}

export interface DspyProgram {
  programId: string;
  name: string;
  description: string;
  moduleType: DspyModuleType;
  llmProvider: string;
  llmModel: string;
  temperature: number;
  maxTokens: number;
  status: DspyProgramStatus;
  version: number;
  compiledOptimizer: string | null;
  bestScore: number | null;
  executions: number;
  avgDurationMs: number;
  successRate: number;
  createdAt: string;
  updatedAt: string;
  signature: DspySignature;
}

export interface DspyProgramPayload {
  name: string;
  description: string;
  moduleType: DspyModuleType;
  llmProvider: string;
  llmModel: string;
  temperature: number;
  maxTokens: number;
  signature: DspySignaturePayload;
}

export interface DspyExample {
  inputs: Record<string, unknown>;
  outputs: Record<string, unknown>;
}

export interface DspyDataset {
  datasetId: string;
  name: string;
  description: string;
  kind: DspyDatasetKind;
  examples: DspyExample[];
  exampleCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface DspyDatasetPayload {
  name: string;
  description: string;
  kind: DspyDatasetKind;
  examples: DspyExample[];
}

export interface DspyExecution {
  runId: string;
  programId: string;
  programName: string;
  input: Record<string, unknown>;
  output: Record<string, unknown>;
  success: boolean;
  durationMs: number;
  tokensUsed: number;
  promptTokens: number | null;
  completionTokens: number | null;
  trace: Record<string, unknown>[];
  error: string | null;
  triggeredBy: string | null;
  createdAt: string;
}

export interface DspyExecutionListResponse {
  executions: DspyExecution[];
  total: number;
}

export interface DspyEvaluationExampleResult {
  inputs: Record<string, unknown>;
  expected: Record<string, unknown>;
  predicted: Record<string, unknown>;
  correct: boolean;
}

export interface DspyEvaluationRun {
  runId: string;
  programId: string;
  programName: string;
  datasetId: string | null;
  datasetName: string | null;
  metric: string;
  status: DspyRunStatus;
  score: number | null;
  totalExamples: number;
  correctExamples: number;
  durationMs: number | null;
  details: DspyEvaluationExampleResult[];
  error: string | null;
  createdAt: string;
}

export interface DspyOptimizationRun {
  runId: string;
  programId: string;
  programName: string;
  datasetId: string | null;
  datasetName: string | null;
  optimizer: string;
  metric: string;
  status: DspyRunStatus;
  baselineScore: number | null;
  optimizedScore: number | null;
  demosCount: number | null;
  startedAt: string;
  completedAt: string | null;
  durationMs: number | null;
  log: string;
  error: string | null;
}

export interface DspyEngineStatus {
  engine: string;
  available: boolean;
  version: string | null;
  interpreter: string | null;
  detail: string;
}

export interface DspyRecentExecution {
  runId: string;
  programId: string;
  programName: string;
  success: boolean;
  durationMs: number;
  createdAt: string;
}

export interface DspyDashboard {
  totalPrograms: number;
  totalSignatures: number;
  totalDatasets: number;
  totalExecutions: number;
  executionsToday: number;
  successRate: number;
  totalOptimizationRuns: number;
  totalEvaluationRuns: number;
  avgEvaluationScore: number | null;
  engine: DspyEngineStatus;
  recentExecutions: DspyRecentExecution[];
}

export interface DspyProgramInsight {
  programId: string;
  programName: string;
  moduleType: string;
  runs: number;
  successRate: number;
  avgDurationMs: number;
  bestScore: number | null;
  version: number;
}

export interface DspyInsights {
  perProgram: DspyProgramInsight[];
}

export interface DspyLogEvent {
  id: string;
  channel: string;
  level: 'info' | 'success' | 'warning' | 'error';
  source: string;
  message: string;
  meta: Record<string, unknown>;
  createdAt: string;
}

export interface DspyLogResponse {
  events: DspyLogEvent[];
}
