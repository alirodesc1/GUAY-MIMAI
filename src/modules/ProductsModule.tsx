import React, { useMemo, useState } from 'react';
import { Download, FileDown, FileText, Plus, Search, Trash2, X } from 'lucide-react';
import { GuayMimaiDatabase, Product } from '../types/fb';
import { ProductPriceMetrics, computeKraljicMatrix, formatEUR, round2 } from '../engine/calculations';
import { EmptyState } from '../components/EmptyState';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { exportProductSheetPdf, exportRowsToCsv, exportRowsToExcel } from '../utils/exporters';

export function ProductsModule({
  db,
  priceMetrics,
  onUpdateDb,
}: {
  db: GuayMimaiDatabase;
  priceMetrics: Record<string, ProductPriceMetrics>;
  onUpdateDb: (updater: (prev: GuayMimaiDatabase) => GuayMimaiDatabase) => void;
}) {
  const [search, setSearch] = useState('');
  const [showAdd, setShowAdd] = useState(false);
  const [sheetProductId, setSheetProductId] = useState<string | null>(null);
  const [deleteId, setDeleteId] = useState<string | null>(null);

  const [form, setForm] = useState({
    code: '',
    name: '',
    family: 'Carnes',
    subfamily: 'Vacuno',
    category: 'Proteínas',
    baseUnit: 'kg' as Product['baseUnit'],
    currentStock: '0',
    minStock: '5',
    maxStock: '30',
    safetyStock: '3',
    leadTimeDays: '2',
    deliveriesPerWeek: '2',
    storageLocation: 'Cámara 1',
    manualReferencePrice: '',
  });

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return db.products;
    return db.products.filter((p) =>
      `${p.code} ${p.name} ${p.family} ${p.subfamily} ${p.category}`.toLowerCase().includes(q),
    );
  }, [db.products, search]);

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim()) return;
    const newProd: Product = {
      id: `prod-${Date.now()}`,
      code: form.code.trim() || `ART-${db.products.length + 1}`,
      name: form.name.trim(),
      family: form.family.trim() || 'General',
      subfamily: form.subfamily.trim() || 'General',
      category: form.category.trim() || 'Materia Prima',
      baseUnit: form.baseUnit,
      currentStock: Number(form.currentStock) || 0,
      minStock: Number(form.minStock) || 0,
      maxStock: Number(form.maxStock) || 0,
      safetyStock: Number(form.safetyStock) || 0,
      leadTimeDays: Number(form.leadTimeDays) || 2,
      deliveriesPerWeek: Number(form.deliveriesPerWeek) || 2,
      storageLocation: form.storageLocation.trim() || 'Almacén',
      manualReferencePrice: form.manualReferencePrice ? Number(form.manualReferencePrice) : null,
      manualPriceNote: form.manualReferencePrice
        ? 'Precio manual de referencia (sin factura vinculada aún)'
        : undefined,
      createdAt: new Date().toISOString(),
    };
    onUpdateDb((prev) => ({ ...prev, products: [newProd, ...prev.products] }));
    setForm((f) => ({ ...f, code: '', name: '', manualReferencePrice: '' }));
    setShowAdd(false);
  };

  const handleExport = (fmt: 'xlsx' | 'csv') => {
    const rows = filtered.map((p) => {
      const pm = priceMetrics[p.id];
      return {
        Codigo: p.code,
        Nombre: p.name,
        Familia: p.family,
        Subfamilia: p.subfamily,
        Categoria: p.category,
        Unidad: p.baseUnit,
        Stock_Actual: p.currentStock,
        Precio_Medio_Ponderado: pm?.weightedAvgNetPrice ?? '',
        Precio_Efectivo: pm?.effectiveUnitPrice ?? '',
        Origen_Precio: pm?.priceSource ?? 'missing',
        Ubicacion: p.storageLocation,
      };
    });
    if (fmt === 'xlsx') {
      exportRowsToExcel([{ sheetName: 'Productos', rows }], 'guay_mimai_productos.xlsx');
    } else {
      exportRowsToCsv(rows, 'guay_mimai_productos.csv');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900">Maestro de Productos y Artículos</h2>
          <p className="text-sm text-slate-600">
            Catálogo unificado de materias primas, bebidas y packaging conectado con compras, inventario y escandallos.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => handleExport('xlsx')}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            <Download className="h-4 w-4" />
            Excel
          </button>
          <button
            type="button"
            onClick={() => handleExport('csv')}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            CSV
          </button>
          <button
            type="button"
            onClick={() => setShowAdd((v) => !v)}
            className="inline-flex items-center gap-2 rounded-md bg-[#002D62] px-4 py-2 text-sm font-medium text-white hover:bg-blue-900"
          >
            <Plus className="h-4 w-4" />
            Nuevo artículo
          </button>
        </div>
      </div>

      {showAdd && (
        <form onSubmit={handleCreate} className="rounded-lg border border-slate-200 bg-white p-5 space-y-4">
          <h3 className="text-sm font-semibold text-slate-900 border-b border-slate-100 pb-2">
            Alta de artículo / ingrediente
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <input
              placeholder="Código (ej. CAR-001)"
              value={form.code}
              onChange={(e) => setForm({ ...form, code: e.target.value })}
              className="rounded-md border border-slate-300 px-3 py-1.5 text-sm"
            />
            <input
              required
              placeholder="Nombre del artículo *"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              className="rounded-md border border-slate-300 px-3 py-1.5 text-sm"
            />
            <input
              placeholder="Familia"
              value={form.family}
              onChange={(e) => setForm({ ...form, family: e.target.value })}
              className="rounded-md border border-slate-300 px-3 py-1.5 text-sm"
            />
            <input
              placeholder="Categoría"
              value={form.category}
              onChange={(e) => setForm({ ...form, category: e.target.value })}
              className="rounded-md border border-slate-300 px-3 py-1.5 text-sm"
            />
            <select
              value={form.baseUnit}
              onChange={(e) => setForm({ ...form, baseUnit: e.target.value as Product['baseUnit'] })}
              className="rounded-md border border-slate-300 px-3 py-1.5 text-sm"
            >
              <option value="kg">Kilogramos (kg)</option>
              <option value="g">Gramos (g)</option>
              <option value="L">Litros (L)</option>
              <option value="ml">Mililitros (ml)</option>
              <option value="ud">Unidades (ud)</option>
            </select>
            <input
              type="number"
              step="0.01"
              placeholder="Stock inicial"
              value={form.currentStock}
              onChange={(e) => setForm({ ...form, currentStock: e.target.value })}
              className="rounded-md border border-slate-300 px-3 py-1.5 text-sm font-mono"
            />
            <input
              type="number"
              step="0.01"
              placeholder="Stock mínimo / Máximo"
              value={form.minStock}
              onChange={(e) => setForm({ ...form, minStock: e.target.value })}
              className="rounded-md border border-slate-300 px-3 py-1.5 text-sm font-mono"
            />
            <input
              type="number"
              step="0.01"
              placeholder="Precio ref. manual (€/ud, opcional)"
              value={form.manualReferencePrice}
              onChange={(e) => setForm({ ...form, manualReferencePrice: e.target.value })}
              className="rounded-md border border-slate-300 px-3 py-1.5 text-sm font-mono"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowAdd(false)}
              className="rounded-md border border-slate-200 px-4 py-1.5 text-sm text-slate-600"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="rounded-md bg-[#002D62] px-4 py-1.5 text-sm font-medium text-white"
            >
              Crear artículo
            </button>
          </div>
        </form>
      )}

      {db.products.length === 0 ? (
        <EmptyState
          title="Catálogo de artículos vacío"
          description="Agregue manualmente sus ingredientes y artículos vinculados a sus proveedores y precios de tarifa para conectarlos directamente a los escandallos de sus chimis."
          actionLabel="Crear primer artículo"
          onAction={() => setShowAdd(true)}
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
                placeholder="Buscar por código, nombre, familia o categoría..."
                className="w-full rounded-md border border-slate-200 pl-9 pr-3 py-1.5 text-sm"
              />
            </div>
          </div>

          <div className="rounded-lg border border-slate-200 bg-white overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs text-slate-600 border-b border-slate-200">
                <tr>
                  <th className="px-4 py-2.5 font-medium">Código</th>
                  <th className="px-4 py-2.5 font-medium">Artículo</th>
                  <th className="px-4 py-2.5 font-medium">Familia / Categoría</th>
                  <th className="px-4 py-2.5 font-medium text-right">Stock actual</th>
                  <th className="px-4 py-2.5 font-medium text-right">Precio efectivo</th>
                  <th className="px-4 py-2.5 font-medium">Origen coste</th>
                  <th className="px-4 py-2.5 font-medium">Ubicación</th>
                  <th className="px-4 py-2.5 font-medium text-right">Acción</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((p) => {
                  const pm = priceMetrics[p.id];
                  return (
                    <tr key={p.id} className="hover:bg-slate-50">
                      <td className="px-4 py-2.5 font-mono text-xs text-slate-600">{p.code}</td>
                      <td className="px-4 py-2.5 font-medium text-slate-900">{p.name}</td>
                      <td className="px-4 py-2.5 text-xs text-slate-600">
                        {p.family} · {p.category}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                        {p.currentStock} {p.baseUnit}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums font-semibold text-[#002D62]">
                        {pm?.effectiveUnitPrice !== null && pm?.effectiveUnitPrice !== undefined
                          ? `${formatEUR(pm.effectiveUnitPrice)}/${p.baseUnit}`
                          : '—'}
                      </td>
                      <td className="px-4 py-2.5 text-xs">
                        {pm?.priceSource === 'weighted_avg_purchase' ? (
                          <span className="text-emerald-700 font-medium">PMP facturas reales</span>
                        ) : pm?.priceSource === 'manual_estimate' ? (
                          <span className="text-amber-700 font-medium">Ref. manual (sin factura)</span>
                        ) : (
                          <span className="text-slate-400">Sin precio</span>
                        )}
                      </td>
                      <td className="px-4 py-2.5 text-xs text-slate-600">{p.storageLocation}</td>
                      <td className="px-4 py-2.5 text-right whitespace-nowrap space-x-2">
                        <button
                          type="button"
                          onClick={() => setSheetProductId(p.id)}
                          className="inline-flex items-center gap-1 rounded border border-[#002D62]/30 bg-blue-50/50 px-2 py-1 text-xs font-semibold text-[#002D62] hover:bg-blue-100"
                          title="Abrir Ficha de Artículo"
                        >
                          <FileText className="h-3.5 w-3.5" />
                          Ficha
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteId(p.id)}
                          className="text-slate-400 hover:text-red-700 align-middle"
                        >
                          <Trash2 className="h-4 w-4 inline" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Ficha de Artículo Modal */}
      {sheetProductId && (() => {
        const prod = db.products.find((p) => p.id === sheetProductId);
        if (!prod) return null;
        const pm = priceMetrics[prod.id];
        const primarySup = db.suppliers.find((s) => s.id === prod.primarySupplierId);
        const kraljicItem = computeKraljicMatrix(db, priceMetrics).find((k) => k.productId === prod.id);

        const recipeUsages = db.menuItems.flatMap((m) =>
          m.ingredients
            .filter(
              (ing) =>
                ing.productId === prod.id || ing.ingredientName.toLowerCase() === prod.name.toLowerCase(),
            )
            .map((ing) => {
              const unitP = pm?.effectiveUnitPrice ?? ing.purchasePrice ?? 0;
              const yieldDec = ing.edibleYieldPct > 0 ? ing.edibleYieldPct / 100 : 1;
              const conv = ing.unitConversionFactor > 0 ? ing.unitConversionFactor : 1;
              const lineCost = round2((ing.recipeQuantity / yieldDec / conv) * unitP);
              return {
                menuName: m.name,
                category: m.category,
                recipeQty: `${ing.recipeQuantity} ${ing.purchaseUnit}`,
                yieldPct: `${ing.edibleYieldPct}%`,
                lineCost,
              };
            }),
        );

        const recentMovements = db.stockMovements
          .filter((mv) => mv.productId === prod.id || mv.productName.toLowerCase() === prod.name.toLowerCase())
          .slice(0, 8);

        const fieldsForPdf: [string, string][] = [
          ['Código / Nombre', `${prod.code} — ${prod.name}`],
          ['Familia / Subfamilia / Categoría', `${prod.family} · ${prod.subfamily} · ${prod.category}`],
          ['Unidad Base / Ubicación', `${prod.baseUnit} · ${prod.storageLocation}`],
          ['Stock Actual / Mín / Seg / Máx', `${prod.currentStock} / ${prod.minStock} / ${prod.safetyStock} / ${prod.maxStock} ${prod.baseUnit}`],
          ['Lead Time / Entregas semana', `${prod.leadTimeDays} días · ${prod.deliveriesPerWeek}x/sem`],
          ['Proveedor Principal', primarySup?.name || 'Sin asignar'],
          ['Precio Efectivo Actual', pm?.effectiveUnitPrice !== null && pm?.effectiveUnitPrice !== undefined ? `${formatEUR(pm.effectiveUnitPrice)}/${prod.baseUnit}` : 'Sin precio'],
          ['PMP Compras / Ref. Manual', `${formatEUR(pm?.weightedAvgNetPrice)} / ${formatEUR(prod.manualReferencePrice)}`],
          ['Origen del Precio', pm?.priceSource || 'missing'],
          ['Cuadrante Kraljic', kraljicItem ? `${kraljicItem.quadrant} (Impacto ${kraljicItem.profitImpactScore}/10 · Riesgo ${kraljicItem.supplyRiskScore}/10)` : 'Sin clasificar'],
          ['Caducidad próxima registrada', prod.expirationDate || 'No especificada'],
        ];

        return (
          <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
            <div className="bg-white rounded-xl border border-slate-200 shadow-2xl w-full max-w-4xl max-h-[90vh] flex flex-col overflow-hidden">
              <div className="bg-[#002D62] text-white px-6 py-4 flex items-center justify-between border-b-4 border-[#CE1126]">
                <div>
                  <div className="text-[11px] text-blue-200 uppercase font-semibold">
                    Ficha Técnica de Artículo · {prod.code}
                  </div>
                  <h3 className="text-lg font-bold">{prod.name}</h3>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      exportProductSheetPdf({
                        productName: prod.name,
                        subtitle: `${prod.code} · ${prod.family} · ${prod.category} · GUAY MIMAI`,
                        fields: fieldsForPdf,
                        recipeRows: recipeUsages.map((r) => [
                          r.menuName,
                          r.recipeQty,
                          r.yieldPct,
                          r.lineCost.toFixed(2),
                        ]),
                        priceHistoryRows: (pm?.history ?? []).map((h) => [
                          h.date,
                          h.supplierName,
                          h.invoiceNumber,
                          `${h.qty} ${prod.baseUnit}`,
                          h.netUnitPrice.toFixed(2),
                        ]),
                      })
                    }
                    className="inline-flex items-center gap-1.5 rounded-md bg-white text-[#002D62] px-3 py-1.5 text-xs font-semibold hover:bg-blue-50"
                  >
                    <FileDown className="h-3.5 w-3.5" />
                    Descargar Ficha PDF
                  </button>
                  <button
                    type="button"
                    onClick={() => setSheetProductId(null)}
                    className="p-1.5 rounded-md text-blue-100 hover:bg-white/10 hover:text-white"
                  >
                    <X className="h-5 w-5" />
                  </button>
                </div>
              </div>

              <div className="p-6 overflow-y-auto space-y-6 text-sm">
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
                  <div className="rounded-lg border border-slate-200 p-4 space-y-1.5">
                    <div className="font-bold text-[#002D62] text-sm">Identificación y Almacén</div>
                    <div><strong>Código:</strong> <span className="font-mono">{prod.code}</span></div>
                    <div><strong>Familia:</strong> {prod.family} · {prod.subfamily}</div>
                    <div><strong>Categoría:</strong> {prod.category}</div>
                    <div><strong>Ubicación:</strong> {prod.storageLocation}</div>
                    <div><strong>Caducidad:</strong> {prod.expirationDate || 'No registrada'}</div>
                  </div>
                  <div className="rounded-lg border border-slate-200 p-4 space-y-1.5">
                    <div className="font-bold text-[#002D62] text-sm">Parámetros de Stock</div>
                    <div><strong>Stock Actual:</strong> <span className="font-mono font-bold text-slate-900">{prod.currentStock} {prod.baseUnit}</span></div>
                    <div><strong>Mínimo / Seguridad:</strong> <span className="font-mono">{prod.minStock} / {prod.safetyStock} {prod.baseUnit}</span></div>
                    <div><strong>Stock Máximo:</strong> <span className="font-mono">{prod.maxStock} {prod.baseUnit}</span></div>
                    <div><strong>Lead time:</strong> {prod.leadTimeDays} días · {prod.deliveriesPerWeek}x/sem</div>
                    <div><strong>Proveedor principal:</strong> {primarySup?.name || 'Sin asignar'}</div>
                  </div>
                  <div className="rounded-lg border border-slate-200 p-4 space-y-1.5">
                    <div className="font-bold text-[#002D62] text-sm">Coste y Posición Kraljic</div>
                    <div><strong>Precio Efectivo:</strong> <span className="font-mono font-bold text-[#002D62]">{pm?.effectiveUnitPrice !== null && pm?.effectiveUnitPrice !== undefined ? `${formatEUR(pm.effectiveUnitPrice)}/${prod.baseUnit}` : '—'}</span></div>
                    <div><strong>PMP Real:</strong> <span className="font-mono">{formatEUR(pm?.weightedAvgNetPrice)}</span></div>
                    <div><strong>Última compra:</strong> <span className="font-mono">{formatEUR(pm?.latestNetPrice)}</span></div>
                    <div><strong>Ref. manual:</strong> <span className="font-mono">{formatEUR(prod.manualReferencePrice)}</span></div>
                    <div><strong>Kraljic:</strong> <span className="font-semibold">{kraljicItem?.quadrant || 'Sin datos'}</span></div>
                  </div>
                </div>

                {/* Escandallos participation */}
                <div className="space-y-2">
                  <div className="text-sm font-bold text-slate-900">
                    Escandallos donde participa ({recipeUsages.length})
                  </div>
                  {recipeUsages.length === 0 ? (
                    <div className="text-xs text-slate-500 border border-dashed border-slate-200 rounded p-4">
                      Este artículo aún no está vinculado a ningún ingrediente de escandallo dinámico.
                    </div>
                  ) : (
                    <div className="overflow-x-auto border border-slate-200 rounded-md">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                          <tr>
                            <th className="px-3 py-2">Plato en Carta</th>
                            <th className="px-3 py-2">Categoría</th>
                            <th className="px-3 py-2 text-right">Cantidad Neta</th>
                            <th className="px-3 py-2 text-right">Rendimiento</th>
                            <th className="px-3 py-2 text-right">Coste Imputado (€)</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {recipeUsages.map((ru, i) => (
                            <tr key={i}>
                              <td className="px-3 py-2 font-medium text-slate-900">{ru.menuName}</td>
                              <td className="px-3 py-2 text-slate-600">{ru.category}</td>
                              <td className="px-3 py-2 text-right font-mono">{ru.recipeQty}</td>
                              <td className="px-3 py-2 text-right font-mono">{ru.yieldPct}</td>
                              <td className="px-3 py-2 text-right font-mono font-semibold text-[#002D62]">
                                {formatEUR(ru.lineCost)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>

                {/* Price History & Stock Movements */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="rounded-lg border border-slate-200 p-4 space-y-2">
                    <div className="text-xs font-bold text-slate-900">
                      Histórico de Precios ({pm?.history.length ?? 0})
                    </div>
                    {(pm?.history.length ?? 0) === 0 ? (
                      <div className="text-xs text-slate-500">Sin compras facturadas registradas.</div>
                    ) : (
                      <div className="space-y-1.5 text-xs">
                        {pm!.history.slice(0, 6).map((h, i) => (
                          <div key={i} className="flex justify-between border-b border-slate-100 pb-1">
                            <span>{h.date} · {h.supplierName}</span>
                            <span className="font-mono font-semibold">{formatEUR(h.netUnitPrice)}/{prod.baseUnit}</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                  <div className="rounded-lg border border-slate-200 p-4 space-y-2">
                    <div className="text-xs font-bold text-slate-900">
                      Últimos Movimientos de Stock ({recentMovements.length})
                    </div>
                    {recentMovements.length === 0 ? (
                      <div className="text-xs text-slate-500">Sin movimientos registrados aún.</div>
                    ) : (
                      <div className="space-y-1.5 text-xs">
                        {recentMovements.map((mv) => (
                          <div key={mv.id} className="flex justify-between border-b border-slate-100 pb-1">
                            <span>{mv.date} · {mv.type} · {mv.reference}</span>
                            <span className="font-mono font-semibold">{mv.quantity} {prod.baseUnit}</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      <ConfirmDialog
        open={deleteId !== null}
        title="Eliminar artículo del catálogo"
        message="¿Confirma eliminar este artículo? Los escandallos vinculados perderán la referencia de coste automática."
        confirmLabel="Eliminar"
        onCancel={() => setDeleteId(null)}
        onConfirm={() => {
          if (deleteId) {
            onUpdateDb((prev) => ({
              ...prev,
              products: prev.products.filter((p) => p.id !== deleteId),
            }));
          }
          setDeleteId(null);
        }}
      />
    </div>
  );
}
