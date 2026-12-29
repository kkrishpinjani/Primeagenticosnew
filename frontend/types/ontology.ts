/** Advanced Ontology (prime_ontology engine) — API shapes. */

export interface OntologyStats {
  classes: number;
  dataProperties: number;
  objectProperties: number;
}

export interface OntologySummary {
  id: number;
  name: string;
  sourceType: string;
  status: string;
  currentVersion: string | null;
  stats: OntologyStats;
  updatedAt: string;
}

export interface OntologyClass {
  name: string;
  label?: string;
  comment?: string;
  parents?: string[];
}

export interface OntologyModel {
  classes: OntologyClass[];
  dataProperties: { name: string; domain: string; datatype: string }[];
  objectProperties: { name: string; domain: string; range: string }[];
}

export interface OntologyDetail extends OntologySummary {
  baseIri: string;
  model: OntologyModel;
}

export interface OntologyCandidate {
  kind: string;
  format: string;
  model: OntologyModel;
  stats: OntologyStats;
  warnings: string[];
}

export interface OntologyGraphNode {
  id: string;
  label: string;
  comment: string;
  dataProperties: string[];
}

export interface OntologyGraphEdge {
  id: string;
  source: string;
  target: string;
  label: string;
  type: 'object' | 'subclass';
}

export interface OntologyGraphData {
  nodes: OntologyGraphNode[];
  edges: OntologyGraphEdge[];
}

export interface ValidationIssue {
  id: number;
  severity: 'error' | 'warning' | 'info';
  code: string;
  message: string;
  targets: string[];
}

export interface ValidationReport {
  health: number;
  errors: number;
  warnings: number;
  passed: number;
  checks: number;
  issues: ValidationIssue[];
  counts: Record<string, number>;
}

export interface SearchHit {
  kind: string;
  id: string;
  name: string;
  score: number;
}

export interface QueryTable {
  count: number;
  columns?: string[];
  rows?: unknown[][];
}

export interface QueryResult extends QueryTable {
  sparql?: string;
  /** Natural-language queries nest the table under `result`. */
  result?: QueryTable;
}

export interface ReasoningResult {
  profile: string;
  consistent: boolean;
  inconsistencies: string[];
  unsatisfiableClasses: string[];
  triplesBefore: number;
  triplesAfter: number;
  inferredHierarchy: { subject: string; object: string; via: string }[];
  inferredIndividualTypes: { individual: string; asserted: string; inferred: string[] }[];
}

export interface OntologyVersion {
  id: number;
  number: string;
  status: 'draft' | 'review' | 'approved' | 'published' | 'archived' | 'rejected';
  message: string;
  createdBy: string;
  reviewedBy: string | null;
  createdAt: string;
  stats: OntologyStats;
}

export interface VersionList {
  results: OntologyVersion[];
  current: string | null;
  status: string;
}

export interface DiffResult {
  from: string;
  to: string;
  lines: string[];
  summary: { changes: number };
}

export interface AuditEntry {
  id: number;
  action: string;
  actor: string;
  at: string;
}

export interface AssistantProposal {
  summary?: string;
  ops: Record<string, unknown>[];
  diff: DiffResult;
  validationAfter: { health: number; errors: number; warnings: number };
  [key: string]: unknown;
}
