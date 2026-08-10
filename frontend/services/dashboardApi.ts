'use client';

import { get } from '@/services/api';
import type { DashboardOverview, HealthStatus, SystemServices } from '@/types/dashboard';

export const dashboardApi = {
  overview: () => get<DashboardOverview>('/dashboard/overview'),
  health: () => get<HealthStatus>('/health'),
  services: () => get<SystemServices>('/system/services'),
};
