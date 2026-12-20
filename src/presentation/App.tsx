import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  ClipboardCheck,
  Cloud,
  CloudOff,
  Download,
  FileSpreadsheet,
  FileText,
  Home,
  Loader2,
  LogOut,
  Map as MapIcon,
  MapPin,
  Moon,
  Package,
  PackagePlus,
  Phone,
  Plus,
  RefreshCw,
  Search,
  Share2,
  Smartphone,
  Sun,
  Truck,
  Upload,
  WifiOff,
  Wrench,
} from 'lucide-react';
import type { AuthSyncService } from '../application/authSyncService';
import type { InventoryService } from '../application/inventoryService';
import type { RoutePlannerService } from '../application/routePlannerService';
import type { AuthUser, SyncState } from '../domain/authEntities';
import type {
  Branch,
  ConsumableItem,
  EquipmentAsset,
  LocationType,
} from '../domain/entities';
import type { GeoPoint } from '../domain/geo';
import { AuditModal } from './components/AuditModal';
import { AuthScreen } from './components/AuthScreen';
import { BranchesMapTab } from './components/BranchesMapTab';
import {
  BranchFormModal,
  BulkBranchesModal,
  ConsumableFormModal,
  EquipmentFormModal,
  WarehouseEntryModal,
} from './components/CatalogModals';
import { DeliveryModal } from './components/DeliveryModal';
import {
  MIME_DOCX,
  MIME_XLSX,
  shareOrDownloadBinary,
  triggerBinaryDownload,
} from './downloadHelper';
import {
  applyThemeToDocument,
  getNextTheme,
  getSystemPrefersDark,
  loadThemePreference,
  resolveEffectiveTheme,
  saveThemePreference,
  type ThemeMode,
} from './themeHelper';

type TabKey = 'home' | 'branches' | 'map' | 'warehouse' | 'reports';

interface ToastBanner {
  message: string;
  wordActionLabel?: string;
  onWordAction?: () => void;
}

const OPERATOR_STORAGE_KEY = 'alr_inv_default_operator';

function loadDefaultOperator(): string {
  if (typeof window === 'undefined' || !window.localStorage) {
    return 'Angel Luis Rosario';
  }
  return window.localStorage.getItem(OPERATOR_STORAGE_KEY) || 'Angel Luis Rosario';
}

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
}

export const App: React.FC<{
  service: InventoryService;
  authSync?: AuthSyncService | null;
  routePlanner?: RoutePlannerService | null;
}> = ({ service, authSync = null, routePlanner = null }) => {
  const [snapshot, setSnapshot] = useState(() => service.getSnapshot());
  const [currentUser, setCurrentUser] = useState<AuthUser | null>(null);
  const [authChecking, setAuthChecking] = useState(Boolean(authSync));
  const [syncState, setSyncState] = useState<SyncState>(() =>
    authSync?.getSyncState() ?? {
      status: 'IDLE',
      lastSyncedAt: null,
      hasPendingLocalChanges: false,
      errorMessage: null,
    }
  );
  const [activeTab, setActiveTab] = useState<TabKey>('home');
  const [operatorName, setOperatorName] = useState(loadDefaultOperator);
  const [toast, setToast] = useState<ToastBanner | null>(null);
  const [busyMessage, setBusyMessage] = useState<string | null>(null);
  const [isOnline, setIsOnline] = useState(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);

  // Tema claro/oscuro global
  const [themeMode, setThemeMode] = useState<ThemeMode>(loadThemePreference);
  const [systemPrefersDark, setSystemPrefersDark] = useState<boolean>(getSystemPrefersDark);
  const resolvedTheme = resolveEffectiveTheme(themeMode, systemPrefersDark);

  useEffect(() => {
    applyThemeToDocument(resolvedTheme);
  }, [resolvedTheme]);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return;
    }
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = (event: MediaQueryListEvent) => setSystemPrefersDark(event.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  const handleToggleTheme = () => {
    const next = getNextTheme(resolvedTheme);
    setThemeMode(next);
    saveThemePreference(next);
  };

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e as BeforeInstallPromptEvent);
    };
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
    };
  }, []);

  // Branch filters
  const [branchQuery, setBranchQuery] = useState('');
  const [selectedZone, setSelectedZone] = useState('');
  const [onlyPendingAudit, setOnlyPendingAudit] = useState(false);
  const [visibleBranchLimit, setVisibleBranchLimit] = useState(40);

  // Warehouse sub-tab
  const [warehouseView, setWarehouseView] = useState<'consumables' | 'equipments'>('consumables');
  const [eqFilter, setEqFilter] = useState<'ALL' | 'ALMACEN' | 'BANCA' | 'AVERIADO'>('ALL');
  const [eqQuery, setEqQuery] = useState('');

  // General Word report filters
  const [reportFromDate, setReportFromDate] = useState('');
  const [reportToDate, setReportToDate] = useState('');
  const [reportZone, setReportZone] = useState('');

  // Active modals
  const [deliveryTargetBranchId, setDeliveryTargetBranchId] = useState<string | null>(null);
  const [isDeliveryOpen, setIsDeliveryOpen] = useState(false);
  const [auditModalConfig, setAuditModalConfig] = useState<{
    open: boolean;
    targetType: LocationType;
    branchId?: string;
  }>({ open: false, targetType: 'BANCA' });
  const [isWarehouseEntryOpen, setIsWarehouseEntryOpen] = useState(false);
  const [editingBranch, setEditingBranch] = useState<Branch | undefined>(undefined);
  const [newBranchInitialCoords, setNewBranchInitialCoords] = useState<GeoPoint | null>(null);
  const [isBranchModalOpen, setIsBranchModalOpen] = useState(false);
  const [isBulkModalOpen, setIsBulkModalOpen] = useState(false);
  const [editingConsumable, setEditingConsumable] = useState<ConsumableItem | undefined>(undefined);
  const [isConsumableModalOpen, setIsConsumableModalOpen] = useState(false);
  const [editingEquipment, setEditingEquipment] = useState<EquipmentAsset | undefined>(undefined);
  const [isEquipmentModalOpen, setIsEquipmentModalOpen] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const refreshState = () => {
    setSnapshot(service.getSnapshot());
  };

  const saveOperator = (name: string) => {
    const clean = name.trim();
    if (clean) {
      setOperatorName(clean);
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.setItem(OPERATOR_STORAGE_KEY, clean);
      }
    }
  };

  const syncNow = async (): Promise<void> => {
    if (!authSync || !currentUser) {
      return;
    }
    const next = await authSync.syncWithCloud(currentUser.id);
    setSyncState(next);
    refreshState();
  };

  const markLocalChange = (): void => {
    if (!authSync) {
      return;
    }
    const next = authSync.recordLocalChange();
    setSyncState(next);
    if (isOnline && currentUser) {
      void authSync.syncWithCloud(currentUser.id).then((synced) => {
        setSyncState(synced);
        if (synced.status === 'SYNCED') {
          refreshState();
        }
      });
    }
  };

  const handleLogin = async (email: string, password: string): Promise<void> => {
    if (!authSync) {
      return;
    }
    const user = await authSync.loginUser({ email, password });
    setCurrentUser(user);
    const next = authSync.getSyncState();
    setSyncState(next);
    refreshState();
  };

  const handleRegister = async (
    fullName: string,
    email: string,
    password: string
  ): Promise<void> => {
    if (!authSync) {
      return;
    }
    const result = await authSync.registerUser({ fullName, email, password });
    if (!result.user) {
      throw new Error(
        result.requiresEmailConfirmation
          ? 'Revisa tu correo para confirmar la cuenta antes de entrar.'
          : 'No se pudo crear la cuenta. Intenta de nuevo.'
      );
    }
    setCurrentUser(result.user);
    setSyncState(authSync.getSyncState());
    refreshState();
  };

  const handleLogout = async (): Promise<void> => {
    if (!authSync) {
      return;
    }
    await authSync.logoutUser();
    setCurrentUser(null);
    setSyncState(authSync.getSyncState());
  };

  useEffect(() => {
    if (!authSync) {
      return;
    }
    let mounted = true;
    void authSync.getCurrentUser().then(async (user) => {
      if (!mounted) {
        return;
      }
      setCurrentUser(user);
      if (user) {
        if (user.fullName) {
          saveOperator(user.fullName);
        }
        const synced = await authSync.syncWithCloud(user.id);
        if (!mounted) {
          return;
        }
        setSyncState(synced);
        refreshState();
      } else {
        setSyncState(authSync.getSyncState());
      }
      setAuthChecking(false);
    });
    const unsubscribe = authSync.onAuthStateChange((user) => {
      if (!mounted) {
        return;
      }
      setCurrentUser(user);
      if (user) {
        if (user.fullName) {
          saveOperator(user.fullName);
        }
        void authSync.syncWithCloud(user.id).then((synced) => {
          if (!mounted) {
            return;
          }
          setSyncState(synced);
          refreshState();
        });
      } else {
        setSyncState(authSync.getSyncState());
      }
    });
    return () => {
      mounted = false;
      unsubscribe();
    };
  }, [authSync]);

  useEffect(() => {
    if (!isOnline || !currentUser || !authSync) {
      return;
    }
    let active = true;
    const pullLatest = () => {
      void authSync.syncWithCloud(currentUser.id).then((synced) => {
        if (!active) return;
        setSyncState(synced);
        if (synced.status === 'SYNCED') {
          refreshState();
        }
      });
    };

    if (syncState.hasPendingLocalChanges) {
      pullLatest();
    }

    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        pullLatest();
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      active = false;
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [isOnline, currentUser, authSync, syncState.hasPendingLocalChanges]);

  const kpi = useMemo(() => service.getKpiSummary(), [service, snapshot]);

  const zones = useMemo(() => {
    const set = new Set(snapshot.branches.map((b) => b.zone));
    return Array.from(set).sort();
  }, [snapshot.branches]);

  const filteredBranches = useMemo(
    () =>
      service.searchBranches({
        query: branchQuery,
        zone: selectedZone || undefined,
        onlyNeverAudited: onlyPendingAudit || undefined,
      }),
    [service, snapshot, branchQuery, selectedZone, onlyPendingAudit]
  );

  const equipmentsByBranch = useMemo(() => {
    const map = new Map<string, EquipmentAsset[]>();
    for (const eq of snapshot.equipments) {
      if (eq.locationType === 'BANCA' && eq.branchId) {
        const arr = map.get(eq.branchId) ?? [];
        arr.push(eq);
        map.set(eq.branchId, arr);
      }
    }
    return map;
  }, [snapshot.equipments]);

  const branchMap = useMemo(
    () => new Map(snapshot.branches.map((b) => [b.id, b])),
    [snapshot.branches]
  );

  const filteredEquipments = useMemo(() => {
    const q = eqQuery.trim().toLowerCase();
    return snapshot.equipments.filter((eq) => {
      if (eqFilter === 'ALMACEN' && eq.locationType !== 'ALMACEN') return false;
      if (eqFilter === 'BANCA' && eq.locationType !== 'BANCA') return false;
      if (
        eqFilter === 'AVERIADO' &&
        eq.condition !== 'AVERIADO' &&
        eq.condition !== 'EN_REPARACION'
      ) {
        return false;
      }
      if (q) {
        const br = eq.branchId ? branchMap.get(eq.branchId) : undefined;
        const text = `${eq.assetCode} ${eq.name} ${eq.serialNumber} ${eq.brandModel} ${br?.code ?? ''} ${br?.name ?? ''}`.toLowerCase();
        if (!text.includes(q)) return false;
      }
      return true;
    });
  }, [snapshot.equipments, eqFilter, eqQuery, branchMap]);

  const handleExportExcel = async (preferShare = false) => {
    try {
      setBusyMessage('Generando libro Excel (.xlsx)...');
      const bytes = await service.exportToExcel();
      const today = new Date().toISOString().slice(0, 10);
      const fileName = `Inventario-Almacen-y-Bancas-${today}.xlsx`;
      if (preferShare) {
        await shareOrDownloadBinary(bytes, fileName, MIME_XLSX, 'Inventario Almacén y Bancas');
      } else {
        triggerBinaryDownload(bytes, fileName, MIME_XLSX);
      }
      setToast({ message: `Excel exportado: ${fileName}` });
    } catch (err) {
      setToast({
        message: err instanceof Error ? err.message : 'Error al exportar Excel.',
      });
    } finally {
      setBusyMessage(null);
    }
  };

  const handleImportExcelFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const confirmed = window.confirm(
      `¿Cargar el archivo "${file.name}" y actualizar el inventario local con sus datos?`
    );
    if (!confirmed) return;

    try {
      setBusyMessage('Validando e importando archivo Excel...');
      const ab = await file.arrayBuffer();
      const imported = await service.importFromExcel({
        fileName: file.name,
        mimeType: file.type,
        sizeBytes: file.size,
        bytes: new Uint8Array(ab),
      });
      setSnapshot(imported);
      markLocalChange();
      setToast({
        message: `Excel importado correctamente (${imported.branches.length} bancas, ${imported.consumables.length} consumibles).`,
      });
    } catch (err) {
      setToast({
        message: err instanceof Error ? err.message : 'Archivo Excel rechazado.',
      });
    } finally {
      setBusyMessage(null);
    }
  };

  const handleDownloadDeliveryWord = async (deliveryId: string, folio: string, share = false) => {
    try {
      setBusyMessage('Generando Conduce Word (.docx)...');
      const bytes = await service.generateDeliveryWord(deliveryId);
      const fileName = `Conduce-${folio}.docx`;
      if (share) {
        await shareOrDownloadBinary(bytes, fileName, MIME_DOCX, `Conduce ${folio}`);
      } else {
        triggerBinaryDownload(bytes, fileName, MIME_DOCX);
      }
    } finally {
      setBusyMessage(null);
    }
  };

  const handleDownloadAuditWord = async (auditId: string, folio: string, share = false) => {
    try {
      setBusyMessage('Generando Acta de Levantamiento Word (.docx)...');
      const bytes = await service.generateAuditWord(auditId);
      const fileName = `Acta-Levantamiento-${folio}.docx`;
      if (share) {
        await shareOrDownloadBinary(bytes, fileName, MIME_DOCX, `Acta ${folio}`);
      } else {
        triggerBinaryDownload(bytes, fileName, MIME_DOCX);
      }
    } finally {
      setBusyMessage(null);
    }
  };

  const handleDownloadGeneralWord = async (share = false) => {
    try {
      setBusyMessage('Generando Reporte General Word (.docx)...');
      const bytes = await service.generateGeneralWord({
        fromDate: reportFromDate || undefined,
        toDate: reportToDate || undefined,
        zone: reportZone || undefined,
      });
      const today = new Date().toISOString().slice(0, 10);
      const fileName = `Reporte-General-Inventario-${today}.docx`;
      if (share) {
        await shareOrDownloadBinary(bytes, fileName, MIME_DOCX, 'Reporte General de Inventario');
      } else {
        triggerBinaryDownload(bytes, fileName, MIME_DOCX);
      }
      setToast({ message: `Reporte Word generado: ${fileName}` });
    } catch (err) {
      setToast({
        message: err instanceof Error ? err.message : 'Error al generar reporte Word.',
      });
    } finally {
      setBusyMessage(null);
    }
  };

  if (authSync && authChecking) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-100 dark:bg-slate-950">
        <Loader2 className="h-8 w-8 animate-spin text-blue-700 dark:text-blue-400" />
      </div>
    );
  }

  if (authSync && !currentUser) {
    return (
      <AuthScreen
        theme={resolvedTheme}
        onToggleTheme={handleToggleTheme}
        onLogin={handleLogin}
        onRegister={handleRegister}
      />
    );
  }

  return (
    <div className="min-h-screen bg-slate-100 pb-24 transition-colors dark:bg-slate-950">
      {/* Top Header */}
      <header className="sticky top-0 z-30 border-b border-transparent bg-[#0b1f3a] px-3 py-3 text-white shadow-md sm:px-4 dark:border-slate-800 dark:bg-slate-900">
        <div className="mx-auto flex max-w-4xl items-center justify-between gap-2">
          <div className="min-w-0">
            <h1 className="truncate text-base font-extrabold tracking-tight sm:text-lg">
              Inventario Almacén &amp; Bancas
            </h1>
            <p className="truncate text-xs text-blue-200 dark:text-slate-400">
              {kpi.activeBranches} bancas activas · Últ. lev. almacén:{' '}
              {kpi.lastWarehouseAuditDate ?? 'Pendiente'}
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={handleToggleTheme}
              title={resolvedTheme === 'dark' ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro'}
              aria-label={resolvedTheme === 'dark' ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro'}
              className="rounded-lg bg-white/10 p-2 text-white transition hover:bg-white/20"
            >
              {resolvedTheme === 'dark' ? (
                <Sun className="h-4 w-4 text-amber-300" />
              ) : (
                <Moon className="h-4 w-4 text-blue-200" />
              )}
            </button>
            {authSync && (
              <>
                <button
                  type="button"
                  onClick={() => void syncNow()}
                  disabled={!isOnline || syncState.status === 'SYNCING'}
                  title={
                    syncState.errorMessage ??
                    (syncState.lastSyncedAt
                      ? `Última sincronización: ${syncState.lastSyncedAt}`
                      : 'Sincronizar ahora')
                  }
                  className="flex items-center gap-1 rounded-lg bg-white/10 px-2 py-1.5 text-[11px] font-bold text-white transition hover:bg-white/20 disabled:opacity-50"
                >
                  {syncState.status === 'SYNCING' ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : syncState.status === 'SYNCED' ? (
                    <Cloud className="h-3.5 w-3.5 text-emerald-300" />
                  ) : syncState.status === 'OFFLINE_PENDING' ? (
                    <CloudOff className="h-3.5 w-3.5 text-amber-300" />
                  ) : (
                    <RefreshCw className="h-3.5 w-3.5" />
                  )}
                  <span className="hidden sm:inline">
                    {syncState.status === 'SYNCED'
                      ? 'Sincronizado'
                      : syncState.status === 'OFFLINE_PENDING'
                        ? 'Pendiente subir'
                        : syncState.status === 'ERROR'
                          ? 'Error nube'
                          : 'Sincronizar'}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleLogout()}
                  title="Cerrar sesión"
                  aria-label="Cerrar sesión"
                  className="rounded-lg bg-white/10 p-2 text-white transition hover:bg-white/20"
                >
                  <LogOut className="h-4 w-4" />
                </button>
              </>
            )}
            {!isOnline && (
              <span className="flex items-center gap-1 rounded-lg bg-amber-500/20 px-2 py-1.5 text-[11px] font-bold text-amber-200">
                <WifiOff className="h-3.5 w-3.5" /> Offline
              </span>
            )}
            {installPrompt && (
              <button
                type="button"
                onClick={async () => {
                  await installPrompt.prompt();
                  setInstallPrompt(null);
                }}
                className="flex items-center gap-1 rounded-xl bg-amber-500 px-2.5 py-2 text-xs font-extrabold text-slate-950 shadow-xs"
              >
                <Smartphone className="h-3.5 w-3.5" />
                Instalar
              </button>
            )}
            <button
              type="button"
              onClick={() => handleExportExcel(false)}
              className="hidden items-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-2 text-xs font-bold text-white shadow-xs hover:bg-emerald-500 sm:flex"
            >
              <FileSpreadsheet className="h-4 w-4" />
              Excel
            </button>
            <button
              type="button"
              onClick={() => handleDownloadGeneralWord(false)}
              className="hidden items-center gap-1.5 rounded-xl bg-blue-600 px-3 py-2 text-xs font-bold text-white shadow-xs hover:bg-blue-500 sm:flex"
            >
              <FileText className="h-4 w-4" />
              Word
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto max-w-4xl space-y-4 p-3 sm:p-4">
        {busyMessage && (
          <div className="rounded-xl border border-blue-200 bg-blue-50 px-4 py-2.5 text-xs font-bold text-blue-800 dark:border-blue-900 dark:bg-blue-950/60 dark:text-blue-200">
            {busyMessage}
          </div>
        )}

        {toast && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-3 text-sm text-emerald-950 shadow-xs dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200">
            <span className="font-semibold">{toast.message}</span>
            <div className="flex items-center gap-2">
              {toast.onWordAction && toast.wordActionLabel && (
                <button
                  type="button"
                  onClick={toast.onWordAction}
                  className="flex items-center gap-1 rounded-lg bg-blue-700 px-3 py-1.5 text-xs font-bold text-white dark:bg-blue-600"
                >
                  <FileText className="h-3.5 w-3.5" />
                  {toast.wordActionLabel}
                </button>
              )}
              <button
                type="button"
                onClick={() => setToast(null)}
                className="text-xs font-bold text-slate-500 underline dark:text-slate-400"
              >
                Cerrar
              </button>
            </div>
          </div>
        )}

        {/* TAB 1: HOME / RAPIDO */}
        {activeTab === 'home' && (
          <div className="space-y-4">
            {/* Acciones Rápidas Móviles */}
            <section className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              <button
                type="button"
                onClick={() => {
                  setDeliveryTargetBranchId(null);
                  setIsDeliveryOpen(true);
                }}
                className="flex flex-col items-start gap-2 rounded-2xl bg-blue-600 p-4 text-left text-white shadow-md transition active:scale-[0.98] dark:bg-blue-700 dark:hover:bg-blue-600"
              >
                <Truck className="h-6 w-6 text-blue-200" />
                <div>
                  <p className="text-sm font-extrabold">Entregar a Banca</p>
                  <p className="text-[11px] text-blue-100">Mercancía o equipos</p>
                </div>
              </button>

              <button
                type="button"
                onClick={() => setAuditModalConfig({ open: true, targetType: 'BANCA' })}
                className="flex flex-col items-start gap-2 rounded-2xl bg-emerald-700 p-4 text-left text-white shadow-md transition active:scale-[0.98] dark:bg-emerald-700 dark:hover:bg-emerald-600"
              >
                <ClipboardCheck className="h-6 w-6 text-emerald-200" />
                <div>
                  <p className="text-sm font-extrabold">Levantamiento Banca</p>
                  <p className="text-[11px] text-emerald-100">Conteo con fecha</p>
                </div>
              </button>

              <button
                type="button"
                onClick={() => setAuditModalConfig({ open: true, targetType: 'ALMACEN' })}
                className="flex flex-col items-start gap-2 rounded-2xl bg-[#0b1f3a] p-4 text-left text-white shadow-md transition active:scale-[0.98] dark:border dark:border-slate-700 dark:bg-slate-800 dark:hover:bg-slate-700"
              >
                <Package className="h-6 w-6 text-slate-300" />
                <div>
                  <p className="text-sm font-extrabold">Levantamiento Almacén</p>
                  <p className="text-[11px] text-slate-300">Cuadre físico central</p>
                </div>
              </button>

              <button
                type="button"
                onClick={() => setIsWarehouseEntryOpen(true)}
                className="flex flex-col items-start gap-2 rounded-2xl border border-slate-200 bg-white p-4 text-left text-slate-800 shadow-xs transition active:scale-[0.98] dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800"
              >
                <PackagePlus className="h-6 w-6 text-blue-600 dark:text-blue-400" />
                <div>
                  <p className="text-sm font-extrabold">Entrada a Almacén</p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">Ingresar stock nuevo</p>
                </div>
              </button>
            </section>

            {/* KPIs */}
            <section className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              <div className="rounded-2xl border border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-slate-900">
                <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">Bancas Activas</p>
                <p className="mt-1 text-2xl font-black text-slate-900 dark:text-slate-100">
                  {kpi.activeBranches}
                </p>
                <p className="text-xs text-emerald-700 dark:text-emerald-400">
                  {kpi.auditedBranchesCount} con levantamiento
                </p>
              </div>
              <div className="rounded-2xl border border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-slate-900">
                <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                  Pendientes Levantar
                </p>
                <p className="mt-1 text-2xl font-black text-amber-600 dark:text-amber-400">
                  {kpi.pendingAuditBranchesCount}
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setOnlyPendingAudit(true);
                    setActiveTab('branches');
                  }}
                  className="text-xs font-bold text-blue-600 underline dark:text-blue-400"
                >
                  Ver listado
                </button>
              </div>
              <div className="rounded-2xl border border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-slate-900">
                <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                  Equipos con Serial
                </p>
                <p className="mt-1 text-2xl font-black text-slate-900 dark:text-slate-100">
                  {kpi.totalEquipmentCount}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {kpi.equipmentInWarehouseCount} almacén · {kpi.equipmentInBranchesCount} bancas
                </p>
              </div>
              <div className="rounded-2xl border border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-slate-900">
                <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">Movimientos</p>
                <p className="mt-1 text-2xl font-black text-slate-900 dark:text-slate-100">
                  {kpi.totalDeliveries + kpi.totalAudits}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {kpi.totalDeliveries} entregas · {kpi.totalAudits} levantamientos
                </p>
              </div>
            </section>

            {/* Alertas de stock bajo en almacén */}
            {kpi.lowStockConsumablesCount > 0 && (
              <section className="rounded-2xl border border-amber-300 bg-amber-50 p-3.5 dark:border-amber-900/70 dark:bg-amber-950/35">
                <div className="mb-2 flex items-center gap-2 text-amber-900 dark:text-amber-300">
                  <AlertTriangle className="h-4 w-4 text-amber-600 dark:text-amber-400" />
                  <h2 className="text-xs font-extrabold uppercase">
                    Alertas de Stock Bajo en Almacén ({kpi.lowStockConsumablesCount})
                  </h2>
                </div>
                <div className="space-y-1.5">
                  {snapshot.consumables
                    .filter((c) => c.warehouseStock <= c.minStock)
                    .map((item) => (
                      <div
                        key={item.id}
                        className="flex items-center justify-between rounded-xl bg-white px-3 py-2 text-xs dark:border dark:border-slate-800 dark:bg-slate-900"
                      >
                        <span className="font-bold text-slate-800 dark:text-slate-100">
                          {item.code} · {item.name}
                        </span>
                        <span className="font-extrabold text-red-600 dark:text-red-400">
                          Quedan {item.warehouseStock} {item.unit} (mín. {item.minStock})
                        </span>
                      </div>
                    ))}
                </div>
              </section>
            )}

            {/* Últimos movimientos */}
            <section className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
              <div className="mb-3 flex items-center justify-between">
                <h2 className="text-sm font-extrabold text-slate-800 dark:text-slate-100">
                  Últimas Entregas y Levantamientos
                </h2>
                <button
                  type="button"
                  onClick={() => setActiveTab('reports')}
                  className="text-xs font-bold text-blue-600 dark:text-blue-400"
                >
                  Ver todos ({snapshot.deliveries.length + snapshot.audits.length})
                </button>
              </div>

              <div className="space-y-2">
                {snapshot.deliveries.length === 0 && snapshot.audits.length === 0 && (
                  <p className="rounded-xl border border-dashed border-slate-200 p-4 text-center text-xs text-slate-500 dark:border-slate-700 dark:text-slate-400">
                    Todavía no hay entregas ni levantamientos registrados. Comienza agregando tus bancas o artículos del almacén.
                  </p>
                )}
                {snapshot.deliveries.slice(0, 4).map((del) => (
                  <div
                    key={del.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-100 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-800/60"
                  >
                    <div>
                      <span className="inline-block rounded-md bg-blue-100 px-2 py-0.5 text-[11px] font-bold text-blue-800 dark:bg-blue-950/70 dark:text-blue-300">
                        ENTREGA · {del.date}
                      </span>
                      <p className="mt-1 text-sm font-bold text-slate-800 dark:text-slate-100">
                        {del.branchCode} — {del.branchName}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Folio {del.folio} · Recibió: {del.receivedBy}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleDownloadDeliveryWord(del.id, del.folio)}
                      className="flex items-center gap-1 rounded-lg bg-blue-600 px-3 py-2 text-xs font-bold text-white"
                    >
                      <FileText className="h-3.5 w-3.5" />
                      Conduce Word
                    </button>
                  </div>
                ))}

                {snapshot.audits.slice(0, 4).map((aud) => (
                  <div
                    key={aud.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-100 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-800/60"
                  >
                    <div>
                      <span className="inline-block rounded-md bg-emerald-100 px-2 py-0.5 text-[11px] font-bold text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300">
                        LEVANTAMIENTO · {aud.date}
                      </span>
                      <p className="mt-1 text-sm font-bold text-slate-800 dark:text-slate-100">
                        {aud.targetType === 'ALMACEN'
                          ? 'Almacén Central'
                          : `${aud.branchCode} — ${aud.branchName}`}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Folio {aud.folio} · Auditor: {aud.auditedBy}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleDownloadAuditWord(aud.id, aud.folio)}
                      className="flex items-center gap-1 rounded-lg bg-emerald-700 px-3 py-2 text-xs font-bold text-white dark:bg-emerald-600"
                    >
                      <FileText className="h-3.5 w-3.5" />
                      Acta Word
                    </button>
                  </div>
                ))}
              </div>
            </section>
          </div>
        )}

        {/* TAB 2: BANCAS (+200) */}
        {activeTab === 'branches' && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-extrabold text-slate-900 dark:text-slate-100">
                Directorio de Bancas ({filteredBranches.length} de {snapshot.branches.length})
              </h2>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setIsBulkModalOpen(true)}
                  className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                >
                  Pegar Lista (+200)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setEditingBranch(undefined);
                    setNewBranchInitialCoords(null);
                    setIsBranchModalOpen(true);
                  }}
                  className="flex items-center gap-1 rounded-xl bg-[#0b1f3a] px-3 py-2 text-xs font-bold text-white dark:bg-blue-600"
                >
                  <Plus className="h-4 w-4" /> Nueva Banca
                </button>
              </div>
            </div>

            {/* Buscador instantáneo */}
            <div className="space-y-2.5 rounded-2xl border border-slate-200 bg-white p-3 shadow-xs dark:border-slate-800 dark:bg-slate-900">
              <div className="relative">
                <Search className="pointer-events-none absolute top-3 left-3 h-4 w-4 text-slate-400 dark:text-slate-500" />
                <input
                  type="text"
                  value={branchQuery}
                  onChange={(e) => {
                    setBranchQuery(e.target.value);
                    setVisibleBranchLimit(40);
                  }}
                  placeholder="Buscar rápido por # (ej. 045), código B-045, nombre, encargado..."
                  className="w-full rounded-xl border border-slate-300 bg-slate-50 py-2.5 pr-3 pl-9 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-blue-400 dark:focus:bg-slate-900"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={selectedZone}
                  onChange={(e) => {
                    setSelectedZone(e.target.value);
                    setVisibleBranchLimit(40);
                  }}
                  className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                >
                  <option value="">Todas las Zonas ({zones.length})</option>
                  {zones.map((z) => (
                    <option key={z} value={z}>
                      {z}
                    </option>
                  ))}
                </select>

                <button
                  type="button"
                  onClick={() => setOnlyPendingAudit((v) => !v)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-bold ${
                    onlyPendingAudit
                      ? 'bg-amber-600 text-white'
                      : 'border border-slate-300 bg-white text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
                  }`}
                >
                  Sin levantamiento ({kpi.pendingAuditBranchesCount})
                </button>
              </div>
            </div>

            {/* Tarjetas de Bancas */}
            <div className="space-y-2.5">
              {filteredBranches.length === 0 && (
                <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-6 text-center dark:border-slate-700 dark:bg-slate-900">
                  <p className="text-sm font-bold text-slate-700 dark:text-slate-200">
                    {snapshot.branches.length === 0
                      ? 'Aún no tienes bancas registradas'
                      : 'No se encontraron bancas con ese filtro'}
                  </p>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    {snapshot.branches.length === 0
                      ? 'Usa "Nueva Banca", "Pegar Lista (+200)" o importa tu Excel para comenzar.'
                      : 'Prueba limpiando la búsqueda o el filtro de zona.'}
                  </p>
                </div>
              )}
              {filteredBranches.slice(0, visibleBranchLimit).map((branch) => {
                const assignedEq = equipmentsByBranch.get(branch.id) ?? [];
                return (
                  <div
                    key={branch.id}
                    className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-xs dark:border-slate-800 dark:bg-slate-900"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="rounded-md bg-[#0b1f3a] px-2 py-0.5 text-xs font-extrabold text-white dark:bg-blue-950 dark:text-blue-200 dark:ring-1 dark:ring-blue-800">
                            {branch.code}
                          </span>
                          <span className="rounded-md bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                            {branch.zone}
                          </span>
                          {typeof branch.latitude === 'number' &&
                            typeof branch.longitude === 'number' && (
                              <span className="inline-flex items-center gap-0.5 rounded-md bg-blue-50 px-1.5 py-0.5 text-[11px] font-bold text-blue-700 dark:bg-blue-950/70 dark:text-blue-300">
                                <MapPin className="h-3 w-3" /> GPS
                              </span>
                            )}
                        </div>
                        <h3 className="mt-1 text-sm font-extrabold text-slate-900 dark:text-slate-100">
                          {branch.name}
                        </h3>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          {branch.address || 'Sin dirección'} · {branch.contactName || 'Sin encargado'}
                        </p>
                      </div>

                      {branch.contactPhone && (
                        <a
                          href={`tel:${branch.contactPhone}`}
                          className="flex items-center gap-1 rounded-lg bg-slate-100 px-2.5 py-1.5 text-xs font-semibold text-blue-700 dark:bg-slate-800 dark:text-blue-400"
                        >
                          <Phone className="h-3.5 w-3.5" />
                          Llamar
                        </a>
                      )}
                    </div>

                    {/* Fechas clave */}
                    <div className="mt-2.5 grid grid-cols-2 gap-2 rounded-xl bg-slate-50 p-2.5 text-xs dark:bg-slate-800/60">
                      <div>
                        <span className="block text-[11px] text-slate-500 dark:text-slate-400">
                          Última Entrega:
                        </span>
                        <strong className="text-slate-800 dark:text-slate-100">
                          {branch.lastDeliveryDate ?? 'Sin entregas'}
                        </strong>
                      </div>
                      <div>
                        <span className="block text-[11px] text-slate-500 dark:text-slate-400">
                          Último Levantamiento:
                        </span>
                        <strong
                          className={
                            branch.lastAuditDate
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : 'text-amber-600 dark:text-amber-400'
                          }
                        >
                          {branch.lastAuditDate ?? 'Pendiente'}
                        </strong>
                      </div>
                    </div>

                    {assignedEq.length > 0 && (
                      <div className="mt-2 flex flex-wrap gap-1">
                        {assignedEq.map((eq) => (
                          <span
                            key={eq.id}
                            className="rounded-md border border-blue-200 bg-blue-50 px-2 py-0.5 text-[11px] font-semibold text-blue-900 dark:border-blue-900 dark:bg-blue-950/60 dark:text-blue-200"
                          >
                            {eq.name} ({eq.serialNumber})
                          </span>
                        ))}
                      </div>
                    )}

                    {/* Botones de 1 toque */}
                    <div className="mt-3 grid grid-cols-3 gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setDeliveryTargetBranchId(branch.id);
                          setIsDeliveryOpen(true);
                        }}
                        className="flex items-center justify-center gap-1 rounded-xl bg-blue-600 py-2 text-xs font-bold text-white"
                      >
                        <Truck className="h-3.5 w-3.5" />
                        Entregar
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setAuditModalConfig({
                            open: true,
                            targetType: 'BANCA',
                            branchId: branch.id,
                          })
                        }
                        className="flex items-center justify-center gap-1 rounded-xl bg-emerald-700 py-2 text-xs font-bold text-white dark:bg-emerald-600"
                      >
                        <ClipboardCheck className="h-3.5 w-3.5" />
                        Levantar
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingBranch(branch);
                          setNewBranchInitialCoords(null);
                          setIsBranchModalOpen(true);
                        }}
                        className="rounded-xl border border-slate-300 py-2 text-xs font-bold text-slate-700 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                      >
                        Editar
                      </button>
                    </div>
                  </div>
                );
              })}

              {filteredBranches.length > visibleBranchLimit && (
                <button
                  type="button"
                  onClick={() => setVisibleBranchLimit((n) => n + 50)}
                  className="w-full rounded-xl border border-slate-300 bg-white py-3 text-xs font-bold text-blue-700 dark:border-slate-700 dark:bg-slate-900 dark:text-blue-400"
                >
                  Mostrar más bancas ({filteredBranches.length - visibleBranchLimit} restantes)
                </button>
              )}
            </div>
          </div>
        )}

        {/* TAB 2.5: MAPA Y PLANIFICADOR DE RUTAS */}
        {activeTab === 'map' && routePlanner && (
          <BranchesMapTab
            theme={resolvedTheme}
            snapshot={snapshot}
            routePlanner={routePlanner}
            onCreateBranchAtCoords={(coords) => {
              setEditingBranch(undefined);
              setNewBranchInitialCoords(coords);
              setIsBranchModalOpen(true);
            }}
            onUpdateBranchCoords={(branch, coords) => {
              service.upsertBranch({
                id: branch.id,
                code: branch.code,
                name: branch.name,
                zone: branch.zone,
                address: branch.address,
                contactName: branch.contactName,
                contactPhone: branch.contactPhone,
                isActive: branch.isActive,
                latitude: coords.latitude,
                longitude: coords.longitude,
                notes: branch.notes,
              });
              markLocalChange();
              refreshState();
            }}
            onUpdateWarehouseCoords={(coords) => {
              service.setWarehouseLocation(coords);
              markLocalChange();
              refreshState();
            }}
            onEditBranch={(branch) => {
              setEditingBranch(branch);
              setNewBranchInitialCoords(null);
              setIsBranchModalOpen(true);
            }}
            onOpenDelivery={(branchId) => {
              setDeliveryTargetBranchId(branchId);
              setIsDeliveryOpen(true);
            }}
            onOpenAudit={(branchId) => {
              setAuditModalConfig({ open: true, targetType: 'BANCA', branchId });
            }}
          />
        )}

        {/* TAB 3: ALMACEN (CONSUMIBLES + EQUIPOS) */}
        {activeTab === 'warehouse' && (
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-2 rounded-xl bg-slate-200 p-1 dark:bg-slate-800">
              <button
                type="button"
                onClick={() => setWarehouseView('consumables')}
                className={`rounded-lg py-2 text-xs font-extrabold ${
                  warehouseView === 'consumables'
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-950 dark:text-blue-400'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                Consumibles ({snapshot.consumables.length})
              </button>
              <button
                type="button"
                onClick={() => setWarehouseView('equipments')}
                className={`rounded-lg py-2 text-xs font-extrabold ${
                  warehouseView === 'equipments'
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-950 dark:text-blue-400'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                Equipos / Seriales ({snapshot.equipments.length})
              </button>
            </div>

            {warehouseView === 'consumables' ? (
              <div className="space-y-3">
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => setIsWarehouseEntryOpen(true)}
                    className="flex items-center gap-1.5 rounded-xl bg-blue-600 px-3.5 py-2.5 text-xs font-bold text-white"
                  >
                    <PackagePlus className="h-4 w-4" /> + Entrada a Almacén
                  </button>
                  <button
                    type="button"
                    onClick={() => setAuditModalConfig({ open: true, targetType: 'ALMACEN' })}
                    className="flex items-center gap-1.5 rounded-xl bg-emerald-700 px-3.5 py-2.5 text-xs font-bold text-white dark:bg-emerald-600"
                  >
                    <ClipboardCheck className="h-4 w-4" /> Levantamiento Almacén
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setEditingConsumable(undefined);
                      setIsConsumableModalOpen(true);
                    }}
                    className="flex items-center gap-1 rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-xs font-bold text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                  >
                    <Plus className="h-4 w-4" /> Nuevo Artículo
                  </button>
                </div>

                <div className="space-y-2">
                  {snapshot.consumables.length === 0 && (
                    <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-6 text-center dark:border-slate-700 dark:bg-slate-900">
                      <p className="text-sm font-bold text-slate-700 dark:text-slate-200">
                        Almacén sin artículos todavía
                      </p>
                      <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                        Pulsa &quot;+ Nuevo Artículo&quot; para registrar tus rollos, suministros o materiales.
                      </p>
                    </div>
                  )}
                  {snapshot.consumables.map((item) => {
                    const isLow = item.warehouseStock <= item.minStock;
                    return (
                      <div
                        key={item.id}
                        className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-slate-900"
                      >
                        <div>
                          <div className="flex items-center gap-1.5">
                            <span className="rounded bg-slate-100 px-2 py-0.5 text-xs font-bold text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                              {item.code}
                            </span>
                            <span className="text-xs text-slate-500 dark:text-slate-400">
                              {item.category}
                            </span>
                            {isLow && (
                              <span className="rounded bg-red-100 px-2 py-0.5 text-[11px] font-extrabold text-red-700 dark:bg-red-950/70 dark:text-red-300">
                                STOCK BAJO
                              </span>
                            )}
                          </div>
                          <h3 className="mt-1 text-sm font-extrabold text-slate-900 dark:text-slate-100">
                            {item.name}
                          </h3>
                          <p className="text-xs text-slate-500 dark:text-slate-400">
                            Mínimo: {item.minStock} {item.unit} · Total entregado a bancas:{' '}
                            {item.totalDelivered}
                          </p>
                        </div>

                        <div className="text-right">
                          <p
                            className={`text-xl font-black ${
                              isLow
                                ? 'text-red-600 dark:text-red-400'
                                : 'text-emerald-700 dark:text-emerald-400'
                            }`}
                          >
                            {item.warehouseStock}
                          </p>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400">
                            {item.unit}
                          </p>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingConsumable(item);
                              setIsConsumableModalOpen(true);
                            }}
                            className="mt-1 text-xs font-bold text-blue-600 underline dark:text-blue-400"
                          >
                            Editar
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap gap-1.5">
                    {(
                      [
                        ['ALL', 'Todos'],
                        ['ALMACEN', 'En Almacén'],
                        ['BANCA', 'En Bancas'],
                        ['AVERIADO', 'Averiados'],
                      ] as const
                    ).map(([key, label]) => (
                      <button
                        key={key}
                        type="button"
                        onClick={() => setEqFilter(key)}
                        className={`rounded-lg px-2.5 py-1.5 text-xs font-bold ${
                          eqFilter === key
                            ? 'bg-[#0b1f3a] text-white dark:bg-blue-600'
                            : 'border border-slate-300 bg-white text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setEditingEquipment(undefined);
                      setIsEquipmentModalOpen(true);
                    }}
                    className="flex items-center gap-1 rounded-xl bg-blue-600 px-3 py-2 text-xs font-bold text-white"
                  >
                    <Plus className="h-4 w-4" /> Nuevo Equipo
                  </button>
                </div>

                <input
                  type="text"
                  value={eqQuery}
                  onChange={(e) => setEqQuery(e.target.value)}
                  placeholder="Buscar equipo por serial, código, marca o banca..."
                  className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500"
                />

                <div className="space-y-2">
                  {filteredEquipments.length === 0 && (
                    <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-6 text-center dark:border-slate-700 dark:bg-slate-900">
                      <p className="text-sm font-bold text-slate-700 dark:text-slate-200">
                        Sin equipos registrados
                      </p>
                      <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                        Pulsa &quot;+ Nuevo Equipo&quot; para registrar impresoras, celulares, routers o UPS con su serial.
                      </p>
                    </div>
                  )}
                  {filteredEquipments.map((eq) => {
                    const assignedBranch = eq.branchId ? branchMap.get(eq.branchId) : undefined;
                    return (
                      <div
                        key={eq.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-slate-900"
                      >
                        <div>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="rounded bg-slate-800 px-2 py-0.5 text-xs font-bold text-white dark:bg-slate-700">
                              {eq.assetCode}
                            </span>
                            <span className="rounded bg-blue-50 px-2 py-0.5 text-xs font-bold text-blue-800 dark:bg-blue-950/70 dark:text-blue-300">
                              SN: {eq.serialNumber}
                            </span>
                            <span
                              className={`rounded px-2 py-0.5 text-[11px] font-extrabold ${
                                eq.condition === 'OPERATIVO'
                                  ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300'
                                  : 'bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300'
                              }`}
                            >
                              {eq.condition}
                            </span>
                          </div>
                          <h3 className="mt-1 text-sm font-extrabold text-slate-900 dark:text-slate-100">
                            {eq.name} {eq.brandModel ? `· ${eq.brandModel}` : ''}
                          </h3>
                          <p className="text-xs text-slate-600 dark:text-slate-400">
                            Ubicación:{' '}
                            <strong className="text-slate-800 dark:text-slate-200">
                              {eq.locationType === 'ALMACEN'
                                ? 'Almacén Central'
                                : `${assignedBranch?.code ?? ''} — ${assignedBranch?.name ?? ''}`}
                            </strong>
                            {eq.lastVerifiedDate
                              ? ` · Verificado: ${eq.lastVerifiedDate}`
                              : ''}
                          </p>
                        </div>

                        <button
                          type="button"
                          onClick={() => {
                            setEditingEquipment(eq);
                            setIsEquipmentModalOpen(true);
                          }}
                          className="flex items-center gap-1 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-bold text-slate-700 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                        >
                          <Wrench className="h-3.5 w-3.5" /> Editar
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}

        {/* TAB 4: REPORTES EXCEL & WORD */}
        {activeTab === 'reports' && (
          <div className="space-y-4">
            {/* Bloque Excel */}
            <section className="rounded-2xl border border-emerald-200 bg-white p-4 shadow-xs dark:border-emerald-900/60 dark:bg-slate-900">
              <div className="flex items-center gap-2 text-emerald-800 dark:text-emerald-400">
                <FileSpreadsheet className="h-5 w-5" />
                <h2 className="text-base font-extrabold">
                  Libro Maestro de Excel (.xlsx — 7 Hojas)
                </h2>
              </div>
              <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                Incluye Resumen General, Inventario de Almacén, Equipos con Serial, Directorio de las{' '}
                {snapshot.branches.length} Bancas (con Latitud/Longitud) e Historial completo de fechas de Entregas y Levantamientos.
              </p>

              <div className="mt-3 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => handleExportExcel(false)}
                  className="flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2.5 text-xs font-bold text-white shadow-xs hover:bg-emerald-500"
                >
                  <Download className="h-4 w-4" /> Descargar Excel (.xlsx)
                </button>
                <button
                  type="button"
                  onClick={() => handleExportExcel(true)}
                  className="flex items-center gap-1.5 rounded-xl border border-emerald-600 px-3.5 py-2.5 text-xs font-bold text-emerald-800 dark:border-emerald-500 dark:text-emerald-300"
                >
                  <Share2 className="h-4 w-4" /> Compartir Excel
                </button>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="flex items-center gap-1.5 rounded-xl border border-slate-300 bg-slate-50 px-3.5 py-2.5 text-xs font-bold text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                >
                  <Upload className="h-4 w-4" /> Importar Excel (.xlsx)
                </button>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".xlsx"
                  onChange={handleImportExcelFile}
                  className="hidden"
                />
              </div>
            </section>

            {/* Bloque Reporte General Word */}
            <section className="rounded-2xl border border-blue-200 bg-white p-4 shadow-xs dark:border-blue-900/60 dark:bg-slate-900">
              <div className="flex items-center gap-2 text-blue-900 dark:text-blue-400">
                <FileText className="h-5 w-5" />
                <h2 className="text-base font-extrabold">
                  Reporte General en Word (.docx) con Toda la Información del Excel
                </h2>
              </div>
              <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                Genera un documento formal Word con el estado del almacén, equipos, las{' '}
                {snapshot.branches.length} bancas y todas las fechas de entregas y levantamientos.
              </p>

              <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-3">
                <div>
                  <label className="mb-1 block text-[11px] font-bold text-slate-600 dark:text-slate-400">
                    Desde Fecha (Opcional)
                  </label>
                  <input
                    type="date"
                    value={reportFromDate}
                    onChange={(e) => setReportFromDate(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-bold text-slate-600 dark:text-slate-400">
                    Hasta Fecha (Opcional)
                  </label>
                  <input
                    type="date"
                    value={reportToDate}
                    onChange={(e) => setReportToDate(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-bold text-slate-600 dark:text-slate-400">
                    Zona (Opcional)
                  </label>
                  <select
                    value={reportZone}
                    onChange={(e) => setReportZone(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                  >
                    <option value="">Todas las zonas</option>
                    {zones.map((z) => (
                      <option key={z} value={z}>
                        {z}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="mt-3 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => handleDownloadGeneralWord(false)}
                  className="flex items-center gap-1.5 rounded-xl bg-blue-700 px-4 py-2.5 text-xs font-bold text-white hover:bg-blue-600 dark:bg-blue-600 dark:hover:bg-blue-500"
                >
                  <Download className="h-4 w-4" /> Descargar Reporte General Word (.docx)
                </button>
                <button
                  type="button"
                  onClick={() => handleDownloadGeneralWord(true)}
                  className="flex items-center gap-1.5 rounded-xl border border-blue-600 px-3.5 py-2.5 text-xs font-bold text-blue-800 dark:border-blue-500 dark:text-blue-300"
                >
                  <Share2 className="h-4 w-4" /> Compartir Word
                </button>
              </div>
            </section>

            {/* Historial completo de Entregas -> Conduces Word */}
            <section className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
              <h3 className="mb-2.5 text-sm font-extrabold text-slate-900 dark:text-slate-100">
                Conduces de Entrega a Bancas ({snapshot.deliveries.length})
              </h3>
              <div className="space-y-2">
                {snapshot.deliveries.length === 0 && (
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Sin entregas registradas todavía.
                  </p>
                )}
                {snapshot.deliveries.map((del) => (
                  <div
                    key={del.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 p-3 dark:border-slate-800 dark:bg-slate-800/40"
                  >
                    <div>
                      <p className="text-xs font-extrabold text-blue-800 dark:text-blue-400">
                        {del.date} · {del.folio}
                      </p>
                      <p className="text-sm font-bold text-slate-900 dark:text-slate-100">
                        {del.branchCode} — {del.branchName}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {[
                          ...del.consumableLines.map((c) => `${c.quantity} ${c.itemName}`),
                          ...del.equipmentLines.map((e) => `${e.action} ${e.serialNumber}`),
                        ].join(' · ')}
                      </p>
                    </div>
                    <div className="flex gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleDownloadDeliveryWord(del.id, del.folio, false)}
                        className="rounded-lg bg-blue-600 px-3 py-2 text-xs font-bold text-white"
                      >
                        Word (.docx)
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDownloadDeliveryWord(del.id, del.folio, true)}
                        className="rounded-lg border border-slate-300 px-2.5 py-2 text-xs font-bold text-slate-700 dark:border-slate-700 dark:text-slate-200"
                        aria-label="Compartir Conduce"
                      >
                        <Share2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </section>

            {/* Historial completo de Levantamientos -> Actas Word */}
            <section className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
              <h3 className="mb-2.5 text-sm font-extrabold text-slate-900 dark:text-slate-100">
                Actas de Levantamiento en Bancas y Almacén ({snapshot.audits.length})
              </h3>
              <div className="space-y-2">
                {snapshot.audits.length === 0 && (
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Sin levantamientos registrados todavía.
                  </p>
                )}
                {snapshot.audits.map((aud) => (
                  <div
                    key={aud.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 p-3 dark:border-slate-800 dark:bg-slate-800/40"
                  >
                    <div>
                      <p className="text-xs font-extrabold text-emerald-800 dark:text-emerald-400">
                        {aud.date} · {aud.folio} · {aud.targetType}
                      </p>
                      <p className="text-sm font-bold text-slate-900 dark:text-slate-100">
                        {aud.targetType === 'ALMACEN'
                          ? 'Almacén Central'
                          : `${aud.branchCode} — ${aud.branchName}`}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Auditor: {aud.auditedBy} · {aud.consumableChecks.length} consumibles,{' '}
                        {aud.equipmentChecks.length} equipos
                      </p>
                    </div>
                    <div className="flex gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleDownloadAuditWord(aud.id, aud.folio, false)}
                        className="rounded-lg bg-emerald-700 px-3 py-2 text-xs font-bold text-white dark:bg-emerald-600"
                      >
                        Acta Word (.docx)
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDownloadAuditWord(aud.id, aud.folio, true)}
                        className="rounded-lg border border-slate-300 px-2.5 py-2 text-xs font-bold text-slate-700 dark:border-slate-700 dark:text-slate-200"
                        aria-label="Compartir Acta"
                      >
                        <Share2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          </div>
        )}
      </main>

      {/* Bottom Mobile Navigation Bar */}
      <nav className="fixed right-0 bottom-0 left-0 z-40 border-t border-slate-200 bg-white/95 backdrop-blur-xs dark:border-slate-800 dark:bg-slate-900/95">
        <div className="mx-auto grid max-w-4xl grid-cols-5">
          {(
            [
              ['home', 'Inicio', Home],
              ['branches', 'Bancas', Building2],
              ['map', 'Mapa', MapIcon],
              ['warehouse', 'Almacén', Package],
              ['reports', 'Reportes', FileText],
            ] as const
          ).map(([key, label, Icon]) => {
            const active = activeTab === key;
            return (
              <button
                key={key}
                type="button"
                onClick={() => setActiveTab(key)}
                className={`flex flex-col items-center justify-center py-2.5 text-xs font-bold transition ${
                  active
                    ? 'text-blue-700 dark:text-blue-400'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                <Icon className={`h-5 w-5 ${active ? 'stroke-[2.5]' : ''}`} />
                <span className="mt-0.5 text-[11px]">{label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* MODALS */}
      {isDeliveryOpen && (
        <DeliveryModal
          branches={snapshot.branches}
          consumables={snapshot.consumables}
          equipments={snapshot.equipments}
          initialBranchId={deliveryTargetBranchId ?? undefined}
          defaultOperator={operatorName}
          onSaveOperator={saveOperator}
          onSubmit={(input) => {
            const created = service.registerDelivery(input);
            markLocalChange();
            refreshState();
            setIsDeliveryOpen(false);
            setToast({
              message: `Entrega ${created.folio} registrada para ${created.branchCode} (${created.date}).`,
              wordActionLabel: 'Descargar Conduce Word',
              onWordAction: () => handleDownloadDeliveryWord(created.id, created.folio),
            });
          }}
          onClose={() => setIsDeliveryOpen(false)}
        />
      )}

      {auditModalConfig.open && (
        <AuditModal
          branches={snapshot.branches}
          consumables={snapshot.consumables}
          branchStocks={snapshot.branchStocks}
          equipments={snapshot.equipments}
          initialTargetType={auditModalConfig.targetType}
          initialBranchId={auditModalConfig.branchId}
          defaultAuditor={operatorName}
          onSaveOperator={saveOperator}
          onSubmit={(input) => {
            const created = service.registerAudit(input);
            markLocalChange();
            refreshState();
            setAuditModalConfig({ open: false, targetType: 'BANCA' });
            setToast({
              message: `Levantamiento ${created.folio} guardado (${created.date}).`,
              wordActionLabel: 'Descargar Acta Word',
              onWordAction: () => handleDownloadAuditWord(created.id, created.folio),
            });
          }}
          onClose={() => setAuditModalConfig({ open: false, targetType: 'BANCA' })}
        />
      )}

      {isWarehouseEntryOpen && (
        <WarehouseEntryModal
          consumables={snapshot.consumables}
          defaultOperator={operatorName}
          onSubmit={(input) => {
            const created = service.registerWarehouseEntry(input);
            markLocalChange();
            saveOperator(input.registeredBy);
            refreshState();
            setIsWarehouseEntryOpen(false);
            setToast({ message: `Entrada a almacén ${created.folio} registrada (${created.date}).` });
          }}
          onClose={() => setIsWarehouseEntryOpen(false)}
        />
      )}

      {isBranchModalOpen && (
        <BranchFormModal
          initial={editingBranch}
          initialCoords={newBranchInitialCoords}
          onSubmit={(input) => {
            const saved = service.upsertBranch(input);
            markLocalChange();
            refreshState();
            setIsBranchModalOpen(false);
            setNewBranchInitialCoords(null);
            setToast({ message: `Banca ${saved.code} guardada.` });
          }}
          onClose={() => {
            setIsBranchModalOpen(false);
            setNewBranchInitialCoords(null);
          }}
        />
      )}

      {isBulkModalOpen && (
        <BulkBranchesModal
          onSubmit={(rawText) => {
            const res = service.bulkImportBranchesFromText(rawText);
            markLocalChange();
            refreshState();
            setIsBulkModalOpen(false);
            setToast({
              message: `Carga masiva completada: ${res.added} nuevas, ${res.updated} actualizadas.`,
            });
          }}
          onClose={() => setIsBulkModalOpen(false)}
        />
      )}

      {isConsumableModalOpen && (
        <ConsumableFormModal
          initial={editingConsumable}
          onSubmit={(input) => {
            const saved = service.upsertConsumable(input);
            markLocalChange();
            refreshState();
            setIsConsumableModalOpen(false);
            setToast({ message: `Artículo ${saved.code} actualizado.` });
          }}
          onClose={() => setIsConsumableModalOpen(false)}
        />
      )}

      {isEquipmentModalOpen && (
        <EquipmentFormModal
          branches={snapshot.branches}
          initial={editingEquipment}
          onSubmit={(input) => {
            const saved = service.upsertEquipment(input);
            markLocalChange();
            refreshState();
            setIsEquipmentModalOpen(false);
            setToast({ message: `Equipo ${saved.assetCode} (${saved.serialNumber}) guardado.` });
          }}
          onClose={() => setIsEquipmentModalOpen(false)}
        />
      )}
    </div>
  );
};
