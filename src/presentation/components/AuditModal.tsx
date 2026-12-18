import React, { useEffect, useMemo, useState } from 'react';
import { ClipboardCheck, Search, X } from 'lucide-react';
import type { RegisterAuditInput } from '../../application/inventoryService';
import type {
  AuditVerifiedCondition,
  Branch,
  BranchConsumableStock,
  ConsumableItem,
  EquipmentAsset,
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

      onSaveOperator(auditedBy);
      onSubmit({
        date,
        targetType,
        branchId: targetType === 'BANCA' ? branchId : null,
        auditedBy,
        presentPerson,
        consumableChecks,
        equipmentChecks,
        observations,
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Error al guardar levantamiento.');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/60 backdrop-blur-xs sm:items-center sm:p-4">
      <div className="flex max-h-[94vh] w-full max-w-2xl flex-col rounded-t-2xl bg-white shadow-2xl sm:rounded-2xl">
        <div className="flex items-center justify-between border-b border-slate-200 bg-emerald-900 px-4 py-3.5 text-white rounded-t-2xl">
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
            <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm font-medium text-red-700">
              {errorMsg}
            </div>
          )}

          {/* Ubicación: Banca vs Almacén */}
          <div className="grid grid-cols-2 gap-2 rounded-xl bg-slate-100 p-1">
            <button
              type="button"
              onClick={() => handleSwitchTarget('BANCA')}
              className={`rounded-lg py-2.5 text-xs font-bold transition ${
                targetType === 'BANCA'
                  ? 'bg-white text-emerald-900 shadow-xs'
                  : 'text-slate-600'
              }`}
            >
              En Sucursal / Banca
            </button>
            <button
              type="button"
              onClick={() => handleSwitchTarget('ALMACEN')}
              className={`rounded-lg py-2.5 text-xs font-bold transition ${
                targetType === 'ALMACEN'
                  ? 'bg-white text-emerald-900 shadow-xs'
                  : 'text-slate-600'
              }`}
            >
              En Almacén Central
            </button>
          </div>

          {targetType === 'BANCA' && (
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
              <label className="mb-1.5 block text-xs font-bold text-slate-600 uppercase">
                Banca Auditada
              </label>
              <div className="relative mb-2">
                <Search className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-slate-400" />
                <input
                  type="text"
                  value={branchSearch}
                  onChange={(e) => setBranchSearch(e.target.value)}
                  placeholder="Buscar banca por número, código o zona..."
                  className="w-full rounded-lg border border-slate-300 bg-white py-2 pr-3 pl-9 text-sm"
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
                        : 'border border-slate-200 bg-white text-slate-700'
                    }`}
                  >
                    {b.code} · {b.name}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Fecha y responsables */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Fecha Levantamiento
              </label>
              <input
                type="date"
                required
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Realizado Por
              </label>
              <input
                type="text"
                required
                value={auditedBy}
                onChange={(e) => setAuditedBy(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                En Presencia De
              </label>
              <input
                type="text"
                required
                value={presentPerson}
                onChange={(e) => setPresentPerson(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>

          {/* Conteo físico de mercancías */}
          <div>
            <div className="mb-2 flex items-center justify-between">
              <h3 className="text-xs font-bold tracking-wide text-slate-600 uppercase">
                Conteo Físico de Mercancía / Consumibles
              </h3>
              {targetType === 'ALMACEN' && (
                <label className="flex items-center gap-1.5 text-xs font-semibold text-emerald-800">
                  <input
                    type="checkbox"
                    checked={applyWarehouseAdjustment}
                    onChange={(e) => setApplyWarehouseAdjustment(e.target.checked)}
                    className="h-4 w-4 accent-emerald-700"
                  />
                  Ajustar stock al conteo
                </label>
              )}
            </div>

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
                      state.enabled ? 'border-emerald-500 bg-emerald-50/40' : 'border-slate-200 bg-white'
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
                          className="h-4 w-4 accent-emerald-700"
                        />
                        <span className="truncate text-sm font-semibold text-slate-800">
                          {item.name}
                        </span>
                      </label>

                      {state.enabled && (
                        <div className="flex items-center gap-2 text-xs">
                          <span className="text-slate-500">Esp: {expected}</span>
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
                            className="h-8 w-16 rounded-lg border border-slate-300 bg-white text-center text-sm font-bold"
                          />
                          <span
                            className={`font-bold ${
                              diff === 0
                                ? 'text-emerald-700'
                                : diff < 0
                                  ? 'text-red-600'
                                  : 'text-blue-600'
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

          {/* Verificación de equipos en sitio */}
          <div>
            <h3 className="mb-2 text-xs font-bold tracking-wide text-slate-600 uppercase">
              Equipos Asignados en {targetType === 'ALMACEN' ? 'Almacén' : 'esta Banca'} (
              {relevantEquipments.length})
            </h3>
            {relevantEquipments.length === 0 ? (
              <p className="rounded-xl border border-dashed border-slate-300 p-3 text-xs text-slate-500">
                No hay equipos con serial registrados en esta ubicación.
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
                    <div key={eq.id} className="rounded-xl border border-slate-200 bg-white p-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <p className="text-sm font-semibold text-slate-800">
                            {eq.assetCode} · {eq.name}
                          </p>
                          <p className="text-xs text-slate-500">Serial: {eq.serialNumber}</p>
                        </div>
                        <div className="flex items-center gap-2">
                          <label className="flex items-center gap-1 text-xs font-semibold">
                            <input
                              type="checkbox"
                              checked={st.present}
                              onChange={(e) =>
                                setEqStates((prev) => ({
                                  ...prev,
                                  [eq.id]: { ...st, present: e.target.checked },
                                }))
                              }
                              className="h-4 w-4 accent-emerald-700"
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
                              className="rounded-lg border border-slate-300 px-2 py-1 text-xs font-semibold"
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
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              Observaciones del Levantamiento
            </label>
            <textarea
              rows={2}
              value={observations}
              onChange={(e) => setObservations(e.target.value)}
              placeholder="Hallazgos, estado físico, novedades..."
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>

          <div className="flex gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 rounded-xl border border-slate-300 py-3 text-sm font-semibold text-slate-700"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="flex-2 rounded-xl bg-emerald-700 py-3 text-sm font-bold text-white shadow-md hover:bg-emerald-800"
            >
              Guardar Levantamiento
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
