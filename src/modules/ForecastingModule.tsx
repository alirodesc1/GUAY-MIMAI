import React, { useMemo, useState } from 'react';
import { Calculator, Info, Plus, RefreshCw, Trash2 } from 'lucide-react';
import { ForecastScenario, GuayMimaiDatabase, OperatingMode, SalesRecord } from '../types/fb';
import {
  ComputedRecipeMetrics,
  FinancialSummary,
  ProductPriceMetrics,
  computeScenarioProjection,
  formatEUR,
  formatPct,
  round2,
} from '../engine/calculations';
import { SimpleBarChart } from '../components/Charts';
import { buildThreeSalesScenarios } from '../utils/scenarioBuilder';

export function ForecastingModule({
  db,
  operatingMode,
  recipeMetrics,
  priceMetrics,
  financials,
  onUpdateDb,
}: {
  db: GuayMimaiDatabase;
  operatingMode: OperatingMode;
  recipeMetrics: Record<string, ComputedRecipeMetrics>;
  priceMetrics: Record<string, ProductPriceMetrics>;
  financials: FinancialSummary;
  onUpdateDb: (updater: (prev: GuayMimaiDatabase) => GuayMimaiDatabase) => void;
}) {
  const [selectedScenarioId, setSelectedScenarioId] = useState<ForecastScenario['id']>('realistic');
  const [activeTab, setActiveTab] = useState<'assumptions' | 'simulator' | 'consumption' | 'actuals'>('assumptions');
  const [showActualSaleForm, setShowActualSaleForm] = useState(false);

  // Simulator independent grid inputs (never mutates scenario unless user wants)
  const [simMinCust, setSimMinCust] = useState('40');
  const [simStepCust, setSimStepCust] = useState('20');
  const [simMinTicket, setSimMinTicket] = useState('15');
  const [simStepTicket, setSimStepTicket] = useState('2.5');
  const [simFoodCostPct, setSimFoodCostPct] = useState('');

  const [saleForm, setSaleForm] = useState({
    date: new Date().toISOString().slice(0, 10),
    menuItemId: db.menuItems[0]?.id || '',
    quantity: '',
    unitSellingPrice: '',
  });

  const activeScenario =
    db.forecastScenarios.find((s) => s.id === selectedScenarioId) ?? db.forecastScenarios[1];

  const simResult = useMemo(
    () =>
      computeScenarioProjection(
        activeScenario,
        db,
        recipeMetrics,
        priceMetrics,
        financials.fixedCostsTotal,
        financials.initialInvestmentTotal,
      ),
    [activeScenario, db, recipeMetrics, priceMetrics, financials.fixedCostsTotal, financials.initialInvestmentTotal],
  );

  const allScenariosSummary = useMemo(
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

  const updateScenario = (patch: Partial<ForecastScenario>) => {
    onUpdateDb((prev) => ({
      ...prev,
      forecastScenarios: prev.forecastScenarios.map((s) =>
        s.id === activeScenario.id ? { ...s, ...patch } : s,
      ),
    }));
  };

  const updateProductMix = (menuItemId: string, val: string) => {
    const num = val === '' ? null : Math.max(0, Math.min(100, Number(val)));
    updateScenario({
      productMixPct: {
        ...activeScenario.productMixPct,
        [menuItemId]: num,
      },
    });
  };

  // Volume x Ticket Matrix Simulator
  const simulatorMatrix = useMemo(() => {
    const fcInput =
      simFoodCostPct !== ''
        ? Number(simFoodCostPct)
        : simResult.effectiveFoodCostPct;
    if (fcInput === null || Number.isNaN(fcInput)) return null;

    const baseCust = Number(simMinCust) || 40;
    const stepCust = Math.max(1, Number(simStepCust) || 20);
    const baseTick = Number(simMinTicket) || 15;
    const stepTick = Math.max(0.5, Number(simStepTicket) || 2.5);
    const opDays = activeScenario.operatingDaysPerMonth || 26;

    const customerTiers = [0, 1, 2, 3, 4].map((i) => round2(baseCust + i * stepCust));
    const ticketTiers = [0, 1, 2, 3, 4].map((i) => round2(baseTick + i * stepTick));

    const rows = customerTiers.map((cust) => {
      const cells = ticketTiers.map((tick) => {
        const rev = round2(cust * opDays * tick);
        const foodCost = round2(rev * (fcInput / 100));
        const contrib = round2(rev - foodCost);
        const ebitda = round2(contrib - financials.fixedCostsTotal);
        return {
          cust,
          tick,
          rev,
          foodCost,
          contrib,
          ebitda,
          aboveBreakEven: ebitda >= 0,
        };
      });
      return { cust, cells };
    });

    return {
      fcInput,
      opDays,
      ticketTiers,
      rows,
    };
  }, [
    simFoodCostPct,
    simResult.effectiveFoodCostPct,
    simMinCust,
    simStepCust,
    simMinTicket,
    simStepTicket,
    activeScenario.operatingDaysPerMonth,
    financials.fixedCostsTotal,
  ]);

  const handleAddActualSale = (e: React.FormEvent) => {
    e.preventDefault();
    const qty = Number(saleForm.quantity);
    const mi = db.menuItems.find((m) => m.id === saleForm.menuItemId);
    if (!mi || !(qty > 0)) return;
    const price =
      saleForm.unitSellingPrice !== '' ? Number(saleForm.unitSellingPrice) : mi.sellingPrice ?? 0;
    if (!(price > 0)) return;

    const gross = round2(qty * price);
    const vat = mi.category === 'Beverages' ? db.businessConfig.beverageVatRate : db.businessConfig.foodVatRate;
    const net =
      db.businessConfig.taxTreatment === 'vat_inclusive'
        ? round2(gross / (1 + vat / 100))
        : gross;

    const rec: SalesRecord = {
      id: `sale-${Date.now()}`,
      date: saleForm.date,
      menuItemId: mi.id,
      itemName: mi.name,
      category: mi.category,
      quantity: qty,
      unitSellingPrice: price,
      grossRevenue: gross,
      vatRate: vat,
      netRevenue: net,
      source: 'manual',
    };

    onUpdateDb((prev) => ({
      ...prev,
      salesRecords: [rec, ...prev.salesRecords],
    }));
    setSaleForm((f) => ({ ...f, quantity: '', unitSellingPrice: '' }));
    setShowActualSaleForm(false);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="text-xs font-semibold text-[#002D62]">
            {operatingMode === 'pre_opening'
              ? 'MODO PREAPERTURA ACTIVO · Simulación sin historial real TPV'
              : `MODO OPERATIVO ACTIVO · ${db.salesRecords.length} registros reales TPV`}
          </div>
          <h2 className="text-xl font-bold text-slate-900 mt-0.5">
            Previsión de Ventas, Simulador de Escenarios y Demanda Proyectada
          </h2>
          <p className="text-sm text-slate-600">
            Configure supuestos manuales para proyectar ingresos, consumo de alimentos, compras necesarias, stock y punto de equilibrio.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              const scenarios = buildThreeSalesScenarios({
                fixedCostsMonthly: financials.fixedCostsTotal,
                initialInvestmentTotal: financials.initialInvestmentTotal,
                operatingDaysPerMonth: db.businessConfig.operatingDaysPerMonth,
                menuItems: db.menuItems,
                recipeMetrics,
                existingScenarios: db.forecastScenarios,
                sourceLabel: 'Gastos Fijos y Apertura',
              });
              onUpdateDb((prev) => ({ ...prev, forecastScenarios: scenarios }));
            }}
            className="inline-flex items-center gap-1.5 rounded-md bg-[#002D62] px-3.5 py-2 text-sm font-medium text-white hover:bg-blue-900"
          >
            <RefreshCw className="h-4 w-4" />
            Recalcular 3 escenarios desde Gastos Fijos
          </button>
          <button
            type="button"
            onClick={() => setShowActualSaleForm((v) => !v)}
            className="inline-flex items-center gap-2 rounded-md border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-800 hover:bg-slate-50"
          >
            <Plus className="h-4 w-4" />
            Registrar venta real TPV
          </button>
        </div>
      </div>

      {/* Explicit Separation Banner */}
      <div className="flex items-start gap-2.5 rounded-lg border border-blue-200 bg-blue-50/70 p-3.5 text-xs text-slate-700">
        <Info className="h-4 w-4 text-[#002D62] shrink-0 mt-0.5" />
        <div>
          <strong className="text-[#002D62]">SIMULACIÓN — No representa demanda real ni resultados históricos:</strong>{' '}
          {operatingMode === 'pre_opening'
            ? 'GUAY MIMAI está en fase de preapertura (0 ventas reales registradas). Todos los parámetros parten en blanco salvo los 26 días operativos/mes. Al cargar ventas reales TPV, la plataforma transiciona automáticamente a Modo Operativo.'
            : 'Las proyecciones se mantienen separadas de las ventas reales TPV para comparar el presupuesto teórico frente a la realidad.'}
        </div>
      </div>

      {showActualSaleForm && (
        <form onSubmit={handleAddActualSale} className="rounded-lg border border-slate-200 bg-white p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900">
              Registro de venta real TPV (activa el Modo Operativo automáticamente)
            </h3>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <input
              type="date"
              value={saleForm.date}
              onChange={(e) => setSaleForm({ ...saleForm, date: e.target.value })}
              className="rounded-md border border-slate-300 px-3 py-1.5 text-sm"
            />
            <select
              value={saleForm.menuItemId}
              onChange={(e) => {
                const mi = db.menuItems.find((m) => m.id === e.target.value);
                setSaleForm({
                  ...saleForm,
                  menuItemId: e.target.value,
                  unitSellingPrice:
                    mi?.sellingPrice !== null && mi?.sellingPrice !== undefined
                      ? String(mi.sellingPrice)
                      : '',
                });
              }}
              className="rounded-md border border-slate-300 px-3 py-1.5 text-sm"
            >
              {db.menuItems.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name} ({m.sellingPrice !== null ? formatEUR(m.sellingPrice) : 'Sin PVP'})
                </option>
              ))}
            </select>
            <input
              type="number"
              min="1"
              required
              placeholder="Unidades vendidas *"
              value={saleForm.quantity}
              onChange={(e) => setSaleForm({ ...saleForm, quantity: e.target.value })}
              className="rounded-md border border-slate-300 px-3 py-1.5 text-sm font-mono"
            />
            <input
              type="number"
              step="0.01"
              min="0.01"
              required
              placeholder="PVP unitario (€) *"
              value={saleForm.unitSellingPrice}
              onChange={(e) => setSaleForm({ ...saleForm, unitSellingPrice: e.target.value })}
              className="rounded-md border border-slate-300 px-3 py-1.5 text-sm font-mono"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowActualSaleForm(false)}
              className="rounded-md border border-slate-200 px-3 py-1.5 text-xs text-slate-600"
            >
              Cancelar
            </button>
            <button type="submit" className="rounded-md bg-[#002D62] px-4 py-1.5 text-xs font-medium text-white">
              Guardar venta real
            </button>
          </div>
        </form>
      )}

      {/* Three-type Sales Distinction Bar */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <div className="text-xs font-medium text-slate-500">1. Ventas Reales (TPV)</div>
          <div className="mt-1 text-xl font-bold font-mono tabular-nums text-slate-900">
            {db.salesRecords.length > 0 ? formatEUR(financials.grossSalesActual) : 'Sin datos (Preapertura)'}
          </div>
          <div className="text-xs text-slate-500 mt-0.5">
            {db.salesRecords.length} transacciones reales registradas
          </div>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <div className="text-xs font-medium text-slate-500">2. Ventas Estimadas (Meta manual)</div>
          <div className="mt-1 text-xl font-bold font-mono tabular-nums text-slate-900">
            {simResult.isConfigured ? formatEUR(simResult.monthlyRevenue) : 'Pendiente de configurar'}
          </div>
          <div className="text-xs text-slate-500 mt-0.5">
            Según escenario activo ({activeScenario.label}) · Simulación
          </div>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <div className="text-xs font-medium text-slate-500">3. Proyección Anual Simulada (12m)</div>
          <div className="mt-1 text-xl font-bold font-mono tabular-nums text-[#002D62]">
            {simResult.annualRevenue !== null ? formatEUR(simResult.annualRevenue) : 'Pendiente de configurar'}
          </div>
          <div className="text-xs text-slate-500 mt-0.5">
            Incluye estacionalidad y crecimiento si fueron informados
          </div>
        </div>
      </div>

      {/* Scenario Switcher + Sub-tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1">
          {db.forecastScenarios.map((sc) => (
            <button
              key={sc.id}
              type="button"
              onClick={() => setSelectedScenarioId(sc.id)}
              className={`px-3.5 py-1.5 text-sm font-medium rounded-md transition-colors ${
                selectedScenarioId === sc.id ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
              }`}
            >
              Escenario {sc.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1">
          {[
            { id: 'assumptions', label: 'Supuestos y Mix' },
            { id: 'simulator', label: 'Simulador Volumen × Ticket' },
            { id: 'consumption', label: 'Consumo, Compras y Stock Proy.' },
            { id: 'actuals', label: `Ventas Reales (${db.salesRecords.length})` },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveTab(t.id as typeof activeTab)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                activeTab === t.id ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {activeTab === 'assumptions' && (
        <div className="space-y-6">
          {/* Core Traffic & Behavior Inputs (blank until configured, except 26 operating days) */}
          <div className="rounded-lg border border-slate-200 bg-white p-5 space-y-5">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                Supuestos editables — Escenario {activeScenario.label} (Simulación)
              </h3>
              <p className="text-xs text-slate-500">
                {activeScenario.assumptionsNote ||
                  'Por defecto solo se fijan 26 días operativos/mes. Puede introducir sus hipótesis manualmente o pulsar "Recalcular 3 escenarios desde Gastos Fijos".'}
              </p>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 text-xs">
              <div>
                <label className="block text-slate-700 font-medium mb-1">Clientes esperados / día *</label>
                <input
                  type="number"
                  min="0"
                  placeholder="En blanco"
                  value={activeScenario.customersPerDay ?? ''}
                  onChange={(e) =>
                    updateScenario({
                      customersPerDay: e.target.value === '' ? null : Number(e.target.value),
                    })
                  }
                  className="w-full rounded border border-slate-300 px-3 py-1.5 text-sm font-mono"
                />
              </div>
              <div>
                <label className="block text-slate-700 font-medium mb-1">Ticket medio (€) *</label>
                <input
                  type="number"
                  step="0.1"
                  min="0"
                  placeholder="En blanco"
                  value={activeScenario.averageTicket ?? ''}
                  onChange={(e) =>
                    updateScenario({
                      averageTicket: e.target.value === '' ? null : Number(e.target.value),
                    })
                  }
                  className="w-full rounded border border-slate-300 px-3 py-1.5 text-sm font-mono"
                />
              </div>
              <div>
                <label className="block text-slate-700 font-medium mb-1">Días operativos / mes</label>
                <input
                  type="number"
                  min="1"
                  max="31"
                  value={activeScenario.operatingDaysPerMonth}
                  onChange={(e) =>
                    updateScenario({ operatingDaysPerMonth: Number(e.target.value) || 26 })
                  }
                  className="w-full rounded border border-slate-300 px-3 py-1.5 text-sm font-mono"
                />
              </div>
              <div>
                <label className="block text-slate-700 font-medium mb-1">Food Cost estimado %</label>
                <input
                  type="number"
                  step="0.5"
                  min="0"
                  max="100"
                  placeholder="Auto por mix o %"
                  value={activeScenario.estimatedFoodCostPct ?? ''}
                  onChange={(e) =>
                    updateScenario({
                      estimatedFoodCostPct: e.target.value === '' ? null : Number(e.target.value),
                    })
                  }
                  className="w-full rounded border border-slate-300 px-3 py-1.5 text-sm font-mono"
                />
              </div>
              <div>
                <label className="block text-slate-700 font-medium mb-1">Artículos / ticket</label>
                <input
                  type="number"
                  step="0.1"
                  min="0.1"
                  placeholder="En blanco (def. 1)"
                  value={activeScenario.customerBehavior.itemsPerTransaction ?? ''}
                  onChange={(e) =>
                    updateScenario({
                      customerBehavior: {
                        ...activeScenario.customerBehavior,
                        itemsPerTransaction: e.target.value === '' ? null : Number(e.target.value),
                      },
                    })
                  }
                  className="w-full rounded border border-slate-300 px-3 py-1.5 text-sm font-mono"
                />
              </div>

              <div>
                <label className="block text-slate-600 mb-1">Factor L-J / Vie-Dom</label>
                <div className="flex gap-1.5">
                  <input
                    type="number"
                    step="0.05"
                    placeholder="L-J"
                    value={activeScenario.weekdayMultiplier ?? ''}
                    onChange={(e) =>
                      updateScenario({
                        weekdayMultiplier: e.target.value === '' ? null : Number(e.target.value),
                      })
                    }
                    className="w-1/2 rounded border border-slate-300 px-2 py-1.5 text-sm font-mono"
                  />
                  <input
                    type="number"
                    step="0.05"
                    placeholder="FDS"
                    value={activeScenario.weekendMultiplier ?? ''}
                    onChange={(e) =>
                      updateScenario({
                        weekendMultiplier: e.target.value === '' ? null : Number(e.target.value),
                      })
                    }
                    className="w-1/2 rounded border border-slate-300 px-2 py-1.5 text-sm font-mono"
                  />
                </div>
              </div>
              <div>
                <label className="block text-slate-600 mb-1">Crec. mensual % / Campaña %</label>
                <div className="flex gap-1.5">
                  <input
                    type="number"
                    step="0.5"
                    placeholder="Crec%"
                    value={activeScenario.monthlyGrowthPct ?? ''}
                    onChange={(e) =>
                      updateScenario({
                        monthlyGrowthPct: e.target.value === '' ? null : Number(e.target.value),
                      })
                    }
                    className="w-1/2 rounded border border-slate-300 px-2 py-1.5 text-sm font-mono"
                  />
                  <input
                    type="number"
                    step="0.5"
                    placeholder="Mkt%"
                    value={activeScenario.marketingLiftPct ?? ''}
                    onChange={(e) =>
                      updateScenario({
                        marketingLiftPct: e.target.value === '' ? null : Number(e.target.value),
                      })
                    }
                    className="w-1/2 rounded border border-slate-300 px-2 py-1.5 text-sm font-mono"
                  />
                </div>
              </div>
              <div>
                <label className="block text-slate-600 mb-1">% Clientes con Combo</label>
                <input
                  type="number"
                  min="0"
                  max="100"
                  placeholder="En blanco"
                  value={activeScenario.customerBehavior.comboAttachRatePct ?? ''}
                  onChange={(e) =>
                    updateScenario({
                      customerBehavior: {
                        ...activeScenario.customerBehavior,
                        comboAttachRatePct: e.target.value === '' ? null : Number(e.target.value),
                      },
                    })
                  }
                  className="w-full rounded border border-slate-300 px-3 py-1.5 text-sm font-mono"
                />
              </div>
              <div>
                <label className="block text-slate-600 mb-1">% Clientes con Bebida</label>
                <input
                  type="number"
                  min="0"
                  max="100"
                  placeholder="En blanco"
                  value={activeScenario.customerBehavior.beverageAttachRatePct ?? ''}
                  onChange={(e) =>
                    updateScenario({
                      customerBehavior: {
                        ...activeScenario.customerBehavior,
                        beverageAttachRatePct: e.target.value === '' ? null : Number(e.target.value),
                      },
                    })
                  }
                  className="w-full rounded border border-slate-300 px-3 py-1.5 text-sm font-mono"
                />
              </div>
              <div>
                <label className="block text-slate-600 mb-1">% Takeaway / Delivery</label>
                <input
                  type="number"
                  min="0"
                  max="100"
                  placeholder="En blanco"
                  value={activeScenario.customerBehavior.takeawaySharePct ?? ''}
                  onChange={(e) =>
                    updateScenario({
                      customerBehavior: {
                        ...activeScenario.customerBehavior,
                        takeawaySharePct: e.target.value === '' ? null : Number(e.target.value),
                      },
                    })
                  }
                  className="w-full rounded border border-slate-300 px-3 py-1.5 text-sm font-mono"
                />
              </div>
            </div>

            {/* Product Sales Mix % Table */}
            <div className="border-t border-slate-200 pt-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h4 className="text-xs font-semibold text-slate-900">
                    Mix de ventas proyectado por producto (% del volumen total de unidades)
                  </h4>
                  <p className="text-xs text-slate-500">
                    Al definir al menos 50% del mix, la simulación calcula demanda por plato, consumo de materia prima y Food Cost ponderado de escandallos.
                  </p>
                </div>
                <span className="text-xs font-mono font-semibold text-[#002D62]">
                  Mix configurado: {simResult.totalMixPctConfigured}%
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                {db.menuItems.map((m) => (
                  <div
                    key={m.id}
                    className="flex items-center justify-between rounded border border-slate-200 px-3 py-2 text-xs"
                  >
                    <div className="truncate pr-2">
                      <span className="font-medium text-slate-900">{m.name}</span>
                      <span className="ml-1.5 text-slate-400">· {m.category}</span>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <input
                        type="number"
                        step="0.5"
                        min="0"
                        max="100"
                        placeholder="—"
                        value={activeScenario.productMixPct?.[m.id] ?? ''}
                        onChange={(e) => updateProductMix(m.id, e.target.value)}
                        className="w-16 rounded border border-slate-300 px-2 py-1 text-right font-mono"
                      />
                      <span className="text-slate-500">%</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Scenario Comparison Summary */}
          {!simResult.isConfigured ? (
            <div className="rounded-lg border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-600">
              Introduzca <strong>Clientes esperados / día</strong> y <strong>Ticket medio (€)</strong> arriba para generar las proyecciones de ingresos, margen de contribución, consumo y punto de equilibrio.
            </div>
          ) : (
            <div className="space-y-6">
              <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
                <div className="rounded-lg border border-slate-200 bg-white p-4">
                  <div className="text-xs text-slate-500">Venta Simulada Diaria / Semanal</div>
                  <div className="mt-1 text-lg font-bold font-mono tabular-nums text-slate-900">
                    {formatEUR(simResult.dailyRevenue)}
                  </div>
                  <div className="text-xs text-slate-500 font-mono tabular-nums">
                    Sem.: {formatEUR(simResult.weeklyRevenue)} · {simResult.dailyTransactions} tx/d
                  </div>
                </div>
                <div className="rounded-lg border border-slate-200 bg-white p-4">
                  <div className="text-xs text-slate-500">Venta Simulada Mensual</div>
                  <div className="mt-1 text-lg font-bold font-mono tabular-nums text-[#002D62]">
                    {formatEUR(simResult.monthlyRevenue)}
                  </div>
                  <div className="text-xs text-slate-500 font-mono tabular-nums">
                    {simResult.monthlyTransactions} transacciones/mes
                  </div>
                </div>
                <div className="rounded-lg border border-slate-200 bg-white p-4">
                  <div className="text-xs text-slate-500">Margen Contribución Proy.</div>
                  <div className="mt-1 text-lg font-bold font-mono tabular-nums text-slate-900">
                    {formatEUR(simResult.monthlyContributionMargin)}
                  </div>
                  <div className="text-xs text-slate-500 font-mono tabular-nums">
                    {simResult.contributionMarginPct !== null
                      ? `${simResult.contributionMarginPct}% (FC ${simResult.effectiveFoodCostPct}%)`
                      : 'Indique Food Cost % o mix >=50%'}
                  </div>
                </div>
                <div className="rounded-lg border border-slate-200 bg-white p-4">
                  <div className="text-xs text-slate-500">EBITDA Proyectado / mes</div>
                  <div
                    className={`mt-1 text-lg font-bold font-mono tabular-nums ${
                      (simResult.monthlyEbitda ?? 0) >= 0 ? 'text-emerald-700' : 'text-[#CE1126]'
                    }`}
                  >
                    {formatEUR(simResult.monthlyEbitda)}
                  </div>
                  <div className="text-xs text-slate-500 font-mono tabular-nums">
                    Fijos: {formatEUR(financials.fixedCostsTotal)}/mes
                  </div>
                </div>
                <div className="rounded-lg border border-slate-200 bg-white p-4">
                  <div className="text-xs text-slate-500">Punto Equilibrio Simulado</div>
                  <div className="mt-1 text-lg font-bold font-mono tabular-nums text-slate-900">
                    {simResult.breakEvenCustomersPerDay !== null
                      ? `${simResult.breakEvenCustomersPerDay} cli/día`
                      : '—'}
                  </div>
                  <div className="text-xs text-slate-500 font-mono tabular-nums">
                    {formatEUR(simResult.breakEvenSalesMonthly)}/mes · Payback:{' '}
                    {simResult.paybackMonths ? `${simResult.paybackMonths}m` : '—'}
                  </div>
                </div>
              </div>

              <div className="rounded-lg border border-slate-200 bg-white p-5">
                <h3 className="text-sm font-semibold text-slate-900 mb-3">
                  Simulación 12 meses — Ingresos proyectados vs EBITDA ({activeScenario.label})
                </h3>
                <SimpleBarChart
                  data={simResult.monthlyBreakdown.map((b) => ({
                    label: b.month,
                    value: b.revenue,
                    secondaryValue: Math.max(0, b.ebitda),
                  }))}
                  primaryColor="#002D62"
                  secondaryColor="#15803D"
                />
              </div>
            </div>
          )}

          {/* Side-by-side 3 Scenarios Comparison */}
          <div className="rounded-lg border border-slate-200 bg-white overflow-x-auto">
            <div className="px-5 py-3 border-b border-slate-200">
              <h3 className="text-sm font-semibold text-slate-900">
                Comparativa de los 3 Escenarios de Preapertura (Simulación)
              </h3>
            </div>
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs text-slate-600 border-b border-slate-200">
                <tr>
                  <th className="px-4 py-2.5 font-medium">Escenario</th>
                  <th className="px-4 py-2.5 font-medium text-right">Clientes/día</th>
                  <th className="px-4 py-2.5 font-medium text-right">Ticket medio</th>
                  <th className="px-4 py-2.5 font-medium text-right">Ventas/mes</th>
                  <th className="px-4 py-2.5 font-medium text-right">Food Cost %</th>
                  <th className="px-4 py-2.5 font-medium text-right">Margen Contrib.</th>
                  <th className="px-4 py-2.5 font-medium text-right">EBITDA/mes</th>
                  <th className="px-4 py-2.5 font-medium text-right">Equilibrio cli/d</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {allScenariosSummary.map(({ scenario, result }) => (
                  <tr key={scenario.id}>
                    <td className="px-4 py-2.5 font-semibold text-slate-900">{scenario.label}</td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                      {scenario.customersPerDay ?? '—'}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                      {formatEUR(scenario.averageTicket)}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums font-medium">
                      {formatEUR(result.monthlyRevenue)}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                      {formatPct(result.effectiveFoodCostPct)}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                      {formatEUR(result.monthlyContributionMargin)}
                    </td>
                    <td
                      className={`px-4 py-2.5 text-right font-mono tabular-nums font-semibold ${
                        (result.monthlyEbitda ?? 0) >= 0 ? 'text-emerald-700' : 'text-[#CE1126]'
                      }`}
                    >
                      {formatEUR(result.monthlyEbitda)}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                      {result.breakEvenCustomersPerDay ?? '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {activeTab === 'simulator' && (
        <div className="rounded-lg border border-slate-200 bg-white p-5 space-y-5">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
              <Calculator className="h-4 w-4 text-[#002D62]" />
              Simulador interactivo Volumen de Clientes × Ticket Medio (Simulación)
            </h3>
            <p className="text-xs text-slate-500">
              Evalúa en tiempo real cómo distintos volúmenes diarios y tickets medios impactan ingresos, margen de contribución y punto de equilibrio sobre {activeScenario.operatingDaysPerMonth} días/mes y {formatEUR(financials.fixedCostsTotal)} de costes fijos.
            </p>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-xs">
            <label className="block">
              <span className="text-slate-600">Clientes/día iniciales</span>
              <input
                type="number"
                value={simMinCust}
                onChange={(e) => setSimMinCust(e.target.value)}
                className="mt-1 w-full rounded border border-slate-300 px-2.5 py-1.5 font-mono"
              />
            </label>
            <label className="block">
              <span className="text-slate-600">Salto clientes/día</span>
              <input
                type="number"
                value={simStepCust}
                onChange={(e) => setSimStepCust(e.target.value)}
                className="mt-1 w-full rounded border border-slate-300 px-2.5 py-1.5 font-mono"
              />
            </label>
            <label className="block">
              <span className="text-slate-600">Ticket inicial (€)</span>
              <input
                type="number"
                step="0.5"
                value={simMinTicket}
                onChange={(e) => setSimMinTicket(e.target.value)}
                className="mt-1 w-full rounded border border-slate-300 px-2.5 py-1.5 font-mono"
              />
            </label>
            <label className="block">
              <span className="text-slate-600">Salto ticket (€)</span>
              <input
                type="number"
                step="0.5"
                value={simStepTicket}
                onChange={(e) => setSimStepTicket(e.target.value)}
                className="mt-1 w-full rounded border border-slate-300 px-2.5 py-1.5 font-mono"
              />
            </label>
            <label className="block">
              <span className="text-slate-600">Food Cost % simulado *</span>
              <input
                type="number"
                step="0.5"
                placeholder={
                  simResult.effectiveFoodCostPct !== null
                    ? `${simResult.effectiveFoodCostPct}% (escenario)`
                    : 'Ej. 36'
                }
                value={simFoodCostPct}
                onChange={(e) => setSimFoodCostPct(e.target.value)}
                className="mt-1 w-full rounded border border-slate-300 px-2.5 py-1.5 font-mono"
              />
            </label>
          </div>

          {!simulatorMatrix ? (
            <div className="rounded border border-dashed border-slate-300 p-6 text-center text-sm text-slate-500">
              Introduzca un porcentaje de Food Cost % arriba (o configure el mix del escenario) para calcular la matriz Volumen × Ticket.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border border-slate-200">
                <thead className="bg-slate-50 text-slate-700 border-b border-slate-200">
                  <tr>
                    <th className="px-3 py-2.5 font-semibold">Clientes/día \ Ticket</th>
                    {simulatorMatrix.ticketTiers.map((t) => (
                      <th key={t} className="px-3 py-2.5 text-right font-mono font-semibold">
                        {formatEUR(t)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {simulatorMatrix.rows.map((row) => (
                    <tr key={row.cust}>
                      <td className="px-3 py-3 font-mono font-semibold text-slate-900 bg-slate-50">
                        {row.cust} cli/día ({Math.round(row.cust * simulatorMatrix.opDays)}/mes)
                      </td>
                      {row.cells.map((cell) => (
                        <td
                          key={cell.tick}
                          className={`px-3 py-2.5 text-right font-mono tabular-nums border-l border-slate-100 ${
                            cell.aboveBreakEven ? 'bg-emerald-50/40' : 'bg-red-50/30'
                          }`}
                        >
                          <div className="font-semibold text-slate-900">{formatEUR(cell.rev)}</div>
                          <div className="text-[11px] text-slate-500">
                            MC: {formatEUR(cell.contrib)}
                          </div>
                          <div
                            className={`text-[11px] font-semibold ${
                              cell.aboveBreakEven ? 'text-emerald-700' : 'text-[#CE1126]'
                            }`}
                          >
                            EBITDA: {formatEUR(cell.ebitda)}
                          </div>
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {activeTab === 'consumption' && (
        <div className="space-y-6">
          <div className="rounded-lg border border-slate-200 bg-white overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200">
              <h3 className="text-sm font-semibold text-slate-900">
                Demanda proyectada por producto ({activeScenario.label} · Simulación)
              </h3>
              <p className="text-xs text-slate-500">
                Calculado únicamente desde sus supuestos de clientes/día y mix de productos. No afecta al inventario físico real.
              </p>
            </div>
            {simResult.itemDemands.length === 0 ? (
              <div className="p-6 text-center text-sm text-slate-500">
                Configure Clientes/día, Ticket medio y el Mix de ventas por producto en la pestaña &ldquo;Supuestos y Mix&rdquo;.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="bg-slate-50 text-xs text-slate-600 border-b border-slate-200">
                    <tr>
                      <th className="px-4 py-2 font-medium">Producto</th>
                      <th className="px-4 py-2 font-medium">Categoría</th>
                      <th className="px-4 py-2 font-medium text-right">Mix %</th>
                      <th className="px-4 py-2 font-medium text-right">Unidades Proy./mes</th>
                      <th className="px-4 py-2 font-medium text-right">Venta Proy./mes</th>
                      <th className="px-4 py-2 font-medium text-right">Coste Receta Proy.</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {simResult.itemDemands.map((d) => (
                      <tr key={d.menuItemId}>
                        <td className="px-4 py-2 font-medium text-slate-900">{d.name}</td>
                        <td className="px-4 py-2 text-xs text-slate-600">{d.category}</td>
                        <td className="px-4 py-2 text-right font-mono tabular-nums">{d.mixPct}%</td>
                        <td className="px-4 py-2 text-right font-mono tabular-nums">{d.projectedMonthlyUnits}</td>
                        <td className="px-4 py-2 text-right font-mono tabular-nums">
                          {formatEUR(d.projectedMonthlyRevenue)}
                        </td>
                        <td className="px-4 py-2 text-right font-mono tabular-nums">
                          {formatEUR(d.projectedMonthlyRecipeCost)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div className="rounded-lg border border-slate-200 bg-white overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  Consumo proyectado de ingredientes, necesidades de inventario y presupuesto de compra
                </h3>
                <p className="text-xs text-slate-500">
                  Calculado desde las fichas técnicas de escandallos (con ajuste por rendimiento comestible) frente al stock actual.
                </p>
              </div>
              {simResult.totalProjectedPurchaseBudget !== null && (
                <span className="text-xs font-mono font-bold text-[#002D62]">
                  Presupuesto compras proyectado: {formatEUR(simResult.totalProjectedPurchaseBudget)}/mes
                </span>
              )}
            </div>
            {simResult.ingredientRequirements.length === 0 ? (
              <div className="p-6 text-center text-sm text-slate-500">
                Para proyectar necesidades exactas de compra e inventario en kg/L/ud, vincule ingredientes del catálogo en los Escandallos y configure el mix de productos.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="bg-slate-50 text-xs text-slate-600 border-b border-slate-200">
                    <tr>
                      <th className="px-4 py-2 font-medium">Ingrediente</th>
                      <th className="px-4 py-2 font-medium text-right">Consumo/día proy.</th>
                      <th className="px-4 py-2 font-medium text-right">Consumo/mes proy.</th>
                      <th className="px-4 py-2 font-medium text-right">Stock actual</th>
                      <th className="px-4 py-2 font-medium text-right">Colchón seg.+LT</th>
                      <th className="px-4 py-2 font-medium text-right">Compra necesaria</th>
                      <th className="px-4 py-2 font-medium text-right">Presupuesto est.</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {simResult.ingredientRequirements.map((req) => (
                      <tr key={req.productId}>
                        <td className="px-4 py-2 font-medium text-slate-900">{req.productName}</td>
                        <td className="px-4 py-2 text-right font-mono tabular-nums">
                          {req.projectedDailyConsumption} {req.baseUnit}
                        </td>
                        <td className="px-4 py-2 text-right font-mono tabular-nums">
                          {req.projectedMonthlyConsumption} {req.baseUnit}
                        </td>
                        <td className="px-4 py-2 text-right font-mono tabular-nums">
                          {req.currentStock} {req.baseUnit}
                        </td>
                        <td className="px-4 py-2 text-right font-mono tabular-nums">
                          {req.safetyAndLeadTimeBuffer} {req.baseUnit}
                        </td>
                        <td className="px-4 py-2 text-right font-mono tabular-nums font-semibold text-[#002D62]">
                          {req.recommendedPurchaseQty} {req.baseUnit}
                        </td>
                        <td className="px-4 py-2 text-right font-mono tabular-nums">
                          {formatEUR(req.estimatedPurchaseBudget)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {activeTab === 'actuals' && (
        <div className="rounded-lg border border-slate-200 bg-white overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900">
              Registro de ventas reales TPV ({db.salesRecords.length} registros)
            </h3>
          </div>
          {db.salesRecords.length === 0 ? (
            <div className="px-5 py-8 text-sm text-slate-500 text-center">
              Sin ventas reales registradas (GUAY MIMAI en Modo Preapertura). Cuando registre o importe las primeras ventas tras la apertura, el sistema pasará automáticamente a Modo Operativo.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 text-xs text-slate-600 border-b border-slate-200">
                  <tr>
                    <th className="px-4 py-2 font-medium">Fecha</th>
                    <th className="px-4 py-2 font-medium">Producto</th>
                    <th className="px-4 py-2 font-medium text-right">Unidades</th>
                    <th className="px-4 py-2 font-medium text-right">PVP</th>
                    <th className="px-4 py-2 font-medium text-right">Ingreso Bruto</th>
                    <th className="px-4 py-2 font-medium text-right">Ingreso Neto</th>
                    <th className="px-4 py-2 font-medium text-right">Acción</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {db.salesRecords.slice(0, 80).map((s) => (
                    <tr key={s.id}>
                      <td className="px-4 py-2 font-mono text-xs text-slate-600">{s.date}</td>
                      <td className="px-4 py-2 font-medium text-slate-900">{s.itemName}</td>
                      <td className="px-4 py-2 text-right font-mono tabular-nums">{s.quantity}</td>
                      <td className="px-4 py-2 text-right font-mono tabular-nums">
                        {formatEUR(s.unitSellingPrice)}
                      </td>
                      <td className="px-4 py-2 text-right font-mono tabular-nums">
                        {formatEUR(s.grossRevenue)}
                      </td>
                      <td className="px-4 py-2 text-right font-mono tabular-nums font-medium">
                        {formatEUR(s.netRevenue)}
                      </td>
                      <td className="px-4 py-2 text-right">
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateDb((prev) => ({
                              ...prev,
                              salesRecords: prev.salesRecords.filter((x) => x.id !== s.id),
                            }))
                          }
                          className="text-slate-400 hover:text-red-700"
                        >
                          <Trash2 className="h-4 w-4 inline" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
