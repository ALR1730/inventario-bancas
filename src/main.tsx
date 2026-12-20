import React from 'react';
import ReactDOM from 'react-dom/client';
import { AuthSyncService } from './application/authSyncService';
import { InventoryService } from './application/inventoryService';
import { RoutePlannerService } from './application/routePlannerService';
import './index.css';
import { ExcelJsWorkbookAdapter } from './infrastructure/excel/excelWorkbookAdapter';
import { OsrmRoutingAdapter } from './infrastructure/routing/osrmRoutingAdapter';
import { XlsxFileSecurityValidator } from './infrastructure/security/fileValidator';
import { LocalInventoryRepository } from './infrastructure/storage/localInventoryRepository';
import { LocalSyncMetadataRepository } from './infrastructure/storage/localSyncMetadataRepository';
import {
  getSupabaseClient,
  isSupabaseConfigured,
} from './infrastructure/supabase/supabaseClient';
import { SupabaseAuthAdapter } from './infrastructure/supabase/supabaseAuthAdapter';
import {
  createSupabaseTableGateway,
  SupabaseInventoryAdapter,
} from './infrastructure/supabase/supabaseInventoryAdapter';
import { DocxReportAdapter } from './infrastructure/word/docxReportAdapter';
import { App } from './presentation/App';

const repository = new LocalInventoryRepository();

const inventoryService = new InventoryService({
  repository,
  excelWorkbook: new ExcelJsWorkbookAdapter(),
  wordReport: new DocxReportAdapter(),
  fileValidator: new XlsxFileSecurityValidator(),
});

const routePlanner = new RoutePlannerService(new OsrmRoutingAdapter());

let authSync: AuthSyncService | null = null;

if (isSupabaseConfigured()) {
  const client = getSupabaseClient();
  authSync = new AuthSyncService({
    auth: new SupabaseAuthAdapter(client),
    cloudInventory: new SupabaseInventoryAdapter(createSupabaseTableGateway(client)),
    repository,
    syncMetadata: new LocalSyncMetadataRepository(),
  });
}

if ('serviceWorker' in navigator && window.location.protocol.startsWith('http')) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {
      // Offline cache optional fallback
    });
  });
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App service={inventoryService} authSync={authSync} routePlanner={routePlanner} />
  </React.StrictMode>
);
