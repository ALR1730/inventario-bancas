import { copyFile, mkdir, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { InventoryService } from '../src/application/inventoryService';
import { ExcelJsWorkbookAdapter } from '../src/infrastructure/excel/excelWorkbookAdapter';
import { XlsxFileSecurityValidator } from '../src/infrastructure/security/fileValidator';
import {
  InMemoryInventoryRepository,
  createInitialSeedSnapshot,
} from '../src/infrastructure/storage/localInventoryRepository';
import { DocxReportAdapter } from '../src/infrastructure/word/docxReportAdapter';

const currentDir = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(currentDir, '..');
const deliverablesDir = path.join(projectRoot, 'entregables');

async function main(): Promise<void> {
  await mkdir(deliverablesDir, { recursive: true });

  const seed = createInitialSeedSnapshot(205);
  const service = new InventoryService({
    repository: new InMemoryInventoryRepository(seed),
    excelWorkbook: new ExcelJsWorkbookAdapter(),
    wordReport: new DocxReportAdapter(),
    fileValidator: new XlsxFileSecurityValidator(),
  });

  const xlsxBytes = await service.exportToExcel();
  const xlsxPath = path.join(deliverablesDir, 'Inventario-Almacen-y-Bancas.xlsx');
  await writeFile(xlsxPath, xlsxBytes);

  const generalDocx = await service.generateGeneralWord({
    title: 'REPORTE GENERAL DE INVENTARIO — ALMACÉN CENTRAL Y +200 BANCAS',
  });
  const generalPath = path.join(deliverablesDir, 'Reporte-General-Inventario.docx');
  await writeFile(generalPath, generalDocx);

  const snap = service.getSnapshot();
  const firstDelivery = snap.deliveries[0];
  if (firstDelivery) {
    const deliveryDocx = await service.generateDeliveryWord(firstDelivery.id);
    await writeFile(
      path.join(deliverablesDir, 'Conduce-Entrega-Banca-Ejemplo.docx'),
      deliveryDocx
    );
  }

  const branchAudit = snap.audits.find((a) => a.targetType === 'BANCA');
  if (branchAudit) {
    const branchAuditDocx = await service.generateAuditWord(branchAudit.id);
    await writeFile(
      path.join(deliverablesDir, 'Acta-Levantamiento-Banca-Ejemplo.docx'),
      branchAuditDocx
    );
  }

  const warehouseAudit = snap.audits.find((a) => a.targetType === 'ALMACEN');
  if (warehouseAudit) {
    const warehouseAuditDocx = await service.generateAuditWord(warehouseAudit.id);
    await writeFile(
      path.join(deliverablesDir, 'Acta-Levantamiento-Almacen-Ejemplo.docx'),
      warehouseAuditDocx
    );
  }

  const portableBuiltPath = path.join(projectRoot, 'dist-portable', 'index.html');
  try {
    const portableStat = await stat(portableBuiltPath);
    if (portableStat.isFile()) {
      await copyFile(
        portableBuiltPath,
        path.join(deliverablesDir, 'Inventario-Bancas-Movil-Portable.html')
      );
    }
  } catch {
    // Portable HTML copy skipped if build:portable hasn't run yet
  }

  console.log(`Entregables generados exitosamente en: ${deliverablesDir}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
