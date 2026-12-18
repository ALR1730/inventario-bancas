import ExcelJS from 'exceljs';
import { describe, expect, it, vi } from 'vitest';
import {
  InventoryService,
  type InventoryServiceDependencies,
} from '../../src/application/inventoryService';
import {
  DOMAIN_LIMITS,
  DomainError,
  type DomainErrorCode,
  type EquipmentCondition,
  type InventorySnapshot,
} from '../../src/domain/entities';
import type {
  ExcelWorkbookPort,
  FileSecurityValidatorPort,
  WordReportPort,
} from '../../src/domain/ports';
import {
  EXCEL_SHEET_NAMES,
  ExcelJsWorkbookAdapter,
} from '../../src/infrastructure/excel/excelWorkbookAdapter';
import { XlsxFileSecurityValidator } from '../../src/infrastructure/security/fileValidator';
import {
  InMemoryInventoryRepository,
  createEmptySnapshot,
} from '../../src/infrastructure/storage/localInventoryRepository';
import { DocxReportAdapter } from '../../src/infrastructure/word/docxReportAdapter';

function createUnitService(initialSnapshot: InventorySnapshot = createEmptySnapshot()) {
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
  };
}

function createRealAdaptersService(initialSnapshot: InventorySnapshot = createEmptySnapshot()) {
  const repository = new InMemoryInventoryRepository(initialSnapshot);
  const service = new InventoryService({
    repository,
    excelWorkbook: new ExcelJsWorkbookAdapter(),
    wordReport: new DocxReportAdapter(),
    fileValidator: new XlsxFileSecurityValidator(),
  });

  return { service, repository };
}

function expectDomainError(action: () => unknown, expectedCode: DomainErrorCode): void {
  let caught: unknown;
  try {
    action();
  } catch (error) {
    caught = error;
  }
  expect(
    caught,
    `Se esperaba DomainError('${expectedCode}') pero no se lanzó ningún error.`
  ).toBeInstanceOf(DomainError);
  expect((caught as DomainError).code).toBe(expectedCode);
}

function assertValidOoxmlZip(bytes: Uint8Array): void {
  expect(bytes.byteLength).toBeGreaterThan(1000);
  expect(bytes[0]).toBe(0x50); // P
  expect(bytes[1]).toBe(0x4b); // K
  expect(bytes[2]).toBe(0x03);
  expect(bytes[3]).toBe(0x04);
}

function extractWorksheetText(worksheet: ExcelJS.Worksheet | undefined): string {
  if (!worksheet) {
    return '';
  }
  const chunks: string[] = [];
  worksheet.eachRow((row) => {
    row.eachCell((cell) => {
      if (cell.value !== null && cell.value !== undefined) {
        chunks.push(String(cell.value));
      }
    });
  });
  return chunks.join(' | ');
}

describe('Levantamiento con artículos no pre-registrados (CA-LEV-01..CA-LEV-04)', () => {
  it('CA-LEV-01: registra levantamiento en BANCA desde BD vacía creando consumible y equipo nuevos en catálogo, stocks y acta', () => {
    const { service } = createUnitService(createEmptySnapshot());

    const branch = service.upsertBranch({
      code: 'B-010',
      name: 'Banca 010 Centro',
      zone: 'Zona Centro',
    });

    const audit = service.registerAudit({
      date: '2026-12-18',
      targetType: 'BANCA',
      branchId: branch.id,
      auditedBy: 'Auditor de Campo',
      presentPerson: 'Encargada Banca 010',
      newConsumables: [
        {
          name: 'Rollo Térmico 80mm',
          unit: 'rollo',
          countedQuantity: 8,
          note: 'Conteo físico inicial en caja',
        },
      ],
      newEquipments: [
        {
          name: 'Impresora Epson TM-T20III',
          serialNumber: 'SN-NEW-010',
          condition: 'OPERATIVO',
          note: 'Instalada en mostrador',
        },
      ],
      observations: 'Levantamiento inicial en banca sin catálogo previo',
    });

    const snapshot = service.getSnapshot();

    // Consumible creado en catálogo con código autogenerado único y warehouseStock = 0
    expect(snapshot.consumables).toHaveLength(1);
    const createdConsumable = snapshot.consumables[0]!;
    expect(createdConsumable.code).toMatch(/^CON-\d{3,}$/);
    expect(createdConsumable.name).toBe('Rollo Térmico 80mm');
    expect(createdConsumable.unit).toBe('rollo');
    expect(createdConsumable.warehouseStock).toBe(0);

    // Stock de banca actualizado
    const branchStock = snapshot.branchStocks.find(
      (stock) => stock.branchId === branch.id && stock.itemId === createdConsumable.id
    );
    expect(branchStock).toBeDefined();
    expect(branchStock?.lastAuditedQty).toBe(8);
    expect(branchStock?.lastAuditDate).toBe('2026-12-18');

    // Equipo creado y asignado directamente a la banca
    expect(snapshot.equipments).toHaveLength(1);
    const createdEquipment = snapshot.equipments[0]!;
    expect(createdEquipment.assetCode).toMatch(/^EQ-\d{4,}$/);
    expect(createdEquipment.name).toBe('Impresora Epson TM-T20III');
    expect(createdEquipment.serialNumber).toBe('SN-NEW-010');
    expect(createdEquipment.condition).toBe('OPERATIVO');
    expect(createdEquipment.locationType).toBe('BANCA');
    expect(createdEquipment.branchId).toBe(branch.id);
    expect(createdEquipment.assignedDate).toBe('2026-12-18');
    expect(createdEquipment.lastVerifiedDate).toBe('2026-12-18');

    // Fecha de último levantamiento de la banca actualizada
    const updatedBranch = snapshot.branches.find((b) => b.id === branch.id);
    expect(updatedBranch?.lastAuditDate).toBe('2026-12-18');

    // Acta de levantamiento refleja ambos artículos nuevos
    expect(snapshot.audits).toHaveLength(1);
    expect(audit.targetType).toBe('BANCA');
    expect(audit.branchId).toBe(branch.id);
    expect(audit.consumableChecks).toHaveLength(1);
    expect(audit.consumableChecks[0]).toMatchObject({
      itemId: createdConsumable.id,
      itemCode: createdConsumable.code,
      itemName: 'Rollo Térmico 80mm',
      unit: 'rollo',
      expectedQuantity: 0,
      countedQuantity: 8,
      difference: 8,
    });
    expect(audit.equipmentChecks).toHaveLength(1);
    expect(audit.equipmentChecks[0]).toMatchObject({
      assetId: createdEquipment.id,
      assetCode: createdEquipment.assetCode,
      assetName: 'Impresora Epson TM-T20III',
      serialNumber: 'SN-NEW-010',
      verifiedCondition: 'OPERATIVO',
      presentOnSite: true,
    });
  });

  it('CA-LEV-02: registra levantamiento en ALMACEN desde BD vacía con stock en almacén y códigos/seriales autogenerados únicos', () => {
    const { service } = createUnitService(createEmptySnapshot());

    const audit = service.registerAudit({
      date: '2026-12-18',
      targetType: 'ALMACEN',
      auditedBy: 'Supervisor Almacén',
      presentPerson: 'Encargado Almacén Central',
      newConsumables: [
        {
          name: 'Regleta 6 Tomas',
          countedQuantity: 15,
          minStock: 5,
        },
      ],
      newEquipments: [
        {
          name: 'UPS APC 1000VA',
          condition: 'OPERATIVO',
        },
        {
          name: 'Router Mikrotik hEX',
          condition: 'AVERIADO',
        },
      ],
      observations: 'Conteo inicial en almacén central',
    });

    const snapshot = service.getSnapshot();

    // Consumible creado en almacén con warehouseStock = countedQuantity y minStock = 5
    expect(snapshot.consumables).toHaveLength(1);
    const createdConsumable = snapshot.consumables[0]!;
    expect(createdConsumable.code).toMatch(/^CON-\d{3,}$/);
    expect(createdConsumable.name).toBe('Regleta 6 Tomas');
    expect(createdConsumable.warehouseStock).toBe(15);
    expect(createdConsumable.minStock).toBe(5);

    // Equipos creados en ALMACEN con branchId = null y assetCode/serialNumber autogenerados únicos
    expect(snapshot.equipments).toHaveLength(2);
    const assetCodes = snapshot.equipments.map((eq) => eq.assetCode);
    const serialNumbers = snapshot.equipments.map((eq) => eq.serialNumber);
    expect(new Set(assetCodes).size).toBe(2);
    expect(new Set(serialNumbers).size).toBe(2);

    for (const eq of snapshot.equipments) {
      expect(eq.locationType).toBe('ALMACEN');
      expect(eq.branchId).toBeNull();
      expect(eq.assignedDate).toBeNull();
      expect(eq.lastVerifiedDate).toBe('2026-12-18');
      expect(eq.assetCode).toMatch(/^EQ-\d{4,}$/);
      expect(eq.serialNumber).toMatch(/^S\/N-EQ-\d{4,}$/);
    }

    expect(snapshot.equipments.map((eq) => eq.condition)).toEqual(['OPERATIVO', 'AVERIADO']);

    // Metadatos del almacén actualizados
    expect(snapshot.warehouse.lastAuditDate).toBe('2026-12-18');

    // Acta de levantamiento registrada con checks correspondientes
    expect(snapshot.audits).toHaveLength(1);
    expect(audit.targetType).toBe('ALMACEN');
    expect(audit.branchId).toBeNull();
    expect(audit.consumableChecks).toHaveLength(1);
    expect(audit.consumableChecks[0]).toMatchObject({
      itemId: createdConsumable.id,
      itemCode: createdConsumable.code,
      expectedQuantity: 0,
      countedQuantity: 15,
      difference: 15,
    });
    expect(audit.equipmentChecks).toHaveLength(2);
    expect(audit.equipmentChecks.every((chk) => chk.presentOnSite)).toBe(true);
    expect(audit.equipmentChecks.map((chk) => chk.serialNumber)).toEqual(serialNumbers);
  });

  it('CA-LEV-03 (duplicados): rechaza atómicamente con DomainError(DUPLICATE_CODE) ante códigos o seriales duplicados sin mutar estado', () => {
    const { service } = createUnitService(createEmptySnapshot());

    const branch = service.upsertBranch({
      code: 'B-010',
      name: 'Banca 010',
      zone: 'Zona Centro',
    });

    service.upsertConsumable({
      code: 'CON-001',
      name: 'Rollo Existente',
      category: 'Papelería',
      unit: 'rollo',
      warehouseStock: 20,
      minStock: 5,
    });

    service.upsertEquipment({
      assetCode: 'EQ-0001',
      name: 'Impresora Existente',
      category: 'Impresoras',
      serialNumber: 'SN-DUP-001',
      condition: 'OPERATIVO',
      locationType: 'ALMACEN',
    });

    const snapshotBefore = JSON.stringify(service.getSnapshot());

    // 1. Serial duplicado contra catálogo existente (acompañado de consumible válido para probar atomicidad)
    expectDomainError(
      () =>
        service.registerAudit({
          date: '2026-12-18',
          targetType: 'BANCA',
          branchId: branch.id,
          auditedBy: 'Auditor',
          presentPerson: 'Encargada',
          newConsumables: [{ name: 'Tinta Nueva', countedQuantity: 3 }],
          newEquipments: [
            {
              name: 'Impresora Clonada',
              serialNumber: 'SN-DUP-001',
              condition: 'OPERATIVO',
            },
          ],
        }),
      'DUPLICATE_CODE'
    );
    expect(JSON.stringify(service.getSnapshot())).toBe(snapshotBefore);

    // 2. Código de consumible duplicado contra catálogo existente (acompañado de equipo válido)
    expectDomainError(
      () =>
        service.registerAudit({
          date: '2026-12-18',
          targetType: 'BANCA',
          branchId: branch.id,
          auditedBy: 'Auditor',
          presentPerson: 'Encargada',
          newConsumables: [
            {
              code: 'CON-001',
              name: 'Rollo Duplicado',
              countedQuantity: 4,
            },
          ],
          newEquipments: [
            {
              name: 'UPS Nuevo',
              serialNumber: 'SN-UNIQUE-999',
              condition: 'OPERATIVO',
            },
          ],
        }),
      'DUPLICATE_CODE'
    );
    expect(JSON.stringify(service.getSnapshot())).toBe(snapshotBefore);

    // 3. Código de consumible duplicado dentro del mismo registerAudit
    expectDomainError(
      () =>
        service.registerAudit({
          date: '2026-12-18',
          targetType: 'ALMACEN',
          auditedBy: 'Auditor',
          presentPerson: 'Encargado',
          newConsumables: [
            { code: 'CON-777', name: 'Artículo A', countedQuantity: 2 },
            { code: 'CON-777', name: 'Artículo B', countedQuantity: 5 },
          ],
        }),
      'DUPLICATE_CODE'
    );
    expect(JSON.stringify(service.getSnapshot())).toBe(snapshotBefore);

    // 4. Serial de equipo duplicado dentro del mismo registerAudit
    expectDomainError(
      () =>
        service.registerAudit({
          date: '2026-12-18',
          targetType: 'ALMACEN',
          auditedBy: 'Auditor',
          presentPerson: 'Encargado',
          newEquipments: [
            { name: 'POS A', serialNumber: 'SN-BATCH-001', condition: 'OPERATIVO' },
            { name: 'POS B', serialNumber: 'SN-BATCH-001', condition: 'AVERIADO' },
          ],
        }),
      'DUPLICATE_CODE'
    );
    expect(JSON.stringify(service.getSnapshot())).toBe(snapshotBefore);

    // 5. assetCode duplicado contra catálogo existente
    expectDomainError(
      () =>
        service.registerAudit({
          date: '2026-12-18',
          targetType: 'ALMACEN',
          auditedBy: 'Auditor',
          presentPerson: 'Encargado',
          newEquipments: [
            {
              assetCode: 'EQ-0001',
              name: 'Equipo Código Repetido',
              serialNumber: 'SN-UNIQUE-777',
              condition: 'OPERATIVO',
            },
          ],
        }),
      'DUPLICATE_CODE'
    );
    expect(JSON.stringify(service.getSnapshot())).toBe(snapshotBefore);
  });

  it('CA-LEV-03 (límites y validaciones): rechaza atómicamente con DomainError(VALIDATION_ERROR) entradas inválidas sin mutar estado', () => {
    const { service } = createUnitService(createEmptySnapshot());

    const branch = service.upsertBranch({
      code: 'B-010',
      name: 'Banca 010',
      zone: 'Zona Centro',
    });

    const baseConsumable = service.upsertConsumable({
      code: 'CON-BASE',
      name: 'Consumible Base Existente',
      category: 'Papelería',
      unit: 'rollo',
      warehouseStock: 10,
      minStock: 2,
    });

    const snapshotBefore = JSON.stringify(service.getSnapshot());
    const oversizedName = 'X'.repeat(DOMAIN_LIMITS.MAX_NAME_LENGTH + 1);

    const invalidInputs = [
      // Nombre vacío en consumible
      {
        newConsumables: [{ name: '   ', countedQuantity: 5 }],
        newEquipments: [{ name: 'Equipo Válido', serialNumber: 'SN-VAL-1', condition: 'OPERATIVO' as EquipmentCondition }],
      },
      // Nombre > MAX_NAME_LENGTH en consumible
      {
        newConsumables: [{ name: oversizedName, countedQuantity: 5 }],
      },
      // Nombre vacío en equipo
      {
        newConsumables: [{ name: 'Consumible Válido', countedQuantity: 2 }],
        newEquipments: [{ name: '', serialNumber: 'SN-VAL-2', condition: 'OPERATIVO' as EquipmentCondition }],
      },
      // Nombre > MAX_NAME_LENGTH en equipo
      {
        newEquipments: [{ name: oversizedName, serialNumber: 'SN-VAL-3', condition: 'OPERATIVO' as EquipmentCondition }],
      },
      // countedQuantity negativo
      {
        newConsumables: [{ name: 'Rollo Negativo', countedQuantity: -1 }],
      },
      // countedQuantity decimal
      {
        newConsumables: [{ name: 'Rollo Decimal', countedQuantity: 2.5 }],
      },
      // countedQuantity superior a MAX_QUANTITY
      {
        newConsumables: [{ name: 'Rollo Excesivo', countedQuantity: DOMAIN_LIMITS.MAX_QUANTITY + 1 }],
      },
      // Condición de equipo inválida
      {
        newEquipments: [
          {
            name: 'Impresora Estado Inválido',
            serialNumber: 'SN-VAL-4',
            condition: 'DESTRUIDO' as unknown as EquipmentCondition,
          },
        ],
      },
    ];

    for (const payload of invalidInputs) {
      expectDomainError(
        () =>
          service.registerAudit({
            date: '2026-12-18',
            targetType: 'BANCA',
            branchId: branch.id,
            auditedBy: 'Auditor',
            presentPerson: 'Encargada',
            consumableChecks: [
              {
                itemId: baseConsumable.id,
                countedQuantity: 4,
              },
            ],
            ...payload,
          }),
        'VALIDATION_ERROR'
      );
      expect(JSON.stringify(service.getSnapshot())).toBe(snapshotBefore);
    }
  });

  it('CA-LEV-04 (integración Excel + Word): exporta .xlsx, reimporta sin pérdida y genera Acta Word válidos con los nuevos artículos', async () => {
    const { service } = createRealAdaptersService(createEmptySnapshot());

    const branch = service.upsertBranch({
      code: 'B-010',
      name: 'Banca 010 Integración',
      zone: 'Zona Centro',
    });

    const audit = service.registerAudit({
      date: '2026-12-18',
      targetType: 'BANCA',
      branchId: branch.id,
      auditedBy: 'Auditor Integración',
      presentPerson: 'Encargada B-010',
      newConsumables: [
        {
          name: 'Rollo Térmico 80mm',
          unit: 'rollo',
          countedQuantity: 12,
        },
      ],
      newEquipments: [
        {
          name: 'Impresora Epson TM-T20III',
          serialNumber: 'SN-INT-010',
          condition: 'OPERATIVO',
        },
      ],
      observations: 'Levantamiento con creación directa de consumible y equipo',
    });

    const originalSnapshot = service.getSnapshot();
    const createdConsumable = originalSnapshot.consumables[0]!;
    const createdEquipment = originalSnapshot.equipments[0]!;

    // 1. Exportar a Excel (.xlsx) y validar binario OOXML + contenido de hojas clave
    const xlsxBytes = await service.exportToExcel();
    assertValidOoxmlZip(xlsxBytes);

    const workbook = new ExcelJS.Workbook();
    const arrayBuffer = xlsxBytes.buffer.slice(
      xlsxBytes.byteOffset,
      xlsxBytes.byteOffset + xlsxBytes.byteLength
    ) as ArrayBuffer;
    await workbook.xlsx.load(arrayBuffer);

    const warehouseSheetText = extractWorksheetText(
      workbook.getWorksheet(EXCEL_SHEET_NAMES.WAREHOUSE)
    );
    const equipmentsSheetText = extractWorksheetText(
      workbook.getWorksheet(EXCEL_SHEET_NAMES.EQUIPMENT)
    );
    const auditsSheetText = extractWorksheetText(
      workbook.getWorksheet(EXCEL_SHEET_NAMES.AUDITS)
    );

    expect(warehouseSheetText).toContain(createdConsumable.code);
    expect(warehouseSheetText).toContain('Rollo Térmico 80mm');
    expect(equipmentsSheetText).toContain(createdEquipment.assetCode);
    expect(equipmentsSheetText).toContain('SN-INT-010');
    expect(auditsSheetText).toContain(audit.folio);
    expect(auditsSheetText).toContain('B-010');

    // 2. Roundtrip: reimportar el .xlsx en una instancia limpia de InventoryService
    const { service: importedService } = createRealAdaptersService(createEmptySnapshot());
    const importedSnapshot = await importedService.importFromExcel({
      fileName: 'levantamiento-nuevos-articulos.xlsx',
      mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      sizeBytes: xlsxBytes.byteLength,
      bytes: xlsxBytes,
    });

    const importedBranch = importedSnapshot.branches.find((b) => b.code === 'B-010');
    expect(importedBranch).toBeDefined();
    expect(importedBranch?.lastAuditDate).toBe('2026-12-18');

    expect(importedSnapshot.consumables).toHaveLength(1);
    expect(importedSnapshot.consumables[0]).toMatchObject({
      code: createdConsumable.code,
      name: 'Rollo Térmico 80mm',
      unit: 'rollo',
      warehouseStock: 0,
    });

    expect(importedSnapshot.equipments).toHaveLength(1);
    expect(importedSnapshot.equipments[0]).toMatchObject({
      assetCode: createdEquipment.assetCode,
      name: 'Impresora Epson TM-T20III',
      serialNumber: 'SN-INT-010',
      condition: 'OPERATIVO',
      locationType: 'BANCA',
      branchId: importedBranch?.id,
      assignedDate: '2026-12-18',
      lastVerifiedDate: '2026-12-18',
    });

    expect(importedSnapshot.audits).toHaveLength(1);
    const importedAudit = importedSnapshot.audits[0]!;
    expect(importedAudit.folio).toBe(audit.folio);
    expect(importedAudit.consumableChecks).toHaveLength(1);
    expect(importedAudit.consumableChecks[0]).toMatchObject({
      itemCode: createdConsumable.code,
      expectedQuantity: 0,
      countedQuantity: 12,
      difference: 12,
    });
    expect(importedAudit.equipmentChecks).toHaveLength(1);
    expect(importedAudit.equipmentChecks[0]).toMatchObject({
      assetCode: createdEquipment.assetCode,
      serialNumber: 'SN-INT-010',
      verifiedCondition: 'OPERATIVO',
      presentOnSite: true,
    });

    // 3. Generar Acta Word (.docx) y validar binario OOXML
    const docxBytes = await service.generateAuditWord(audit.id);
    assertValidOoxmlZip(docxBytes);
    expect(Buffer.from(docxBytes).includes('word/document.xml')).toBe(true);
  });
});
