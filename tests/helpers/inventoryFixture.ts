import type {
  Branch,
  ConsumableItem,
  EquipmentAsset,
  InventorySnapshot,
} from '../../src/domain/entities';

const TEST_ZONES = [
  'Zona Centro',
  'Zona Este',
  'Zona Norte',
  'Zona Sur',
  'Villa Cesarina',
  'Ruta Metropolitana',
] as const;

export function createTestInventorySnapshot(branchCount = 205): InventorySnapshot {
  const nowIso = '2026-12-18T12:00:00.000Z';

  const branches: Branch[] = Array.from({ length: branchCount }, (_, index) => {
    const numberStr = String(index + 1).padStart(3, '0');
    const zone = TEST_ZONES[index % TEST_ZONES.length]!;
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
  ];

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
      notes: 'Lista en almacén',
    },
  ];

  return {
    version: 1,
    updatedAt: nowIso,
    warehouse: {
      name: 'Almacén Central',
      lastAuditDate: null,
      lastEntryDate: null,
    },
    branches,
    consumables,
    branchStocks: [],
    equipments,
    deliveries: [],
    warehouseEntries: [],
    audits: [],
  };
}
