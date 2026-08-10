export interface Organization {
  id: number;
  name: string;
  slug: string;
  plan: string;
}

export type UserRole = 'admin' | 'operator' | 'viewer';

export interface User {
  id: number;
  email: string;
  fullName: string;
  jobTitle: string | null;
  avatarUrl: string | null;
  role: UserRole;
  isSuperuser: boolean;
  organization: Organization | null;
  createdAt: string | null;
  lastLoginAt: string | null;
}

export interface TokenPair {
  accessToken: string;
  refreshToken: string;
  tokenType: string;
  expiresIn: number;
  user: User;
}

export interface LoginCredentials {
  email: string;
  password: string;
  rememberMe: boolean;
}
