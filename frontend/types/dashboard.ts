export type Trend = 'up' | 'down' | 'neutral';

export type StatusTone = 'primary' | 'secondary' | 'success' | 'warning' | 'error' | 'info';

export interface DashboardKPI {
  id: string;
  title: string;
  value: number;
  unit?: string;
  change?: number;
  trend?: Trend;
  color?: StatusTone;
}

export type WorkflowStatus =
  | 'Pending'
  | 'Running'
  | 'Completed'
  | 'Failed'
  | 'Paused'
  | 'Cancelled';

export interface WorkflowSummary {
  workflowId: string;
  name: string;
  status: WorkflowStatus;
  duration: string;
  owner?: string;
}

export interface SeriesPoint {
  date: string;
  value: number;
}

export interface NamedValue {
  name: string;
  value: number;
}

export interface TimelineEvent {
  id: string;
  label: string;
  type: 'crew' | 'approval' | 'graph' | 'agent' | 'workflow';
  at: string;
}

export interface HealthStatus {
  status: 'healthy' | 'degraded' | 'unhealthy';
  version: string;
  timestamp: string;
  uptime?: string;
}

export interface ServiceHealth {
  name: string;
  healthy: boolean;
  detail: string;
}

export interface SystemServices {
  services: ServiceHealth[];
  healthy: number;
  total: number;
  allOperational: boolean;
  version: string;
}

export interface DashboardOverview {
  health: HealthStatus;
  kpis: DashboardKPI[];
  charts: {
    workflowActivity: SeriesPoint[];
    approvals: NamedValue[];
    memoryGrowth: SeriesPoint[];
  };
  recentWorkflows: WorkflowSummary[];
  timeline: TimelineEvent[];
  viewer: { name: string; role: string };
}
