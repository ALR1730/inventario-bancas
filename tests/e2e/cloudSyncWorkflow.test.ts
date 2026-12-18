import { describe, expect, it } from 'vitest';
import { AuthSyncService } from '../../src/application/authSyncService';
import type { AuthUser, CloudInventoryRecord } from '../../src/domain/authEntities';
import { DomainError, type DeliveryRecord, type InventorySnapshot } from '../../src/domain/entities';
import type {
  AuthPort,
  CloudInventoryPort,
  SignInInput,
  SignUpInput,
} from '../../src/domain/ports';
import { InMemoryInventoryRepository } from '../../src/infrastructure/storage/localInventoryRepository';
import { createTestInventorySnapshot } from '../helpers/inventoryFixture';
import { InMemorySyncMetadataRepository } from '../../src/infrastructure/storage/localSyncMetadataRepository';
import {
  SupabaseInventoryAdapter,
  USER_INVENTORIES_COLUMNS,
  type SupabaseInventoryTableGateway,
  type UserInventoryRow,
} from '../../src/infrastructure/supabase/supabaseInventoryAdapter';

interface SimulatedCloudAccount {
  user: AuthUser;
  password: string;
}

function createSimulatedCloudBackend() {
  const accountsByEmail = new Map<string, SimulatedCloudAccount>();
  const inventoryRowsByUser = new Map<string, UserInventoryRow>();

  const seededUser: AuthUser = {
    id: '3b241101-e2bb-4255-8caf-4136c566a962',
    email: 'angel.rosario@alrcompany.do',
    fullName: 'Angel Luis Rosario',
  };
  accountsByEmail.set(seededUser.email, {
    user: seededUser,
    password: 'ClaveFuerte#2026',
  });

  const gateway: SupabaseInventoryTableGateway = {
    async selectOwnRow(columns: string, userId: string): Promise<UserInventoryRow | null> {
      if (columns !== USER_INVENTORIES_COLUMNS || columns.includes('*')) {
        throw new Error('Violación DELTA: columnas inválidas en selectOwnRow');
      }
      const existing = inventoryRowsByUser.get(userId);
      return existing ? structuredClone(existing) : null;
    },
    async upsertOwnRow(row: UserInventoryRow, columns: string): Promise<UserInventoryRow> {
      if (columns !== USER_INVENTORIES_COLUMNS || columns.includes('*')) {
        throw new Error('Violación DELTA: columnas inválidas en upsertOwnRow');
      }
      const persisted = structuredClone(row);
      inventoryRowsByUser.set(row.user_id, persisted);
      return structuredClone(persisted);
    },
  };

  function createDeviceAuthAdapter(): AuthPort {
    let sessionUser: AuthUser | null = null;
    const listeners = new Set<(user: AuthUser | null) => void>();

    const notify = () => {
      for (const listener of listeners) {
        listener(sessionUser ? { ...sessionUser } : null);
      }
    };

    return {
      async getCurrentUser(): Promise<AuthUser | null> {
        return sessionUser ? { ...sessionUser } : null;
      },
      async signUp(input: SignUpInput) {
        const normalizedEmail = input.email.trim().toLowerCase();
        const created: AuthUser = {
          id: `usr-${accountsByEmail.size + 1}`,
          email: normalizedEmail,
          fullName: input.fullName.trim(),
        };
        accountsByEmail.set(normalizedEmail, {
          user: created,
          password: input.password,
        });
        sessionUser = { ...created };
        notify();
        return {
          user: { ...created },
          requiresEmailConfirmation: false,
        };
      },
      async signIn(input: SignInInput): Promise<AuthUser> {
        const normalizedEmail = input.email.trim().toLowerCase();
        const record = accountsByEmail.get(normalizedEmail);
        if (!record || record.password !== input.password) {
          throw new DomainError('VALIDATION_ERROR', 'Credenciales inválidas.');
        }
        sessionUser = { ...record.user };
        notify();
        return { ...record.user };
      },
      async signOut(): Promise<void> {
        sessionUser = null;
        notify();
      },
      onAuthStateChange(listener: (user: AuthUser | null) => void): () => void {
        listeners.add(listener);
        return () => {
          listeners.delete(listener);
        };
      },
    };
  }

  return {
    gateway,
    createDeviceAuthAdapter,
  };
}

describe('End-to-End Multi-Device Cloud Sync Workflow (Celular Offline <-> Supabase <-> PC)', () => {
  it('sincroniza entrega registrada en la calle sin señal en Banca B-045 desde el Celular hacia la PC al reconectar', async () => {
    const cloud = createSimulatedCloudBackend();
    let isMobileOnline = true;

    const baseMobileCloudAdapter = new SupabaseInventoryAdapter(cloud.gateway);
    const mobileCloudPort: CloudInventoryPort = {
      async pullInventory(userId: string): Promise<CloudInventoryRecord | null> {
        if (!isMobileOnline) {
          throw new Error('ERR_INTERNET_DISCONNECTED');
        }
        return baseMobileCloudAdapter.pullInventory(userId);
      },
      async pushInventory(
        userId: string,
        snapshot: InventorySnapshot
      ): Promise<CloudInventoryRecord> {
        if (!isMobileOnline) {
          throw new Error('ERR_INTERNET_DISCONNECTED');
        }
        return baseMobileCloudAdapter.pushInventory(userId, snapshot);
      },
    };

    // Dispositivo 1: Celular en ruta con 205 bancas
    const mobileRepository = new InMemoryInventoryRepository(createTestInventorySnapshot(205));
    const mobileSyncMetadata = new InMemorySyncMetadataRepository();
    const mobileAuthSync = new AuthSyncService({
      auth: cloud.createDeviceAuthAdapter(),
      cloudInventory: mobileCloudPort,
      repository: mobileRepository,
      syncMetadata: mobileSyncMetadata,
    });

    // 1. Usuario inicia sesión en el celular con conexión activa
    const mobileUser = await mobileAuthSync.loginUser({
      email: 'angel.rosario@alrcompany.do',
      password: 'ClaveFuerte#2026',
    });
    expect(mobileUser.email).toBe('angel.rosario@alrcompany.do');
    expect(mobileAuthSync.getSyncState().status).toBe('SYNCED');

    // 2. En la calle pierde señal y registra entrega de 25 rollos CON-001 a Banca B-045
    isMobileOnline = false;

    const snapshotBeforeDelivery = structuredClone(mobileRepository.load());
    const branchB045 = snapshotBeforeDelivery.branches.find((b) => b.code === 'B-045');
    const roll80 = snapshotBeforeDelivery.consumables.find((c) => c.code === 'CON-001');

    expect(branchB045).toBeDefined();
    expect(roll80).toBeDefined();
    expect(roll80?.warehouseStock).toBe(450);

    const deliveredQty = 25;
    roll80!.warehouseStock -= deliveredQty; // 450 -> 425
    roll80!.totalDelivered += deliveredQty;
    roll80!.updatedAt = '2026-12-18T17:40:00.000Z';
    branchB045!.lastDeliveryDate = '2026-12-18';

    snapshotBeforeDelivery.branchStocks.push({
      branchId: branchB045!.id,
      itemId: roll80!.id,
      totalDelivered: deliveredQty,
      lastDeliveredQty: deliveredQty,
      lastDeliveryDate: '2026-12-18',
      lastAuditedQty: null,
      lastAuditDate: null,
    });

    const offlineDelivery: DeliveryRecord = {
      id: 'del-offline-b045',
      folio: 'ENT-20261218-0045',
      date: '2026-12-18',
      createdAt: '2026-12-18T17:40:00.000Z',
      branchId: branchB045!.id,
      branchCode: branchB045!.code,
      branchName: branchB045!.name,
      branchZone: branchB045!.zone,
      deliveredBy: 'Angel Luis Rosario',
      receivedBy: branchB045!.contactName,
      consumableLines: [
        {
          itemId: roll80!.id,
          itemCode: roll80!.code,
          itemName: roll80!.name,
          unit: roll80!.unit,
          quantity: deliveredQty,
        },
      ],
      equipmentLines: [],
      notes: 'Entrega de rollos térmicos en ruta offline a Banca B-045.',
    };

    snapshotBeforeDelivery.deliveries.unshift(offlineDelivery);
    snapshotBeforeDelivery.version += 1;
    snapshotBeforeDelivery.updatedAt = '2026-12-18T17:40:00.000Z';

    mobileRepository.save(snapshotBeforeDelivery);
    const localChangeState = mobileAuthSync.recordLocalChange();
    expect(localChangeState.hasPendingLocalChanges).toBe(true);

    // Intento de sincronización sin señal mantiene datos locales intactos
    const whileOfflineState = await mobileAuthSync.syncWithCloud();
    expect(whileOfflineState.status).toBe('OFFLINE_PENDING');
    expect(whileOfflineState.hasPendingLocalChanges).toBe(true);

    // 3. El celular recupera señal y sincroniza a la nube
    isMobileOnline = true;
    const reconnectedState = await mobileAuthSync.syncWithCloud();
    expect(reconnectedState.status).toBe('SYNCED');
    expect(reconnectedState.hasPendingLocalChanges).toBe(false);

    // 4. Dispositivo 2: PC en oficina inicia con seed local por defecto (stock 450, sin entrega en B-045)
    const pcRepository = new InMemoryInventoryRepository(createTestInventorySnapshot(205));
    const pcSyncMetadata = new InMemorySyncMetadataRepository();
    const pcAuthSync = new AuthSyncService({
      auth: cloud.createDeviceAuthAdapter(),
      cloudInventory: new SupabaseInventoryAdapter(cloud.gateway),
      repository: pcRepository,
      syncMetadata: pcSyncMetadata,
    });

    expect(
      pcRepository.load().consumables.find((c) => c.code === 'CON-001')?.warehouseStock
    ).toBe(450);
    expect(
      pcRepository.load().deliveries.find((d) => d.branchCode === 'B-045')
    ).toBeUndefined();

    // Usuario inicia sesión en la PC y recibe automáticamente el inventario actualizado de la nube
    const pcUser = await pcAuthSync.loginUser({
      email: 'angel.rosario@alrcompany.do',
      password: 'ClaveFuerte#2026',
    });

    expect(pcUser.id).toBe(mobileUser.id);
    expect(pcAuthSync.getSyncState().status).toBe('SYNCED');

    const hydratedPcSnapshot = pcRepository.load();
    const pcRoll80 = hydratedPcSnapshot.consumables.find((c) => c.code === 'CON-001');
    const pcBranchB045 = hydratedPcSnapshot.branches.find((b) => b.code === 'B-045');
    const pcDeliveryB045 = hydratedPcSnapshot.deliveries.find((d) => d.branchCode === 'B-045');
    const pcBranchStockB045 = hydratedPcSnapshot.branchStocks.find(
      (s) => s.branchId === pcBranchB045?.id && s.itemId === pcRoll80?.id
    );

    expect(pcRoll80?.warehouseStock).toBe(425);
    expect(pcBranchB045?.lastDeliveryDate).toBe('2026-12-18');
    expect(pcDeliveryB045?.folio).toBe('ENT-20261218-0045');
    expect(pcDeliveryB045?.consumableLines[0]?.quantity).toBe(25);
    expect(pcBranchStockB045?.totalDelivered).toBe(25);
  });
});
