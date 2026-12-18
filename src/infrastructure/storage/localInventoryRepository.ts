import type { InventorySnapshot } from '../../domain/entities';
import type { InventoryRepositoryPort } from '../../domain/ports';

const LEGACY_DEMO_STORAGE_KEY = 'alr_inventario_almacen_bancas_v1';
const STORAGE_KEY = 'alr_inventario_almacen_bancas_v2';

export function createEmptySnapshot(): InventorySnapshot {
  return {
    version: 1,
    updatedAt: new Date().toISOString(),
    warehouse: {
      name: 'Almacén Central',
      lastAuditDate: null,
      lastEntryDate: null,
    },
    branches: [],
    consumables: [],
    branchStocks: [],
    equipments: [],
    deliveries: [],
    warehouseEntries: [],
    audits: [],
  };
}

/** Backward-compat alias: always returns an empty snapshot (no demo data). */
export function createInitialSeedSnapshot(_branchCount = 0): InventorySnapshot {
  return createEmptySnapshot();
}

export class InMemoryInventoryRepository implements InventoryRepositoryPort {
  private snapshot: InventorySnapshot;

  constructor(initial: InventorySnapshot) {
    this.snapshot = structuredClone(initial);
  }

  load(): InventorySnapshot {
    return this.snapshot;
  }

  save(snapshot: InventorySnapshot): void {
    this.snapshot = structuredClone(snapshot);
  }
}

export class LocalInventoryRepository implements InventoryRepositoryPort {
  private memoryFallback: InventorySnapshot | null = null;

  load(): InventorySnapshot {
    if (typeof window === 'undefined' || !window.localStorage) {
      if (!this.memoryFallback) {
        this.memoryFallback = createEmptySnapshot();
      }
      return this.memoryFallback;
    }

    // Limpiar caché heredada con datos de demostración si existía
    if (window.localStorage.getItem(LEGACY_DEMO_STORAGE_KEY) !== null) {
      window.localStorage.removeItem(LEGACY_DEMO_STORAGE_KEY);
    }

    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      const empty = createEmptySnapshot();
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(empty));
      return empty;
    }

    try {
      const parsed = JSON.parse(raw) as InventorySnapshot;
      if (!parsed || !Array.isArray(parsed.branches) || !Array.isArray(parsed.consumables)) {
        const empty = createEmptySnapshot();
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(empty));
        return empty;
      }
      return parsed;
    } catch {
      const empty = createEmptySnapshot();
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(empty));
      return empty;
    }
  }

  save(snapshot: InventorySnapshot): void {
    this.memoryFallback = structuredClone(snapshot);
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(snapshot));
    }
  }
}
