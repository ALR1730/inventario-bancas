import React, { useState } from 'react';
import { Crosshair, MapPin, X } from 'lucide-react';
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
import { parseCoordinatesFromText, type GeoPoint } from '../../domain/geo';

const MODAL_BACKDROP =
  'fixed inset-0 z-50 flex items-end justify-center bg-slate-950/70 backdrop-blur-xs sm:items-center sm:p-4';
const MODAL_CARD =
  'flex max-h-[92vh] w-full flex-col rounded-t-2xl border border-slate-200 bg-white shadow-2xl sm:rounded-2xl dark:border-slate-800 dark:bg-slate-900';
const MODAL_HEADER =
  'flex items-center justify-between rounded-t-2xl border-b border-slate-200 bg-[#0b1f3a] px-4 py-3 text-white dark:border-slate-800 dark:bg-slate-950';
const FIELD_INPUT =
  'w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-blue-400';
const ERROR_BOX =
  'rounded-lg border border-red-200 bg-red-50 p-2.5 text-xs font-semibold text-red-700 dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-300';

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
    <div className={MODAL_BACKDROP}>
      <div className={`${MODAL_CARD} max-w-lg`}>
        <div className={MODAL_HEADER}>
          <h2 className="text-base font-bold">Entrada de Mercancía al Almacén</h2>
          <button type="button" onClick={onClose} className="rounded-lg p-1 hover:bg-white/10">
            <X className="h-5 w-5" />
          </button>
        </div>
        <form onSubmit={handleSave} className="space-y-3 overflow-y-auto p-4">
          {err && <p className={ERROR_BOX}>{err}</p>}
          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Fecha Entrada
              </label>
              <input
                type="date"
                required
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className={FIELD_INPUT}
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Registrado Por
              </label>
              <input
                type="text"
                required
                value={registeredBy}
                onChange={(e) => setRegisteredBy(e.target.value)}
                className={FIELD_INPUT}
              />
            </div>
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
              Suplidor u Origen
            </label>
            <input
              type="text"
              required
              value={supplierOrSource}
              onChange={(e) => setSupplierOrSource(e.target.value)}
              placeholder="Ej. Compra suplidor / Reabastecimiento central"
              className={FIELD_INPUT}
            />
          </div>
          <div className="space-y-2">
            <p className="text-xs font-bold text-slate-600 uppercase dark:text-slate-300">
              Cantidades que Ingresan
            </p>
            {consumables.length === 0 && (
              <p className="rounded-lg border border-dashed border-slate-300 p-3 text-xs text-slate-500 dark:border-slate-700 dark:text-slate-400">
                Registra al menos un consumible en Almacén antes de cargar entradas.
              </p>
            )}
            {consumables.map((c) => (
              <div
                key={c.id}
                className="flex items-center justify-between rounded-lg border border-slate-200 bg-white p-2 dark:border-slate-700 dark:bg-slate-800/60"
              >
                <div>
                  <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">{c.name}</p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Actual: {c.warehouseStock} {c.unit}
                  </p>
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
                  className="h-9 w-20 rounded-lg border border-slate-300 bg-white text-center text-sm font-bold text-slate-900 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-100"
                />
              </div>
            ))}
          </div>
          <textarea
            rows={2}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Factura o notas..."
            className={FIELD_INPUT}
          />
          <button
            type="submit"
            className="w-full rounded-xl bg-blue-600 py-3 text-sm font-bold text-white hover:bg-blue-700 dark:hover:bg-blue-500"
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
  initialCoords?: GeoPoint | null;
  onSubmit: (input: UpsertBranchInput) => void;
  onClose: () => void;
}> = ({ initial, initialCoords, onSubmit, onClose }) => {
  const [code, setCode] = useState(initial?.code ?? '');
  const [name, setName] = useState(initial?.name ?? '');
  const [zone, setZone] = useState(initial?.zone ?? 'Zona Centro');
  const [address, setAddress] = useState(initial?.address ?? '');
  const [contactName, setContactName] = useState(initial?.contactName ?? '');
  const [contactPhone, setContactPhone] = useState(initial?.contactPhone ?? '');
  const [notes, setNotes] = useState(initial?.notes ?? '');
  const [locationInput, setLocationInput] = useState('');
  const [latText, setLatText] = useState(
    initial?.latitude != null
      ? String(initial.latitude)
      : initialCoords
        ? String(initialCoords.latitude)
        : ''
  );
  const [lngText, setLngText] = useState(
    initial?.longitude != null
      ? String(initial.longitude)
      : initialCoords
        ? String(initialCoords.longitude)
        : ''
  );
  const [gpsBusy, setGpsBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const handleUseCurrentGps = () => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setErr('Tu dispositivo no soporta GPS en el navegador.');
      return;
    }
    setErr(null);
    setGpsBusy(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLatText(pos.coords.latitude.toFixed(6));
        setLngText(pos.coords.longitude.toFixed(6));
        setLocationInput('');
        setGpsBusy(false);
      },
      () => {
        setErr('No se pudo leer el GPS. Verifica los permisos de ubicación.');
        setGpsBusy(false);
      },
      { enableHighAccuracy: true, timeout: 10_000 }
    );
  };

  const handleLocationInputChange = (val: string) => {
    setLocationInput(val);
    const parsed = parseCoordinatesFromText(val);
    if (parsed) {
      setLatText(parsed.latitude.toFixed(6));
      setLngText(parsed.longitude.toFixed(6));
      setErr(null);
    }
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    setErr(null);
    try {
      const hasLat = latText.trim().length > 0;
      const hasLng = lngText.trim().length > 0;
      onSubmit({
        id: initial?.id,
        code,
        name,
        zone,
        address,
        contactName,
        contactPhone,
        latitude: hasLat && hasLng ? Number(latText) : null,
        longitude: hasLat && hasLng ? Number(lngText) : null,
        locationInput: !hasLat && !hasLng && locationInput.trim() ? locationInput : undefined,
        notes,
      });
    } catch (error) {
      setErr(error instanceof Error ? error.message : 'Error al guardar banca.');
    }
  };

  return (
    <div className={MODAL_BACKDROP}>
      <div className={`${MODAL_CARD} max-w-md`}>
        <div className={MODAL_HEADER}>
          <h2 className="text-base font-bold">{initial ? 'Editar Banca' : 'Nueva Banca'}</h2>
          <button type="button" onClick={onClose} className="rounded-lg p-1 hover:bg-white/10">
            <X className="h-5 w-5" />
          </button>
        </div>
        <form onSubmit={handleSave} className="space-y-2.5 overflow-y-auto p-4">
          {err && <p className={ERROR_BOX}>{err}</p>}
          <div className="grid grid-cols-2 gap-2">
            <input
              required
              value={code}
              onChange={(e) => setCode(e.target.value)}
              placeholder="Código (ej. B-206)"
              className={FIELD_INPUT}
            />
            <input
              required
              value={zone}
              onChange={(e) => setZone(e.target.value)}
              placeholder="Zona / Ruta"
              className={FIELD_INPUT}
            />
          </div>
          <input
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Nombre de la Banca / Sucursal"
            className={FIELD_INPUT}
          />
          <input
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            placeholder="Dirección"
            className={FIELD_INPUT}
          />
          <div className="grid grid-cols-2 gap-2">
            <input
              value={contactName}
              onChange={(e) => setContactName(e.target.value)}
              placeholder="Encargado / Banquera"
              className={FIELD_INPUT}
            />
            <input
              value={contactPhone}
              onChange={(e) => setContactPhone(e.target.value)}
              placeholder="Teléfono"
              className={FIELD_INPUT}
            />
          </div>

          <div className="space-y-2 rounded-xl border border-blue-200 bg-blue-50/60 p-3 dark:border-blue-900/70 dark:bg-blue-950/35">
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-1 text-xs font-extrabold text-blue-950 dark:text-blue-200">
                <MapPin className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" /> Ubicación en Mapa (Opcional)
              </span>
              <button
                type="button"
                disabled={gpsBusy}
                onClick={handleUseCurrentGps}
                className="flex items-center gap-1 rounded-lg bg-blue-600 px-2.5 py-1 text-[11px] font-bold text-white disabled:opacity-50"
              >
                <Crosshair className="h-3 w-3" />
                {gpsBusy ? 'Leyendo GPS...' : 'Usar mi GPS'}
              </button>
            </div>
            <input
              type="text"
              value={locationInput}
              onChange={(e) => handleLocationInputChange(e.target.value)}
              placeholder="Pegar link de WhatsApp / Google Maps o lat, lng..."
              className="w-full rounded-lg border border-blue-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 dark:border-blue-800 dark:bg-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500"
            />
            <div className="grid grid-cols-2 gap-2">
              <input
                type="text"
                value={latText}
                onChange={(e) => setLatText(e.target.value)}
                placeholder="Latitud (ej. 18.4539)"
                className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500"
              />
              <input
                type="text"
                value={lngText}
                onChange={(e) => setLngText(e.target.value)}
                placeholder="Longitud (ej. -69.3086)"
                className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500"
              />
            </div>
          </div>

          <textarea
            rows={2}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Notas..."
            className={FIELD_INPUT}
          />
          <button
            type="submit"
            className="w-full rounded-xl bg-blue-600 py-3 text-sm font-bold text-white hover:bg-blue-700 dark:hover:bg-blue-500"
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
    <div className={MODAL_BACKDROP}>
      <div className={`${MODAL_CARD} max-w-lg`}>
        <div className={MODAL_HEADER}>
          <h2 className="text-base font-bold">Pegar Lista Masiva de Bancas (+200)</h2>
          <button type="button" onClick={onClose} className="rounded-lg p-1 hover:bg-white/10">
            <X className="h-5 w-5" />
          </button>
        </div>
        <form onSubmit={handleImport} className="space-y-3 overflow-y-auto p-4">
          {err && <p className={ERROR_BOX}>{err}</p>}
          <p className="text-xs text-slate-600 dark:text-slate-300">
            Copia y pega desde Excel o texto (una banca por línea, separada por tabulación o{' '}
            <code className="rounded bg-slate-100 px-1 dark:bg-slate-800">|</code>):
            <br />
            <strong>Código | Nombre | Zona | Dirección | Encargado | Teléfono | Latitud | Longitud</strong>
            <br />
            (Latitud y Longitud son opcionales; también puedes pegar un link de Google Maps en la 7ma columna).
          </p>
          <textarea
            rows={7}
            required
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={'B-001 | Banca Centro 1 | Zona Centro | Calle Duarte 10 | María | 809-555-0001\nB-002 | Banca Villa | Villa Cesarina | Calle 5 | José | 829-555-0002'}
            className="w-full rounded-lg border border-slate-300 bg-white p-2.5 font-mono text-xs text-slate-900 placeholder:text-slate-400 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-500"
          />
          <button
            type="submit"
            className="w-full rounded-xl bg-blue-600 py-3 text-sm font-bold text-white hover:bg-blue-700 dark:hover:bg-blue-500"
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
    <div className={MODAL_BACKDROP}>
      <div className={`${MODAL_CARD} max-w-md`}>
        <div className={MODAL_HEADER}>
          <h2 className="text-base font-bold">
            {initial ? 'Editar Consumible' : 'Nuevo Consumible en Almacén'}
          </h2>
          <button type="button" onClick={onClose} className="rounded-lg p-1 hover:bg-white/10">
            <X className="h-5 w-5" />
          </button>
        </div>
        <form onSubmit={handleSave} className="space-y-2.5 overflow-y-auto p-4">
          {err && <p className={ERROR_BOX}>{err}</p>}
          <div className="grid grid-cols-2 gap-2">
            <input
              required
              value={code}
              onChange={(e) => setCode(e.target.value)}
              placeholder="Código (ej. CON-007)"
              className={FIELD_INPUT}
            />
            <input
              required
              value={unit}
              onChange={(e) => setUnit(e.target.value)}
              placeholder="Unidad (rollo, caja...)"
              className={FIELD_INPUT}
            />
          </div>
          <input
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Nombre del artículo / mercancía"
            className={FIELD_INPUT}
          />
          <input
            required
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            placeholder="Categoría"
            className={FIELD_INPUT}
          />
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Stock Actual
              </label>
              <input
                type="number"
                min={0}
                required
                value={warehouseStock}
                onChange={(e) => setWarehouseStock(Math.max(0, Number(e.target.value) || 0))}
                className={FIELD_INPUT}
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Stock Mínimo (Alerta)
              </label>
              <input
                type="number"
                min={0}
                required
                value={minStock}
                onChange={(e) => setMinStock(Math.max(0, Number(e.target.value) || 0))}
                className={FIELD_INPUT}
              />
            </div>
          </div>
          <button
            type="submit"
            className="w-full rounded-xl bg-blue-600 py-3 text-sm font-bold text-white hover:bg-blue-700 dark:hover:bg-blue-500"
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
    <div className={MODAL_BACKDROP}>
      <div className={`${MODAL_CARD} max-w-md`}>
        <div className={MODAL_HEADER}>
          <h2 className="text-base font-bold">
            {initial ? 'Editar Equipo' : 'Registrar Equipo con Serial'}
          </h2>
          <button type="button" onClick={onClose} className="rounded-lg p-1 hover:bg-white/10">
            <X className="h-5 w-5" />
          </button>
        </div>
        <form onSubmit={handleSave} className="space-y-2.5 overflow-y-auto p-4">
          {err && <p className={ERROR_BOX}>{err}</p>}
          <div className="grid grid-cols-2 gap-2">
            <input
              required
              value={assetCode}
              onChange={(e) => setAssetCode(e.target.value)}
              placeholder="Código (ej. EQ-0010)"
              className={FIELD_INPUT}
            />
            <input
              required
              value={serialNumber}
              onChange={(e) => setSerialNumber(e.target.value)}
              placeholder="Serial único"
              className={FIELD_INPUT}
            />
          </div>
          <input
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Equipo (ej. Impresora Térmica Epson)"
            className={FIELD_INPUT}
          />
          <div className="grid grid-cols-2 gap-2">
            <input
              required
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              placeholder="Categoría"
              className={FIELD_INPUT}
            />
            <input
              value={brandModel}
              onChange={(e) => setBrandModel(e.target.value)}
              placeholder="Marca / Modelo"
              className={FIELD_INPUT}
            />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <select
              value={condition}
              onChange={(e) => setCondition(e.target.value as EquipmentCondition)}
              className={FIELD_INPUT}
            >
              <option value="OPERATIVO">OPERATIVO</option>
              <option value="AVERIADO">AVERIADO</option>
              <option value="EN_REPARACION">EN REPARACIÓN</option>
              <option value="BAJA">BAJA</option>
            </select>
            <select
              value={locationType}
              onChange={(e) => setLocationType(e.target.value as LocationType)}
              className={FIELD_INPUT}
            >
              <option value="ALMACEN">En Almacén</option>
              <option value="BANCA">Asignado a Banca</option>
            </select>
          </div>
          {locationType === 'BANCA' && (
            <select
              value={branchId}
              onChange={(e) => setBranchId(e.target.value)}
              className={FIELD_INPUT}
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
            className={FIELD_INPUT}
          />
          <button
            type="submit"
            className="w-full rounded-xl bg-blue-600 py-3 text-sm font-bold text-white hover:bg-blue-700 dark:hover:bg-blue-500"
          >
            Guardar Equipo
          </button>
        </form>
      </div>
    </div>
  );
};
