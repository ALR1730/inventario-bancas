import type { InventorySnapshot } from './entities';

export const AUTH_LIMITS = {
  MIN_PASSWORD_LENGTH: 8,
  MAX_PASSWORD_LENGTH: 128,
  MAX_EMAIL_LENGTH: 160,
  MAX_FULL_NAME_LENGTH: 100,
} as const;

export interface AuthUser {
  id: string;
  email: string;
  fullName: string;
}

export type SyncStatus = 'IDLE' | 'SYNCING' | 'SYNCED' | 'OFFLINE_PENDING' | 'ERROR';

export interface SyncState {
  status: SyncStatus;
  lastSyncedAt: string | null;
  hasPendingLocalChanges: boolean;
  errorMessage: string | null;
}

export interface CloudInventoryRecord {
  userId: string;
  snapshot: InventorySnapshot;
  version: number;
  updatedAt: string;
}
