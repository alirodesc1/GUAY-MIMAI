import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  Building2,
  Calculator,
  CalendarCheck,
  GitMerge,
  Presentation,
  TrendingUp,
  Truck,
  UtensilsCrossed,
} from 'lucide-react';
import { GuayMimaiDatabase, NavSectionId, OperatingMode } from '../types/fb';
import {
  ComputedRecipeMetrics,
  ComputedSupplierMetrics,
  FinancialSummary,
  InventoryAnalysisItem,
  ProductPriceMetrics,
  SmartAlert,
  computeAbcAnalysis,
  computeMenuEngineering,
  computeScenarioProjection,
  formatEUR,
  formatPct,
  round2,
} from '../engine/calculations';
import { MenuEngineeringScatter, ParetoChart, SimpleBarChart } from '../components/Charts';
import { PresentationModal } from '../components/PresentationModal';
import { ChimiDocUploadPanel } from '../components/ChimiDocUploadPanel';

export function DashboardModule({
  db,
  operatingMode,
  recipeMetrics,
  priceMetrics,
  supplierMetrics,
  inventoryItems,
  financials,
  alerts,
  onUpdateDb,
  onNavigate,
}: {
  db: GuayMimaiDatabase;
  operatingMode: OperatingMode;
  recipeMetrics: Record<string, ComputedRecipeMetrics>;
  priceMetrics: Record<string, ProductPriceMetrics>;
  supplierMetrics: ComputedSupplierMetrics[];
  inventoryItems: InventoryAnalysisItem[];
  financials: FinancialSummary;
  alerts: SmartAlert[];
  onUpdateDb: (updater: (prev: GuayMimaiDatabase) => GuayMimaiDatabase) => void;
  onNavigate: (section: NavSectionId) => void;
}) {
  const [comparePeriod, setComparePeriod] = useState<'day' | 'week' | 'month' | 'year'>('month');
  const [catFilter, setCatFilter] = useState('all');
  const [tableScope, setTableScope] = useState<'chimis' | 'all'>('chimis');
  const [previewScenarioId, setPreviewScenarioId] = useState<'conservative' | 'realistic' | 'optimistic'>('realistic');
  const [showPresentation, setShowPresentation] = useState(false);

  const isPreOpening = operatingMode === 'pre_opening';

  const filteredPurchases = useMemo(
    () => db.purchases.filter((p) => catFilter === 'all' || p.category === catFilter),
    [db.purchases, catFilter],
  );

  const filteredSales = useMemo(
    () => db.salesRecords.filter((s) => catFilter === 'all' || s.category === catFilter),
    [db.salesRecords, catFilter],
  );

  const totalSpend = round2(filteredPurchases.reduce((s, p) => s + p.totalNetAmount, 0));
  const totalRevenue = round2(filteredSales.reduce((s, r) => s + r.netRevenue, 0));
  const totalTx = filteredSales.reduce((s, r) => s + r.quantity, 0);
  const invValue = round2(inventoryItems.reduce((s, i) => s + (i.inventoryValue || 0), 0));
  const wasteCost = round2(inventoryItems.reduce((s, i) => s + i.wasteCostWindow, 0));

  const plannedMonthlyPurchases = useMemo(
    () => round2(supplierMetrics.reduce((s, m) => s + (m.plannedMonthlyCostNet ?? 0), 0)),
    [supplierMetrics],
  );
  const plannedOrdersPerMonth = useMemo(
    () => round2(supplierMetrics.reduce((s, m) => s + (m.plannedOrdersPerMonth ?? 0), 0)),
    [supplierMetrics],
  );
  const startupExpensesCount = useMemo(
    () => db.expenses.filter((e) => e.costType === 'startup').length,
    [db.expenses],
  );

  const chimiMargins = useMemo(
    () =>
      db.menuItems
        .filter((m) => m.category === 'Chimis')
        .map((m) => ({ item: m, metrics: recipeMetrics[m.id] })),
    [db.menuItems, recipeMetrics],
  );

  const profitabilityRows = useMemo(
    () =>
      (tableScope === 'chimis' ? db.menuItems.filter((m) => m.category === 'Chimis') : db.menuItems).map(
        (m) => ({ item: m, metrics: recipeMetrics[m.id] }),
      ),
    [db.menuItems, recipeMetrics, tableScope],
  );

  const avgMenuMarginPct = useMemo(() => {
    const vals = Object.values(recipeMetrics)
      .map((r) => r.grossMarginPct)
      .filter((v): v is number => v !== null);
    return vals.length > 0 ? round2(vals.reduce((a, b) => a + b, 0) / vals.length) : null;
  }, [recipeMetrics]);

  const avgChimiFoodCostPct = useMemo(() => {
    const vals = chimiMargins
      .map((c) => c.metrics?.foodCostPct)
      .filter((v): v is number => v !== null && v !== undefined);
    return vals.length > 0 ? round2(vals.reduce((a, b) => a + b, 0) / vals.length) : null;
  }, [chimiMargins]);

  const scenarioProjections = useMemo(
    () =>
      db.forecastScenarios.map((sc) => ({
        scenario: sc,
        result: computeScenarioProjection(
          sc,
          db,
          recipeMetrics,
          priceMetrics,
          financials.fixedCostsTotal,
          financials.initialInvestmentTotal,
        ),
      })),
    [db, recipeMetrics, priceMetrics, financials.fixedCostsTotal, financials.initialInvestmentTotal],
  );

  const selectedSim =
    scenarioProjections.find((sp) => sp.scenario.id === previewScenarioId) ?? scenarioProjections[1];
  const anyScenarioConfigured = scenarioProjections.some((sp) => sp.result.isConfigured);

  const periodDelta = useMemo(() => {
    if (isPreOpening || (filteredSales.length === 0 && filteredPurchases.length === 0)) {
      return { revDelta: null, purDelta: null, label: 'Sin histórico comparativo' };
    }
    const today = new Date();
    const daysSpan = comparePeriod === 'day' ? 1 : comparePeriod === 'week' ? 7 : comparePeriod === 'month' ? 30 : 365;
    const curStart = new Date(today);
    curStart.setDate(today.getDate() - daysSpan);
    const prevStart = new Date(curStart);
    prevStart.setDate(curStart.getDate() - daysSpan);

    const curIso = curStart.toISOString().slice(0, 10);
    const prevIso = prevStart.toISOString().slice(0, 10);

    const curRev = filteredSales.filter((s) => s.date >= curIso).reduce((a, b) => a + b.netRevenue, 0);
    const prevRev = filteredSales
      .filter((s) => s.date >= prevIso && s.date < curIso)
      .reduce((a, b) => a + b.netRevenue, 0);
    const curPur = filteredPurchases.filter((p) => p.purchaseDate >= curIso).reduce((a, b) => a + b.totalNetAmount, 0);
    const prevPur = filteredPurchases
      .filter((p) => p.purchaseDate >= prevIso && p.purchaseDate < curIso)
      .reduce((a, b) => a + b.totalNetAmount, 0);

    return {
      revDelta: prevRev > 0 ? round2(((curRev - prevRev) / prevRev) * 100) : null,
      purDelta: prevPur > 0 ? round2(((curPur - prevPur) / prevPur) * 100) : null,
      label:
        comparePeriod === 'day'
          ? 'vs día anterior'
          : comparePeriod === 'week'
          ? 'vs semana anterior'
          : comparePeriod === 'month'
          ? 'vs mes anterior'
          : 'vs año anterior',
    };
  }, [isPreOpening, filteredSales, filteredPurchases, comparePeriod]);

  const monthlyRevVsPur = useMemo(() => {
    const months = new Set<string>();
    filteredSales.forEach((s) => months.add(s.date.slice(0, 7)));
    filteredPurchases.forEach((p) => months.add(p.purchaseDate.slice(0, 7)));
    return Array.from(months)
      .sort()
      .map((m) => ({
        label: m,
        value: round2(
          filteredSales.filter((s) => s.date.startsWith(m)).reduce((a, b) => a + b.netRevenue, 0),
        ),
        secondaryValue: round2(
          filteredPurchases
            .filter((p) => p.purchaseDate.startsWith(m))
            .reduce((a, b) => a + b.totalNetAmount, 0),
        ),
      }));
  }, [filteredSales, filteredPurchases]);

  const salesByCategory = useMemo(() => {
    const map = new Map<string, number>();
    filteredSales.forEach((s) => map.set(s.category, (map.get(s.category) ?? 0) + s.grossRevenue));
    return Array.from(map.entries()).map(([label, value]) => ({ label, value: round2(value) }));
  }, [filteredSales]);

  const staticMenuMarginBars = useMemo(
    () =>
      db.menuItems
        .filter((m) => (catFilter === 'all' || m.category === catFilter) && recipeMetrics[m.id]?.grossProfit !== null)
        .map((m) => ({
          label: m.name,
          value: recipeMetrics[m.id]?.grossProfit ?? 0,
          secondaryValue: recipeMetrics[m.id]?.recipeCost ?? 0,
        })),
    [db.menuItems, catFilter, recipeMetrics],
  );

  const supplierMonthlyPlanBars = useMemo(
    () =>
      supplierMetrics
        .filter((m): m is ComputedSupplierMetrics & { plannedMonthlyCostNet: number } => (m.plannedMonthlyCostNet ?? 0) > 0)
        .sort((a, b) => b.plannedMonthlyCostNet - a.plannedMonthlyCostNet)
        .slice(0, 8)
        .map((m) => ({
          label: m.supplierName,
          value: m.plannedMonthlyCostNet,
        })),
    [supplierMetrics],
  );

  const abcSnapshot = useMemo(
    () =>
      computeAbcAnalysis(
        filteredPurchases.map((p) => ({
          key: p.articleName,
          label: p.articleName,
          value: p.totalNetAmount,
        })),
        db.businessConfig.abcThresholds.aMaxPct,
        db.businessConfig.abcThresholds.bMaxPct,
      ),
    [filteredPurchases, db.businessConfig.abcThresholds],
  );

  const menuEngItems = useMemo(
    () =>
      computeMenuEngineering(
        db.menuItems,
        recipeMetrics,
        filteredSales,
        db.businessConfig.menuEngineeringPopularityFactor,
      ),
    [db.menuItems, recipeMetrics, filteredSales, db.businessConfig.menuEngineeringPopularityFactor],
  );

  const criticalAlerts = alerts.filter((a) => a.severity === 'critical' || a.kind === 'missing_data').slice(0, 4);

  const embeddedProcessNodes: {
    step: string;
    title: string;
    detail: string;
    metric: string;
    target: NavSectionId;
    lane: 'supply' | 'kitchen' | 'finance';
  }[] = [
    {
      step: '01',
      title: 'Proveedores y Tarifas',
      detail: 'Precios, pedido medio y frecuencia',
      metric: `${db.suppliers.length} prov. · ${formatEUR(plannedMonthlyPurchases)}/mes`,
      target: 'suppliers',
      lane: 'supply',
    },
    {
      step: '02',
      title: 'Calendario y Recepción',
      detail: 'Entregas semanales y control APPCC',
      metric: `${db.goodsReceipts.length} actas · ${plannedOrdersPerMonth} ent./mes`,
      target: 'receiving',
      lane: 'supply',
    },
    {
      step: '03',
      title: 'Artículos y Kraljic',
      detail: 'Stock base, PMP y criticidad',
      metric: `${db.products.length} artículos`,
      target: 'products',
      lane: 'supply',
    },
    {
      step: '04',
      title: 'Escandallos Chimis',
      detail: 'Gramajes, mermas y coste/ración',
      metric: `${db.menuItems.filter((m) => m.ingredients.length > 0).length}/${db.menuItems.length} desglosados`,
      target: 'escandallos',
      lane: 'kitchen',
    },
    {
      step: '05',
      title: 'Carta, PVP y Márgenes',
      detail: 'PVP, IVA, Food Cost % y margen €',
      metric: `FC Chimis ${formatPct(avgChimiFoodCostPct)}`,
      target: 'menu',
      lane: 'kitchen',
    },
    {
      step: '06',
      title: 'Gastos Apertura y P&L',
      detail: 'Inversión apertura y costes fijos',
      metric: formatEUR(financials.initialInvestmentTotal),
      target: 'financials',
      lane: 'finance',
    },
    {
      step: '07',
      title: 'Simulador 26d/mes',
      detail: 'Escenarios sin ventas reales',
      metric: selectedSim.result.isConfigured ? formatEUR(selectedSim.result.monthlyRevenue) : 'Configurar',
      target: 'forecasting',
      lane: 'finance',
    },
    {
      step: '08',
      title: 'Informes y Presentación',
      detail: 'Resumen ejecutivo y exportación',
      metric: `${alerts.length} alertas`,
      target: 'reports',
      lane: 'finance',
    },
  ];

  return (
    <div className="space-y-6">
      {/* Executive Header Strip */}
      <div className="rounded-lg border border-slate-200 bg-white p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2 text-xs font-semibold">
            <span className="text-[#CE1126]">
              {db.businessConfig.conceptSubtitle} · {db.businessConfig.location}
            </span>
            <span className="text-slate-300">|</span>
            <span className={isPreOpening ? 'text-[#002D62]' : 'text-emerald-700'}>
              {isPreOpening
                ? 'MODO PREAPERTURA · Proveedores, Chimis y Gastos de Apertura'
                : `MODO OPERATIVO · ${db.salesRecords.length} registros reales`}
            </span>
          </div>
          <h2 className="text-2xl font-bold text-slate-900 mt-0.5">
            Panel Ejecutivo — {db.businessConfig.brandName}
          </h2>
          <p className="text-xs text-slate-500 mt-1">
            {db.businessConfig.premisesSqm} m² · {db.businessConfig.workforceCount} empleados ·{' '}
            {db.businessConfig.operatingDaysPerMonth} días/mes · Alquiler {formatEUR(db.businessConfig.monthlyRent)} · Inversión apertura{' '}
            {formatEUR(financials.initialInvestmentTotal)}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!isPreOpening && (
            <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1">
              {([
                { id: 'day', label: 'Día' },
                { id: 'week', label: 'Semana' },
                { id: 'month', label: 'Mes' },
                { id: 'year', label: 'Año' },
              ] as const).map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setComparePeriod(p.id)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md ${
                    comparePeriod === p.id ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>
          )}
          <select
            value={catFilter}
            onChange={(e) => setCatFilter(e.target.value)}
            className="rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs"
          >
            <option value="all">Todas las categorías</option>
            <option value="Chimis">Chimis</option>
            <option value="Sides">Guarniciones</option>
            <option value="Beverages">Bebidas</option>
          </select>
          <button
            type="button"
            onClick={() => onNavigate('daily_summary')}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <CalendarCheck className="h-3.5 w-3.5 text-[#002D62]" />
            Resumen del Día
          </button>
          <button
            type="button"
            onClick={() => onNavigate('process_diagram')}
            className="inline-flex items-center gap-1.5 rounded-md bg-[#002D62] px-3.5 py-1.5 text-xs font-medium text-white hover:bg-blue-900"
          >
            <GitMerge className="h-3.5 w-3.5" />
            Diagrama de Procesos
          </button>
          {isPreOpening && (
            <button
              type="button"
              onClick={() => onNavigate('forecasting')}
              className="inline-flex items-center gap-1.5 rounded-md border border-[#002D62] bg-white px-3.5 py-1.5 text-xs font-semibold text-[#002D62] hover:bg-blue-50"
            >
              <Calculator className="h-3.5 w-3.5" />
              Simulador Preapertura
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowPresentation(true)}
            className="inline-flex items-center gap-1.5 rounded-md bg-[#CE1126] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-red-700"
          >
            <Presentation className="h-3.5 w-3.5" />
            Hacer Presentación
          </button>
        </div>
      </div>

      {/* Explicit Pre-Opening Separation Notice */}
      {isPreOpening && (
        <div className="rounded-lg border border-blue-200 bg-blue-50/70 px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs text-slate-700 space-y-0.5 max-w-4xl">
            <div className="font-semibold text-[#002D62]">
              Planificación Real de Preapertura (Proveedores, Chimis y Gastos de Apertura)
            </div>
            <p>
              No necesita subir facturas ni ventas todavía. Cargue sus <strong>proveedores con precios y frecuencia de reparto</strong>, ajuste el <strong>PVP y margen de sus chimis</strong> y registre todos los <strong>gastos de apertura y estructura fija</strong>. Las estimaciones de demanda se calculan aparte como <strong>Simulación</strong>.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => onNavigate('suppliers')}
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#002D62] hover:underline"
            >
              <Truck className="h-3.5 w-3.5" /> Proveedores
            </button>
            <button
              type="button"
              onClick={() => onNavigate('menu')}
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#002D62] hover:underline"
            >
              <UtensilsCrossed className="h-3.5 w-3.5" /> PVP y Márgenes
            </button>
            <button
              type="button"
              onClick={() => onNavigate('financials')}
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#CE1126] hover:underline"
            >
              <Building2 className="h-3.5 w-3.5" /> Gastos Apertura
            </button>
          </div>
        </div>
      )}

      {/* Primary KPI Grid — adapts cleanly between Pre-Opening & Operational Mode */}
      {isPreOpening ? (
        <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-4">
          <button
            type="button"
            onClick={() => onNavigate('suppliers')}
            className="rounded-lg border border-slate-200 bg-white p-4 text-left hover:border-[#002D62] transition-colors"
          >
            <div className="text-xs text-slate-500">Plan Compras Prov. / Mes</div>
            <div className="mt-1 text-xl font-bold font-mono tabular-nums text-[#002D62]">
              {formatEUR(plannedMonthlyPurchases > 0 ? plannedMonthlyPurchases : totalSpend)}
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5 font-mono tabular-nums">
              {db.suppliers.length} prov. · {plannedOrdersPerMonth} pedidos/mes
            </div>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('financials')}
            className="rounded-lg border border-slate-200 bg-white p-4 text-left hover:border-[#CE1126] transition-colors"
          >
            <div className="text-xs text-slate-500">Inversión y Gastos Apertura</div>
            <div className="mt-1 text-xl font-bold font-mono tabular-nums text-[#CE1126]">
              {formatEUR(financials.initialInvestmentTotal)}
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5">
              {startupExpensesCount} partidas en libro + desglose
            </div>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('menu')}
            className="rounded-lg border border-slate-200 bg-white p-4 text-left hover:border-[#002D62] transition-colors"
          >
            <div className="text-xs text-slate-500">Food Cost Medio Chimis</div>
            <div className="mt-1 text-xl font-bold font-mono tabular-nums text-[#002D62]">
              {formatPct(avgChimiFoodCostPct)}
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5">
              Margen medio carta: {formatPct(avgMenuMarginPct)}
            </div>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('financials')}
            className="rounded-lg border border-slate-200 bg-white p-4 text-left hover:border-[#002D62] transition-colors"
          >
            <div className="text-xs text-slate-500">Costes Fijos Mensuales</div>
            <div className="mt-1 text-xl font-bold font-mono tabular-nums text-slate-900">
              {formatEUR(financials.fixedCostsTotal)}
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5">
              {financials.missingCostFields.length} partidas por completar
            </div>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('forecasting')}
            className="rounded-lg border border-blue-200 bg-blue-50/40 p-4 text-left hover:border-[#002D62] transition-colors"
          >
            <div className="text-xs text-[#002D62] font-medium">
              Venta Mes ({selectedSim.scenario.label} · Simulación)
            </div>
            <div className="mt-1 text-xl font-bold font-mono tabular-nums text-[#002D62]">
              {selectedSim.result.isConfigured ? formatEUR(selectedSim.result.monthlyRevenue) : 'Sin configurar'}
            </div>
            <div className="text-[11px] text-slate-600 mt-0.5 font-mono tabular-nums">
              {selectedSim.result.isConfigured
                ? `${selectedSim.result.monthlyTransactions} clientes/mes (sim.)`
                : `${selectedSim.scenario.operatingDaysPerMonth} días/mes base`}
            </div>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('inventory')}
            className="rounded-lg border border-slate-200 bg-white p-4 text-left hover:border-[#002D62] transition-colors"
          >
            <div className="text-xs text-slate-500">Inventario Base / Mermas</div>
            <div className="mt-1 text-xl font-bold font-mono tabular-nums text-slate-900">
              {formatEUR(invValue)}
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5 font-mono tabular-nums">
              {db.products.length} artículos · Merma {formatEUR(wasteCost)}
            </div>
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-4">
          <div className="rounded-lg border border-slate-200 bg-white p-4">
            <div className="text-xs text-slate-500">Ingresos Netos Reales</div>
            <div className="mt-1 text-xl font-bold font-mono tabular-nums text-slate-900">
              {formatEUR(totalRevenue)}
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5">
              {periodDelta.revDelta !== null ? `${periodDelta.revDelta > 0 ? '+' : ''}${periodDelta.revDelta}% ${periodDelta.label}` : 'Primer período activo'}
            </div>
          </div>
          <div className="rounded-lg border border-slate-200 bg-white p-4">
            <div className="text-xs text-slate-500">Gasto Compras (Neto)</div>
            <div className="mt-1 text-xl font-bold font-mono tabular-nums text-slate-900">
              {formatEUR(totalSpend)}
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5">
              {db.purchases.length} líneas · {supplierMetrics.length} prov.
            </div>
          </div>
          <div className="rounded-lg border border-slate-200 bg-white p-4">
            <div className="text-xs text-slate-500">Food Cost Real / Carta</div>
            <div className="mt-1 text-xl font-bold font-mono tabular-nums text-[#002D62]">
              {financials.foodCostPct !== null ? formatPct(financials.foodCostPct) : 'N/D'}
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5">
              Margen medio carta: {formatPct(avgMenuMarginPct)}
            </div>
          </div>
          <div className="rounded-lg border border-slate-200 bg-white p-4">
            <div className="text-xs text-slate-500">Prime Cost</div>
            <div className="mt-1 text-xl font-bold font-mono tabular-nums text-slate-900">
              {formatEUR(financials.primeCost)}
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5">
              {financials.primeCostPct !== null ? `${financials.primeCostPct}% s/ venta` : 'Pendiente personal'}
            </div>
          </div>
          <div className="rounded-lg border border-slate-200 bg-white p-4">
            <div className="text-xs text-slate-500">Ticket Medio / Tx</div>
            <div className="mt-1 text-xl font-bold font-mono tabular-nums text-slate-900">
              {formatEUR(financials.averageTicketActual)}
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5 font-mono tabular-nums">
              {totalTx} uds. registradas
            </div>
          </div>
          <div className="rounded-lg border border-slate-200 bg-white p-4">
            <div className="text-xs text-slate-500">Inventario / Mermas</div>
            <div className="mt-1 text-xl font-bold font-mono tabular-nums text-slate-900">
              {formatEUR(invValue)}
            </div>
            <div className="text-[11px] text-amber-700 mt-0.5 font-mono tabular-nums">
              Mermas: {formatEUR(wasteCost)}
            </div>
          </div>
        </div>
      )}

      {/* Pre-Opening Scenarios Summary Strip */}
      {isPreOpening && (
        <div className="rounded-lg border border-slate-200 bg-white overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                Escenarios de Preapertura (Simulación — No representa demanda real)
              </h3>
              <p className="text-xs text-slate-500">
                Base fija de 26 días operativos/mes. El resto de supuestos permanecen en blanco hasta su configuración manual en Previsión de Ventas.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('forecasting')}
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#002D62] hover:underline"
            >
              Abrir simulador completo <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-slate-200">
            {scenarioProjections.map(({ scenario, result }) => {
              const selected = previewScenarioId === scenario.id;
              return (
                <button
                  key={scenario.id}
                  type="button"
                  onClick={() => setPreviewScenarioId(scenario.id)}
                  className={`p-4 text-left transition-colors ${
                    selected ? 'bg-blue-50/50' : 'bg-white hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-bold text-slate-900">
                      {scenario.label} <span className="text-xs font-normal text-[#002D62]">(Simulación)</span>
                    </span>
                    <span className="text-xs font-mono text-slate-500">
                      {scenario.operatingDaysPerMonth} días/mes
                    </span>
                  </div>
                  {result.isConfigured ? (
                    <div className="mt-3 grid grid-cols-2 gap-y-2 gap-x-4 text-xs">
                      <div>
                        <div className="text-slate-500">Clientes/día · Ticket</div>
                        <div className="font-mono font-semibold text-slate-900">
                          {scenario.customersPerDay} · {formatEUR(scenario.averageTicket)}
                        </div>
                      </div>
                      <div>
                        <div className="text-slate-500">Venta mensual sim.</div>
                        <div className="font-mono font-semibold text-[#002D62]">
                          {formatEUR(result.monthlyRevenue)}
                        </div>
                      </div>
                      <div>
                        <div className="text-slate-500">Food Cost / EBITDA sim.</div>
                        <div className="font-mono font-semibold text-slate-900">
                          {formatPct(result.effectiveFoodCostPct)} · {formatEUR(result.monthlyEbitda)}
                        </div>
                      </div>
                      <div>
                        <div className="text-slate-500">Break-even clientes/d</div>
                        <div className="font-mono font-semibold text-slate-900">
                          {result.breakEvenCustomersPerDay !== null ? `${result.breakEvenCustomersPerDay}/día` : '—'}
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="mt-3 text-xs text-slate-500">
                      Supuestos en blanco. Defina clientes diarios y ticket medio en Previsión de Ventas para simular este escenario.
                    </div>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Chimis Core Profitability Baseline */}
      <div className="rounded-lg border border-slate-200 bg-white overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              Rentabilidad Unitaria de Chimis Estrella (PVP, Food Cost y Margen)
            </h3>
            <p className="text-xs text-slate-500">
              Cifras unitarias conectadas al módulo de Carta y Escandallos. Cualquier cambio de PVP o precio de proveedor actualiza esta tabla automáticamente.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-1 rounded-md bg-slate-100 p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setTableScope('chimis')}
                className={`px-2.5 py-1 rounded font-medium ${
                  tableScope === 'chimis' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                }`}
              >
                Solo Chimis ({chimiMargins.length})
              </button>
              <button
                type="button"
                onClick={() => setTableScope('all')}
                className={`px-2.5 py-1 rounded font-medium ${
                  tableScope === 'all' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                }`}
              >
                Toda la Carta ({db.menuItems.length})
              </button>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('menu')}
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#CE1126] hover:underline"
            >
              Editar PVP y carta <ArrowRight className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onNavigate('escandallos')}
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#002D62] hover:underline"
            >
              Editar escandallos <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 text-xs text-slate-600 border-b border-slate-200">
              <tr>
                <th className="px-4 py-2 font-medium">Producto</th>
                <th className="px-4 py-2 font-medium text-right">Coste Receta</th>
                <th className="px-4 py-2 font-medium text-right">PVP Carta</th>
                <th className="px-4 py-2 font-medium text-right">Precio s/IVA</th>
                <th className="px-4 py-2 font-medium text-right">Food Cost %</th>
                <th className="px-4 py-2 font-medium text-right">Margen (€ / %)</th>
                <th className="px-4 py-2 font-medium">Diagrama Proceso</th>
                <th className="px-4 py-2 font-medium">Origen</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {profitabilityRows.map(({ item, metrics }) => {
                const stepCount = item.processSteps?.length ?? 0;
                return (
                  <tr key={item.id}>
                    <td className="px-4 py-2.5">
                      <div className="font-semibold text-slate-900">{item.name}</div>
                      {tableScope === 'all' && (
                        <div className="text-[11px] text-slate-500">{item.category}</div>
                      )}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                      {formatEUR(metrics?.recipeCost)}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                      {formatEUR(item.sellingPrice)}
                      {item.priceStatus === 'to_confirm' && (
                        <span className="ml-1 text-[11px] font-sans text-amber-700">(Por confirmar)</span>
                      )}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-600">
                      {formatEUR(metrics?.netSellingPrice ?? null)}
                    </td>
                    <td
                      className={`px-4 py-2.5 text-right font-mono tabular-nums font-semibold ${
                        (metrics?.foodCostPct || 0) > db.businessConfig.alertThresholds.maxFoodCostPct
                          ? 'text-[#CE1126]'
                          : 'text-emerald-700'
                      }`}
                    >
                      {formatPct(metrics?.foodCostPct)}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums font-semibold text-[#002D62]">
                      {formatEUR(metrics?.grossProfit)}
                      {metrics?.grossMarginPct !== null && metrics?.grossMarginPct !== undefined && (
                        <span className="ml-1 text-[11px] font-normal text-slate-500">
                          ({formatPct(metrics.grossMarginPct)})
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-2.5 text-xs">
                      <button
                        type="button"
                        onClick={() => onNavigate('process_diagram')}
                        className="font-medium text-[#002D62] hover:underline"
                      >
                        {stepCount > 0 ? `${stepCount} pasos →` : 'Colocar proceso →'}
                      </button>
                    </td>
                    <td className="px-4 py-2.5 text-xs text-slate-500">
                      {metrics?.costSource === 'dynamic_ingredients'
                        ? 'Ingredientes reales'
                        : 'Tabla / Escandallo base'}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <ChimiDocUploadPanel db={db} onUpdateDb={onUpdateDb} compact />
      </div>

      {/* Main Charts + Embedded Process Diagram Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {isPreOpening ? (
          <>
            <div className="rounded-lg border border-slate-200 bg-white p-5">
              <div className="flex items-center justify-between mb-3">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900">
                    Proyección Anual — {selectedSim.scenario.label} (Simulación)
                  </h3>
                  <p className="text-xs text-slate-500">
                    Ingresos simulados vs Food Cost simulado a 12 meses (26 días/mes).
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate('forecasting')}
                  className="text-xs font-medium text-[#002D62] hover:underline"
                >
                  Simular →
                </button>
              </div>
              {selectedSim.result.isConfigured ? (
                <SimpleBarChart
                  data={selectedSim.result.monthlyBreakdown.map((m) => ({
                    label: m.month,
                    value: m.revenue,
                    secondaryValue: m.foodCost,
                  }))}
                  primaryColor="#002D62"
                  secondaryColor="#CE1126"
                />
              ) : (
                <div className="h-52 flex flex-col items-center justify-center text-center border border-dashed border-slate-200 rounded-md p-6">
                  <TrendingUp className="h-6 w-6 text-slate-400 mb-2" />
                  <div className="text-sm font-medium text-slate-700">
                    {anyScenarioConfigured
                      ? `El escenario ${selectedSim.scenario.label} aún no tiene supuestos cargados`
                      : 'Escenarios de preapertura pendientes de configurar'}
                  </div>
                  <p className="text-xs text-slate-500 mt-1 max-w-sm">
                    Introduzca clientes/día y ticket medio en Previsión de Ventas para generar la proyección anual simulada.
                  </p>
                </div>
              )}
            </div>

            <div className="rounded-lg border border-slate-200 bg-white p-5">
              <div className="flex items-center justify-between mb-3">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900">
                    Economía Unitaria de Carta: Margen vs Coste (€)
                  </h3>
                  <p className="text-xs text-slate-500">
                    Comparativa técnica de escandallos (azul: margen bruto, rojo: coste receta).
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate('menu')}
                  className="text-xs font-medium text-[#002D62] hover:underline"
                >
                  Ver carta →
                </button>
              </div>
              <SimpleBarChart
                data={staticMenuMarginBars}
                primaryColor="#002D62"
                secondaryColor="#CE1126"
                emptyText="Complete PVP y coste de receta en Carta/Escandallos para comparar márgenes unitarios"
              />
            </div>

            <div className="rounded-lg border border-slate-200 bg-white p-5">
              <div className="flex items-center justify-between mb-3">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900">
                    {db.purchases.length > 0
                      ? 'Curva ABC / Pareto de Compras Reales'
                      : 'Plan Mensual de Compras por Proveedor (€/mes)'}
                  </h3>
                  <p className="text-xs text-slate-500">
                    {db.purchases.length > 0
                      ? 'Concentración de gasto por artículo según órdenes registradas.'
                      : 'Calculado con pedido medio × frecuencia mensual configurada en cada proveedor.'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate(db.purchases.length > 0 ? 'abc' : 'suppliers')}
                  className="text-xs font-medium text-[#002D62] hover:underline"
                >
                  {db.purchases.length > 0 ? 'Ver ABC →' : 'Configurar proveedores →'}
                </button>
              </div>
              {db.purchases.length > 0 ? (
                <ParetoChart items={abcSnapshot} />
              ) : (
                <SimpleBarChart
                  data={supplierMonthlyPlanBars}
                  primaryColor="#002D62"
                  emptyText="Registre sus proveedores con pedido estimado y frecuencia mensual para visualizar el presupuesto por proveedor."
                />
              )}
            </div>

            {/* Embedded Interactive Process Diagram directly on Executive Dashboard */}
            <div className="rounded-lg border border-slate-200 bg-white p-5 flex flex-col justify-between">
              <div className="flex items-center justify-between mb-3">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-1.5">
                    <GitMerge className="h-4 w-4 text-[#CE1126]" />
                    Diagrama de Procesos F&B — GUAY MIMAI
                  </h3>
                  <p className="text-xs text-slate-500">
                    Flujo completo desde proveedores hasta rentabilidad de apertura. Haga clic en cualquier paso para ir al módulo.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate('process_diagram')}
                  className="text-xs font-semibold text-[#002D62] hover:underline shrink-0"
                >
                  Ver diagrama completo →
                </button>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                {embeddedProcessNodes.map((node) => (
                  <button
                    key={node.step}
                    type="button"
                    onClick={() => onNavigate(node.target)}
                    className="rounded-md border border-slate-200 bg-slate-50/70 hover:bg-blue-50/60 hover:border-[#002D62] p-2.5 text-left transition-colors flex flex-col justify-between"
                  >
                    <div>
                      <div className="flex items-center justify-between text-[10px] font-bold">
                        <span className="text-[#CE1126]">PASO {node.step}</span>
                        <span className="text-slate-400">→</span>
                      </div>
                      <div className="text-xs font-bold text-slate-900 mt-0.5 leading-tight">
                        {node.title}
                      </div>
                      <div className="text-[10px] text-slate-500 mt-0.5 leading-snug">
                        {node.detail}
                      </div>
                    </div>
                    <div className="mt-2 pt-1.5 border-t border-slate-200 text-[10px] font-mono font-semibold text-[#002D62] truncate">
                      {node.metric}
                    </div>
                  </button>
                ))}
              </div>
            </div>
          </>
        ) : (
          <>
            <div className="rounded-lg border border-slate-200 bg-white p-5">
              <h3 className="text-sm font-semibold text-slate-900 mb-3">
                Evolución mensual real: Ingresos netos vs Compras
              </h3>
              <SimpleBarChart
                data={monthlyRevVsPur}
                primaryColor="#002D62"
                secondaryColor="#CE1126"
                emptyText="Registre ventas y compras reales para visualizar la evolución comparada"
              />
            </div>

            <div className="rounded-lg border border-slate-200 bg-white p-5">
              <h3 className="text-sm font-semibold text-slate-900 mb-3">
                Distribución real de ventas por categoría (€)
              </h3>
              <SimpleBarChart
                data={salesByCategory}
                primaryColor="#1D4ED8"
                emptyText="Registre ventas para ver el mix por categoría"
              />
            </div>

            <div className="rounded-lg border border-slate-200 bg-white p-5">
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-sm font-semibold text-slate-900">Curva ABC / Pareto de Compras</h3>
                <button
                  type="button"
                  onClick={() => onNavigate('abc')}
                  className="text-xs font-medium text-[#002D62] hover:underline"
                >
                  Ver detalle →
                </button>
              </div>
              <ParetoChart items={abcSnapshot} />
            </div>

            <div className="rounded-lg border border-slate-200 bg-white p-5">
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-sm font-semibold text-slate-900">Matriz de Ingeniería de Menú (Datos Reales)</h3>
                <button
                  type="button"
                  onClick={() => onNavigate('menu_engineering')}
                  className="text-xs font-medium text-[#002D62] hover:underline"
                >
                  Ver matriz →
                </button>
              </div>
              <MenuEngineeringScatter items={menuEngItems} />
            </div>
          </>
        )}
      </div>

      {/* Priority Alerts & Missing Data Checklist */}
      <div className="rounded-lg border border-slate-200 bg-white p-5 space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold text-slate-900">
            Alertas prioritarias y brechas de datos ({alerts.length} activas)
          </h3>
          <button
            type="button"
            onClick={() => onNavigate('alerts')}
            className="text-xs font-semibold text-[#002D62] hover:underline"
          >
            Ver todas las alertas →
          </button>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {criticalAlerts.map((a) => (
            <div key={a.id} className="rounded-md border border-slate-200 p-3.5 text-xs space-y-1">
              <div className="flex items-center justify-between">
                <span
                  className={`font-semibold ${
                    a.severity === 'critical'
                      ? 'text-[#CE1126]'
                      : a.severity === 'warning'
                      ? 'text-amber-700'
                      : 'text-[#002D62]'
                  }`}
                >
                  {a.kind === 'confirmed_problem'
                    ? 'Problema confirmado'
                    : a.kind === 'potential_risk'
                    ? 'Riesgo potencial'
                    : 'Dato faltante'}
                </span>
                <span className="font-mono text-slate-600">{a.impactText}</span>
              </div>
              <div className="font-semibold text-sm text-slate-900">{a.title}</div>
              <p className="text-slate-600">{a.recommendedAction}</p>
            </div>
          ))}
        </div>
      </div>

      <PresentationModal
        open={showPresentation}
        onClose={() => setShowPresentation(false)}
        db={db}
        operatingMode={operatingMode}
        recipeMetrics={recipeMetrics}
        priceMetrics={priceMetrics}
        supplierMetrics={supplierMetrics}
        inventoryItems={inventoryItems}
        financials={financials}
        alerts={alerts}
        periodLabel={new Date().toISOString().slice(0, 7)}
      />
    </div>
  );
}
