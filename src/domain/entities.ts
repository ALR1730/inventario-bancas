export const DOMAIN_LIMITS = {
  MAX_CODE_LENGTH: 32,
  MAX_NAME_LENGTH: 120,
  MAX_CATEGORY_LENGTH: 60,
  MAX_UNIT_LENGTH: 30,
  MAX_ZONE_LENGTH: 80,
  MAX_ADDRESS_LENGTH: 200,
  MAX_PERSON_LENGTH: 100,
  MAX_PHONE_LENGTH: 30,
  MAX_BRAND_MODEL_LENGTH: 100,
  MAX_SERIAL_LENGTH: 80,
  MAX_NOTES_LENGTH: 500,
  MAX_QUANTITY: 1_000_000,
  MAX_BRANCH_BULK_LINES: 2_000,
  MAX_UPLOAD_BYTES: 15 * 1024 * 1024,
  MAX_ROUTE_STOPS: 100,
  MAX_WAYPOINTS_PER_GMAPS_URL: 9,
} as const;

export type DomainErrorCode =
  | 'VALIDATION_ERROR'
  | 'NOT_FOUND'
  | 'DUPLICATE_CODE'
  | 'INSUFFICIENT_STOCK'
  | 'INVALID_ASSET_STATE'
  | 'SECURITY_VIOLATION'
  | 'CORRUPT_WORKBOOK';

export class DomainError extends Error {
  public readonly code: DomainErrorCode;

  constructor(code: DomainErrorCode, message: string) {
    super(message);
    this.name = 'DomainError';
    this.code = code;
  }
}

export type EquipmentCondition = 'OPERATIVO' | 'AVERIADO' | 'EN_REPARACION' | 'BAJA';
export type AuditVerifiedCondition = EquipmentCondition | 'FALTANTE';
export type LocationType = 'ALMACEN' | 'BANCA';
export type EquipmentDeliveryAction = 'ENTREGA' | 'RETIRO_ALMACEN';

export interface Branch {
  id: string;
  code: string;
  name: string;
  zone: string;
  address: string;
  contactName: string;
  contactPhone: string;
  isActive: boolean;
  lastDeliveryDate: string | null;
  lastAuditDate: string | null;
  latitude?: number | null;
  longitude?: number | null;
  notes: string;
}

export interface ConsumableItem {
  id: string;
  code: string;
  name: string;
  category: string;
  unit: string;
  warehouseStock: number;
  minStock: number;
  totalDelivered: number;
  updatedAt: string;
}

export interface BranchConsumableStock {
  branchId: string;
  itemId: string;
  totalDelivered: number;
  lastDeliveredQty: number;
  lastDeliveryDate: string | null;
  lastAuditedQty: number | null;
  lastAuditDate: string | null;
}

export interface EquipmentAsset {
  id: string;
  assetCode: string;
  name: string;
  category: string;
  brandModel: string;
  serialNumber: string;
  condition: EquipmentCondition;
  locationType: LocationType;
  branchId: string | null;
  assignedDate: string | null;
  lastVerifiedDate: string | null;
  notes: string;
}

export interface DeliveryConsumableLine {
  itemId: string;
  itemCode: string;
  itemName: string;
  unit: string;
  quantity: number;
}

export interface DeliveryEquipmentLine {
  assetId: string;
  assetCode: string;
  assetName: string;
  serialNumber: string;
  action: EquipmentDeliveryAction;
  condition: EquipmentCondition;
}

export interface DeliveryRecord {
  id: string;
  folio: string;
  date: string;
  createdAt: string;
  branchId: string;
  branchCode: string;
  branchName: string;
  branchZone: string;
  deliveredBy: string;
  receivedBy: string;
  consumableLines: DeliveryConsumableLine[];
  equipmentLines: DeliveryEquipmentLine[];
  notes: string;
}

export interface WarehouseEntryLine {
  itemId: string;
  itemCode: string;
  itemName: string;
  unit: string;
  quantity: number;
}

export interface WarehouseEntryRecord {
  id: string;
  folio: string;
  date: string;
  createdAt: string;
  supplierOrSource: string;
  registeredBy: string;
  consumableLines: WarehouseEntryLine[];
  notes: string;
}

export interface AuditConsumableCheck {
  itemId: string;
  itemCode: string;
  itemName: string;
  unit: string;
  expectedQuantity: number;
  countedQuantity: number;
  difference: number;
  applyAdjustment: boolean;
  note: string;
}

export interface AuditEquipmentCheck {
  assetId: string;
  assetCode: string;
  assetName: string;
  serialNumber: string;
  previousCondition: EquipmentCondition;
  verifiedCondition: AuditVerifiedCondition;
  presentOnSite: boolean;
  note: string;
}

export interface AuditRecord {
  id: string;
  folio: string;
  date: string;
  createdAt: string;
  targetType: LocationType;
  branchId: string | null;
  branchCode: string | null;
  branchName: string | null;
  auditedBy: string;
  presentPerson: string;
  consumableChecks: AuditConsumableCheck[];
  equipmentChecks: AuditEquipmentCheck[];
  observations: string;
}

export interface WarehouseMetadata {
  name: string;
  lastAuditDate: string | null;
  lastEntryDate: string | null;
  latitude?: number | null;
  longitude?: number | null;
}

export interface InventorySnapshot {
  version: number;
  updatedAt: string;
  warehouse: WarehouseMetadata;
  branches: Branch[];
  consumables: ConsumableItem[];
  branchStocks: BranchConsumableStock[];
  equipments: EquipmentAsset[];
  deliveries: DeliveryRecord[];
  warehouseEntries: WarehouseEntryRecord[];
  audits: AuditRecord[];
}
