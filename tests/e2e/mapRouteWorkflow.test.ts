import { describe, expect, it, vi } from 'vitest';
import { InventoryService } from '../../src/application/inventoryService';
import { RoutePlannerService } from '../../src/application/routePlannerService';
import { calculateTotalPathDistanceKm, type GeoPoint } from '../../src/domain/geo';
import { ExcelJsWorkbookAdapter } from '../../src/infrastructure/excel/excelWorkbookAdapter';
import { OsrmRoutingAdapter } from '../../src/infrastructure/routing/osrmRoutingAdapter';
import { XlsxFileSecurityValidator } from '../../src/infrastructure/security/fileValidator';
import {
  InMemoryInventoryRepository,
  createEmptySnapshot,
} from '../../src/infrastructure/storage/localInventoryRepository';
import { DocxReportAdapter } from '../../src/infrastructure/word/docxReportAdapter';

function createRealInventoryService(): InventoryService {
  return new InventoryService({
    repository: new InMemoryInventoryRepository(createEmptySnapshot()),
    excelWorkbook: new ExcelJsWorkbookAdapter(),
    wordReport: new DocxReportAdapter(),
    fileValidator: new XlsxFileSecurityValidator(),
  });
}

describe('End-to-End Map & Multi-Stop Route Workflow', () => {
  it('1. creates branches via coords/links/bulk, sets warehouse location, plans optimized offline-fallback route excluding unlocated branch, and preserves all coordinates across Excel export/reimport', async () => {
    const service = createRealInventoryService();

    const warehouseOrigin: GeoPoint = { latitude: 18.45, longitude: -69.3 };
    const warehouse = service.setWarehouseLocation(warehouseOrigin);
    expect(warehouse.latitude).toBeCloseTo(18.45, 5);
    expect(warehouse.longitude).toBeCloseTo(-69.3, 5);

    const bDirectEastFar = service.upsertBranch({
      code: 'B-E2E-01',
      name: 'Banca Este Lejana',
      zone: 'Zona Este',
      latitude: 18.452,
      longitude: -69.12,
    });
    const bDirectWestFar = service.upsertBranch({
      code: 'B-E2E-02',
      name: 'Banca Oeste Lejana',
      zone: 'Zona Oeste',
      latitude: 18.451,
      longitude: -69.48,
    });
    const bLinkGmapsQuery = service.upsertBranch({
      code: 'B-E2E-03',
      name: 'Banca Link WhatsApp',
      zone: 'Zona Este',
      locationInput: 'https://maps.google.com/?q=18.453,-69.20',
    });
    const bLinkGmapsAt = service.upsertBranch({
      code: 'B-E2E-04',
      name: 'Banca Link Google Maps',
      zone: 'Zona Oeste',
      locationInput: 'https://www.google.com/maps/@18.449,-69.40,17z',
    });

    const bulkRes = service.bulkImportBranchesFromText(
      [
        'B-E2E-05 | Banca Bulk Ubicada | Zona Centro | Av. Principal #5 | Rosa | 809-555-0005 | 18.4505 | -69.28',
        'B-E2E-06 | Banca Sin Coordenadas | Zona Centro | Av. Principal #6 | Pedro | 809-555-0006',
      ].join('\n')
    );
    expect(bulkRes.added).toBe(2);

    const snapshot = service.getSnapshot();
    const bBulkLocated = snapshot.branches.find((b) => b.code === 'B-E2E-05')!;
    const bUnlocated = snapshot.branches.find((b) => b.code === 'B-E2E-06')!;
    expect(bBulkLocated).toBeDefined();
    expect(bUnlocated).toBeDefined();

    // Simulate mobile device offline while using real OsrmRoutingAdapter + RoutePlannerService
    const offlineFetch = vi.fn(async () => {
      throw new Error('ERR_INTERNET_DISCONNECTED');
    });
    const routePlanner = new RoutePlannerService(
      new OsrmRoutingAdapter(offlineFetch as unknown as typeof fetch, 2_000)
    );

    const zigzagBranchIds = [
      bDirectEastFar.id,
      bDirectWestFar.id,
      bLinkGmapsQuery.id,
      bLinkGmapsAt.id,
      bBulkLocated.id,
      bUnlocated.id,
    ];

    const unoptimizedPoints: GeoPoint[] = [
      { latitude: bDirectEastFar.latitude!, longitude: bDirectEastFar.longitude! },
      { latitude: bDirectWestFar.latitude!, longitude: bDirectWestFar.longitude! },
      { latitude: bLinkGmapsQuery.latitude!, longitude: bLinkGmapsQuery.longitude! },
      { latitude: bLinkGmapsAt.latitude!, longitude: bLinkGmapsAt.longitude! },
      { latitude: bBulkLocated.latitude!, longitude: bBulkLocated.longitude! },
    ];
    const unoptimizedDistanceKm = calculateTotalPathDistanceKm(warehouseOrigin, unoptimizedPoints);

    const plannedRoute = await routePlanner.planMultiBranchRoute(snapshot, {
      useWarehouseAsOrigin: true,
      branchIds: zigzagBranchIds,
      optimizeOrder: true,
    });

    expect(plannedRoute.isStreetLevel).toBe(false);
    expect(plannedRoute.origin.latitude).toBeCloseTo(warehouseOrigin.latitude, 5);
    expect(plannedRoute.origin.longitude).toBeCloseTo(warehouseOrigin.longitude, 5);
    expect(plannedRoute.orderedStops).toHaveLength(5);
    expect(plannedRoute.orderedStops.map((s) => s.order)).toEqual([1, 2, 3, 4, 5]);
    expect(plannedRoute.unlocatedBranchIds).toEqual([bUnlocated.id]);
    expect(plannedRoute.polyline.length).toBeGreaterThanOrEqual(6);
    expect(plannedRoute.totalDistanceKm).toBeGreaterThan(0);
    expect(plannedRoute.totalDistanceKm).toBeLessThan(unoptimizedDistanceKm);
    expect(plannedRoute.estimatedDurationMinutes).toBeGreaterThan(0);
    expect(plannedRoute.googleMapsLegUrls.length).toBeGreaterThanOrEqual(1);
    for (const stop of plannedRoute.orderedStops) {
      expect(stop.wazeUrl).toMatch(/^https:\/\//);
      expect(stop.googleMapsUrl).toMatch(/^https:\/\//);
    }

    // Export full operational workbook to .xlsx and reimport into a fresh service instance
    const exportedXlsx = await service.exportToExcel();
    expect(exportedXlsx[0]).toBe(0x50);
    expect(exportedXlsx[1]).toBe(0x4b);

    const restoredService = createRealInventoryService();
    const restoredSnapshot = await restoredService.importFromExcel({
      fileName: 'rutas-bancas-e2e.xlsx',
      mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      sizeBytes: exportedXlsx.byteLength,
      bytes: exportedXlsx,
    });

    expect(restoredSnapshot.warehouse.latitude).toBeCloseTo(18.45, 5);
    expect(restoredSnapshot.warehouse.longitude).toBeCloseTo(-69.3, 5);
    expect(restoredSnapshot.branches).toHaveLength(6);

    const expectedCoordsByCode = new Map<string, GeoPoint | null>([
      ['B-E2E-01', { latitude: 18.452, longitude: -69.12 }],
      ['B-E2E-02', { latitude: 18.451, longitude: -69.48 }],
      ['B-E2E-03', { latitude: 18.453, longitude: -69.2 }],
      ['B-E2E-04', { latitude: 18.449, longitude: -69.4 }],
      ['B-E2E-05', { latitude: 18.4505, longitude: -69.28 }],
      ['B-E2E-06', null],
    ]);

    for (const [code, expected] of expectedCoordsByCode.entries()) {
      const restoredBranch = restoredSnapshot.branches.find((b) => b.code === code);
      expect(restoredBranch).toBeDefined();
      if (expected) {
        expect(restoredBranch!.latitude).toBeCloseTo(expected.latitude, 5);
        expect(restoredBranch!.longitude).toBeCloseTo(expected.longitude, 5);
      } else {
        expect(restoredBranch!.latitude ?? null).toBeNull();
        expect(restoredBranch!.longitude ?? null).toBeNull();
      }
    }

    const restoredRoute = await routePlanner.planMultiBranchRoute(restoredSnapshot, {
      useWarehouseAsOrigin: true,
      branchIds: restoredSnapshot.branches.map((b) => b.id),
      optimizeOrder: true,
    });
    expect(restoredRoute.orderedStops).toHaveLength(5);
    expect(restoredRoute.unlocatedBranchIds).toHaveLength(1);
  });
});
