import React, { useState } from 'react';
import { X } from 'lucide-react';
import type {
  RegisterWarehouseEntryInput,
  UpsertBranchInput,
  UpsertConsumableInput,
  UpsertEquipmentInput,
} from '../../application/inventoryService';
import type {
  Branch,
  ConsumableItem,
  EquipmentAsset,
  EquipmentCondition,
  LocationType,
} from '../../domain/entities';

export const WarehouseEntryModal: React.FC<{
  consumables: ConsumableItem[];
  defaultOperator: string;
  onSubmit: (input: RegisterWarehouseEntryInput) => void;
  onClose: () => void;
}> = ({ consumables, defaultOperator, onSubmit, onClose }) => {
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [supplierOrSource, setSupplierOrSource] = useState('');
  const [registeredBy, setRegisteredBy] = useState(defaultOperator);
  const [notes, setNotes] = useState('');
  const [quantities, setQuantities] = useState<Record<string, number>>({});
  const [err, setErr] = useState<string | null>(null);

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    setErr(null);
    try {
      const consumableLines = Object.entries(quantities)
        .filter(([, q]) => q > 0)
        .map(([itemId, quantity]) => ({ itemId, quantity }));
      onSubmit({ date, supplierOrSource, registeredBy, consumableLines, notes });
    } catch (error) {
      setErr(error instanceof Error ? error.message : 'Error al registrar entrada.');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/60 sm:items-center sm:p-4">
      <div className="flex max-h-[92vh] w-full max-w-lg flex-col rounded-t-2xl bg-white shadow-2xl sm:rounded-2xl">
        <div className="flex items-center justify-between bg-[#0b1f3a] px-4 py-3 text-white rounded-t-2xl">
          <h2 className="text-base font-bold">Entrada de Mercancía al Almacén</h2>
          <button type="button" onClick={onClose} className="p-1">
            <X className="h-5 w-5" />
          </button>
        </div>
        <form onSubmit={handleSave} className="space-y-3 overflow-y-auto p-4">
          {err && <p className="rounded-lg bg-red-50 p-2.5 text-xs font-semibold text-red-700">{err}</p>}
          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="mb-1 block text-xs font-semibold">Fecha Entrada</label>
              <input
                type="date"
                required
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold">Registrado Por</label>
              <input
                type="text"
                required
                value={registeredBy}
                onChange={(e) => setRegisteredBy(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold">Suplidor u Origen</label>
            <input
              type="text"
              required
              value={supplierOrSource}
              onChange={(e) => setSupplierOrSource(e.target.value)}
              placeholder="Ej. Compra suplidor / Reabastecimiento central"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div className="space-y-2">
            <p className="text-xs font-bold text-slate-600 uppercase">Cantidades que Ingresan</p>
            {consumables.map((c) => (
              <div key={c.id} className="flex items-center justify-between rounded-lg border border-slate-200 p-2">
                <div>
                  <p className="text-sm font-semibold">{c.name}</p>
                  <p className="text-xs text-slate-500">Actual: {c.warehouseStock} {c.unit}</p>
                </div>
                <input
                  type="number"
                  min={0}
                  placeholder="0"
                  value={quantities[c.id] || ''}
                  onChange={(e) =>
                    setQuantities((prev) => ({
                      ...prev,
                      [c.id]: Math.max(0, Number(e.target.value) || 0),
                    }))
                  }
                  className="h-9 w-20 rounded-lg border border-slate-300 text-center text-sm font-bold"
                />
              </div>
            ))}
          </div>
          <textarea
            rows={2}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Factura o notas..."
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
          <button
            type="submit"
            className="w-full rounded-xl bg-blue-600 py-3 text-sm font-bold text-white"
          >
            Guardar Entrada a Almacén
          </button>
        </form>
      </div>
    </div>
  );
};

export const BranchFormModal: React.FC<{
  initial?: Branch;
  onSubmit: (input: UpsertBranchInput) => void;
  onClose: () => void;
}> = ({ initial, onSubmit, onClose }) => {
  const [code, setCode] = useState(initial?.code ?? '');
  const [name, setName] = useState(initial?.name ?? '');
  const [zone, setZone] = useState(initial?.zone ?? 'Zona Centro');
  const [address, setAddress] = useState(initial?.address ?? '');
  const [contactName, setContactName] = useState(initial?.contactName ?? '');
  const [contactPhone, setContactPhone] = useState(initial?.contactPhone ?? '');
  const [notes, setNotes] = useState(initial?.notes ?? '');
  const [err, setErr] = useState<string | null>(null);

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    try {
      onSubmit({
        id: initial?.id,
        code,
        name,
        zone,
        address,
        contactName,
        contactPhone,
        notes,
      });
    } catch (error) {
      setErr(error instanceof Error ? error.message : 'Error al guardar banca.');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/60 sm:items-center sm:p-4">
      <div className="w-full max-w-md rounded-t-2xl bg-white shadow-2xl sm:rounded-2xl">
        <div className="flex items-center justify-between bg-[#0b1f3a] px-4 py-3 text-white rounded-t-2xl">
          <h2 className="text-base font-bold">{initial ? 'Editar Banca' : 'Nueva Banca'}</h2>
          <button type="button" onClick={onClose} className="p-1">
            <X className="h-5 w-5" />
          </button>
        </div>
        <form onSubmit={handleSave} className="space-y-2.5 p-4">
          {err && <p className="rounded-lg bg-red-50 p-2 text-xs font-semibold text-red-700">{err}</p>}
          <div className="grid grid-cols-2 gap-2">
            <input
              required
              value={code}
              onChange={(e) => setCode(e.target.value)}
              placeholder="Código (ej. B-206)"
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <input
              required
              value={zone}
              onChange={(e) => setZone(e.target.value)}
              placeholder="Zona / Ruta"
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <input
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Nombre de la Banca / Sucursal"
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
          <input
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            placeholder="Dirección"
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
          <div className="grid grid-cols-2 gap-2">
            <input
              value={contactName}
              onChange={(e) => setContactName(e.target.value)}
              placeholder="Encargado / Banquera"
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <input
              value={contactPhone}
              onChange={(e) => setContactPhone(e.target.value)}
              placeholder="Teléfono"
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <textarea
            rows={2}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Notas..."
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
          <button
            type="submit"
            className="w-full rounded-xl bg-blue-600 py-3 text-sm font-bold text-white"
          >
            Guardar Banca
          </button>
        </form>
      </div>
    </div>
  );
};

export const BulkBranchesModal: React.FC<{
  onSubmit: (rawText: string) => void;
  onClose: () => void;
}> = ({ onSubmit, onClose }) => {
  const [text, setText] = useState('');
  const [err, setErr] = useState<string | null>(null);

  const handleImport = (e: React.FormEvent) => {
    e.preventDefault();
    try {
      onSubmit(text);
    } catch (error) {
      setErr(error instanceof Error ? error.message : 'Error en carga masiva.');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/60 sm:items-center sm:p-4">
      <div className="w-full max-w-lg rounded-t-2xl bg-white shadow-2xl sm:rounded-2xl">
        <div className="flex items-center justify-between bg-[#0b1f3a] px-4 py-3 text-white rounded-t-2xl">
          <h2 className="text-base font-bold">Pegar Lista Masiva de Bancas (+200)</h2>
          <button type="button" onClick={onClose} className="p-1">
            <X className="h-5 w-5" />
          </button>
        </div>
        <form onSubmit={handleImport} className="space-y-3 p-4">
          {err && <p className="rounded-lg bg-red-50 p-2 text-xs font-semibold text-red-700">{err}</p>}
          <p className="text-xs text-slate-600">
            Copia y pega desde Excel o texto (una banca por línea, separada por tabulación o <code>|</code>):
            <br />
            <strong>Código | Nombre | Zona | Dirección | Encargado | Teléfono</strong>
          </p>
          <textarea
            rows={7}
            required
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={'B-001 | Banca Centro 1 | Zona Centro | Calle Duarte 10 | María | 809-555-0001\nB-002 | Banca Villa | Villa Cesarina | Calle 5 | José | 829-555-0002'}
            className="w-full rounded-lg border border-slate-300 p-2.5 font-mono text-xs"
          />
          <button
            type="submit"
            className="w-full rounded-xl bg-blue-600 py-3 text-sm font-bold text-white"
          >
            Importar / Actualizar Bancas
          </button>
        </form>
      </div>
    </div>
  );
};

export const ConsumableFormModal: React.FC<{
  initial?: ConsumableItem;
  onSubmit: (input: UpsertConsumableInput) => void;
  onClose: () => void;
}> = ({ initial, onSubmit, onClose }) => {
  const [code, setCode] = useState(initial?.code ?? '');
  const [name, setName] = useState(initial?.name ?? '');
  const [category, setCategory] = useState(initial?.category ?? 'Papelería Térmica');
  const [unit, setUnit] = useState(initial?.unit ?? 'unidad');
  const [warehouseStock, setWarehouseStock] = useState(initial?.warehouseStock ?? 0);
  const [minStock, setMinStock] = useState(initial?.minStock ?? 10);
  const [err, setErr] = useState<string | null>(null);

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    try {
      onSubmit({ id: initial?.id, code, name, category, unit, warehouseStock, minStock });
    } catch (error) {
      setErr(error instanceof Error ? error.message : 'Error al guardar artículo.');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/60 sm:items-center sm:p-4">
      <div className="w-full max-w-md rounded-t-2xl bg-white shadow-2xl sm:rounded-2xl">
        <div className="flex items-center justify-between bg-[#0b1f3a] px-4 py-3 text-white rounded-t-2xl">
          <h2 className="text-base font-bold">
            {initial ? 'Editar Consumible' : 'Nuevo Consumible en Almacén'}
          </h2>
          <button type="button" onClick={onClose} className="p-1">
            <X className="h-5 w-5" />
          </button>
        </div>
        <form onSubmit={handleSave} className="space-y-2.5 p-4">
          {err && <p className="rounded-lg bg-red-50 p-2 text-xs font-semibold text-red-700">{err}</p>}
          <div className="grid grid-cols-2 gap-2">
            <input
              required
              value={code}
              onChange={(e) => setCode(e.target.value)}
              placeholder="Código (ej. CON-007)"
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <input
              required
              value={unit}
              onChange={(e) => setUnit(e.target.value)}
              placeholder="Unidad (rollo, caja...)"
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <input
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Nombre del artículo / mercancía"
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
          <input
            required
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            placeholder="Categoría"
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="mb-1 block text-xs font-semibold">Stock Actual</label>
              <input
                type="number"
                min={0}
                required
                value={warehouseStock}
                onChange={(e) => setWarehouseStock(Math.max(0, Number(e.target.value) || 0))}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold">Stock Mínimo (Alerta)</label>
              <input
                type="number"
                min={0}
                required
                value={minStock}
                onChange={(e) => setMinStock(Math.max(0, Number(e.target.value) || 0))}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>
          <button
            type="submit"
            className="w-full rounded-xl bg-blue-600 py-3 text-sm font-bold text-white"
          >
            Guardar Consumible
          </button>
        </form>
      </div>
    </div>
  );
};

export const EquipmentFormModal: React.FC<{
  branches: Branch[];
  initial?: EquipmentAsset;
  onSubmit: (input: UpsertEquipmentInput) => void;
  onClose: () => void;
}> = ({ branches, initial, onSubmit, onClose }) => {
  const [assetCode, setAssetCode] = useState(initial?.assetCode ?? '');
  const [name, setName] = useState(initial?.name ?? '');
  const [category, setCategory] = useState(initial?.category ?? 'Impresoras');
  const [brandModel, setBrandModel] = useState(initial?.brandModel ?? '');
  const [serialNumber, setSerialNumber] = useState(initial?.serialNumber ?? '');
  const [condition, setCondition] = useState<EquipmentCondition>(initial?.condition ?? 'OPERATIVO');
  const [locationType, setLocationType] = useState<LocationType>(initial?.locationType ?? 'ALMACEN');
  const [branchId, setBranchId] = useState(initial?.branchId ?? branches[0]?.id ?? '');
  const [notes, setNotes] = useState(initial?.notes ?? '');
  const [err, setErr] = useState<string | null>(null);

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    try {
      onSubmit({
        id: initial?.id,
        assetCode,
        name,
        category,
        brandModel,
        serialNumber,
        condition,
        locationType,
        branchId: locationType === 'BANCA' ? branchId : null,
        notes,
      });
    } catch (error) {
      setErr(error instanceof Error ? error.message : 'Error al guardar equipo.');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/60 sm:items-center sm:p-4">
      <div className="w-full max-w-md rounded-t-2xl bg-white shadow-2xl sm:rounded-2xl">
        <div className="flex items-center justify-between bg-[#0b1f3a] px-4 py-3 text-white rounded-t-2xl">
          <h2 className="text-base font-bold">{initial ? 'Editar Equipo' : 'Registrar Equipo con Serial'}</h2>
          <button type="button" onClick={onClose} className="p-1">
            <X className="h-5 w-5" />
          </button>
        </div>
        <form onSubmit={handleSave} className="space-y-2.5 p-4">
          {err && <p className="rounded-lg bg-red-50 p-2 text-xs font-semibold text-red-700">{err}</p>}
          <div className="grid grid-cols-2 gap-2">
            <input
              required
              value={assetCode}
              onChange={(e) => setAssetCode(e.target.value)}
              placeholder="Código (ej. EQ-0010)"
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <input
              required
              value={serialNumber}
              onChange={(e) => setSerialNumber(e.target.value)}
              placeholder="Serial único"
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <input
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Equipo (ej. Impresora Térmica Epson)"
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
          <div className="grid grid-cols-2 gap-2">
            <input
              required
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              placeholder="Categoría"
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <input
              value={brandModel}
              onChange={(e) => setBrandModel(e.target.value)}
              placeholder="Marca / Modelo"
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <select
              value={condition}
              onChange={(e) => setCondition(e.target.value as EquipmentCondition)}
              className="rounded-lg border border-slate-300 px-2.5 py-2 text-sm"
            >
              <option value="OPERATIVO">OPERATIVO</option>
              <option value="AVERIADO">AVERIADO</option>
              <option value="EN_REPARACION">EN REPARACIÓN</option>
              <option value="BAJA">BAJA</option>
            </select>
            <select
              value={locationType}
              onChange={(e) => setLocationType(e.target.value as LocationType)}
              className="rounded-lg border border-slate-300 px-2.5 py-2 text-sm"
            >
              <option value="ALMACEN">En Almacén</option>
              <option value="BANCA">Asignado a Banca</option>
            </select>
          </div>
          {locationType === 'BANCA' && (
            <select
              value={branchId}
              onChange={(e) => setBranchId(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            >
              {branches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.code} — {b.name}
                </option>
              ))}
            </select>
          )}
          <textarea
            rows={2}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Notas del equipo..."
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
          <button
            type="submit"
            className="w-full rounded-xl bg-blue-600 py-3 text-sm font-bold text-white"
          >
            Guardar Equipo
          </button>
        </form>
      </div>
    </div>
  );
};
