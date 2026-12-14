import React, { useMemo, useState } from 'react';
import { ArrowDownUp, Download, Plus, Trash2 } from 'lucide-react';
import { GuayMimaiDatabase, WasteRecord } from '../types/fb';
import { InventoryAnalysisItem, formatEUR, round2 } from '../engine/calculations';
import { EmptyState } from '../components/EmptyState';
import { exportRowsToCsv, exportRowsToExcel } from '../utils/exporters';

const STATUS_LABELS: Record<InventoryAnalysisItem['status'], { text: string; cls: string }> = {
  stockout: { text: 'Rotura de stock', cls: 'text-red-700 font-semibold' },
  low: { text: 'Bajo mínimo / Reorden', cls: 'text-amber-700 font-semibold' },
  optimal: { text: 'Óptimo', cls: 'text-emerald-700 font-medium' },
  overstock: { text: 'Sobrestock', cls: 'text-blue-700 font-medium' },
  slow_moving: { text: 'Baja rotación', cls: 'text-amber-700' },
  no_movement: { text: 'Sin movimiento', cls: 'text-slate-500' },
};

export function InventoryModule({
  db,
  inventoryItems,
  onUpdateDb,
}: {
  db: GuayMimaiDatabase;
  inventoryItems: InventoryAnalysisItem[];
  onUpdateDb: (updater: (prev: GuayMimaiDatabase) => GuayMimaiDatabase) => void;
}) {
  const [tab, setTab] = useState<'stock' | 'movements' | 'waste'>('stock');
  const [familyFilter, setFamilyFilter] = useState('all');
  const [moveForm, setMoveForm] = useState({
    productId: '',
    date: new Date().toISOString().slice(0, 10),
    type: 'out' as 'in' | 'out' | 'adjustment',
    quantity: '',
    reference: '',
    notes: '',
  });
  const [wasteForm, setWasteForm] = useState({
    productId: '',
    date: new Date().toISOString().slice(0, 10),
    reason: 'production_loss' as WasteRecord['reason'],
    quantity: '',
    notes: '',
  });

  const windowDays = db.businessConfig.stockRotationWindowDays;
  const families = useMemo(
    () => Array.from(new Set(db.products.map((p) => p.family))).sort(),
    [db.products],
  );

  const filteredItems = useMemo(
    () =>
      inventoryItems.filter((i) => familyFilter === 'all' || i.product.family === familyFilter),
    [inventoryItems, familyFilter],
  );

  const totals = useMemo(() => {
    const capital = filteredItems.reduce((s, i) => s + (i.inventoryValue || 0), 0);
    const wasteCost = filteredItems.reduce((s, i) => s + i.wasteCostWindow, 0);
    const stockouts = filteredItems.filter((i) => i.status === 'stockout').length;
    const toReorder = filteredItems.filter((i) => i.recommendedOrderQty > 0).length;
    return {
      capital: round2(capital),
      wasteCost: round2(wasteCost),
      stockouts,
      toReorder,
    };
  }, [filteredItems]);

  const handleLogMovement = (e: React.FormEvent) => {
    e.preventDefault();
    const qty = Number(moveForm.quantity);
    if (!moveForm.productId || !(qty > 0)) return;
    const prod = db.products.find((p) => p.id === moveForm.productId);
    if (!prod) return;

    onUpdateDb((prev) => {
      const nextProducts = prev.products.map((p) => {
        if (p.id !== prod.id) return p;
        const nextStock =
          moveForm.type === 'in'
            ? p.currentStock + qty
            : moveForm.type === 'out'
            ? Math.max(0, p.currentStock - qty)
            : qty;
        return { ...p, currentStock: round2(nextStock) };
      });
      return {
        ...prev,
        products: nextProducts,
        stockMovements: [
          {
            id: `mov-${Date.now()}`,
            date: moveForm.date,
            productId: prod.id,
            productName: prod.name,
            type: moveForm.type,
            quantity: qty,
            reference: moveForm.reference.trim() || 'Ajuste manual',
            notes: moveForm.notes.trim(),
          },
          ...prev.stockMovements,
        ],
      };
    });
    setMoveForm((f) => ({ ...f, quantity: '', reference: '', notes: '' }));
  };

  const handleLogWaste = (e: React.FormEvent) => {
    e.preventDefault();
    const qty = Number(wasteForm.quantity);
    if (!wasteForm.productId || !(qty > 0)) return;
    const prod = db.products.find((p) => p.id === wasteForm.productId);
    if (!prod) return;

    onUpdateDb((prev) => ({
      ...prev,
      products: prev.products.map((p) =>
        p.id === prod.id ? { ...p, currentStock: round2(Math.max(0, p.currentStock - qty)) } : p,
      ),
      wasteRecords: [
        {
          id: `wst-${Date.now()}`,
          date: wasteForm.date,
          productId: prod.id,
          productName: prod.name,
          category: prod.category,
          reason: wasteForm.reason,
          quantity: qty,
          notes: wasteForm.notes.trim(),
        },
        ...prev.wasteRecords,
      ],
    }));
    setWasteForm((f) => ({ ...f, quantity: '', notes: '' }));
  };

  const handleExport = (fmt: 'xlsx' | 'csv') => {
    const rows = filteredItems.map((i) => ({
      Codigo: i.product.code,
      Articulo: i.product.name,
      Familia: i.product.family,
      Stock_Actual: i.product.currentStock,
      Unidad: i.product.baseUnit,
      Consumo_Diario_Medio: i.avgDailyConsumption,
      Dias_Cobertura: i.daysOfCoverage ?? 'N/D',
      Rotacion_Ventana: i.stockRotation ?? 'N/D',
      Punto_Reorden: i.reorderPoint,
      Pedido_Recomendado: i.recommendedOrderQty,
      Capital_Inmovilizado_EUR: i.inventoryValue ?? 'Sin coste',
      Merma_EUR: i.wasteCostWindow,
      Estado: STATUS_LABELS[i.status].text,
    }));
    if (fmt === 'xlsx') {
      exportRowsToExcel([{ sheetName: 'Inventario', rows }], 'guay_mimai_inventario.xlsx');
    } else {
      exportRowsToCsv(rows, 'guay_mimai_inventario.csv');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900">Control de Inventario, Rotación y Mermas</h2>
          <p className="text-sm text-slate-600">
            Cobertura en días, rotación configurable ({windowDays} días), reposición inteligente según lead time y mermas económicas.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <label className="text-xs text-slate-600 flex items-center gap-1.5 bg-white border border-slate-200 rounded-md px-2.5 py-1.5">
            Ventana análisis (días):
            <input
              type="number"
              min="7"
              max="365"
              value={windowDays}
              onChange={(e) =>
                onUpdateDb((prev) => ({
                  ...prev,
                  businessConfig: {
                    ...prev.businessConfig,
                    stockRotationWindowDays: Math.max(7, Number(e.target.value) || 50),
                  },
                }))
              }
              className="w-14 font-mono text-right border-b border-slate-300 focus:outline-none"
            />
          </label>
          <button
            type="button"
            onClick={() => handleExport('xlsx')}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            <Download className="h-4 w-4" />
            Excel
          </button>
          <button
            type="button"
            onClick={() => handleExport('csv')}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            CSV
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1 w-fit">
        {[
          { id: 'stock', label: `Estado de Stock y Rotación (${windowDays}d)` },
          { id: 'movements', label: 'Entradas y Salidas' },
          { id: 'waste', label: 'Control de Mermas' },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id as typeof tab)}
            className={`px-3.5 py-1.5 text-sm font-medium rounded-md transition-colors whitespace-nowrap ${
              tab === t.id ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {db.products.length === 0 ? (
        <EmptyState
          title="Inventario sin artículos vinculados"
          description="Importe su hoja de inventario o registre compras/artículos en el catálogo para monitorear rotación, días de cobertura y pedidos óptimos."
        />
      ) : (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="rounded-lg border border-slate-200 bg-white p-4">
              <div className="text-xs text-slate-500">Capital inmovilizado</div>
              <div className="mt-1 text-2xl font-bold font-mono tabular-nums text-slate-900">
                {formatEUR(totals.capital)}
              </div>
              <div className="mt-1 text-xs text-slate-500">Valoración a coste efectivo</div>
            </div>
            <div className="rounded-lg border border-slate-200 bg-white p-4">
              <div className="text-xs text-slate-500">Artículos en rotura</div>
              <div className="mt-1 text-2xl font-bold font-mono tabular-nums text-[#CE1126]">
                {totals.stockouts}
              </div>
              <div className="mt-1 text-xs text-slate-500">Stock actual igual a 0</div>
            </div>
            <div className="rounded-lg border border-slate-200 bg-white p-4">
              <div className="text-xs text-slate-500">Propuestas de pedido</div>
              <div className="mt-1 text-2xl font-bold font-mono tabular-nums text-[#002D62]">
                {totals.toReorder}
              </div>
              <div className="mt-1 text-xs text-slate-500">Según consumo, lead time y MOQ</div>
            </div>
            <div className="rounded-lg border border-slate-200 bg-white p-4">
              <div className="text-xs text-slate-500">Impacto económico mermas ({windowDays}d)</div>
              <div className="mt-1 text-2xl font-bold font-mono tabular-nums text-amber-700">
                {formatEUR(totals.wasteCost)}
              </div>
              <div className="mt-1 text-xs text-slate-500">Caducados, dañados y producción</div>
            </div>
          </div>

          {tab === 'stock' && (
            <div className="rounded-lg border border-slate-200 bg-white overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
                <h3 className="text-sm font-semibold text-slate-900">
                  Análisis de stock, cobertura y reposición ({filteredItems.length} artículos)
                </h3>
                <select
                  value={familyFilter}
                  onChange={(e) => setFamilyFilter(e.target.value)}
                  className="rounded-md border border-slate-200 px-3 py-1 text-sm"
                >
                  <option value="all">Todas las familias</option>
                  {families.map((f) => (
                    <option key={f} value={f}>{f}</option>
                  ))}
                </select>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="bg-slate-50 text-xs text-slate-600 border-b border-slate-200">
                    <tr>
                      <th className="px-4 py-2.5 font-medium">Artículo</th>
                      <th className="px-4 py-2.5 font-medium text-right">Stock</th>
                      <th className="px-4 py-2.5 font-medium text-right">Mín / Máx</th>
                      <th className="px-4 py-2.5 font-medium text-right">Consumo/día</th>
                      <th className="px-4 py-2.5 font-medium text-right">Cobertura</th>
                      <th className="px-4 py-2.5 font-medium text-right">Rotación ({windowDays}d)</th>
                      <th className="px-4 py-2.5 font-medium text-right">Reorden</th>
                      <th className="px-4 py-2.5 font-medium text-right">Pedido Sugerido</th>
                      <th className="px-4 py-2.5 font-medium text-right">Valor Stock</th>
                      <th className="px-4 py-2.5 font-medium">Estado</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredItems.map((i) => {
                      const st = STATUS_LABELS[i.status];
                      return (
                        <tr key={i.product.id} className="hover:bg-slate-50">
                          <td className="px-4 py-2.5">
                            <div className="font-medium text-slate-900">{i.product.name}</div>
                            <div className="text-xs text-slate-500">
                              {i.product.family} · {i.product.deliveriesPerWeek} ent/sem · LT {i.product.leadTimeDays}d
                            </div>
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono tabular-nums font-medium">
                            {i.product.currentStock} {i.product.baseUnit}
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono tabular-nums text-xs text-slate-600">
                            {i.product.minStock} / {i.product.maxStock || '—'}
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                            {i.avgDailyConsumption} {i.product.baseUnit}
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                            {i.daysOfCoverage !== null ? `${i.daysOfCoverage} d` : '—'}
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                            {i.stockRotation !== null ? `${i.stockRotation}x` : '—'}
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                            {i.reorderPoint} {i.product.baseUnit}
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono tabular-nums font-semibold text-[#002D62]">
                            {i.recommendedOrderQty > 0
                              ? `${i.recommendedOrderQty} ${i.product.baseUnit}`
                              : '—'}
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                            {formatEUR(i.inventoryValue)}
                          </td>
                          <td className={`px-4 py-2.5 text-xs ${st.cls}`}>
                            {st.text}
                            {i.expiringSoon && (
                              <div className="text-red-700 font-normal">Caduca pronto</div>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {tab === 'movements' && (
            <div className="space-y-5">
              <form onSubmit={handleLogMovement} className="rounded-lg border border-slate-200 bg-white p-5 space-y-3">
                <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                  <ArrowDownUp className="h-4 w-4 text-[#002D62]" />
                  Registrar entrada, salida o regularización de stock
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                  <select
                    required
                    value={moveForm.productId}
                    onChange={(e) => setMoveForm({ ...moveForm, productId: e.target.value })}
                    className="rounded-md border border-slate-300 px-3 py-1.5 text-sm"
                  >
                    <option value="">Seleccionar artículo...</option>
                    {db.products.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} ({p.baseUnit})
                      </option>
                    ))}
                  </select>
                  <select
                    value={moveForm.type}
                    onChange={(e) =>
                      setMoveForm({ ...moveForm, type: e.target.value as typeof moveForm.type })
                    }
                    className="rounded-md border border-slate-300 px-3 py-1.5 text-sm"
                  >
                    <option value="out">Salida / Consumo cocina</option>
                    <option value="in">Entrada manual</option>
                    <option value="adjustment">Inventario físico (fijar stock)</option>
                  </select>
                  <input
                    type="number"
                    step="0.001"
                    min="0.001"
                    required
                    placeholder="Cantidad"
                    value={moveForm.quantity}
                    onChange={(e) => setMoveForm({ ...moveForm, quantity: e.target.value })}
                    className="rounded-md border border-slate-300 px-3 py-1.5 text-sm font-mono"
                  />
                  <input
                    type="date"
                    value={moveForm.date}
                    onChange={(e) => setMoveForm({ ...moveForm, date: e.target.value })}
                    className="rounded-md border border-slate-300 px-3 py-1.5 text-sm"
                  />
                  <input
                    placeholder="Referencia / Motivo"
                    value={moveForm.reference}
                    onChange={(e) => setMoveForm({ ...moveForm, reference: e.target.value })}
                    className="rounded-md border border-slate-300 px-3 py-1.5 text-sm"
                  />
                </div>
                <div className="flex justify-end">
                  <button
                    type="submit"
                    className="inline-flex items-center gap-1.5 rounded-md bg-[#002D62] px-4 py-1.5 text-sm font-medium text-white"
                  >
                    <Plus className="h-4 w-4" />
                    Registrar movimiento
                  </button>
                </div>
              </form>

              <div className="rounded-lg border border-slate-200 bg-white overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="bg-slate-50 text-xs text-slate-600 border-b border-slate-200">
                    <tr>
                      <th className="px-4 py-2.5 font-medium">Fecha</th>
                      <th className="px-4 py-2.5 font-medium">Artículo</th>
                      <th className="px-4 py-2.5 font-medium">Tipo</th>
                      <th className="px-4 py-2.5 font-medium text-right">Cantidad</th>
                      <th className="px-4 py-2.5 font-medium">Referencia</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {db.stockMovements.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="px-4 py-6 text-center text-sm text-slate-500">
                          Sin movimientos de inventario registrados todavía.
                        </td>
                      </tr>
                    ) : (
                      db.stockMovements.slice(0, 80).map((m) => (
                        <tr key={m.id}>
                          <td className="px-4 py-2 font-mono text-xs text-slate-600">{m.date}</td>
                          <td className="px-4 py-2 font-medium text-slate-900">{m.productName}</td>
                          <td className="px-4 py-2 text-xs text-slate-700">
                            {m.type === 'in'
                              ? 'Entrada'
                              : m.type === 'out'
                              ? 'Salida'
                              : m.type === 'sale_deduction'
                              ? 'Consumo por venta'
                              : 'Ajuste físico'}
                          </td>
                          <td className="px-4 py-2 text-right font-mono tabular-nums">{m.quantity}</td>
                          <td className="px-4 py-2 text-xs text-slate-600">{m.reference}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {tab === 'waste' && (
            <div className="space-y-5">
              <form onSubmit={handleLogWaste} className="rounded-lg border border-slate-200 bg-white p-5 space-y-3">
                <h3 className="text-sm font-semibold text-slate-900">Registro de mermas y pérdidas</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                  <select
                    required
                    value={wasteForm.productId}
                    onChange={(e) => setWasteForm({ ...wasteForm, productId: e.target.value })}
                    className="rounded-md border border-slate-300 px-3 py-1.5 text-sm"
                  >
                    <option value="">Seleccionar artículo...</option>
                    {db.products.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} ({p.baseUnit})
                      </option>
                    ))}
                  </select>
                  <select
                    value={wasteForm.reason}
                    onChange={(e) =>
                      setWasteForm({ ...wasteForm, reason: e.target.value as WasteRecord['reason'] })
                    }
                    className="rounded-md border border-slate-300 px-3 py-1.5 text-sm"
                  >
                    <option value="production_loss">Merma de producción / plancha</option>
                    <option value="expired">Producto caducado</option>
                    <option value="damaged">Producto dañado</option>
                    <option value="other">Otro motivo</option>
                  </select>
                  <input
                    type="number"
                    step="0.001"
                    min="0.001"
                    required
                    placeholder="Cantidad perdida"
                    value={wasteForm.quantity}
                    onChange={(e) => setWasteForm({ ...wasteForm, quantity: e.target.value })}
                    className="rounded-md border border-slate-300 px-3 py-1.5 text-sm font-mono"
                  />
                  <input
                    type="date"
                    value={wasteForm.date}
                    onChange={(e) => setWasteForm({ ...wasteForm, date: e.target.value })}
                    className="rounded-md border border-slate-300 px-3 py-1.5 text-sm"
                  />
                  <input
                    placeholder="Observaciones"
                    value={wasteForm.notes}
                    onChange={(e) => setWasteForm({ ...wasteForm, notes: e.target.value })}
                    className="rounded-md border border-slate-300 px-3 py-1.5 text-sm"
                  />
                </div>
                <div className="flex justify-end">
                  <button
                    type="submit"
                    className="rounded-md bg-[#CE1126] px-4 py-1.5 text-sm font-medium text-white"
                  >
                    Registrar merma
                  </button>
                </div>
              </form>

              <div className="rounded-lg border border-slate-200 bg-white overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="bg-slate-50 text-xs text-slate-600 border-b border-slate-200">
                    <tr>
                      <th className="px-4 py-2.5 font-medium">Fecha</th>
                      <th className="px-4 py-2.5 font-medium">Artículo</th>
                      <th className="px-4 py-2.5 font-medium">Motivo</th>
                      <th className="px-4 py-2.5 font-medium text-right">Cantidad</th>
                      <th className="px-4 py-2.5 font-medium text-right">Coste estimado</th>
                      <th className="px-4 py-2.5 font-medium text-right">Acción</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {db.wasteRecords.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="px-4 py-6 text-center text-sm text-slate-500">
                          Sin mermas registradas hasta la fecha.
                        </td>
                      </tr>
                    ) : (
                      db.wasteRecords.map((w) => {
                        const inv = inventoryItems.find((i) => i.product.id === w.productId);
                        const cost = inv?.effectiveUnitPrice ? round2(inv.effectiveUnitPrice * w.quantity) : null;
                        return (
                          <tr key={w.id}>
                            <td className="px-4 py-2 font-mono text-xs text-slate-600">{w.date}</td>
                            <td className="px-4 py-2 font-medium text-slate-900">{w.productName}</td>
                            <td className="px-4 py-2 text-xs text-slate-700">{w.reason}</td>
                            <td className="px-4 py-2 text-right font-mono tabular-nums">{w.quantity}</td>
                            <td className="px-4 py-2 text-right font-mono tabular-nums text-red-700">
                              {formatEUR(cost)}
                            </td>
                            <td className="px-4 py-2 text-right">
                              <button
                                type="button"
                                onClick={() =>
                                  onUpdateDb((prev) => ({
                                    ...prev,
                                    wasteRecords: prev.wasteRecords.filter((x) => x.id !== w.id),
                                  }))
                                }
                                className="text-slate-400 hover:text-red-700"
                              >
                                <Trash2 className="h-4 w-4 inline" />
                              </button>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
