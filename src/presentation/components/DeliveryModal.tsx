import React, { useMemo, useState } from 'react';
import { Check, Minus, PackageCheck, Plus, Search, Truck, X } from 'lucide-react';
import type { RegisterDeliveryInput } from '../../application/inventoryService';
import type {
  Branch,
  ConsumableItem,
  EquipmentAsset,
  EquipmentCondition,
} from '../../domain/entities';

interface DeliveryModalProps {
  branches: Branch[];
  consumables: ConsumableItem[];
  equipments: EquipmentAsset[];
  initialBranchId?: string;
  defaultOperator: string;
  onSaveOperator: (name: string) => void;
  onSubmit: (input: RegisterDeliveryInput) => void;
  onClose: () => void;
}

const INPUT_CLASS =
  'w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-blue-400';

export const DeliveryModal: React.FC<DeliveryModalProps> = ({
  branches,
  consumables,
  equipments,
  initialBranchId,
  defaultOperator,
  onSaveOperator,
  onSubmit,
  onClose,
}) => {
  const activeBranches = useMemo(() => branches.filter((b) => b.isActive), [branches]);
  const initialBranch =
    activeBranches.find((b) => b.id === initialBranchId) ?? activeBranches[0];

  const [branchSearch, setBranchSearch] = useState('');
  const [branchId, setBranchId] = useState(initialBranch?.id ?? '');
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [deliveredBy, setDeliveredBy] = useState(defaultOperator);
  const [receivedBy, setReceivedBy] = useState(initialBranch?.contactName ?? '');
  const [notes, setNotes] = useState('');
  const [quantities, setQuantities] = useState<Record<string, number>>({});
  const [deliverAssetIds, setDeliverAssetIds] = useState<Record<string, boolean>>({});
  const [retireAssets, setRetireAssets] = useState<
    Record<string, { selected: boolean; condition: EquipmentCondition }>
  >({});
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const filteredBranches = useMemo(() => {
    const q = branchSearch.trim().toLowerCase();
    if (!q) return activeBranches.slice(0, 40);
    return activeBranches
      .filter((b) => `${b.code} ${b.name} ${b.zone}`.toLowerCase().includes(q))
      .slice(0, 40);
  }, [activeBranches, branchSearch]);

  const selectedBranch = useMemo(
    () => activeBranches.find((b) => b.id === branchId),
    [activeBranches, branchId]
  );

  const warehouseAssets = useMemo(
    () =>
      equipments.filter(
        (eq) => eq.locationType === 'ALMACEN' && eq.condition !== 'BAJA'
      ),
    [equipments]
  );

  const branchAssets = useMemo(
    () =>
      equipments.filter(
        (eq) => eq.locationType === 'BANCA' && eq.branchId === branchId
      ),
    [equipments, branchId]
  );

  const handleSelectBranch = (nextBranch: Branch) => {
    setBranchId(nextBranch.id);
    setReceivedBy(nextBranch.contactName || '');
    setRetireAssets({});
  };

  const adjustQty = (itemId: string, delta: number, maxStock: number) => {
    setQuantities((prev) => {
      const next = Math.max(0, Math.min(maxStock, (prev[itemId] ?? 0) + delta));
      return { ...prev, [itemId]: next };
    });
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    try {
      const consumableLines = Object.entries(quantities)
        .filter(([, qty]) => qty > 0)
        .map(([itemId, quantity]) => ({ itemId, quantity }));

      const equipmentLines = [
        ...Object.entries(deliverAssetIds)
          .filter(([, checked]) => checked)
          .map(([assetId]) => ({
            assetId,
            action: 'ENTREGA' as const,
          })),
        ...Object.entries(retireAssets)
          .filter(([, cfg]) => cfg.selected)
          .map(([assetId, cfg]) => ({
            assetId,
            action: 'RETIRO_ALMACEN' as const,
            condition: cfg.condition,
          })),
      ];

      onSaveOperator(deliveredBy);
      onSubmit({
        date,
        branchId,
        deliveredBy,
        receivedBy,
        consumableLines,
        equipmentLines,
        notes,
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Error al registrar entrega.');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/70 backdrop-blur-xs sm:items-center sm:p-4">
      <div className="flex max-h-[94vh] w-full max-w-2xl flex-col rounded-t-2xl border border-slate-200 bg-white shadow-2xl sm:rounded-2xl dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between rounded-t-2xl border-b border-slate-200 bg-[#0b1f3a] px-4 py-3.5 text-white dark:border-slate-800 dark:bg-slate-950">
          <div className="flex items-center gap-2">
            <Truck className="h-5 w-5 text-blue-300" />
            <h2 className="text-base font-bold">Registrar Entrega a Banca</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-200 hover:bg-white/10"
            aria-label="Cerrar"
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

          {/* Selector rápido de Banca */}
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-800/50">
            <label className="mb-1.5 block text-xs font-bold tracking-wide text-slate-600 uppercase dark:text-slate-300">
              1. Seleccionar Banca Destino ({activeBranches.length} activas)
            </label>
            <div className="relative mb-2">
              <Search className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-slate-400 dark:text-slate-500" />
              <input
                type="text"
                value={branchSearch}
                onChange={(e) => setBranchSearch(e.target.value)}
                placeholder="Buscar por número (ej. 045), nombre o zona..."
                className="w-full rounded-lg border border-slate-300 bg-white py-2 pr-3 pl-9 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-blue-400"
              />
            </div>
            <div className="flex max-h-32 flex-wrap gap-1.5 overflow-y-auto">
              {filteredBranches.map((b) => {
                const isSelected = b.id === branchId;
                return (
                  <button
                    key={b.id}
                    type="button"
                    onClick={() => handleSelectBranch(b)}
                    className={`rounded-lg px-2.5 py-1.5 text-left text-xs font-semibold transition ${
                      isSelected
                        ? 'bg-blue-600 text-white shadow-xs'
                        : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800'
                    }`}
                  >
                    {b.code} · {b.name}
                  </button>
                );
              })}
            </div>
            {selectedBranch && (
              <p className="mt-2 text-xs font-medium text-blue-800 dark:text-blue-300">
                Seleccionada: <strong>{selectedBranch.code}</strong> — {selectedBranch.name} ({selectedBranch.zone})
              </p>
            )}
          </div>

          {/* Fecha y responsables */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Fecha de Entrega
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
                Entregado Por
              </label>
              <input
                type="text"
                required
                value={deliveredBy}
                onChange={(e) => setDeliveredBy(e.target.value)}
                placeholder="Tu nombre"
                className={INPUT_CLASS}
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Recibido en Banca Por
              </label>
              <input
                type="text"
                required
                value={receivedBy}
                onChange={(e) => setReceivedBy(e.target.value)}
                placeholder="Nombre banquera/encargado"
                className={INPUT_CLASS}
              />
            </div>
          </div>

          {/* Consumibles */}
          <div>
            <h3 className="mb-2 text-xs font-bold tracking-wide text-slate-600 uppercase dark:text-slate-300">
              2. Consumibles / Mercancía a Entregar
            </h3>
            {consumables.length === 0 ? (
              <p className="rounded-xl border border-dashed border-slate-300 p-3 text-xs text-slate-500 dark:border-slate-700 dark:text-slate-400">
                No hay consumibles registrados en almacén todavía.
              </p>
            ) : (
              <div className="space-y-2">
                {consumables.map((item) => {
                  const qty = quantities[item.id] ?? 0;
                  return (
                    <div
                      key={item.id}
                      className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border p-2.5 ${
                        qty > 0
                          ? 'border-blue-500 bg-blue-50/50 dark:border-blue-500 dark:bg-blue-950/40'
                          : 'border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-800/60'
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-semibold text-slate-800 dark:text-slate-100">
                          {item.name}
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          {item.code} · Disponible en almacén:{' '}
                          <strong
                            className={
                              item.warehouseStock <= item.minStock
                                ? 'text-amber-600 dark:text-amber-400'
                                : 'text-emerald-700 dark:text-emerald-400'
                            }
                          >
                            {item.warehouseStock} {item.unit}
                          </strong>
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => adjustQty(item.id, -1, item.warehouseStock)}
                          className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-300 bg-white text-slate-700 active:bg-slate-100 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-200 dark:active:bg-slate-800"
                        >
                          <Minus className="h-4 w-4" />
                        </button>
                        <input
                          type="number"
                          min={0}
                          max={item.warehouseStock}
                          value={qty || ''}
                          placeholder="0"
                          onChange={(e) =>
                            setQuantities((prev) => ({
                              ...prev,
                              [item.id]: Math.max(0, Number(e.target.value) || 0),
                            }))
                          }
                          className="h-9 w-16 rounded-lg border border-slate-300 bg-white text-center text-sm font-bold text-slate-900 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-100"
                        />
                        <button
                          type="button"
                          onClick={() => adjustQty(item.id, 1, item.warehouseStock)}
                          className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-300 bg-white text-slate-700 active:bg-slate-100 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-200 dark:active:bg-slate-800"
                        >
                          <Plus className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => adjustQty(item.id, 5, item.warehouseStock)}
                          className="h-9 rounded-lg bg-slate-100 px-2 text-xs font-bold text-slate-700 hover:bg-slate-200 dark:bg-slate-700 dark:text-slate-100 dark:hover:bg-slate-600"
                        >
                          +5
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Equipos disponibles en almacén */}
          {warehouseAssets.length > 0 && (
            <div>
              <h3 className="mb-2 text-xs font-bold tracking-wide text-slate-600 uppercase dark:text-slate-300">
                3. Entregar Equipo desde Almacén (Opcional)
              </h3>
              <div className="space-y-1.5">
                {warehouseAssets.map((asset) => {
                  const checked = Boolean(deliverAssetIds[asset.id]);
                  return (
                    <label
                      key={asset.id}
                      className={`flex cursor-pointer items-center justify-between rounded-xl border p-2.5 text-sm ${
                        checked
                          ? 'border-blue-600 bg-blue-50 dark:border-blue-500 dark:bg-blue-950/40'
                          : 'border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-800/60'
                      }`}
                    >
                      <div>
                        <p className="font-semibold text-slate-800 dark:text-slate-100">
                          {asset.assetCode} · {asset.name}
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          Serial: {asset.serialNumber} · {asset.condition}
                        </p>
                      </div>
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={(e) =>
                          setDeliverAssetIds((prev) => ({
                            ...prev,
                            [asset.id]: e.target.checked,
                          }))
                        }
                        className="h-5 w-5 accent-blue-600"
                      />
                    </label>
                  );
                })}
              </div>
            </div>
          )}

          {/* Retirar equipo averiado desde la banca */}
          {branchAssets.length > 0 && (
            <div>
              <h3 className="mb-2 text-xs font-bold tracking-wide text-amber-700 uppercase dark:text-amber-400">
                Retirar Equipo de esta Banca hacia Almacén (Cambio / Avería)
              </h3>
              <div className="space-y-1.5">
                {branchAssets.map((asset) => {
                  const cfg = retireAssets[asset.id] ?? {
                    selected: false,
                    condition: 'AVERIADO' as EquipmentCondition,
                  };
                  return (
                    <div
                      key={asset.id}
                      className={`rounded-xl border p-2.5 text-sm ${
                        cfg.selected
                          ? 'border-amber-500 bg-amber-50 dark:border-amber-600 dark:bg-amber-950/40'
                          : 'border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-800/60'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <div>
                          <p className="font-semibold text-slate-800 dark:text-slate-100">
                            {asset.assetCode} · {asset.name}
                          </p>
                          <p className="text-xs text-slate-500 dark:text-slate-400">
                            Serial: {asset.serialNumber}
                          </p>
                        </div>
                        <input
                          type="checkbox"
                          checked={cfg.selected}
                          onChange={(e) =>
                            setRetireAssets((prev) => ({
                              ...prev,
                              [asset.id]: { ...cfg, selected: e.target.checked },
                            }))
                          }
                          className="h-5 w-5 accent-amber-600"
                        />
                      </div>
                      {cfg.selected && (
                        <div className="mt-2">
                          <select
                            value={cfg.condition}
                            onChange={(e) =>
                              setRetireAssets((prev) => ({
                                ...prev,
                                [asset.id]: {
                                  ...cfg,
                                  condition: e.target.value as EquipmentCondition,
                                },
                              }))
                            }
                            className="w-full rounded-lg border border-amber-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-900 dark:border-amber-700 dark:bg-slate-900 dark:text-slate-100"
                          >
                            <option value="AVERIADO">Retirar como AVERIADO</option>
                            <option value="EN_REPARACION">Retirar EN REPARACIÓN</option>
                            <option value="OPERATIVO">Retirar OPERATIVO</option>
                          </select>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
              Observaciones (Opcional)
            </label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Detalle adicional de la entrega..."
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
              className="flex flex-2 items-center justify-center gap-2 rounded-xl bg-blue-600 py-3 text-sm font-bold text-white shadow-md hover:bg-blue-700 dark:hover:bg-blue-500"
            >
              <Check className="h-4 w-4" />
              Guardar Entrega
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export { PackageCheck };
