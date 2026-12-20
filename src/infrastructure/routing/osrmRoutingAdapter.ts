import { DomainError } from '../../domain/entities';
import { validateCoordinates, type GeoPoint } from '../../domain/geo';
import type { StreetRouteGeometry, StreetRoutingPort } from '../../domain/ports';

const OSRM_BASE_URL = 'https://router.project-osrm.org/route/v1/driving/';
const DEFAULT_TIMEOUT_MS = 5_000;

interface OsrmApiResponse {
  code?: string;
  routes?: Array<{
    distance: number;
    duration: number;
    geometry?: {
      type: string;
      coordinates: Array<[number, number]>;
    };
  }>;
}

export class OsrmRoutingAdapter implements StreetRoutingPort {
  private readonly fetchImpl: typeof fetch;
  private readonly timeoutMs: number;

  constructor(fetchImpl: typeof fetch = fetch.bind(globalThis), timeoutMs = DEFAULT_TIMEOUT_MS) {
    this.fetchImpl = fetchImpl;
    this.timeoutMs = timeoutMs;
  }

  async fetchStreetRoute(waypoints: GeoPoint[]): Promise<StreetRouteGeometry> {
    if (!Array.isArray(waypoints) || waypoints.length < 2) {
      throw new DomainError(
        'VALIDATION_ERROR',
        'Se requieren al menos 2 puntos geográficos para calcular una ruta.'
      );
    }

    const validatedPairs = waypoints.map((point) => {
      const valid = validateCoordinates(point.latitude, point.longitude);
      return `${valid.longitude.toFixed(6)},${valid.latitude.toFixed(6)}`;
    });

    const url = `${OSRM_BASE_URL}${validatedPairs.join(';')}?overview=full&geometries=geojson`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);

    try {
      const response = await this.fetchImpl(url, { signal: controller.signal });
      if (!response.ok) {
        throw new Error(`OSRM HTTP ${response.status}: ${response.statusText}`);
      }

      const payload = (await response.json()) as OsrmApiResponse;
      const route = payload.routes?.[0];
      const rawCoords = route?.geometry?.coordinates;
      if (!route || !Array.isArray(rawCoords) || rawCoords.length < 2) {
        throw new Error('OSRM no devolvió una geometría de ruta válida.');
      }

      const coordinates: Array<[number, number]> = rawCoords.map(([lng, lat]) => [lat, lng]);
      const distanceKm = Number((route.distance / 1000).toFixed(2));
      const durationMinutes = Math.max(1, Math.round(route.duration / 60));

      return {
        coordinates,
        distanceKm,
        durationMinutes,
        isStreetLevel: true,
      };
    } finally {
      clearTimeout(timer);
    }
  }
}
