import { describe, expect, it, vi } from 'vitest';
import { DomainError } from '../../src/domain/entities';
import { createInitialSeedSnapshot } from '../../src/infrastructure/storage/localInventoryRepository';
import {
  SupabaseInventoryAdapter,
  USER_INVENTORIES_COLUMNS,
  type SupabaseInventoryTableGateway,
  type UserInventoryRow,
} from '../../src/infrastructure/supabase/supabaseInventoryAdapter';

async function expectDomainErrorCode(
  action: () => Promise<unknown>,
  expectedCode: DomainError['code']
): Promise<void> {
  try {
    await action();
    expect.fail(`Se esperaba DomainError('${expectedCode}')`);
  } catch (error) {
    expect(error).toBeInstanceOf(DomainError);
    expect((error as DomainError).code).toBe(expectedCode);
  }
}

describe('SupabaseInventoryAdapter — Integration Tests (Protocolo DELTA)', () => {
  it('DELTA No SELECT * & roundtrip: pullInventory y pushInventory usan explícitamente USER_INVENTORIES_COLUMNS y rechazan userId vacío', async () => {
    const tableStore = new Map<string, UserInventoryRow>();
    const observedColumnClauses: string[] = [];

    const gateway: SupabaseInventoryTableGateway = {
      selectOwnRow: vi.fn(async (columns: string, userId: string) => {
        observedColumnClauses.push(columns);
        if (columns.includes('*')) {
          throw new Error('Violación DELTA: prohibido SELECT *');
        }
        const found = tableStore.get(userId);
        return found ? structuredClone(found) : null;
      }),
      upsertOwnRow: vi.fn(async (row: UserInventoryRow, columns: string) => {
        observedColumnClauses.push(columns);
        if (columns.includes('*')) {
          throw new Error('Violación DELTA: prohibido RETURNING *');
        }
        const saved = structuredClone(row);
        tableStore.set(row.user_id, saved);
        return structuredClone(saved);
      }),
    };

    const adapter = new SupabaseInventoryAdapter(gateway);
    const snapshot = createInitialSeedSnapshot(15);
    snapshot.updatedAt = '2026-12-18T16:00:00.000Z';

    await expectDomainErrorCode(() => adapter.pullInventory(''), 'VALIDATION_ERROR');
    await expectDomainErrorCode(() => adapter.pullInventory('   '), 'VALIDATION_ERROR');
    await expectDomainErrorCode(() => adapter.pushInventory('', snapshot), 'VALIDATION_ERROR');
    await expectDomainErrorCode(() => adapter.pushInventory('   ', snapshot), 'VALIDATION_ERROR');

    expect(gateway.selectOwnRow).not.toHaveBeenCalled();
    expect(gateway.upsertOwnRow).not.toHaveBeenCalled();

    const emptyPull = await adapter.pullInventory('550e8400-e29b-41d4-a716-446655440000');
    expect(emptyPull).toBeNull();

    const pushed = await adapter.pushInventory('550e8400-e29b-41d4-a716-446655440000', snapshot);
    expect(pushed.userId).toBe('550e8400-e29b-41d4-a716-446655440000');
    expect(pushed.snapshot).toEqual(snapshot);
    expect(pushed.version).toBeGreaterThanOrEqual(1);

    const pulled = await adapter.pullInventory('550e8400-e29b-41d4-a716-446655440000');
    expect(pulled).not.toBeNull();
    expect(pulled?.userId).toBe('550e8400-e29b-41d4-a716-446655440000');
    expect(pulled?.snapshot).toEqual(snapshot);

    expect(observedColumnClauses.length).toBe(3);
    for (const columns of observedColumnClauses) {
      expect(columns).toBe(USER_INVENTORIES_COLUMNS);
      expect(columns.includes('*')).toBe(false);
    }
  });

  it('DELTA mitigación BOLA/IDOR: lanza DomainError(SECURITY_VIOLATION) si el gateway devuelve una fila con user_id distinto al solicitado', async () => {
    const mismatchedGateway: SupabaseInventoryTableGateway = {
      selectOwnRow: vi.fn(async () => ({
        user_id: '99999999-e29b-41d4-a716-446655449999',
        snapshot: createInitialSeedSnapshot(5),
        version: 1,
        updated_at: '2026-12-18T14:00:00.000Z',
      })),
      upsertOwnRow: vi.fn(async (row) => structuredClone(row)),
    };

    const adapter = new SupabaseInventoryAdapter(mismatchedGateway);

    await expectDomainErrorCode(
      () => adapter.pullInventory('11111111-e29b-41d4-a716-446655441111'),
      'SECURITY_VIOLATION'
    );
  });
});
