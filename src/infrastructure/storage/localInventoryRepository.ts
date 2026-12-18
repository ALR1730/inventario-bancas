import type {
  Branch,
  ConsumableItem,
  EquipmentAsset,
  InventorySnapshot,
} from '../../domain/entities';
import type { InventoryRepositoryPort } from '../../domain/ports';

const STORAGE_KEY = 'alr_inventario_almacen_bancas_v1';

const ZONES = [
  'Zona Centro',
  'Zona Este',
  'Zona Norte',
  'Zona Sur',
  'Villa Cesarina',
  'Ruta Metropolitana',
] as const;

export function createInitialSeedSnapshot(branchCount = 205): InventorySnapshot {
  const nowIso = '2026-12-18T12:00:00.000Z';

  const branches: Branch[] = Array.from({ length: branchCount }, (_, index) => {
    const numberStr = String(index + 1).padStart(3, '0');
    const zone = ZONES[index % ZONES.length]!;
    return {
      id: `branch-${numberStr}`,
      code: `B-${numberStr}`,
      name: `Banca ${numberStr} - ${zone}`,
      zone,
      address: `Sector ${zone}, Local #${index + 1}`,
      contactName: `Encargado Banca ${numberStr}`,
      contactPhone: `809-555-${String(index + 1).padStart(4, '0')}`,
      isActive: true,
      lastDeliveryDate: index < 3 ? '2026-12-15' : null,
      lastAuditDate: index < 2 ? '2026-12-16' : null,
      notes: '',
    };
  });

  const consumables: ConsumableItem[] = [
    {
      id: 'item-roll-80',
      code: 'CON-001',
      name: 'Rollo Térmico 80mm x 80m',
      category: 'Papelería Térmica',
      unit: 'rollo',
      warehouseStock: 450,
      minStock: 100,
      totalDelivered: 30,
      updatedAt: nowIso,
    },
    {
      id: 'item-roll-57',
      code: 'CON-002',
      name: 'Rollo Térmico 57mm POS / Verifone',
      category: 'Papelería Térmica',
      unit: 'rollo',
      warehouseStock: 380,
      minStock: 80,
      totalDelivered: 20,
      updatedAt: nowIso,
    },
    {
      id: 'item-toner-85a',
      code: 'CON-003',
      name: 'Tóner / Tinta Impresora',
      category: 'Impresión',
      unit: 'unidad',
      warehouseStock: 18,
      minStock: 10,
      totalDelivered: 2,
      updatedAt: nowIso,
    },
    {
      id: 'item-cable-utp',
      code: 'CON-004',
      name: 'Cable de Red UTP Cat6 (Patch Cord)',
      category: 'Redes y Conectividad',
      unit: 'unidad',
      warehouseStock: 35,
      minStock: 15,
      totalDelivered: 4,
      updatedAt: nowIso,
    },
    {
      id: 'item-regleta',
      code: 'CON-005',
      name: 'Regleta Supresor de Voltaje 6 Tomas',
      category: 'Energía',
      unit: 'unidad',
      warehouseStock: 8,
      minStock: 12,
      totalDelivered: 5,
      updatedAt: nowIso,
    },
    {
      id: 'item-bateria-ups',
      code: 'CON-006',
      name: 'Batería 12V 7Ah para UPS / Inversor',
      category: 'Energía',
      unit: 'unidad',
      warehouseStock: 14,
      minStock: 10,
      totalDelivered: 3,
      updatedAt: nowIso,
    },
  ];

  const firstBranchId = branches[0]?.id ?? null;
  const secondBranchId = branches[1]?.id ?? null;

  const equipments: EquipmentAsset[] = [
    {
      id: 'asset-imp-001',
      assetCode: 'EQ-0001',
      name: 'Impresora Térmica Epson TM-T20III',
      category: 'Impresoras',
      brandModel: 'Epson TM-T20III USB/LAN',
      serialNumber: 'SN-EPS-2026001',
      condition: 'OPERATIVO',
      locationType: 'ALMACEN',
      branchId: null,
      assignedDate: null,
      lastVerifiedDate: '2026-12-15',
      notes: 'Lista en almacén para despacho',
    },
    {
      id: 'asset-pos-002',
      assetCode: 'EQ-0002',
      name: 'Celular / Terminal Ventas Samsung A15',
      category: 'Celulares / POS',
      brandModel: 'Samsung Galaxy A15',
      serialNumber: 'SN-SAM-2026002',
      condition: 'OPERATIVO',
      locationType: 'ALMACEN',
      branchId: null,
      assignedDate: null,
      lastVerifiedDate: '2026-12-15',
      notes: 'Configurado con APN de datos',
    },
    {
      id: 'asset-ups-003',
      assetCode: 'EQ-0003',
      name: 'UPS Respaldo 1000VA',
      category: 'Energía / UPS',
      brandModel: 'APC Back-UPS 1000VA',
      serialNumber: 'SN-APC-2026003',
      condition: 'OPERATIVO',
      locationType: 'ALMACEN',
      branchId: null,
      assignedDate: null,
      lastVerifiedDate: '2026-12-15',
      notes: 'Batería nueva verificada',
    },
    {
      id: 'asset-imp-004',
      assetCode: 'EQ-0004',
      name: 'Impresora Térmica Epson TM-T20III',
      category: 'Impresoras',
      brandModel: 'Epson TM-T20III',
      serialNumber: 'SN-EPS-2026004',
      condition: 'OPERATIVO',
      locationType: firstBranchId ? 'BANCA' : 'ALMACEN',
      branchId: firstBranchId,
      assignedDate: firstBranchId ? '2026-12-15' : null,
      lastVerifiedDate: firstBranchId ? '2026-12-16' : null,
      notes: 'Instalada en mostrador caja 1',
    },
    {
      id: 'asset-rt-005',
      assetCode: 'EQ-0005',
      name: 'Router LTE / Wi-Fi MikroTik',
      category: 'Redes',
      brandModel: 'MikroTik hAP lite',
      serialNumber: 'SN-MKT-2026005',
      condition: 'OPERATIVO',
      locationType: secondBranchId ? 'BANCA' : 'ALMACEN',
      branchId: secondBranchId,
      assignedDate: secondBranchId ? '2026-12-15' : null,
      lastVerifiedDate: secondBranchId ? '2026-12-16' : null,
      notes: 'Enlace principal banca',
    },
  ];

  return {
    version: 1,
    updatedAt: nowIso,
    warehouse: {
      name: 'Almacén Central',
      lastAuditDate: '2026-12-15',
      lastEntryDate: '2026-12-14',
    },
    branches,
    consumables,
    branchStocks: firstBranchId
      ? [
          {
            branchId: firstBranchId,
            itemId: 'item-roll-80',
            totalDelivered: 12,
            lastDeliveredQty: 12,
            lastDeliveryDate: '2026-12-15',
            lastAuditedQty: 10,
            lastAuditDate: '2026-12-16',
          },
        ]
      : [],
    equipments,
    deliveries: firstBranchId
      ? [
          {
            id: 'seed-del-001',
            folio: 'ENT-20261215-0001',
            date: '2026-12-15',
            createdAt: '2026-12-15T10:30:00.000Z',
            branchId: branches[0]!.id,
            branchCode: branches[0]!.code,
            branchName: branches[0]!.name,
            branchZone: branches[0]!.zone,
            deliveredBy: 'Angel Luis Rosario',
            receivedBy: branches[0]!.contactName,
            consumableLines: [
              {
                itemId: 'item-roll-80',
                itemCode: 'CON-001',
                itemName: 'Rollo Térmico 80mm x 80m',
                unit: 'rollo',
                quantity: 12,
              },
            ],
            equipmentLines: [
              {
                assetId: 'asset-imp-004',
                assetCode: 'EQ-0004',
                assetName: 'Impresora Térmica Epson TM-T20III',
                serialNumber: 'SN-EPS-2026004',
                action: 'ENTREGA',
                condition: 'OPERATIVO',
              },
            ],
            notes: 'Entrega inicial de material térmico e impresora operativa.',
          },
        ]
      : [],
    warehouseEntries: [
      {
        id: 'seed-ent-001',
        folio: 'ING-20261214-0001',
        date: '2026-12-14',
        createdAt: '2026-12-14T09:00:00.000Z',
        supplierOrSource: 'Suplidora General de Papelería y Equipos',
        registeredBy: 'Angel Luis Rosario',
        consumableLines: [
          {
            itemId: 'item-roll-80',
            itemCode: 'CON-001',
            itemName: 'Rollo Térmico 80mm x 80m',
            unit: 'rollo',
            quantity: 200,
          },
          {
            itemId: 'item-roll-57',
            itemCode: 'CON-002',
            itemName: 'Rollo Térmico 57mm POS / Verifone',
            unit: 'rollo',
            quantity: 150,
          },
        ],
        notes: 'Abastecimiento mensual de almacén.',
      },
    ],
    audits: firstBranchId
      ? [
          {
            id: 'seed-aud-001',
            folio: 'LEV-20261216-0001',
            date: '2026-12-16',
            createdAt: '2026-12-16T14:15:00.000Z',
            targetType: 'BANCA',
            branchId: branches[0]!.id,
            branchCode: branches[0]!.code,
            branchName: branches[0]!.name,
            auditedBy: 'Angel Luis Rosario',
            presentPerson: branches[0]!.contactName,
            consumableChecks: [
              {
                itemId: 'item-roll-80',
                itemCode: 'CON-001',
                itemName: 'Rollo Térmico 80mm x 80m',
                unit: 'rollo',
                expectedQuantity: 12,
                countedQuantity: 10,
                difference: -2,
                applyAdjustment: false,
                note: '2 rollos utilizados en ventas del día',
              },
            ],
            equipmentChecks: [
              {
                assetId: 'asset-imp-004',
                assetCode: 'EQ-0004',
                assetName: 'Impresora Térmica Epson TM-T20III',
                serialNumber: 'SN-EPS-2026004',
                previousCondition: 'OPERATIVO',
                verifiedCondition: 'OPERATIVO',
                presentOnSite: true,
                note: 'Serial e impresión verificados correctamente',
              },
            ],
            observations: 'Sucursal en orden y operando sin novedades.',
          },
          {
            id: 'seed-aud-002',
            folio: 'LEV-20261215-0001',
            date: '2026-12-15',
            createdAt: '2026-12-15T08:30:00.000Z',
            targetType: 'ALMACEN',
            branchId: null,
            branchCode: null,
            branchName: null,
            auditedBy: 'Angel Luis Rosario',
            presentPerson: 'Almacén Central',
            consumableChecks: [
              {
                itemId: 'item-roll-80',
                itemCode: 'CON-001',
                itemName: 'Rollo Térmico 80mm x 80m',
                unit: 'rollo',
                expectedQuantity: 450,
                countedQuantity: 450,
                difference: 0,
                applyAdjustment: true,
                note: 'Conteo físico exacto en estantería A1',
              },
            ],
            equipmentChecks: [
              {
                assetId: 'asset-imp-001',
                assetCode: 'EQ-0001',
                assetName: 'Impresora Térmica Epson TM-T20III',
                serialNumber: 'SN-EPS-2026001',
                previousCondition: 'OPERATIVO',
                verifiedCondition: 'OPERATIVO',
                presentOnSite: true,
                note: 'En caja con fuente y cable USB',
              },
            ],
            observations: 'Levantamiento físico de almacén cuadrado.',
          },
        ]
      : [],
  };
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
        this.memoryFallback = createInitialSeedSnapshot(205);
      }
      return this.memoryFallback;
    }

    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      const seed = createInitialSeedSnapshot(205);
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(seed));
      return seed;
    }

    try {
      const parsed = JSON.parse(raw) as InventorySnapshot;
      if (!parsed || !Array.isArray(parsed.branches) || !Array.isArray(parsed.consumables)) {
        const seed = createInitialSeedSnapshot(205);
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(seed));
        return seed;
      }
      return parsed;
    } catch {
      const seed = createInitialSeedSnapshot(205);
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(seed));
      return seed;
    }
  }

  save(snapshot: InventorySnapshot): void {
    this.memoryFallback = structuredClone(snapshot);
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(snapshot));
    }
  }
}
