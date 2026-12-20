import { DOMAIN_LIMITS, DomainError } from './entities';

export interface GeoPoint {
  latitude: number;
  longitude: number;
}

export interface RouteStop extends GeoPoint {
  branchId: string;
  code: string;
  name: string;
  zone: string;
  address: string;
}

export interface NavigationChunkUrl {
  legIndex: number;
  startStopNumber: number;
  endStopNumber: number;
  stopCount: number;
  googleMapsUrl: string;
}

const EARTH_RADIUS_KM = 6371;
const DEG_TO_RAD = Math.PI / 180;
const TWO_OPT_EPSILON_KM = 1e-6;
const MAX_TWO_OPT_ITERATIONS = 100;

const COORD_PATTERNS: RegExp[] = [
  /@(-?\d{1,2}(?:\.\d+)?),\s*(-?\d{1,3}(?:\.\d+)?)/,
  /[?&](?:q|query|ll|destination)=(-?\d{1,2}(?:\.\d+)?),\s*(-?\d{1,3}(?:\.\d+)?)/i,
  /^\s*(-?\d{1,2}(?:\.\d+)?)\s*,\s*(-?\d{1,3}(?:\.\d+)?)\s*$/,
];

export function validateCoordinates(latitude: number, longitude: number): GeoPoint {
  if (
    typeof latitude !== 'number' ||
    typeof longitude !== 'number' ||
    !Number.isFinite(latitude) ||
    !Number.isFinite(longitude) ||
    latitude < -90 ||
    latitude > 90 ||
    longitude < -180 ||
    longitude > 180
  ) {
    throw new DomainError(
      'VALIDATION_ERROR',
      'Coordenadas geográficas inválidas (latitud debe estar entre -90 y 90, longitud entre -180 y 180).'
    );
  }
  return { latitude, longitude };
}

export function parseCoordinatesFromText(raw: string): GeoPoint | null {
  if (typeof raw !== 'string') {
    return null;
  }
  const trimmed = raw.trim();
  if (!trimmed) {
    return null;
  }

  for (const pattern of COORD_PATTERNS) {
    const match = pattern.exec(trimmed);
    if (match) {
      const lat = Number(match[1]);
      const lng = Number(match[2]);
      try {
        return validateCoordinates(lat, lng);
      } catch {
        return null;
      }
    }
  }
  return null;
}

export function calculateHaversineDistanceKm(a: GeoPoint, b: GeoPoint): number {
  const validA = validateCoordinates(a.latitude, a.longitude);
  const validB = validateCoordinates(b.latitude, b.longitude);

  const dLat = (validB.latitude - validA.latitude) * DEG_TO_RAD;
  const dLng = (validB.longitude - validA.longitude) * DEG_TO_RAD;
  const lat1 = validA.latitude * DEG_TO_RAD;
  const lat2 = validB.latitude * DEG_TO_RAD;

  const sinHalfLat = Math.sin(dLat / 2);
  const sinHalfLng = Math.sin(dLng / 2);
  const h =
    sinHalfLat * sinHalfLat +
    Math.cos(lat1) * Math.cos(lat2) * sinHalfLng * sinHalfLng;

  return 2 * EARTH_RADIUS_KM * Math.atan2(Math.sqrt(h), Math.sqrt(Math.max(0, 1 - h)));
}

export function calculateTotalPathDistanceKm(
  origin: GeoPoint,
  stops: GeoPoint[],
  returnToOrigin = false
): number {
  const validOrigin = validateCoordinates(origin.latitude, origin.longitude);
  if (stops.length === 0) {
    return 0;
  }

  let total = 0;
  let current = validOrigin;
  for (const stop of stops) {
    total += calculateHaversineDistanceKm(current, stop);
    current = stop;
  }
  if (returnToOrigin) {
    total += calculateHaversineDistanceKm(current, validOrigin);
  }
  return total;
}

function buildNearestNeighborOrder(origin: GeoPoint, stops: RouteStop[]): RouteStop[] {
  const remaining = stops.slice();
  const ordered: RouteStop[] = [];
  let current: GeoPoint = origin;

  while (remaining.length > 0) {
    let bestIdx = 0;
    let bestDist = calculateHaversineDistanceKm(current, remaining[0]!);
    for (let i = 1; i < remaining.length; i += 1) {
      const d = calculateHaversineDistanceKm(current, remaining[i]!);
      if (d < bestDist) {
        bestDist = d;
        bestIdx = i;
      }
    }
    const [picked] = remaining.splice(bestIdx, 1);
    ordered.push(picked!);
    current = picked!;
  }
  return ordered;
}

function applyTwoOptImprovement(
  origin: GeoPoint,
  route: RouteStop[],
  returnToOrigin: boolean
): RouteStop[] {
  if (route.length < 3) {
    return route;
  }

  let best = route.slice();
  let bestDist = calculateTotalPathDistanceKm(origin, best, returnToOrigin);
  let improved = true;
  let iterations = 0;

  while (improved && iterations < MAX_TWO_OPT_ITERATIONS) {
    improved = false;
    iterations += 1;

    for (let i = 0; i < best.length - 1; i += 1) {
      for (let j = i + 1; j < best.length; j += 1) {
        const candidate = [
          ...best.slice(0, i),
          ...best.slice(i, j + 1).reverse(),
          ...best.slice(j + 1),
        ];
        const candidateDist = calculateTotalPathDistanceKm(origin, candidate, returnToOrigin);
        if (candidateDist + TWO_OPT_EPSILON_KM < bestDist) {
          best = candidate;
          bestDist = candidateDist;
          improved = true;
        }
      }
    }
  }
  return best;
}

export function optimizeStopsOrder(
  origin: GeoPoint,
  stops: RouteStop[],
  options?: { returnToOrigin?: boolean }
): RouteStop[] {
  const validOrigin = validateCoordinates(origin.latitude, origin.longitude);
  if (stops.length <= 1) {
    return stops.map((s) => ({ ...s }));
  }

  for (const s of stops) {
    validateCoordinates(s.latitude, s.longitude);
  }

  const returnToOrigin = Boolean(options?.returnToOrigin);
  const initialOrder = buildNearestNeighborOrder(validOrigin, stops);
  return applyTwoOptImprovement(validOrigin, initialOrder, returnToOrigin);
}

function formatPointPair(point: GeoPoint): string {
  const valid = validateCoordinates(point.latitude, point.longitude);
  return `${valid.latitude.toFixed(6)},${valid.longitude.toFixed(6)}`;
}

export function buildWazeNavigationUrl(point: GeoPoint): string {
  const pair = formatPointPair(point);
  return `https://waze.com/ul?ll=${encodeURIComponent(pair)}&navigate=yes`;
}

export function buildGoogleMapsSingleUrl(point: GeoPoint): string {
  const pair = formatPointPair(point);
  return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(pair)}&travelmode=driving`;
}

export function buildExternalNavigationLinks(
  origin: GeoPoint,
  orderedStops: RouteStop[],
  maxWaypointsPerLeg: number = DOMAIN_LIMITS.MAX_WAYPOINTS_PER_GMAPS_URL
): NavigationChunkUrl[] {
  const validOrigin = validateCoordinates(origin.latitude, origin.longitude);
  if (orderedStops.length === 0) {
    return [];
  }

  const safeMaxWaypoints = Math.max(1, Math.trunc(maxWaypointsPerLeg));
  const chunkCapacity = safeMaxWaypoints + 1;
  const chunks: NavigationChunkUrl[] = [];

  for (let startIdx = 0; startIdx < orderedStops.length; startIdx += chunkCapacity) {
    const legStops = orderedStops.slice(startIdx, startIdx + chunkCapacity);
    const legOrigin: GeoPoint = startIdx === 0 ? validOrigin : orderedStops[startIdx - 1]!;
    const destination = legStops[legStops.length - 1]!;
    const intermediate = legStops.slice(0, -1);

    const params = new URLSearchParams();
    params.set('api', '1');
    params.set('origin', formatPointPair(legOrigin));
    params.set('destination', formatPointPair(destination));
    if (intermediate.length > 0) {
      params.set(
        'waypoints',
        intermediate.map((stop) => formatPointPair(stop)).join('|')
      );
    }
    params.set('travelmode', 'driving');

    chunks.push({
      legIndex: chunks.length + 1,
      startStopNumber: startIdx + 1,
      endStopNumber: startIdx + legStops.length,
      stopCount: legStops.length,
      googleMapsUrl: `https://www.google.com/maps/dir/?${params.toString()}`,
    });
  }

  return chunks;
}
