import { describe, expect, it, vi } from 'vitest';
import {
  InventoryService,
  type InventoryServiceDependencies,
} from '../../src/application/inventoryService';
import { RoutePlannerService } from '../../src/application/routePlannerService';
import {
  DOMAIN_LIMITS,
  DomainError,
  type Branch,
  type InventorySnapshot,
} from '../../src/domain/entities';
import {
  buildExternalNavigationLinks,
  buildGoogleMapsSingleUrl,
  buildWazeNavigationUrl,
  calculateHaversineDistanceKm,
  calculateTotalPathDistanceKm,
  optimizeStopsOrder,
  parseCoordinatesFromText,
  validateCoordinates,
  type GeoPoint,
  type RouteStop,
} from '../../src/domain/geo';
import type {
  ExcelWorkbookPort,
  FileSecurityValidatorPort,
  StreetRoutingPort,
  WordReportPort,
} from '../../src/domain/ports';
import {
  InMemoryInventoryRepository,
  createEmptySnapshot,
} from '../../src/infrastructure/storage/localInventoryRepository';

function expectValidationError(fn: () => unknown): void {
  let caught: unknown;
  try {
    fn();
  } catch (error) {
    caught = error;
  }
  expect(caught).toBeInstanceOf(DomainError);
  expect((caught as DomainError).code).toBe('VALIDATION_ERROR');
}

async function expectAsyncValidationError(fn: () => Promise<unknown>): Promise<void> {
  let caught: unknown;
  try {
    await fn();
  } catch (error) {
    caught = error;
  }
  expect(caught).toBeInstanceOf(DomainError);
  expect((caught as DomainError).code).toBe('VALIDATION_ERROR');
}

function createUnitInventoryService(initial?: InventorySnapshot): InventoryService {
  const repository = new InMemoryInventoryRepository(initial ?? createEmptySnapshot());
  const excelWorkbook: ExcelWorkbookPort = {
    exportWorkbook: vi.fn(async () => new Uint8Array([0x50, 0x4b, 0x03, 0x04])),
    importWorkbook: vi.fn(async () => repository.load()),
  };
  const wordReport: WordReportPort = {
    generateDeliveryReport: vi.fn(async () => new Uint8Array([0x50, 0x4b, 0x03, 0x04])),
    generateAuditReport: vi.fn(async () => new Uint8Array([0x50, 0x4b, 0x03, 0x04])),
    generateGeneralReport: vi.fn(async () => new Uint8Array([0x50, 0x4b, 0x03, 0x04])),
  };
  const fileValidator: FileSecurityValidatorPort = {
    validateXlsxUpload: vi.fn(),
  };

  const deps: InventoryServiceDependencies = {
    repository,
    excelWorkbook,
    wordReport,
    fileValidator,
  };
  return new InventoryService(deps);
}

function makeBranch(
  id: string,
  code: string,
  coords: GeoPoint | null
): Branch {
  return {
    id,
    code,
    name: `Banca ${code}`,
    zone: 'Zona Este',
    address: `Calle ${code}`,
    contactName: `Encargado ${code}`,
    contactPhone: '809-555-0100',
    isActive: true,
    lastDeliveryDate: null,
    lastAuditDate: null,
    latitude: coords ? coords.latitude : null,
    longitude: coords ? coords.longitude : null,
    notes: '',
  };
}

describe('Domain Geo, Route Optimization & RoutePlannerService (Unit)', () => {
  it('1. validateCoordinates accepts valid Dominican Republic & boundary coords and rejects out-of-range/non-finite values with DomainError(VALIDATION_ERROR)', () => {
    const spm = validateCoordinates(18.4539, -69.3086);
    expect(spm.latitude).toBeCloseTo(18.4539, 6);
    expect(spm.longitude).toBeCloseTo(-69.3086, 6);

    const sd = validateCoordinates(18.4861, -69.9312);
    expect(sd.latitude).toBeCloseTo(18.4861, 6);
    expect(sd.longitude).toBeCloseTo(-69.9312, 6);

    expect(validateCoordinates(90, 180)).toEqual({ latitude: 90, longitude: 180 });
    expect(validateCoordinates(-90, -180)).toEqual({ latitude: -90, longitude: -180 });
    expect(validateCoordinates(0, 0)).toEqual({ latitude: 0, longitude: 0 });

    expectValidationError(() => validateCoordinates(90.0001, -69.3086));
    expectValidationError(() => validateCoordinates(-90.0001, -69.3086));
    expectValidationError(() => validateCoordinates(18.4539, 180.0001));
    expectValidationError(() => validateCoordinates(18.4539, -180.0001));
    expectValidationError(() => validateCoordinates(Number.NaN, -69.3086));
    expectValidationError(() => validateCoordinates(18.4539, Number.NaN));
    expectValidationError(() => validateCoordinates(Number.POSITIVE_INFINITY, -69.3086));
    expectValidationError(() => validateCoordinates(18.4539, Number.NEGATIVE_INFINITY));
  });

  it('2. parseCoordinatesFromText extracts coordinates from plain text, Google Maps and Apple Maps links, and returns null for invalid/empty text', () => {
    const plain = parseCoordinatesFromText('18.4539, -69.3086');
    expect(plain).not.toBeNull();
    expect(plain!.latitude).toBeCloseTo(18.4539, 5);
    expect(plain!.longitude).toBeCloseTo(-69.3086, 5);

    const gmapsQuery = parseCoordinatesFromText('https://maps.google.com/?q=18.4539,-69.3086');
    expect(gmapsQuery).not.toBeNull();
    expect(gmapsQuery!.latitude).toBeCloseTo(18.4539, 5);
    expect(gmapsQuery!.longitude).toBeCloseTo(-69.3086, 5);

    const gmapsAt = parseCoordinatesFromText('https://www.google.com/maps/@18.4861,-69.9312,17z');
    expect(gmapsAt).not.toBeNull();
    expect(gmapsAt!.latitude).toBeCloseTo(18.4861, 5);
    expect(gmapsAt!.longitude).toBeCloseTo(-69.9312, 5);

    const appleMaps = parseCoordinatesFromText('https://maps.apple.com/?ll=18.45,-69.30');
    expect(appleMaps).not.toBeNull();
    expect(appleMaps!.latitude).toBeCloseTo(18.45, 5);
    expect(appleMaps!.longitude).toBeCloseTo(-69.3, 5);

    expect(parseCoordinatesFromText('')).toBeNull();
    expect(parseCoordinatesFromText('   ')).toBeNull();
    expect(parseCoordinatesFromText('Av. Independencia #45, San Pedro de Macorís')).toBeNull();
    expect(parseCoordinatesFromText('99.5, -69.3')).toBeNull();
    expect(parseCoordinatesFromText('18.4539, -195.2')).toBeNull();
    expect(parseCoordinatesFromText('https://maps.google.com/?q=95.0,-69.3')).toBeNull();
    expect(parseCoordinatesFromText('javascript:alert(1)')).toBeNull();
  });

  it('3. calculateHaversineDistanceKm computes realistic RD distances and optimizeStopsOrder strictly reduces zigzag route distance while handling 0 and 1 stops', () => {
    const santoDomingo: GeoPoint = { latitude: 18.4861, longitude: -69.9312 };
    const sanPedro: GeoPoint = { latitude: 18.4539, longitude: -69.3086 };

    const sdToSpmKm = calculateHaversineDistanceKm(santoDomingo, sanPedro);
    expect(sdToSpmKm).toBeGreaterThanOrEqual(55);
    expect(sdToSpmKm).toBeLessThanOrEqual(75);
    expect(calculateHaversineDistanceKm(sanPedro, santoDomingo)).toBeCloseTo(sdToSpmKm, 6);
    expect(calculateHaversineDistanceKm(sanPedro, sanPedro)).toBeCloseTo(0, 6);

    const origin: GeoPoint = { latitude: 18.45, longitude: -69.3 };

    expect(optimizeStopsOrder(origin, [])).toEqual([]);

    const singleStop: RouteStop = {
      branchId: 'b-only',
      code: 'B-001',
      name: 'Banca Única',
      zone: 'Zona Centro',
      address: 'Calle 1',
      latitude: 18.455,
      longitude: -69.31,
    };
    const singleResult = optimizeStopsOrder(origin, [singleStop]);
    expect(singleResult).toHaveLength(1);
    expect(singleResult[0]!.branchId).toBe('b-only');

    // 8 stops deliberately arranged in an inefficient east-west zigzag
    const zigzagStops: RouteStop[] = [
      { branchId: 's1', code: 'B-01', name: 'B1', zone: 'Z', address: 'A1', latitude: 18.45, longitude: -69.1 },
      { branchId: 's2', code: 'B-02', name: 'B2', zone: 'Z', address: 'A2', latitude: 18.45, longitude: -69.5 },
      { branchId: 's3', code: 'B-03', name: 'B3', zone: 'Z', address: 'A3', latitude: 18.452, longitude: -69.12 },
      { branchId: 's4', code: 'B-04', name: 'B4', zone: 'Z', address: 'A4', latitude: 18.448, longitude: -69.48 },
      { branchId: 's5', code: 'B-05', name: 'B5', zone: 'Z', address: 'A5', latitude: 18.453, longitude: -69.18 },
      { branchId: 's6', code: 'B-06', name: 'B6', zone: 'Z', address: 'A6', latitude: 18.449, longitude: -69.42 },
      { branchId: 's7', code: 'B-07', name: 'B7', zone: 'Z', address: 'A7', latitude: 18.451, longitude: -69.25 },
      { branchId: 's8', code: 'B-08', name: 'B8', zone: 'Z', address: 'A8', latitude: 18.452, longitude: -69.35 },
    ];
    const originalIds = zigzagStops.map((s) => s.branchId);

    const originalDistanceKm = calculateTotalPathDistanceKm(origin, zigzagStops);
    const optimized = optimizeStopsOrder(origin, zigzagStops);
    const optimizedDistanceKm = calculateTotalPathDistanceKm(origin, optimized);

    expect(zigzagStops.map((s) => s.branchId)).toEqual(originalIds);
    expect(optimized).toHaveLength(zigzagStops.length);
    expect(new Set(optimized.map((s) => s.branchId))).toEqual(new Set(originalIds));
    expect(optimizedDistanceKm).toBeLessThan(originalDistanceKm);

    const originalRoundTripKm = calculateTotalPathDistanceKm(origin, zigzagStops, true);
    const optimizedRoundTrip = optimizeStopsOrder(origin, zigzagStops, { returnToOrigin: true });
    const optimizedRoundTripKm = calculateTotalPathDistanceKm(origin, optimizedRoundTrip, true);
    expect(optimizedRoundTripKm).toBeLessThan(originalRoundTripKm);
  });

  it('4. buildExternalNavigationLinks, buildWazeNavigationUrl and buildGoogleMapsSingleUrl chunk 22 stops into valid numeric-only URLs without free-text injection', () => {
    const origin: GeoPoint = { latitude: 18.45, longitude: -69.3 };
    const orderedStops: RouteStop[] = Array.from({ length: 22 }, (_, index) => ({
      branchId: `branch-${index + 1}`,
      code: `B-${index + 1}&destination=evil.com`,
      name: `Banca <script>alert(${index + 1})</script>`,
      zone: 'Zona "Injected"',
      address: 'Calle https://phishing.example/?x=1',
      latitude: Number((18.45 + (index + 1) * 0.002).toFixed(6)),
      longitude: Number((-69.3 - (index + 1) * 0.002).toFixed(6)),
    }));

    expect(buildExternalNavigationLinks(origin, [])).toEqual([]);

    const chunks = buildExternalNavigationLinks(origin, orderedStops);
    expect(chunks.length).toBeGreaterThanOrEqual(2);
    expect(chunks[0]!.startStopNumber).toBe(1);
    expect(chunks[chunks.length - 1]!.endStopNumber).toBe(22);

    const coordPairPattern = /^-?\d+(?:\.\d+)?,-?\d+(?:\.\d+)?$/;
    let coveredStops = 0;

    chunks.forEach((chunk, idx) => {
      if (idx > 0) {
        expect(chunk.startStopNumber).toBe(chunks[idx - 1]!.endStopNumber + 1);
      }
      expect(chunk.stopCount).toBe(chunk.endStopNumber - chunk.startStopNumber + 1);
      coveredStops += chunk.stopCount;

      const parsedUrl = new URL(chunk.googleMapsUrl);
      expect(parsedUrl.protocol).toBe('https:');
      expect(parsedUrl.hostname).toContain('google.com');

      const originParam = parsedUrl.searchParams.get('origin');
      const destinationParam = parsedUrl.searchParams.get('destination');
      const waypointsParam = parsedUrl.searchParams.get('waypoints');

      expect(originParam).toMatch(coordPairPattern);
      expect(destinationParam).toMatch(coordPairPattern);

      if (waypointsParam) {
        const waypoints = waypointsParam.split('|').filter(Boolean);
        expect(waypoints.length).toBeLessThanOrEqual(DOMAIN_LIMITS.MAX_WAYPOINTS_PER_GMAPS_URL);
        for (const wp of waypoints) {
          expect(wp).toMatch(coordPairPattern);
        }
      }

      // Guardrail DELTA: no free text from branch metadata may ever appear in URLs
      expect(chunk.googleMapsUrl).not.toContain('script');
      expect(chunk.googleMapsUrl).not.toContain('evil.com');
      expect(chunk.googleMapsUrl).not.toContain('phishing.example');
      expect(chunk.googleMapsUrl).not.toContain('Injected');
    });

    expect(coveredStops).toBe(22);

    const samplePoint: GeoPoint = { latitude: 18.4539, longitude: -69.3086 };
    const wazeUrl = new URL(buildWazeNavigationUrl(samplePoint));
    expect(wazeUrl.protocol).toBe('https:');
    expect(wazeUrl.hostname).toContain('waze.com');
    expect(wazeUrl.href).toContain('18.4539');
    expect(wazeUrl.href).toContain('-69.3086');

    const gmapsSingleUrl = new URL(buildGoogleMapsSingleUrl(samplePoint));
    expect(gmapsSingleUrl.protocol).toBe('https:');
    expect(gmapsSingleUrl.hostname).toContain('google.com');
    expect(gmapsSingleUrl.href).toContain('18.4539');
    expect(gmapsSingleUrl.href).toContain('-69.3086');

    expectValidationError(() =>
      buildWazeNavigationUrl({ latitude: 95, longitude: -69.3086 })
    );
    expectValidationError(() =>
      buildGoogleMapsSingleUrl({ latitude: 18.4539, longitude: Number.NaN })
    );
  });

  it('5. InventoryService saves direct & link-parsed branch coordinates, validates bounds, updates/clears warehouse location, and bulk-imports optional lat/lng columns', () => {
    const service = createUnitInventoryService();

    const directBranch = service.upsertBranch({
      code: 'B-GEO-01',
      name: 'Banca Directa',
      zone: 'Zona Centro',
      latitude: 18.4539,
      longitude: -69.3086,
    });
    expect(directBranch.latitude).toBeCloseTo(18.4539, 5);
    expect(directBranch.longitude).toBeCloseTo(-69.3086, 5);

    const linkBranch = service.upsertBranch({
      code: 'B-GEO-02',
      name: 'Banca Enlace WhatsApp',
      zone: 'Zona Sur',
      locationInput: 'https://maps.google.com/?q=18.4861,-69.9312',
    });
    expect(linkBranch.latitude).toBeCloseTo(18.4861, 5);
    expect(linkBranch.longitude).toBeCloseTo(-69.9312, 5);

    expectValidationError(() =>
      service.upsertBranch({
        code: 'B-BAD-01',
        name: 'Banca Inválida Lat',
        zone: 'Zona Norte',
        latitude: 95,
        longitude: -69.3,
      })
    );
    expectValidationError(() =>
      service.upsertBranch({
        code: 'B-BAD-02',
        name: 'Banca Inválida Lng',
        zone: 'Zona Norte',
        latitude: 18.45,
        longitude: -185,
      })
    );

    const updatedWarehouse = service.setWarehouseLocation({
      latitude: 18.4622,
      longitude: -69.3015,
    });
    expect(updatedWarehouse.latitude).toBeCloseTo(18.4622, 5);
    expect(updatedWarehouse.longitude).toBeCloseTo(-69.3015, 5);
    expect(service.getSnapshot().warehouse.latitude).toBeCloseTo(18.4622, 5);
    expect(service.getSnapshot().warehouse.longitude).toBeCloseTo(-69.3015, 5);

    expectValidationError(() =>
      service.setWarehouseLocation({ latitude: -91, longitude: -69.3 })
    );

    const clearedWarehouse = service.setWarehouseLocation(null);
    expect(clearedWarehouse.latitude).toBeNull();
    expect(clearedWarehouse.longitude).toBeNull();

    const bulk = service.bulkImportBranchesFromText(
      [
        'B-BLK-01 | Banca Bulk GPS | Zona Este | Calle 1 | Ana | 809-555-0001 | 18.4601 | -69.3102',
        'B-BLK-02 | Banca Bulk Legacy | Zona Este | Calle 2 | Luis | 809-555-0002',
      ].join('\n')
    );
    expect(bulk.added).toBe(2);

    const snapshot = service.getSnapshot();
    const bulkWithGps = snapshot.branches.find((b) => b.code === 'B-BLK-01');
    const bulkLegacy = snapshot.branches.find((b) => b.code === 'B-BLK-02');

    expect(bulkWithGps?.latitude).toBeCloseTo(18.4601, 5);
    expect(bulkWithGps?.longitude).toBeCloseTo(-69.3102, 5);
    expect(bulkLegacy?.latitude ?? null).toBeNull();
    expect(bulkLegacy?.longitude ?? null).toBeNull();
  });

  it('6. RoutePlannerService.planMultiBranchRoute handles warehouse/explicit origins, unlocated branches, optimizeOrder=false, and validates stop count limits', async () => {
    const fetchStreetRoute = vi.fn(async (waypoints: GeoPoint[]) => ({
      coordinates: waypoints.map((wp): [number, number] => [wp.latitude, wp.longitude]),
      distanceKm: 14.8,
      durationMinutes: 27,
      isStreetLevel: true,
    }));
    const routingPort: StreetRoutingPort = { fetchStreetRoute };
    const planner = new RoutePlannerService(routingPort);

    const baseSnapshot = createEmptySnapshot();
    baseSnapshot.warehouse.latitude = 18.45;
    baseSnapshot.warehouse.longitude = -69.3;
    baseSnapshot.branches = [
      makeBranch('b-1', 'B-001', { latitude: 18.452, longitude: -69.28 }),
      makeBranch('b-2', 'B-002', { latitude: 18.46, longitude: -69.2 }),
      makeBranch('b-3', 'B-003', { latitude: 18.455, longitude: -69.25 }),
      makeBranch('b-noloc', 'B-004', null),
    ];

    const warehouseRoute = await planner.planMultiBranchRoute(baseSnapshot, {
      useWarehouseAsOrigin: true,
      branchIds: ['b-2', 'b-1', 'b-3', 'b-noloc'],
      optimizeOrder: true,
    });

    expect(warehouseRoute.origin.latitude).toBeCloseTo(18.45, 5);
    expect(warehouseRoute.origin.longitude).toBeCloseTo(-69.3, 5);
    expect(warehouseRoute.orderedStops).toHaveLength(3);
    expect(warehouseRoute.orderedStops.map((s) => s.order)).toEqual([1, 2, 3]);
    expect(warehouseRoute.unlocatedBranchIds).toEqual(['b-noloc']);
    expect(warehouseRoute.isStreetLevel).toBe(true);
    expect(warehouseRoute.totalDistanceKm).toBeCloseTo(14.8, 1);
    expect(warehouseRoute.estimatedDurationMinutes).toBeCloseTo(27, 0);
    expect(warehouseRoute.polyline.length).toBeGreaterThanOrEqual(4);
    expect(warehouseRoute.googleMapsLegUrls.length).toBeGreaterThanOrEqual(1);
    for (const stop of warehouseRoute.orderedStops) {
      expect(stop.wazeUrl).toMatch(/^https:\/\//);
      expect(stop.googleMapsUrl).toMatch(/^https:\/\//);
      expect(stop.distanceFromPreviousKm).toBeGreaterThanOrEqual(0);
    }

    const explicitOrigin: GeoPoint = { latitude: 18.4861, longitude: -69.9312 };
    const manualOrderRoute = await planner.planMultiBranchRoute(baseSnapshot, {
      origin: explicitOrigin,
      branchIds: ['b-2', 'b-1', 'b-3'],
      optimizeOrder: false,
    });

    expect(manualOrderRoute.origin).toEqual(explicitOrigin);
    expect(manualOrderRoute.orderedStops.map((s) => s.branchId)).toEqual(['b-2', 'b-1', 'b-3']);

    await expectAsyncValidationError(() =>
      planner.planMultiBranchRoute(baseSnapshot, {
        origin: explicitOrigin,
        branchIds: ['b-noloc'],
      })
    );
    await expectAsyncValidationError(() =>
      planner.planMultiBranchRoute(baseSnapshot, {
        origin: explicitOrigin,
        branchIds: [],
      })
    );

    const overflowCount = DOMAIN_LIMITS.MAX_ROUTE_STOPS + 1;
    const overflowSnapshot = createEmptySnapshot();
    overflowSnapshot.branches = Array.from({ length: overflowCount }, (_, idx) =>
      makeBranch(`ov-${idx}`, `OV-${idx}`, {
        latitude: 18.45 + idx * 0.001,
        longitude: -69.3 - idx * 0.001,
      })
    );

    await expectAsyncValidationError(() =>
      planner.planMultiBranchRoute(overflowSnapshot, {
        origin: explicitOrigin,
        branchIds: overflowSnapshot.branches.map((b) => b.id),
      })
    );
  });

  it('7. RoutePlannerService.planMultiBranchRoute gracefully falls back offline when routingPort fails, returning geodesic polyline and valid navigation links', async () => {
    const failingRoutingPort: StreetRoutingPort = {
      fetchStreetRoute: vi.fn(async () => {
        throw new Error('Network offline: ETIMEDOUT');
      }),
    };
    const planner = new RoutePlannerService(failingRoutingPort);

    const snapshot = createEmptySnapshot();
    snapshot.branches = [
      makeBranch('b-1', 'B-001', { latitude: 18.455, longitude: -69.29 }),
      makeBranch('b-2', 'B-002', { latitude: 18.47, longitude: -69.25 }),
      makeBranch('b-3', 'B-003', { latitude: 18.48, longitude: -69.22 }),
      makeBranch('b-4', 'B-004', { latitude: 18.46, longitude: -69.27 }),
    ];

    const origin: GeoPoint = { latitude: 18.45, longitude: -69.3 };
    const result = await planner.planMultiBranchRoute(snapshot, {
      origin,
      branchIds: ['b-3', 'b-1', 'b-4', 'b-2'],
      optimizeOrder: true,
    });

    expect(result.isStreetLevel).toBe(false);
    expect(result.orderedStops).toHaveLength(4);
    expect(result.orderedStops.map((s) => s.order)).toEqual([1, 2, 3, 4]);
    expect(result.polyline.length).toBeGreaterThanOrEqual(5);
    expect(result.polyline[0]![0]).toBeCloseTo(origin.latitude, 5);
    expect(result.polyline[0]![1]).toBeCloseTo(origin.longitude, 5);
    expect(result.totalDistanceKm).toBeGreaterThan(0);
    expect(result.estimatedDurationMinutes).toBeGreaterThan(0);
    expect(result.googleMapsLegUrls.length).toBeGreaterThanOrEqual(1);
    expect(result.googleMapsLegUrls[0]!.googleMapsUrl).toMatch(/^https:\/\//);

    for (const stop of result.orderedStops) {
      expect(stop.wazeUrl).toMatch(/^https:\/\//);
      expect(stop.googleMapsUrl).toMatch(/^https:\/\//);
    }
  });
});
