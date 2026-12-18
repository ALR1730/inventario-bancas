import { describe, expect, it, vi } from 'vitest';
import {
  InventoryService,
  type InventoryServiceDependencies,
} from '../../src/application/inventoryService';
import {
  DOMAIN_LIMITS,
  DomainError,
  type Branch,
  type InventorySnapshot,
} from '../../src/domain/entities';
import type {
  ExcelWorkbookPort,
  FileSecurityValidatorPort,
  WordReportPort,
} from '../../src/domain/ports';
import { InMemoryInventoryRepository } from '../../src/infrastructure/storage/localInventoryRepository';

const ZONES = ['Zona Norte', 'Zona Sur', 'Zona Este', 'Zona Metropolitana'] as const;

function buildFixtureSnapshot(branchCount = 205): InventorySnapshot {
  const branches: Branch[] = Array.from({ length: branchCount }, (_, idx) => {
    const num = String(idx + 1).padStart(3, '0');
    let lastAuditDate: string | null = null;
    if (idx === 0) {
      lastAuditDate = '2026-12-10';
    } else if (idx === 1) {
      lastAuditDate = '2026-10-01';
    }

    return {
      id: `branch-${num}`,
      code: `B-${num}`,
      name: `Banca ${num} ${ZONES[idx % ZONES.length]}`,
      zone: ZONES[idx % ZONES.length],
      address: `Calle Principal #${idx + 1}`,
      contactName: `Encargado ${num}`,
      contactPhone: `809-555-${String(idx + 1).padStart(4, '0')}`,
      isActive: idx !== branchCount - 1, // branch-205 inactive to test active filtering
      lastDeliveryDate: null,
      lastAuditDate,
      notes: '',
    };
  });

  return {
    version: 1,
    updatedAt: '2026-12-01T00:00:00.000Z',
    warehouse: {
      name: 'Almacén Central',
      lastAuditDate: null,
      lastEntryDate: null,
    },
    branches,
    consumables: [
      {
        id: 'item-roll',
        code: 'CONS-ROLL-80',
        name: 'Rollo Térmico 80mm',
        category: 'Papelería',
        unit: 'unidad',
        warehouseStock: 50,
        minStock: 15,
        totalDelivered: 0,
        updatedAt: '2026-12-01T00:00:00.000Z',
      },
      {
        id: 'item-ribbon',
        code: 'CONS-RIB-01',
        name: 'Cinta Impresora Matricial',
        category: 'Consumibles',
        unit: 'unidad',
        warehouseStock: 5,
        minStock: 10,
        totalDelivered: 0,
        updatedAt: '2026-12-01T00:00:00.000Z',
      },
    ],
    branchStocks: [
      {
        branchId: 'branch-020',
        itemId: 'item-roll',
        totalDelivered: 15,
        lastDeliveredQty: 15,
        lastDeliveryDate: '2026-12-05',
        lastAuditedQty: null,
        lastAuditDate: null,
      },
    ],
    equipments: [
      {
        id: 'asset-1',
        assetCode: 'EQ-IMP-001',
        name: 'Impresora Térmica Epson',
        category: 'Impresoras',
        brandModel: 'Epson TM-T20III',
        serialNumber: 'SN-IMP-001',
        condition: 'OPERATIVO',
        locationType: 'ALMACEN',
        branchId: null,
        assignedDate: null,
        lastVerifiedDate: null,
        notes: '',
      },
      {
        id: 'asset-2',
        assetCode: 'EQ-POS-002',
        name: 'Terminal POS Verifone',
        category: 'Terminales',
        brandModel: 'Verifone V200c',
        serialNumber: 'SN-POS-002',
        condition: 'OPERATIVO',
        locationType: 'BANCA',
        branchId: 'branch-012',
        assignedDate: '2026-11-15',
        lastVerifiedDate: null,
        notes: '',
      },
      {
        id: 'asset-20',
        assetCode: 'EQ-IMP-020',
        name: 'Impresora Térmica Banca 020',
        category: 'Impresoras',
        brandModel: 'Star TSP100',
        serialNumber: 'SN-IMP-020',
        condition: 'OPERATIVO',
        locationType: 'BANCA',
        branchId: 'branch-020',
        assignedDate: '2026-11-20',
        lastVerifiedDate: null,
        notes: '',
      },
    ],
    deliveries: [],
    warehouseEntries: [],
    audits: [],
  };
}

function createServiceContext(initialSnapshot = buildFixtureSnapshot(205)) {
  const repository = new InMemoryInventoryRepository(initialSnapshot);
  const excelWorkbook: ExcelWorkbookPort = {
    exportWorkbook: vi.fn(async () => new Uint8Array([0x50, 0x4b, 0x03, 0x04])),
    importWorkbook: vi.fn(async () => initialSnapshot),
  };
  const wordReport: WordReportPort = {
    generateDeliveryReport: vi.fn(async () => new Uint8Array([0x50, 0x4b, 0x03, 0x04])),
    generateAuditReport: vi.fn(async () => new Uint8Array([0x50, 0x4b, 0x03, 0x04])),
    generateGeneralReport: vi.fn(async () => new Uint8Array([0x50, 0x4b, 0x03, 0x04])),
  };
  const fileValidator: FileSecurityValidatorPort = {
    validateXlsxUpload: vi.fn(),
  };

  const deps: InventoryServiceDependencies = {
    repository,
    excelWorkbook,
    wordReport,
    fileValidator,
  };

  return {
    service: new InventoryService(deps),
    repository,
    excelWorkbook,
    wordReport,
    fileValidator,
  };
}

describe('InventoryService — Application & Domain Use Cases', () => {
  it('searches and filters across +205 branches by number, code, zone, and pending audit status', () => {
    const { service } = createServiceContext();

    const byNumber = service.searchBranches({ query: '045' });
    expect(byNumber.some((b) => b.code === 'B-045')).toBe(true);

    const byCode = service.searchBranches({ query: 'b-045' });
    expect(byCode).toHaveLength(1);
    expect(byCode[0]?.code).toBe('B-045');

    const byZone = service.searchBranches({ zone: 'Zona Norte' });
    expect(byZone.length).toBeGreaterThan(45);
    expect(byZone.every((b) => b.zone === 'Zona Norte' && b.isActive)).toBe(true);

    const neverAudited = service.searchBranches({ onlyNeverAudited: true });
    expect(neverAudited.every((b) => b.lastAuditDate === null && b.isActive)).toBe(true);
    expect(neverAudited).toHaveLength(202); // 204 active minus branch-001 and branch-002

    const pendingOver30Days = service.searchBranches({
      onlyPendingAuditDays: 30,
      referenceDate: '2026-12-18',
    });
    expect(pendingOver30Days.some((b) => b.code === 'B-002')).toBe(true); // audited 2026-10-01 (>30d)
    expect(pendingOver30Days.some((b) => b.code === 'B-001')).toBe(false); // audited 2026-12-10 (<30d)

    const allIncludingInactive = service.searchBranches({ includeInactive: true });
    expect(allIncludingInactive).toHaveLength(205);

    const kpi = service.getKpiSummary('2026-12-18');
    expect(kpi.totalBranches).toBe(205);
    expect(kpi.activeBranches).toBe(204);
    expect(kpi.lowStockConsumablesCount).toBe(1); // item-ribbon stock 5 < minStock 10
    expect(kpi.equipmentInWarehouseCount).toBe(1);
    expect(kpi.equipmentInBranchesCount).toBe(2);
  });

  it('imports branches in bulk from delimited text and prevents duplicate branch codes on manual creation', () => {
    const { service } = createServiceContext();

    const bulkText = [
      'B-206 | Banca Villa Mella | Zona Norte | Av. Hermanas Mirabal 45 | Luis Diaz | 809-555-0206',
      'B-207\tBanca Alma Rosa\tZona Este\tCalle San Vicente 18\tMaria Soto\t809-555-0207',
      'B-001 | Banca 001 Renovada | Zona Metropolitana | Av. Winston Churchill 1 | Pedro Gil | 809-555-9999',
      '   ',
    ].join('\n');

    const result = service.bulkImportBranchesFromText(bulkText);
    expect(result).toEqual({ added: 2, updated: 1 });

    const updatedB001 = service.searchBranches({ query: 'B-001' })[0];
    expect(updatedB001?.name).toBe('Banca 001 Renovada');
    expect(service.searchBranches({ includeInactive: true })).toHaveLength(207);

    expect(() =>
      service.upsertBranch({
        code: 'B-045',
        name: 'Banca Duplicada',
        zone: 'Zona Sur',
      })
    ).toThrow(DomainError);

    const oversizedBulk = Array.from(
      { length: DOMAIN_LIMITS.MAX_BRANCH_BULK_LINES + 1 },
      (_, i) => `B-9${i} | Banca Extra ${i} | Zona Norte`
    ).join('\n');
    expect(() => service.bulkImportBranchesFromText(oversizedBulk)).toThrow(DomainError);
  });

  it('registers warehouse entries, incrementing stock and updating warehouse lastEntryDate', () => {
    const { service } = createServiceContext();

    const entry = service.registerWarehouseEntry({
      date: '2026-12-18',
      supplierOrSource: 'Suplidora Papelera SRL',
      registeredBy: 'Carlos Ruiz',
      consumableLines: [{ itemId: 'item-roll', quantity: 30 }],
      notes: 'Abastecimiento quincenal',
    });

    expect(entry.folio).toBeTruthy();
    expect(entry.date).toBe('2026-12-18');
    expect(entry.consumableLines[0]?.quantity).toBe(30);

    const snapshot = service.getSnapshot();
    const roll = snapshot.consumables.find((c) => c.id === 'item-roll');
    expect(roll?.warehouseStock).toBe(80);
    expect(snapshot.warehouse.lastEntryDate).toBe('2026-12-18');
    expect(snapshot.warehouseEntries).toHaveLength(1);
  });

  it('registers mixed deliveries (consumables + equipment ENTREGA & RETIRO_ALMACEN) updating stock, location, and lastDeliveryDate', () => {
    const { service } = createServiceContext();

    const delivery = service.registerDelivery({
      date: '2026-12-18',
      branchId: 'branch-012',
      deliveredBy: 'Miguel Almacén',
      receivedBy: 'Ana Banca 012',
      consumableLines: [{ itemId: 'item-roll', quantity: 10 }],
      equipmentLines: [
        { assetId: 'asset-1', action: 'ENTREGA' },
        { assetId: 'asset-2', action: 'RETIRO_ALMACEN', condition: 'AVERIADO' },
      ],
      notes: 'Entrega de rollos y reemplazo de terminal',
    });

    expect(delivery.folio).toBeTruthy();
    expect(delivery.branchCode).toBe('B-012');

    const snapshot = service.getSnapshot();
    const roll = snapshot.consumables.find((c) => c.id === 'item-roll');
    expect(roll?.warehouseStock).toBe(40);
    expect(roll?.totalDelivered).toBe(10);

    const branch12 = snapshot.branches.find((b) => b.id === 'branch-012');
    expect(branch12?.lastDeliveryDate).toBe('2026-12-18');

    const branchStock = snapshot.branchStocks.find(
      (bs) => bs.branchId === 'branch-012' && bs.itemId === 'item-roll'
    );
    expect(branchStock?.totalDelivered).toBe(10);
    expect(branchStock?.lastDeliveredQty).toBe(10);
    expect(branchStock?.lastDeliveryDate).toBe('2026-12-18');

    const deliveredPrinter = snapshot.equipments.find((e) => e.id === 'asset-1');
    expect(deliveredPrinter?.locationType).toBe('BANCA');
    expect(deliveredPrinter?.branchId).toBe('branch-012');
    expect(deliveredPrinter?.assignedDate).toBe('2026-12-18');

    const retiredPos = snapshot.equipments.find((e) => e.id === 'asset-2');
    expect(retiredPos?.locationType).toBe('ALMACEN');
    expect(retiredPos?.branchId).toBeNull();
    expect(retiredPos?.condition).toBe('AVERIADO');
  });

  it('rejects deliveries with INSUFFICIENT_STOCK, non-positive quantities, or invalid equipment state without mutating state', () => {
    const { service } = createServiceContext();

    let caughtError: unknown;
    try {
      service.registerDelivery({
        date: '2026-12-18',
        branchId: 'branch-012',
        deliveredBy: 'Miguel Almacén',
        receivedBy: 'Ana Banca 012',
        consumableLines: [{ itemId: 'item-ribbon', quantity: 6 }], // stock is 5
      });
    } catch (err) {
      caughtError = err;
    }

    expect(caughtError).toBeInstanceOf(DomainError);
    expect((caughtError as DomainError).code).toBe('INSUFFICIENT_STOCK');

    for (const invalidQty of [0, -4]) {
      expect(() =>
        service.registerDelivery({
          date: '2026-12-18',
          branchId: 'branch-012',
          deliveredBy: 'Miguel Almacén',
          receivedBy: 'Ana Banca 012',
          consumableLines: [{ itemId: 'item-ribbon', quantity: invalidQty }],
        })
      ).toThrow(DomainError);
    }

    // asset-20 belongs to branch-020, cannot be delivered directly from warehouse
    expect(() =>
      service.registerDelivery({
        date: '2026-12-18',
        branchId: 'branch-012',
        deliveredBy: 'Miguel Almacén',
        receivedBy: 'Ana Banca 012',
        equipmentLines: [{ assetId: 'asset-20', action: 'ENTREGA' }],
      })
    ).toThrow(DomainError);

    const snapshot = service.getSnapshot();
    const ribbon = snapshot.consumables.find((c) => c.id === 'item-ribbon');
    const branch12 = snapshot.branches.find((b) => b.id === 'branch-012');
    expect(ribbon?.warehouseStock).toBe(5);
    expect(branch12?.lastDeliveryDate).toBeNull();
    expect(snapshot.deliveries).toHaveLength(0);
  });

  it('registers physical audits in a BANCA, calculating differences, verifying equipment, and updating lastAuditDate', () => {
    const { service } = createServiceContext();

    const audit = service.registerAudit({
      date: '2026-12-18',
      targetType: 'BANCA',
      branchId: 'branch-020',
      auditedBy: 'Inspector Jorge',
      presentPerson: 'Cajera Luisa',
      consumableChecks: [
        {
          itemId: 'item-roll',
          expectedQuantity: 15,
          countedQuantity: 12,
          note: '3 rollos consumidos en operación',
        },
      ],
      equipmentChecks: [
        {
          assetId: 'asset-20',
          verifiedCondition: 'AVERIADO',
          presentOnSite: true,
          note: 'Cabezal térmico desgastado',
        },
      ],
      observations: 'Levantamiento rutinario en Banca 020',
    });

    expect(audit.folio).toBeTruthy();
    expect(audit.targetType).toBe('BANCA');
    expect(audit.consumableChecks[0]?.difference).toBe(-3);

    const snapshot = service.getSnapshot();
    const branch20 = snapshot.branches.find((b) => b.id === 'branch-020');
    expect(branch20?.lastAuditDate).toBe('2026-12-18');

    const branchStock = snapshot.branchStocks.find(
      (bs) => bs.branchId === 'branch-020' && bs.itemId === 'item-roll'
    );
    expect(branchStock?.lastAuditedQty).toBe(12);
    expect(branchStock?.lastAuditDate).toBe('2026-12-18');

    const printer20 = snapshot.equipments.find((e) => e.id === 'asset-20');
    expect(printer20?.condition).toBe('AVERIADO');
    expect(printer20?.lastVerifiedDate).toBe('2026-12-18');

    // Warehouse stock remains untouched on a branch audit
    const warehouseRoll = snapshot.consumables.find((c) => c.id === 'item-roll');
    expect(warehouseRoll?.warehouseStock).toBe(50);
  });

  it('registers physical audits in ALMACEN, calculating differences and adjusting warehouse stock when applyAdjustment is true', () => {
    const { service } = createServiceContext();

    const audit = service.registerAudit({
      date: '2026-12-19',
      targetType: 'ALMACEN',
      auditedBy: 'Auditor General',
      presentPerson: 'Encargado Almacén',
      consumableChecks: [
        {
          itemId: 'item-roll',
          countedQuantity: 47,
          applyAdjustment: true,
          note: 'Ajuste por 3 rollos dañados por humedad',
        },
        {
          itemId: 'item-ribbon',
          countedQuantity: 4,
          applyAdjustment: false,
          note: '1 unidad pendiente de confirmar en despacho',
        },
      ],
      equipmentChecks: [
        {
          assetId: 'asset-1',
          verifiedCondition: 'OPERATIVO',
          presentOnSite: true,
          note: 'En caja sellada',
        },
      ],
      observations: 'Cierre físico de almacén central',
    });

    expect(audit.targetType).toBe('ALMACEN');
    expect(audit.branchId).toBeNull();
    expect(audit.consumableChecks[0]?.expectedQuantity).toBe(50);
    expect(audit.consumableChecks[0]?.difference).toBe(-3);
    expect(audit.consumableChecks[1]?.expectedQuantity).toBe(5);
    expect(audit.consumableChecks[1]?.difference).toBe(-1);

    const snapshot = service.getSnapshot();
    expect(snapshot.warehouse.lastAuditDate).toBe('2026-12-19');

    const roll = snapshot.consumables.find((c) => c.id === 'item-roll');
    const ribbon = snapshot.consumables.find((c) => c.id === 'item-ribbon');
    expect(roll?.warehouseStock).toBe(47); // adjusted
    expect(ribbon?.warehouseStock).toBe(5); // not adjusted

    const asset1 = snapshot.equipments.find((e) => e.id === 'asset-1');
    expect(asset1?.lastVerifiedDate).toBe('2026-12-19');
  });

  it('enforces uniqueness and referential integrity on upsertConsumable and upsertEquipment', () => {
    const { service } = createServiceContext();

    const createdItem = service.upsertConsumable({
      code: 'CONS-TON-85A',
      name: 'Tóner HP 85A',
      category: 'Impresión',
      unit: 'caja',
      warehouseStock: 12,
      minStock: 4,
    });
    expect(createdItem.id).toBeTruthy();

    expect(() =>
      service.upsertConsumable({
        code: 'CONS-ROLL-80',
        name: 'Duplicado',
        category: 'Papelería',
        unit: 'unidad',
        warehouseStock: 10,
        minStock: 2,
      })
    ).toThrow(DomainError);

    const createdAsset = service.upsertEquipment({
      assetCode: 'EQ-UPS-100',
      name: 'Inversor / UPS APC 1000VA',
      category: 'Energía',
      brandModel: 'APC BX1000M',
      serialNumber: 'SN-UPS-100',
      condition: 'OPERATIVO',
      locationType: 'BANCA',
      branchId: 'branch-045',
      assignedDate: '2026-12-18',
    });
    expect(createdAsset.branchId).toBe('branch-045');

    // Duplicate serial number must fail
    expect(() =>
      service.upsertEquipment({
        assetCode: 'EQ-UPS-101',
        name: 'Otro UPS',
        category: 'Energía',
        serialNumber: 'SN-UPS-100',
        condition: 'OPERATIVO',
      })
    ).toThrow(DomainError);

    // Location BANCA with nonexistent branchId must fail
    expect(() =>
      service.upsertEquipment({
        assetCode: 'EQ-UPS-102',
        name: 'UPS Huérfano',
        category: 'Energía',
        serialNumber: 'SN-UPS-102',
        condition: 'OPERATIVO',
        locationType: 'BANCA',
        branchId: 'branch-inexistente',
      })
    ).toThrow(DomainError);
  });

  it('enforces DELTA file validation before Excel import and validates record existence for Word reports', async () => {
    const { service, fileValidator, excelWorkbook } = createServiceContext();

    vi.mocked(fileValidator.validateXlsxUpload).mockImplementationOnce(() => {
      throw new DomainError('SECURITY_VIOLATION', 'Archivo rechazado por magic bytes');
    });

    await expect(
      service.importFromExcel({
        fileName: 'malicioso.xlsm',
        sizeBytes: 128,
        bytes: new Uint8Array([0x4d, 0x5a, 0x90, 0x00]),
      })
    ).rejects.toThrow(DomainError);

    expect(excelWorkbook.importWorkbook).not.toHaveBeenCalled();

    await expect(service.generateDeliveryWord('delivery-no-existe')).rejects.toThrow(DomainError);
    await expect(service.generateAuditWord('audit-no-existe')).rejects.toThrow(DomainError);
  });
});
