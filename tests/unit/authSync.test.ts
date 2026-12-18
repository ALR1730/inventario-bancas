import { describe, expect, it, vi } from 'vitest';
import { AuthSyncService } from '../../src/application/authSyncService';
import {
  AUTH_LIMITS,
  type AuthUser,
  type CloudInventoryRecord,
} from '../../src/domain/authEntities';
import { DomainError, type InventorySnapshot } from '../../src/domain/entities';
import type {
  AuthPort,
  CloudInventoryPort,
  SignInInput,
  SignUpInput,
} from '../../src/domain/ports';
import { validateEmail, validatePassword } from '../../src/domain/validation';
import { InMemoryInventoryRepository } from '../../src/infrastructure/storage/localInventoryRepository';
import { InMemorySyncMetadataRepository } from '../../src/infrastructure/storage/localSyncMetadataRepository';
import { createTestInventorySnapshot } from '../helpers/inventoryFixture';

function expectValidationError(action: () => unknown): void {
  try {
    action();
    expect.fail('Se esperaba que lanzara DomainError con código VALIDATION_ERROR');
  } catch (error) {
    expect(error).toBeInstanceOf(DomainError);
    expect((error as DomainError).code).toBe('VALIDATION_ERROR');
  }
}

async function expectAsyncValidationError(action: () => Promise<unknown>): Promise<void> {
  try {
    await action();
    expect.fail('Se esperaba que rechazara con DomainError(VALIDATION_ERROR)');
  } catch (error) {
    expect(error).toBeInstanceOf(DomainError);
    expect((error as DomainError).code).toBe('VALIDATION_ERROR');
  }
}

function createAuthAndCloudDoubles(options?: {
  initialUser?: AuthUser | null;
  initialCloudRecord?: CloudInventoryRecord | null;
}) {
  let currentUser: AuthUser | null = options?.initialUser ?? null;
  let cloudRecord: CloudInventoryRecord | null = options?.initialCloudRecord
    ? structuredClone(options.initialCloudRecord)
    : null;

  const auth: AuthPort = {
    getCurrentUser: vi.fn(async () => (currentUser ? { ...currentUser } : null)),
    signUp: vi.fn(async (input: SignUpInput) => {
      const createdUser: AuthUser = {
        id: 'user-signup-001',
        email: input.email,
        fullName: input.fullName,
      };
      currentUser = createdUser;
      return {
        user: { ...createdUser },
        requiresEmailConfirmation: false,
      };
    }),
    signIn: vi.fn(async (input: SignInInput) => {
      const signedInUser: AuthUser = {
        id: 'user-login-001',
        email: input.email,
        fullName: 'Angel Luis Rosario',
      };
      currentUser = signedInUser;
      return { ...signedInUser };
    }),
    signOut: vi.fn(async () => {
      currentUser = null;
    }),
    onAuthStateChange: vi.fn(() => () => {}),
  };

  const cloudInventory: CloudInventoryPort = {
    pullInventory: vi.fn(async (userId: string) => {
      if (!cloudRecord || cloudRecord.userId !== userId) {
        return null;
      }
      return structuredClone(cloudRecord);
    }),
    pushInventory: vi.fn(async (userId: string, snapshot: InventorySnapshot) => {
      const nextVersion = (cloudRecord?.version ?? 0) + 1;
      const saved: CloudInventoryRecord = {
        userId,
        snapshot: structuredClone(snapshot),
        version: nextVersion,
        updatedAt: snapshot.updatedAt,
      };
      cloudRecord = structuredClone(saved);
      return saved;
    }),
  };

  return {
    auth,
    cloudInventory,
    getStoredCloudRecord: () => (cloudRecord ? structuredClone(cloudRecord) : null),
  };
}

describe('Auth & Cloud Sync — Unit Tests (Domain Validation & AuthSyncService)', () => {
  it('validateEmail normaliza a minúsculas/trim y rechaza vacíos, formatos inválidos o longitud > AUTH_LIMITS.MAX_EMAIL_LENGTH', () => {
    expect(validateEmail('  Angel.Rosario@ALRCompany.DO  ')).toBe('angel.rosario@alrcompany.do');
    expect(validateEmail('operaciones+zona1@bancas-alr.com')).toBe(
      'operaciones+zona1@bancas-alr.com'
    );

    const oversizedEmail = `${'a'.repeat(AUTH_LIMITS.MAX_EMAIL_LENGTH - 10)}@example.com`;
    expect(oversizedEmail.length).toBeGreaterThan(AUTH_LIMITS.MAX_EMAIL_LENGTH);

    expectValidationError(() => validateEmail(''));
    expectValidationError(() => validateEmail('    '));
    expectValidationError(() => validateEmail(null as unknown as string));
    expectValidationError(() => validateEmail('sin-arroba.com'));
    expectValidationError(() => validateEmail('@sin-usuario.com'));
    expectValidationError(() => validateEmail('usuario@'));
    expectValidationError(() => validateEmail('usuario@dominio-sin-tld'));
    expectValidationError(() => validateEmail('usuario@.com'));
    expectValidationError(() => validateEmail('usuario@@alrcompany.do'));
    expectValidationError(() => validateEmail('usuario con espacio@alrcompany.do'));
    expectValidationError(() => validateEmail(oversizedEmail));
  });

  it('validatePassword acepta 8..128 caracteres y rechaza < 8, > 128 o strings de solo espacios', () => {
    const minValidPassword = 'Abcd1234';
    const maxValidPassword = 'P@ssw0rd'.repeat(16); // 128 chars exactos

    expect(minValidPassword.length).toBe(AUTH_LIMITS.MIN_PASSWORD_LENGTH);
    expect(maxValidPassword.length).toBe(AUTH_LIMITS.MAX_PASSWORD_LENGTH);

    expect(validatePassword(minValidPassword)).toBe(minValidPassword);
    expect(validatePassword(maxValidPassword)).toBe(maxValidPassword);

    expectValidationError(() => validatePassword(''));
    expectValidationError(() => validatePassword('1234567'));
    expectValidationError(() => validatePassword('A'.repeat(AUTH_LIMITS.MAX_PASSWORD_LENGTH + 1)));
    expectValidationError(() => validatePassword('        '));
    expectValidationError(() => validatePassword('   \t\n   '));
    expectValidationError(() => validatePassword(undefined as unknown as string));
  });

  it('AuthSyncService.registerUser valida fullName, email y password antes de llamar auth.signUp y sincroniza inventario al autenticar', async () => {
    const { auth, cloudInventory } = createAuthAndCloudDoubles();
    const repository = new InMemoryInventoryRepository(createTestInventorySnapshot(8));
    const syncMetadata = new InMemorySyncMetadataRepository();
    const service = new AuthSyncService({ auth, cloudInventory, repository, syncMetadata });

    await expectAsyncValidationError(() =>
      service.registerUser({
        fullName: '   ',
        email: 'angel@alr.do',
        password: 'PasswordSegura2026!',
      })
    );
    await expectAsyncValidationError(() =>
      service.registerUser({
        fullName: 'X'.repeat(AUTH_LIMITS.MAX_FULL_NAME_LENGTH + 1),
        email: 'angel@alr.do',
        password: 'PasswordSegura2026!',
      })
    );
    await expectAsyncValidationError(() =>
      service.registerUser({
        fullName: 'Angel Luis Rosario',
        email: 'correo-malformado',
        password: 'PasswordSegura2026!',
      })
    );
    await expectAsyncValidationError(() =>
      service.registerUser({
        fullName: 'Angel Luis Rosario',
        email: 'angel@alr.do',
        password: '12345',
      })
    );

    expect(auth.signUp).not.toHaveBeenCalled();

    const result = await service.registerUser({
      fullName: '  Angel Luis Rosario  ',
      email: '  Angel.Rosario@ALR.DO ',
      password: 'PasswordSegura2026!',
    });

    expect(auth.signUp).toHaveBeenCalledTimes(1);
    expect(auth.signUp).toHaveBeenCalledWith({
      fullName: 'Angel Luis Rosario',
      email: 'angel.rosario@alr.do',
      password: 'PasswordSegura2026!',
    });
    expect(result.user?.id).toBe('user-signup-001');
    expect(cloudInventory.pullInventory).toHaveBeenCalledWith('user-signup-001');
    expect(cloudInventory.pushInventory).toHaveBeenCalledTimes(1);
    expect(service.getSyncState().status).toBe('SYNCED');
  });

  it('AuthSyncService.loginUser y logoutUser rechaza credenciales malformadas sin red, sincroniza en login válido y resetea estado en logout', async () => {
    const { auth, cloudInventory } = createAuthAndCloudDoubles();
    const repository = new InMemoryInventoryRepository(createTestInventorySnapshot(8));
    const syncMetadata = new InMemorySyncMetadataRepository();
    const service = new AuthSyncService({ auth, cloudInventory, repository, syncMetadata });

    await expectAsyncValidationError(() =>
      service.loginUser({ email: 'email-invalido', password: 'PasswordSegura2026!' })
    );
    await expectAsyncValidationError(() =>
      service.loginUser({ email: 'angel@alr.do', password: '123' })
    );

    expect(auth.signIn).not.toHaveBeenCalled();
    expect(cloudInventory.pullInventory).not.toHaveBeenCalled();

    const loggedUser = await service.loginUser({
      email: '  ANGEL@ALR.DO  ',
      password: 'PasswordSegura2026!',
    });

    expect(loggedUser.email).toBe('angel@alr.do');
    expect(auth.signIn).toHaveBeenCalledTimes(1);
    expect(auth.signIn).toHaveBeenCalledWith({
      email: 'angel@alr.do',
      password: 'PasswordSegura2026!',
    });
    expect(cloudInventory.pullInventory).toHaveBeenCalledWith('user-login-001');
    expect(service.getSyncState().status).toBe('SYNCED');
    expect(service.getSyncState().lastSyncedAt).not.toBeNull();

    await service.logoutUser();

    expect(auth.signOut).toHaveBeenCalledTimes(1);
    const stateAfterLogout = service.getSyncState();
    expect(stateAfterLogout.status).toBe('IDLE');
    expect(stateAfterLogout.hasPendingLocalChanges).toBe(false);
    expect(stateAfterLogout.lastSyncedAt).toBeNull();
    expect(stateAfterLogout.errorMessage).toBeNull();
  });

  it('AuthSyncService.syncWithCloud (cuenta nueva sin registro en nube) sube snapshot local con pushInventory y deja status SYNCED', async () => {
    const user: AuthUser = {
      id: 'user-new-001',
      email: 'nuevo@alr.do',
      fullName: 'Operador Nuevo',
    };
    const localSnapshot = createTestInventorySnapshot(10);
    const { auth, cloudInventory, getStoredCloudRecord } = createAuthAndCloudDoubles({
      initialUser: user,
      initialCloudRecord: null,
    });
    const repository = new InMemoryInventoryRepository(localSnapshot);
    const syncMetadata = new InMemorySyncMetadataRepository();
    const service = new AuthSyncService({ auth, cloudInventory, repository, syncMetadata });

    const syncState = await service.syncWithCloud();

    expect(cloudInventory.pullInventory).toHaveBeenCalledTimes(1);
    expect(cloudInventory.pullInventory).toHaveBeenCalledWith('user-new-001');
    expect(cloudInventory.pushInventory).toHaveBeenCalledTimes(1);
    expect(cloudInventory.pushInventory).toHaveBeenCalledWith('user-new-001', localSnapshot);
    expect(syncState.status).toBe('SYNCED');
    expect(syncState.hasPendingLocalChanges).toBe(false);
    expect(syncState.lastSyncedAt).not.toBeNull();
    expect(syncState.errorMessage).toBeNull();
    expect(getStoredCloudRecord()?.snapshot).toEqual(localSnapshot);
  });

  it('AuthSyncService.syncWithCloud (hidratación PC <- Nube) reemplaza repositorio local con snapshot remoto más reciente cuando no hay cambios pendientes', async () => {
    const user: AuthUser = {
      id: 'user-pc-001',
      email: 'angel@alr.do',
      fullName: 'Angel Luis Rosario',
    };
    const olderLocalSnapshot = createTestInventorySnapshot(10);
    const newerRemoteSnapshot = createTestInventorySnapshot(10);
    newerRemoteSnapshot.version = 3;
    newerRemoteSnapshot.updatedAt = '2026-12-18T18:30:00.000Z';
    newerRemoteSnapshot.warehouse.name = 'Almacén Central Sincronizado desde Calle';
    newerRemoteSnapshot.consumables[0]!.warehouseStock = 390;

    const { auth, cloudInventory } = createAuthAndCloudDoubles({
      initialUser: user,
      initialCloudRecord: {
        userId: user.id,
        snapshot: newerRemoteSnapshot,
        version: 3,
        updatedAt: newerRemoteSnapshot.updatedAt,
      },
    });
    const repository = new InMemoryInventoryRepository(olderLocalSnapshot);
    const syncMetadata = new InMemorySyncMetadataRepository();
    const service = new AuthSyncService({ auth, cloudInventory, repository, syncMetadata });

    const syncState = await service.syncWithCloud();

    expect(cloudInventory.pullInventory).toHaveBeenCalledWith(user.id);
    expect(cloudInventory.pushInventory).not.toHaveBeenCalled();
    expect(syncState.status).toBe('SYNCED');
    expect(syncState.hasPendingLocalChanges).toBe(false);
    expect(repository.load().updatedAt).toBe('2026-12-18T18:30:00.000Z');
    expect(repository.load().warehouse.name).toBe('Almacén Central Sincronizado desde Calle');
    expect(repository.load().consumables[0]?.warehouseStock).toBe(390);
  });

  it('AuthSyncService.syncWithCloud protege trabajo Offline en la calle y conserva OFFLINE_PENDING si pushInventory falla por caída de red', async () => {
    const user: AuthUser = {
      id: 'user-street-001',
      email: 'angel@alr.do',
      fullName: 'Angel Luis Rosario',
    };
    const olderCloudSnapshot = createTestInventorySnapshot(10);
    olderCloudSnapshot.updatedAt = '2026-12-18T12:00:00.000Z';

    const streetLocalSnapshot = createTestInventorySnapshot(10);
    streetLocalSnapshot.version = 2;
    streetLocalSnapshot.updatedAt = '2026-12-18T19:15:00.000Z';
    streetLocalSnapshot.consumables[0]!.warehouseStock = 410;
    streetLocalSnapshot.branches[4]!.notes = 'Entrega registrada sin señal en ruta';

    const { auth, cloudInventory, getStoredCloudRecord } = createAuthAndCloudDoubles({
      initialUser: user,
      initialCloudRecord: {
        userId: user.id,
        snapshot: olderCloudSnapshot,
        version: 1,
        updatedAt: olderCloudSnapshot.updatedAt,
      },
    });
    const repository = new InMemoryInventoryRepository(streetLocalSnapshot);
    const syncMetadata = new InMemorySyncMetadataRepository();
    const service = new AuthSyncService({ auth, cloudInventory, repository, syncMetadata });

    const markedState = service.recordLocalChange();
    expect(markedState.hasPendingLocalChanges).toBe(true);

    // Intento 1: pushInventory falla por caída de red en la calle
    vi.mocked(cloudInventory.pushInventory).mockRejectedValueOnce(
      new Error('Failed to fetch: network down')
    );

    const failedSyncState = await service.syncWithCloud();

    expect(failedSyncState.status).toBe('OFFLINE_PENDING');
    expect(failedSyncState.hasPendingLocalChanges).toBe(true);
    expect(repository.load().updatedAt).toBe('2026-12-18T19:15:00.000Z');
    expect(repository.load().consumables[0]?.warehouseStock).toBe(410);
    expect(repository.load().branches[4]?.notes).toBe('Entrega registrada sin señal en ruta');

    // Intento 2: recupera conexión y sube trabajo local sin sobrescribirlo con copia remota antigua
    const recoveredSyncState = await service.syncWithCloud();

    expect(recoveredSyncState.status).toBe('SYNCED');
    expect(recoveredSyncState.hasPendingLocalChanges).toBe(false);
    expect(recoveredSyncState.errorMessage).toBeNull();
    expect(repository.load().updatedAt).toBe('2026-12-18T19:15:00.000Z');
    expect(getStoredCloudRecord()?.snapshot.consumables[0]?.warehouseStock).toBe(410);
    expect(getStoredCloudRecord()?.snapshot.branches[4]?.notes).toBe(
      'Entrega registrada sin señal en ruta'
    );
  });
});
