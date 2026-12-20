import ExcelJS from 'exceljs';
import { describe, expect, it, vi } from 'vitest';
import { DomainError } from '../../src/domain/entities';
import type { GeoPoint } from '../../src/domain/geo';
import {
  EXCEL_SHEET_NAMES,
  ExcelJsWorkbookAdapter,
} from '../../src/infrastructure/excel/excelWorkbookAdapter';
import { OsrmRoutingAdapter } from '../../src/infrastructure/routing/osrmRoutingAdapter';
import { createTestInventorySnapshot } from '../helpers/inventoryFixture';

describe('Map Routing & Excel Geolocation Adapters (Integration)', () => {
  it('1. OsrmRoutingAdapter requests safe numeric lng,lat OSRM URL, converts GeoJSON [lng,lat] to [lat,lng], calculates km/min, and rejects on HTTP or network failure', async () => {
    const waypoints: GeoPoint[] = [
      { latitude: 18.4539, longitude: -69.3086 },
      { latitude: 18.4861, longitude: -69.9312 },
    ];

    const mockOkFetch = vi.fn(async () =>
      ({
        ok: true,
        status: 200,
        statusText: 'OK',
        json: async () => ({
          code: 'Ok',
          routes: [
            {
              distance: 68420,
              duration: 3900,
              geometry: {
                type: 'LineString',
                coordinates: [
                  [-69.3086, 18.4539],
                  [-69.62, 18.47],
                  [-69.9312, 18.4861],
                ],
              },
            },
          ],
        }),
      }) as unknown as Response
    );

    const adapter = new OsrmRoutingAdapter(mockOkFetch as unknown as typeof fetch, 5_000);
    const route = await adapter.fetchStreetRoute(waypoints);

    expect(mockOkFetch).toHaveBeenCalledTimes(1);
    const calledUrl = String((mockOkFetch.mock.calls[0] as unknown[])[0]);
    expect(calledUrl.startsWith('https://router.project-osrm.org/route/v1/driving/')).toBe(true);

    const parsedUrl = new URL(calledUrl);
    const coordSegment = parsedUrl.pathname.replace('/route/v1/driving/', '');
    const pairs = coordSegment.split(';');
    expect(pairs).toHaveLength(2);
    for (const pair of pairs) {
      expect(pair).toMatch(/^-?\d+(?:\.\d+)?,-?\d+(?:\.\d+)?$/);
    }
    // Verify OSRM order is lng,lat (not lat,lng)
    const [firstLng, firstLat] = pairs[0]!.split(',').map(Number);
    expect(firstLng).toBeCloseTo(-69.3086, 4);
    expect(firstLat).toBeCloseTo(18.4539, 4);

    expect(route.isStreetLevel).toBe(true);
    expect(route.distanceKm).toBeCloseTo(68.42, 1);
    expect(route.durationMinutes).toBeCloseTo(65, 0);
    expect(route.coordinates).toEqual([
      [18.4539, -69.3086],
      [18.47, -69.62],
      [18.4861, -69.9312],
    ]);

    const httpErrorFetch = vi.fn(async () =>
      ({
        ok: false,
        status: 503,
        statusText: 'Service Unavailable',
      }) as unknown as Response
    );
    const httpErrorAdapter = new OsrmRoutingAdapter(httpErrorFetch as unknown as typeof fetch);
    await expect(httpErrorAdapter.fetchStreetRoute(waypoints)).rejects.toThrow();

    const networkErrorFetch = vi.fn(async () => {
      throw new Error('Failed to fetch');
    });
    const networkErrorAdapter = new OsrmRoutingAdapter(
      networkErrorFetch as unknown as typeof fetch
    );
    await expect(networkErrorAdapter.fetchStreetRoute(waypoints)).rejects.toThrow();

    const invalidCoordsFetch = vi.fn();
    const invalidAdapter = new OsrmRoutingAdapter(invalidCoordsFetch as unknown as typeof fetch);
    await expect(
      invalidAdapter.fetchStreetRoute([
        { latitude: 120, longitude: -69.3086 },
        { latitude: 18.4861, longitude: -69.9312 },
      ])
    ).rejects.toThrow(DomainError);
    expect(invalidCoordsFetch).not.toHaveBeenCalled();
  });

  it('2. ExcelJsWorkbookAdapter exports and reimports branch coordinates in Directorio_Bancas and warehouse location in Resumen_General without loss, preserving legacy compatibility', async () => {
    const adapter = new ExcelJsWorkbookAdapter();
    const snapshot = createTestInventorySnapshot(5);

    snapshot.warehouse.latitude = 18.4539;
    snapshot.warehouse.longitude = -69.3086;

    snapshot.branches[0]!.latitude = 18.4861;
    snapshot.branches[0]!.longitude = -69.9312;
    snapshot.branches[1]!.latitude = 18.461234;
    snapshot.branches[1]!.longitude = -69.315678;
    snapshot.branches[2]!.latitude = null;
    snapshot.branches[2]!.longitude = null;
    snapshot.branches[3]!.latitude = undefined;
    snapshot.branches[3]!.longitude = undefined;
    snapshot.branches[4]!.latitude = 18.4412;
    snapshot.branches[4]!.longitude = -69.2991;

    const exportedBytes = await adapter.exportWorkbook(snapshot);

    // Inspect exported workbook headers in Directorio_Bancas
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(exportedBytes as unknown as Parameters<ExcelJS.Xlsx['load']>[0]);
    const branchSheet = workbook.getWorksheet(EXCEL_SHEET_NAMES.BRANCHES);
    expect(branchSheet).toBeDefined();
    const headerValues = (branchSheet!.getRow(1).values as unknown[])
      .filter((v): v is string => typeof v === 'string')
      .map((v) => v.toLowerCase());
    expect(headerValues.some((h) => h.includes('latitud'))).toBe(true);
    expect(headerValues.some((h) => h.includes('longitud'))).toBe(true);

    const reimported = await adapter.importWorkbook(exportedBytes);

    expect(reimported.warehouse.latitude).toBeCloseTo(18.4539, 5);
    expect(reimported.warehouse.longitude).toBeCloseTo(-69.3086, 5);

    const b1 = reimported.branches.find((b) => b.code === 'B-001');
    const b2 = reimported.branches.find((b) => b.code === 'B-002');
    const b3 = reimported.branches.find((b) => b.code === 'B-003');
    const b4 = reimported.branches.find((b) => b.code === 'B-004');
    const b5 = reimported.branches.find((b) => b.code === 'B-005');

    expect(b1?.latitude).toBeCloseTo(18.4861, 5);
    expect(b1?.longitude).toBeCloseTo(-69.9312, 5);
    expect(b2?.latitude).toBeCloseTo(18.461234, 5);
    expect(b2?.longitude).toBeCloseTo(-69.315678, 5);
    expect(b3?.latitude ?? null).toBeNull();
    expect(b3?.longitude ?? null).toBeNull();
    expect(b4?.latitude ?? null).toBeNull();
    expect(b4?.longitude ?? null).toBeNull();
    expect(b5?.latitude).toBeCloseTo(18.4412, 5);
    expect(b5?.longitude).toBeCloseTo(-69.2991, 5);

    // Backward compatibility: strip Latitud & Longitud columns to simulate a legacy workbook
    const latColIdx =
      (branchSheet!.getRow(1).values as unknown[]).findIndex(
        (v) => typeof v === 'string' && v.toLowerCase().includes('latitud')
      );
    const lngColIdx =
      (branchSheet!.getRow(1).values as unknown[]).findIndex(
        (v) => typeof v === 'string' && v.toLowerCase().includes('longitud')
      );
    for (const colIdx of [latColIdx, lngColIdx].filter((i) => i > 0).sort((a, b) => b - a)) {
      branchSheet!.spliceColumns(colIdx, 1);
    }
    const legacyBuffer = await workbook.xlsx.writeBuffer();
    const legacyImported = await adapter.importWorkbook(new Uint8Array(legacyBuffer as ArrayBuffer));
    expect(legacyImported.branches).toHaveLength(5);
    for (const branch of legacyImported.branches) {
      expect(branch.latitude ?? null).toBeNull();
      expect(branch.longitude ?? null).toBeNull();
    }
  });
});
