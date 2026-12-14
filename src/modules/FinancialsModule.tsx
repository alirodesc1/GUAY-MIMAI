import React, { useMemo, useState } from 'react';
import { Building2, Download, Plus, Trash2 } from 'lucide-react';
import {
  ExpenseRecord,
  FinancialConfig,
  GuayMimaiDatabase,
  NavSectionId,
  TaxTreatment,
} from '../types/fb';
import {
  ComputedRecipeMetrics,
  ComputedSupplierMetrics,
  FinancialSummary,
  formatEUR,
  formatPct,
  round2,
} from '../engine/calculations';
import { exportRowsToExcel } from '../utils/exporters';
import { OpeningPdfUploadPanel } from '../components/OpeningPdfUploadPanel';

const CATEGORY_LABELS: Record<ExpenseRecord['category'], string> = {
  business_transfer: 'Traspaso del local',
  equipment: 'Maquinaria y equipamiento (plancha, freidora, frío)',
  renovation: 'Obra, reforma y adecuación',
  furniture: 'Mobiliario, barra y terraza',
  licenses: 'Licencias, tasas y proyecto técnico',
  initial_inventory: 'Stock inicial de apertura',
  deposit_legal: 'Fianza, notaría, gestoría y constitución',
  other_startup: 'Otros gastos de apertura (rotulación, menaje, uniformes)',
  rent: 'Alquiler mensual local',
  personnel: 'Personal / Nóminas y SS',
  utilities: 'Suministros (luz, agua, gas, internet)',
  insurance: 'Seguros (RC y local)',
  software: 'Software / TPV / Gestión',
  marketing: 'Marketing y lanzamiento',
  maintenance: 'Mantenimiento y extracción',
  packaging: 'Packaging / Takeaway (variable)',
  other_variable: 'Otros costes variables',
  other_operating: 'Otros costes fijos operativos',
};

const STARTUP_CATEGORIES: ExpenseRecord['category'][] = [
  'business_transfer',
  'equipment',
  'renovation',
  'furniture',
  'licenses',
  'initial_inventory',
  'deposit_legal',
  'other_startup',
];

const STARTUP_PRESETS: { label: string; category: ExpenseRecord['category']; desc: string }[] = [
  { label: '+ Licencia apertura / obra', category: 'licenses', desc: 'Tasas municipales, proyecto técnico y licencia de actividad' },
  { label: '+ Reforma / Extracción', category: 'renovation', desc: 'Adecuación local 50 m², electricidad, fontanería y salida humos' },
  { label: '+ Plancha / Freidora / Frío', category: 'equipment', desc: 'Equipamiento de cocina y línea de frío' },
  { label: '+ Fianza y gestoría', category: 'deposit_legal', desc: 'Fianza arrendamiento, notaría y alta actividad' },
  { label: '+ Cartelería y menaje', category: 'other_startup', desc: 'Rótulo exterior, uniformes equipo y menaje de servicio' },
];

export function FinancialsModule({
  db,
  financials,
  supplierMetrics = [],
  recipeMetrics = {},
  onUpdateDb,
  onNavigate,
}: {
  db: GuayMimaiDatabase;
  financials: FinancialSummary;
  supplierMetrics?: ComputedSupplierMetrics[];
  recipeMetrics?: Record<string, ComputedRecipeMetrics>;
  onUpdateDb: (updater: (prev: GuayMimaiDatabase) => GuayMimaiDatabase) => void;
  onNavigate?: (section: NavSectionId) => void;
}) {
  const [viewPeriod, setViewPeriod] = useState<'monthly' | 'annual'>('monthly');
  const [ledgerFilter, setLedgerFilter] = useState<'all' | 'startup' | 'fixed' | 'variable'>('all');
  const [expForm, setExpForm] = useState({
    date: new Date().toISOString().slice(0, 10),
    category: 'licenses' as ExpenseRecord['category'],
    costType: 'startup' as ExpenseRecord['costType'],
    description: '',
    amount: '',
    vatIncluded: false,
    vatRate: '21',
  });

  const mult = viewPeriod === 'annual' ? 12 : 1;

  const startupLedgerExpenses = useMemo(
    () => db.expenses.filter((e) => e.costType === 'startup'),
    [db.expenses],
  );
  const startupLedgerTotal = useMemo(
    () =>
      round2(
        startupLedgerExpenses
          .filter((e) => !e.syncedToBudget)
          .reduce(
            (s, e) => s + (e.vatIncluded && e.vatRate > 0 ? e.amount / (1 + e.vatRate / 100) : e.amount),
            0,
          ),
      ),
    [startupLedgerExpenses],
  );
  const breakdownSubtotal = useMemo(() => {
    const inv = db.financialConfig.initialInvestmentBreakdown;
    return round2(
      (inv.businessTransfer || 0) +
        (inv.equipment || 0) +
        (inv.furniture || 0) +
        (inv.renovation || 0) +
        (inv.licenses || 0) +
        (inv.initialInventory || 0) +
        (inv.otherStartup || 0),
    );
  }, [db.financialConfig.initialInvestmentBreakdown]);

  const plannedSupplierMonthly = useMemo(
    () => round2(supplierMetrics.reduce((s, m) => s + (m.plannedMonthlyCostNet ?? 0), 0)),
    [supplierMetrics],
  );
  const plannedSupplierOrders = useMemo(
    () => round2(supplierMetrics.reduce((s, m) => s + (m.plannedOrdersPerMonth ?? 0), 0)),
    [supplierMetrics],
  );

  const filteredExpenses = useMemo(
    () => db.expenses.filter((e) => ledgerFilter === 'all' || e.costType === ledgerFilter),
    [db.expenses, ledgerFilter],
  );

  const updateFixedBudget = (
    key: keyof GuayMimaiDatabase['financialConfig']['monthlyBudgetFixed'],
    val: string,
  ) => {
    const num = val === '' ? null : Number(val);
    onUpdateDb((prev) => ({
      ...prev,
      businessConfig:
        key === 'rent' && num !== null
          ? { ...prev.businessConfig, monthlyRent: num }
          : prev.businessConfig,
      financialConfig: {
        ...prev.financialConfig,
        monthlyBudgetFixed: {
          ...prev.financialConfig.monthlyBudgetFixed,
          [key]: num,
        },
      },
    }));
  };

  const updateInvestment = (
    key: keyof GuayMimaiDatabase['financialConfig']['initialInvestmentBreakdown'],
    val: string,
  ) => {
    const num = val === '' ? null : Number(val);
    onUpdateDb((prev) => ({
      ...prev,
      financialConfig: {
        ...prev.financialConfig,
        initialInvestmentBreakdown: {
          ...prev.financialConfig.initialInvestmentBreakdown,
          [key]: num,
        },
      },
    }));
  };

  const handleAddExpense = (e: React.FormEvent) => {
    e.preventDefault();
    const amount = Number(expForm.amount);
    if (!expForm.description.trim() || !(amount > 0)) return;
    const rec: ExpenseRecord = {
      id: `exp-${Date.now()}`,
      date: expForm.date,
      category: expForm.category,
      costType: expForm.costType,
      description: expForm.description.trim(),
      amount,
      vatIncluded: expForm.vatIncluded,
      vatRate: Number(expForm.vatRate) || 0,
      recurringMonthly: expForm.costType === 'fixed',
    };
    onUpdateDb((prev) => ({ ...prev, expenses: [rec, ...prev.expenses] }));
    setExpForm((f) => ({ ...f, description: '', amount: '' }));
  };

  const fin = db.financialConfig;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900">
            Gastos de Apertura, Costes Fijos y Control Financiero
          </h2>
          <p className="text-sm text-slate-600">
            Inversión completa de apertura (CAPEX), presupuestos de proveedores, estructura fija mensual, punto de equilibrio y P&L.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1">
            <button
              type="button"
              onClick={() => setViewPeriod('monthly')}
              className={`px-3 py-1 text-xs font-medium rounded-md ${
                viewPeriod === 'monthly' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
              }`}
            >
              Mensual
            </button>
            <button
              type="button"
              onClick={() => setViewPeriod('annual')}
              className={`px-3 py-1 text-xs font-medium rounded-md ${
                viewPeriod === 'annual' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
              }`}
            >
              Anual (x12)
            </button>
          </div>
          <button
            type="button"
            onClick={() =>
              exportRowsToExcel(
                [
                  {
                    sheetName: 'Resumen_Financiero',
                    rows: [
                      { Concepto: 'Inversión y Gastos de Apertura Totales', Importe_EUR: financials.initialInvestmentTotal },
                      { Concepto: 'Desglose Base Apertura (CAPEX)', Importe_EUR: breakdownSubtotal },
                      { Concepto: 'Partidas Adicionales Libro de Apertura', Importe_EUR: startupLedgerTotal },
                      { Concepto: 'Plan Compras Proveedores / Mes', Importe_EUR: plannedSupplierMonthly },
                      { Concepto: 'Costes Fijos Mensuales', Importe_EUR: round2(financials.fixedCostsTotal * mult) },
                      { Concepto: 'Otros Costes Variables', Importe_EUR: round2(financials.actualPackagingAndOtherVar * mult) },
                      { Concepto: 'Ventas Netas Registradas', Importe_EUR: round2(financials.netSalesActual * mult) },
                      { Concepto: 'EBITDA', Importe_EUR: round2(financials.ebitda * mult) },
                      { Concepto: 'Punto de Equilibrio Mensual', Importe_EUR: financials.breakEvenSalesMonthly ?? 'N/D' },
                    ],
                  },
                  {
                    sheetName: 'Libro_Gastos_Apertura_Op',
                    rows: db.expenses.map((ex) => ({
                      Fecha: ex.date,
                      Tipo: ex.costType === 'startup' ? 'Apertura' : ex.costType === 'fixed' ? 'Fijo' : 'Variable',
                      Categoria: CATEGORY_LABELS[ex.category] ?? ex.category,
                      Concepto: ex.description,
                      Importe_EUR: ex.amount,
                      IVA_Pct: ex.vatRate,
                    })),
                  },
                ],
                `guay_mimai_gastos_apertura_finanzas_${viewPeriod}.xlsx`,
              )
            }
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3.5 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            <Download className="h-4 w-4" />
            Exportar Excel
          </button>
        </div>
      </div>

      {/* Tax Treatment Banner */}
      <div className="rounded-lg border border-slate-200 bg-white p-4 flex flex-wrap items-center justify-between gap-4">
        <div className="text-xs text-slate-700">
          <span className="font-semibold text-[#002D62]">Tratamiento fiscal / IVA: </span>
          {financials.taxTreatmentNote}
        </div>
        <div className="flex flex-wrap items-center gap-3 text-xs">
          <select
            value={db.businessConfig.taxTreatment}
            onChange={(e) =>
              onUpdateDb((prev) => ({
                ...prev,
                businessConfig: {
                  ...prev.businessConfig,
                  taxTreatment: e.target.value as TaxTreatment,
                },
              }))
            }
            className="rounded border border-slate-300 px-2.5 py-1 text-xs"
          >
            <option value="vat_inclusive">Precios con IVA incluido</option>
            <option value="vat_exclusive">Importes sin IVA (base imponible)</option>
          </select>
          <label className="flex items-center gap-1">
            IVA Comida %:
            <input
              type="number"
              value={db.businessConfig.foodVatRate}
              onChange={(e) =>
                onUpdateDb((prev) => ({
                  ...prev,
                  businessConfig: { ...prev.businessConfig, foodVatRate: Number(e.target.value) || 0 },
                }))
              }
              className="w-12 rounded border border-slate-300 px-1.5 py-0.5 text-right font-mono"
            />
          </label>
          <label className="flex items-center gap-1">
            IVA Bebida %:
            <input
              type="number"
              value={db.businessConfig.beverageVatRate}
              onChange={(e) =>
                onUpdateDb((prev) => ({
                  ...prev,
                  businessConfig: { ...prev.businessConfig, beverageVatRate: Number(e.target.value) || 0 },
                }))
              }
              className="w-12 rounded border border-slate-300 px-1.5 py-0.5 text-right font-mono"
            />
          </label>
        </div>
      </div>

      {/* Key Financial Indicators — tailored for Opening Expenses + Monthly Structure */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        <div className="rounded-lg border border-red-200 bg-red-50/30 p-4">
          <div className="text-xs text-[#CE1126] font-semibold">Total Gastos e Inversión Apertura</div>
          <div className="mt-1 text-xl font-bold font-mono tabular-nums text-slate-900">
            {formatEUR(financials.initialInvestmentTotal)}
          </div>
          <div className="text-xs text-slate-600 font-mono tabular-nums mt-0.5">
            CAPEX: {formatEUR(breakdownSubtotal)}
            {startupLedgerTotal > 0 ? ` + Extra: ${formatEUR(startupLedgerTotal)}` : ' (según PDF)'}
          </div>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <div className="text-xs text-slate-500">Plan Compras Proveedores / Mes</div>
          <div className="mt-1 text-xl font-bold font-mono tabular-nums text-[#002D62]">
            {formatEUR(plannedSupplierMonthly * mult)}
          </div>
          <div className="text-xs text-slate-500 font-mono tabular-nums mt-0.5">
            {plannedSupplierOrders} pedidos/mes en {supplierMetrics.length} prov.
          </div>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <div className="text-xs text-slate-500">Costes Fijos ({viewPeriod === 'annual' ? 'Anual' : 'Mensual'})</div>
          <div className="mt-1 text-xl font-bold font-mono tabular-nums text-slate-900">
            {formatEUR(financials.fixedCostsTotal * mult)}
          </div>
          <div className="text-xs text-slate-500 mt-0.5">
            Alquiler + Personal (según PDF)
          </div>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <div className="text-xs text-slate-500">Punto de Equilibrio / mes</div>
          <div className="mt-1 text-xl font-bold font-mono tabular-nums text-slate-900">
            {formatEUR(financials.breakEvenSalesMonthly)}
          </div>
          <div className="text-xs text-slate-500 font-mono tabular-nums mt-0.5">
            {financials.breakEvenTransactionsMonthly !== null
              ? `${financials.breakEvenTransactionsMonthly} tickets/mes`
              : 'Ver simulador 26d/mes'}
          </div>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <div className="text-xs text-slate-500">Recuperación Inversión</div>
          <div className="mt-1 text-xl font-bold font-mono tabular-nums text-slate-900">
            {financials.paybackMonths !== null ? `${financials.paybackMonths} meses` : '—'}
          </div>
          <div className="text-xs text-slate-500 font-mono tabular-nums mt-0.5">
            Ref. proyecto: {formatEUR(db.businessConfig.estimatedInitialInvestment)}
          </div>
        </div>
      </div>

      {/* Opening & Fixed Pre-Opening PDF Upload + 3 Sales Scenarios Generator */}
      <OpeningPdfUploadPanel
        db={db}
        recipeMetrics={recipeMetrics}
        financials={financials}
        onUpdateDb={onUpdateDb}
        onNavigate={onNavigate}
      />

      {/* Opening Expenses Breakdown + Monthly Fixed Structure (strictly PDF-backed fields) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="rounded-lg border border-slate-200 bg-white p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-1.5">
                <Building2 className="h-4 w-4 text-[#CE1126]" />
                Desglose Base de Gastos de Apertura (CAPEX)
              </h3>
              <p className="text-xs text-slate-500">
                Partidas de inversión inicial extraídas del PDF de apertura (se muestran únicamente los conceptos con importe en el documento).
              </p>
            </div>
            <span className="text-xs font-mono font-semibold text-[#002D62]">
              CAPEX: {formatEUR(financials.initialInvestmentTotal)}
            </span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            {[
              { key: 'businessTransfer', label: 'Traspaso del local' },
              { key: 'equipment', label: 'Maquinaria, equipamiento y tecnología (TPV, WiFi, web)' },
              { key: 'furniture', label: 'Mobiliario, mostrador y cartelería' },
              { key: 'renovation', label: 'Obra, reforma, iluminación y fachada' },
              { key: 'licenses', label: 'Licencias, cambio de actividad y sociedad' },
              {
                key: 'otherStartup',
                label: 'Otros gastos apertura (publicidad, formación, uniformes, limpieza, seguridad)',
              },
            ].map((item) => (
              <div key={item.key}>
                <label className="block text-slate-600 mb-1">{item.label}</label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  placeholder="0.00"
                  value={
                    fin.initialInvestmentBreakdown[
                      item.key as keyof typeof fin.initialInvestmentBreakdown
                    ] ?? ''
                  }
                  onChange={(e) =>
                    updateInvestment(
                      item.key as keyof typeof fin.initialInvestmentBreakdown,
                      e.target.value,
                    )
                  }
                  className="w-full rounded border border-slate-300 px-2.5 py-1.5 text-sm font-mono"
                />
              </div>
            ))}
            <div className="sm:col-span-2 rounded-md bg-slate-50 border border-slate-200 p-3 flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-[11px] text-slate-500">
                  Total CAPEX de apertura (sin stock inicial por estar en € - en el PDF)
                </div>
                <div className="text-sm font-bold font-mono text-[#CE1126]">
                  {formatEUR(round2(breakdownSubtotal + startupLedgerTotal))}
                </div>
              </div>
              <div className="text-[11px] text-slate-600 text-right font-mono">
                Total documento PDF (CAPEX + 1er mes fijo/packaging):{' '}
                <strong>{formatEUR(db.businessConfig.estimatedInitialInvestment)}</strong>
              </div>
            </div>
          </div>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-5 space-y-4 flex flex-col justify-between">
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  Estructura de Costes Fijos y Variables Mensuales (€/mes)
                </h3>
                <p className="text-xs text-slate-500">
                  Partidas mensuales recurrentes respaldadas por el PDF de gastos (Alquiler, Personal y Packaging).
                </p>
              </div>
              <span className="text-xs font-mono font-semibold text-slate-700">
                Total Fijo: {formatEUR(financials.fixedCostsTotal)}/mes
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block text-slate-600 mb-1">Alquiler local (Fijo/mes)</label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  placeholder="0.00"
                  value={fin.monthlyBudgetFixed.rent ?? ''}
                  onChange={(e) => updateFixedBudget('rent', e.target.value)}
                  className="w-full rounded border border-slate-300 px-2.5 py-1.5 text-sm font-mono"
                />
              </div>
              <div>
                <label className="block text-slate-600 mb-1">
                  Personal — 7 empleados (Fijo/mes)
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  placeholder="0.00"
                  value={fin.monthlyBudgetFixed.personnel ?? ''}
                  onChange={(e) => updateFixedBudget('personnel', e.target.value)}
                  className="w-full rounded border border-slate-300 px-2.5 py-1.5 text-sm font-mono"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-slate-600 mb-1">
                  Packaging / Takeaway (Variable/mes — aluminio, servilletas, bolsas, envases, vasos, tapas)
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  placeholder="0.00"
                  value={fin.monthlyVariableExtra.packaging ?? ''}
                  onChange={(e) =>
                    onUpdateDb((prev) => ({
                      ...prev,
                      financialConfig: {
                        ...prev.financialConfig,
                        monthlyVariableExtra: {
                          ...prev.financialConfig.monthlyVariableExtra,
                          packaging: e.target.value === '' ? null : Number(e.target.value),
                        },
                      },
                    }))
                  }
                  className="w-full rounded border border-slate-300 px-2.5 py-1.5 text-sm font-mono"
                />
              </div>
            </div>
          </div>

          <div className="rounded-md bg-slate-50 border border-slate-200 p-3 grid grid-cols-3 gap-2 text-xs">
            <div>
              <span className="text-slate-500 block text-[11px]">Fijos mensuales</span>
              <strong className="font-mono text-[#002D62]">
                {formatEUR(financials.fixedCostsTotal)}
              </strong>
            </div>
            <div>
              <span className="text-slate-500 block text-[11px]">Variable Packaging</span>
              <strong className="font-mono text-slate-900">
                {formatEUR(financials.actualPackagingAndOtherVar)}
              </strong>
            </div>
            <div>
              <span className="text-slate-500 block text-[11px]">Total operativo/mes</span>
              <strong className="font-mono text-slate-900">
                {formatEUR(round2(financials.fixedCostsTotal + financials.actualPackagingAndOtherVar))}
              </strong>
            </div>
          </div>
        </div>
      </div>

      {/* Expense Register (Opening Expenses + Monthly Operating Expenses) */}
      <div className="rounded-lg border border-slate-200 bg-white p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              Libro Detallado de Gastos de Apertura y Operativos ({db.expenses.length})
            </h3>
            <p className="text-xs text-slate-500">
              Registre cada partida individual de apertura (traspaso, obra, maquinaria, licencias, fianzas, menaje, stock) o gasto mensual fijo/variable.
            </p>
          </div>
          <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1 text-xs">
            {([
              { id: 'all', label: `Todos (${db.expenses.length})` },
              { id: 'startup', label: `Apertura (${startupLedgerExpenses.length})` },
              { id: 'fixed', label: 'Fijos' },
              { id: 'variable', label: 'Variables' },
            ] as const).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setLedgerFilter(tab.id)}
                className={`px-2.5 py-1 rounded-md font-medium ${
                  ledgerFilter === tab.id ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {/* Quick Startup Presets */}
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-medium text-slate-500">Plantillas rápidas de apertura:</span>
          {STARTUP_PRESETS.map((preset) => (
            <button
              key={preset.label}
              type="button"
              onClick={() =>
                setExpForm((f) => ({
                  ...f,
                  costType: 'startup',
                  category: preset.category,
                  description: preset.desc,
                }))
              }
              className="rounded border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs text-slate-700 hover:border-[#002D62] hover:text-[#002D62]"
            >
              {preset.label}
            </button>
          ))}
        </div>

        <form onSubmit={handleAddExpense} className="grid grid-cols-1 sm:grid-cols-6 gap-2.5">
          <input
            type="date"
            value={expForm.date}
            onChange={(e) => setExpForm({ ...expForm, date: e.target.value })}
            className="rounded-md border border-slate-300 px-3 py-1.5 text-sm"
          />
          <select
            value={expForm.costType}
            onChange={(e) => {
              const ct = e.target.value as ExpenseRecord['costType'];
              setExpForm({
                ...expForm,
                costType: ct,
                category:
                  ct === 'startup'
                    ? 'licenses'
                    : ct === 'variable'
                    ? 'packaging'
                    : 'personnel',
              });
            }}
            className="rounded-md border border-slate-300 px-3 py-1.5 text-sm font-medium"
          >
            <option value="startup">Gasto de Apertura (CAPEX)</option>
            <option value="fixed">Coste Fijo Mensual</option>
            <option value="variable">Coste Variable</option>
          </select>
          <select
            value={expForm.category}
            onChange={(e) => {
              const cat = e.target.value as ExpenseRecord['category'];
              const isStartup = STARTUP_CATEGORIES.includes(cat);
              const isVar = cat === 'packaging' || cat === 'other_variable';
              setExpForm({
                ...expForm,
                category: cat,
                costType: isStartup ? 'startup' : isVar ? 'variable' : 'fixed',
              });
            }}
            className="rounded-md border border-slate-300 px-3 py-1.5 text-sm"
          >
            <optgroup label="Gastos de Apertura">
              <option value="business_transfer">Traspaso del local</option>
              <option value="renovation">Obra y adecuación</option>
              <option value="equipment">Maquinaria (plancha/freidora/frío)</option>
              <option value="furniture">Mobiliario y barra</option>
              <option value="licenses">Licencias y proyecto técnico</option>
              <option value="deposit_legal">Fianzas, notaría y gestoría</option>
              <option value="initial_inventory">Stock inicial apertura</option>
              <option value="other_startup">Otros gastos apertura</option>
            </optgroup>
            <optgroup label="Operativos Mensuales">
              <option value="personnel">Personal</option>
              <option value="utilities">Suministros</option>
              <option value="rent">Alquiler</option>
              <option value="marketing">Marketing</option>
              <option value="maintenance">Mantenimiento</option>
              <option value="packaging">Packaging (variable)</option>
              <option value="insurance">Seguros</option>
              <option value="software">Software</option>
              <option value="other_operating">Otros fijos</option>
              <option value="other_variable">Otros variables</option>
            </optgroup>
          </select>
          <input
            required
            placeholder="Concepto / detalle del gasto *"
            value={expForm.description}
            onChange={(e) => setExpForm({ ...expForm, description: e.target.value })}
            className="rounded-md border border-slate-300 px-3 py-1.5 text-sm sm:col-span-2"
          />
          <div className="flex gap-2">
            <input
              type="number"
              step="0.01"
              min="0.01"
              required
              placeholder="Importe €"
              value={expForm.amount}
              onChange={(e) => setExpForm({ ...expForm, amount: e.target.value })}
              className="w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-sm font-mono"
            />
            <button
              type="submit"
              className="inline-flex items-center gap-1 rounded-md bg-[#002D62] px-3 py-1.5 text-sm font-medium text-white shrink-0 hover:bg-blue-900"
            >
              <Plus className="h-4 w-4" />
              Añadir
            </button>
          </div>
        </form>

        <div className="overflow-x-auto border border-slate-200 rounded-md">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 text-xs text-slate-600 border-b border-slate-200">
              <tr>
                <th className="px-4 py-2 font-medium">Fecha</th>
                <th className="px-4 py-2 font-medium">Tipo</th>
                <th className="px-4 py-2 font-medium">Categoría</th>
                <th className="px-4 py-2 font-medium">Descripción</th>
                <th className="px-4 py-2 font-medium text-right">Importe</th>
                <th className="px-4 py-2 font-medium text-right">Acción</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredExpenses.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-6 text-center text-xs text-slate-500">
                    No hay partidas en esta vista. Utilice el formulario superior para añadir gastos de apertura o costes operativos.
                  </td>
                </tr>
              ) : (
                filteredExpenses.map((ex) => (
                  <tr key={ex.id}>
                    <td className="px-4 py-2 font-mono text-xs text-slate-600">{ex.date}</td>
                    <td className="px-4 py-2 text-xs font-semibold">
                      <span
                        className={
                          ex.costType === 'startup'
                            ? 'text-[#CE1126]'
                            : ex.costType === 'fixed'
                            ? 'text-[#002D62]'
                            : 'text-slate-600'
                        }
                      >
                        {ex.costType === 'startup'
                          ? 'Apertura'
                          : ex.costType === 'fixed'
                          ? 'Fijo'
                          : 'Variable'}
                      </span>
                    </td>
                    <td className="px-4 py-2 text-xs text-slate-700">
                      {CATEGORY_LABELS[ex.category] ?? ex.category}
                    </td>
                    <td className="px-4 py-2 font-medium text-slate-900">{ex.description}</td>
                    <td className="px-4 py-2 text-right font-mono tabular-nums font-medium">
                      {formatEUR(ex.amount)}
                    </td>
                    <td className="px-4 py-2 text-right">
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateDb((prev) => {
                            const nextExpenses = prev.expenses.filter((x) => x.id !== ex.id);
                            if (!ex.syncedToBudget) {
                              return { ...prev, expenses: nextExpenses };
                            }
                            const net =
                              ex.vatIncluded && ex.vatRate > 0
                                ? round2(ex.amount / (1 + ex.vatRate / 100))
                                : round2(ex.amount);

                            if (ex.costType === 'fixed') {
                              const catToKey: Partial<
                                Record<
                                  ExpenseRecord['category'],
                                  keyof FinancialConfig['monthlyBudgetFixed']
                                >
                              > = {
                                rent: 'rent',
                                personnel: 'personnel',
                                utilities: 'utilities',
                                insurance: 'insurance',
                                software: 'software',
                                marketing: 'marketing',
                                maintenance: 'maintenance',
                                other_operating: 'otherOperating',
                              };
                              const key = catToKey[ex.category] ?? 'otherOperating';
                              const currentVal = prev.financialConfig.monthlyBudgetFixed[key] ?? 0;
                              const reduced = round2(Math.max(0, currentVal - net));
                              const nextBucketVal =
                                key === 'rent' ? reduced : reduced > 0 ? reduced : null;
                              return {
                                ...prev,
                                expenses: nextExpenses,
                                businessConfig:
                                  key === 'rent'
                                    ? { ...prev.businessConfig, monthlyRent: reduced }
                                    : prev.businessConfig,
                                financialConfig: {
                                  ...prev.financialConfig,
                                  monthlyBudgetFixed: {
                                    ...prev.financialConfig.monthlyBudgetFixed,
                                    [key]: nextBucketVal,
                                  },
                                },
                              };
                            }

                            if (ex.costType === 'variable') {
                              const isPack = ex.category === 'packaging';
                              const cur = isPack
                                ? prev.financialConfig.monthlyVariableExtra.packaging ?? 0
                                : prev.financialConfig.monthlyVariableExtra.otherVariable ?? 0;
                              const reduced = round2(Math.max(0, cur - net));
                              return {
                                ...prev,
                                expenses: nextExpenses,
                                financialConfig: {
                                  ...prev.financialConfig,
                                  monthlyVariableExtra: {
                                    ...prev.financialConfig.monthlyVariableExtra,
                                    [isPack ? 'packaging' : 'otherVariable']:
                                      reduced > 0 ? reduced : null,
                                  },
                                },
                              };
                            }

                            // Startup syncedToBudget deletion
                            const startupCatToKey: Partial<
                              Record<
                                ExpenseRecord['category'],
                                Exclude<
                                  keyof FinancialConfig['initialInvestmentBreakdown'],
                                  'totalReference'
                                >
                              >
                            > = {
                              business_transfer: 'businessTransfer',
                              equipment: 'equipment',
                              furniture: 'furniture',
                              renovation: 'renovation',
                              licenses: 'licenses',
                              initial_inventory: 'initialInventory',
                              deposit_legal: 'otherStartup',
                              other_startup: 'otherStartup',
                            };
                            const invKey = startupCatToKey[ex.category] ?? 'otherStartup';
                            const curInv = prev.financialConfig.initialInvestmentBreakdown[invKey] ?? 0;
                            const reducedInv = round2(Math.max(0, curInv - net));
                            return {
                              ...prev,
                              expenses: nextExpenses,
                              financialConfig: {
                                ...prev.financialConfig,
                                initialInvestmentBreakdown: {
                                  ...prev.financialConfig.initialInvestmentBreakdown,
                                  [invKey]:
                                    invKey === 'businessTransfer'
                                      ? reducedInv
                                      : reducedInv > 0
                                      ? reducedInv
                                      : null,
                                },
                              },
                            };
                          })
                        }
                        className="text-slate-400 hover:text-red-700"
                      >
                        <Trash2 className="h-4 w-4 inline" />
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Efficiency ratios footer */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 pt-2 border-t border-slate-100 text-xs">
          <div>
            <span className="text-slate-500">Food Cost Real %: </span>
            <strong className="font-mono">{formatPct(financials.foodCostPct)}</strong>
          </div>
          <div>
            <span className="text-slate-500">Coste Laboral %: </span>
            <strong className="font-mono">{formatPct(financials.laborCostPct)}</strong>
          </div>
          <div>
            <span className="text-slate-500">Prime Cost: </span>
            <strong className="font-mono">{formatEUR(financials.primeCost * mult)}</strong>
          </div>
          <div>
            <span className="text-slate-500">Venta/día req. ({db.businessConfig.operatingDaysPerMonth}d): </span>
            <strong className="font-mono">
              {financials.breakEvenSalesMonthly !== null
                ? formatEUR(round2(financials.breakEvenSalesMonthly / Math.max(db.businessConfig.operatingDaysPerMonth, 1)))
                : '—'}
            </strong>
          </div>
        </div>
      </div>
    </div>
  );
}
