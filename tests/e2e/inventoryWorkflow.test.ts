import { describe, expect, it } from 'vitest';
import { InventoryService } from '../../src/application/inventoryService';
import { DomainError } from '../../src/domain/entities';
import { ExcelJsWorkbookAdapter } from '../../src/infrastructure/excel/excelWorkbookAdapter';
import { XlsxFileSecurityValidator } from '../../src/infrastructure/security/fileValidator';
import {
  InMemoryInventoryRepository,
  createEmptySnapshot,
} from '../../src/infrastructure/storage/localInventoryRepository';
import { DocxReportAdapter } from '../../src/infrastructure/word/docxReportAdapter';

function createRealInventoryService(): InventoryService {
  return new InventoryService({
    repository: new InMemoryInventoryRepository(createEmptySnapshot()),
    excelWorkbook: new ExcelJsWorkbookAdapter(),
    wordReport: new DocxReportAdapter(),
    fileValidator: new XlsxFileSecurityValidator(),
  });
}

function assertValidDocxBinary(bytes: Uint8Array): void {
  expect(bytes.byteLength).toBeGreaterThan(1000);
  expect(bytes[0]).toBe(0x50);
  expect(bytes[1]).toBe(0x4b);
  expect(bytes[2]).toBe(0x03);
  expect(bytes[3]).toBe(0x04);
  expect(Buffer.from(bytes).includes('word/document.xml')).toBe(true);
}

describe('End-to-End Inventory Workflow (Warehouse + 205 Branches + Excel + Word)', () => {
  it('executes full operational cycle: clean empty start, import 205 branches, delivery, branch & warehouse audits, Excel roundtrip, and 3 Word reports', async () => {
    const service = createRealInventoryService();

    const initialSnapshot = service.getSnapshot();
    expect(initialSnapshot.branches).toHaveLength(0);
    expect(initialSnapshot.consumables).toHaveLength(0);

    const bulkLines = Array.from({ length: 205 }, (_, index) => {
      const code = String(index + 1).padStart(3, '0');
      const zone = index % 2 === 0 ? 'Zona Norte' : 'Zona Sur';
      return `B-${code} | Banca ${code} | ${zone} | Calle ${code} | Encargado ${code} | 809-555-${String(index + 1).padStart(4, '0')}`;
    }).join('\n');

    const bulk = service.bulkImportBranchesFromText(bulkLines);
    expect(bulk.added).toBe(205);

    const roll = service.upsertConsumable({
      code: 'CON-001',
      name: 'Rollo Térmico 80mm',
      category: 'Papel',
      unit: 'rollo',
      warehouseStock: 100,
      minStock: 10,
    });

    const foundBranches = service.searchBranches({ query: '045' });
    const targetBranch = foundBranches.find((b) => b.code === 'B-045') ?? foundBranches[0];
    expect(targetBranch).toBeDefined();

    service.registerWarehouseEntry({
      date: '2026-12-17',
      supplierOrSource: 'Distribuidora Central E2E',
      registeredBy: 'Encargado Almacén',
      consumableLines: [{ itemId: roll.id, quantity: 25 }],
      notes: 'Entrada previa a despacho',
    });

    const availableEquipment = service.upsertEquipment({
      assetCode: 'EQ-E2E-045',
      name: 'Impresora Térmica E2E',
      category: 'Impresoras',
      brandModel: 'Epson TM-T20III',
      serialNumber: 'SN-E2E-045',
      condition: 'OPERATIVO',
      locationType: 'ALMACEN',
    });

    const delivery = service.registerDelivery({
      date: '2026-12-18',
      branchId: targetBranch!.id,
      deliveredBy: 'Supervisor Ruta Norte',
      receivedBy: 'Cajero Banca 045',
      consumableLines: [{ itemId: roll.id, quantity: 10 }],
      equipmentLines: [{ assetId: availableEquipment.id, action: 'ENTREGA' }],
      notes: 'Despacho operativo completo',
    });

    const branchAudit = service.registerAudit({
      date: '2026-12-19',
      targetType: 'BANCA',
      branchId: targetBranch!.id,
      auditedBy: 'Auditor de Campo',
      presentPerson: 'Cajero Banca 045',
      consumableChecks: [
        {
          itemId: roll.id,
          expectedQuantity: 10,
          countedQuantity: 8,
          note: '2 unidades utilizadas en ventas',
        },
      ],
      equipmentChecks: [
        {
          assetId: availableEquipment.id,
          verifiedCondition: 'OPERATIVO',
          presentOnSite: true,
          note: 'Equipo instalado y operando',
        },
      ],
      observations: 'Levantamiento conforme en sucursal',
    });

    const adjustedWarehouseStock = 100 + 25 - 10 - 1;
    const warehouseAudit = service.registerAudit({
      date: '2026-12-20',
      targetType: 'ALMACEN',
      auditedBy: 'Auditor General',
      presentPerson: 'Encargado Almacén',
      consumableChecks: [
        {
          itemId: roll.id,
          countedQuantity: adjustedWarehouseStock,
          applyAdjustment: true,
          note: '1 unidad descartada por empaque roto',
        },
      ],
      observations: 'Levantamiento general de cierre',
    });

    const exportedXlsx = await service.exportToExcel();
    expect(exportedXlsx[0]).toBe(0x50);
    expect(exportedXlsx[1]).toBe(0x4b);

    const restoredService = createRealInventoryService();
    const restoredSnapshot = await restoredService.importFromExcel({
      fileName: 'sincronizacion-completa.xlsx',
      mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      sizeBytes: exportedXlsx.byteLength,
      bytes: exportedXlsx,
    });

    expect(restoredSnapshot.branches).toHaveLength(205);
    expect(restoredSnapshot.warehouse.lastAuditDate).toBe('2026-12-20');

    const restoredBranch = restoredSnapshot.branches.find((b) => b.code === targetBranch!.code);
    expect(restoredBranch?.lastDeliveryDate).toBe('2026-12-18');
    expect(restoredBranch?.lastAuditDate).toBe('2026-12-19');

    const restoredItem = restoredSnapshot.consumables.find((c) => c.code === roll.code);
    expect(restoredItem?.warehouseStock).toBe(adjustedWarehouseStock);

    const restoredEquipment = restoredSnapshot.equipments.find(
      (eq) => eq.serialNumber === availableEquipment.serialNumber
    );
    expect(restoredEquipment?.locationType).toBe('BANCA');

    const deliveryWord = await service.generateDeliveryWord(delivery.id);
    const branchAuditWord = await service.generateAuditWord(branchAudit.id);
    const warehouseAuditWord = await service.generateAuditWord(warehouseAudit.id);
    const generalWord = await restoredService.generateGeneralWord({
      title: 'Reporte General Consolidado E2E',
    });

    assertValidDocxBinary(deliveryWord);
    assertValidDocxBinary(branchAuditWord);
    assertValidDocxBinary(warehouseAuditWord);
    assertValidDocxBinary(generalWord);
  });

  it('protects active operational inventory state when a malicious Excel upload is rejected end-to-end', async () => {
    const service = createRealInventoryService();
    for (let i = 1; i <= 10; i += 1) {
      const code = String(i).padStart(3, '0');
      service.upsertBranch({
        code: `B-${code}`,
        name: `Banca ${code}`,
        zone: 'Zona Norte',
      });
    }
    const consumable = service.upsertConsumable({
      code: 'CON-001',
      name: 'Rollo Térmico 80mm',
      category: 'Papel',
      unit: 'rollo',
      warehouseStock: 20,
      minStock: 2,
    });
    const branch = service.searchBranches({ query: 'B-010' })[0]!;

    service.registerWarehouseEntry({
      date: '2026-12-18',
      supplierOrSource: 'Proveedor Local',
      registeredBy: 'Operador',
      consumableLines: [{ itemId: consumable.id, quantity: 15 }],
    });

    const delivery = service.registerDelivery({
      date: '2026-12-18',
      branchId: branch.id,
      deliveredBy: 'Operador',
      receivedBy: 'Encargado Sucursal',
      consumableLines: [{ itemId: consumable.id, quantity: 5 }],
    });

    const stockAfterDelivery = service
      .getSnapshot()
      .consumables.find((c) => c.id === consumable.id)?.warehouseStock;

    await expect(
      service.importFromExcel({
        fileName: 'ataque-disfrazado.xlsx',
        mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        sizeBytes: 64,
        bytes: new Uint8Array([0x4d, 0x5a, 0x90, 0x00, 0x03, 0x00]),
      })
    ).rejects.toThrow(DomainError);

    const snapshotAfterRejection = service.getSnapshot();
    expect(snapshotAfterRejection.branches).toHaveLength(10);
    expect(snapshotAfterRejection.deliveries.some((d) => d.id === delivery.id)).toBe(true);
    expect(
      snapshotAfterRejection.consumables.find((c) => c.id === consumable.id)?.warehouseStock
    ).toBe(stockAfterDelivery);
  });
});
