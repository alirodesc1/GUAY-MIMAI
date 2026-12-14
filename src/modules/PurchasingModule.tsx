import React, { useMemo, useState } from 'react';
import { Download, Plus, Search, Trash2, Upload } from 'lucide-react';
import { GuayMimaiDatabase, NavSectionId, PurchaseRecord } from '../types/fb';
import { ProductPriceMetrics, formatEUR, formatPct, round2 } from '../engine/calculations';
import { SimpleBarChart, SimpleLineChart } from '../components/Charts';
import { EmptyState } from '../components/EmptyState';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { exportRowsToCsv, exportRowsToExcel } from '../utils/exporters';
import { normalizeUnitAndFactor } from '../utils/importers';

export function PurchasingModule({
  db,
  priceMetrics,
  onUpdateDb,
  onNavigate,
}: {
  db: GuayMimaiDatabase;
  priceMetrics: Record<string, ProductPriceMetrics>;
  onUpdateDb: (updater: (prev: GuayMimaiDatabase) => GuayMimaiDatabase) => void;
  onNavigate: (section: NavSectionId) => void;
}) {
  const [search, setSearch] = useState('');
  const [supplierFilter, setSupplierFilter] = useState('all');
  const [familyFilter, setFamilyFilter] = useState('all');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [selectedArticleKey, setSelectedArticleKey] = useState<string>('');
  const [showAddForm, setShowAddForm] = useState(false);
  const [deleteId, setDeleteId] = useState<string | null>(null);

  const [form, setForm] = useState({
    invoiceNumber: '',
    purchaseDate: new Date().toISOString().slice(0, 10),
    deliveryDate: '',
    supplierName: '',
    articleCode: '',
    articleName: '',
    family: 'Carnes',
    subfamily: '',
    category: 'Proteínas',
    orderedQuantity: '',
    receivedQuantity: '',
    unit: 'kg',
    grossUnitPrice: '',
    discountPct: '0',
    vatRate: '10',
  });

  const suppliersList = useMemo(
    () => Array.from(new Set(db.purchases.map((p) => p.supplierName).filter(Boolean))).sort(),
    [db.purchases],
  );
  const familiesList = useMemo(
    () => Array.from(new Set(db.purchases.map((p) => p.family).filter(Boolean))).sort(),
    [db.purchases],
  );
  const categoriesList = useMemo(
    () => Array.from(new Set(db.purchases.map((p) => p.category).filter(Boolean))).sort(),
    [db.purchases],
  );

  const filtered = useMemo(() => {
    return db.purchases.filter((p) => {
      if (supplierFilter !== 'all' && p.supplierName !== supplierFilter) return false;
      if (familyFilter !== 'all' && p.family !== familyFilter) return false;
      if (categoryFilter !== 'all' && p.category !== categoryFilter) return false;
      if (dateFrom && p.purchaseDate < dateFrom) return false;
      if (dateTo && p.purchaseDate > dateTo) return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        const hay = `${p.invoiceNumber} ${p.articleName} ${p.articleCode} ${p.supplierName} ${p.family}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [db.purchases, supplierFilter, familyFilter, categoryFilter, dateFrom, dateTo, search]);

  const kpis = useMemo(() => {
    const totalNet = filtered.reduce((s, p) => s + p.totalNetAmount, 0);
    const totalGross = filtered.reduce((s, p) => s + p.totalGrossAmount, 0);
    const uniqueSuppliers = new Set(filtered.map((p) => p.supplierName.toLowerCase())).size;
    const uniqueInvoices = new Set(filtered.map((p) => p.invoiceNumber || p.id)).size;
    const avgPurchase = filtered.length > 0 ? totalNet / filtered.length : 0;

    // Top supplier concentration
    const bySup = new Map<string, number>();
    for (const p of filtered) {
      bySup.set(p.supplierName, (bySup.get(p.supplierName) ?? 0) + p.totalNetAmount);
    }
    const topSupSpend = Math.max(0, ...bySup.values());
    const concentrationPct = totalNet > 0 ? (topSupSpend / totalNet) * 100 : 0;

    return {
      totalNet: round2(totalNet),
      totalGross: round2(totalGross),
      count: filtered.length,
      uniqueInvoices,
      uniqueSuppliers,
      avgPurchase: round2(avgPurchase),
      concentrationPct: round2(concentrationPct),
    };
  }, [filtered]);

  const monthlySeries = useMemo(() => {
    const map = new Map<string, number>();
    for (const p of filtered) {
      const m = p.purchaseDate.slice(0, 7);
      map.set(m, (map.get(m) ?? 0) + p.totalNetAmount);
    }
    return Array.from(map.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([label, value]) => ({ label, value: round2(value) }));
  }, [filtered]);

  const categorySeries = useMemo(() => {
    const map = new Map<string, number>();
    for (const p of filtered) {
      const cat = p.category || p.family || 'Sin categoría';
      map.set(cat, (map.get(cat) ?? 0) + p.totalNetAmount);
    }
    return Array.from(map.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 8)
      .map(([label, value]) => ({ label, value: round2(value) }));
  }, [filtered]);

  const supplierSeries = useMemo(() => {
    const map = new Map<string, number>();
    for (const p of filtered) {
      map.set(p.supplierName, (map.get(p.supplierName) ?? 0) + p.totalNetAmount);
    }
    return Array.from(map.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 8)
      .map(([label, value]) => ({ label, value: round2(value) }));
  }, [filtered]);

  const articleAnalysis = useMemo(() => {
    const map = new Map<
      string,
      {
        key: string;
        name: string;
        code: string;
        unit: string;
        totalNet: number;
        totalQty: number;
        count: number;
        prices: { date: string; price: number }[];
      }
    >();

    for (const p of filtered) {
      const key = p.productId || p.articleName.toLowerCase();
      const qty = p.baseQuantity > 0 ? p.baseQuantity : p.receivedQuantity;
      const unitNet = qty > 0 ? p.totalNetAmount / qty : p.netUnitPrice;
      const cur = map.get(key) ?? {
        key,
        name: p.articleName,
        code: p.articleCode,
        unit: p.unit,
        totalNet: 0,
        totalQty: 0,
        count: 0,
        prices: [],
      };
      cur.totalNet += p.totalNetAmount;
      cur.totalQty += qty;
      cur.count += 1;
      cur.prices.push({ date: p.purchaseDate, price: round2(unitNet) });
      map.set(key, cur);
    }

    return Array.from(map.values())
      .map((a) => {
        const sorted = a.prices.slice().sort((x, y) => x.date.localeCompare(y.date));
        const weightedAvg = a.totalQty > 0 ? a.totalNet / a.totalQty : 0;
        const minP = sorted.length > 0 ? Math.min(...sorted.map((s) => s.price)) : 0;
        const maxP = sorted.length > 0 ? Math.max(...sorted.map((s) => s.price)) : 0;
        const firstP = sorted[0]?.price ?? 0;
        const lastP = sorted[sorted.length - 1]?.price ?? 0;
        const varPct = firstP > 0 ? ((lastP - firstP) / firstP) * 100 : 0;
        return {
          ...a,
          totalNet: round2(a.totalNet),
          totalQty: round2(a.totalQty),
          avgQty: round2(a.totalQty / a.count),
          weightedAvg: round2(weightedAvg),
          minP: round2(minP),
          maxP: round2(maxP),
          varPct: round2(varPct),
          history: sorted.map((s) => ({ label: s.date.slice(5), value: s.price })),
        };
      })
      .sort((a, b) => b.totalNet - a.totalNet);
  }, [filtered]);

  const activeArticle =
    articleAnalysis.find((a) => a.key === selectedArticleKey) ?? articleAnalysis[0] ?? null;

  const handleCreatePurchase = (e: React.FormEvent) => {
    e.preventDefault();
    const recQty = Number(form.receivedQuantity);
    const grossPrice = Number(form.grossUnitPrice);
    const disc = Number(form.discountPct) || 0;
    const vat = Number(form.vatRate) || 0;
    if (!form.articleName.trim() || !form.supplierName.trim() || !(recQty > 0) || !(grossPrice >= 0)) {
      return;
    }

    const { baseUnit, conversionToBase } = normalizeUnitAndFactor(form.unit);
    const netUnit = round2(grossPrice * (1 - disc / 100));
    const totalNet = round2(recQty * netUnit);
    const totalGross = round2(totalNet * (1 + vat / 100));
    const baseQty = round2(recQty * conversionToBase);

    const isDup = Boolean(
      form.invoiceNumber &&
        db.purchases.some(
          (p) =>
            p.invoiceNumber.toLowerCase() === form.invoiceNumber.toLowerCase() &&
            p.supplierName.toLowerCase() === form.supplierName.toLowerCase() &&
            p.articleName.toLowerCase() === form.articleName.toLowerCase(),
        ),
    );

    const matchedSupplier = db.suppliers.find(
      (s) => s.name.toLowerCase() === form.supplierName.trim().toLowerCase(),
    );
    const matchedProduct = db.products.find(
      (pr) =>
        (form.articleCode && pr.code.toLowerCase() === form.articleCode.trim().toLowerCase()) ||
        pr.name.toLowerCase() === form.articleName.trim().toLowerCase(),
    );

    onUpdateDb((prev) => {
      let productId = matchedProduct?.id;
      const nextProducts = [...prev.products];
      if (!productId) {
        productId = `prod-${Date.now()}`;
        nextProducts.push({
          id: productId,
          code: form.articleCode.trim() || `ART-${nextProducts.length + 1}`,
          name: form.articleName.trim(),
          family: form.family.trim() || 'General',
          subfamily: form.subfamily.trim() || 'General',
          category: form.category.trim() || 'Materia Prima',
          baseUnit,
          currentStock: baseQty,
          minStock: 0,
          maxStock: 0,
          safetyStock: 0,
          leadTimeDays: 2,
          deliveriesPerWeek: 2,
          storageLocation: 'Almacén general',
          primarySupplierId: matchedSupplier?.id,
          createdAt: new Date().toISOString(),
        });
      } else {
        const idx = nextProducts.findIndex((p) => p.id === productId);
        if (idx >= 0) {
          nextProducts[idx] = {
            ...nextProducts[idx],
            currentStock: round2(nextProducts[idx].currentStock + baseQty),
          };
        }
      }

      const nextSuppliers = [...prev.suppliers];
      let supplierId = matchedSupplier?.id;
      if (!supplierId) {
        supplierId = `sup-${Date.now()}`;
        nextSuppliers.push({
          id: supplierId,
          name: form.supplierName.trim(),
          cifNif: '',
          contactPerson: '',
          phone: '',
          email: '',
          address: '',
          categories: [form.category.trim() || 'General'],
          productsSupplied: [form.articleName.trim()],
          paymentTerms: 'Por definir',
          deliveryFrequency: 'Por definir',
          minimumOrder: 0,
          deliveryCost: 0,
          discountRate: disc,
          contractConditions: '',
          notes: 'Creado automáticamente desde registro de compra.',
          manualScores: {
            priceCompetitiveness: null,
            deliveryReliability: null,
            productQuality: null,
            service: null,
            paymentConditions: null,
          },
          incidents: [],
          createdAt: new Date().toISOString(),
        });
      }

      const newRecord: PurchaseRecord = {
        id: `pur-${Date.now()}`,
        invoiceNumber: form.invoiceNumber.trim() || `SIN-FAC-${Date.now().toString().slice(-4)}`,
        purchaseDate: form.purchaseDate,
        deliveryDate: form.deliveryDate || undefined,
        supplierId,
        supplierName: form.supplierName.trim(),
        productId,
        articleCode: form.articleCode.trim() || nextProducts.find((p) => p.id === productId)?.code || '',
        articleName: form.articleName.trim(),
        family: form.family.trim() || 'General',
        subfamily: form.subfamily.trim() || 'General',
        category: form.category.trim() || 'General',
        orderedQuantity: form.orderedQuantity ? Number(form.orderedQuantity) : undefined,
        receivedQuantity: recQty,
        unit: form.unit,
        conversionToBase,
        baseQuantity: baseQty,
        grossUnitPrice: grossPrice,
        discountPct: disc,
        netUnitPrice: netUnit,
        vatRate: vat,
        totalNetAmount: totalNet,
        totalGrossAmount: totalGross,
        priceMode: 'net',
        isDuplicate: isDup,
        warnings: isDup ? ['Posible factura duplicada'] : [],
      };

      const nextMoves = [
        ...prev.stockMovements,
        {
          id: `mov-${Date.now()}`,
          date: form.purchaseDate,
          productId,
          productName: form.articleName.trim(),
          type: 'in' as const,
          quantity: baseQty,
          unitCost: round2(totalNet / baseQty),
          reference: newRecord.invoiceNumber,
          notes: `Entrada automática por compra a ${form.supplierName.trim()}`,
        },
      ];

      return {
        ...prev,
        products: nextProducts,
        suppliers: nextSuppliers,
        purchases: [newRecord, ...prev.purchases],
        stockMovements: nextMoves,
      };
    });

    setForm((f) => ({
      ...f,
      invoiceNumber: '',
      articleCode: '',
      articleName: '',
      orderedQuantity: '',
      receivedQuantity: '',
      grossUnitPrice: '',
    }));
    setShowAddForm(false);
  };

  const handleExport = (type: 'xlsx' | 'csv') => {
    const rows = filtered.map((p) => ({
      Factura: p.invoiceNumber,
      Fecha_Compra: p.purchaseDate,
      Proveedor: p.supplierName,
      Codigo: p.articleCode,
      Articulo: p.articleName,
      Familia: p.family,
      Subfamilia: p.subfamily,
      Categoria: p.category,
      Cant_Recibida: p.receivedQuantity,
      Unidad: p.unit,
      Precio_Bruto: p.grossUnitPrice,
      Dto_Pct: p.discountPct,
      Precio_Neto: p.netUnitPrice,
      IVA_Pct: p.vatRate,
      Total_Neto: p.totalNetAmount,
      Total_Bruto: p.totalGrossAmount,
    }));
    if (type === 'xlsx') {
      exportRowsToExcel([{ sheetName: 'Compras', rows }], 'guay_mimai_compras.xlsx');
    } else {
      exportRowsToCsv(rows, 'guay_mimai_compras.csv');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900">Órdenes de Compra y Seguimiento</h2>
          <p className="text-sm text-slate-600">
            Registro manual de pedidos o compras realizadas y evolución de precios frente al tarifario de tus proveedores.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onNavigate('suppliers')}
            className="inline-flex items-center gap-2 rounded-md border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Ver Proveedores y Tarifas
          </button>
          <button
            type="button"
            onClick={() => setShowAddForm((v) => !v)}
            className="inline-flex items-center gap-2 rounded-md bg-[#002D62] px-4 py-2 text-sm font-medium text-white hover:bg-blue-900"
          >
            <Plus className="h-4 w-4" />
            Registrar compra / pedido
          </button>
        </div>
      </div>

      {showAddForm && (
        <form
          onSubmit={handleCreatePurchase}
          className="rounded-lg border border-slate-200 bg-white p-5 space-y-4"
        >
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <h3 className="text-sm font-semibold text-slate-900">Nueva línea de compra / factura</h3>
            <span className="text-xs text-slate-500">
              Actualiza automáticamente precio medio ponderado, inventario y escandallos vinculados
            </span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Nº Factura / Albarán</label>
              <input
                type="text"
                value={form.invoiceNumber}
                onChange={(e) => setForm({ ...form, invoiceNumber: e.target.value })}
                placeholder="FAC-2026-001"
                className="w-full rounded-md border border-slate-300 px-3 py-1.5 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Fecha compra *</label>
              <input
                type="date"
                required
                value={form.purchaseDate}
                onChange={(e) => setForm({ ...form, purchaseDate: e.target.value })}
                className="w-full rounded-md border border-slate-300 px-3 py-1.5 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Proveedor *</label>
              <input
                type="text"
                required
                list="suppliers-datalist"
                value={form.supplierName}
                onChange={(e) => setForm({ ...form, supplierName: e.target.value })}
                placeholder="Nombre proveedor"
                className="w-full rounded-md border border-slate-300 px-3 py-1.5 text-sm"
              />
              <datalist id="suppliers-datalist">
                {db.suppliers.map((s) => (
                  <option key={s.id} value={s.name} />
                ))}
              </datalist>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Artículo *</label>
              <input
                type="text"
                required
                list="products-datalist"
                value={form.articleName}
                onChange={(e) => setForm({ ...form, articleName: e.target.value })}
                placeholder="Ej. Carne picada vacuno"
                className="w-full rounded-md border border-slate-300 px-3 py-1.5 text-sm"
              />
              <datalist id="products-datalist">
                {db.products.map((p) => (
                  <option key={p.id} value={p.name} />
                ))}
              </datalist>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Código artículo</label>
              <input
                type="text"
                value={form.articleCode}
                onChange={(e) => setForm({ ...form, articleCode: e.target.value })}
                placeholder="CAR-001"
                className="w-full rounded-md border border-slate-300 px-3 py-1.5 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Familia / Categoría</label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={form.family}
                  onChange={(e) => setForm({ ...form, family: e.target.value })}
                  placeholder="Familia"
                  className="w-1/2 rounded-md border border-slate-300 px-2.5 py-1.5 text-sm"
                />
                <input
                  type="text"
                  value={form.category}
                  onChange={(e) => setForm({ ...form, category: e.target.value })}
                  placeholder="Categoría"
                  className="w-1/2 rounded-md border border-slate-300 px-2.5 py-1.5 text-sm"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Cantidad recibida y Unidad *</label>
              <div className="flex gap-2">
                <input
                  type="number"
                  step="0.001"
                  min="0.001"
                  required
                  value={form.receivedQuantity}
                  onChange={(e) => setForm({ ...form, receivedQuantity: e.target.value })}
                  placeholder="25"
                  className="w-2/3 rounded-md border border-slate-300 px-3 py-1.5 text-sm font-mono"
                />
                <select
                  value={form.unit}
                  onChange={(e) => setForm({ ...form, unit: e.target.value })}
                  className="w-1/3 rounded-md border border-slate-300 px-2 py-1.5 text-sm"
                >
                  <option value="kg">kg</option>
                  <option value="g">g</option>
                  <option value="L">L</option>
                  <option value="ml">ml</option>
                  <option value="ud">ud</option>
                </select>
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Precio bruto (€/ud) · Dto% · IVA%</label>
              <div className="flex gap-1.5">
                <input
                  type="number"
                  step="0.0001"
                  min="0"
                  required
                  value={form.grossUnitPrice}
                  onChange={(e) => setForm({ ...form, grossUnitPrice: e.target.value })}
                  placeholder="€"
                  className="w-1/2 rounded-md border border-slate-300 px-2.5 py-1.5 text-sm font-mono"
                />
                <input
                  type="number"
                  step="0.1"
                  min="0"
                  max="100"
                  value={form.discountPct}
                  onChange={(e) => setForm({ ...form, discountPct: e.target.value })}
                  placeholder="Dto%"
                  className="w-1/4 rounded-md border border-slate-300 px-2 py-1.5 text-sm font-mono"
                />
                <input
                  type="number"
                  step="0.1"
                  min="0"
                  value={form.vatRate}
                  onChange={(e) => setForm({ ...form, vatRate: e.target.value })}
                  placeholder="IVA%"
                  className="w-1/4 rounded-md border border-slate-300 px-2 py-1.5 text-sm font-mono"
                />
              </div>
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setShowAddForm(false)}
              className="rounded-md border border-slate-200 px-4 py-1.5 text-sm text-slate-600 hover:bg-slate-50"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="rounded-md bg-[#002D62] px-4 py-1.5 text-sm font-medium text-white hover:bg-blue-900"
            >
              Guardar compra
            </button>
          </div>
        </form>
      )}

      {db.purchases.length === 0 ? (
        <EmptyState
          title="Sin pedidos cerrados aún (Modo Preapertura)"
          description="Mientras preparas la apertura, gestiona tus proveedores con sus precios y frecuencia mensual en el módulo Proveedores y Ficha. Cuando empieces a emitir pedidos reales, regístralos aquí."
          actionLabel="Ir a Proveedores y Tarifas"
          onAction={() => onNavigate('suppliers')}
          secondaryLabel="Registrar pedido manual"
          onSecondaryAction={() => setShowAddForm(true)}
        />
      ) : (
        <>
          {/* Filters */}
          <div className="rounded-lg border border-slate-200 bg-white p-4 flex flex-wrap items-center gap-3">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="h-4 w-4 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar por artículo, código, factura o proveedor..."
                className="w-full rounded-md border border-slate-200 pl-9 pr-3 py-1.5 text-sm"
              />
            </div>
            <select
              value={supplierFilter}
              onChange={(e) => setSupplierFilter(e.target.value)}
              className="rounded-md border border-slate-200 px-3 py-1.5 text-sm"
            >
              <option value="all">Todos los proveedores</option>
              {suppliersList.map((s) => (
                <option key={s} value={s}>{s}</option>
              ))}
            </select>
            <select
              value={familyFilter}
              onChange={(e) => setFamilyFilter(e.target.value)}
              className="rounded-md border border-slate-200 px-3 py-1.5 text-sm"
            >
              <option value="all">Todas las familias</option>
              {familiesList.map((f) => (
                <option key={f} value={f}>{f}</option>
              ))}
            </select>
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="rounded-md border border-slate-200 px-3 py-1.5 text-sm"
            >
              <option value="all">Todas las categorías</option>
              {categoriesList.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
            <input
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              className="rounded-md border border-slate-200 px-2.5 py-1.5 text-sm"
              aria-label="Desde fecha"
            />
            <input
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              className="rounded-md border border-slate-200 px-2.5 py-1.5 text-sm"
              aria-label="Hasta fecha"
            />
          </div>

          {/* KPI Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
            <div className="rounded-lg border border-slate-200 bg-white p-4">
              <div className="text-xs text-slate-500">Gasto neto acumulado</div>
              <div className="mt-1 text-2xl font-bold font-mono tabular-nums text-slate-900">
                {formatEUR(kpis.totalNet)}
              </div>
              <div className="mt-1 text-xs text-slate-500 font-mono tabular-nums">
                Bruto c/IVA: {formatEUR(kpis.totalGross)}
              </div>
            </div>
            <div className="rounded-lg border border-slate-200 bg-white p-4">
              <div className="text-xs text-slate-500">Líneas / Facturas</div>
              <div className="mt-1 text-2xl font-bold font-mono tabular-nums text-slate-900">
                {kpis.count}
              </div>
              <div className="mt-1 text-xs text-slate-500 font-mono tabular-nums">
                {kpis.uniqueInvoices} facturas únicas
              </div>
            </div>
            <div className="rounded-lg border border-slate-200 bg-white p-4">
              <div className="text-xs text-slate-500">Proveedores activos</div>
              <div className="mt-1 text-2xl font-bold font-mono tabular-nums text-slate-900">
                {kpis.uniqueSuppliers}
              </div>
              <div className="mt-1 text-xs text-slate-500">Con compras en rango</div>
            </div>
            <div className="rounded-lg border border-slate-200 bg-white p-4">
              <div className="text-xs text-slate-500">Valor medio por línea</div>
              <div className="mt-1 text-2xl font-bold font-mono tabular-nums text-slate-900">
                {formatEUR(kpis.avgPurchase)}
              </div>
              <div className="mt-1 text-xs text-slate-500">Base neta sin IVA</div>
            </div>
            <div className="rounded-lg border border-slate-200 bg-white p-4">
              <div className="text-xs text-slate-500">Concentración top proveedor</div>
              <div className="mt-1 text-2xl font-bold font-mono tabular-nums text-slate-900">
                {formatPct(kpis.concentrationPct)}
              </div>
              <div className="mt-1 text-xs text-slate-500">
                {kpis.concentrationPct >= db.businessConfig.alertThresholds.maxSupplierDependencyPct
                  ? 'Riesgo de dependencia'
                  : 'Distribución equilibrada'}
              </div>
            </div>
          </div>

          {/* Charts */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="rounded-lg border border-slate-200 bg-white p-5">
              <h3 className="text-sm font-semibold text-slate-900 mb-3">Evolución mensual de compras (neto €)</h3>
              <SimpleBarChart data={monthlySeries} primaryColor="#002D62" />
            </div>
            <div className="rounded-lg border border-slate-200 bg-white p-5">
              <h3 className="text-sm font-semibold text-slate-900 mb-3">Gasto por proveedor y categoría</h3>
              <SimpleBarChart data={supplierSeries} primaryColor="#CE1126" />
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="rounded-lg border border-slate-200 bg-white p-5">
              <h3 className="text-sm font-semibold text-slate-900 mb-3">Distribución por categoría</h3>
              <SimpleBarChart data={categorySeries} primaryColor="#1D4ED8" />
            </div>
            <div className="lg:col-span-2 rounded-lg border border-slate-200 bg-white p-5">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                <h3 className="text-sm font-semibold text-slate-900">
                  Evolución individual de precio neto unitario
                </h3>
                <select
                  value={activeArticle?.key || ''}
                  onChange={(e) => setSelectedArticleKey(e.target.value)}
                  className="rounded-md border border-slate-200 px-3 py-1 text-sm"
                >
                  {articleAnalysis.map((a) => (
                    <option key={a.key} value={a.key}>
                      {a.name} ({a.unit})
                    </option>
                  ))}
                </select>
              </div>
              {activeArticle ? (
                <SimpleLineChart data={activeArticle.history} strokeColor="#CE1126" />
              ) : (
                <div className="text-xs text-slate-500">Seleccione un artículo</div>
              )}
            </div>
          </div>

          {/* Weighted Average Analysis Table */}
          <div className="rounded-lg border border-slate-200 bg-white overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 border-b border-slate-200">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  Análisis de precios medios ponderados por artículo
                </h3>
                <p className="text-xs text-slate-500">
                  Precio medio ponderado = Gasto neto total / Cantidad total comprada en unidad base
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleExport('xlsx')}
                  className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  <Download className="h-3.5 w-3.5" />
                  Excel
                </button>
                <button
                  type="button"
                  onClick={() => handleExport('csv')}
                  className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  <Download className="h-3.5 w-3.5" />
                  CSV
                </button>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 text-xs text-slate-600 border-b border-slate-200">
                  <tr>
                    <th className="px-4 py-2.5 font-medium">Artículo</th>
                    <th className="px-4 py-2.5 font-medium text-right">Frecuencia</th>
                    <th className="px-4 py-2.5 font-medium text-right">Cant. media</th>
                    <th className="px-4 py-2.5 font-medium text-right">Gasto neto</th>
                    <th className="px-4 py-2.5 font-medium text-right">P. Mínimo</th>
                    <th className="px-4 py-2.5 font-medium text-right">P. Máximo</th>
                    <th className="px-4 py-2.5 font-medium text-right">P. Medio Ponderado</th>
                    <th className="px-4 py-2.5 font-medium text-right">Variación %</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {articleAnalysis.map((a) => (
                    <tr
                      key={a.key}
                      onClick={() => setSelectedArticleKey(a.key)}
                      className="hover:bg-slate-50 cursor-pointer"
                    >
                      <td className="px-4 py-2.5 font-medium text-slate-900">
                        {a.name}{' '}
                        <span className="text-xs font-normal text-slate-500">· {a.code || a.unit}</span>
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums">{a.count}</td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                        {a.avgQty} {a.unit}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums font-medium">
                        {formatEUR(a.totalNet)}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums">{formatEUR(a.minP)}</td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums">{formatEUR(a.maxP)}</td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums font-semibold text-[#002D62]">
                        {formatEUR(a.weightedAvg)}
                      </td>
                      <td
                        className={`px-4 py-2.5 text-right font-mono tabular-nums font-medium ${
                          a.varPct > 5 ? 'text-red-700' : a.varPct < 0 ? 'text-emerald-700' : 'text-slate-600'
                        }`}
                      >
                        {a.varPct > 0 ? `+${a.varPct.toFixed(1)}%` : `${a.varPct.toFixed(1)}%`}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Purchase Ledger Table */}
          <div className="rounded-lg border border-slate-200 bg-white overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900">Registro detallado de compras ({filtered.length})</h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 text-xs text-slate-600 border-b border-slate-200">
                  <tr>
                    <th className="px-4 py-2.5 font-medium">Fecha</th>
                    <th className="px-4 py-2.5 font-medium">Factura</th>
                    <th className="px-4 py-2.5 font-medium">Proveedor</th>
                    <th className="px-4 py-2.5 font-medium">Artículo</th>
                    <th className="px-4 py-2.5 font-medium text-right">Cantidad</th>
                    <th className="px-4 py-2.5 font-medium text-right">P. Neto</th>
                    <th className="px-4 py-2.5 font-medium text-right">Total Neto</th>
                    <th className="px-4 py-2.5 font-medium text-right">Acción</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filtered.slice(0, 100).map((p) => (
                    <tr key={p.id} className="hover:bg-slate-50">
                      <td className="px-4 py-2.5 font-mono tabular-nums text-xs text-slate-600">
                        {p.purchaseDate}
                      </td>
                      <td className="px-4 py-2.5 font-mono text-xs text-slate-700">
                        {p.invoiceNumber}
                        {p.isDuplicate && (
                          <span className="ml-1.5 text-red-700 font-sans font-semibold">· Duplicado</span>
                        )}
                      </td>
                      <td className="px-4 py-2.5 text-slate-800">{p.supplierName}</td>
                      <td className="px-4 py-2.5 text-slate-900 font-medium">
                        {p.articleName}
                        <div className="text-xs font-normal text-slate-500">
                          {p.family} · {p.category}
                        </div>
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                        {p.receivedQuantity} {p.unit}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                        {formatEUR(p.netUnitPrice)}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums font-medium">
                        {formatEUR(p.totalNetAmount)}
                      </td>
                      <td className="px-4 py-2.5 text-right">
                        <button
                          type="button"
                          onClick={() => setDeleteId(p.id)}
                          className="text-slate-400 hover:text-red-700 p-1"
                          title="Eliminar línea"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      <ConfirmDialog
        open={deleteId !== null}
        title="Eliminar registro de compra"
        message="Esta acción eliminará la factura/línea seleccionada y recalculará automáticamente los precios medios ponderados y escandallos vinculados."
        confirmLabel="Eliminar"
        onCancel={() => setDeleteId(null)}
        onConfirm={() => {
          if (deleteId) {
            onUpdateDb((prev) => ({
              ...prev,
              purchases: prev.purchases.filter((p) => p.id !== deleteId),
            }));
          }
          setDeleteId(null);
        }}
      />
    </div>
  );
}
