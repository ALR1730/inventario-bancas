import { describe, expect, it } from 'vitest';
import { InventoryService } from '../../src/application/inventoryService';
import { DomainError } from '../../src/domain/entities';
import { ExcelJsWorkbookAdapter } from '../../src/infrastructure/excel/excelWorkbookAdapter';
import { XlsxFileSecurityValidator } from '../../src/infrastructure/security/fileValidator';
import {
  InMemoryInventoryRepository,
  createInitialSeedSnapshot,
} from '../../src/infrastructure/storage/localInventoryRepository';
import { DocxReportAdapter } from '../../src/infrastructure/word/docxReportAdapter';

function createRealInventoryService(branchCount = 205): InventoryService {
  const seed = createInitialSeedSnapshot(branchCount);
  return new InventoryService({
    repository: new InMemoryInventoryRepository(seed),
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
  it('executes full operational cycle: seed 205 branches, delivery, branch & warehouse audits, Excel roundtrip, and 3 Word reports', async () => {
    const service = createRealInventoryService(205);

    const initialSnapshot = service.getSnapshot();
    expect(initialSnapshot.branches).toHaveLength(205);
    expect(initialSnapshot.consumables.length).toBeGreaterThan(0);

    const foundBranches = service.searchBranches({ query: '045' });
    const targetBranch = foundBranches.find((b) => b.code.includes('045')) ?? foundBranches[0];
    expect(targetBranch).toBeDefined();

    const targetConsumable = initialSnapshot.consumables[0]!;
    const initialStock = targetConsumable.warehouseStock;

    // 1. Warehouse entry (+25 units)
    service.registerWarehouseEntry({
      date: '2026-12-17',
      supplierOrSource: 'Distribuidora Central E2E',
      registeredBy: 'Encargado Almacén',
      consumableLines: [{ itemId: targetConsumable.id, quantity: 25 }],
      notes: 'Entrada previa a despacho',
    });

    // Ensure an equipment asset available in ALMACEN
    const availableEquipment =
      service.getSnapshot().equipments.find((eq) => eq.locationType === 'ALMACEN') ??
      service.upsertEquipment({
        assetCode: 'EQ-E2E-045',
        name: 'Impresora Térmica E2E',
        category: 'Impresoras',
        brandModel: 'Epson TM-T20III',
        serialNumber: 'SN-E2E-045',
        condition: 'OPERATIVO',
        locationType: 'ALMACEN',
      });

    // 2. Mixed delivery to branch 045
    const delivery = service.registerDelivery({
      date: '2026-12-18',
      branchId: targetBranch!.id,
      deliveredBy: 'Supervisor Ruta Norte',
      receivedBy: 'Cajero Banca 045',
      consumableLines: [{ itemId: targetConsumable.id, quantity: 10 }],
      equipmentLines: [{ assetId: availableEquipment.id, action: 'ENTREGA' }],
      notes: 'Despacho operativo completo',
    });

    // 3. Physical audit at branch 045
    const branchAudit = service.registerAudit({
      date: '2026-12-19',
      targetType: 'BANCA',
      branchId: targetBranch!.id,
      auditedBy: 'Auditor de Campo',
      presentPerson: 'Cajero Banca 045',
      consumableChecks: [
        {
          itemId: targetConsumable.id,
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

    // 4. Physical audit at Central Warehouse with stock adjustment
    const expectedWarehouseStock = initialStock + 25 - 10;
    const adjustedWarehouseStock = expectedWarehouseStock - 1;
    const warehouseAudit = service.registerAudit({
      date: '2026-12-20',
      targetType: 'ALMACEN',
      auditedBy: 'Auditor General',
      presentPerson: 'Encargado Almacén',
      consumableChecks: [
        {
          itemId: targetConsumable.id,
          countedQuantity: adjustedWarehouseStock,
          applyAdjustment: true,
          note: '1 unidad descartada por empaque roto',
        },
      ],
      observations: 'Levantamiento general de cierre',
    });

    // 5. Export to .xlsx and validated re-import into a clean service instance
    const exportedXlsx = await service.exportToExcel();
    expect(exportedXlsx[0]).toBe(0x50);
    expect(exportedXlsx[1]).toBe(0x4b);

    const restoredService = createRealInventoryService(10);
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

    const restoredItem = restoredSnapshot.consumables.find((c) => c.code === targetConsumable.code);
    expect(restoredItem?.warehouseStock).toBe(adjustedWarehouseStock);

    const restoredEquipment = restoredSnapshot.equipments.find(
      (eq) => eq.serialNumber === availableEquipment.serialNumber
    );
    expect(restoredEquipment?.locationType).toBe('BANCA');

    // 6. Generate all 3 formal Word (.docx) reports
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
    const service = createRealInventoryService(205);
    const snapshotBefore = service.getSnapshot();
    const branch = snapshotBefore.branches[9]!;
    const consumable = snapshotBefore.consumables[0]!;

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
    expect(snapshotAfterRejection.branches).toHaveLength(205);
    expect(snapshotAfterRejection.deliveries.some((d) => d.id === delivery.id)).toBe(true);
    expect(
      snapshotAfterRejection.consumables.find((c) => c.id === consumable.id)?.warehouseStock
    ).toBe(stockAfterDelivery);
  });
});
