import { DOMAIN_LIMITS, DomainError, type InventorySnapshot } from '../domain/entities';
import {
  buildExternalNavigationLinks,
  buildGoogleMapsSingleUrl,
  buildWazeNavigationUrl,
  calculateHaversineDistanceKm,
  calculateTotalPathDistanceKm,
  optimizeStopsOrder,
  validateCoordinates,
  type GeoPoint,
  type NavigationChunkUrl,
  type RouteStop,
} from '../domain/geo';
import type { StreetRoutingPort } from '../domain/ports';

export interface PlanRouteInput {
  origin?: GeoPoint | null;
  useWarehouseAsOrigin?: boolean;
  branchIds: string[];
  optimizeOrder?: boolean;
  returnToOrigin?: boolean;
}

export interface PlannedRouteStop extends RouteStop {
  order: number;
  distanceFromPreviousKm: number;
  wazeUrl: string;
  googleMapsUrl: string;
}

export interface PlannedRouteResult {
  origin: GeoPoint;
  originLabel: string;
  orderedStops: PlannedRouteStop[];
  unlocatedBranchIds: string[];
  polyline: Array<[number, number]>;
  totalDistanceKm: number;
  estimatedDurationMinutes: number;
  isStreetLevel: boolean;
  googleMapsLegUrls: NavigationChunkUrl[];
}

const URBAN_FALLBACK_SPEED_KMH = 30;
const FALLBACK_MINUTES_PER_STOP = 4;

export class RoutePlannerService {
  private readonly routingPort: StreetRoutingPort;

  constructor(routingPort: StreetRoutingPort) {
    this.routingPort = routingPort;
  }

  async planMultiBranchRoute(
    snapshot: InventorySnapshot,
    input: PlanRouteInput
  ): Promise<PlannedRouteResult> {
    if (!Array.isArray(input.branchIds) || input.branchIds.length === 0) {
      throw new DomainError(
        'VALIDATION_ERROR',
        'Debes seleccionar al menos una banca para planificar una ruta.'
      );
    }

    const uniqueIds = Array.from(new Set(input.branchIds));
    if (uniqueIds.length > DOMAIN_LIMITS.MAX_ROUTE_STOPS) {
      throw new DomainError(
        'VALIDATION_ERROR',
        `Una ruta puede contener máximo ${DOMAIN_LIMITS.MAX_ROUTE_STOPS} bancas seleccionadas.`
      );
    }

    const branchById = new Map(snapshot.branches.map((b) => [b.id, b]));
    const locatedStops: RouteStop[] = [];
    const unlocatedBranchIds: string[] = [];

    for (const id of uniqueIds) {
      const branch = branchById.get(id);
      if (!branch) continue;
      if (
        typeof branch.latitude === 'number' &&
        typeof branch.longitude === 'number' &&
        Number.isFinite(branch.latitude) &&
        Number.isFinite(branch.longitude)
      ) {
        const coords = validateCoordinates(branch.latitude, branch.longitude);
        locatedStops.push({
          branchId: branch.id,
          code: branch.code,
          name: branch.name,
          zone: branch.zone,
          address: branch.address,
          latitude: coords.latitude,
          longitude: coords.longitude,
        });
      } else {
        unlocatedBranchIds.push(branch.id);
      }
    }

    if (locatedStops.length === 0) {
      throw new DomainError(
        'VALIDATION_ERROR',
        'Ninguna de las bancas seleccionadas tiene ubicación (latitud/longitud) registrada.'
      );
    }

    const { origin, originLabel } = this.resolveOrigin(snapshot, input, locatedStops[0]!);
    const shouldOptimize = input.optimizeOrder !== false;
    const returnToOrigin = Boolean(input.returnToOrigin);

    const orderedRaw = shouldOptimize
      ? optimizeStopsOrder(origin, locatedStops, { returnToOrigin })
      : locatedStops.map((s) => ({ ...s }));

    const waypoints: GeoPoint[] = [
      origin,
      ...orderedRaw,
      ...(returnToOrigin ? [origin] : []),
    ];

    let polyline: Array<[number, number]>;
    let totalDistanceKm: number;
    let estimatedDurationMinutes: number;
    let isStreetLevel: boolean;

    try {
      const streetRoute = await this.routingPort.fetchStreetRoute(waypoints);
      polyline = streetRoute.coordinates;
      totalDistanceKm = streetRoute.distanceKm;
      estimatedDurationMinutes = streetRoute.durationMinutes;
      isStreetLevel = streetRoute.isStreetLevel;
    } catch {
      polyline = waypoints.map((wp): [number, number] => [wp.latitude, wp.longitude]);
      totalDistanceKm = Number(
        calculateTotalPathDistanceKm(origin, orderedRaw, returnToOrigin).toFixed(2)
      );
      const travelMinutes = (totalDistanceKm / URBAN_FALLBACK_SPEED_KMH) * 60;
      estimatedDurationMinutes = Math.max(
        1,
        Math.round(travelMinutes + orderedRaw.length * FALLBACK_MINUTES_PER_STOP)
      );
      isStreetLevel = false;
    }

    let previousPoint: GeoPoint = origin;
    const orderedStops: PlannedRouteStop[] = orderedRaw.map((stop, index) => {
      const legDistance = Number(
        calculateHaversineDistanceKm(previousPoint, stop).toFixed(2)
      );
      previousPoint = stop;
      return {
        ...stop,
        order: index + 1,
        distanceFromPreviousKm: legDistance,
        wazeUrl: buildWazeNavigationUrl(stop),
        googleMapsUrl: buildGoogleMapsSingleUrl(stop),
      };
    });

    const googleMapsLegUrls = buildExternalNavigationLinks(origin, orderedRaw);

    return {
      origin,
      originLabel,
      orderedStops,
      unlocatedBranchIds,
      polyline,
      totalDistanceKm,
      estimatedDurationMinutes,
      isStreetLevel,
      googleMapsLegUrls,
    };
  }

  private resolveOrigin(
    snapshot: InventorySnapshot,
    input: PlanRouteInput,
    firstStop: RouteStop
  ): { origin: GeoPoint; originLabel: string } {
    if (input.origin) {
      return {
        origin: validateCoordinates(input.origin.latitude, input.origin.longitude),
        originLabel: 'Mi ubicación actual (GPS)',
      };
    }

    if (
      input.useWarehouseAsOrigin &&
      typeof snapshot.warehouse.latitude === 'number' &&
      typeof snapshot.warehouse.longitude === 'number'
    ) {
      return {
        origin: validateCoordinates(snapshot.warehouse.latitude, snapshot.warehouse.longitude),
        originLabel: snapshot.warehouse.name || 'Almacén Central',
      };
    }

    return {
      origin: { latitude: firstStop.latitude, longitude: firstStop.longitude },
      originLabel: `${firstStop.code} — ${firstStop.name}`,
    };
  }
}
