import ExcelJS from 'exceljs';
import {
  DomainError,
  type AuditRecord,
  type AuditVerifiedCondition,
  type Branch,
  type BranchConsumableStock,
  type ConsumableItem,
  type DeliveryRecord,
  type EquipmentAsset,
  type EquipmentCondition,
  type EquipmentDeliveryAction,
  type InventorySnapshot,
  type LocationType,
  type WarehouseEntryRecord,
} from '../../domain/entities';
import type { ExcelWorkbookPort } from '../../domain/ports';
import { sanitizeForExcelCell, unsanitizeFromExcelCell } from '../../domain/validation';

export const EXCEL_SHEET_NAMES = {
  SUMMARY: 'Resumen_General',
  WAREHOUSE: 'Inventario_Almacen',
  EQUIPMENT: 'Equipos_Activos',
  BRANCHES: 'Directorio_Bancas',
  DELIVERIES: 'Historial_Entregas',
  AUDITS: 'Historial_Levantamientos',
  ENTRIES: 'Entradas_Almacen',
} as const;

const HEADER_FILL: ExcelJS.FillPattern = {
  type: 'pattern',
  pattern: 'solid',
  fgColor: { argb: 'FF0B1F3A' },
};

const HEADER_FONT: Partial<ExcelJS.Font> = {
  bold: true,
  color: { argb: 'FFFFFFFF' },
  size: 11,
  name: 'Calibri',
};

const ZEBRA_FILL: ExcelJS.FillPattern = {
  type: 'pattern',
  pattern: 'solid',
  fgColor: { argb: 'FFF8FAFC' },
};

const ALERT_FILL: ExcelJS.FillPattern = {
  type: 'pattern',
  pattern: 'solid',
  fgColor: { argb: 'FFFEF2F2' },
};

function safeText(val: string | null | undefined): string {
  return sanitizeForExcelCell(val ?? '');
}

function readCellString(cellValue: ExcelJS.CellValue): string {
  if (cellValue === null || cellValue === undefined) {
    return '';
  }
  if (typeof cellValue === 'string') {
    return unsanitizeFromExcelCell(cellValue.trim());
  }
  if (typeof cellValue === 'number' || typeof cellValue === 'boolean') {
    return String(cellValue);
  }
  if (cellValue instanceof Date) {
    return cellValue.toISOString().slice(0, 10);
  }
  if (typeof cellValue === 'object' && 'text' in cellValue && typeof cellValue.text === 'string') {
    return unsanitizeFromExcelCell(cellValue.text.trim());
  }
  return '';
}

function readCellNumber(cellValue: ExcelJS.CellValue, fallback = 0): number {
  if (typeof cellValue === 'number' && Number.isFinite(cellValue)) {
    return Math.trunc(cellValue);
  }
  const parsed = Number(readCellString(cellValue));
  return Number.isFinite(parsed) ? Math.trunc(parsed) : fallback;
}

function readCellOptionalFloat(cellValue: ExcelJS.CellValue): number | null {
  if (typeof cellValue === 'number' && Number.isFinite(cellValue)) {
    return cellValue;
  }
  const str = readCellString(cellValue);
  if (!str) return null;
  const parsed = Number(str);
  return Number.isFinite(parsed) ? parsed : null;
}

function nullableDate(raw: string): string | null {
  const clean = raw.trim();
  if (!clean || clean === '-' || clean.toLowerCase() === 'pendiente' || clean.toLowerCase() === 'sin registros') {
    return null;
  }
  return clean;
}

function styleWorksheetHeader(sheet: ExcelJS.Worksheet): void {
  const headerRow = sheet.getRow(1);
  headerRow.height = 24;
  headerRow.eachCell((cell) => {
    cell.fill = HEADER_FILL;
    cell.font = HEADER_FONT;
    cell.alignment = { vertical: 'middle', horizontal: 'left', wrapText: false };
    cell.border = {
      bottom: { style: 'medium', color: { argb: 'FF2F6FBF' } },
    };
  });
  sheet.views = [{ state: 'frozen', ySplit: 1 }];
  if (sheet.columns.length > 0) {
    sheet.autoFilter = {
      from: { row: 1, column: 1 },
      to: { row: 1, column: sheet.columns.length },
    };
  }
}

function applyRowStriping(sheet: ExcelJS.Worksheet): void {
  sheet.eachRow((row, rowNumber) => {
    if (rowNumber === 1) return;
    row.height = 20;
    if (rowNumber % 2 === 0) {
      row.eachCell((cell) => {
        if (!cell.fill) {
          cell.fill = ZEBRA_FILL;
        }
      });
    }
  });
}

export class ExcelJsWorkbookAdapter implements ExcelWorkbookPort {
  async exportWorkbook(snapshot: InventorySnapshot): Promise<Uint8Array> {
    const workbook = new ExcelJS.Workbook();
    workbook.creator = 'Sistema Inventario Almacén y Bancas';
    workbook.created = new Date();
    workbook.modified = new Date();

    // 1. Resumen_General
    const summarySheet = workbook.addWorksheet(EXCEL_SHEET_NAMES.SUMMARY);
    summarySheet.columns = [
      { header: 'Clave', key: 'key', width: 28 },
      { header: 'Indicador', key: 'label', width: 42 },
      { header: 'Valor', key: 'value', width: 32 },
    ];

    const activeBranches = snapshot.branches.filter((b) => b.isActive);
    const auditedBranches = activeBranches.filter((b) => b.lastAuditDate !== null);
    const lowStockCount = snapshot.consumables.filter((c) => c.warehouseStock <= c.minStock).length;
    const eqWarehouse = snapshot.equipments.filter((e) => e.locationType === 'ALMACEN').length;
    const eqBranches = snapshot.equipments.filter((e) => e.locationType === 'BANCA').length;

    const summaryRows: Array<[string, string, string | number]> = [
      ['WAREHOUSE_NAME', 'Nombre de Almacén', safeText(snapshot.warehouse.name)],
      [
        'WAREHOUSE_LATITUDE',
        'Latitud Almacén Central',
        typeof snapshot.warehouse.latitude === 'number' ? snapshot.warehouse.latitude : '',
      ],
      [
        'WAREHOUSE_LONGITUDE',
        'Longitud Almacén Central',
        typeof snapshot.warehouse.longitude === 'number' ? snapshot.warehouse.longitude : '',
      ],
      [
        'WAREHOUSE_LAST_AUDIT',
        'Fecha Último Levantamiento en Almacén',
        safeText(snapshot.warehouse.lastAuditDate ?? 'Pendiente'),
      ],
      [
        'WAREHOUSE_LAST_ENTRY',
        'Fecha Última Entrada a Almacén',
        safeText(snapshot.warehouse.lastEntryDate ?? 'Sin registros'),
      ],
      ['UPDATED_AT', 'Última Actualización del Sistema', safeText(snapshot.updatedAt)],
      ['TOTAL_BRANCHES', 'Total de Bancas Registradas', snapshot.branches.length],
      ['ACTIVE_BRANCHES', 'Bancas Activas', activeBranches.length],
      ['AUDITED_BRANCHES', 'Bancas con Levantamiento Registrado', auditedBranches.length],
      [
        'PENDING_BRANCHES',
        'Bancas Pendientes de Levantamiento',
        activeBranches.length - auditedBranches.length,
      ],
      ['TOTAL_CONSUMABLES', 'Tipos de Consumibles en Almacén', snapshot.consumables.length],
      ['LOW_STOCK_CONSUMABLES', 'Consumibles en Alerta de Stock Bajo', lowStockCount],
      ['TOTAL_EQUIPMENT', 'Total Equipos / Activos Registrados', snapshot.equipments.length],
      ['EQUIPMENT_WAREHOUSE', 'Equipos Disponibles en Almacén', eqWarehouse],
      ['EQUIPMENT_BRANCHES', 'Equipos Asignados en Bancas', eqBranches],
      ['TOTAL_DELIVERIES', 'Total Entregas de Mercancía Registradas', snapshot.deliveries.length],
      ['TOTAL_AUDITS', 'Total Levantamientos Registrados', snapshot.audits.length],
    ];

    for (const [key, label, value] of summaryRows) {
      summarySheet.addRow({ key: safeText(key), label: safeText(label), value });
    }
    styleWorksheetHeader(summarySheet);
    applyRowStriping(summarySheet);

    // 2. Inventario_Almacen
    const warehouseSheet = workbook.addWorksheet(EXCEL_SHEET_NAMES.WAREHOUSE);
    warehouseSheet.columns = [
      { header: 'Código', key: 'code', width: 16 },
      { header: 'Artículo / Mercancía', key: 'name', width: 34 },
      { header: 'Categoría', key: 'category', width: 22 },
      { header: 'Unidad', key: 'unit', width: 14 },
      { header: 'Stock Actual Almacén', key: 'warehouseStock', width: 22 },
      { header: 'Stock Mínimo', key: 'minStock', width: 16 },
      { header: 'Estado Stock', key: 'status', width: 16 },
      { header: 'Total Entregado a Bancas', key: 'totalDelivered', width: 24 },
      { header: 'Última Actualización', key: 'updatedAt', width: 24 },
      { header: 'ID Interno', key: 'id', width: 22 },
    ];

    for (const item of snapshot.consumables) {
      const status =
        item.warehouseStock === 0
          ? 'AGOTADO'
          : item.warehouseStock <= item.minStock
            ? 'STOCK BAJO'
            : 'OK';
      const row = warehouseSheet.addRow({
        code: safeText(item.code),
        name: safeText(item.name),
        category: safeText(item.category),
        unit: safeText(item.unit),
        warehouseStock: item.warehouseStock,
        minStock: item.minStock,
        status: safeText(status),
        totalDelivered: item.totalDelivered,
        updatedAt: safeText(item.updatedAt),
        id: safeText(item.id),
      });
      if (status !== 'OK') {
        row.eachCell((cell) => {
          cell.fill = ALERT_FILL;
        });
      }
    }
    styleWorksheetHeader(warehouseSheet);
    applyRowStriping(warehouseSheet);

    // 3. Equipos_Activos
    const branchById = new Map(snapshot.branches.map((b) => [b.id, b]));
    const equipmentSheet = workbook.addWorksheet(EXCEL_SHEET_NAMES.EQUIPMENT);
    equipmentSheet.columns = [
      { header: 'Código Activo', key: 'assetCode', width: 16 },
      { header: 'Equipo', key: 'name', width: 32 },
      { header: 'Categoría', key: 'category', width: 18 },
      { header: 'Marca / Modelo', key: 'brandModel', width: 24 },
      { header: 'Serial', key: 'serialNumber', width: 22 },
      { header: 'Condición', key: 'condition', width: 16 },
      { header: 'Ubicación', key: 'locationType', width: 14 },
      { header: 'Código Banca', key: 'branchCode', width: 16 },
      { header: 'Sucursal / Destino', key: 'branchName', width: 30 },
      { header: 'Fecha Asignación', key: 'assignedDate', width: 18 },
      { header: 'Fecha Última Verificación', key: 'lastVerifiedDate', width: 24 },
      { header: 'Notas', key: 'notes', width: 34 },
      { header: 'ID Interno', key: 'id', width: 22 },
    ];

    for (const eq of snapshot.equipments) {
      const assignedBranch = eq.branchId ? branchById.get(eq.branchId) : undefined;
      equipmentSheet.addRow({
        assetCode: safeText(eq.assetCode),
        name: safeText(eq.name),
        category: safeText(eq.category),
        brandModel: safeText(eq.brandModel),
        serialNumber: safeText(eq.serialNumber),
        condition: safeText(eq.condition),
        locationType: safeText(eq.locationType),
        branchCode: safeText(assignedBranch?.code ?? ''),
        branchName: safeText(assignedBranch?.name ?? 'Almacén Central'),
        assignedDate: safeText(eq.assignedDate ?? ''),
        lastVerifiedDate: safeText(eq.lastVerifiedDate ?? ''),
        notes: safeText(eq.notes),
        id: safeText(eq.id),
      });
    }
    styleWorksheetHeader(equipmentSheet);
    applyRowStriping(equipmentSheet);

    // 4. Directorio_Bancas (+200 bancas)
    const equipmentCountByBranch = new Map<string, number>();
    for (const eq of snapshot.equipments) {
      if (eq.locationType === 'BANCA' && eq.branchId) {
        equipmentCountByBranch.set(
          eq.branchId,
          (equipmentCountByBranch.get(eq.branchId) ?? 0) + 1
        );
      }
    }

    const branchesSheet = workbook.addWorksheet(EXCEL_SHEET_NAMES.BRANCHES);
    branchesSheet.columns = [
      { header: 'Código Banca', key: 'code', width: 15 },
      { header: 'Nombre de Banca / Sucursal', key: 'name', width: 32 },
      { header: 'Zona / Ruta', key: 'zone', width: 22 },
      { header: 'Dirección', key: 'address', width: 32 },
      { header: 'Encargado / Banquera', key: 'contactName', width: 24 },
      { header: 'Teléfono', key: 'contactPhone', width: 18 },
      { header: 'Activa', key: 'isActive', width: 10 },
      { header: 'Fecha Última Entrega', key: 'lastDeliveryDate', width: 20 },
      { header: 'Fecha Último Levantamiento', key: 'lastAuditDate', width: 24 },
      { header: 'Equipos Asignados', key: 'equipmentCount', width: 18 },
      { header: 'Notas', key: 'notes', width: 34 },
      { header: 'ID Interno', key: 'id', width: 22 },
      { header: 'Latitud', key: 'latitude', width: 14 },
      { header: 'Longitud', key: 'longitude', width: 14 },
    ];

    for (const branch of snapshot.branches) {
      branchesSheet.addRow({
        code: safeText(branch.code),
        name: safeText(branch.name),
        zone: safeText(branch.zone),
        address: safeText(branch.address),
        contactName: safeText(branch.contactName),
        contactPhone: safeText(branch.contactPhone),
        isActive: branch.isActive ? 'SI' : 'NO',
        lastDeliveryDate: safeText(branch.lastDeliveryDate ?? ''),
        lastAuditDate: safeText(branch.lastAuditDate ?? ''),
        equipmentCount: equipmentCountByBranch.get(branch.id) ?? 0,
        notes: safeText(branch.notes),
        id: safeText(branch.id),
        latitude: typeof branch.latitude === 'number' ? branch.latitude : '',
        longitude: typeof branch.longitude === 'number' ? branch.longitude : '',
      });
    }
    styleWorksheetHeader(branchesSheet);
    applyRowStriping(branchesSheet);

    // 5. Historial_Entregas
    const deliveriesSheet = workbook.addWorksheet(EXCEL_SHEET_NAMES.DELIVERIES);
    deliveriesSheet.columns = [
      { header: 'Folio', key: 'folio', width: 20 },
      { header: 'Fecha Entrega', key: 'date', width: 16 },
      { header: 'Código Banca', key: 'branchCode', width: 15 },
      { header: 'Nombre Banca', key: 'branchName', width: 28 },
      { header: 'Zona', key: 'branchZone', width: 20 },
      { header: 'Entregado Por', key: 'deliveredBy', width: 22 },
      { header: 'Recibido Por', key: 'receivedBy', width: 22 },
      { header: 'Tipo Línea', key: 'lineType', width: 15 },
      { header: 'Código Ítem/Equipo', key: 'itemCode', width: 18 },
      { header: 'Descripción', key: 'itemName', width: 30 },
      { header: 'Unidad / Serial', key: 'unitOrSerial', width: 20 },
      { header: 'Acción', key: 'action', width: 16 },
      { header: 'Condición', key: 'condition', width: 16 },
      { header: 'Cantidad', key: 'quantity', width: 12 },
      { header: 'Observaciones', key: 'notes', width: 32 },
      { header: 'ID Entrega', key: 'deliveryId', width: 22 },
      { header: 'ID Banca', key: 'branchId', width: 20 },
      { header: 'ID Ítem/Equipo', key: 'targetId', width: 22 },
      { header: 'Creado En', key: 'createdAt', width: 24 },
    ];

    for (const del of snapshot.deliveries) {
      for (const cLine of del.consumableLines) {
        deliveriesSheet.addRow({
          folio: safeText(del.folio),
          date: safeText(del.date),
          branchCode: safeText(del.branchCode),
          branchName: safeText(del.branchName),
          branchZone: safeText(del.branchZone),
          deliveredBy: safeText(del.deliveredBy),
          receivedBy: safeText(del.receivedBy),
          lineType: 'CONSUMIBLE',
          itemCode: safeText(cLine.itemCode),
          itemName: safeText(cLine.itemName),
          unitOrSerial: safeText(cLine.unit),
          action: 'ENTREGA',
          condition: '',
          quantity: cLine.quantity,
          notes: safeText(del.notes),
          deliveryId: safeText(del.id),
          branchId: safeText(del.branchId),
          targetId: safeText(cLine.itemId),
          createdAt: safeText(del.createdAt),
        });
      }
      for (const eLine of del.equipmentLines) {
        deliveriesSheet.addRow({
          folio: safeText(del.folio),
          date: safeText(del.date),
          branchCode: safeText(del.branchCode),
          branchName: safeText(del.branchName),
          branchZone: safeText(del.branchZone),
          deliveredBy: safeText(del.deliveredBy),
          receivedBy: safeText(del.receivedBy),
          lineType: 'EQUIPO',
          itemCode: safeText(eLine.assetCode),
          itemName: safeText(eLine.assetName),
          unitOrSerial: safeText(eLine.serialNumber),
          action: safeText(eLine.action),
          condition: safeText(eLine.condition),
          quantity: 1,
          notes: safeText(del.notes),
          deliveryId: safeText(del.id),
          branchId: safeText(del.branchId),
          targetId: safeText(eLine.assetId),
          createdAt: safeText(del.createdAt),
        });
      }
    }
    styleWorksheetHeader(deliveriesSheet);
    applyRowStriping(deliveriesSheet);

    // 6. Historial_Levantamientos
    const auditsSheet = workbook.addWorksheet(EXCEL_SHEET_NAMES.AUDITS);
    auditsSheet.columns = [
      { header: 'Folio', key: 'folio', width: 20 },
      { header: 'Fecha Levantamiento', key: 'date', width: 18 },
      { header: 'Ubicación', key: 'targetType', width: 14 },
      { header: 'Código Banca', key: 'branchCode', width: 15 },
      { header: 'Sucursal / Almacén', key: 'branchName', width: 28 },
      { header: 'Realizado Por', key: 'auditedBy', width: 22 },
      { header: 'En Presencia De', key: 'presentPerson', width: 22 },
      { header: 'Tipo Verificación', key: 'checkType', width: 16 },
      { header: 'Código Ítem/Equipo', key: 'itemCode', width: 18 },
      { header: 'Descripción', key: 'itemName', width: 30 },
      { header: 'Unidad / Serial', key: 'unitOrSerial', width: 20 },
      { header: 'Cant. Esperada', key: 'expectedQuantity', width: 16 },
      { header: 'Cant. Contada', key: 'countedQuantity', width: 16 },
      { header: 'Diferencia', key: 'difference', width: 14 },
      { header: 'Ajuste Stock', key: 'applyAdjustment', width: 14 },
      { header: 'Condición Previa', key: 'previousCondition', width: 18 },
      { header: 'Condición Verificada', key: 'verifiedCondition', width: 20 },
      { header: 'En Sitio', key: 'presentOnSite', width: 12 },
      { header: 'Nota Verificación', key: 'lineNote', width: 28 },
      { header: 'Observaciones Generales', key: 'observations', width: 32 },
      { header: 'ID Levantamiento', key: 'auditId', width: 22 },
      { header: 'ID Banca', key: 'branchId', width: 20 },
      { header: 'ID Ítem/Equipo', key: 'targetId', width: 22 },
      { header: 'Creado En', key: 'createdAt', width: 24 },
    ];

    for (const aud of snapshot.audits) {
      const locationDisplay = aud.targetType === 'ALMACEN' ? 'Almacén Central' : aud.branchName ?? '';
      for (const cCheck of aud.consumableChecks) {
        auditsSheet.addRow({
          folio: safeText(aud.folio),
          date: safeText(aud.date),
          targetType: safeText(aud.targetType),
          branchCode: safeText(aud.branchCode ?? ''),
          branchName: safeText(locationDisplay),
          auditedBy: safeText(aud.auditedBy),
          presentPerson: safeText(aud.presentPerson),
          checkType: 'CONSUMIBLE',
          itemCode: safeText(cCheck.itemCode),
          itemName: safeText(cCheck.itemName),
          unitOrSerial: safeText(cCheck.unit),
          expectedQuantity: cCheck.expectedQuantity,
          countedQuantity: cCheck.countedQuantity,
          difference: cCheck.difference,
          applyAdjustment: cCheck.applyAdjustment ? 'SI' : 'NO',
          previousCondition: '',
          verifiedCondition: '',
          presentOnSite: 'SI',
          lineNote: safeText(cCheck.note),
          observations: safeText(aud.observations),
          auditId: safeText(aud.id),
          branchId: safeText(aud.branchId ?? ''),
          targetId: safeText(cCheck.itemId),
          createdAt: safeText(aud.createdAt),
        });
      }
      for (const eCheck of aud.equipmentChecks) {
        auditsSheet.addRow({
          folio: safeText(aud.folio),
          date: safeText(aud.date),
          targetType: safeText(aud.targetType),
          branchCode: safeText(aud.branchCode ?? ''),
          branchName: safeText(locationDisplay),
          auditedBy: safeText(aud.auditedBy),
          presentPerson: safeText(aud.presentPerson),
          checkType: 'EQUIPO',
          itemCode: safeText(eCheck.assetCode),
          itemName: safeText(eCheck.assetName),
          unitOrSerial: safeText(eCheck.serialNumber),
          expectedQuantity: 1,
          countedQuantity: eCheck.presentOnSite ? 1 : 0,
          difference: eCheck.presentOnSite ? 0 : -1,
          applyAdjustment: 'NO',
          previousCondition: safeText(eCheck.previousCondition),
          verifiedCondition: safeText(eCheck.verifiedCondition),
          presentOnSite: eCheck.presentOnSite ? 'SI' : 'NO',
          lineNote: safeText(eCheck.note),
          observations: safeText(aud.observations),
          auditId: safeText(aud.id),
          branchId: safeText(aud.branchId ?? ''),
          targetId: safeText(eCheck.assetId),
          createdAt: safeText(aud.createdAt),
        });
      }
    }
    styleWorksheetHeader(auditsSheet);
    applyRowStriping(auditsSheet);

    // 7. Entradas_Almacen
    const entriesSheet = workbook.addWorksheet(EXCEL_SHEET_NAMES.ENTRIES);
    entriesSheet.columns = [
      { header: 'Folio', key: 'folio', width: 20 },
      { header: 'Fecha Entrada', key: 'date', width: 16 },
      { header: 'Suplidor / Origen', key: 'supplierOrSource', width: 30 },
      { header: 'Registrado Por', key: 'registeredBy', width: 22 },
      { header: 'Código Artículo', key: 'itemCode', width: 18 },
      { header: 'Artículo', key: 'itemName', width: 30 },
      { header: 'Unidad', key: 'unit', width: 14 },
      { header: 'Cantidad Ingresada', key: 'quantity', width: 18 },
      { header: 'Notas', key: 'notes', width: 32 },
      { header: 'ID Entrada', key: 'entryId', width: 22 },
      { header: 'ID Artículo', key: 'itemId', width: 22 },
      { header: 'Creado En', key: 'createdAt', width: 24 },
    ];

    for (const ent of snapshot.warehouseEntries) {
      for (const line of ent.consumableLines) {
        entriesSheet.addRow({
          folio: safeText(ent.folio),
          date: safeText(ent.date),
          supplierOrSource: safeText(ent.supplierOrSource),
          registeredBy: safeText(ent.registeredBy),
          itemCode: safeText(line.itemCode),
          itemName: safeText(line.itemName),
          unit: safeText(line.unit),
          quantity: line.quantity,
          notes: safeText(ent.notes),
          entryId: safeText(ent.id),
          itemId: safeText(line.itemId),
          createdAt: safeText(ent.createdAt),
        });
      }
    }
    styleWorksheetHeader(entriesSheet);
    applyRowStriping(entriesSheet);

    const buffer = await workbook.xlsx.writeBuffer();
    return new Uint8Array(buffer);
  }

  async importWorkbook(bytes: Uint8Array): Promise<InventorySnapshot> {
    const workbook = new ExcelJS.Workbook();
    try {
      const arrayBuffer = bytes.buffer.slice(
        bytes.byteOffset,
        bytes.byteOffset + bytes.byteLength
      ) as ArrayBuffer;
      await workbook.xlsx.load(arrayBuffer);
    } catch {
      throw new DomainError(
        'CORRUPT_WORKBOOK',
        'No se pudo abrir el archivo Excel (.xlsx). Verifique que no esté dañado.'
      );
    }

    const branchesSheet = workbook.getWorksheet(EXCEL_SHEET_NAMES.BRANCHES);
    const warehouseSheet = workbook.getWorksheet(EXCEL_SHEET_NAMES.WAREHOUSE);

    if (!branchesSheet || !warehouseSheet) {
      throw new DomainError(
        'CORRUPT_WORKBOOK',
        'El archivo Excel no contiene las hojas requeridas (Directorio_Bancas e Inventario_Almacen).'
      );
    }

    // 1. Summary metadata
    let warehouseName = 'Almacén Central';
    let warehouseLastAuditDate: string | null = null;
    let warehouseLastEntryDate: string | null = null;
    let warehouseLatitude: number | null = null;
    let warehouseLongitude: number | null = null;
    let updatedAt = new Date().toISOString();

    const summarySheet = workbook.getWorksheet(EXCEL_SHEET_NAMES.SUMMARY);
    summarySheet?.eachRow((row, rowNumber) => {
      if (rowNumber === 1) return;
      const key = readCellString(row.getCell(1).value);
      const val = readCellString(row.getCell(3).value);
      if (key === 'WAREHOUSE_NAME' && val) warehouseName = val;
      if (key === 'WAREHOUSE_LATITUDE') warehouseLatitude = readCellOptionalFloat(row.getCell(3).value);
      if (key === 'WAREHOUSE_LONGITUDE') warehouseLongitude = readCellOptionalFloat(row.getCell(3).value);
      if (key === 'WAREHOUSE_LAST_AUDIT') warehouseLastAuditDate = nullableDate(val);
      if (key === 'WAREHOUSE_LAST_ENTRY') warehouseLastEntryDate = nullableDate(val);
      if (key === 'UPDATED_AT' && val) updatedAt = val;
    });

    // 2. Branches
    const branches: Branch[] = [];
    const branchByCode = new Map<string, Branch>();
    const branchHeaderCols = new Map<string, number>();
    branchesSheet.getRow(1).eachCell((cell, colNumber) => {
      const headerLabel = readCellString(cell.value).toLowerCase();
      if (headerLabel) {
        branchHeaderCols.set(headerLabel, colNumber);
      }
    });
    const latCol = branchHeaderCols.get('latitud') ?? 0;
    const lngCol = branchHeaderCols.get('longitud') ?? 0;

    branchesSheet.eachRow((row, rowNumber) => {
      if (rowNumber === 1) return;
      const code = readCellString(row.getCell(1).value);
      if (!code) return;
      const name = readCellString(row.getCell(2).value) || `Banca ${code}`;
      const zone = readCellString(row.getCell(3).value) || 'Zona General';
      const address = readCellString(row.getCell(4).value);
      const contactName = readCellString(row.getCell(5).value);
      const contactPhone = readCellString(row.getCell(6).value);
      const activeRaw = readCellString(row.getCell(7).value).toUpperCase();
      const isActive = activeRaw !== 'NO' && activeRaw !== 'FALSE' && activeRaw !== '0';
      const lastDeliveryDate = nullableDate(readCellString(row.getCell(8).value));
      const lastAuditDate = nullableDate(readCellString(row.getCell(9).value));
      const notes = readCellString(row.getCell(11).value);
      const id = readCellString(row.getCell(12).value) || `branch-${code.toLowerCase()}`;
      const rawLat = latCol > 0 ? readCellOptionalFloat(row.getCell(latCol).value) : null;
      const rawLng = lngCol > 0 ? readCellOptionalFloat(row.getCell(lngCol).value) : null;
      const hasValidCoords =
        rawLat !== null &&
        rawLng !== null &&
        rawLat >= -90 &&
        rawLat <= 90 &&
        rawLng >= -180 &&
        rawLng <= 180;

      const branch: Branch = {
        id,
        code,
        name,
        zone,
        address,
        contactName,
        contactPhone,
        isActive,
        lastDeliveryDate,
        lastAuditDate,
        latitude: hasValidCoords ? rawLat : null,
        longitude: hasValidCoords ? rawLng : null,
        notes,
      };
      branches.push(branch);
      branchByCode.set(code.toLowerCase(), branch);
    });

    // 3. Consumables
    const consumables: ConsumableItem[] = [];
    const consumableByCode = new Map<string, ConsumableItem>();

    warehouseSheet.eachRow((row, rowNumber) => {
      if (rowNumber === 1) return;
      const code = readCellString(row.getCell(1).value);
      if (!code) return;
      const name = readCellString(row.getCell(2).value) || code;
      const category = readCellString(row.getCell(3).value) || 'General';
      const unit = readCellString(row.getCell(4).value) || 'unidad';
      const warehouseStock = Math.max(0, readCellNumber(row.getCell(5).value, 0));
      const minStock = Math.max(0, readCellNumber(row.getCell(6).value, 0));
      const totalDelivered = Math.max(0, readCellNumber(row.getCell(8).value, 0));
      const itemUpdatedAt = readCellString(row.getCell(9).value) || updatedAt;
      const id = readCellString(row.getCell(10).value) || `item-${code.toLowerCase()}`;

      const item: ConsumableItem = {
        id,
        code,
        name,
        category,
        unit,
        warehouseStock,
        minStock,
        totalDelivered,
        updatedAt: itemUpdatedAt,
      };
      consumables.push(item);
      consumableByCode.set(code.toLowerCase(), item);
    });

    // 4. Equipment
    const equipments: EquipmentAsset[] = [];
    const equipmentSheet = workbook.getWorksheet(EXCEL_SHEET_NAMES.EQUIPMENT);
    equipmentSheet?.eachRow((row, rowNumber) => {
      if (rowNumber === 1) return;
      const assetCode = readCellString(row.getCell(1).value);
      if (!assetCode) return;
      const name = readCellString(row.getCell(2).value) || assetCode;
      const category = readCellString(row.getCell(3).value) || 'Equipos';
      const brandModel = readCellString(row.getCell(4).value);
      const serialNumber = readCellString(row.getCell(5).value) || assetCode;
      const rawCond = readCellString(row.getCell(6).value).toUpperCase();
      const condition: EquipmentCondition =
        rawCond === 'AVERIADO' || rawCond === 'EN_REPARACION' || rawCond === 'BAJA'
          ? rawCond
          : 'OPERATIVO';
      const rawLoc = readCellString(row.getCell(7).value).toUpperCase();
      const branchCode = readCellString(row.getCell(8).value);
      const matchedBranch = branchCode ? branchByCode.get(branchCode.toLowerCase()) : undefined;
      const locationType: LocationType =
        rawLoc === 'BANCA' && matchedBranch ? 'BANCA' : 'ALMACEN';
      const assignedDate = nullableDate(readCellString(row.getCell(10).value));
      const lastVerifiedDate = nullableDate(readCellString(row.getCell(11).value));
      const notes = readCellString(row.getCell(12).value);
      const id = readCellString(row.getCell(13).value) || `asset-${assetCode.toLowerCase()}`;

      equipments.push({
        id,
        assetCode,
        name,
        category,
        brandModel,
        serialNumber,
        condition,
        locationType,
        branchId: locationType === 'BANCA' && matchedBranch ? matchedBranch.id : null,
        assignedDate,
        lastVerifiedDate,
        notes,
      });
    });

    // 5. Deliveries
    const deliveriesMap = new Map<string, DeliveryRecord>();
    const deliveriesSheet = workbook.getWorksheet(EXCEL_SHEET_NAMES.DELIVERIES);
    deliveriesSheet?.eachRow((row, rowNumber) => {
      if (rowNumber === 1) return;
      const folio = readCellString(row.getCell(1).value);
      if (!folio) return;
      const date = readCellString(row.getCell(2).value);
      const branchCode = readCellString(row.getCell(3).value);
      const branchName = readCellString(row.getCell(4).value);
      const branchZone = readCellString(row.getCell(5).value);
      const deliveredBy = readCellString(row.getCell(6).value);
      const receivedBy = readCellString(row.getCell(7).value);
      const lineType = readCellString(row.getCell(8).value).toUpperCase();
      const itemCode = readCellString(row.getCell(9).value);
      const itemName = readCellString(row.getCell(10).value);
      const unitOrSerial = readCellString(row.getCell(11).value);
      const actionRaw = readCellString(row.getCell(12).value).toUpperCase();
      const condRaw = readCellString(row.getCell(13).value).toUpperCase();
      const quantity = Math.max(1, readCellNumber(row.getCell(14).value, 1));
      const notes = readCellString(row.getCell(15).value);
      const deliveryId = readCellString(row.getCell(16).value) || `del-${folio}`;
      const matchedBranch = branchByCode.get(branchCode.toLowerCase());
      const branchId = readCellString(row.getCell(17).value) || matchedBranch?.id || '';
      const targetId =
        readCellString(row.getCell(18).value) ||
        consumableByCode.get(itemCode.toLowerCase())?.id ||
        `item-${itemCode}`;
      const createdAt = readCellString(row.getCell(19).value) || `${date}T12:00:00.000Z`;

      let delivery = deliveriesMap.get(folio);
      if (!delivery) {
        delivery = {
          id: deliveryId,
          folio,
          date,
          createdAt,
          branchId,
          branchCode,
          branchName,
          branchZone,
          deliveredBy,
          receivedBy,
          consumableLines: [],
          equipmentLines: [],
          notes,
        };
        deliveriesMap.set(folio, delivery);
      }

      if (lineType === 'EQUIPO') {
        const action: EquipmentDeliveryAction =
          actionRaw === 'RETIRO_ALMACEN' ? 'RETIRO_ALMACEN' : 'ENTREGA';
        const condition: EquipmentCondition =
          condRaw === 'AVERIADO' || condRaw === 'EN_REPARACION' || condRaw === 'BAJA'
            ? condRaw
            : 'OPERATIVO';
        delivery.equipmentLines.push({
          assetId: targetId,
          assetCode: itemCode,
          assetName: itemName,
          serialNumber: unitOrSerial,
          action,
          condition,
        });
      } else {
        delivery.consumableLines.push({
          itemId: targetId,
          itemCode,
          itemName,
          unit: unitOrSerial || 'unidad',
          quantity,
        });
      }
    });
    const deliveries = Array.from(deliveriesMap.values());

    // 6. Audits
    const auditsMap = new Map<string, AuditRecord>();
    const auditsSheet = workbook.getWorksheet(EXCEL_SHEET_NAMES.AUDITS);
    auditsSheet?.eachRow((row, rowNumber) => {
      if (rowNumber === 1) return;
      const folio = readCellString(row.getCell(1).value);
      if (!folio) return;
      const date = readCellString(row.getCell(2).value);
      const targetTypeRaw = readCellString(row.getCell(3).value).toUpperCase();
      const targetType: LocationType = targetTypeRaw === 'ALMACEN' ? 'ALMACEN' : 'BANCA';
      const branchCodeRaw = readCellString(row.getCell(4).value);
      const branchNameRaw = readCellString(row.getCell(5).value);
      const auditedBy = readCellString(row.getCell(6).value);
      const presentPerson = readCellString(row.getCell(7).value);
      const checkType = readCellString(row.getCell(8).value).toUpperCase();
      const itemCode = readCellString(row.getCell(9).value);
      const itemName = readCellString(row.getCell(10).value);
      const unitOrSerial = readCellString(row.getCell(11).value);
      const expectedQuantity = readCellNumber(row.getCell(12).value, 0);
      const countedQuantity = readCellNumber(row.getCell(13).value, 0);
      const difference = readCellNumber(
        row.getCell(14).value,
        countedQuantity - expectedQuantity
      );
      const applyAdjustment = readCellString(row.getCell(15).value).toUpperCase() === 'SI';
      const prevCondRaw = readCellString(row.getCell(16).value).toUpperCase();
      const verCondRaw = readCellString(row.getCell(17).value).toUpperCase();
      const presentOnSite = readCellString(row.getCell(18).value).toUpperCase() !== 'NO';
      const lineNote = readCellString(row.getCell(19).value);
      const observations = readCellString(row.getCell(20).value);
      const auditId = readCellString(row.getCell(21).value) || `aud-${folio}`;
      const matchedBranch = branchCodeRaw
        ? branchByCode.get(branchCodeRaw.toLowerCase())
        : undefined;
      const branchIdRaw = readCellString(row.getCell(22).value) || matchedBranch?.id || '';
      const targetId = readCellString(row.getCell(23).value) || `target-${itemCode}`;
      const createdAt = readCellString(row.getCell(24).value) || `${date}T12:00:00.000Z`;

      let audit = auditsMap.get(folio);
      if (!audit) {
        audit = {
          id: auditId,
          folio,
          date,
          createdAt,
          targetType,
          branchId: targetType === 'BANCA' ? branchIdRaw || null : null,
          branchCode: targetType === 'BANCA' ? branchCodeRaw || null : null,
          branchName: targetType === 'BANCA' ? branchNameRaw || null : null,
          auditedBy,
          presentPerson,
          consumableChecks: [],
          equipmentChecks: [],
          observations,
        };
        auditsMap.set(folio, audit);
      }

      if (checkType === 'EQUIPO') {
        const previousCondition: EquipmentCondition =
          prevCondRaw === 'AVERIADO' || prevCondRaw === 'EN_REPARACION' || prevCondRaw === 'BAJA'
            ? prevCondRaw
            : 'OPERATIVO';
        const verifiedCondition: AuditVerifiedCondition =
          verCondRaw === 'AVERIADO' ||
          verCondRaw === 'EN_REPARACION' ||
          verCondRaw === 'BAJA' ||
          verCondRaw === 'FALTANTE'
            ? verCondRaw
            : 'OPERATIVO';
        audit.equipmentChecks.push({
          assetId: targetId,
          assetCode: itemCode,
          assetName: itemName,
          serialNumber: unitOrSerial,
          previousCondition,
          verifiedCondition,
          presentOnSite,
          note: lineNote,
        });
      } else {
        audit.consumableChecks.push({
          itemId: targetId,
          itemCode,
          itemName,
          unit: unitOrSerial || 'unidad',
          expectedQuantity,
          countedQuantity,
          difference,
          applyAdjustment,
          note: lineNote,
        });
      }
    });
    const audits = Array.from(auditsMap.values());

    // 7. Warehouse Entries
    const entriesMap = new Map<string, WarehouseEntryRecord>();
    const entriesSheet = workbook.getWorksheet(EXCEL_SHEET_NAMES.ENTRIES);
    entriesSheet?.eachRow((row, rowNumber) => {
      if (rowNumber === 1) return;
      const folio = readCellString(row.getCell(1).value);
      if (!folio) return;
      const date = readCellString(row.getCell(2).value);
      const supplierOrSource = readCellString(row.getCell(3).value);
      const registeredBy = readCellString(row.getCell(4).value);
      const itemCode = readCellString(row.getCell(5).value);
      const itemName = readCellString(row.getCell(6).value);
      const unit = readCellString(row.getCell(7).value) || 'unidad';
      const quantity = Math.max(1, readCellNumber(row.getCell(8).value, 1));
      const notes = readCellString(row.getCell(9).value);
      const entryId = readCellString(row.getCell(10).value) || `ent-${folio}`;
      const itemId =
        readCellString(row.getCell(11).value) ||
        consumableByCode.get(itemCode.toLowerCase())?.id ||
        `item-${itemCode}`;
      const createdAt = readCellString(row.getCell(12).value) || `${date}T12:00:00.000Z`;

      let entry = entriesMap.get(folio);
      if (!entry) {
        entry = {
          id: entryId,
          folio,
          date,
          createdAt,
          supplierOrSource,
          registeredBy,
          consumableLines: [],
          notes,
        };
        entriesMap.set(folio, entry);
      }

      entry.consumableLines.push({
        itemId,
        itemCode,
        itemName,
        unit,
        quantity,
      });
    });
    const warehouseEntries = Array.from(entriesMap.values());

    // Rebuild branchStocks from deliveries and branch audits
    const branchStocksMap = new Map<string, BranchConsumableStock>();
    const getBsKey = (branchId: string, itemId: string) => `${branchId}::${itemId}`;

    for (const del of [...deliveries].reverse()) {
      for (const cLine of del.consumableLines) {
        const key = getBsKey(del.branchId, cLine.itemId);
        const existing = branchStocksMap.get(key) ?? {
          branchId: del.branchId,
          itemId: cLine.itemId,
          totalDelivered: 0,
          lastDeliveredQty: 0,
          lastDeliveryDate: null,
          lastAuditedQty: null,
          lastAuditDate: null,
        };
        existing.totalDelivered += cLine.quantity;
        existing.lastDeliveredQty = cLine.quantity;
        existing.lastDeliveryDate =
          !existing.lastDeliveryDate || del.date >= existing.lastDeliveryDate
            ? del.date
            : existing.lastDeliveryDate;
        branchStocksMap.set(key, existing);
      }
    }

    for (const aud of [...audits].reverse()) {
      if (aud.targetType !== 'BANCA' || !aud.branchId) continue;
      for (const cCheck of aud.consumableChecks) {
        const key = getBsKey(aud.branchId, cCheck.itemId);
        const existing = branchStocksMap.get(key) ?? {
          branchId: aud.branchId,
          itemId: cCheck.itemId,
          totalDelivered: 0,
          lastDeliveredQty: 0,
          lastDeliveryDate: null,
          lastAuditedQty: null,
          lastAuditDate: null,
        };
        existing.lastAuditedQty = cCheck.countedQuantity;
        existing.lastAuditDate =
          !existing.lastAuditDate || aud.date >= existing.lastAuditDate
            ? aud.date
            : existing.lastAuditDate;
        branchStocksMap.set(key, existing);
      }
    }

    return {
      version: 1,
      updatedAt,
      warehouse: {
        name: warehouseName,
        lastAuditDate: warehouseLastAuditDate,
        lastEntryDate: warehouseLastEntryDate,
        latitude: warehouseLatitude,
        longitude: warehouseLongitude,
      },
      branches,
      consumables,
      branchStocks: Array.from(branchStocksMap.values()),
      equipments,
      deliveries,
      warehouseEntries,
      audits,
    };
  }
}
