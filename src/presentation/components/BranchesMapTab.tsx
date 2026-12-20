import React, { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import {
  ArrowDown,
  ArrowUp,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Compass,
  Crosshair,
  ExternalLink,
  ListChecks,
  MapPin,
  Navigation,
  Plus,
  Route,
  Search,
  Trash2,
  Truck,
  Warehouse,
} from 'lucide-react';
import type {
  PlannedRouteResult,
  RoutePlannerService,
} from '../../application/routePlannerService';
import type { Branch, InventorySnapshot } from '../../domain/entities';
import {
  buildWazeNavigationUrl,
  type GeoPoint,
} from '../../domain/geo';
import type { ResolvedTheme } from '../themeHelper';

interface BranchesMapTabProps {
  theme: ResolvedTheme;
  snapshot: InventorySnapshot;
  routePlanner: RoutePlannerService;
  onCreateBranchAtCoords: (coords: GeoPoint) => void;
  onUpdateBranchCoords: (branch: Branch, coords: GeoPoint) => void;
  onUpdateWarehouseCoords: (coords: GeoPoint) => void;
  onEditBranch: (branch: Branch) => void;
  onOpenDelivery: (branchId: string) => void;
  onOpenAudit: (branchId: string) => void;
}

type MapMode = 'explore' | 'place' | 'route';
type OriginMode = 'gps' | 'warehouse' | 'first';

const DEFAULT_RD_CENTER: [number, number] = [18.4539, -69.3086];
const DEFAULT_RD_ZOOM = 12;

const LIGHT_TILE_URL = 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png';
const DARK_TILE_URL = 'https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png';

function hasCoords(branch: Branch): branch is Branch & { latitude: number; longitude: number } {
  return (
    typeof branch.latitude === 'number' &&
    typeof branch.longitude === 'number' &&
    Number.isFinite(branch.latitude) &&
    Number.isFinite(branch.longitude)
  );
}

function escapeHtml(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function createPinIcon(label: string, bgColor: string, borderColor: string): L.DivIcon {
  const safeLabel = escapeHtml(label);
  return L.divIcon({
    className: 'alr-map-pin',
    html: `<div style="display:inline-flex;align-items:center;justify-content:center;min-width:28px;height:28px;padding:0 7px;border-radius:9999px;background:${bgColor};color:#ffffff;font:700 11px/1 system-ui,sans-serif;border:2px solid ${borderColor};box-shadow:0 3px 10px rgba(15,23,42,0.45);white-space:nowrap;">${safeLabel}</div>`,
    iconSize: [34, 28],
    iconAnchor: [17, 14],
  });
}

function requestCurrentPosition(): Promise<GeoPoint> {
  return new Promise((resolve, reject) => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      reject(new Error('Tu navegador no soporta GPS (Geolocation).'));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) =>
        resolve({
          latitude: Number(pos.coords.latitude.toFixed(6)),
          longitude: Number(pos.coords.longitude.toFixed(6)),
        }),
      (err) => {
        if (err.code === err.PERMISSION_DENIED) {
          reject(new Error('Permiso de ubicación denegado. Activa el GPS en el navegador.'));
        } else {
          reject(new Error('No se pudo obtener tu ubicación GPS actual.'));
        }
      },
      { enableHighAccuracy: true, timeout: 10_000, maximumAge: 15_000 }
    );
  });
}

export const BranchesMapTab: React.FC<BranchesMapTabProps> = ({
  theme,
  snapshot,
  routePlanner,
  onCreateBranchAtCoords,
  onUpdateBranchCoords,
  onUpdateWarehouseCoords,
  onEditBranch,
  onOpenDelivery,
  onOpenAudit,
}) => {
  const [mapMode, setMapMode] = useState<MapMode>('explore');
  const [searchQuery, setSearchQuery] = useState('');
  const [zoneFilter, setZoneFilter] = useState('');
  const [selectedBranchIds, setSelectedBranchIds] = useState<string[]>([]);
  const [focusedBranchId, setFocusedBranchId] = useState<string | null>(null);
  const [assigningBranchId, setAssigningBranchId] = useState<string | null>(null);
  const [showChecklist, setShowChecklist] = useState(false);

  const [originMode, setOriginMode] = useState<OriginMode>('gps');
  const [gpsPosition, setGpsPosition] = useState<GeoPoint | null>(null);
  const [optimizeOrder, setOptimizeOrder] = useState(true);
  const [returnToOrigin, setReturnToOrigin] = useState(false);
  const [plannedRoute, setPlannedRoute] = useState<PlannedRouteResult | null>(null);
  const [visitedStopIds, setVisitedStopIds] = useState<Record<string, boolean>>({});
  const [isPlanning, setIsPlanning] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const tileLayerRef = useRef<L.TileLayer | null>(null);
  const markersLayerRef = useRef<L.LayerGroup | null>(null);
  const routeLayerRef = useRef<L.LayerGroup | null>(null);
  const hasFittedInitialBoundsRef = useRef(false);

  const activeBranches = useMemo(
    () => snapshot.branches.filter((b) => b.isActive),
    [snapshot.branches]
  );

  const zones = useMemo(
    () => Array.from(new Set(activeBranches.map((b) => b.zone))).sort(),
    [activeBranches]
  );

  const filteredBranches = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return activeBranches.filter((b) => {
      if (zoneFilter && b.zone !== zoneFilter) return false;
      if (q) {
        const hay = `${b.code} ${b.name} ${b.zone} ${b.address}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [activeBranches, searchQuery, zoneFilter]);

  const locatedBranches = useMemo(
    () => filteredBranches.filter(hasCoords),
    [filteredBranches]
  );

  const unlocatedBranches = useMemo(
    () => filteredBranches.filter((b) => !hasCoords(b)),
    [filteredBranches]
  );

  const selectedSet = useMemo(() => new Set(selectedBranchIds), [selectedBranchIds]);

  const routeOrderByBranchId = useMemo(() => {
    const map = new Map<string, number>();
    if (plannedRoute) {
      for (const stop of plannedRoute.orderedStops) {
        map.set(stop.branchId, stop.order);
      }
    } else {
      selectedBranchIds.forEach((id, index) => map.set(id, index + 1));
    }
    return map;
  }, [plannedRoute, selectedBranchIds]);

  const focusedBranch = useMemo(
    () => activeBranches.find((b) => b.id === focusedBranchId) ?? null,
    [activeBranches, focusedBranchId]
  );

  const assigningBranch = useMemo(
    () => activeBranches.find((b) => b.id === assigningBranchId) ?? null,
    [activeBranches, assigningBranchId]
  );

  const warehouseHasCoords =
    typeof snapshot.warehouse.latitude === 'number' &&
    typeof snapshot.warehouse.longitude === 'number';

  const mapClickStateRef = useRef({
    mapMode,
    assigningBranch,
    onCreateBranchAtCoords,
    onUpdateBranchCoords,
  });
  mapClickStateRef.current = {
    mapMode,
    assigningBranch,
    onCreateBranchAtCoords,
    onUpdateBranchCoords,
  };

  // Initialize Leaflet map once
  useEffect(() => {
    if (!mapContainerRef.current || mapRef.current) return;

    const map = L.map(mapContainerRef.current, {
      center: DEFAULT_RD_CENTER,
      zoom: DEFAULT_RD_ZOOM,
      zoomControl: true,
    });

    const markersLayer = L.layerGroup().addTo(map);
    const routeLayer = L.layerGroup().addTo(map);

    map.on('click', (event: L.LeafletMouseEvent) => {
      const {
        mapMode: mode,
        assigningBranch: targetBranch,
        onCreateBranchAtCoords: createCb,
        onUpdateBranchCoords: updateCb,
      } = mapClickStateRef.current;

      if (mode !== 'place') return;

      const coords: GeoPoint = {
        latitude: Number(event.latlng.lat.toFixed(6)),
        longitude: Number(event.latlng.lng.toFixed(6)),
      };

      if (targetBranch) {
        updateCb(targetBranch, coords);
        setAssigningBranchId(null);
        setMapMode('explore');
        setStatusMessage(
          `Ubicación asignada a ${targetBranch.code} (${coords.latitude}, ${coords.longitude}).`
        );
      } else {
        createCb(coords);
      }
    });

    mapRef.current = map;
    markersLayerRef.current = markersLayer;
    routeLayerRef.current = routeLayer;

    return () => {
      map.remove();
      mapRef.current = null;
      tileLayerRef.current = null;
      markersLayerRef.current = null;
      routeLayerRef.current = null;
    };
  }, []);

  // Swap tile layer dynamically on light/dark theme change
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (tileLayerRef.current) {
      map.removeLayer(tileLayerRef.current);
    }

    const nextTileLayer = L.tileLayer(theme === 'dark' ? DARK_TILE_URL : LIGHT_TILE_URL, {
      attribution:
        theme === 'dark' ? '&copy; OpenStreetMap &copy; CARTO' : '&copy; OpenStreetMap',
      maxZoom: 19,
    });
    nextTileLayer.addTo(map);
    nextTileLayer.bringToBack();
    tileLayerRef.current = nextTileLayer;
  }, [theme]);

  const toggleSelectBranch = (branchId: string) => {
    setPlannedRoute(null);
    setSelectedBranchIds((prev) =>
      prev.includes(branchId) ? prev.filter((id) => id !== branchId) : [...prev, branchId]
    );
  };

  // Render markers on Leaflet layer
  useEffect(() => {
    const map = mapRef.current;
    const markersLayer = markersLayerRef.current;
    if (!map || !markersLayer) return;

    markersLayer.clearLayers();
    const boundsPoints: Array<[number, number]> = [];

    if (warehouseHasCoords) {
      const whLat = snapshot.warehouse.latitude!;
      const whLng = snapshot.warehouse.longitude!;
      boundsPoints.push([whLat, whLng]);
      const whMarker = L.marker([whLat, whLng], {
        icon: createPinIcon('ALM', '#0b1f3a', '#facc15'),
        zIndexOffset: 500,
      });
      whMarker.bindTooltip(`${snapshot.warehouse.name} (Almacén Central)`);
      whMarker.addTo(markersLayer);
    }

    if (gpsPosition) {
      const gpsMarker = L.circleMarker([gpsPosition.latitude, gpsPosition.longitude], {
        radius: 8,
        color: '#ffffff',
        weight: 3,
        fillColor: '#3b82f6',
        fillOpacity: 0.95,
      });
      gpsMarker.bindTooltip('Mi ubicación GPS');
      gpsMarker.addTo(markersLayer);
    }

    for (const branch of locatedBranches) {
      boundsPoints.push([branch.latitude, branch.longitude]);
      const isSelected = selectedSet.has(branch.id);
      const stopOrder = routeOrderByBranchId.get(branch.id);
      const label = stopOrder ? `#${stopOrder}` : branch.code;
      const bgColor = isSelected
        ? '#2563eb'
        : branch.lastAuditDate
          ? '#059669'
          : '#d97706';
      const borderColor = isSelected ? '#bfdbfe' : '#ffffff';

      const marker = L.marker([branch.latitude, branch.longitude], {
        icon: createPinIcon(label, bgColor, borderColor),
        zIndexOffset: isSelected ? 400 : 100,
      });
      marker.bindTooltip(`${branch.code} — ${branch.name}`);
      marker.on('click', () => {
        if (mapMode === 'route') {
          toggleSelectBranch(branch.id);
        } else {
          setFocusedBranchId(branch.id);
        }
      });
      marker.addTo(markersLayer);
    }

    if (!hasFittedInitialBoundsRef.current && boundsPoints.length > 0) {
      hasFittedInitialBoundsRef.current = true;
      if (boundsPoints.length === 1) {
        map.setView(boundsPoints[0]!, 15);
      } else {
        map.fitBounds(boundsPoints, { padding: [36, 36], maxZoom: 15 });
      }
    }
  }, [
    locatedBranches,
    selectedSet,
    routeOrderByBranchId,
    mapMode,
    warehouseHasCoords,
    snapshot.warehouse.latitude,
    snapshot.warehouse.longitude,
    snapshot.warehouse.name,
    gpsPosition,
  ]);

  // Render route polyline on Leaflet layer
  useEffect(() => {
    const map = mapRef.current;
    const routeLayer = routeLayerRef.current;
    if (!map || !routeLayer) return;

    routeLayer.clearLayers();
    if (!plannedRoute || plannedRoute.polyline.length < 2) return;

    const line = L.polyline(plannedRoute.polyline, {
      color: plannedRoute.isStreetLevel
        ? theme === 'dark'
          ? '#60a5fa'
          : '#2563eb'
        : '#38bdf8',
      weight: 5,
      opacity: 0.9,
      dashArray: plannedRoute.isStreetLevel ? undefined : '8 8',
    });
    line.addTo(routeLayer);
    map.fitBounds(line.getBounds(), { padding: [36, 36], maxZoom: 15 });
  }, [plannedRoute, theme]);

  const handlePlanRoute = async (overrideIds?: string[], overrideOptimize?: boolean) => {
    const idsToPlan = overrideIds ?? selectedBranchIds;
    if (idsToPlan.length === 0) {
      setErrorMsg('Selecciona al menos una banca ubicada en el mapa para planificar la ruta.');
      return;
    }

    setErrorMsg(null);
    setStatusMessage(null);
    setIsPlanning(true);

    try {
      let origin: GeoPoint | null = null;
      let useWarehouseAsOrigin = false;

      if (originMode === 'gps') {
        try {
          const pos = gpsPosition ?? (await requestCurrentPosition());
          setGpsPosition(pos);
          origin = pos;
        } catch {
          if (warehouseHasCoords) {
            useWarehouseAsOrigin = true;
            setStatusMessage('GPS no disponible; usando Almacén Central como punto de partida.');
          } else {
            setStatusMessage('GPS no disponible; saliendo desde la primera banca seleccionada.');
          }
        }
      } else if (originMode === 'warehouse') {
        if (warehouseHasCoords) {
          useWarehouseAsOrigin = true;
        } else {
          setStatusMessage('El almacén aún no tiene GPS fijado; saliendo desde la primera banca.');
        }
      }

      const result = await routePlanner.planMultiBranchRoute(snapshot, {
        origin,
        useWarehouseAsOrigin,
        branchIds: idsToPlan,
        optimizeOrder: overrideOptimize ?? optimizeOrder,
        returnToOrigin,
      });

      setPlannedRoute(result);
      setSelectedBranchIds(result.orderedStops.map((s) => s.branchId));
      setVisitedStopIds({});
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Error al planificar la ruta.');
    } finally {
      setIsPlanning(false);
    }
  };

  const handleMoveStop = (index: number, direction: -1 | 1) => {
    if (!plannedRoute) return;
    const nextIdx = index + direction;
    if (nextIdx < 0 || nextIdx >= plannedRoute.orderedStops.length) return;
    const reorderedIds = plannedRoute.orderedStops.map((s) => s.branchId);
    const [moved] = reorderedIds.splice(index, 1);
    reorderedIds.splice(nextIdx, 0, moved!);
    setOptimizeOrder(false);
    void handlePlanRoute(reorderedIds, false);
  };

  const handleSelectAllFilteredLocated = () => {
    const ids = locatedBranches.map((b) => b.id);
    setSelectedBranchIds(ids);
    setPlannedRoute(null);
    setMapMode('route');
    setStatusMessage(`${ids.length} bancas seleccionadas para ruta.`);
  };

  const handleSelectPendingAudit = () => {
    const ids = locatedBranches.filter((b) => !b.lastAuditDate).map((b) => b.id);
    setSelectedBranchIds(ids);
    setPlannedRoute(null);
    setMapMode('route');
    setStatusMessage(`${ids.length} bancas pendientes de levantamiento seleccionadas.`);
  };

  const handleCaptureGpsForNewBranch = async () => {
    setErrorMsg(null);
    try {
      const pos = await requestCurrentPosition();
      setGpsPosition(pos);
      mapRef.current?.setView([pos.latitude, pos.longitude], 16);
      onCreateBranchAtCoords(pos);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Error al obtener GPS.');
    }
  };

  const handleAssignGpsToBranch = async (branch: Branch) => {
    setErrorMsg(null);
    try {
      const pos = await requestCurrentPosition();
      setGpsPosition(pos);
      onUpdateBranchCoords(branch, pos);
      mapRef.current?.setView([pos.latitude, pos.longitude], 16);
      setStatusMessage(`GPS guardado en ${branch.code} (${pos.latitude}, ${pos.longitude}).`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Error al obtener GPS.');
    }
  };

  const handleSetWarehouseGps = async () => {
    setErrorMsg(null);
    try {
      const pos = await requestCurrentPosition();
      setGpsPosition(pos);
      onUpdateWarehouseCoords(pos);
      mapRef.current?.setView([pos.latitude, pos.longitude], 15);
      setStatusMessage(`Ubicación del Almacén Central guardada (${pos.latitude}, ${pos.longitude}).`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Error al obtener GPS.');
    }
  };

  const handleCenterOnMe = async () => {
    setErrorMsg(null);
    try {
      const pos = await requestCurrentPosition();
      setGpsPosition(pos);
      mapRef.current?.setView([pos.latitude, pos.longitude], 15);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'No se pudo centrar en tu GPS.');
    }
  };

  return (
    <div className="space-y-3">
      {/* Encabezado y modos */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-extrabold text-slate-900 dark:text-slate-100">
            Mapa de Bancas y Planificador de Rutas
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {locatedBranches.length} en mapa · {unlocatedBranches.length} sin ubicación ·{' '}
            {selectedBranchIds.length} seleccionadas
          </p>
        </div>
        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => void handleCaptureGpsForNewBranch()}
            className="flex items-center gap-1 rounded-xl bg-blue-600 px-3 py-2 text-xs font-bold text-white shadow-xs hover:bg-blue-700 dark:hover:bg-blue-500"
          >
            <Plus className="h-3.5 w-3.5" /> Nueva en mi GPS
          </button>
          <button
            type="button"
            onClick={() => void handleSetWarehouseGps()}
            className="flex items-center gap-1 rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-xs font-bold text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
            title="Fijar coordenadas actuales como Almacén Central"
          >
            <Warehouse className="h-3.5 w-3.5 text-[#0b1f3a] dark:text-amber-400" /> GPS Almacén
          </button>
        </div>
      </div>

      {/* Selector de modo del mapa */}
      <div className="grid grid-cols-3 gap-1.5 rounded-xl bg-slate-200 p-1 dark:bg-slate-800">
        {(
          [
            ['explore', 'Explorar', Compass],
            ['place', '+ Ubicar en Mapa', MapPin],
            ['route', `Ruta (${selectedBranchIds.length})`, Route],
          ] as const
        ).map(([modeKey, label, Icon]) => (
          <button
            key={modeKey}
            type="button"
            onClick={() => {
              setMapMode(modeKey);
              if (modeKey !== 'place') setAssigningBranchId(null);
            }}
            className={`flex items-center justify-center gap-1 rounded-lg py-2 text-xs font-extrabold transition ${
              mapMode === modeKey
                ? 'bg-white text-[#0b1f3a] shadow-xs dark:bg-slate-950 dark:text-blue-400'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            <Icon className="h-3.5 w-3.5" />
            <span>{label}</span>
          </button>
        ))}
      </div>

      {/* Buscador y selección múltiple rápida */}
      <div className="space-y-2 rounded-2xl border border-slate-200 bg-white p-3 shadow-xs dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-col gap-2 sm:flex-row">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-slate-400 dark:text-slate-500" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Buscar banca por nombre, código o zona..."
              className="w-full rounded-xl border border-slate-300 bg-slate-50 py-2 pr-3 pl-9 text-sm text-slate-900 placeholder:text-slate-400 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-500"
            />
          </div>
          <select
            value={zoneFilter}
            onChange={(e) => setZoneFilter(e.target.value)}
            className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
          >
            <option value="">Todas las zonas ({zones.length})</option>
            {zones.map((z) => (
              <option key={z} value={z}>
                {z}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={handleSelectAllFilteredLocated}
            disabled={locatedBranches.length === 0}
            className="rounded-lg bg-blue-50 px-2.5 py-1.5 text-xs font-bold text-blue-800 disabled:opacity-40 dark:bg-blue-950/60 dark:text-blue-300 dark:ring-1 dark:ring-blue-900"
          >
            Seleccionar visibles ({locatedBranches.length})
          </button>
          <button
            type="button"
            onClick={handleSelectPendingAudit}
            disabled={locatedBranches.length === 0}
            className="rounded-lg bg-amber-50 px-2.5 py-1.5 text-xs font-bold text-amber-800 disabled:opacity-40 dark:bg-amber-950/50 dark:text-amber-300 dark:ring-1 dark:ring-amber-900"
          >
            Pendientes levantar
          </button>
          <button
            type="button"
            onClick={() => setShowChecklist((v) => !v)}
            className="flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            <ListChecks className="h-3.5 w-3.5" />
            Lista múltiple
          </button>
          {selectedBranchIds.length > 0 && (
            <button
              type="button"
              onClick={() => {
                setSelectedBranchIds([]);
                setPlannedRoute(null);
              }}
              className="flex items-center gap-1 rounded-lg bg-red-50 px-2.5 py-1.5 text-xs font-bold text-red-700 dark:bg-red-950/50 dark:text-red-300"
            >
              <Trash2 className="h-3.5 w-3.5" /> Limpiar
            </button>
          )}
        </div>
      </div>

      {/* Banners informativos de modo / error */}
      {mapMode === 'place' && (
        <div className="flex items-center justify-between gap-2 rounded-xl border border-blue-300 bg-blue-50 px-3.5 py-2.5 text-xs font-bold text-blue-900 dark:border-blue-800 dark:bg-blue-950/50 dark:text-blue-200">
          <span>
            {assigningBranch
              ? `Toca en el mapa la ubicación exacta de ${assigningBranch.code} — ${assigningBranch.name}`
              : 'Toca cualquier punto del mapa para crear una nueva banca en esa ubicación.'}
          </span>
          {assigningBranch && (
            <button
              type="button"
              onClick={() => setAssigningBranchId(null)}
              className="underline"
            >
              Cancelar
            </button>
          )}
        </div>
      )}

      {mapMode === 'route' && (
        <div className="rounded-xl border border-indigo-200 bg-indigo-50 px-3.5 py-2 text-xs font-semibold text-indigo-900 dark:border-indigo-900/70 dark:bg-indigo-950/45 dark:text-indigo-200">
          Toca varios marcadores en el mapa (o usa &quot;Lista múltiple&quot;) para seleccionar las bancas y luego pulsa <strong>Planificar Ruta</strong>.
        </div>
      )}

      {errorMsg && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-bold text-red-700 dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-300">
          {errorMsg}
        </div>
      )}

      {statusMessage && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-bold text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/50 dark:text-emerald-300">
          {statusMessage}
        </div>
      )}

      {/* Contenedor del Mapa Leaflet */}
      <div className="relative overflow-hidden rounded-2xl border border-slate-300 bg-slate-200 shadow-sm dark:border-slate-700 dark:bg-slate-900">
        <div ref={mapContainerRef} className="z-10 h-[360px] w-full sm:h-[430px]" />
        <button
          type="button"
          onClick={() => void handleCenterOnMe()}
          className="absolute right-3 bottom-3 z-[400] flex items-center gap-1 rounded-xl bg-white px-3 py-2 text-xs font-extrabold text-slate-800 shadow-lg ring-1 ring-slate-300 dark:bg-slate-900 dark:text-slate-100 dark:ring-slate-700"
        >
          <Crosshair className="h-4 w-4 text-blue-600 dark:text-blue-400" /> Mi GPS
        </button>
      </div>

      {/* Leyenda rápida */}
      <div className="flex flex-wrap items-center gap-3 px-1 text-[11px] font-semibold text-slate-600 dark:text-slate-400">
        <span className="flex items-center gap-1">
          <span className="h-2.5 w-2.5 rounded-full bg-emerald-600" /> Auditada
        </span>
        <span className="flex items-center gap-1">
          <span className="h-2.5 w-2.5 rounded-full bg-amber-600" /> Pendiente levantamiento
        </span>
        <span className="flex items-center gap-1">
          <span className="h-2.5 w-2.5 rounded-full bg-blue-600" /> En ruta (#1..#N)
        </span>
        <span className="flex items-center gap-1">
          <span className="h-2.5 w-2.5 rounded-full bg-[#0b1f3a] ring-1 ring-amber-400" /> Almacén
        </span>
      </div>

      {/* Tarjeta de banca enfocada en modo Explorar */}
      {focusedBranch && mapMode === 'explore' && (
        <div className="rounded-2xl border border-blue-200 bg-white p-3.5 shadow-sm dark:border-blue-900/70 dark:bg-slate-900">
          <div className="flex items-start justify-between gap-2">
            <div>
              <span className="rounded bg-[#0b1f3a] px-2 py-0.5 text-xs font-extrabold text-white dark:bg-blue-950 dark:text-blue-200 dark:ring-1 dark:ring-blue-800">
                {focusedBranch.code}
              </span>
              <span className="ml-1.5 text-xs font-semibold text-slate-500 dark:text-slate-400">
                {focusedBranch.zone}
              </span>
              <h3 className="mt-1 text-sm font-extrabold text-slate-900 dark:text-slate-100">
                {focusedBranch.name}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {focusedBranch.address || 'Sin dirección'} · Últ. entrega:{' '}
                {focusedBranch.lastDeliveryDate ?? 'Ninguna'} · Últ. lev.:{' '}
                {focusedBranch.lastAuditDate ?? 'Pendiente'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setFocusedBranchId(null)}
              className="text-xs font-bold text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
            >
              Cerrar
            </button>
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => toggleSelectBranch(focusedBranch.id)}
              className={`rounded-xl px-3 py-2 text-xs font-bold ${
                selectedSet.has(focusedBranch.id)
                  ? 'bg-red-100 text-red-700 dark:bg-red-950/60 dark:text-red-300'
                  : 'bg-indigo-600 text-white hover:bg-indigo-500'
              }`}
            >
              {selectedSet.has(focusedBranch.id) ? 'Quitar de ruta' : '+ Agregar a ruta'}
            </button>
            <button
              type="button"
              onClick={() => onOpenDelivery(focusedBranch.id)}
              className="flex items-center gap-1 rounded-xl bg-blue-600 px-3 py-2 text-xs font-bold text-white"
            >
              <Truck className="h-3.5 w-3.5" /> Entregar
            </button>
            <button
              type="button"
              onClick={() => onOpenAudit(focusedBranch.id)}
              className="flex items-center gap-1 rounded-xl bg-emerald-700 px-3 py-2 text-xs font-bold text-white dark:bg-emerald-600"
            >
              <ClipboardCheck className="h-3.5 w-3.5" /> Levantar
            </button>
            {hasCoords(focusedBranch) && (
              <a
                href={buildWazeNavigationUrl({
                  latitude: focusedBranch.latitude,
                  longitude: focusedBranch.longitude,
                })}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center gap-1 rounded-xl border border-slate-300 px-3 py-2 text-xs font-bold text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              >
                <Navigation className="h-3.5 w-3.5 text-sky-600 dark:text-sky-400" /> Waze
              </a>
            )}
            <button
              type="button"
              onClick={() => onEditBranch(focusedBranch)}
              className="rounded-xl border border-slate-300 px-3 py-2 text-xs font-bold text-slate-700 dark:border-slate-700 dark:text-slate-200"
            >
              Editar
            </button>
          </div>
        </div>
      )}

      {/* Lista múltiple con checkboxes */}
      {showChecklist && (
        <section className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
          <h3 className="mb-2 text-xs font-extrabold text-slate-700 uppercase dark:text-slate-300">
            Selección múltiple de bancas ubicadas ({locatedBranches.length})
          </h3>
          {locatedBranches.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Aún no hay bancas con coordenadas en este filtro.
            </p>
          ) : (
            <div className="max-h-56 space-y-1.5 overflow-y-auto">
              {locatedBranches.map((b) => {
                const checked = selectedSet.has(b.id);
                return (
                  <label
                    key={b.id}
                    className={`flex cursor-pointer items-center justify-between rounded-xl border px-3 py-2 text-xs ${
                      checked
                        ? 'border-blue-500 bg-blue-50 dark:border-blue-500 dark:bg-blue-950/40'
                        : 'border-slate-200 dark:border-slate-800 dark:bg-slate-800/40'
                    }`}
                  >
                    <div>
                      <strong className="text-slate-900 dark:text-slate-100">
                        {b.code} — {b.name}
                      </strong>
                      <span className="ml-2 text-slate-500 dark:text-slate-400">{b.zone}</span>
                    </div>
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleSelectBranch(b.id)}
                      className="h-4 w-4 accent-blue-600"
                    />
                  </label>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* Panel Planificador de Ruta */}
      <section className="space-y-3 rounded-2xl border border-blue-200 bg-white p-4 shadow-xs dark:border-blue-900/60 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-[#0b1f3a] dark:text-slate-100">
            <Route className="h-5 w-5 text-blue-600 dark:text-blue-400" />
            <h3 className="text-sm font-extrabold">
              Planificador de Ruta ({selectedBranchIds.length} seleccionadas)
            </h3>
          </div>
          <button
            type="button"
            disabled={selectedBranchIds.length === 0 || isPlanning}
            onClick={() => void handlePlanRoute()}
            className="flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2.5 text-xs font-extrabold text-white shadow-sm hover:bg-blue-700 disabled:opacity-50 dark:hover:bg-blue-500"
          >
            <Navigation className="h-4 w-4" />
            {isPlanning ? 'Calculando ruta...' : 'Planificar Ruta Óptima'}
          </button>
        </div>

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          <div>
            <label className="mb-1 block text-[11px] font-bold text-slate-600 dark:text-slate-400">
              Punto de Partida
            </label>
            <select
              value={originMode}
              onChange={(e) => setOriginMode(e.target.value as OriginMode)}
              className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs font-semibold text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            >
              <option value="gps">Mi ubicación GPS actual</option>
              <option value="warehouse">
                Almacén Central {warehouseHasCoords ? '✓' : '(sin GPS)'}
              </option>
              <option value="first">Primera banca seleccionada</option>
            </select>
          </div>
          <label className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-200">
            <input
              type="checkbox"
              checked={optimizeOrder}
              onChange={(e) => setOptimizeOrder(e.target.checked)}
              className="h-4 w-4 accent-blue-600"
            />
            Optimizar orden más corto
          </label>
          <label className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-200">
            <input
              type="checkbox"
              checked={returnToOrigin}
              onChange={(e) => setReturnToOrigin(e.target.checked)}
              className="h-4 w-4 accent-blue-600"
            />
            Volver al punto de partida
          </label>
        </div>

        {/* Resultado de Ruta Planificada */}
        {plannedRoute && (
          <div className="space-y-3 border-t border-slate-200 pt-3 dark:border-slate-800">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 p-3 dark:bg-slate-800/70">
              <div>
                <p className="text-xs font-bold text-slate-500 dark:text-slate-400">
                  Salida: {plannedRoute.originLabel}
                </p>
                <p className="text-sm font-black text-slate-900 dark:text-slate-100">
                  {plannedRoute.orderedStops.length} paradas · {plannedRoute.totalDistanceKm} km · ~
                  {plannedRoute.estimatedDurationMinutes} min
                </p>
              </div>
              <span
                className={`rounded-lg px-2.5 py-1 text-[11px] font-extrabold ${
                  plannedRoute.isStreetLevel
                    ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300'
                    : 'bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300'
                }`}
              >
                {plannedRoute.isStreetLevel ? 'Ruta por calles (OSRM)' : 'Modo Offline (Estimada)'}
              </span>
            </div>

            {plannedRoute.unlocatedBranchIds.length > 0 && (
              <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-800 dark:bg-amber-950/50 dark:text-amber-300">
                {plannedRoute.unlocatedBranchIds.length} banca(s) seleccionada(s) no tienen coordenadas y fueron excluidas de la ruta.
              </p>
            )}

            <div className="flex flex-wrap gap-2">
              {plannedRoute.googleMapsLegUrls.map((leg) => (
                <a
                  key={leg.legIndex}
                  href={leg.googleMapsUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-extrabold text-white shadow-xs hover:bg-emerald-500"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  {plannedRoute.googleMapsLegUrls.length === 1
                    ? 'Abrir Ruta en Google Maps'
                    : `Google Maps Tramo ${leg.legIndex} (Paradas ${leg.startStopNumber}-${leg.endStopNumber})`}
                </a>
              ))}
            </div>

            <div className="space-y-2">
              {plannedRoute.orderedStops.map((stop, idx) => {
                const isDone = Boolean(visitedStopIds[stop.branchId]);
                return (
                  <div
                    key={stop.branchId}
                    className={`rounded-xl border p-3 transition ${
                      isDone
                        ? 'border-emerald-200 bg-emerald-50/50 opacity-75 dark:border-emerald-900/60 dark:bg-emerald-950/30'
                        : 'border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-800/50'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-start gap-2.5">
                        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-blue-600 text-xs font-black text-white">
                          {stop.order}
                        </span>
                        <div>
                          <p
                            className={`text-sm font-extrabold ${
                              isDone
                                ? 'text-emerald-900 line-through dark:text-emerald-300'
                                : 'text-slate-900 dark:text-slate-100'
                            }`}
                          >
                            {stop.code} — {stop.name}
                          </p>
                          <p className="text-xs text-slate-500 dark:text-slate-400">
                            {stop.zone} · +{stop.distanceFromPreviousKm} km desde anterior
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => handleMoveStop(idx, -1)}
                          className="rounded border border-slate-200 p-1 text-slate-600 disabled:opacity-30 dark:border-slate-700 dark:text-slate-300"
                          aria-label="Subir parada"
                        >
                          <ArrowUp className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === plannedRoute.orderedStops.length - 1}
                          onClick={() => handleMoveStop(idx, 1)}
                          className="rounded border border-slate-200 p-1 text-slate-600 disabled:opacity-30 dark:border-slate-700 dark:text-slate-300"
                          aria-label="Bajar parada"
                        >
                          <ArrowDown className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>

                    <div className="mt-2.5 flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          setVisitedStopIds((prev) => ({
                            ...prev,
                            [stop.branchId]: !prev[stop.branchId],
                          }))
                        }
                        className={`flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-bold ${
                          isDone
                            ? 'bg-emerald-700 text-white dark:bg-emerald-600'
                            : 'border border-slate-300 bg-white text-slate-700 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-200'
                        }`}
                      >
                        {isDone ? <CheckCircle2 className="h-3.5 w-3.5" /> : <Check className="h-3.5 w-3.5" />}
                        {isDone ? 'Visitada' : 'Marcar visitada'}
                      </button>
                      <a
                        href={stop.wazeUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex items-center gap-1 rounded-lg bg-sky-100 px-2.5 py-1.5 text-xs font-bold text-sky-900 dark:bg-sky-950/70 dark:text-sky-300 dark:ring-1 dark:ring-sky-900"
                      >
                        <Navigation className="h-3.5 w-3.5" /> Waze
                      </a>
                      <a
                        href={stop.googleMapsUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex items-center gap-1 rounded-lg bg-slate-100 px-2.5 py-1.5 text-xs font-bold text-slate-800 dark:bg-slate-700 dark:text-slate-100"
                      >
                        <ExternalLink className="h-3.5 w-3.5" /> Maps
                      </a>
                      <button
                        type="button"
                        onClick={() => onOpenDelivery(stop.branchId)}
                        className="flex items-center gap-1 rounded-lg bg-blue-600 px-2.5 py-1.5 text-xs font-bold text-white"
                      >
                        <Truck className="h-3.5 w-3.5" /> Entregar
                      </button>
                      <button
                        type="button"
                        onClick={() => onOpenAudit(stop.branchId)}
                        className="flex items-center gap-1 rounded-lg bg-emerald-700 px-2.5 py-1.5 text-xs font-bold text-white dark:bg-emerald-600"
                      >
                        <ClipboardCheck className="h-3.5 w-3.5" /> Levantar
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </section>

      {/* Bancas sin ubicación aún */}
      {unlocatedBranches.length > 0 && (
        <section className="rounded-2xl border border-amber-200 bg-white p-4 shadow-xs dark:border-amber-900/60 dark:bg-slate-900">
          <h3 className="mb-2 text-xs font-extrabold text-amber-900 uppercase dark:text-amber-300">
            Bancas sin ubicación en el mapa ({unlocatedBranches.length})
          </h3>
          <div className="max-h-56 space-y-2 overflow-y-auto">
            {unlocatedBranches.slice(0, 30).map((branch) => (
              <div
                key={branch.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 dark:border-slate-800 dark:bg-slate-800/60"
              >
                <div>
                  <p className="text-xs font-extrabold text-slate-900 dark:text-slate-100">
                    {branch.code} — {branch.name}
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">{branch.zone}</p>
                </div>
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    onClick={() => void handleAssignGpsToBranch(branch)}
                    className="flex items-center gap-1 rounded-lg bg-blue-600 px-2.5 py-1.5 text-[11px] font-bold text-white"
                  >
                    <Crosshair className="h-3 w-3" /> Mi GPS
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setAssigningBranchId(branch.id);
                      setMapMode('place');
                      mapContainerRef.current?.scrollIntoView({ behavior: 'smooth' });
                    }}
                    className="flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-[11px] font-bold text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                  >
                    <MapPin className="h-3 w-3" /> Tocar mapa
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
};
