import type { SyncState } from '../../domain/authEntities';
import type { SyncMetadataPort } from '../../domain/ports';

const SYNC_STORAGE_KEY = 'alr_inventario_sync_state_v1';

export function createInitialSyncState(): SyncState {
  return {
    status: 'IDLE',
    lastSyncedAt: null,
    hasPendingLocalChanges: false,
    errorMessage: null,
  };
}

export class InMemorySyncMetadataRepository implements SyncMetadataPort {
  private state: SyncState;

  constructor(initial: SyncState = createInitialSyncState()) {
    this.state = structuredClone(initial);
  }

  loadSyncState(): SyncState {
    return structuredClone(this.state);
  }

  saveSyncState(state: SyncState): void {
    this.state = structuredClone(state);
  }
}

export class LocalSyncMetadataRepository implements SyncMetadataPort {
  private fallback: SyncState = createInitialSyncState();

  loadSyncState(): SyncState {
    if (typeof window === 'undefined' || !window.localStorage) {
      return structuredClone(this.fallback);
    }

    const raw = window.localStorage.getItem(SYNC_STORAGE_KEY);
    if (!raw) {
      return createInitialSyncState();
    }

    try {
      const parsed = JSON.parse(raw) as SyncState;
      if (!parsed || typeof parsed.hasPendingLocalChanges !== 'boolean') {
        return createInitialSyncState();
      }
      return parsed;
    } catch {
      return createInitialSyncState();
    }
  }

  saveSyncState(state: SyncState): void {
    this.fallback = structuredClone(state);
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(SYNC_STORAGE_KEY, JSON.stringify(state));
    }
  }
}
