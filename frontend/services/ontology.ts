'use client';

/** Advanced Ontology API layer — thin wrapper over the `prime_ontology` Django app mounted at /api/v1/ontology/. */

import { api, get, post, remove, upload } from '@/services/api';
import type {
  AssistantProposal,
  AuditEntry,
  DiffResult,
  OntologyCandidate,
  OntologyDetail,
  OntologyGraphData,
  OntologyModel,
  OntologySummary,
  OntologyVersion,
  QueryResult,
  ReasoningResult,
  SearchHit,
  ValidationReport,
  VersionList,
} from '@/types/ontology';

class OntologyService {
  async list(): Promise<OntologySummary[]> {
    return (await get<{ results: OntologySummary[] }>('/ontology/')).results;
  }

  async detail(id: number): Promise<OntologyDetail> {
    return get<OntologyDetail>(`/ontology/${id}/`);
  }

  async graph(id: number): Promise<OntologyGraphData> {
    return get<OntologyGraphData>(`/ontology/${id}/graph/`);
  }

  async validate(id: number): Promise<ValidationReport> {
    return get<ValidationReport>(`/ontology/${id}/validate/`);
  }

  /** Parses a file into a reviewable candidate. Nothing is saved yet. */
  async analyze(file: File): Promise<OntologyCandidate> {
    const form = new FormData();
    form.append('file', file);
    return upload<OntologyCandidate>('/ontology/ingest/', form);
  }

  async create(name: string, model: OntologyModel, sourceType: string): Promise<OntologyDetail> {
    return post<OntologyDetail>('/ontology/', { name, model, sourceType });
  }

  async delete(id: number): Promise<void> {
    await remove(`/ontology/${id}/`);
  }

  async search(id: number, text: string): Promise<SearchHit[]> {
    return (await get<{ results: SearchHit[] }>(`/ontology/${id}/search/`, { q: text })).results;
  }

  async path(id: number, from: string, to: string): Promise<{ path: unknown[] | null; connected: boolean }> {
    return get(`/ontology/${id}/path/`, { from, to });
  }

  async query(id: number, kind: 'natural' | 'sparql', text: string): Promise<QueryResult> {
    return post<QueryResult>(`/ontology/${id}/query/`, { kind, text });
  }

  async reason(id: number, profile: 'owlrl' | 'rdfs'): Promise<ReasoningResult> {
    return get<ReasoningResult>(`/ontology/${id}/reason/`, { profile });
  }

  async versions(id: number): Promise<VersionList> {
    return get<VersionList>(`/ontology/${id}/versions/`);
  }

  async commit(id: number, message: string): Promise<OntologyVersion> {
    return post<OntologyVersion>(`/ontology/${id}/versions/`, { message });
  }

  /** submit | approve | reject | publish | rollback */
  async versionAction(id: number, number: string, action: string): Promise<void> {
    await post(`/ontology/${id}/versions/${number}/${action}/`);
  }

  async diff(id: number, from: string, to = 'working'): Promise<DiffResult> {
    return get<DiffResult>(`/ontology/${id}/diff/`, { from, to });
  }

  async audit(id: number): Promise<AuditEntry[]> {
    return (await get<{ results: AuditEntry[] }>(`/ontology/${id}/audit/`, { limit: 50 })).results;
  }

  async propose(id: number, prompt: string): Promise<AssistantProposal> {
    return post<AssistantProposal>(`/ontology/${id}/ai/`, { prompt, useLlm: false });
  }

  async applyProposal(id: number, ops: Record<string, unknown>[]): Promise<void> {
    await post(`/ontology/${id}/ai/apply/`, { ops });
  }

  /** Downloads the ontology as Turtle (.ttl) or RDF/XML (.owl). */
  async download(id: number, format: 'turtle' | 'xml'): Promise<void> {
    const res = await api.get<Blob>(`/ontology/${id}/export/`, {
      params: { format },
      responseType: 'blob',
    });
    const name =
      /filename="([^"]+)"/.exec(String(res.headers['content-disposition'] ?? ''))?.[1] ??
      `ontology.${format === 'xml' ? 'owl' : 'ttl'}`;
    const url = URL.createObjectURL(res.data);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    a.click();
    URL.revokeObjectURL(url);
  }
}

export const ontologyService = new OntologyService();
