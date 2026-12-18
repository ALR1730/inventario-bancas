import React from 'react';
import ReactDOM from 'react-dom/client';
import { InventoryService } from './application/inventoryService';
import './index.css';
import { ExcelJsWorkbookAdapter } from './infrastructure/excel/excelWorkbookAdapter';
import { XlsxFileSecurityValidator } from './infrastructure/security/fileValidator';
import { LocalInventoryRepository } from './infrastructure/storage/localInventoryRepository';
import { DocxReportAdapter } from './infrastructure/word/docxReportAdapter';
import { App } from './presentation/App';

const inventoryService = new InventoryService({
  repository: new LocalInventoryRepository(),
  excelWorkbook: new ExcelJsWorkbookAdapter(),
  wordReport: new DocxReportAdapter(),
  fileValidator: new XlsxFileSecurityValidator(),
});

if ('serviceWorker' in navigator && window.location.protocol.startsWith('http')) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {
      // Offline cache optional fallback
    });
  });
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App service={inventoryService} />
  </React.StrictMode>
);
