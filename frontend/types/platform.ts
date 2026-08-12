export type ListingKind = 'agent' | 'tool' | 'workflow' | 'crew';

export interface Listing {
  listingId: string;
  kind: ListingKind;
  name: string;
  summary: string;
  description: string;
  publisher: string;
  version: string;
  category: string;
  tags: string[];
  icon: string;
  rating: number;
  ratingsCount: number;
  downloads: number;
  verified: boolean;
  installed: boolean;
  createdAt: string;
}

export interface AdminUser {
  id: number;
  email: string;
  fullName: string;
  jobTitle: string | null;
  role: string;
  isActive: boolean;
  isSuperuser: boolean;
  organizationName: string | null;
  createdAt: string;
  lastLoginAt: string | null;
}

export interface RoleRow {
  id: number;
  name: string;
  label: string;
  description: string | null;
  userCount: number;
}

export interface OrgRow {
  id: number;
  name: string;
  slug: string;
  plan: string;
  description: string | null;
  isActive: boolean;
  userCount: number;
  createdAt: string;
}

export interface ApiKeyRow {
  keyId: string;
  name: string;
  prefix: string;
  scopes: string[];
  revoked: boolean;
  lastUsedAt: string | null;
  createdAt: string;
}

export interface AuditRow {
  eventId: string;
  actor: string;
  action: string;
  target: string;
  outcome: string;
  detail: string;
  meta: Record<string, unknown>;
  createdAt: string;
}

export interface AdminOverview {
  users: AdminUser[];
  roles: RoleRow[];
  organizations: OrgRow[];
  apiKeys: ApiKeyRow[];
  stats: Record<string, number>;
}

export interface IntegrationStatus {
  name: string;
  configured: boolean;
  reachable?: boolean;
  baseUrl?: string;
  detail: string;
}

/* ------------------------------------------------------------------- MCP */

export type MCPTransport = 'http' | 'stdio';
export type MCPStatus = 'Connected' | 'Disconnected' | 'Error';

export interface MCPToolDescriptor {
  name: string;
  description: string;
}

export interface MCPServer {
  serverId: string;
  name: string;
  description: string;
  transport: MCPTransport;
  url: string;
  command: string;
  /** The token itself is never returned by the API — only whether one is set. */
  hasAuthToken: boolean;
  status: MCPStatus;
  lastError: string | null;
  enabled: boolean;
  toolCount: number;
  discoveredTools: MCPToolDescriptor[];
  createdBy: string;
  createdAt: string;
  lastSeenAt: string | null;
}

export interface MCPServerFormData {
  name: string;
  description: string;
  transport: MCPTransport;
  url: string;
  command: string;
  /** Write-only. Leave blank on edit to keep the stored secret unchanged. */
  authToken: string;
  enabled: boolean;
}
