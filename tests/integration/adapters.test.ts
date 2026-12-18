import ExcelJS from 'exceljs';
import { describe, expect, it } from 'vitest';
import {
  DOMAIN_LIMITS,
  DomainError,
  type AuditRecord,
  type Branch,
  type DeliveryRecord,
  type InventorySnapshot,
} from '../../src/domain/entities';
import {
  EXCEL_SHEET_NAMES,
  ExcelJsWorkbookAdapter,
} from '../../src/infrastructure/excel/excelWorkbookAdapter';
import { XlsxFileSecurityValidator } from '../../src/infrastructure/security/fileValidator';
import { DocxReportAdapter } from '../../src/infrastructure/word/docxReportAdapter';

function createRichSnapshot(branchCount = 205): {
  snapshot: InventorySnapshot;
  sampleBranch: Branch;
  sampleDelivery: DeliveryRecord;
  sampleBranchAudit: AuditRecord;
  sampleWarehouseAudit: AuditRecord;
} {
  const branches: Branch[] = Array.from({ length: branchCount }, (_, idx) => {
    const num = String(idx + 1).padStart(3, '0');
    return {
      id: `branch-${num}`,
      code: `B-${num}`,
      name: `Banca ${num}`,
      zone: idx % 2 === 0 ? 'Zona Norte' : 'Zona Metropolitana',
      address: `Av. Duarte #${idx + 1}`,
      contactName: `Responsable ${num}`,
      contactPhone: `809-555-${String(idx + 1).padStart(4, '0')}`,
      isActive: true,
      lastDeliveryDate: idx === 44 ? '2026-12-18' : null,
      lastAuditDate: idx === 44 ? '2026-12-19' : null,
      notes: idx === 0 ? "=CMD|' /C calc'!A0" : idx === 1 ? '@SUM(A1:A5)' : 'Operación normal',
    };
  });

  const sampleBranch = branches[44]!; // B-045

  const sampleDelivery: DeliveryRecord = {
    id: 'del-001',
    folio: 'ENT-2026-0001',
    date: '2026-12-18',
    createdAt: '2026-12-18T14:00:00.000Z',
    branchId: sampleBranch.id,
    branchCode: sampleBranch.code,
    branchName: sampleBranch.name,
    branchZone: sampleBranch.zone,
    deliveredBy: 'Miguel Despacho',
    receivedBy: 'Encargado 045',
    consumableLines: [
      {
        itemId: 'item-roll',
        itemCode: 'CONS-ROLL-80',
        itemName: 'Rollo Térmico 80mm',
        unit: 'unidad',
        quantity: 12,
      },
    ],
    equipmentLines: [
      {
        assetId: 'asset-045',
        assetCode: 'EQ-IMP-045',
        assetName: 'Impresora Térmica Epson',
        serialNumber: 'SN-IMP-045',
        action: 'ENTREGA',
        condition: 'OPERATIVO',
      },
    ],
    notes: '+1 caja verificada en puerta',
  };

  const sampleBranchAudit: AuditRecord = {
    id: 'aud-001',
    folio: 'LEV-2026-0001',
    date: '2026-12-19',
    createdAt: '2026-12-19T15:30:00.000Z',
    targetType: 'BANCA',
    branchId: sampleBranch.id,
    branchCode: sampleBranch.code,
    branchName: sampleBranch.name,
    auditedBy: 'Inspectora Laura',
    presentPerson: 'Encargado 045',
    consumableChecks: [
      {
        itemId: 'item-roll',
        itemCode: 'CONS-ROLL-80',
        itemName: 'Rollo Térmico 80mm',
        unit: 'unidad',
        expectedQuantity: 12,
        countedQuantity: 10,
        difference: -2,
        applyAdjustment: false,
        note: 'Consumo de 2 rollos en turno',
      },
    ],
    equipmentChecks: [
      {
        assetId: 'asset-045',
        assetCode: 'EQ-IMP-045',
        assetName: 'Impresora Térmica Epson',
        serialNumber: 'SN-IMP-045',
        previousCondition: 'OPERATIVO',
        verifiedCondition: 'OPERATIVO',
        presentOnSite: true,
        note: 'Serial confirmado en sitio',
      },
    ],
    observations: 'Banca en orden',
  };

  const sampleWarehouseAudit: AuditRecord = {
    id: 'aud-002',
    folio: 'LEV-2026-0002',
    date: '2026-12-20',
    createdAt: '2026-12-20T17:00:00.000Z',
    targetType: 'ALMACEN',
    branchId: null,
    branchCode: null,
    branchName: null,
    auditedBy: 'Auditor General',
    presentPerson: 'Jefe de Almacén',
    consumableChecks: [
      {
        itemId: 'item-roll',
        itemCode: 'CONS-ROLL-80',
        itemName: 'Rollo Térmico 80mm',
        unit: 'unidad',
        expectedQuantity: 88,
        countedQuantity: 88,
        difference: 0,
        applyAdjustment: true,
        note: 'Cuadre exacto',
      },
    ],
    equipmentChecks: [],
    observations: 'Inventario central cuadrado',
  };

  const snapshot: InventorySnapshot = {
    version: 1,
    updatedAt: '2026-12-20T17:00:00.000Z',
    warehouse: {
      name: 'Almacén Central',
      lastAuditDate: '2026-12-20',
      lastEntryDate: '2026-12-17',
    },
    branches,
    consumables: [
      {
        id: 'item-roll',
        code: 'CONS-ROLL-80',
        name: 'Rollo Térmico 80mm',
        category: 'Papelería',
        unit: 'unidad',
        warehouseStock: 88,
        minStock: 20,
        totalDelivered: 12,
        updatedAt: '2026-12-20T17:00:00.000Z',
      },
    ],
    branchStocks: [
      {
        branchId: sampleBranch.id,
        itemId: 'item-roll',
        totalDelivered: 12,
        lastDeliveredQty: 12,
        lastDeliveryDate: '2026-12-18',
        lastAuditedQty: 10,
        lastAuditDate: '2026-12-19',
      },
    ],
    equipments: [
      {
        id: 'asset-045',
        assetCode: 'EQ-IMP-045',
        name: 'Impresora Térmica Epson',
        category: 'Impresoras',
        brandModel: 'Epson TM-T20III',
        serialNumber: 'SN-IMP-045',
        condition: 'OPERATIVO',
        locationType: 'BANCA',
        branchId: sampleBranch.id,
        assignedDate: '2026-12-18',
        lastVerifiedDate: '2026-12-19',
        notes: 'Instalada en mostrador principal',
      },
    ],
    deliveries: [sampleDelivery],
    warehouseEntries: [
      {
        id: 'ent-001',
        folio: 'ING-2026-0001',
        date: '2026-12-17',
        createdAt: '2026-12-17T09:00:00.000Z',
        supplierOrSource: 'Papelera Industrial',
        registeredBy: 'Jefe de Almacén',
        consumableLines: [
          {
            itemId: 'item-roll',
            itemCode: 'CONS-ROLL-80',
            itemName: 'Rollo Térmico 80mm',
            unit: 'unidad',
            quantity: 100,
          },
        ],
        notes: 'Lote inicial diciembre',
      },
    ],
    audits: [sampleBranchAudit, sampleWarehouseAudit],
  };

  return {
    snapshot,
    sampleBranch,
    sampleDelivery,
    sampleBranchAudit,
    sampleWarehouseAudit,
  };
}

function assertValidZipHeader(bytes: Uint8Array): void {
  expect(bytes.byteLength).toBeGreaterThan(1000);
  expect(bytes[0]).toBe(0x50);
  expect(bytes[1]).toBe(0x4b);
  expect(bytes[2]).toBe(0x03);
  expect(bytes[3]).toBe(0x04);
}

describe('Infrastructure Adapters Integration (Security, ExcelJS, Docx)', () => {
  it('XlsxFileSecurityValidator rejects non-.xlsx extensions, oversized files, and invalid magic bytes while accepting valid .xlsx', () => {
    const validator = new XlsxFileSecurityValidator();
    const validZipBytes = new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00, 0x06, 0x00]);

    for (const badName of ['macro.xlsm', 'virus.exe', 'viejo.xls', 'inventario.xlsx.exe', '']) {
      expect(() =>
        validator.validateXlsxUpload({
          fileName: badName,
          mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          sizeBytes: validZipBytes.byteLength,
          bytes: validZipBytes,
        })
      ).toThrow(DomainError);
    }

    expect(() =>
      validator.validateXlsxUpload({
        fileName: 'demasiado-grande.xlsx',
        mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        sizeBytes: DOMAIN_LIMITS.MAX_UPLOAD_BYTES + 1,
        bytes: validZipBytes,
      })
    ).toThrow(DomainError);

    const exeMagicBytes = new Uint8Array([0x4d, 0x5a, 0x90, 0x00, 0x03, 0x00]);
    expect(() =>
      validator.validateXlsxUpload({
        fileName: 'disfrazado.xlsx',
        mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        sizeBytes: exeMagicBytes.byteLength,
        bytes: exeMagicBytes,
      })
    ).toThrow(DomainError);

    expect(() =>
      validator.validateXlsxUpload({
        fileName: 'inventario-valido.xlsx',
        mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        sizeBytes: validZipBytes.byteLength,
        bytes: validZipBytes,
      })
    ).not.toThrow();
  });

  it('ExcelJsWorkbookAdapter exports all 7 EXCEL_SHEET_NAMES sheets and neutralizes formula injection in cells', async () => {
    const adapter = new ExcelJsWorkbookAdapter();
    const { snapshot } = createRichSnapshot(205);

    const xlsxBytes = await adapter.exportWorkbook(snapshot);
    assertValidZipHeader(xlsxBytes);

    const workbook = new ExcelJS.Workbook();
    const arrayBuffer = xlsxBytes.buffer.slice(
      xlsxBytes.byteOffset,
      xlsxBytes.byteOffset + xlsxBytes.byteLength
    ) as ArrayBuffer;
    await workbook.xlsx.load(arrayBuffer);

    const actualSheetNames = workbook.worksheets.map((ws) => ws.name);
    for (const expectedSheet of Object.values(EXCEL_SHEET_NAMES)) {
      expect(actualSheetNames).toContain(expectedSheet);
    }

    const branchesSheet = workbook.getWorksheet(EXCEL_SHEET_NAMES.BRANCHES);
    expect(branchesSheet).toBeDefined();

    const serializedCells: string[] = [];
    branchesSheet?.eachRow((row) => {
      row.eachCell((cell) => {
        expect(typeof cell.value === 'object' && cell.value !== null && 'formula' in cell.value).toBe(
          false
        );
        if (typeof cell.value === 'string') {
          serializedCells.push(cell.value);
          expect(cell.value.startsWith('=CMD')).toBe(false);
          expect(cell.value.startsWith('@SUM')).toBe(false);
        }
      });
    });

    expect(serializedCells.some((text) => text.startsWith("'=CMD"))).toBe(true);
    expect(serializedCells.some((text) => text.startsWith("'@SUM"))).toBe(true);
  });

  it('ExcelJsWorkbookAdapter completes lossless export/import roundtrip preserving +205 branches, stock, equipments, deliveries, and audits', async () => {
    const adapter = new ExcelJsWorkbookAdapter();
    const { snapshot } = createRichSnapshot(205);

    const exportedBytes = await adapter.exportWorkbook(snapshot);
    const imported = await adapter.importWorkbook(exportedBytes);

    expect(imported.branches).toHaveLength(205);
    const importedB045 = imported.branches.find((b) => b.code === 'B-045');
    expect(importedB045?.lastDeliveryDate).toBe('2026-12-18');
    expect(importedB045?.lastAuditDate).toBe('2026-12-19');

    // Formula-sanitized notes are cleanly restored on import
    const importedB001 = imported.branches.find((b) => b.code === 'B-001');
    expect(importedB001?.notes).toBe("=CMD|' /C calc'!A0");

    expect(imported.consumables).toHaveLength(1);
    expect(imported.consumables[0]?.warehouseStock).toBe(88);
    expect(imported.equipments).toHaveLength(1);
    expect(imported.equipments[0]?.serialNumber).toBe('SN-IMP-045');
    expect(imported.equipments[0]?.locationType).toBe('BANCA');

    expect(imported.deliveries).toHaveLength(1);
    expect(imported.deliveries[0]?.folio).toBe('ENT-2026-0001');
    expect(imported.warehouseEntries).toHaveLength(1);
    expect(imported.audits).toHaveLength(2);

    await expect(
      adapter.importWorkbook(new Uint8Array([0x00, 0x01, 0x02, 0x03]))
    ).rejects.toThrow();
  });

  it('DocxReportAdapter generates valid OOXML .docx binaries (>1000 bytes, PK header, word/document.xml) for all 3 report types', async () => {
    const docxAdapter = new DocxReportAdapter();
    const {
      snapshot,
      sampleBranch,
      sampleDelivery,
      sampleBranchAudit,
      sampleWarehouseAudit,
    } = createRichSnapshot(205);

    const deliveryDocx = await docxAdapter.generateDeliveryReport(sampleDelivery, sampleBranch);
    const branchAuditDocx = await docxAdapter.generateAuditReport(sampleBranchAudit, sampleBranch);
    const warehouseAuditDocx = await docxAdapter.generateAuditReport(sampleWarehouseAudit);
    const generalDocx = await docxAdapter.generateGeneralReport(snapshot, {
      title: 'Reporte Ejecutivo de Inventario Almacén y 205 Bancas',
    });

    for (const binary of [deliveryDocx, branchAuditDocx, warehouseAuditDocx, generalDocx]) {
      assertValidZipHeader(binary);
      expect(Buffer.from(binary).includes('word/document.xml')).toBe(true);
    }
  });
});
