'use client';

import { get, post } from '@/services/api';
import type { LoginCredentials, TokenPair, User } from '@/types/auth';

export const authApi = {
  login: (credentials: LoginCredentials) => post<TokenPair>('/auth/login', credentials),

  refresh: (refreshToken: string) => post<TokenPair>('/auth/refresh', { refreshToken }),

  me: () => get<User>('/auth/me'),

  logout: () => post<{ message: string }>('/auth/logout'),
};
