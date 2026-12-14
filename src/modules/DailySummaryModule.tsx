import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CalendarCheck,
  CheckCircle2,
  ClipboardList,
  Package,
  Truck,
} from 'lucide-react';
import { GuayMimaiDatabase, NavSectionId, OperatingMode } from '../types/fb';
import {
  FinancialSummary,
  InventoryAnalysisItem,
  SmartAlert,
  formatEUR,
  round2,
} from '../engine/calculations';

const WEEKDAY_NAMES_ES = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];

export function DailySummaryModule({
  db,
  operatingMode,
  inventoryItems,
  financials,
  alerts,
  onNavigate,
}: {
  db: GuayMimaiDatabase;
  operatingMode: OperatingMode;
  inventoryItems: InventoryAnalysisItem[];
  financials: FinancialSummary;
  alerts: SmartAlert[];
  onNavigate: (section: NavSectionId) => void;
}) {
  const [selectedDate, setSelectedDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [checks, setChecks] = useState<Record<string, boolean>>({});

  const isPreOpening = operatingMode === 'pre_opening';

  const dayOfWeek = useMemo(() => {
    const dt = new Date(`${selectedDate}T12:00:00`);
    return Number.isNaN(dt.getTime()) ? new Date().getDay() : dt.getDay();
  }, [selectedDate]);

  const daySales = useMemo(
    () => db.salesRecords.filter((s) => s.date === selectedDate),
    [db.salesRecords, selectedDate],
  );
  const dayPurchases = useMemo(
    () => db.purchases.filter((p) => p.purchaseDate === selectedDate),
    [db.purchases, selectedDate],
  );
  const dayReceipts = useMemo(
    () => db.goodsReceipts.filter((r) => r.receivedDate === selectedDate || r.scheduledDate === selectedDate),
    [db.goodsReceipts, selectedDate],
  );
  const dayWaste = useMemo(
    () => db.wasteRecords.filter((w) => w.date === selectedDate),
    [db.wasteRecords, selectedDate],
  );
  const dayMovements = useMemo(
    () => db.stockMovements.filter((m) => m.date === selectedDate),
    [db.stockMovements, selectedDate],
  );

  // Suppliers scheduled to deliver on this day of week
  const scheduledSuppliersToday = useMemo(
    () => db.suppliers.filter((s) => (s.deliveryDaysOfWeek ?? []).includes(dayOfWeek)),
    [db.suppliers, dayOfWeek],
  );

  const dayRevenueNet = round2(daySales.reduce((s, r) => s + r.netRevenue, 0));
  const dayUnitsSold = daySales.reduce((s, r) => s + r.quantity, 0);
  const dayPurchasesNet = round2(dayPurchases.reduce((s, p) => s + p.totalNetAmount, 0));

  const stockAlerts = useMemo(
    () =>
      inventoryItems.filter(
        (i) => i.status === 'stockout' || i.status === 'low' || i.expiringSoon,
      ),
    [inventoryItems],
  );

  const dailyChecklist = [
    {
      id: 'chk-receiving',
      label: `Controlar entregas programadas (${scheduledSuppliersToday.length} proveedores hoy)`,
      action: () => onNavigate('receiving'),
    },
    {
      id: 'chk-temp',
      label: 'Verificar temperaturas cámaras frigoríficas y congelador (plancha/freidora)',
      action: () => onNavigate('inventory'),
    },
    {
      id: 'chk-stock',
      label: `Revisar artículos bajo mínimo o caducidad próxima (${stockAlerts.length} alertas)`,
      action: () => onNavigate('inventory'),
    },
    {
      id: 'chk-menu',
      label: isPreOpening
        ? `Cerrar precios pendientes de carta (${db.menuItems.filter((m) => m.priceStatus !== 'confirmed').length} por confirmar/configurar)`
        : 'Conciliar cierre de caja TPV del día y mermas de turno',
      action: () => onNavigate(isPreOpening ? 'menu' : 'forecasting'),
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="text-xs font-semibold text-[#CE1126]">
            GUAY MIMAI · Operativa Diaria · {WEEKDAY_NAMES_ES[dayOfWeek]}
          </div>
          <h2 className="text-xl font-bold text-slate-900">Resumen del Día ({selectedDate})</h2>
          <p className="text-sm text-slate-600">
            Pulso diario de ventas, entregas programadas, recepciones de mercancía, mermas y alertas críticas de stock.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <label className="text-xs text-slate-600">Fecha:</label>
          <input
            type="date"
            value={selectedDate}
            onChange={(e) => setSelectedDate(e.target.value)}
            className="rounded-md border border-slate-200 bg-white px-3 py-1.5 text-sm font-mono"
          />
          <button
            type="button"
            onClick={() => onNavigate('receiving')}
            className="rounded-md bg-[#002D62] px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-900"
          >
            + Registrar Recepción Hoy
          </button>
        </div>
      </div>

      {/* Daily KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <div className="text-xs text-slate-500">
            {isPreOpening ? 'Ventas Hoy (Preapertura)' : 'Ventas Netas Hoy'}
          </div>
          <div className="mt-1 text-xl font-bold font-mono tabular-nums text-slate-900">
            {formatEUR(dayRevenueNet)}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">
            {isPreOpening ? '0 ventas reales TPV' : `${dayUnitsSold} uds. vendidas`}
          </div>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <div className="text-xs text-slate-500">Compras Registradas Hoy</div>
          <div className="mt-1 text-xl font-bold font-mono tabular-nums text-slate-900">
            {formatEUR(dayPurchasesNet)}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">{dayPurchases.length} líneas factura</div>
        </div>
        <div className="rounded-lg border border-blue-200 bg-blue-50/40 p-4">
          <div className="text-xs text-[#002D62] font-medium">Recepciones / Entregas Hoy</div>
          <div className="mt-1 text-xl font-bold font-mono tabular-nums text-[#002D62]">
            {dayReceipts.length} / {scheduledSuppliersToday.length}
          </div>
          <div className="text-[11px] text-slate-600 mt-0.5">
            Recibidas vs programadas ({WEEKDAY_NAMES_ES[dayOfWeek]})
          </div>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <div className="text-xs text-slate-500">Mermas / Movimientos Hoy</div>
          <div className="mt-1 text-xl font-bold font-mono tabular-nums text-slate-900">
            {dayWaste.length} / {dayMovements.length}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">Registros de merma / stock</div>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <div className="text-xs text-slate-500">Riesgos Activos de Stock</div>
          <div className="mt-1 text-xl font-bold font-mono tabular-nums text-[#CE1126]">
            {stockAlerts.length}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">
            {alerts.filter((a) => a.severity === 'critical').length} alertas críticas globales
          </div>
        </div>
      </div>

      {/* 3-Column Operational Day Board */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* Column 1: Scheduled & Logged Deliveries */}
        <div className="rounded-lg border border-slate-200 bg-white p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
              <Truck className="h-4 w-4 text-[#002D62]" />
              Agenda de Entregas ({WEEKDAY_NAMES_ES[dayOfWeek]})
            </h3>
            <button
              type="button"
              onClick={() => onNavigate('receiving')}
              className="text-xs font-medium text-[#002D62] hover:underline"
            >
              Ver calendario →
            </button>
          </div>
          {scheduledSuppliersToday.length === 0 && dayReceipts.length === 0 ? (
            <p className="text-xs text-slate-500 py-4">
              No hay entregas programadas para el {WEEKDAY_NAMES_ES[dayOfWeek]}. Puede asignar días de reparto a cada proveedor en Proveedores o en el Calendario de Recepción.
            </p>
          ) : (
            <div className="space-y-2">
              {scheduledSuppliersToday.map((sup) => {
                const received = dayReceipts.some(
                  (r) => r.supplierId === sup.id || r.supplierName.toLowerCase() === sup.name.toLowerCase(),
                );
                return (
                  <div
                    key={sup.id}
                    className="rounded-md border border-slate-200 p-3 flex items-center justify-between text-xs"
                  >
                    <div>
                      <div className="font-semibold text-slate-900">{sup.name}</div>
                      <div className="text-slate-500">
                        {sup.categories.join(', ') || 'Suministro programado'} · Mín. {formatEUR(sup.minimumOrder)}
                      </div>
                    </div>
                    <span className={received ? 'text-emerald-700 font-semibold' : 'text-amber-700 font-medium'}>
                      {received ? 'Recibido' : 'Pendiente'}
                    </span>
                  </div>
                );
              })}
              {dayReceipts.map((rec) => (
                <div key={rec.id} className="rounded-md border border-blue-200 bg-blue-50/50 p-3 text-xs">
                  <div className="flex items-center justify-between font-semibold text-slate-900">
                    <span>Albarán {rec.deliveryNoteNumber || rec.receiptNumber} · {rec.supplierName}</span>
                    <span className={rec.status === 'accepted' ? 'text-emerald-700' : 'text-[#CE1126]'}>
                      {rec.status === 'accepted' ? 'Aceptado' : rec.status === 'partial_incident' ? 'Incidencia' : 'Rechazado'}
                    </span>
                  </div>
                  <div className="text-slate-600 mt-0.5">
                    {rec.lines.length} líneas · Temp: {rec.overallTempC !== null ? `${rec.overallTempC}°C` : 'N/D'}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Column 2: Critical Stock & Expiring Items */}
        <div className="rounded-lg border border-slate-200 bg-white p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
              <Package className="h-4 w-4 text-[#CE1126]" />
              Stock Crítico y Caducidades
            </h3>
            <button
              type="button"
              onClick={() => onNavigate('inventory')}
              className="text-xs font-medium text-[#002D62] hover:underline"
            >
              Inventario →
            </button>
          </div>
          {stockAlerts.length === 0 ? (
            <p className="text-xs text-slate-500 py-4">
              {db.products.length === 0
                ? 'Catálogo vacío. Cargue artículos o recepciones para monitorizar stock crítico.'
                : 'Sin roturas de stock ni caducidades inminentes para esta jornada.'}
            </p>
          ) : (
            <div className="space-y-2 max-h-64 overflow-y-auto">
              {stockAlerts.slice(0, 8).map((inv) => (
                <div key={inv.product.id} className="rounded-md border border-slate-200 p-2.5 text-xs flex items-center justify-between">
                  <div>
                    <div className="font-semibold text-slate-900">{inv.product.name}</div>
                    <div className="text-slate-500">
                      Stock: {inv.product.currentStock} {inv.product.baseUnit} · Mín: {inv.product.minStock}
                      {inv.expiringSoon && ` · Cad: ${inv.product.expirationDate}`}
                    </div>
                  </div>
                  <span className="font-mono font-semibold text-[#CE1126]">
                    Pedir {inv.recommendedOrderQty} {inv.product.baseUnit}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Column 3: Shift & Management Checklist */}
        <div className="rounded-lg border border-slate-200 bg-white p-5 space-y-3">
          <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
            <ClipboardList className="h-4 w-4 text-[#002D62]" />
            Checklist Operativo del Día
          </h3>
          <div className="space-y-2">
            {dailyChecklist.map((chk) => (
              <div
                key={chk.id}
                className="rounded-md border border-slate-200 p-2.5 text-xs flex items-start justify-between gap-2"
              >
                <label className="flex items-start gap-2 cursor-pointer text-slate-700">
                  <input
                    type="checkbox"
                    checked={Boolean(checks[chk.id])}
                    onChange={(e) => setChecks({ ...checks, [chk.id]: e.target.checked })}
                    className="mt-0.5"
                  />
                  <span className={checks[chk.id] ? 'line-through text-slate-400' : ''}>{chk.label}</span>
                </label>
                <button
                  type="button"
                  onClick={chk.action}
                  className="text-[#002D62] hover:underline shrink-0"
                >
                  Ir <ArrowRight className="h-3 w-3 inline" />
                </button>
              </div>
            ))}
          </div>
          <div className="text-[11px] text-slate-500 pt-1 border-t border-slate-100 flex items-center justify-between">
            <span>Costes fijos diarios ref. (26d/mes):</span>
            <span className="font-mono font-semibold text-slate-800">
              {formatEUR(round2(financials.fixedCostsTotal / (db.businessConfig.operatingDaysPerMonth || 26)))}/día
            </span>
          </div>
        </div>
      </div>

      {/* Daily Activity Log Table */}
      <div className="rounded-lg border border-slate-200 bg-white p-5 space-y-3">
        <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
          <CalendarCheck className="h-4 w-4 text-[#002D62]" />
          Actividad Registrada el {selectedDate}
        </h3>
        {daySales.length === 0 && dayPurchases.length === 0 && dayReceipts.length === 0 && dayWaste.length === 0 ? (
          <div className="text-xs text-slate-500 py-4 flex items-center gap-2">
            {isPreOpening ? (
              <AlertTriangle className="h-4 w-4 text-amber-600" />
            ) : (
              <CheckCircle2 className="h-4 w-4 text-slate-400" />
            )}
            Sin movimientos registrados para la fecha {selectedDate}.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
            {daySales.length > 0 && (
              <div className="border border-slate-200 rounded-md p-3 space-y-1.5">
                <div className="font-semibold text-slate-800">Ventas TPV ({daySales.length} líneas)</div>
                {daySales.map((s) => (
                  <div key={s.id} className="flex justify-between font-mono">
                    <span>{s.quantity}× {s.itemName}</span>
                    <span>{formatEUR(s.netRevenue)}</span>
                  </div>
                ))}
              </div>
            )}
            {dayPurchases.length > 0 && (
              <div className="border border-slate-200 rounded-md p-3 space-y-1.5">
                <div className="font-semibold text-slate-800">Compras ({dayPurchases.length} líneas)</div>
                {dayPurchases.map((p) => (
                  <div key={p.id} className="flex justify-between font-mono">
                    <span>{p.articleName} ({p.supplierName})</span>
                    <span>{formatEUR(p.totalNetAmount)}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
