/**
 * LLMOps & AI Model Lifecycle domain models (Sprint 8).
 *
 * Mirrors `backend/app/schemas/llmops.py` field for field — the model
 * registry, deployments, experiments, datasets, prompt versioning and
 * evaluation/benchmarking that make up the LLMOps Center.
 */

/* ============================================================ Foundation model */

export type ModelProvider =
  | 'OpenAI'
  | 'Anthropic'
  | 'Google'
  | 'Meta'
  | 'Microsoft'
  | 'Mistral'
  | 'DeepSeek'
  | 'Alibaba'
  | 'Moonshot'
  | 'xAI'
  | 'Cohere'
  | 'NVIDIA'
  | 'Custom';

export type ModelFamily =
  | 'GPT'
  | 'Claude'
  | 'Gemini'
  | 'Llama'
  | 'Qwen'
  | 'DeepSeek'
  | 'Mistral'
  | 'Gemma'
  | 'Phi'
  | 'Kimi'
  | 'Embedding'
  | 'Custom';

export type ModelType = 'Foundation' | 'FineTuned' | 'Embedding' | 'Vision' | 'Speech' | 'Multimodal';

export interface AIModel {
  modelId: string;
  name: string;
  provider: ModelProvider;
  family: ModelFamily;
  type: ModelType;
  version: string;
  description?: string;
  contextWindow: number;
  parameterCount?: string;
  license: string;
  owner: string;
  tags: string[];
  createdAt: string;
  updatedAt: string;
}

/* ================================================================= Model versions */

export interface ModelVersion {
  versionId: string;
  modelId: string;
  version: string;
  artifactUri: string;
  checksum: string;
  status: 'Draft' | 'Validated' | 'Production' | 'Archived';
  createdAt: string;
}

/* ===================================================================== Deployments */

export type DeploymentTarget =
  | 'Kubernetes'
  | 'vLLM'
  | 'Ollama'
  | 'Triton'
  | 'NIM'
  | 'TGI'
  | 'SageMaker'
  | 'VertexAI'
  | 'AzureAI'
  | 'Edge';

export type DeploymentStatus = 'Deploying' | 'Running' | 'Stopped' | 'Failed' | 'Updating';

export interface ModelDeployment {
  deploymentId: string;
  modelId: string;
  versionId: string;
  target: DeploymentTarget;
  endpoint: string;
  replicas: number;
  gpuType?: string;
  status: DeploymentStatus;
  createdAt: string;

  // Beyond the brief's minimum — populated by the backend and used by the UI.
  lastError?: string | null;
  gpuMemoryGb?: number;
  modelName?: string;
  updatedAt?: string | null;
}

/* ===================================================================== Experiments */

export interface Experiment {
  experimentId: string;
  name: string;
  modelId: string;
  datasetId: string;
  status: 'Running' | 'Completed' | 'Failed';
  startedAt: string;
  completedAt?: string;
}

export interface ExperimentMetric {
  metricId: string;
  experimentId: string;
  name: string;
  value: number;
  unit?: string;
}

/* ========================================================================= Datasets */

export type DatasetType = 'Training' | 'Validation' | 'Testing' | 'Evaluation' | 'Synthetic';

/** A real prompt/expected-answer pair — what an evaluation run actually sends
 * to a model and grades the response against. */
export interface DatasetRecord {
  prompt: string;
  expectedAnswer: string;
}

export interface Dataset {
  datasetId: string;
  name: string;
  type: DatasetType;
  version: string;
  recordCount: number;
  sizeMB: number;
  owner: string;
  createdAt: string;

  records: DatasetRecord[];
}

export interface DatasetVersion {
  versionId: string;
  datasetId: string;
  version: string;
  checksum: string;
  createdAt: string;
}

/* =================================================================== Prompt templates */

export interface PromptTemplate {
  templateId: string;
  name: string;
  description?: string;
  owner: string;
  tags: string[];
}

export interface PromptVersion {
  versionId: string;
  templateId: string;
  version: string;
  prompt: string;
  approved: boolean;
  createdAt: string;
}

/* ======================================================================== Evaluation */

/** The model's real response to one graded prompt — the receipt behind the
 * aggregate accuracy number. */
export interface EvaluationRecordResult {
  prompt: string;
  expectedAnswer: string;
  actualAnswer: string;
  correct: boolean;
}

export interface EvaluationRun {
  evaluationId: string;
  modelId: string;
  datasetId: string;
  benchmark: string;
  accuracy: number;
  latencyMs: number;
  costPer1KTokens: number;
  completedAt: string;

  modelName?: string;
  recordsEvaluated?: number;
  recordsCorrect?: number;
  results?: EvaluationRecordResult[];
}

export interface BenchmarkResult {
  benchmarkId: string;
  benchmark: string;
  score: number;
  ranking: number;

  modelId?: string;
  modelName?: string;
}

/* ================================================================= Inference endpoints */

export interface InferenceEndpoint {
  endpointId: string;
  deploymentId: string;
  url: string;
  authenticated: boolean;
  requestsPerMinute: number;
  averageLatencyMs: number;
}

/* ======================================================================= GPU resources */

export interface GPUResource {
  gpuId: string;
  name: string;
  vendor: string;
  memoryGB: number;
  utilizationPercent: number;
  temperatureCelsius: number;
}

/* ============================================================================ Dashboard */

export interface LLMOpsDashboard {
  registeredModels: number;
  activeDeployments: number;
  runningExperiments: number;
  datasets: number;
  promptTemplates: number;
  evaluations: number;
}

/* ========================================================================= API responses */

export interface ModelListResponse {
  models: AIModel[];
}

export interface DeploymentListResponse {
  deployments: ModelDeployment[];
}

export interface ExperimentListResponse {
  experiments: Experiment[];
}

export interface DatasetListResponse {
  datasets: Dataset[];
}

export interface PromptTemplateResponse {
  templates: PromptTemplate[];
}

export interface PromptVersionResponse {
  versions: PromptVersion[];
}

export interface EvaluationResponse {
  evaluations: EvaluationRun[];
}

export interface BenchmarkResponse {
  benchmarks: BenchmarkResult[];
}

export interface GPUResourceResponse {
  resources: GPUResource[];
}
