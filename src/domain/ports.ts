import type {
  AuditRecord,
  Branch,
  DeliveryRecord,
  InventorySnapshot,
} from './entities';

export interface InventoryRepositoryPort {
  load(): InventorySnapshot;
  save(snapshot: InventorySnapshot): void;
}

export interface FileUploadInput {
  fileName: string;
  mimeType?: string;
  sizeBytes: number;
  bytes: Uint8Array;
}

export interface FileSecurityValidatorPort {
  validateXlsxUpload(file: FileUploadInput): void;
}

export interface ExcelWorkbookPort {
  exportWorkbook(snapshot: InventorySnapshot): Promise<Uint8Array>;
  importWorkbook(bytes: Uint8Array): Promise<InventorySnapshot>;
}

export interface GeneralReportFilter {
  fromDate?: string;
  toDate?: string;
  zone?: string;
  title?: string;
}

export interface WordReportPort {
  generateDeliveryReport(delivery: DeliveryRecord, branch?: Branch): Promise<Uint8Array>;
  generateAuditReport(audit: AuditRecord, branch?: Branch): Promise<Uint8Array>;
  generateGeneralReport(
    snapshot: InventorySnapshot,
    filter?: GeneralReportFilter
  ): Promise<Uint8Array>;
}
