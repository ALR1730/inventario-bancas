import { AUTH_LIMITS, type AuthUser, type SyncState } from '../domain/authEntities';
import type {
  AuthPort,
  AuthSignUpResult,
  CloudInventoryPort,
  InventoryRepositoryPort,
  SignInInput,
  SignUpInput,
  SyncMetadataPort,
} from '../domain/ports';
import { validateBoundedText, validateEmail, validatePassword } from '../domain/validation';

export interface AuthSyncServiceDependencies {
  auth: AuthPort;
  cloudInventory: CloudInventoryPort;
  repository: InventoryRepositoryPort;
  syncMetadata: SyncMetadataPort;
}

export class AuthSyncService {
  private readonly deps: AuthSyncServiceDependencies;

  constructor(deps: AuthSyncServiceDependencies) {
    this.deps = deps;
  }

  async getCurrentUser(): Promise<AuthUser | null> {
    return this.deps.auth.getCurrentUser();
  }

  getSyncState(): SyncState {
    return this.deps.syncMetadata.loadSyncState();
  }

  onAuthStateChange(listener: (user: AuthUser | null) => void): () => void {
    return this.deps.auth.onAuthStateChange(listener);
  }

  async registerUser(input: SignUpInput): Promise<AuthSignUpResult> {
    const fullName = validateBoundedText(
      input.fullName,
      'nombre completo',
      AUTH_LIMITS.MAX_FULL_NAME_LENGTH,
      true
    );
    const email = validateEmail(input.email);
    const password = validatePassword(input.password);

    const result = await this.deps.auth.signUp({ fullName, email, password });
    if (result.user) {
      await this.syncWithCloud(result.user.id);
    }
    return result;
  }

  async loginUser(input: SignInInput): Promise<AuthUser> {
    const email = validateEmail(input.email);
    const password = validatePassword(input.password);

    const user = await this.deps.auth.signIn({ email, password });
    await this.syncWithCloud(user.id);
    return user;
  }

  async logoutUser(): Promise<void> {
    await this.deps.auth.signOut();
    this.deps.syncMetadata.saveSyncState({
      status: 'IDLE',
      lastSyncedAt: null,
      hasPendingLocalChanges: false,
      errorMessage: null,
    });
  }

  recordLocalChange(): SyncState {
    const prev = this.deps.syncMetadata.loadSyncState();
    const next: SyncState = {
      ...prev,
      status: 'OFFLINE_PENDING',
      hasPendingLocalChanges: true,
      errorMessage: null,
    };
    this.deps.syncMetadata.saveSyncState(next);
    return next;
  }

  async syncWithCloud(explicitUserId?: string): Promise<SyncState> {
    const prevSync = this.deps.syncMetadata.loadSyncState();
    const resolvedUserId = explicitUserId ?? (await this.deps.auth.getCurrentUser())?.id;

    if (!resolvedUserId) {
      return prevSync;
    }

    const localSnapshot = this.deps.repository.load();

    try {
      const remoteRecord = await this.deps.cloudInventory.pullInventory(resolvedUserId);

      if (!remoteRecord) {
        await this.deps.cloudInventory.pushInventory(resolvedUserId, localSnapshot);
      } else if (
        prevSync.hasPendingLocalChanges &&
        localSnapshot.updatedAt >= remoteRecord.updatedAt
      ) {
        await this.deps.cloudInventory.pushInventory(resolvedUserId, localSnapshot);
      } else {
        this.deps.repository.save(remoteRecord.snapshot);
      }

      const syncedState: SyncState = {
        status: 'SYNCED',
        lastSyncedAt: new Date().toISOString(),
        hasPendingLocalChanges: false,
        errorMessage: null,
      };
      this.deps.syncMetadata.saveSyncState(syncedState);
      return syncedState;
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Sin conexión con el servidor en la nube.';
      const fallbackState: SyncState = {
        status: prevSync.hasPendingLocalChanges ? 'OFFLINE_PENDING' : 'ERROR',
        lastSyncedAt: prevSync.lastSyncedAt,
        hasPendingLocalChanges: prevSync.hasPendingLocalChanges,
        errorMessage: message,
      };
      this.deps.syncMetadata.saveSyncState(fallbackState);
      return fallbackState;
    }
  }
}
