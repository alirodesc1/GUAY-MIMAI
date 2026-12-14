import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Calendar as CalendarIcon,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  ClipboardCheck,
  Download,
  Plus,
  Search,
  Trash2,
  Truck,
  XCircle,
} from 'lucide-react';
import {
  GoodsReceiptLine,
  GoodsReceiptRecord,
  GuayMimaiDatabase,
  StockMovement,
  SupplierIncident,
} from '../types/fb';
import { formatEUR, round2 } from '../engine/calculations';
import { EmptyState } from '../components/EmptyState';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { ReceivingDocsUploadPanel } from '../components/ReceivingDocsUploadPanel';
import { exportRowsToExcel } from '../utils/exporters';

const WEEKDAY_BTNS: { dow: number; short: string; full: string }[] = [
  { dow: 1, short: 'L', full: 'Lunes' },
  { dow: 2, short: 'M', full: 'Martes' },
  { dow: 3, short: 'X', full: 'Miércoles' },
  { dow: 4, short: 'J', full: 'Jueves' },
  { dow: 5, short: 'V', full: 'Viernes' },
  { dow: 6, short: 'S', full: 'Sábado' },
  { dow: 0, short: 'D', full: 'Domingo' },
];

const MONTHS_ES = [
  'Enero',
  'Febrero',
  'Marzo',
  'Abril',
  'Mayo',
  'Junio',
  'Julio',
  'Agosto',
  'Septiembre',
  'Octubre',
  'Noviembre',
  'Diciembre',
];

function toIsoDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function emptyLine(): GoodsReceiptLine {
  return {
    id: `grl-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    productId: undefined,
    articleName: '',
    unit: 'kg',
    orderedQty: 0,
    receivedQty: 0,
    unitCostNet: 0,
    lotNumber: '',
    expirationDate: '',
    temperatureC: null,
    packagingOk: true,
    accepted: true,
    notes: '',
  };
}

export function ReceivingModule({
  db,
  onUpdateDb,
}: {
  db: GuayMimaiDatabase;
  onUpdateDb: (updater: (prev: GuayMimaiDatabase) => GuayMimaiDatabase) => void;
}) {
  const todayIso = toIsoDate(new Date());
  const [tab, setTab] = useState<'recepcion' | 'calendario'>('recepcion');
  const [search, setSearch] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [deleteId, setDeleteId] = useState<string | null>(null);

  // Calendar state
  const [calMonth, setCalMonth] = useState(() => {
    const now = new Date();
    return { year: now.getFullYear(), month: now.getMonth() };
  });
  const [selectedCalDate, setSelectedCalDate] = useState<string>(todayIso);

  // Receipt form state
  const [form, setForm] = useState({
    supplierId: '',
    supplierName: '',
    deliveryNoteNumber: '',
    scheduledDate: todayIso,
    receivedDate: todayIso,
    receivedTime: new Date().toTimeString().slice(0, 5),
    receiverName: '',
    overallTempC: '',
    hygieneCheckPassed: true,
    documentationOk: true,
    notes: '',
    updateInventory: true,
    logIncidentOnIssue: true,
  });
  const [lines, setLines] = useState<GoodsReceiptLine[]>([emptyLine()]);

  const stats = useMemo(() => {
    const total = db.goodsReceipts.length;
    const accepted = db.goodsReceipts.filter((r) => r.status === 'accepted').length;
    const partial = db.goodsReceipts.filter((r) => r.status === 'partial_incident').length;
    const rejected = db.goodsReceipts.filter((r) => r.status === 'rejected').length;
    const scheduledSuppliers = db.suppliers.filter((s) => (s.deliveryDaysOfWeek ?? []).length > 0).length;
    return { total, accepted, partial, rejected, scheduledSuppliers };
  }, [db.goodsReceipts, db.suppliers]);

  const filteredReceipts = useMemo(() => {
    const q = search.trim().toLowerCase();
    const sorted = [...db.goodsReceipts].sort((a, b) =>
      `${b.receivedDate} ${b.receivedTime}`.localeCompare(`${a.receivedDate} ${a.receivedTime}`),
    );
    if (!q) return sorted;
    return sorted.filter((r) =>
      `${r.receiptNumber} ${r.supplierName} ${r.deliveryNoteNumber} ${r.receiverName}`.toLowerCase().includes(q),
    );
  }, [db.goodsReceipts, search]);

  const handleSelectSupplier = (supId: string) => {
    if (!supId || supId === '__manual__') {
      setForm((f) => ({ ...f, supplierId: supId === '__manual__' ? '__manual__' : '', supplierName: '' }));
      return;
    }
    const sup = db.suppliers.find((s) => s.id === supId);
    if (!sup) return;
    setForm((f) => ({ ...f, supplierId: sup.id, supplierName: sup.name }));

    // Pre-populate lines from supplier catalog if lines is untouched
    const catalog = sup.catalogItems ?? [];
    if (catalog.length > 0 && lines.length === 1 && !lines[0].articleName) {
      setLines(
        catalog.map((c, idx) => ({
          id: `grl-${Date.now()}-${idx}`,
          productId: c.productId,
          articleName: c.itemName,
          unit: c.unit,
          orderedQty: c.qtyPerOrder ?? 0,
          receivedQty: c.qtyPerOrder ?? 0,
          unitCostNet: c.unitCostNet,
          lotNumber: '',
          expirationDate: '',
          temperatureC: null,
          packagingOk: true,
          accepted: true,
          notes: '',
        })),
      );
    }
  };

  const handleLineProductChange = (lineId: string, productId: string) => {
    const prod = db.products.find((p) => p.id === productId);
    setLines((prev) =>
      prev.map((ln) =>
        ln.id === lineId
          ? {
              ...ln,
              productId: prod?.id,
              articleName: prod ? prod.name : ln.articleName,
              unit: prod ? prod.baseUnit : ln.unit,
              unitCostNet:
                prod?.manualReferencePrice !== null && prod?.manualReferencePrice !== undefined
                  ? prod.manualReferencePrice
                  : ln.unitCostNet,
            }
          : ln,
      ),
    );
  };

  const startReceiptForDate = (isoDate: string, supId?: string) => {
    setForm((f) => ({
      ...f,
      scheduledDate: isoDate,
      receivedDate: isoDate,
      supplierId: supId || '',
      supplierName: supId ? db.suppliers.find((s) => s.id === supId)?.name || '' : '',
    }));
    if (supId) {
      const sup = db.suppliers.find((s) => s.id === supId);
      const catalog = sup?.catalogItems ?? [];
      if (catalog.length > 0) {
        setLines(
          catalog.map((c, idx) => ({
            id: `grl-${Date.now()}-${idx}`,
            productId: c.productId,
            articleName: c.itemName,
            unit: c.unit,
            orderedQty: c.qtyPerOrder ?? 0,
            receivedQty: c.qtyPerOrder ?? 0,
            unitCostNet: c.unitCostNet,
            lotNumber: '',
            expirationDate: '',
            temperatureC: null,
            packagingOk: true,
            accepted: true,
            notes: '',
          })),
        );
      } else {
        setLines([emptyLine()]);
      }
    } else {
      setLines([emptyLine()]);
    }
    setTab('recepcion');
    setShowForm(true);
  };

  const handleSaveReceipt = (e: React.FormEvent) => {
    e.preventDefault();
    const validLines = lines.filter((l) => l.articleName.trim());
    if (!form.supplierName.trim() || validLines.length === 0) return;

    const allRejected = validLines.every((l) => !l.accepted) || (!form.hygieneCheckPassed && !form.documentationOk);
    const anyIssue =
      !form.hygieneCheckPassed ||
      !form.documentationOk ||
      validLines.some((l) => !l.accepted || !l.packagingOk || l.receivedQty < l.orderedQty);

    const status: GoodsReceiptRecord['status'] = allRejected
      ? 'rejected'
      : anyIssue
      ? 'partial_incident'
      : 'accepted';

    const receiptNum = `REC-${new Date().getFullYear()}-${String(db.goodsReceipts.length + 1).padStart(3, '0')}`;
    const newRecord: GoodsReceiptRecord = {
      id: `rec-${Date.now()}`,
      receiptNumber: receiptNum,
      scheduledDate: form.scheduledDate || form.receivedDate,
      receivedDate: form.receivedDate,
      receivedTime: form.receivedTime || '09:00',
      supplierId: form.supplierId && form.supplierId !== '__manual__' ? form.supplierId : undefined,
      supplierName: form.supplierName.trim(),
      deliveryNoteNumber: form.deliveryNoteNumber.trim() || 'S/N',
      receiverName: form.receiverName.trim() || 'Encargado de turno',
      status,
      overallTempC: form.overallTempC !== '' ? Number(form.overallTempC) : null,
      hygieneCheckPassed: form.hygieneCheckPassed,
      documentationOk: form.documentationOk,
      lines: validLines,
      notes: form.notes.trim(),
      stockUpdated: form.updateInventory && status !== 'rejected',
    };

    onUpdateDb((prev) => {
      let nextProducts = prev.products;
      const newMovements: StockMovement[] = [];

      if (form.updateInventory && status !== 'rejected') {
        nextProducts = prev.products.map((prod) => {
          const matchingLines = validLines.filter(
            (l) =>
              l.accepted &&
              l.receivedQty > 0 &&
              (l.productId === prod.id || l.articleName.toLowerCase() === prod.name.toLowerCase()),
          );
          if (matchingLines.length === 0) return prod;
          const addedQty = round2(matchingLines.reduce((s, l) => s + l.receivedQty, 0));
          const latestExp = matchingLines.find((l) => l.expirationDate)?.expirationDate;
          return {
            ...prod,
            currentStock: round2(prod.currentStock + addedQty),
            expirationDate: latestExp || prod.expirationDate,
          };
        });

        for (const ln of validLines) {
          if (!ln.accepted || ln.receivedQty <= 0) continue;
          const matchedProd = prev.products.find(
            (p) => p.id === ln.productId || p.name.toLowerCase() === ln.articleName.toLowerCase(),
          );
          if (matchedProd) {
            newMovements.push({
              id: `mov-rec-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
              date: form.receivedDate,
              productId: matchedProd.id,
              productName: matchedProd.name,
              type: 'in',
              quantity: ln.receivedQty,
              unitCost: ln.unitCostNet > 0 ? ln.unitCostNet : null,
              reference: `Recepción ${receiptNum} · Alb. ${newRecord.deliveryNoteNumber}`,
              notes: ln.lotNumber ? `Lote: ${ln.lotNumber}` : undefined,
            });
          }
        }
      }

      let nextSuppliers = prev.suppliers;
      if (form.logIncidentOnIssue && status !== 'accepted' && newRecord.supplierId) {
        const discrepancyCost = round2(
          validLines.reduce((s, l) => {
            const diff = Math.max(0, l.orderedQty - (l.accepted ? l.receivedQty : 0));
            return s + diff * l.unitCostNet;
          }, 0),
        );
        const incident: SupplierIncident = {
          id: `inc-rec-${Date.now()}`,
          date: form.receivedDate,
          type: status === 'rejected' ? 'return' : 'missing_items',
          description: `Recepción ${receiptNum} (Alb. ${newRecord.deliveryNoteNumber}): ${
            status === 'rejected' ? 'Mercancía rechazada' : 'Incidencia/merma en entrega'
          }. ${form.notes || ''}`.trim(),
          economicImpact: discrepancyCost,
        };
        nextSuppliers = prev.suppliers.map((s) =>
          s.id === newRecord.supplierId ? { ...s, incidents: [incident, ...s.incidents] } : s,
        );
      }

      return {
        ...prev,
        goodsReceipts: [newRecord, ...prev.goodsReceipts],
        products: nextProducts,
        stockMovements: [...newMovements, ...prev.stockMovements],
        suppliers: nextSuppliers,
      };
    });

    setForm({
      supplierId: '',
      supplierName: '',
      deliveryNoteNumber: '',
      scheduledDate: todayIso,
      receivedDate: todayIso,
      receivedTime: new Date().toTimeString().slice(0, 5),
      receiverName: '',
      overallTempC: '',
      hygieneCheckPassed: true,
      documentationOk: true,
      notes: '',
      updateInventory: true,
      logIncidentOnIssue: true,
    });
    setLines([emptyLine()]);
    setShowForm(false);
    setExpandedId(newRecord.id);
  };

  // Calendar matrix calculation (Monday-first)
  const calendarDays = useMemo(() => {
    const firstOfMonth = new Date(calMonth.year, calMonth.month, 1);
    const lastOfMonth = new Date(calMonth.year, calMonth.month + 1, 0);
    const startOffset = (firstOfMonth.getDay() + 6) % 7; // 0 = Monday ... 6 = Sunday
    const totalDays = lastOfMonth.getDate();

    const cells: { iso: string; dayNum: number; inMonth: boolean; dow: number }[] = [];
    for (let i = -startOffset; i < totalDays + ((7 - ((startOffset + totalDays) % 7)) % 7); i++) {
      const dt = new Date(calMonth.year, calMonth.month, 1 + i);
      cells.push({
        iso: toIsoDate(dt),
        dayNum: dt.getDate(),
        inMonth: dt.getMonth() === calMonth.month,
        dow: dt.getDay(),
      });
    }
    return cells;
  }, [calMonth]);

  const toggleSupplierDay = (supplierId: string, dow: number) => {
    onUpdateDb((prev) => ({
      ...prev,
      suppliers: prev.suppliers.map((s) => {
        if (s.id !== supplierId) return s;
        const current = s.deliveryDaysOfWeek ?? [];
        const next = current.includes(dow) ? current.filter((d) => d !== dow) : [...current, dow];
        return { ...s, deliveryDaysOfWeek: next };
      }),
    }));
  };

  const selectedCalDow = useMemo(() => {
    const dt = new Date(`${selectedCalDate}T12:00:00`);
    return Number.isNaN(dt.getTime()) ? new Date().getDay() : dt.getDay();
  }, [selectedCalDate]);

  const selectedCalScheduledSuppliers = useMemo(
    () => db.suppliers.filter((s) => (s.deliveryDaysOfWeek ?? []).includes(selectedCalDow)),
    [db.suppliers, selectedCalDow],
  );

  const selectedCalReceipts = useMemo(
    () =>
      db.goodsReceipts.filter(
        (r) => r.scheduledDate === selectedCalDate || r.receivedDate === selectedCalDate,
      ),
    [db.goodsReceipts, selectedCalDate],
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900">
            Recepción de Mercancías y Calendario de Entregas
          </h2>
          <p className="text-sm text-slate-600">
            Control APPCC en muelle (albarán, temperaturas, lotes, caducidad) con actualización automática de inventario y agenda mensual de reparto.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() =>
              exportRowsToExcel(
                [
                  {
                    sheetName: 'Recepciones',
                    rows: db.goodsReceipts.map((r) => ({
                      Codigo_Recepcion: r.receiptNumber,
                      Fecha_Prevista: r.scheduledDate,
                      Fecha_Recepcion: r.receivedDate,
                      Hora: r.receivedTime,
                      Proveedor: r.supplierName,
                      Albaran: r.deliveryNoteNumber,
                      Estado: r.status,
                      Temp_C: r.overallTempC ?? '',
                      Higiene_OK: r.hygieneCheckPassed ? 'Sí' : 'No',
                      Doc_OK: r.documentationOk ? 'Sí' : 'No',
                      Lineas: r.lines.length,
                      Stock_Actualizado: r.stockUpdated ? 'Sí' : 'No',
                      Responsable: r.receiverName,
                    })),
                  },
                ],
                'guay_mimai_recepciones.xlsx',
              )
            }
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            <Download className="h-4 w-4" />
            Excel
          </button>
          <button
            type="button"
            onClick={() => {
              setTab('recepcion');
              setShowForm((v) => !v);
            }}
            className="inline-flex items-center gap-2 rounded-md bg-[#002D62] px-4 py-2 text-sm font-medium text-white hover:bg-blue-900"
          >
            <Plus className="h-4 w-4" />
            Nueva recepción
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <div className="text-xs text-slate-500">Recepciones Registradas</div>
          <div className="mt-1 text-xl font-bold font-mono tabular-nums text-slate-900">{stats.total}</div>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <div className="text-xs text-slate-500">Conformes</div>
          <div className="mt-1 text-xl font-bold font-mono tabular-nums text-emerald-700">{stats.accepted}</div>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <div className="text-xs text-slate-500">Con Incidencia / Parcial</div>
          <div className="mt-1 text-xl font-bold font-mono tabular-nums text-amber-700">{stats.partial}</div>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <div className="text-xs text-slate-500">Rechazadas</div>
          <div className="mt-1 text-xl font-bold font-mono tabular-nums text-[#CE1126]">{stats.rejected}</div>
        </div>
        <div className="rounded-lg border border-blue-200 bg-blue-50/40 p-4">
          <div className="text-xs text-[#002D62] font-medium">Proveedores en Calendario</div>
          <div className="mt-1 text-xl font-bold font-mono tabular-nums text-[#002D62]">
            {stats.scheduledSuppliers}/{db.suppliers.length}
          </div>
        </div>
      </div>

      {/* Sub-tabs */}
      <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1 w-fit">
        <button
          type="button"
          onClick={() => setTab('recepcion')}
          className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-sm font-medium rounded-md transition-colors ${
            tab === 'recepcion' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <ClipboardCheck className="h-4 w-4" />
          Recepción de Mercancías (APPCC)
        </button>
        <button
          type="button"
          onClick={() => setTab('calendario')}
          className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-sm font-medium rounded-md transition-colors ${
            tab === 'calendario' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <CalendarIcon className="h-4 w-4" />
          Calendario de Recepción de Mercancías
        </button>
      </div>

      <ReceivingDocsUploadPanel
        db={db}
        onUpdateDb={onUpdateDb}
        activeTab={tab}
        onReceiptApplied={(receiptId) => {
          setTab('recepcion');
          setExpandedId(receiptId);
        }}
      />

      {/* TAB 1: GOODS RECEIVING */}
      {tab === 'recepcion' && (
        <>
          {showForm && (
            <form onSubmit={handleSaveReceipt} className="rounded-lg border border-slate-200 bg-white p-5 space-y-5">
              <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
                <h3 className="text-sm font-bold text-[#002D62]">
                  Registro de Recepción de Mercancía y Verificación APPCC
                </h3>
                <button
                  type="button"
                  onClick={() => setShowForm(false)}
                  className="text-xs text-slate-500 hover:text-slate-900"
                >
                  Cerrar
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <div>
                  <label className="block text-[11px] text-slate-500 mb-1">Proveedor *</label>
                  <select
                    value={form.supplierId}
                    onChange={(e) => handleSelectSupplier(e.target.value)}
                    className="w-full rounded-md border border-slate-300 px-3 py-1.5 text-sm"
                  >
                    <option value="">Seleccionar proveedor...</option>
                    {db.suppliers.map((s) => (
                      <option key={s.id} value={s.id}>{s.name}</option>
                    ))}
                    <option value="__manual__">Otro proveedor (escribir nombre)</option>
                  </select>
                </div>
                {(form.supplierId === '__manual__' || form.supplierId === '') && (
                  <div>
                    <label className="block text-[11px] text-slate-500 mb-1">Nombre proveedor *</label>
                    <input
                      required
                      placeholder="Nombre proveedor"
                      value={form.supplierName}
                      onChange={(e) => setForm({ ...form, supplierName: e.target.value })}
                      className="w-full rounded-md border border-slate-300 px-3 py-1.5 text-sm"
                    />
                  </div>
                )}
                <div>
                  <label className="block text-[11px] text-slate-500 mb-1">Nº Albarán / Entrega</label>
                  <input
                    placeholder="Ej. ALB-2026-041"
                    value={form.deliveryNoteNumber}
                    onChange={(e) => setForm({ ...form, deliveryNoteNumber: e.target.value })}
                    className="w-full rounded-md border border-slate-300 px-3 py-1.5 text-sm font-mono"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-500 mb-1">Fecha recepción *</label>
                  <input
                    type="date"
                    required
                    value={form.receivedDate}
                    onChange={(e) => setForm({ ...form, receivedDate: e.target.value })}
                    className="w-full rounded-md border border-slate-300 px-3 py-1.5 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-500 mb-1">Hora recepción</label>
                  <input
                    type="time"
                    value={form.receivedTime}
                    onChange={(e) => setForm({ ...form, receivedTime: e.target.value })}
                    className="w-full rounded-md border border-slate-300 px-3 py-1.5 text-sm font-mono"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-500 mb-1">Responsable que recibe</label>
                  <input
                    placeholder="Ej. Jefe de cocina / Encargado"
                    value={form.receiverName}
                    onChange={(e) => setForm({ ...form, receiverName: e.target.value })}
                    className="w-full rounded-md border border-slate-300 px-3 py-1.5 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-500 mb-1">Temp. vehículo / carga (°C)</label>
                  <input
                    type="number"
                    step="0.1"
                    placeholder="Ej. 3.5"
                    value={form.overallTempC}
                    onChange={(e) => setForm({ ...form, overallTempC: e.target.value })}
                    className="w-full rounded-md border border-slate-300 px-3 py-1.5 text-sm font-mono"
                  />
                </div>
                <div className="flex flex-col justify-end gap-1.5 text-xs">
                  <label className="inline-flex items-center gap-2 text-slate-700">
                    <input
                      type="checkbox"
                      checked={form.hygieneCheckPassed}
                      onChange={(e) => setForm({ ...form, hygieneCheckPassed: e.target.checked })}
                    />
                    Higiene transporte / envases conforme
                  </label>
                  <label className="inline-flex items-center gap-2 text-slate-700">
                    <input
                      type="checkbox"
                      checked={form.documentationOk}
                      onChange={(e) => setForm({ ...form, documentationOk: e.target.checked })}
                    />
                    Etiquetado, lote y albarán completos
                  </label>
                </div>
              </div>

              {/* Lines table */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-700">Líneas de artículos recibidos</span>
                  <button
                    type="button"
                    onClick={() => setLines((prev) => [...prev, emptyLine()])}
                    className="inline-flex items-center gap-1 rounded border border-slate-200 px-2.5 py-1 text-xs font-medium text-[#002D62] hover:bg-blue-50"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Añadir línea
                  </button>
                </div>

                <div className="overflow-x-auto border border-slate-200 rounded-md">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                      <tr>
                        <th className="px-2.5 py-2 font-medium">Artículo (Catálogo / Manual)</th>
                        <th className="px-2.5 py-2 font-medium">Ud.</th>
                        <th className="px-2.5 py-2 font-medium text-right">Pedido</th>
                        <th className="px-2.5 py-2 font-medium text-right">Recibido</th>
                        <th className="px-2.5 py-2 font-medium text-right">Coste €</th>
                        <th className="px-2.5 py-2 font-medium">Lote</th>
                        <th className="px-2.5 py-2 font-medium">Caducidad</th>
                        <th className="px-2.5 py-2 font-medium text-right">Temp °C</th>
                        <th className="px-2.5 py-2 font-medium text-center">Envase</th>
                        <th className="px-2.5 py-2 font-medium text-center">Aceptar</th>
                        <th className="px-2.5 py-2"></th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {lines.map((ln) => (
                        <tr key={ln.id}>
                          <td className="px-2 py-1.5 min-w-[200px]">
                            <div className="flex flex-col gap-1">
                              {db.products.length > 0 && (
                                <select
                                  value={ln.productId || ''}
                                  onChange={(e) => handleLineProductChange(ln.id, e.target.value)}
                                  className="rounded border border-slate-200 px-2 py-1 text-xs"
                                >
                                  <option value="">Vincular artículo...</option>
                                  {db.products.map((p) => (
                                    <option key={p.id} value={p.id}>{p.name} ({p.baseUnit})</option>
                                  ))}
                                </select>
                              )}
                              <input
                                required
                                placeholder="Nombre artículo *"
                                value={ln.articleName}
                                onChange={(e) =>
                                  setLines((prev) =>
                                    prev.map((x) => (x.id === ln.id ? { ...x, articleName: e.target.value } : x)),
                                  )
                                }
                                className="rounded border border-slate-200 px-2 py-1 text-xs"
                              />
                            </div>
                          </td>
                          <td className="px-2 py-1.5">
                            <select
                              value={ln.unit}
                              onChange={(e) =>
                                setLines((prev) =>
                                  prev.map((x) => (x.id === ln.id ? { ...x, unit: e.target.value } : x)),
                                )
                              }
                              className="rounded border border-slate-200 px-1.5 py-1 text-xs"
                            >
                              <option value="kg">kg</option>
                              <option value="g">g</option>
                              <option value="L">L</option>
                              <option value="ml">ml</option>
                              <option value="ud">ud</option>
                            </select>
                          </td>
                          <td className="px-2 py-1.5">
                            <input
                              type="number"
                              step="0.01"
                              min="0"
                              value={ln.orderedQty}
                              onChange={(e) =>
                                setLines((prev) =>
                                  prev.map((x) =>
                                    x.id === ln.id ? { ...x, orderedQty: Number(e.target.value) || 0 } : x,
                                  ),
                                )
                              }
                              className="w-16 rounded border border-slate-200 px-1.5 py-1 text-right font-mono"
                            />
                          </td>
                          <td className="px-2 py-1.5">
                            <input
                              type="number"
                              step="0.01"
                              min="0"
                              value={ln.receivedQty}
                              onChange={(e) =>
                                setLines((prev) =>
                                  prev.map((x) =>
                                    x.id === ln.id ? { ...x, receivedQty: Number(e.target.value) || 0 } : x,
                                  ),
                                )
                              }
                              className="w-16 rounded border border-slate-200 px-1.5 py-1 text-right font-mono"
                            />
                          </td>
                          <td className="px-2 py-1.5">
                            <input
                              type="number"
                              step="0.01"
                              min="0"
                              value={ln.unitCostNet}
                              onChange={(e) =>
                                setLines((prev) =>
                                  prev.map((x) =>
                                    x.id === ln.id ? { ...x, unitCostNet: Number(e.target.value) || 0 } : x,
                                  ),
                                )
                              }
                              className="w-16 rounded border border-slate-200 px-1.5 py-1 text-right font-mono"
                            />
                          </td>
                          <td className="px-2 py-1.5">
                            <input
                              placeholder="Lote"
                              value={ln.lotNumber}
                              onChange={(e) =>
                                setLines((prev) =>
                                  prev.map((x) => (x.id === ln.id ? { ...x, lotNumber: e.target.value } : x)),
                                )
                              }
                              className="w-20 rounded border border-slate-200 px-1.5 py-1 font-mono"
                            />
                          </td>
                          <td className="px-2 py-1.5">
                            <input
                              type="date"
                              value={ln.expirationDate}
                              onChange={(e) =>
                                setLines((prev) =>
                                  prev.map((x) =>
                                    x.id === ln.id ? { ...x, expirationDate: e.target.value } : x,
                                  ),
                                )
                              }
                              className="rounded border border-slate-200 px-1.5 py-1 text-xs"
                            />
                          </td>
                          <td className="px-2 py-1.5">
                            <input
                              type="number"
                              step="0.1"
                              placeholder="°C"
                              value={ln.temperatureC ?? ''}
                              onChange={(e) =>
                                setLines((prev) =>
                                  prev.map((x) =>
                                    x.id === ln.id
                                      ? { ...x, temperatureC: e.target.value === '' ? null : Number(e.target.value) }
                                      : x,
                                  ),
                                )
                              }
                              className="w-14 rounded border border-slate-200 px-1.5 py-1 text-right font-mono"
                            />
                          </td>
                          <td className="px-2 py-1.5 text-center">
                            <input
                              type="checkbox"
                              checked={ln.packagingOk}
                              onChange={(e) =>
                                setLines((prev) =>
                                  prev.map((x) =>
                                    x.id === ln.id ? { ...x, packagingOk: e.target.checked } : x,
                                  ),
                                )
                              }
                            />
                          </td>
                          <td className="px-2 py-1.5 text-center">
                            <input
                              type="checkbox"
                              checked={ln.accepted}
                              onChange={(e) =>
                                setLines((prev) =>
                                  prev.map((x) => (x.id === ln.id ? { ...x, accepted: e.target.checked } : x)),
                                )
                              }
                            />
                          </td>
                          <td className="px-2 py-1.5 text-right">
                            {lines.length > 1 && (
                              <button
                                type="button"
                                onClick={() => setLines((prev) => prev.filter((x) => x.id !== ln.id))}
                                className="text-slate-400 hover:text-red-700"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-center">
                <input
                  placeholder="Observaciones de descarga / desviaciones APPCC..."
                  value={form.notes}
                  onChange={(e) => setForm({ ...form, notes: e.target.value })}
                  className="rounded-md border border-slate-300 px-3 py-1.5 text-sm"
                />
                <div className="flex flex-wrap gap-4 text-xs text-slate-700">
                  <label className="inline-flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={form.updateInventory}
                      onChange={(e) => setForm({ ...form, updateInventory: e.target.checked })}
                    />
                    Sumar automáticamente unidades aceptadas al Stock en Inventario
                  </label>
                  <label className="inline-flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={form.logIncidentOnIssue}
                      onChange={(e) => setForm({ ...form, logIncidentOnIssue: e.target.checked })}
                    />
                    Crear incidencia automática en Ficha de Proveedor si hay faltas/rechazo
                  </label>
                </div>
              </div>

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowForm(false)}
                  className="rounded-md border border-slate-200 px-4 py-1.5 text-sm text-slate-600"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="rounded-md bg-[#002D62] px-4 py-1.5 text-sm font-medium text-white"
                >
                  Guardar recepción y validar APPCC
                </button>
              </div>
            </form>
          )}

          {db.goodsReceipts.length === 0 ? (
            <EmptyState
              title="Sin recepciones de mercancía registradas"
              description="Registre cada entrada de género en cocina o almacén con su albarán, lote, caducidad y control de temperatura para actualizar automáticamente el inventario."
              actionLabel="Registrar primera recepción"
              onAction={() => setShowForm(true)}
            />
          ) : (
            <div className="space-y-4">
              <div className="rounded-lg border border-slate-200 bg-white p-3">
                <div className="relative max-w-md">
                  <Search className="h-4 w-4 text-slate-400 absolute left-3 top-2.5" />
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Buscar por albarán, código recepción o proveedor..."
                    className="w-full rounded-md border border-slate-200 pl-9 pr-3 py-1.5 text-sm"
                  />
                </div>
              </div>

              <div className="rounded-lg border border-slate-200 bg-white overflow-hidden">
                <div className="divide-y divide-slate-100">
                  {filteredReceipts.map((rec) => {
                    const isOpen = expandedId === rec.id;
                    const totalAcceptedVal = round2(
                      rec.lines
                        .filter((l) => l.accepted)
                        .reduce((s, l) => s + l.receivedQty * l.unitCostNet, 0),
                    );
                    return (
                      <div key={rec.id}>
                        <div className="p-4 flex flex-wrap items-center justify-between gap-4 hover:bg-slate-50/70">
                          <div className="min-w-[220px] flex-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-mono text-xs font-bold text-[#002D62]">
                                {rec.receiptNumber}
                              </span>
                              <span className="font-semibold text-sm text-slate-900">{rec.supplierName}</span>
                              <span
                                className={`inline-flex items-center gap-1 text-xs font-semibold ${
                                  rec.status === 'accepted'
                                    ? 'text-emerald-700'
                                    : rec.status === 'partial_incident'
                                    ? 'text-amber-700'
                                    : 'text-[#CE1126]'
                                }`}
                              >
                                {rec.status === 'accepted' ? (
                                  <CheckCircle2 className="h-3.5 w-3.5" />
                                ) : rec.status === 'partial_incident' ? (
                                  <AlertTriangle className="h-3.5 w-3.5" />
                                ) : (
                                  <XCircle className="h-3.5 w-3.5" />
                                )}
                                {rec.status === 'accepted'
                                  ? 'Conforme'
                                  : rec.status === 'partial_incident'
                                  ? 'Parcial / Incidencia'
                                  : 'Rechazada'}
                              </span>
                            </div>
                            <div className="text-xs text-slate-500 mt-0.5 space-x-2">
                              <span>Fecha: {rec.receivedDate} {rec.receivedTime}</span>
                              <span>·</span>
                              <span>Albarán: {rec.deliveryNoteNumber}</span>
                              <span>·</span>
                              <span>Recibió: {rec.receiverName}</span>
                              {rec.overallTempC !== null && (
                                <>
                                  <span>·</span>
                                  <span className="font-mono">Temp: {rec.overallTempC}°C</span>
                                </>
                              )}
                            </div>
                          </div>

                          <div className="flex items-center gap-4 text-xs">
                            <div className="text-right">
                              <div className="text-slate-500">Valor aceptado</div>
                              <div className="font-mono font-bold text-slate-900">
                                {formatEUR(totalAcceptedVal)}
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => setExpandedId(isOpen ? null : rec.id)}
                              className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-3 py-1.5 font-medium text-slate-700 hover:bg-slate-100"
                            >
                              Detalle ({rec.lines.length})
                              {isOpen ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteId(rec.id)}
                              className="p-1.5 text-slate-400 hover:text-red-700"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </div>
                        </div>

                        {isOpen && (
                          <div className="bg-slate-50 border-t border-slate-200 p-4 space-y-3">
                            <div className="flex flex-wrap gap-4 text-xs text-slate-600">
                              <span>
                                Higiene transporte: <strong>{rec.hygieneCheckPassed ? 'Conforme' : 'No conforme'}</strong>
                              </span>
                              <span>
                                Documentación/Etiquetado: <strong>{rec.documentationOk ? 'Completo' : 'Incompleto'}</strong>
                              </span>
                              <span>
                                Actualización Stock: <strong>{rec.stockUpdated ? 'Aplicada en Inventario' : 'No aplicada'}</strong>
                              </span>
                            </div>
                            {rec.notes && (
                              <div className="text-xs text-slate-700 bg-white border border-slate-200 rounded p-2.5">
                                <strong>Observaciones:</strong> {rec.notes}
                              </div>
                            )}
                            <div className="overflow-x-auto rounded border border-slate-200 bg-white">
                              <table className="w-full text-left text-xs">
                                <thead className="bg-slate-100 text-slate-600 border-b border-slate-200">
                                  <tr>
                                    <th className="px-3 py-2 font-medium">Artículo</th>
                                    <th className="px-3 py-2 font-medium text-right">Pedido</th>
                                    <th className="px-3 py-2 font-medium text-right">Recibido</th>
                                    <th className="px-3 py-2 font-medium text-right">Coste ud.</th>
                                    <th className="px-3 py-2 font-medium">Lote</th>
                                    <th className="px-3 py-2 font-medium">Caducidad</th>
                                    <th className="px-3 py-2 font-medium text-right">Temp °C</th>
                                    <th className="px-3 py-2 font-medium">Estado</th>
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100">
                                  {rec.lines.map((l) => (
                                    <tr key={l.id}>
                                      <td className="px-3 py-2 font-medium text-slate-900">{l.articleName}</td>
                                      <td className="px-3 py-2 text-right font-mono">{l.orderedQty} {l.unit}</td>
                                      <td className="px-3 py-2 text-right font-mono">{l.receivedQty} {l.unit}</td>
                                      <td className="px-3 py-2 text-right font-mono">{formatEUR(l.unitCostNet)}</td>
                                      <td className="px-3 py-2 font-mono">{l.lotNumber || '—'}</td>
                                      <td className="px-3 py-2 font-mono">{l.expirationDate || '—'}</td>
                                      <td className="px-3 py-2 text-right font-mono">
                                        {l.temperatureC !== null ? `${l.temperatureC}°C` : '—'}
                                      </td>
                                      <td className="px-3 py-2">
                                        {l.accepted ? (
                                          <span className="text-emerald-700 font-semibold">Aceptado</span>
                                        ) : (
                                          <span className="text-[#CE1126] font-semibold">Rechazado</span>
                                        )}
                                      </td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}
        </>
      )}

      {/* TAB 2: DELIVERY RECEIVING CALENDAR */}
      {tab === 'calendario' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* Calendar Grid */}
            <div className="lg:col-span-2 rounded-lg border border-slate-200 bg-white overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-900">
                  {MONTHS_ES[calMonth.month]} {calMonth.year}
                </h3>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      setCalMonth((prev) =>
                        prev.month === 0
                          ? { year: prev.year - 1, month: 11 }
                          : { year: prev.year, month: prev.month - 1 },
                      )
                    }
                    className="rounded border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-50"
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const now = new Date();
                      setCalMonth({ year: now.getFullYear(), month: now.getMonth() });
                      setSelectedCalDate(toIsoDate(now));
                    }}
                    className="rounded border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    Hoy
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setCalMonth((prev) =>
                        prev.month === 11
                          ? { year: prev.year + 1, month: 0 }
                          : { year: prev.year, month: prev.month + 1 },
                      )
                    }
                    className="rounded border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-50"
                  >
                    <ChevronRight className="h-4 w-4" />
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-7 border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-600 text-center">
                {['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'].map((d) => (
                  <div key={d} className="py-2">{d}</div>
                ))}
              </div>

              <div className="grid grid-cols-7 divide-x divide-y divide-slate-100">
                {calendarDays.map((cell) => {
                  const isToday = cell.iso === todayIso;
                  const isSelected = cell.iso === selectedCalDate;
                  const scheduledSups = db.suppliers.filter((s) =>
                    (s.deliveryDaysOfWeek ?? []).includes(cell.dow),
                  );
                  const dayRecs = db.goodsReceipts.filter(
                    (r) => r.scheduledDate === cell.iso || r.receivedDate === cell.iso,
                  );

                  return (
                    <button
                      key={cell.iso}
                      type="button"
                      onClick={() => setSelectedCalDate(cell.iso)}
                      className={`min-h-[84px] p-1.5 text-left align-top transition-colors flex flex-col justify-between ${
                        !cell.inMonth ? 'bg-slate-50/60 text-slate-400' : 'bg-white hover:bg-blue-50/30'
                      } ${isSelected ? 'ring-2 ring-inset ring-[#002D62] bg-blue-50/40' : ''}`}
                    >
                      <div className="flex items-center justify-between w-full">
                        <span
                          className={`text-xs font-mono font-semibold ${
                            isToday
                              ? 'bg-[#CE1126] text-white px-1.5 py-0.5 rounded'
                              : cell.inMonth
                              ? 'text-slate-800'
                              : 'text-slate-400'
                          }`}
                        >
                          {cell.dayNum}
                        </span>
                        {dayRecs.length > 0 && (
                          <span className="text-[10px] font-mono font-bold text-emerald-700">
                            {dayRecs.length} rec.
                          </span>
                        )}
                      </div>

                      <div className="space-y-0.5 mt-1 w-full">
                        {scheduledSups.slice(0, 2).map((s) => (
                          <div
                            key={s.id}
                            className="truncate rounded bg-blue-50 border border-blue-100 px-1 py-0.5 text-[10px] text-[#002D62] font-medium"
                          >
                            {s.name}
                          </div>
                        ))}
                        {scheduledSups.length > 2 && (
                          <div className="text-[10px] text-slate-500">+{scheduledSups.length - 2} más</div>
                        )}
                        {dayRecs.some((r) => r.status !== 'accepted') && (
                          <div className="text-[10px] font-semibold text-[#CE1126]">Incidencia</div>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Selected Day Detail */}
            <div className="rounded-lg border border-slate-200 bg-white p-5 space-y-4">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <div>
                  <div className="text-xs text-slate-500">Agenda del día</div>
                  <div className="text-base font-bold font-mono text-slate-900">{selectedCalDate}</div>
                </div>
                <button
                  type="button"
                  onClick={() => startReceiptForDate(selectedCalDate)}
                  className="inline-flex items-center gap-1 rounded-md bg-[#002D62] px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-900"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Registrar recepción
                </button>
              </div>

              <div className="space-y-2">
                <div className="text-xs font-semibold text-[#002D62] flex items-center gap-1.5">
                  <Truck className="h-3.5 w-3.5" />
                  Entregas previstas ({selectedCalScheduledSuppliers.length})
                </div>
                {selectedCalScheduledSuppliers.length === 0 ? (
                  <p className="text-xs text-slate-500">
                    No hay proveedores con reparto asignado este día de la semana. Configúralos abajo.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {selectedCalScheduledSuppliers.map((sup) => (
                      <div key={sup.id} className="rounded border border-slate-200 p-2.5 text-xs space-y-1.5">
                        <div className="flex items-center justify-between">
                          <span className="font-semibold text-slate-900">{sup.name}</span>
                          <button
                            type="button"
                            onClick={() => startReceiptForDate(selectedCalDate, sup.id)}
                            className="text-[#002D62] font-semibold hover:underline"
                          >
                            Recibir →
                          </button>
                        </div>
                        <div className="text-slate-500">
                          {sup.catalogItems?.length ?? 0} artículos en tarifario · Mín. {formatEUR(sup.minimumOrder)}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="space-y-2 border-t border-slate-100 pt-3">
                <div className="text-xs font-semibold text-slate-800 flex items-center gap-1.5">
                  <ClipboardCheck className="h-3.5 w-3.5 text-emerald-700" />
                  Recepciones registradas ({selectedCalReceipts.length})
                </div>
                {selectedCalReceipts.length === 0 ? (
                  <p className="text-xs text-slate-500">Ninguna recepción cerrada en esta fecha.</p>
                ) : (
                  <div className="space-y-2">
                    {selectedCalReceipts.map((r) => (
                      <div key={r.id} className="rounded border border-slate-200 p-2.5 text-xs">
                        <div className="flex items-center justify-between">
                          <span className="font-semibold text-slate-900">{r.supplierName}</span>
                          <span
                            className={`font-semibold ${
                              r.status === 'accepted'
                                ? 'text-emerald-700'
                                : r.status === 'partial_incident'
                                ? 'text-amber-700'
                                : 'text-[#CE1126]'
                            }`}
                          >
                            {r.status === 'accepted' ? 'Conforme' : r.status === 'partial_incident' ? 'Incidencia' : 'Rechazada'}
                          </span>
                        </div>
                        <div className="text-slate-500 mt-0.5">
                          Alb. {r.deliveryNoteNumber} · {r.lines.length} líneas · {r.receivedTime}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Supplier Delivery Days Configurator */}
          <div className="rounded-lg border border-slate-200 bg-white overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200">
              <h3 className="text-sm font-semibold text-slate-900">
                Configuración de Días de Reparto por Proveedor (Sincronizado con Calendario y Resumen del Día)
              </h3>
              <p className="text-xs text-slate-500">
                Marca los días de entrega semanal de cada proveedor para proyectar automáticamente el calendario de recepciones.
              </p>
            </div>
            {db.suppliers.length === 0 ? (
              <div className="p-6 text-center text-sm text-slate-500">
                Añade proveedores en el módulo Proveedores y Ficha para programar sus días de reparto.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="bg-slate-50 text-xs text-slate-600 border-b border-slate-200">
                    <tr>
                      <th className="px-4 py-2.5 font-medium">Proveedor</th>
                      <th className="px-4 py-2.5 font-medium">Frecuencia</th>
                      <th className="px-4 py-2.5 font-medium">Días de reparto semanales (L - D)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {db.suppliers.map((sup) => {
                      const days = sup.deliveryDaysOfWeek ?? [];
                      return (
                        <tr key={sup.id} className="hover:bg-slate-50">
                          <td className="px-4 py-2.5 font-medium text-slate-900">{sup.name}</td>
                          <td className="px-4 py-2.5 text-xs text-slate-600">
                            {sup.ordersPerMonth ? `${sup.ordersPerMonth} pedidos/mes` : sup.deliveryFrequency || 'Sin definir'}
                          </td>
                          <td className="px-4 py-2.5">
                            <div className="flex flex-wrap gap-1.5">
                              {WEEKDAY_BTNS.map((d) => {
                                const active = days.includes(d.dow);
                                return (
                                  <button
                                    key={d.dow}
                                    type="button"
                                    title={d.full}
                                    onClick={() => toggleSupplierDay(sup.id, d.dow)}
                                    className={`w-8 h-7 rounded text-xs font-semibold border transition-colors ${
                                      active
                                        ? 'bg-[#002D62] text-white border-[#002D62]'
                                        : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
                                    }`}
                                  >
                                    {d.short}
                                  </button>
                                );
                              })}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      <ConfirmDialog
        open={deleteId !== null}
        title="Eliminar registro de recepción"
        message="Se eliminará este registro de albarán del historial de recepciones. Los movimientos de stock ya aplicados permanecerán en el historial de inventario."
        confirmLabel="Eliminar"
        onCancel={() => setDeleteId(null)}
        onConfirm={() => {
          if (deleteId) {
            onUpdateDb((prev) => ({
              ...prev,
              goodsReceipts: prev.goodsReceipts.filter((r) => r.id !== deleteId),
            }));
          }
          setDeleteId(null);
        }}
      />
    </div>
  );
}
