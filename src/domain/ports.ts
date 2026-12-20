import type {
  AuthUser,
  CloudInventoryRecord,
  SyncState,
} from './authEntities';
import type {
  AuditRecord,
  Branch,
  DeliveryRecord,
  InventorySnapshot,
} from './entities';
import type { GeoPoint } from './geo';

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

export interface SignUpInput {
  email: string;
  password: string;
  fullName: string;
}

export interface SignInInput {
  email: string;
  password: string;
}

export interface AuthSignUpResult {
  user: AuthUser | null;
  requiresEmailConfirmation: boolean;
}

export interface AuthPort {
  getCurrentUser(): Promise<AuthUser | null>;
  signUp(input: SignUpInput): Promise<AuthSignUpResult>;
  signIn(input: SignInInput): Promise<AuthUser>;
  signOut(): Promise<void>;
  onAuthStateChange(listener: (user: AuthUser | null) => void): () => void;
}

export interface SyncMetadataPort {
  loadSyncState(): SyncState;
  saveSyncState(state: SyncState): void;
}

export interface CloudInventoryPort {
  pullInventory(userId: string): Promise<CloudInventoryRecord | null>;
  pushInventory(userId: string, snapshot: InventorySnapshot): Promise<CloudInventoryRecord>;
}

export interface StreetRouteGeometry {
  coordinates: Array<[number, number]>;
  distanceKm: number;
  durationMinutes: number;
  isStreetLevel: boolean;
}

export interface StreetRoutingPort {
  fetchStreetRoute(waypoints: GeoPoint[]): Promise<StreetRouteGeometry>;
}
