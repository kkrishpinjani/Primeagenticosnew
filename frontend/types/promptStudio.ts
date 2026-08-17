/**
 * Prompt Engineering Studio domain models (Sprint 9).
 *
 * Mirrors `backend/app/schemas/promptstudio.py` field for field. Complements
 * Sprint 8's `PromptTemplate`/`PromptVersion` (registered, governed LLMOps
 * assets) with the authoring/testing/optimization workbench.
 */

/* ==================================================================== Prompt */

export type PromptRole = 'System' | 'User' | 'Assistant' | 'Developer';

export type PromptCategory =
  | 'General'
  | 'Coding'
  | 'RAG'
  | 'Reasoning'
  | 'Summarization'
  | 'Translation'
  | 'Classification'
  | 'Extraction'
  | 'Agent'
  | 'SQL'
  | 'Planning'
  | 'Vision'
  | 'Custom';

export type PromptStatus = 'Draft' | 'Review' | 'Approved' | 'Production' | 'Archived';

export interface Prompt {
  promptId: string;
  name: string;
  description?: string;
  category: PromptCategory;
  role: PromptRole;
  content: string;
  status: PromptStatus;
  version: string;
  owner: string;
  tags: string[];
  createdAt: string;
  updatedAt: string;
}

/* ============================================================= Prompt variables */

export interface PromptVariable {
  variableId: string;
  promptId: string;
  name: string;
  description?: string;
  type: 'string' | 'number' | 'boolean' | 'json' | 'array';
  required: boolean;
  defaultValue?: string;
}

/* =============================================================== Model parameters */

export interface PromptParameter {
  temperature: number;
  topP: number;
  maxTokens: number;
  frequencyPenalty: number;
  presencePenalty: number;
  seed?: number;
  stopSequences: string[];
}

/* =================================================================== Execution */

export interface PromptExecution {
  executionId: string;
  promptId: string;
  modelId: string;
  provider: string;
  input: string;
  output: string;
  latencyMs: number;
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
  cost: number;
  success: boolean;
  executedAt: string;

  error?: string | null;
}

/* ====================================================================== Chains */

export type PromptNodeType = 'Prompt' | 'RAG' | 'Tool' | 'Agent' | 'Condition' | 'Loop' | 'Memory' | 'Output';

export interface PromptChain {
  chainId: string;
  name: string;
  description?: string;
  version: string;
  owner: string;
  createdAt: string;
}

/** A real, ordered step in a chain — a reference to an existing Studio
 * prompt. Only `Prompt`-type steps are executable; see `PromptChainRun`. */
export interface PromptChainStep {
  stepId: string;
  chainId: string;
  promptId: string;
  order: number;
  label: string;

  promptName?: string;
}

export interface ChainStepResult {
  stepId: string;
  promptId: string;
  promptName?: string;
  input: string;
  output: string;
  latencyMs: number;
  tokens: number;
}

/** One real execution of a chain — each step's real prompt sent to a real
 * local Ollama model in order, with each step's real output threaded into
 * the next step's input. */
export interface PromptChainRun {
  runId: string;
  chainId: string;
  modelId: string;
  input: string;
  steps: ChainStepResult[];
  finalOutput: string;
  totalLatencyMs: number;
  totalTokens: number;
  success: boolean;
  error?: string | null;
  executedAt: string;
}

export interface PromptNode {
  nodeId: string;
  chainId: string;
  type: PromptNodeType;
  label: string;
  x: number;
  y: number;
}

export interface PromptEdge {
  edgeId: string;
  sourceNodeId: string;
  targetNodeId: string;
}

/* ======================================================================= Testing */

export interface PromptTest {
  testId: string;
  promptId: string;
  modelId: string;
  expectedOutput?: string;
  actualOutput?: string;
  passed: boolean;
  score: number;
  createdAt: string;
}

/* =================================================================== Optimization */

export interface PromptOptimization {
  optimizationId: string;
  promptId: string;
  originalTokens: number;
  optimizedTokens: number;
  estimatedSavings: number;
  scoreBefore: number;
  scoreAfter: number;
  recommendation: string;

  optimizedContent?: string;
}

/* ===================================================================== Analytics */

export interface PromptAnalytics {
  promptId: string;
  executions: number;
  averageLatencyMs: number;
  averageCost: number;
  successRate: number;
  averageTokens: number;
  userRating: number;

  promptName?: string;
}

/* =================================================================== Collections */

export interface PromptCollection {
  collectionId: string;
  name: string;
  description?: string;
  prompts: string[];
}

/* ================================================================= Playground */

export interface PlaygroundSession {
  sessionId: string;
  modelId: string;
  promptId: string;
  parameters: PromptParameter;
  lastExecutedAt?: string;
}

/* ===================================================================== Dashboard */

export interface PromptStudioDashboard {
  totalPrompts: number;
  approvedPrompts: number;
  executionsToday: number;
  averageLatencyMs: number;
  averageTokens: number;
  averageCost: number;
}

/* ================================================================== API responses */

export interface PromptListResponse {
  prompts: Prompt[];
}

export interface PromptExecutionResponse {
  executions: PromptExecution[];
}

export interface PromptChainResponse {
  chains: PromptChain[];
}

export interface PromptAnalyticsResponse {
  analytics: PromptAnalytics[];
}

export interface PromptCollectionResponse {
  collections: PromptCollection[];
}

export interface PromptTestResponse {
  tests: PromptTest[];
}
