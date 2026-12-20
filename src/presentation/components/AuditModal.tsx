import React, { useEffect, useMemo, useState } from 'react';
import { ClipboardCheck, Plus, Search, Trash2, X } from 'lucide-react';
import type {
  NewAuditConsumableInput,
  NewAuditEquipmentInput,
  RegisterAuditInput,
} from '../../application/inventoryService';
import type {
  AuditVerifiedCondition,
  Branch,
  BranchConsumableStock,
  ConsumableItem,
  EquipmentAsset,
  EquipmentCondition,
  LocationType,
} from '../../domain/entities';

interface AuditModalProps {
  branches: Branch[];
  consumables: ConsumableItem[];
  branchStocks: BranchConsumableStock[];
  equipments: EquipmentAsset[];
  initialTargetType: LocationType;
  initialBranchId?: string;
  defaultAuditor: string;
  onSaveOperator: (name: string) => void;
  onSubmit: (input: RegisterAuditInput) => void;
  onClose: () => void;
}

interface NewConsumableDraft {
  name: string;
  countedQuantity: string;
  unit: string;
  category: string;
  code: string;
  note: string;
}

interface NewEquipmentDraft {
  name: string;
  serialNumber: string;
  brandModel: string;
  category: string;
  condition: EquipmentCondition;
  note: string;
}

const EMPTY_CONSUMABLE_DRAFT: NewConsumableDraft = {
  name: '',
  countedQuantity: '1',
  unit: 'unidad',
  category: 'General',
  code: '',
  note: '',
};

const EMPTY_EQUIPMENT_DRAFT: NewEquipmentDraft = {
  name: '',
  serialNumber: '',
  brandModel: '',
  category: 'Equipos',
  condition: 'OPERATIVO',
  note: '',
};

const INPUT_CLASS =
  'w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-emerald-400';

const SMALL_INPUT_CLASS =
  'rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500';

export const AuditModal: React.FC<AuditModalProps> = ({
  branches,
  consumables,
  branchStocks,
  equipments,
  initialTargetType,
  initialBranchId,
  defaultAuditor,
  onSaveOperator,
  onSubmit,
  onClose,
}) => {
  const activeBranches = useMemo(() => branches.filter((b) => b.isActive), [branches]);
  const defaultBranch =
    activeBranches.find((b) => b.id === initialBranchId) ?? activeBranches[0];

  const [targetType, setTargetType] = useState<LocationType>(initialTargetType);
  const [branchSearch, setBranchSearch] = useState('');
  const [branchId, setBranchId] = useState(defaultBranch?.id ?? '');
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [auditedBy, setAuditedBy] = useState(defaultAuditor);
  const [presentPerson, setPresentPerson] = useState(
    initialTargetType === 'ALMACEN' ? 'Almacén Central' : defaultBranch?.contactName ?? ''
  );
  const [observations, setObservations] = useState('');
  const [applyWarehouseAdjustment, setApplyWarehouseAdjustment] = useState(true);
  const [counts, setCounts] = useState<
    Record<string, { enabled: boolean; counted: number; note: string }>
  >({});
  const [eqStates, setEqStates] = useState<
    Record<string, { condition: AuditVerifiedCondition; present: boolean; note: string }>
  >({});

  const [newConsumables, setNewConsumables] = useState<NewAuditConsumableInput[]>([]);
  const [showNewConsumableForm, setShowNewConsumableForm] = useState(false);
  const [consumableDraft, setConsumableDraft] = useState<NewConsumableDraft>(EMPTY_CONSUMABLE_DRAFT);

  const [newEquipments, setNewEquipments] = useState<NewAuditEquipmentInput[]>([]);
  const [showNewEquipmentForm, setShowNewEquipmentForm] = useState(false);
  const [equipmentDraft, setEquipmentDraft] = useState<NewEquipmentDraft>(EMPTY_EQUIPMENT_DRAFT);

  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const relevantEquipments = useMemo(() => {
    if (targetType === 'ALMACEN') {
      return equipments.filter((e) => e.locationType === 'ALMACEN');
    }
    return equipments.filter((e) => e.locationType === 'BANCA' && e.branchId === branchId);
  }, [equipments, targetType, branchId]);

  const getExpectedForConsumable = (item: ConsumableItem): number => {
    if (targetType === 'ALMACEN') {
      return item.warehouseStock;
    }
    const bs = branchStocks.find(
      (entry) => entry.branchId === branchId && entry.itemId === item.id
    );
    return bs?.lastAuditedQty ?? bs?.lastDeliveredQty ?? 0;
  };

  useEffect(() => {
    const nextCounts: Record<string, { enabled: boolean; counted: number; note: string }> = {};
    for (const item of consumables) {
      const expected = getExpectedForConsumable(item);
      const shouldEnableByDefault = targetType === 'ALMACEN' || expected > 0;
      nextCounts[item.id] = {
        enabled: shouldEnableByDefault,
        counted: expected,
        note: '',
      };
    }
    setCounts(nextCounts);

    const nextEq: Record<
      string,
      { condition: AuditVerifiedCondition; present: boolean; note: string }
    > = {};
    for (const eq of relevantEquipments) {
      nextEq[eq.id] = {
        condition: eq.condition,
        present: true,
        note: '',
      };
    }
    setEqStates(nextEq);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [targetType, branchId]);

  const filteredBranches = useMemo(() => {
    const q = branchSearch.trim().toLowerCase();
    if (!q) return activeBranches.slice(0, 40);
    return activeBranches
      .filter((b) => `${b.code} ${b.name} ${b.zone}`.toLowerCase().includes(q))
      .slice(0, 40);
  }, [activeBranches, branchSearch]);

  const handleSwitchTarget = (nextTarget: LocationType) => {
    setTargetType(nextTarget);
    if (nextTarget === 'ALMACEN') {
      setPresentPerson('Almacén Central');
    } else {
      const br = activeBranches.find((b) => b.id === branchId);
      setPresentPerson(br?.contactName ?? '');
    }
  };

  const buildConsumableFromDraft = (draft: NewConsumableDraft): NewAuditConsumableInput | null => {
    const cleanName = draft.name.trim();
    if (!cleanName) return null;
    return {
      name: cleanName,
      countedQuantity: Math.max(0, Number(draft.countedQuantity) || 0),
      unit: draft.unit.trim() || 'unidad',
      category: draft.category.trim() || 'General',
      code: draft.code.trim() || undefined,
      note: draft.note.trim() || undefined,
    };
  };

  const buildEquipmentFromDraft = (draft: NewEquipmentDraft): NewAuditEquipmentInput | null => {
    const cleanName = draft.name.trim();
    if (!cleanName) return null;
    return {
      name: cleanName,
      serialNumber: draft.serialNumber.trim() || undefined,
      brandModel: draft.brandModel.trim() || undefined,
      category: draft.category.trim() || 'Equipos',
      condition: draft.condition,
      note: draft.note.trim() || undefined,
    };
  };

  const handleAddNewConsumable = () => {
    const built = buildConsumableFromDraft(consumableDraft);
    if (!built) {
      setErrorMsg('Escribe el nombre del consumible nuevo para agregarlo.');
      return;
    }
    setErrorMsg(null);
    setNewConsumables((prev) => [...prev, built]);
    setConsumableDraft(EMPTY_CONSUMABLE_DRAFT);
    setShowNewConsumableForm(false);
  };

  const handleAddNewEquipment = () => {
    const built = buildEquipmentFromDraft(equipmentDraft);
    if (!built) {
      setErrorMsg('Escribe el nombre del equipo nuevo para agregarlo.');
      return;
    }
    setErrorMsg(null);
    setNewEquipments((prev) => [...prev, built]);
    setEquipmentDraft(EMPTY_EQUIPMENT_DRAFT);
    setShowNewEquipmentForm(false);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    try {
      const consumableChecks = consumables
        .filter((c) => counts[c.id]?.enabled)
        .map((c) => ({
          itemId: c.id,
          expectedQuantity: getExpectedForConsumable(c),
          countedQuantity: counts[c.id]?.counted ?? 0,
          applyAdjustment: targetType === 'ALMACEN' ? applyWarehouseAdjustment : false,
          note: counts[c.id]?.note ?? '',
        }));

      const equipmentChecks = relevantEquipments.map((eq) => {
        const st = eqStates[eq.id] ?? {
          condition: eq.condition,
          present: true,
          note: '',
        };
        return {
          assetId: eq.id,
          verifiedCondition: st.present ? st.condition : ('FALTANTE' as const),
          presentOnSite: st.present,
          note: st.note,
        };
      });

      const finalNewConsumables = [...newConsumables];
      if (showNewConsumableForm) {
        const pendingConsumable = buildConsumableFromDraft(consumableDraft);
        if (pendingConsumable) {
          finalNewConsumables.push(pendingConsumable);
        }
      }

      const finalNewEquipments = [...newEquipments];
      if (showNewEquipmentForm) {
        const pendingEquipment = buildEquipmentFromDraft(equipmentDraft);
        if (pendingEquipment) {
          finalNewEquipments.push(pendingEquipment);
        }
      }

      onSaveOperator(auditedBy);
      onSubmit({
        date,
        targetType,
        branchId: targetType === 'BANCA' ? branchId : null,
        auditedBy,
        presentPerson,
        consumableChecks,
        equipmentChecks,
        newConsumables: finalNewConsumables,
        newEquipments: finalNewEquipments,
        observations,
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Error al guardar levantamiento.');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/70 backdrop-blur-xs sm:items-center sm:p-4">
      <div className="flex max-h-[94vh] w-full max-w-2xl flex-col rounded-t-2xl border border-slate-200 bg-white shadow-2xl sm:rounded-2xl dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between rounded-t-2xl border-b border-slate-200 bg-emerald-900 px-4 py-3.5 text-white dark:border-slate-800 dark:bg-emerald-950">
          <div className="flex items-center gap-2">
            <ClipboardCheck className="h-5 w-5 text-emerald-300" />
            <h2 className="text-base font-bold">Registrar Levantamiento de Inventario</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-emerald-100 hover:bg-white/10"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 space-y-4 overflow-y-auto p-4">
          {errorMsg && (
            <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm font-medium text-red-700 dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-300">
              {errorMsg}
            </div>
          )}

          {/* Ubicación: Banca vs Almacén */}
          <div className="grid grid-cols-2 gap-2 rounded-xl bg-slate-100 p-1 dark:bg-slate-800">
            <button
              type="button"
              onClick={() => handleSwitchTarget('BANCA')}
              className={`rounded-lg py-2.5 text-xs font-bold transition ${
                targetType === 'BANCA'
                  ? 'bg-white text-emerald-900 shadow-xs dark:bg-slate-900 dark:text-emerald-300'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              En Sucursal / Banca
            </button>
            <button
              type="button"
              onClick={() => handleSwitchTarget('ALMACEN')}
              className={`rounded-lg py-2.5 text-xs font-bold transition ${
                targetType === 'ALMACEN'
                  ? 'bg-white text-emerald-900 shadow-xs dark:bg-slate-900 dark:text-emerald-300'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              En Almacén Central
            </button>
          </div>

          {targetType === 'BANCA' && (
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-800/50">
              <label className="mb-1.5 block text-xs font-bold text-slate-600 uppercase dark:text-slate-300">
                Banca Auditada
              </label>
              {activeBranches.length === 0 ? (
                <p className="text-xs font-medium text-amber-700 dark:text-amber-400">
                  No hay bancas registradas aún. Crea al menos una banca en la pestaña Bancas antes de levantar una sucursal.
                </p>
              ) : (
                <>
                  <div className="relative mb-2">
                    <Search className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-slate-400 dark:text-slate-500" />
                    <input
                      type="text"
                      value={branchSearch}
                      onChange={(e) => setBranchSearch(e.target.value)}
                      placeholder="Buscar banca por número, código o zona..."
                      className="w-full rounded-lg border border-slate-300 bg-white py-2 pr-3 pl-9 text-sm text-slate-900 placeholder:text-slate-400 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500"
                    />
                  </div>
                  <div className="flex max-h-28 flex-wrap gap-1.5 overflow-y-auto">
                    {filteredBranches.map((b) => (
                      <button
                        key={b.id}
                        type="button"
                        onClick={() => {
                          setBranchId(b.id);
                          setPresentPerson(b.contactName || '');
                        }}
                        className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold ${
                          b.id === branchId
                            ? 'bg-emerald-700 text-white'
                            : 'border border-slate-200 bg-white text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200'
                        }`}
                      >
                        {b.code} · {b.name}
                      </button>
                    ))}
                  </div>
                </>
              )}
            </div>
          )}

          {/* Fecha y responsables */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Fecha Levantamiento
              </label>
              <input
                type="date"
                required
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className={INPUT_CLASS}
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Realizado Por
              </label>
              <input
                type="text"
                required
                value={auditedBy}
                onChange={(e) => setAuditedBy(e.target.value)}
                className={INPUT_CLASS}
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                En Presencia De
              </label>
              <input
                type="text"
                required
                value={presentPerson}
                onChange={(e) => setPresentPerson(e.target.value)}
                className={INPUT_CLASS}
              />
            </div>
          </div>

          {/* Conteo físico de mercancías / consumibles */}
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-xs font-bold tracking-wide text-slate-600 uppercase dark:text-slate-300">
                Conteo Físico de Mercancía / Consumibles
              </h3>
              <div className="flex items-center gap-2">
                {targetType === 'ALMACEN' && consumables.length > 0 && (
                  <label className="flex items-center gap-1.5 text-xs font-semibold text-emerald-800 dark:text-emerald-300">
                    <input
                      type="checkbox"
                      checked={applyWarehouseAdjustment}
                      onChange={(e) => setApplyWarehouseAdjustment(e.target.checked)}
                      className="h-4 w-4 accent-emerald-600"
                    />
                    Ajustar stock
                  </label>
                )}
                <button
                  type="button"
                  onClick={() => setShowNewConsumableForm((v) => !v)}
                  className="flex items-center gap-1 rounded-lg bg-emerald-100 px-2.5 py-1.5 text-xs font-bold text-emerald-900 hover:bg-emerald-200 dark:bg-emerald-950/70 dark:text-emerald-300 dark:ring-1 dark:ring-emerald-800 dark:hover:bg-emerald-900/70"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Consumible nuevo
                </button>
              </div>
            </div>

            {showNewConsumableForm && (
              <div className="space-y-2 rounded-xl border border-emerald-300 bg-emerald-50/70 p-3 dark:border-emerald-800/80 dark:bg-emerald-950/35">
                <p className="text-xs font-bold text-emerald-900 dark:text-emerald-300">
                  Registrar consumible no pre-registrado
                </p>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                  <input
                    type="text"
                    value={consumableDraft.name}
                    onChange={(e) =>
                      setConsumableDraft((prev) => ({ ...prev, name: e.target.value }))
                    }
                    placeholder="Nombre * (ej. Rollo Térmico 80mm)"
                    className="sm:col-span-2 rounded-lg border border-emerald-300 bg-white px-2.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 dark:border-emerald-800 dark:bg-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500"
                  />
                  <input
                    type="number"
                    min={0}
                    value={consumableDraft.countedQuantity}
                    onChange={(e) =>
                      setConsumableDraft((prev) => ({
                        ...prev,
                        countedQuantity: e.target.value,
                      }))
                    }
                    placeholder="Cantidad *"
                    className="rounded-lg border border-emerald-300 bg-white px-2.5 py-2 text-sm font-bold text-slate-900 dark:border-emerald-800 dark:bg-slate-900 dark:text-slate-100"
                  />
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <input
                    type="text"
                    value={consumableDraft.unit}
                    onChange={(e) =>
                      setConsumableDraft((prev) => ({ ...prev, unit: e.target.value }))
                    }
                    placeholder="Unidad (rollo, caja)"
                    className={SMALL_INPUT_CLASS}
                  />
                  <input
                    type="text"
                    value={consumableDraft.category}
                    onChange={(e) =>
                      setConsumableDraft((prev) => ({ ...prev, category: e.target.value }))
                    }
                    placeholder="Categoría"
                    className={SMALL_INPUT_CLASS}
                  />
                  <input
                    type="text"
                    value={consumableDraft.code}
                    onChange={(e) =>
                      setConsumableDraft((prev) => ({ ...prev, code: e.target.value }))
                    }
                    placeholder="Código (auto)"
                    className={SMALL_INPUT_CLASS}
                  />
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={consumableDraft.note}
                    onChange={(e) =>
                      setConsumableDraft((prev) => ({ ...prev, note: e.target.value }))
                    }
                    placeholder="Nota opcional..."
                    className={`flex-1 ${SMALL_INPUT_CLASS}`}
                  />
                  <button
                    type="button"
                    onClick={handleAddNewConsumable}
                    className="rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-600"
                  >
                    Añadir
                  </button>
                </div>
              </div>
            )}

            {newConsumables.length > 0 && (
              <div className="space-y-1.5">
                {newConsumables.map((nc, idx) => (
                  <div
                    key={`${nc.name}-${idx}`}
                    className="flex items-center justify-between rounded-xl border border-emerald-300 bg-emerald-50 px-3 py-2 text-xs dark:border-emerald-800 dark:bg-emerald-950/40"
                  >
                    <div>
                      <span className="mr-1.5 rounded bg-emerald-700 px-1.5 py-0.5 text-[10px] font-bold text-white">
                        NUEVO
                      </span>
                      <strong className="text-slate-900 dark:text-slate-100">{nc.name}</strong>
                      <span className="ml-2 text-slate-600 dark:text-slate-300">
                        Contado: <strong>{nc.countedQuantity}</strong> {nc.unit || 'unidad'}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setNewConsumables((prev) => prev.filter((_, i) => i !== idx))
                      }
                      className="rounded p-1 text-red-600 hover:bg-red-100 dark:text-red-400 dark:hover:bg-red-950/60"
                      aria-label="Quitar consumible nuevo"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}

            {consumables.length === 0 && newConsumables.length === 0 && !showNewConsumableForm && (
              <p className="rounded-xl border border-dashed border-slate-300 p-3 text-xs text-slate-500 dark:border-slate-700 dark:text-slate-400">
                No hay consumibles pre-registrados. Pulsa <strong>+ Consumible nuevo</strong> para agregar mercancía directamente aquí.
              </p>
            )}

            <div className="space-y-2">
              {consumables.map((item) => {
                const expected = getExpectedForConsumable(item);
                const state = counts[item.id] ?? {
                  enabled: false,
                  counted: expected,
                  note: '',
                };
                const diff = state.counted - expected;

                return (
                  <div
                    key={item.id}
                    className={`rounded-xl border p-2.5 ${
                      state.enabled
                        ? 'border-emerald-500 bg-emerald-50/40 dark:border-emerald-600 dark:bg-emerald-950/30'
                        : 'border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-800/60'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2">
                        <input
                          type="checkbox"
                          checked={state.enabled}
                          onChange={(e) =>
                            setCounts((prev) => ({
                              ...prev,
                              [item.id]: { ...state, enabled: e.target.checked },
                            }))
                          }
                          className="h-4 w-4 accent-emerald-600"
                        />
                        <span className="truncate text-sm font-semibold text-slate-800 dark:text-slate-100">
                          {item.name}
                        </span>
                      </label>

                      {state.enabled && (
                        <div className="flex items-center gap-2 text-xs">
                          <span className="text-slate-500 dark:text-slate-400">Esp: {expected}</span>
                          <input
                            type="number"
                            min={0}
                            value={state.counted}
                            onChange={(e) =>
                              setCounts((prev) => ({
                                ...prev,
                                [item.id]: {
                                  ...state,
                                  counted: Math.max(0, Number(e.target.value) || 0),
                                },
                              }))
                            }
                            className="h-8 w-16 rounded-lg border border-slate-300 bg-white text-center text-sm font-bold text-slate-900 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-100"
                          />
                          <span
                            className={`font-bold ${
                              diff === 0
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : diff < 0
                                  ? 'text-red-600 dark:text-red-400'
                                  : 'text-blue-600 dark:text-blue-400'
                            }`}
                          >
                            {diff > 0 ? `+${diff}` : diff}
                          </span>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Verificación y alta directa de equipos en sitio */}
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-xs font-bold tracking-wide text-slate-600 uppercase dark:text-slate-300">
                Equipos en {targetType === 'ALMACEN' ? 'Almacén' : 'esta Banca'} (
                {relevantEquipments.length + newEquipments.length})
              </h3>
              <button
                type="button"
                onClick={() => setShowNewEquipmentForm((v) => !v)}
                className="flex items-center gap-1 rounded-lg bg-blue-100 px-2.5 py-1.5 text-xs font-bold text-blue-900 hover:bg-blue-200 dark:bg-blue-950/70 dark:text-blue-300 dark:ring-1 dark:ring-blue-800 dark:hover:bg-blue-900/70"
              >
                <Plus className="h-3.5 w-3.5" />
                Equipo nuevo
              </button>
            </div>

            {showNewEquipmentForm && (
              <div className="space-y-2 rounded-xl border border-blue-300 bg-blue-50/70 p-3 dark:border-blue-800/80 dark:bg-blue-950/35">
                <p className="text-xs font-bold text-blue-950 dark:text-blue-300">
                  Registrar equipo de la {targetType === 'ALMACEN' ? 'bodega' : 'banca'} no pre-registrado
                </p>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <input
                    type="text"
                    value={equipmentDraft.name}
                    onChange={(e) =>
                      setEquipmentDraft((prev) => ({ ...prev, name: e.target.value }))
                    }
                    placeholder="Equipo * (ej. Impresora Epson, UPS, Celular)"
                    className="rounded-lg border border-blue-300 bg-white px-2.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 dark:border-blue-800 dark:bg-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500"
                  />
                  <input
                    type="text"
                    value={equipmentDraft.serialNumber}
                    onChange={(e) =>
                      setEquipmentDraft((prev) => ({ ...prev, serialNumber: e.target.value }))
                    }
                    placeholder="Serial (opcional — auto si no tiene)"
                    className="rounded-lg border border-blue-300 bg-white px-2.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 dark:border-blue-800 dark:bg-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500"
                  />
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <input
                    type="text"
                    value={equipmentDraft.brandModel}
                    onChange={(e) =>
                      setEquipmentDraft((prev) => ({ ...prev, brandModel: e.target.value }))
                    }
                    placeholder="Marca / Modelo"
                    className={SMALL_INPUT_CLASS}
                  />
                  <input
                    type="text"
                    value={equipmentDraft.category}
                    onChange={(e) =>
                      setEquipmentDraft((prev) => ({ ...prev, category: e.target.value }))
                    }
                    placeholder="Categoría"
                    className={SMALL_INPUT_CLASS}
                  />
                  <select
                    value={equipmentDraft.condition}
                    onChange={(e) =>
                      setEquipmentDraft((prev) => ({
                        ...prev,
                        condition: e.target.value as EquipmentCondition,
                      }))
                    }
                    className={`${SMALL_INPUT_CLASS} font-semibold`}
                  >
                    <option value="OPERATIVO">OPERATIVO</option>
                    <option value="AVERIADO">AVERIADO</option>
                    <option value="EN_REPARACION">EN REPARACIÓN</option>
                    <option value="BAJA">BAJA</option>
                  </select>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={equipmentDraft.note}
                    onChange={(e) =>
                      setEquipmentDraft((prev) => ({ ...prev, note: e.target.value }))
                    }
                    placeholder="Observación del equipo..."
                    className={`flex-1 ${SMALL_INPUT_CLASS}`}
                  />
                  <button
                    type="button"
                    onClick={handleAddNewEquipment}
                    className="rounded-lg bg-blue-700 px-3 py-1.5 text-xs font-bold text-white hover:bg-blue-600"
                  >
                    Añadir
                  </button>
                </div>
              </div>
            )}

            {newEquipments.length > 0 && (
              <div className="space-y-1.5">
                {newEquipments.map((ne, idx) => (
                  <div
                    key={`${ne.name}-${idx}`}
                    className="flex items-center justify-between rounded-xl border border-blue-300 bg-blue-50 px-3 py-2 text-xs dark:border-blue-800 dark:bg-blue-950/40"
                  >
                    <div>
                      <span className="mr-1.5 rounded bg-blue-700 px-1.5 py-0.5 text-[10px] font-bold text-white">
                        NUEVO
                      </span>
                      <strong className="text-slate-900 dark:text-slate-100">{ne.name}</strong>
                      <span className="ml-2 text-slate-600 dark:text-slate-300">
                        SN: {ne.serialNumber || 'Auto'} · {ne.condition}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setNewEquipments((prev) => prev.filter((_, i) => i !== idx))
                      }
                      className="rounded p-1 text-red-600 hover:bg-red-100 dark:text-red-400 dark:hover:bg-red-950/60"
                      aria-label="Quitar equipo nuevo"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}

            {relevantEquipments.length === 0 && newEquipments.length === 0 && !showNewEquipmentForm ? (
              <p className="rounded-xl border border-dashed border-slate-300 p-3 text-xs text-slate-500 dark:border-slate-700 dark:text-slate-400">
                No hay equipos registrados aquí todavía. Pulsa <strong>+ Equipo nuevo</strong> para registrar impresoras, celulares, UPS o routers encontrados en sitio.
              </p>
            ) : (
              <div className="space-y-2">
                {relevantEquipments.map((eq) => {
                  const st = eqStates[eq.id] ?? {
                    condition: eq.condition,
                    present: true,
                    note: '',
                  };
                  return (
                    <div
                      key={eq.id}
                      className="rounded-xl border border-slate-200 bg-white p-2.5 dark:border-slate-700 dark:bg-slate-800/60"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                            {eq.assetCode} · {eq.name}
                          </p>
                          <p className="text-xs text-slate-500 dark:text-slate-400">
                            Serial: {eq.serialNumber}
                          </p>
                        </div>
                        <div className="flex items-center gap-2">
                          <label className="flex items-center gap-1 text-xs font-semibold text-slate-700 dark:text-slate-200">
                            <input
                              type="checkbox"
                              checked={st.present}
                              onChange={(e) =>
                                setEqStates((prev) => ({
                                  ...prev,
                                  [eq.id]: { ...st, present: e.target.checked },
                                }))
                              }
                              className="h-4 w-4 accent-emerald-600"
                            />
                            En sitio
                          </label>
                          {st.present && (
                            <select
                              value={st.condition}
                              onChange={(e) =>
                                setEqStates((prev) => ({
                                  ...prev,
                                  [eq.id]: {
                                    ...st,
                                    condition: e.target.value as AuditVerifiedCondition,
                                  },
                                }))
                              }
                              className="rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs font-semibold text-slate-900 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-100"
                            >
                              <option value="OPERATIVO">OPERATIVO</option>
                              <option value="AVERIADO">AVERIADO</option>
                              <option value="EN_REPARACION">EN REPARACIÓN</option>
                              <option value="BAJA">BAJA</option>
                            </select>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
              Observaciones del Levantamiento
            </label>
            <textarea
              rows={2}
              value={observations}
              onChange={(e) => setObservations(e.target.value)}
              placeholder="Hallazgos, estado físico, novedades..."
              className={INPUT_CLASS}
            />
          </div>

          <div className="flex gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 rounded-xl border border-slate-300 py-3 text-sm font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="flex-2 rounded-xl bg-emerald-700 py-3 text-sm font-bold text-white shadow-md hover:bg-emerald-800 dark:bg-emerald-600 dark:hover:bg-emerald-500"
            >
              Guardar Levantamiento
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
