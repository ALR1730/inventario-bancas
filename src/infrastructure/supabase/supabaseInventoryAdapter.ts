import type { SupabaseClient } from '@supabase/supabase-js';
import type { CloudInventoryRecord } from '../../domain/authEntities';
import { DomainError, type InventorySnapshot } from '../../domain/entities';
import type { CloudInventoryPort } from '../../domain/ports';
import { validateBoundedText } from '../../domain/validation';

export const USER_INVENTORIES_TABLE = 'user_inventories';
export const USER_INVENTORIES_COLUMNS = 'user_id, snapshot, version, updated_at';
const MAX_USER_ID_LENGTH = 128;

export interface UserInventoryRow {
  user_id: string;
  snapshot: InventorySnapshot;
  version: number;
  updated_at: string;
}

export interface SupabaseInventoryTableGateway {
  selectOwnRow(columns: string, userId: string): Promise<UserInventoryRow | null>;
  upsertOwnRow(row: UserInventoryRow, columns: string): Promise<UserInventoryRow>;
}

export function createSupabaseTableGateway(client: SupabaseClient): SupabaseInventoryTableGateway {
  return {
    async selectOwnRow(columns: string, userId: string): Promise<UserInventoryRow | null> {
      const { data, error } = await client
        .from(USER_INVENTORIES_TABLE)
        .select(columns)
        .eq('user_id', userId)
        .maybeSingle();

      if (error) {
        throw new Error(`Error al consultar inventario en la nube: ${error.message}`);
      }
      return (data as UserInventoryRow | null) ?? null;
    },

    async upsertOwnRow(row: UserInventoryRow, columns: string): Promise<UserInventoryRow> {
      const { data, error } = await client
        .from(USER_INVENTORIES_TABLE)
        .upsert(row, { onConflict: 'user_id' })
        .select(columns)
        .single();

      if (error || !data) {
        throw new Error(
          `Error al guardar inventario en la nube: ${error?.message ?? 'Respuesta vacía'}`
        );
      }
      return data as unknown as UserInventoryRow;
    },
  };
}

export class SupabaseInventoryAdapter implements CloudInventoryPort {
  private readonly gateway: SupabaseInventoryTableGateway;

  constructor(gateway: SupabaseInventoryTableGateway) {
    this.gateway = gateway;
  }

  async pullInventory(userId: string): Promise<CloudInventoryRecord | null> {
    const cleanUserId = validateBoundedText(userId, 'userId', MAX_USER_ID_LENGTH, true);
    const row = await this.gateway.selectOwnRow(USER_INVENTORIES_COLUMNS, cleanUserId);

    if (!row) {
      return null;
    }

    if (row.user_id !== cleanUserId) {
      throw new DomainError(
        'SECURITY_VIOLATION',
        'Discrepancia de propietario detectada en inventario remoto (mitigación BOLA/IDOR).'
      );
    }

    return {
      userId: row.user_id,
      snapshot: row.snapshot,
      version: row.version,
      updatedAt: row.updated_at,
    };
  }

  async pushInventory(
    userId: string,
    snapshot: InventorySnapshot
  ): Promise<CloudInventoryRecord> {
    const cleanUserId = validateBoundedText(userId, 'userId', MAX_USER_ID_LENGTH, true);
    const payload: UserInventoryRow = {
      user_id: cleanUserId,
      snapshot: structuredClone(snapshot),
      version: Math.max(1, snapshot.version),
      updated_at: snapshot.updatedAt || new Date().toISOString(),
    };

    const saved = await this.gateway.upsertOwnRow(payload, USER_INVENTORIES_COLUMNS);
    if (saved.user_id !== cleanUserId) {
      throw new DomainError(
        'SECURITY_VIOLATION',
        'Discrepancia de propietario al persistir inventario remoto.'
      );
    }

    return {
      userId: saved.user_id,
      snapshot: saved.snapshot,
      version: saved.version,
      updatedAt: saved.updated_at,
    };
  }
}
