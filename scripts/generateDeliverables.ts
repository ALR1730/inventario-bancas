import { copyFile, mkdir, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { InventoryService } from '../src/application/inventoryService';
import { ExcelJsWorkbookAdapter } from '../src/infrastructure/excel/excelWorkbookAdapter';
import { XlsxFileSecurityValidator } from '../src/infrastructure/security/fileValidator';
import {
  InMemoryInventoryRepository,
  createEmptySnapshot,
} from '../src/infrastructure/storage/localInventoryRepository';
import { DocxReportAdapter } from '../src/infrastructure/word/docxReportAdapter';

const currentDir = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(currentDir, '..');
const deliverablesDir = path.join(projectRoot, 'entregables');

const LEGACY_DEMO_FILES = [
  'Conduce-Entrega-Banca-Ejemplo.docx',
  'Acta-Levantamiento-Banca-Ejemplo.docx',
  'Acta-Levantamiento-Almacen-Ejemplo.docx',
];

async function main(): Promise<void> {
  await mkdir(deliverablesDir, { recursive: true });

  for (const demoFile of LEGACY_DEMO_FILES) {
    await rm(path.join(deliverablesDir, demoFile), { force: true });
  }

  const service = new InventoryService({
    repository: new InMemoryInventoryRepository(createEmptySnapshot()),
    excelWorkbook: new ExcelJsWorkbookAdapter(),
    wordReport: new DocxReportAdapter(),
    fileValidator: new XlsxFileSecurityValidator(),
  });

  const xlsxBytes = await service.exportToExcel();
  await writeFile(path.join(deliverablesDir, 'Inventario-Almacen-y-Bancas.xlsx'), xlsxBytes);

  const generalDocx = await service.generateGeneralWord({
    title: 'REPORTE GENERAL DE INVENTARIO — ALMACÉN CENTRAL Y BANCAS',
  });
  await writeFile(path.join(deliverablesDir, 'Reporte-General-Inventario.docx'), generalDocx);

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

  console.log(`Plantillas limpias generadas en: ${deliverablesDir}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
