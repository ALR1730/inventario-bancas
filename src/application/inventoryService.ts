import {
  DOMAIN_LIMITS,
  DomainError,
  type AuditConsumableCheck,
  type AuditEquipmentCheck,
  type AuditRecord,
  type AuditVerifiedCondition,
  type Branch,
  type BranchConsumableStock,
  type ConsumableItem,
  type DeliveryConsumableLine,
  type DeliveryEquipmentLine,
  type DeliveryRecord,
  type EquipmentAsset,
  type EquipmentCondition,
  type EquipmentDeliveryAction,
  type InventorySnapshot,
  type LocationType,
  type WarehouseEntryLine,
  type WarehouseEntryRecord,
  type WarehouseMetadata,
} from '../domain/entities';
import {
  parseCoordinatesFromText,
  validateCoordinates,
  type GeoPoint,
} from '../domain/geo';
import type {
  ExcelWorkbookPort,
  FileSecurityValidatorPort,
  FileUploadInput,
  GeneralReportFilter,
  InventoryRepositoryPort,
  WordReportPort,
} from '../domain/ports';
import {
  validateBoundedText,
  validateIsoDate,
  validateNonNegativeInteger,
  validatePositiveInteger,
} from '../domain/validation';

export interface SearchBranchesQuery {
  query?: string;
  zone?: string;
  onlyNeverAudited?: boolean;
  onlyPendingAuditDays?: number;
  referenceDate?: string;
  includeInactive?: boolean;
}

export interface UpsertBranchInput {
  id?: string;
  code: string;
  name: string;
  zone: string;
  address?: string;
  contactName?: string;
  contactPhone?: string;
  isActive?: boolean;
  latitude?: number | null;
  longitude?: number | null;
  locationInput?: string;
  notes?: string;
}

export interface UpsertConsumableInput {
  id?: string;
  code: string;
  name: string;
  category: string;
  unit: string;
  warehouseStock: number;
  minStock: number;
}

export interface UpsertEquipmentInput {
  id?: string;
  assetCode: string;
  name: string;
  category: string;
  brandModel?: string;
  serialNumber: string;
  condition: EquipmentCondition;
  locationType?: LocationType;
  branchId?: string | null;
  assignedDate?: string | null;
  notes?: string;
}

export interface RegisterWarehouseEntryInput {
  date: string;
  supplierOrSource: string;
  registeredBy: string;
  consumableLines: Array<{
    itemId: string;
    quantity: number;
  }>;
  notes?: string;
}

export interface RegisterDeliveryInput {
  date: string;
  branchId: string;
  deliveredBy: string;
  receivedBy: string;
  consumableLines?: Array<{
    itemId: string;
    quantity: number;
  }>;
  equipmentLines?: Array<{
    assetId: string;
    action: EquipmentDeliveryAction;
    condition?: EquipmentCondition;
  }>;
  notes?: string;
}

export interface NewAuditConsumableInput {
  code?: string;
  name: string;
  category?: string;
  unit?: string;
  countedQuantity: number;
  minStock?: number;
  note?: string;
}

export interface NewAuditEquipmentInput {
  assetCode?: string;
  name: string;
  category?: string;
  brandModel?: string;
  serialNumber?: string;
  condition: EquipmentCondition;
  note?: string;
}

export interface RegisterAuditInput {
  date: string;
  targetType: LocationType;
  branchId?: string | null;
  auditedBy: string;
  presentPerson: string;
  consumableChecks?: Array<{
    itemId: string;
    countedQuantity: number;
    expectedQuantity?: number;
    applyAdjustment?: boolean;
    note?: string;
  }>;
  equipmentChecks?: Array<{
    assetId: string;
    verifiedCondition: AuditVerifiedCondition;
    presentOnSite: boolean;
    note?: string;
  }>;
  newConsumables?: NewAuditConsumableInput[];
  newEquipments?: NewAuditEquipmentInput[];
  observations?: string;
}

export interface InventoryKpiSummary {
  totalBranches: number;
  activeBranches: number;
  auditedBranchesCount: number;
  pendingAuditBranchesCount: number;
  totalConsumableTypes: number;
  lowStockConsumablesCount: number;
  totalEquipmentCount: number;
  equipmentInWarehouseCount: number;
  equipmentInBranchesCount: number;
  damagedEquipmentCount: number;
  totalDeliveries: number;
  totalAudits: number;
  lastWarehouseAuditDate: string | null;
}

export interface InventoryServiceDependencies {
  repository: InventoryRepositoryPort;
  excelWorkbook: ExcelWorkbookPort;
  wordReport: WordReportPort;
  fileValidator: FileSecurityValidatorPort;
}

const VALID_CONDITIONS = new Set<EquipmentCondition>([
  'OPERATIVO',
  'AVERIADO',
  'EN_REPARACION',
  'BAJA',
]);

const VALID_VERIFIED_CONDITIONS = new Set<AuditVerifiedCondition>([
  'OPERATIVO',
  'AVERIADO',
  'EN_REPARACION',
  'BAJA',
  'FALTANTE',
]);

const MS_PER_DAY = 86_400_000;

function todayIsoDate(): string {
  return new Date().toISOString().slice(0, 10);
}

function isoDateToUtcMs(isoDate: string): number {
  const [y, m, d] = isoDate.split('-').map(Number);
  return Date.UTC(y!, m! - 1, d!);
}

function maxIsoDate(current: string | null, candidate: string): string {
  if (!current) {
    return candidate;
  }
  return candidate >= current ? candidate : current;
}

function createEntityId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}-${Date.now().toString(36)}-${rand}`;
}

function createFolio(prefix: string, date: string, sequenceNumber: number): string {
  const compactDate = date.replaceAll('-', '');
  return `${prefix}-${compactDate}-${String(sequenceNumber).padStart(4, '0')}`;
}

function generateUniqueSequentialCode(
  prefix: string,
  padWidth: number,
  existingLowerCodes: Set<string>
): string {
  let seq = 1;
  while (true) {
    const candidate = `${prefix}-${String(seq).padStart(padWidth, '0')}`;
    if (!existingLowerCodes.has(candidate.toLowerCase())) {
      existingLowerCodes.add(candidate.toLowerCase());
      return candidate;
    }
    seq += 1;
  }
}

function findOrCreateBranchStock(
  branchStocks: BranchConsumableStock[],
  branchId: string,
  itemId: string
): BranchConsumableStock {
  let entry = branchStocks.find((bs) => bs.branchId === branchId && bs.itemId === itemId);
  if (!entry) {
    entry = {
      branchId,
      itemId,
      totalDelivered: 0,
      lastDeliveredQty: 0,
      lastDeliveryDate: null,
      lastAuditedQty: null,
      lastAuditDate: null,
    };
    branchStocks.push(entry);
  }
  return entry;
}

export class InventoryService {
  private readonly deps: InventoryServiceDependencies;

  constructor(deps: InventoryServiceDependencies) {
    this.deps = deps;
  }

  getSnapshot(): InventorySnapshot {
    return structuredClone(this.deps.repository.load());
  }

  replaceSnapshot(snapshot: InventorySnapshot): InventorySnapshot {
    const cloned = structuredClone(snapshot);
    cloned.updatedAt = new Date().toISOString();
    this.deps.repository.save(cloned);
    return structuredClone(cloned);
  }

  setWarehouseLocation(coords: GeoPoint | null): WarehouseMetadata {
    const snap = this.getSnapshot();
    if (coords === null) {
      snap.warehouse.latitude = null;
      snap.warehouse.longitude = null;
    } else {
      const valid = validateCoordinates(coords.latitude, coords.longitude);
      snap.warehouse.latitude = valid.latitude;
      snap.warehouse.longitude = valid.longitude;
    }
    snap.updatedAt = new Date().toISOString();
    this.deps.repository.save(snap);
    return structuredClone(snap.warehouse);
  }

  getKpiSummary(_referenceDate?: string): InventoryKpiSummary {
    const snap = this.deps.repository.load();
    const activeBranches = snap.branches.filter((b) => b.isActive);
    const auditedActive = activeBranches.filter((b) => b.lastAuditDate !== null);

    return {
      totalBranches: snap.branches.length,
      activeBranches: activeBranches.length,
      auditedBranchesCount: auditedActive.length,
      pendingAuditBranchesCount: activeBranches.length - auditedActive.length,
      totalConsumableTypes: snap.consumables.length,
      lowStockConsumablesCount: snap.consumables.filter((c) => c.warehouseStock <= c.minStock)
        .length,
      totalEquipmentCount: snap.equipments.length,
      equipmentInWarehouseCount: snap.equipments.filter((e) => e.locationType === 'ALMACEN').length,
      equipmentInBranchesCount: snap.equipments.filter((e) => e.locationType === 'BANCA').length,
      damagedEquipmentCount: snap.equipments.filter(
        (e) => e.condition === 'AVERIADO' || e.condition === 'EN_REPARACION'
      ).length,
      totalDeliveries: snap.deliveries.length,
      totalAudits: snap.audits.length,
      lastWarehouseAuditDate: snap.warehouse.lastAuditDate,
    };
  }

  searchBranches(filter?: SearchBranchesQuery): Branch[] {
    const snap = this.deps.repository.load();
    const includeInactive = filter?.includeInactive === true;
    const normalizedZone = filter?.zone?.trim().toLowerCase() ?? '';
    const normalizedQuery = filter?.query?.trim().toLowerCase() ?? '';
    const refIso = filter?.referenceDate
      ? validateIsoDate(filter.referenceDate, 'referenceDate')
      : todayIsoDate();
    const refMs = isoDateToUtcMs(refIso);

    return snap.branches.filter((branch) => {
      if (!includeInactive && !branch.isActive) {
        return false;
      }
      if (normalizedZone && branch.zone.toLowerCase() !== normalizedZone) {
        return false;
      }
      if (filter?.onlyNeverAudited && branch.lastAuditDate !== null) {
        return false;
      }
      if (filter?.onlyPendingAuditDays !== undefined) {
        const threshold = validateNonNegativeInteger(
          filter.onlyPendingAuditDays,
          'onlyPendingAuditDays'
        );
        if (branch.lastAuditDate !== null) {
          const daysElapsed = (refMs - isoDateToUtcMs(branch.lastAuditDate)) / MS_PER_DAY;
          if (daysElapsed <= threshold) {
            return false;
          }
        }
      }
      if (normalizedQuery) {
        const searchable = [
          branch.code,
          branch.name,
          branch.zone,
          branch.contactName,
          branch.address,
        ]
          .join(' ')
          .toLowerCase();
        if (!searchable.includes(normalizedQuery)) {
          return false;
        }
      }
      return true;
    });
  }

  upsertBranch(input: UpsertBranchInput): Branch {
    const snap = this.getSnapshot();
    const code = validateBoundedText(input.code, 'código de banca', DOMAIN_LIMITS.MAX_CODE_LENGTH);
    const name = validateBoundedText(input.name, 'nombre de banca', DOMAIN_LIMITS.MAX_NAME_LENGTH);
    const zone = validateBoundedText(input.zone, 'zona', DOMAIN_LIMITS.MAX_ZONE_LENGTH);
    const address = validateBoundedText(
      input.address ?? '',
      'dirección',
      DOMAIN_LIMITS.MAX_ADDRESS_LENGTH,
      false
    );
    const contactName = validateBoundedText(
      input.contactName ?? '',
      'encargado',
      DOMAIN_LIMITS.MAX_PERSON_LENGTH,
      false
    );
    const contactPhone = validateBoundedText(
      input.contactPhone ?? '',
      'teléfono',
      DOMAIN_LIMITS.MAX_PHONE_LENGTH,
      false
    );
    const notes = validateBoundedText(
      input.notes ?? '',
      'notas',
      DOMAIN_LIMITS.MAX_NOTES_LENGTH,
      false
    );

    let resolvedLatitude: number | null | undefined;
    let resolvedLongitude: number | null | undefined;

    if (input.locationInput !== undefined && input.locationInput.trim().length > 0) {
      const parsed = parseCoordinatesFromText(input.locationInput);
      if (!parsed) {
        throw new DomainError(
          'VALIDATION_ERROR',
          'No se pudieron extraer coordenadas válidas del enlace o texto ingresado.'
        );
      }
      resolvedLatitude = parsed.latitude;
      resolvedLongitude = parsed.longitude;
    } else if (input.latitude !== undefined || input.longitude !== undefined) {
      if (input.latitude === null && input.longitude === null) {
        resolvedLatitude = null;
        resolvedLongitude = null;
      } else if (typeof input.latitude === 'number' && typeof input.longitude === 'number') {
        const valid = validateCoordinates(input.latitude, input.longitude);
        resolvedLatitude = valid.latitude;
        resolvedLongitude = valid.longitude;
      } else {
        throw new DomainError(
          'VALIDATION_ERROR',
          'Debes proporcionar tanto latitud como longitud válidas.'
        );
      }
    }

    const duplicate = snap.branches.find(
      (b) => b.code.toLowerCase() === code.toLowerCase() && b.id !== input.id
    );
    if (duplicate) {
      throw new DomainError('DUPLICATE_CODE', `Ya existe una banca con el código ${code}.`);
    }

    let target: Branch;
    if (input.id) {
      const existing = snap.branches.find((b) => b.id === input.id);
      if (!existing) {
        throw new DomainError('NOT_FOUND', 'La banca especificada no existe.');
      }
      existing.code = code;
      existing.name = name;
      existing.zone = zone;
      existing.address = address;
      existing.contactName = contactName;
      existing.contactPhone = contactPhone;
      existing.isActive = input.isActive ?? existing.isActive;
      if (resolvedLatitude !== undefined) {
        existing.latitude = resolvedLatitude;
        existing.longitude = resolvedLongitude ?? null;
      }
      existing.notes = notes;
      target = existing;
    } else {
      target = {
        id: createEntityId('branch'),
        code,
        name,
        zone,
        address,
        contactName,
        contactPhone,
        isActive: input.isActive ?? true,
        lastDeliveryDate: null,
        lastAuditDate: null,
        latitude: resolvedLatitude ?? null,
        longitude: resolvedLongitude ?? null,
        notes,
      };
      snap.branches.push(target);
    }

    snap.updatedAt = new Date().toISOString();
    this.deps.repository.save(snap);
    return structuredClone(target);
  }

  bulkImportBranchesFromText(rawText: string): { added: number; updated: number } {
    if (typeof rawText !== 'string') {
      throw new DomainError('VALIDATION_ERROR', 'El texto de importación es inválido.');
    }
    const nonEmptyLines = rawText
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line.length > 0);

    if (nonEmptyLines.length === 0) {
      throw new DomainError('VALIDATION_ERROR', 'No se encontraron líneas con datos de bancas.');
    }

    if (nonEmptyLines.length > DOMAIN_LIMITS.MAX_BRANCH_BULK_LINES) {
      throw new DomainError(
        'VALIDATION_ERROR',
        `La importación masiva supera el límite de ${DOMAIN_LIMITS.MAX_BRANCH_BULK_LINES} líneas.`
      );
    }

    const snap = this.getSnapshot();
    let added = 0;
    let updated = 0;

    for (const line of nonEmptyLines) {
      const delimiter = line.includes('|') ? '|' : line.includes('\t') ? '\t' : ';';
      const parts = line.split(delimiter).map((p) => p.trim());
      const firstTokenLower = (parts[0] ?? '').toLowerCase();
      if (firstTokenLower === 'codigo' || firstTokenLower === 'código') {
        continue;
      }

      const code = validateBoundedText(
        parts[0] ?? '',
        'código de banca',
        DOMAIN_LIMITS.MAX_CODE_LENGTH
      );
      const name = validateBoundedText(
        parts[1] || `Banca ${code}`,
        'nombre de banca',
        DOMAIN_LIMITS.MAX_NAME_LENGTH
      );
      const zone = validateBoundedText(
        parts[2] || 'Zona General',
        'zona',
        DOMAIN_LIMITS.MAX_ZONE_LENGTH
      );
      const address = validateBoundedText(
        parts[3] ?? '',
        'dirección',
        DOMAIN_LIMITS.MAX_ADDRESS_LENGTH,
        false
      );
      const contactName = validateBoundedText(
        parts[4] ?? '',
        'encargado',
        DOMAIN_LIMITS.MAX_PERSON_LENGTH,
        false
      );
      const contactPhone = validateBoundedText(
        parts[5] ?? '',
        'teléfono',
        DOMAIN_LIMITS.MAX_PHONE_LENGTH,
        false
      );

      let bulkLat: number | null = null;
      let bulkLng: number | null = null;
      const col7 = parts[6]?.trim() ?? '';
      const col8 = parts[7]?.trim() ?? '';
      if (col7 && col8) {
        const valid = validateCoordinates(Number(col7), Number(col8));
        bulkLat = valid.latitude;
        bulkLng = valid.longitude;
      } else if (col7) {
        const parsed = parseCoordinatesFromText(col7);
        if (parsed) {
          bulkLat = parsed.latitude;
          bulkLng = parsed.longitude;
        }
      }

      const existing = snap.branches.find((b) => b.code.toLowerCase() === code.toLowerCase());
      if (existing) {
        existing.name = name;
        existing.zone = zone;
        if (address) existing.address = address;
        if (contactName) existing.contactName = contactName;
        if (contactPhone) existing.contactPhone = contactPhone;
        if (bulkLat !== null && bulkLng !== null) {
          existing.latitude = bulkLat;
          existing.longitude = bulkLng;
        }
        existing.isActive = true;
        updated += 1;
      } else {
        snap.branches.push({
          id: createEntityId('branch'),
          code,
          name,
          zone,
          address,
          contactName,
          contactPhone,
          isActive: true,
          lastDeliveryDate: null,
          lastAuditDate: null,
          latitude: bulkLat,
          longitude: bulkLng,
          notes: '',
        });
        added += 1;
      }
    }

    snap.updatedAt = new Date().toISOString();
    this.deps.repository.save(snap);
    return { added, updated };
  }

  upsertConsumable(input: UpsertConsumableInput): ConsumableItem {
    const snap = this.getSnapshot();
    const code = validateBoundedText(
      input.code,
      'código de artículo',
      DOMAIN_LIMITS.MAX_CODE_LENGTH
    );
    const name = validateBoundedText(
      input.name,
      'nombre de artículo',
      DOMAIN_LIMITS.MAX_NAME_LENGTH
    );
    const category = validateBoundedText(
      input.category,
      'categoría',
      DOMAIN_LIMITS.MAX_CATEGORY_LENGTH
    );
    const unit = validateBoundedText(input.unit, 'unidad', DOMAIN_LIMITS.MAX_UNIT_LENGTH);
    const warehouseStock = validateNonNegativeInteger(input.warehouseStock, 'stock en almacén');
    const minStock = validateNonNegativeInteger(input.minStock, 'stock mínimo');

    const duplicate = snap.consumables.find(
      (c) => c.code.toLowerCase() === code.toLowerCase() && c.id !== input.id
    );
    if (duplicate) {
      throw new DomainError('DUPLICATE_CODE', `Ya existe un consumible con el código ${code}.`);
    }

    const now = new Date().toISOString();
    let target: ConsumableItem;

    if (input.id) {
      const existing = snap.consumables.find((c) => c.id === input.id);
      if (!existing) {
        throw new DomainError('NOT_FOUND', 'El consumible especificado no existe.');
      }
      existing.code = code;
      existing.name = name;
      existing.category = category;
      existing.unit = unit;
      existing.warehouseStock = warehouseStock;
      existing.minStock = minStock;
      existing.updatedAt = now;
      target = existing;
    } else {
      target = {
        id: createEntityId('item'),
        code,
        name,
        category,
        unit,
        warehouseStock,
        minStock,
        totalDelivered: 0,
        updatedAt: now,
      };
      snap.consumables.push(target);
    }

    snap.updatedAt = now;
    this.deps.repository.save(snap);
    return structuredClone(target);
  }

  upsertEquipment(input: UpsertEquipmentInput): EquipmentAsset {
    const snap = this.getSnapshot();
    const assetCode = validateBoundedText(
      input.assetCode,
      'código de equipo',
      DOMAIN_LIMITS.MAX_CODE_LENGTH
    );
    const name = validateBoundedText(input.name, 'nombre de equipo', DOMAIN_LIMITS.MAX_NAME_LENGTH);
    const category = validateBoundedText(
      input.category,
      'categoría de equipo',
      DOMAIN_LIMITS.MAX_CATEGORY_LENGTH
    );
    const brandModel = validateBoundedText(
      input.brandModel ?? '',
      'marca/modelo',
      DOMAIN_LIMITS.MAX_BRAND_MODEL_LENGTH,
      false
    );
    const serialNumber = validateBoundedText(
      input.serialNumber,
      'serial',
      DOMAIN_LIMITS.MAX_SERIAL_LENGTH
    );
    const notes = validateBoundedText(
      input.notes ?? '',
      'notas',
      DOMAIN_LIMITS.MAX_NOTES_LENGTH,
      false
    );

    if (!VALID_CONDITIONS.has(input.condition)) {
      throw new DomainError('VALIDATION_ERROR', 'Condición de equipo inválida.');
    }

    const dupCode = snap.equipments.find(
      (e) => e.assetCode.toLowerCase() === assetCode.toLowerCase() && e.id !== input.id
    );
    if (dupCode) {
      throw new DomainError('DUPLICATE_CODE', `Ya existe un equipo con código ${assetCode}.`);
    }

    const dupSerial = snap.equipments.find(
      (e) => e.serialNumber.toLowerCase() === serialNumber.toLowerCase() && e.id !== input.id
    );
    if (dupSerial) {
      throw new DomainError('DUPLICATE_CODE', `Ya existe un equipo con serial ${serialNumber}.`);
    }

    const locationType: LocationType = input.locationType ?? 'ALMACEN';
    let branchId: string | null = null;
    let assignedDate: string | null = null;

    if (locationType === 'BANCA') {
      if (!input.branchId) {
        throw new DomainError('VALIDATION_ERROR', 'Debe indicar la banca asignada al equipo.');
      }
      const branch = snap.branches.find((b) => b.id === input.branchId);
      if (!branch) {
        throw new DomainError('NOT_FOUND', 'La banca asignada al equipo no existe.');
      }
      branchId = branch.id;
      assignedDate = input.assignedDate
        ? validateIsoDate(input.assignedDate, 'fecha de asignación')
        : todayIsoDate();
    }

    let target: EquipmentAsset;
    if (input.id) {
      const existing = snap.equipments.find((e) => e.id === input.id);
      if (!existing) {
        throw new DomainError('NOT_FOUND', 'El equipo especificado no existe.');
      }
      existing.assetCode = assetCode;
      existing.name = name;
      existing.category = category;
      existing.brandModel = brandModel;
      existing.serialNumber = serialNumber;
      existing.condition = input.condition;
      existing.locationType = locationType;
      existing.branchId = branchId;
      existing.assignedDate = assignedDate;
      existing.notes = notes;
      target = existing;
    } else {
      target = {
        id: createEntityId('asset'),
        assetCode,
        name,
        category,
        brandModel,
        serialNumber,
        condition: input.condition,
        locationType,
        branchId,
        assignedDate,
        lastVerifiedDate: null,
        notes,
      };
      snap.equipments.push(target);
    }

    snap.updatedAt = new Date().toISOString();
    this.deps.repository.save(snap);
    return structuredClone(target);
  }

  registerWarehouseEntry(input: RegisterWarehouseEntryInput): WarehouseEntryRecord {
    const snap = this.getSnapshot();
    const date = validateIsoDate(input.date, 'fecha de entrada');
    const supplierOrSource = validateBoundedText(
      input.supplierOrSource,
      'suplidor u origen',
      DOMAIN_LIMITS.MAX_NAME_LENGTH
    );
    const registeredBy = validateBoundedText(
      input.registeredBy,
      'registrado por',
      DOMAIN_LIMITS.MAX_PERSON_LENGTH
    );
    const notes = validateBoundedText(
      input.notes ?? '',
      'notas',
      DOMAIN_LIMITS.MAX_NOTES_LENGTH,
      false
    );

    if (!Array.isArray(input.consumableLines) || input.consumableLines.length === 0) {
      throw new DomainError(
        'VALIDATION_ERROR',
        'Debe incluir al menos un artículo en la entrada de almacén.'
      );
    }

    const now = new Date().toISOString();
    const lines: WarehouseEntryLine[] = [];

    for (const rawLine of input.consumableLines) {
      const qty = validatePositiveInteger(rawLine.quantity, 'cantidad de entrada');
      const item = snap.consumables.find((c) => c.id === rawLine.itemId);
      if (!item) {
        throw new DomainError('NOT_FOUND', `Consumible ${rawLine.itemId} no encontrado.`);
      }
      item.warehouseStock = validateNonNegativeInteger(
        item.warehouseStock + qty,
        'nuevo stock almacén'
      );
      item.updatedAt = now;
      lines.push({
        itemId: item.id,
        itemCode: item.code,
        itemName: item.name,
        unit: item.unit,
        quantity: qty,
      });
    }

    const record: WarehouseEntryRecord = {
      id: createEntityId('entry'),
      folio: createFolio('ING', date, snap.warehouseEntries.length + 1),
      date,
      createdAt: now,
      supplierOrSource,
      registeredBy,
      consumableLines: lines,
      notes,
    };

    snap.warehouseEntries.unshift(record);
    snap.warehouse.lastEntryDate = maxIsoDate(snap.warehouse.lastEntryDate, date);
    snap.updatedAt = now;
    this.deps.repository.save(snap);
    return structuredClone(record);
  }

  registerDelivery(input: RegisterDeliveryInput): DeliveryRecord {
    const snap = this.getSnapshot();
    const date = validateIsoDate(input.date, 'fecha de entrega');
    const deliveredBy = validateBoundedText(
      input.deliveredBy,
      'entregado por',
      DOMAIN_LIMITS.MAX_PERSON_LENGTH
    );
    const receivedBy = validateBoundedText(
      input.receivedBy,
      'recibido por',
      DOMAIN_LIMITS.MAX_PERSON_LENGTH
    );
    const notes = validateBoundedText(
      input.notes ?? '',
      'observaciones',
      DOMAIN_LIMITS.MAX_NOTES_LENGTH,
      false
    );

    const branch = snap.branches.find((b) => b.id === input.branchId);
    if (!branch) {
      throw new DomainError('NOT_FOUND', 'La banca destino no existe.');
    }

    const rawConsumables = input.consumableLines ?? [];
    const rawEquipments = input.equipmentLines ?? [];

    if (rawConsumables.length === 0 && rawEquipments.length === 0) {
      throw new DomainError(
        'VALIDATION_ERROR',
        'Debe incluir al menos un consumible o un equipo en la entrega.'
      );
    }

    const now = new Date().toISOString();
    const consumableLines: DeliveryConsumableLine[] = [];
    const equipmentLines: DeliveryEquipmentLine[] = [];

    for (const rawLine of rawConsumables) {
      const qty = validatePositiveInteger(rawLine.quantity, 'cantidad a entregar');
      const item = snap.consumables.find((c) => c.id === rawLine.itemId);
      if (!item) {
        throw new DomainError('NOT_FOUND', `El consumible ${rawLine.itemId} no existe.`);
      }
      if (item.warehouseStock < qty) {
        throw new DomainError(
          'INSUFFICIENT_STOCK',
          `Stock insuficiente para ${item.name} (disponible: ${item.warehouseStock}, solicitado: ${qty}).`
        );
      }

      item.warehouseStock -= qty;
      item.totalDelivered += qty;
      item.updatedAt = now;

      const branchStock = findOrCreateBranchStock(snap.branchStocks, branch.id, item.id);
      branchStock.totalDelivered += qty;
      branchStock.lastDeliveredQty = qty;
      branchStock.lastDeliveryDate = maxIsoDate(branchStock.lastDeliveryDate, date);

      consumableLines.push({
        itemId: item.id,
        itemCode: item.code,
        itemName: item.name,
        unit: item.unit,
        quantity: qty,
      });
    }

    const seenAssets = new Set<string>();
    for (const rawEq of rawEquipments) {
      if (seenAssets.has(rawEq.assetId)) {
        throw new DomainError('VALIDATION_ERROR', 'Equipo repetido en la misma entrega.');
      }
      seenAssets.add(rawEq.assetId);

      const asset = snap.equipments.find((e) => e.id === rawEq.assetId);
      if (!asset) {
        throw new DomainError('NOT_FOUND', `El equipo ${rawEq.assetId} no existe.`);
      }

      if (rawEq.condition !== undefined && !VALID_CONDITIONS.has(rawEq.condition)) {
        throw new DomainError('VALIDATION_ERROR', 'Condición de equipo inválida.');
      }

      if (rawEq.action === 'ENTREGA') {
        if (asset.locationType !== 'ALMACEN' || asset.condition === 'BAJA') {
          throw new DomainError(
            'INVALID_ASSET_STATE',
            `El equipo ${asset.assetCode} no está disponible en almacén para entrega.`
          );
        }
        asset.locationType = 'BANCA';
        asset.branchId = branch.id;
        asset.assignedDate = date;
        if (rawEq.condition) {
          asset.condition = rawEq.condition;
        }
      } else if (rawEq.action === 'RETIRO_ALMACEN') {
        if (asset.locationType !== 'BANCA' || asset.branchId !== branch.id) {
          throw new DomainError(
            'INVALID_ASSET_STATE',
            `El equipo ${asset.assetCode} no está asignado a la banca ${branch.code} para retiro.`
          );
        }
        asset.locationType = 'ALMACEN';
        asset.branchId = null;
        if (rawEq.condition) {
          asset.condition = rawEq.condition;
        }
      } else {
        throw new DomainError('VALIDATION_ERROR', 'Acción de equipo inválida.');
      }

      equipmentLines.push({
        assetId: asset.id,
        assetCode: asset.assetCode,
        assetName: asset.name,
        serialNumber: asset.serialNumber,
        action: rawEq.action,
        condition: asset.condition,
      });
    }

    branch.lastDeliveryDate = maxIsoDate(branch.lastDeliveryDate, date);

    const record: DeliveryRecord = {
      id: createEntityId('del'),
      folio: createFolio('ENT', date, snap.deliveries.length + 1),
      date,
      createdAt: now,
      branchId: branch.id,
      branchCode: branch.code,
      branchName: branch.name,
      branchZone: branch.zone,
      deliveredBy,
      receivedBy,
      consumableLines,
      equipmentLines,
      notes,
    };

    snap.deliveries.unshift(record);
    snap.updatedAt = now;
    this.deps.repository.save(snap);
    return structuredClone(record);
  }

  registerAudit(input: RegisterAuditInput): AuditRecord {
    const snap = this.getSnapshot();
    const date = validateIsoDate(input.date, 'fecha de levantamiento');
    const auditedBy = validateBoundedText(
      input.auditedBy,
      'realizado por',
      DOMAIN_LIMITS.MAX_PERSON_LENGTH
    );
    const presentPerson = validateBoundedText(
      input.presentPerson,
      'persona presente',
      DOMAIN_LIMITS.MAX_PERSON_LENGTH
    );
    const observations = validateBoundedText(
      input.observations ?? '',
      'observaciones',
      DOMAIN_LIMITS.MAX_NOTES_LENGTH,
      false
    );

    if (input.targetType !== 'BANCA' && input.targetType !== 'ALMACEN') {
      throw new DomainError('VALIDATION_ERROR', 'Tipo de ubicación inválido para levantamiento.');
    }

    let branch: Branch | null = null;
    if (input.targetType === 'BANCA') {
      if (!input.branchId) {
        throw new DomainError('VALIDATION_ERROR', 'Debe seleccionar la banca del levantamiento.');
      }
      branch = snap.branches.find((b) => b.id === input.branchId) ?? null;
      if (!branch) {
        throw new DomainError('NOT_FOUND', 'La banca seleccionada para levantamiento no existe.');
      }
    }

    const rawConsumableChecks = input.consumableChecks ?? [];
    const rawEquipmentChecks = input.equipmentChecks ?? [];
    const rawNewConsumables = input.newConsumables ?? [];
    const rawNewEquipments = input.newEquipments ?? [];

    if (
      rawConsumableChecks.length === 0 &&
      rawEquipmentChecks.length === 0 &&
      rawNewConsumables.length === 0 &&
      rawNewEquipments.length === 0
    ) {
      throw new DomainError(
        'VALIDATION_ERROR',
        'Debe registrar al menos una verificación de mercancía o de equipo en el levantamiento.'
      );
    }

    const now = new Date().toISOString();
    const consumableChecks: AuditConsumableCheck[] = [];
    const equipmentChecks: AuditEquipmentCheck[] = [];

    for (const rawCheck of rawConsumableChecks) {
      const item = snap.consumables.find((c) => c.id === rawCheck.itemId);
      if (!item) {
        throw new DomainError('NOT_FOUND', `El consumible ${rawCheck.itemId} no existe.`);
      }

      const countedQuantity = validateNonNegativeInteger(
        rawCheck.countedQuantity,
        'cantidad contada'
      );
      const note = validateBoundedText(
        rawCheck.note ?? '',
        'nota de conteo',
        DOMAIN_LIMITS.MAX_NOTES_LENGTH,
        false
      );

      let expectedQuantity: number;
      if (rawCheck.expectedQuantity !== undefined) {
        expectedQuantity = validateNonNegativeInteger(
          rawCheck.expectedQuantity,
          'cantidad esperada'
        );
      } else if (input.targetType === 'ALMACEN') {
        expectedQuantity = item.warehouseStock;
      } else {
        const bs = snap.branchStocks.find(
          (entry) => entry.branchId === branch!.id && entry.itemId === item.id
        );
        expectedQuantity = bs?.lastAuditedQty ?? bs?.lastDeliveredQty ?? 0;
      }

      const difference = countedQuantity - expectedQuantity;
      const applyAdjustment =
        input.targetType === 'ALMACEN' && Boolean(rawCheck.applyAdjustment);

      if (applyAdjustment) {
        item.warehouseStock = countedQuantity;
        item.updatedAt = now;
      }

      if (input.targetType === 'BANCA' && branch) {
        const branchStock = findOrCreateBranchStock(snap.branchStocks, branch.id, item.id);
        branchStock.lastAuditedQty = countedQuantity;
        branchStock.lastAuditDate = maxIsoDate(branchStock.lastAuditDate, date);
      }

      consumableChecks.push({
        itemId: item.id,
        itemCode: item.code,
        itemName: item.name,
        unit: item.unit,
        expectedQuantity,
        countedQuantity,
        difference,
        applyAdjustment,
        note,
      });
    }

    for (const rawEq of rawEquipmentChecks) {
      const asset = snap.equipments.find((e) => e.id === rawEq.assetId);
      if (!asset) {
        throw new DomainError('NOT_FOUND', `El equipo ${rawEq.assetId} no existe.`);
      }
      if (!VALID_VERIFIED_CONDITIONS.has(rawEq.verifiedCondition)) {
        throw new DomainError('VALIDATION_ERROR', 'Condición verificada de equipo inválida.');
      }
      const note = validateBoundedText(
        rawEq.note ?? '',
        'nota de equipo',
        DOMAIN_LIMITS.MAX_NOTES_LENGTH,
        false
      );

      const previousCondition = asset.condition;
      if (rawEq.verifiedCondition !== 'FALTANTE') {
        asset.condition = rawEq.verifiedCondition;
      }
      asset.lastVerifiedDate = maxIsoDate(asset.lastVerifiedDate, date);

      equipmentChecks.push({
        assetId: asset.id,
        assetCode: asset.assetCode,
        assetName: asset.name,
        serialNumber: asset.serialNumber,
        previousCondition,
        verifiedCondition: rawEq.verifiedCondition,
        presentOnSite: Boolean(rawEq.presentOnSite),
        note,
      });
    }

    this.processNewAuditConsumables(
      snap,
      rawNewConsumables,
      input.targetType,
      branch,
      date,
      now,
      consumableChecks
    );
    this.processNewAuditEquipments(
      snap,
      rawNewEquipments,
      input.targetType,
      branch,
      date,
      equipmentChecks
    );

    if (input.targetType === 'BANCA' && branch) {
      branch.lastAuditDate = maxIsoDate(branch.lastAuditDate, date);
    } else {
      snap.warehouse.lastAuditDate = maxIsoDate(snap.warehouse.lastAuditDate, date);
    }

    const record: AuditRecord = {
      id: createEntityId('aud'),
      folio: createFolio('LEV', date, snap.audits.length + 1),
      date,
      createdAt: now,
      targetType: input.targetType,
      branchId: branch ? branch.id : null,
      branchCode: branch ? branch.code : null,
      branchName: branch ? branch.name : null,
      auditedBy,
      presentPerson,
      consumableChecks,
      equipmentChecks,
      observations,
    };

    snap.audits.unshift(record);
    snap.updatedAt = now;
    this.deps.repository.save(snap);
    return structuredClone(record);
  }

  async exportToExcel(): Promise<Uint8Array> {
    return this.deps.excelWorkbook.exportWorkbook(this.getSnapshot());
  }

  async importFromExcel(upload: FileUploadInput): Promise<InventorySnapshot> {
    this.deps.fileValidator.validateXlsxUpload(upload);
    const imported = await this.deps.excelWorkbook.importWorkbook(upload.bytes);
    return this.replaceSnapshot(imported);
  }

  async generateDeliveryWord(deliveryId: string): Promise<Uint8Array> {
    const snap = this.deps.repository.load();
    const delivery = snap.deliveries.find((d) => d.id === deliveryId);
    if (!delivery) {
      throw new DomainError('NOT_FOUND', 'El registro de entrega solicitado no existe.');
    }
    const branch = snap.branches.find((b) => b.id === delivery.branchId);
    return this.deps.wordReport.generateDeliveryReport(structuredClone(delivery), branch);
  }

  async generateAuditWord(auditId: string): Promise<Uint8Array> {
    const snap = this.deps.repository.load();
    const audit = snap.audits.find((a) => a.id === auditId);
    if (!audit) {
      throw new DomainError('NOT_FOUND', 'El acta de levantamiento solicitada no existe.');
    }
    const branch = audit.branchId
      ? snap.branches.find((b) => b.id === audit.branchId)
      : undefined;
    return this.deps.wordReport.generateAuditReport(structuredClone(audit), branch);
  }

  async generateGeneralWord(filter?: GeneralReportFilter): Promise<Uint8Array> {
    return this.deps.wordReport.generateGeneralReport(this.getSnapshot(), filter);
  }

  private processNewAuditConsumables(
    snap: InventorySnapshot,
    rawItems: NewAuditConsumableInput[],
    targetType: LocationType,
    branch: Branch | null,
    date: string,
    now: string,
    consumableChecks: AuditConsumableCheck[]
  ): void {
    if (rawItems.length === 0) return;

    const usedCodes = new Set(snap.consumables.map((c) => c.code.toLowerCase()));

    for (const rawItem of rawItems) {
      const name = validateBoundedText(
        rawItem.name,
        'nombre del consumible',
        DOMAIN_LIMITS.MAX_NAME_LENGTH
      );
      const category = validateBoundedText(
        rawItem.category?.trim() ? rawItem.category : 'General',
        'categoría',
        DOMAIN_LIMITS.MAX_CATEGORY_LENGTH
      );
      const unit = validateBoundedText(
        rawItem.unit?.trim() ? rawItem.unit : 'unidad',
        'unidad',
        DOMAIN_LIMITS.MAX_UNIT_LENGTH
      );
      const countedQuantity = validateNonNegativeInteger(
        rawItem.countedQuantity,
        'cantidad contada'
      );
      const minStock = validateNonNegativeInteger(rawItem.minStock ?? 0, 'stock mínimo');
      const note = validateBoundedText(
        rawItem.note ?? '',
        'nota del consumible',
        DOMAIN_LIMITS.MAX_NOTES_LENGTH,
        false
      );

      let code: string;
      if (rawItem.code !== undefined && rawItem.code.trim().length > 0) {
        code = validateBoundedText(rawItem.code, 'código de artículo', DOMAIN_LIMITS.MAX_CODE_LENGTH);
        if (usedCodes.has(code.toLowerCase())) {
          throw new DomainError(
            'DUPLICATE_CODE',
            `Ya existe un consumible con el código ${code}.`
          );
        }
        usedCodes.add(code.toLowerCase());
      } else {
        code = generateUniqueSequentialCode('CON', 3, usedCodes);
      }

      const created: ConsumableItem = {
        id: createEntityId('item'),
        code,
        name,
        category,
        unit,
        warehouseStock: targetType === 'ALMACEN' ? countedQuantity : 0,
        minStock,
        totalDelivered: 0,
        updatedAt: now,
      };
      snap.consumables.push(created);

      if (targetType === 'BANCA' && branch) {
        const branchStock = findOrCreateBranchStock(snap.branchStocks, branch.id, created.id);
        branchStock.lastAuditedQty = countedQuantity;
        branchStock.lastAuditDate = maxIsoDate(branchStock.lastAuditDate, date);
      }

      consumableChecks.push({
        itemId: created.id,
        itemCode: created.code,
        itemName: created.name,
        unit: created.unit,
        expectedQuantity: 0,
        countedQuantity,
        difference: countedQuantity,
        applyAdjustment: targetType === 'ALMACEN',
        note: note || 'Artículo nuevo registrado en levantamiento',
      });
    }
  }

  private processNewAuditEquipments(
    snap: InventorySnapshot,
    rawItems: NewAuditEquipmentInput[],
    targetType: LocationType,
    branch: Branch | null,
    date: string,
    equipmentChecks: AuditEquipmentCheck[]
  ): void {
    if (rawItems.length === 0) return;

    const usedCodes = new Set(snap.equipments.map((e) => e.assetCode.toLowerCase()));
    const usedSerials = new Set(snap.equipments.map((e) => e.serialNumber.toLowerCase()));

    for (const rawEq of rawItems) {
      const name = validateBoundedText(
        rawEq.name,
        'nombre del equipo',
        DOMAIN_LIMITS.MAX_NAME_LENGTH
      );
      if (!VALID_CONDITIONS.has(rawEq.condition)) {
        throw new DomainError('VALIDATION_ERROR', 'Condición de equipo inválida.');
      }
      const category = validateBoundedText(
        rawEq.category?.trim() ? rawEq.category : 'Equipos',
        'categoría de equipo',
        DOMAIN_LIMITS.MAX_CATEGORY_LENGTH
      );
      const brandModel = validateBoundedText(
        rawEq.brandModel ?? '',
        'marca/modelo',
        DOMAIN_LIMITS.MAX_BRAND_MODEL_LENGTH,
        false
      );
      const note = validateBoundedText(
        rawEq.note ?? '',
        'nota de equipo',
        DOMAIN_LIMITS.MAX_NOTES_LENGTH,
        false
      );

      let assetCode: string;
      if (rawEq.assetCode !== undefined && rawEq.assetCode.trim().length > 0) {
        assetCode = validateBoundedText(
          rawEq.assetCode,
          'código de equipo',
          DOMAIN_LIMITS.MAX_CODE_LENGTH
        );
        if (usedCodes.has(assetCode.toLowerCase())) {
          throw new DomainError(
            'DUPLICATE_CODE',
            `Ya existe un equipo con código ${assetCode}.`
          );
        }
        usedCodes.add(assetCode.toLowerCase());
      } else {
        assetCode = generateUniqueSequentialCode('EQ', 4, usedCodes);
      }

      let serialNumber: string;
      if (rawEq.serialNumber !== undefined && rawEq.serialNumber.trim().length > 0) {
        serialNumber = validateBoundedText(
          rawEq.serialNumber,
          'serial',
          DOMAIN_LIMITS.MAX_SERIAL_LENGTH
        );
        if (usedSerials.has(serialNumber.toLowerCase())) {
          throw new DomainError(
            'DUPLICATE_CODE',
            `Ya existe un equipo con serial ${serialNumber}.`
          );
        }
        usedSerials.add(serialNumber.toLowerCase());
      } else {
        serialNumber = `S/N-${assetCode}`;
        while (usedSerials.has(serialNumber.toLowerCase())) {
          const nextCode = generateUniqueSequentialCode('EQ', 4, usedCodes);
          serialNumber = `S/N-${nextCode}`;
        }
        usedSerials.add(serialNumber.toLowerCase());
      }

      const created: EquipmentAsset = {
        id: createEntityId('asset'),
        assetCode,
        name,
        category,
        brandModel,
        serialNumber,
        condition: rawEq.condition,
        locationType: targetType,
        branchId: targetType === 'BANCA' && branch ? branch.id : null,
        assignedDate: targetType === 'BANCA' ? date : null,
        lastVerifiedDate: date,
        notes: note,
      };
      snap.equipments.push(created);

      equipmentChecks.push({
        assetId: created.id,
        assetCode: created.assetCode,
        assetName: created.name,
        serialNumber: created.serialNumber,
        previousCondition: created.condition,
        verifiedCondition: created.condition,
        presentOnSite: true,
        note: note || 'Equipo nuevo registrado en levantamiento',
      });
    }
  }
}
