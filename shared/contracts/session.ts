export interface SessionStatus {
  csrf: string;
  accessExpiresAt: number;
  expiresAt: number;
  lastRefreshedAt: number | null;
}
export interface DisplayProfile {
  name: string;
  maskedEmail: string;
  department: string | null;
  employee_id: string | null;
  active: boolean;
  lastSyncedAt: string;
}
export interface PrivateExample {
  message: string;
}
