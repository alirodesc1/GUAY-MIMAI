import React, { useMemo, useState } from 'react';
import { FileDown, FileSpreadsheet, FileText, Presentation } from 'lucide-react';
import { GuayMimaiDatabase, OperatingMode } from '../types/fb';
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
} from '../engine/calculations';
import {
  ExecutiveReportPayload,
  exportExecutiveReportToExcel,
  exportExecutiveReportToPdf,
} from '../utils/exporters';
import { PresentationModal } from '../components/PresentationModal';

type ReportType =
  | 'daily_ops'
  | 'weekly_mgmt'
  | 'monthly_fin'
  | 'purchasing'
  | 'suppliers'
  | 'inventory'
  | 'menu_eng'
  | 'comprehensive';

const REPORT_TYPES: { id: ReportType; title: string; subtitle: string }[] = [
  { id: 'comprehensive', title: 'Informe Integral de Dirección', subtitle: 'Visión 360° F&B, Finanzas, Compras y Carta' },
  { id: 'daily_ops', title: 'Informe Diario Operativo', subtitle: 'Estado TPV/Preapertura, alertas y stock' },
  { id: 'weekly_mgmt', title: 'Informe Semanal de Gestión', subtitle: 'Evolución compras, mermas y reposición semanal' },
  { id: 'monthly_fin', title: 'Informe Mensual Financiero', subtitle: 'Cuenta P&L, escenarios simulados y Break-even' },
  { id: 'purchasing', title: 'Informe de Compras y ABC', subtitle: 'Gasto neto, variación de precios y Pareto' },
  { id: 'suppliers', title: 'Informe de Desempeño de Proveedores', subtitle: 'Cuota de gasto, incidencias y scoring ponderado' },
  { id: 'inventory', title: 'Informe de Inventario y Mermas', subtitle: 'Rotación, días de cobertura y pérdidas económicas' },
  { id: 'menu_eng', title: 'Informe de Carta, Escandallos e Ingeniería', subtitle: 'Food Cost %, márgenes y Kasavana & Smith (si hay TPV)' },
];

export function ReportsModule({
  db,
  operatingMode,
  recipeMetrics,
  priceMetrics,
  supplierMetrics,
  inventoryItems,
  financials,
  alerts,
}: {
  db: GuayMimaiDatabase;
  operatingMode: OperatingMode;
  recipeMetrics: Record<string, ComputedRecipeMetrics>;
  priceMetrics: Record<string, ProductPriceMetrics>;
  supplierMetrics: ComputedSupplierMetrics[];
  inventoryItems: InventoryAnalysisItem[];
  financials: FinancialSummary;
  alerts: SmartAlert[];
}) {
  const [selectedType, setSelectedType] = useState<ReportType>('comprehensive');
  const [periodLabel, setPeriodLabel] = useState(new Date().toISOString().slice(0, 7));
  const [showPresentation, setShowPresentation] = useState(false);

  const isPreOpening = operatingMode === 'pre_opening';

  const reportPayload: ExecutiveReportPayload = useMemo(() => {
    const nowStr = new Date().toLocaleString('es-ES');
    const totalSpend = db.purchases.reduce((s, p) => s + p.totalNetAmount, 0);
    const totalWaste = inventoryItems.reduce((s, i) => s + i.wasteCostWindow, 0);
    const totalStockVal = inventoryItems.reduce((s, i) => s + (i.inventoryValue || 0), 0);
    const confirmedProblems = alerts.filter((a) => a.kind === 'confirmed_problem');
    const missingItems = alerts.filter((a) => a.kind === 'missing_data');

    const menuEng = isPreOpening
      ? []
      : computeMenuEngineering(
          db.menuItems,
          recipeMetrics,
          db.salesRecords,
          db.businessConfig.menuEngineeringPopularityFactor,
        );

    const abc = computeAbcAnalysis(
      db.purchases.map((p) => ({ key: p.articleName, label: p.articleName, value: p.totalNetAmount })),
      db.businessConfig.abcThresholds.aMaxPct,
      db.businessConfig.abcThresholds.bMaxPct,
    );

    const scenarioSims = db.forecastScenarios.map((sc) => ({
      scenario: sc,
      result: computeScenarioProjection(
        sc,
        db,
        recipeMetrics,
        priceMetrics,
        financials.fixedCostsTotal,
        financials.initialInvestmentTotal,
      ),
    }));
    const configuredSims = scenarioSims.filter((s) => s.result.isConfigured);
    const realisticSim = scenarioSims.find((s) => s.scenario.id === 'realistic') ?? scenarioSims[1];

    const chimiList = db.menuItems.filter((m) => m.category === 'Chimis');
    const avgChimiFoodCost = (() => {
      const fcs = chimiList
        .map((c) => recipeMetrics[c.id]?.foodCostPct)
        .filter((v): v is number => v !== null && v !== undefined);
      return fcs.length > 0 ? fcs.reduce((a, b) => a + b, 0) / fcs.length : null;
    })();

    const modeBadgeText = isPreOpening ? 'MODO PREAPERTURA' : 'MODO OPERATIVO';

    const sources: string[] = [
      `Estado del proyecto: ${modeBadgeText}`,
      `Configuración de negocio (${db.businessConfig.location})`,
      `Carta y escandallos (${db.menuItems.length} artículos)`,
      `Compras registradas (${db.purchases.length} líneas)`,
      `Proveedores (${db.suppliers.length})`,
      `Inventario (${db.products.length} artículos)`,
      isPreOpening
        ? `Ventas reales TPV: 0 registros · Escenarios simulados configurados: ${configuredSims.length}/3`
        : `Ventas TPV reales (${db.salesRecords.length} registros)`,
    ];

    const titleMap = Object.fromEntries(REPORT_TYPES.map((r) => [r.id, r.title]));

    const baseKpis = [
      {
        label: isPreOpening ? 'Ventas Reales (TPV)' : 'Ventas Netas Registradas',
        value: formatEUR(financials.netSalesActual),
        note: isPreOpening
          ? 'Modo Preapertura: sin ventas reales registradas (0 uds.)'
          : `${financials.transactionCountActual} unidades vendidas (${financials.taxTreatmentNote.split('.')[0]})`,
      },
      ...(isPreOpening
        ? [
            {
              label: `Venta Mensual ${realisticSim.scenario.label} (Simulación)`,
              value: realisticSim.result.isConfigured ? formatEUR(realisticSim.result.monthlyRevenue) : 'Sin configurar',
              note: realisticSim.result.isConfigured
                ? `Simulación: ${realisticSim.scenario.customersPerDay} cli/día × ${realisticSim.scenario.operatingDaysPerMonth}d × ${formatEUR(realisticSim.scenario.averageTicket)}`
                : 'Base 26 días/mes; supuestos en blanco hasta configuración',
            },
          ]
        : []),
      {
        label: 'Gasto Total de Compras (Neto)',
        value: formatEUR(totalSpend),
        note: `${db.purchases.length} líneas de compra en ${db.suppliers.length} proveedores`,
      },
      {
        label: 'Food Cost Medio Chimis',
        value: formatPct(avgChimiFoodCost),
        note: 'Calculado sobre escandallos vigentes (referencia preliminar o dinámica)',
      },
      {
        label: isPreOpening ? 'EBITDA Simulado (Esc. Realista)' : 'EBITDA Real del Período',
        value: isPreOpening
          ? realisticSim.result.isConfigured
            ? formatEUR(realisticSim.result.monthlyEbitda)
            : 'N/D'
          : formatEUR(financials.ebitda),
        note: isPreOpening
          ? `Simulación sobre costes fijos de ${formatEUR(financials.fixedCostsTotal)}/mes`
          : `Costes fijos aplicados: ${formatEUR(financials.fixedCostsTotal)}/mes`,
      },
      {
        label: 'Valoración de Inventario',
        value: formatEUR(totalStockVal),
        note: `Mermas ventana (${db.businessConfig.stockRotationWindowDays}d): ${formatEUR(totalWaste)}`,
      },
    ];

    const findings: string[] = [
      `[${modeBadgeText}] La estructura base de GUAY MIMAI (Calle General Margallo, 50 m², 7 empleados, ${db.businessConfig.operatingDaysPerMonth} días operativos/mes) parte de una inversión de referencia de ${formatEUR(financials.initialInvestmentTotal)} (traspaso de ${formatEUR(db.businessConfig.businessTransfer)}) y alquiler mensual de ${formatEUR(db.businessConfig.monthlyRent)}.`,
      avgChimiFoodCost !== null
        ? `Los 5 chimis principales presentan un Food Cost unitario promedio del ${avgChimiFoodCost.toFixed(1)}% (coste preliminar entre ${formatEUR(7.44)} y ${formatEUR(9.21)} frente a PVP de €15–€18), un nivel exigente que requiere control estricto de gramajes y negociación con proveedores.`
        : 'Escandallos de chimis pendientes de coste.',
      db.purchases.length > 0
        ? `Se han procesado ${db.purchases.length} líneas de compra reales por un importe neto de ${formatEUR(totalSpend)}, con ${abc.filter((a) => a.classification === 'A').length} artículos Clase A.`
        : 'Planificación activa en Preapertura: los costes unitarios de carta parten de las tarifas de proveedores configuradas y los escandallos base.',
      isPreOpening
        ? configuredSims.length > 0
          ? `Simulaciones de Preapertura configuradas (${configuredSims.length}/3): ${configuredSims
              .map(
                (s) =>
                  `${s.scenario.label} = ${formatEUR(s.result.monthlyRevenue)}/mes (${s.scenario.customersPerDay} cli/d, ticket ${formatEUR(s.scenario.averageTicket)}, EBITDA sim. ${formatEUR(s.result.monthlyEbitda)})`,
              )
              .join(' | ')}. Nota: todas estas cifras corresponden estrictamente a simulación y no a demanda real.`
          : 'Previsión de Preapertura: los 3 escenarios (Conservador, Realista y Optimista) mantienen 26 días operativos/mes y sus supuestos de clientes/día, ticket medio y mix en blanco hasta ser definidos por dirección.'
        : `El histórico real de ventas TPV suma ${formatEUR(financials.grossSalesActual)} brutos con un ticket medio real de ${formatEUR(financials.averageTicketActual)}.`,
    ];

    const problems =
      confirmedProblems.length > 0
        ? confirmedProblems.map((p) => `${p.title}: ${p.whatHappened} (${p.impactText})`)
        : ['No se registran problemas operativos confirmados sobre los datos actuales; revise los apartados pendientes de carga.'];

    const financialImplications = [
      isPreOpening
        ? realisticSim.result.isConfigured && realisticSim.result.breakEvenSalesMonthly !== null
          ? `(Simulación) En el escenario ${realisticSim.scenario.label}, con costes fijos registrados de ${formatEUR(financials.fixedCostsTotal)}/mes, el punto de equilibrio simulado se sitúa en ${formatEUR(realisticSim.result.breakEvenSalesMonthly)}/mes (~${realisticSim.result.breakEvenCustomersPerDay ?? '—'} clientes/día en 26 días operativos).`
          : `Los costes fijos actuales registrados ascienden a ${formatEUR(financials.fixedCostsTotal)}/mes (${financials.missingCostFields.length} partidas aún pendientes). Configure al menos un escenario en Previsión de Ventas para simular el punto de equilibrio y necesidades de compra.`
        : financials.breakEvenSalesMonthly !== null
        ? `Con los costes fijos configurados (${formatEUR(financials.fixedCostsTotal)}/mes), el punto de equilibrio mensual real se sitúa en ${formatEUR(financials.breakEvenSalesMonthly)} de venta neta.`
        : `Los costes fijos actuales registrados ascienden a ${formatEUR(financials.fixedCostsTotal)}/mes (${financials.missingCostFields.length} partidas aún pendientes de completar).`,
      missingItems.length > 0
        ? `Existen ${missingItems.length} brechas de información (${missingItems.slice(0, 3).map((m) => m.title).join('; ')}) que impiden calcular con precisión definitiva el retorno de los ${formatEUR(financials.initialInvestmentTotal)}.`
        : 'La trazabilidad financiera cuenta con todas las fuentes activas.',
    ];

    const recommendations = [
      'Cerrar los precios de venta definitivos de El Tiguere, Arepitas de yuca y toda la gama de bebidas (chinola, morir soñando y limonada) antes del arranque comercial.',
      'Desglosar los escandallos preliminares de los 5 chimis vinculando cada gramo de carne, pan de agua, queso y salsas a artículos reales de compra para controlar el Food Cost objetivo (≤ 35-38%).',
      isPreOpening
        ? 'Definir en Previsión de Ventas el tráfico diario esperado, ticket medio, mix por producto y tasa de acompañamiento para dimensionar las primeras compras de materia prima y plantilla.'
        : 'Fomentar la venta en combos (Chimi + Guarnición/Bebida de alto margen como papas fritas, chinola o limonada) para diluir el Food Cost unitario de la carne.',
      'Completar las partidas pendientes de personal (7 empleados), suministros y packaging en Gestión Financiera para obtener el Prime Cost y Break-even exactos.',
    ];

    const actionPriorities = [
      {
        priority: 'P1 · Inmediata',
        action: isPreOpening
          ? 'Configurar escenarios Conservador, Realista y Optimista (26 días/mes) en Previsión de Ventas'
          : 'Analizar desviaciones reales de margen en Ingeniería de Menú',
        owner: 'Dirección / Finanzas',
        impact: isPreOpening
          ? 'Simula necesidades de compra, inventario y punto de equilibrio'
          : 'Optimiza rentabilidad de carta',
      },
      {
        priority: 'P1 · Inmediata',
        action: 'Definir PVP de bebidas, Arepitas de yuca y confirmar El Tiguere',
        owner: 'Dirección / Operaciones',
        impact: 'Desbloquea margen completo de carta y combos',
      },
      {
        priority: 'P2 · Corto plazo',
        action: 'Completar tarifas y frecuencia de reparto de proveedores junto con los gastos de apertura y personal/suministros en Finanzas',
        owner: 'Compras / Control Financiero',
        impact: 'Consolida el presupuesto mensual de proveedores, la inversión de apertura y el Prime Cost',
      },
      {
        priority: 'P3 · Arranque operativo',
        action: 'Registrar recepciones APPCC de proveedores y activar control diario tras la inauguración',
        owner: 'Encargado de Turno',
        impact: 'Trazabilidad completa de inventario y costes reales',
      },
    ];

    let detailTable: ExecutiveReportPayload['detailTable'] = {
      title: 'Detalle de Rentabilidad Unitaria de Carta y Escandallos',
      headers: ['Producto', 'Categoría', 'PVP (€)', 'Coste Receta (€)', 'Food Cost %', 'Margen Bruto (€)'],
      rows: db.menuItems.map((m) => {
        const rm = recipeMetrics[m.id];
        return [
          m.name,
          m.category,
          m.sellingPrice !== null ? m.sellingPrice.toFixed(2) : 'Por definir',
          rm?.recipeCost !== null && rm?.recipeCost !== undefined ? rm.recipeCost.toFixed(2) : 'N/D',
          rm?.foodCostPct !== null && rm?.foodCostPct !== undefined ? `${rm.foodCostPct.toFixed(1)}%` : 'N/D',
          rm?.grossProfit !== null && rm?.grossProfit !== undefined ? rm.grossProfit.toFixed(2) : 'N/D',
        ];
      }),
    };

    if (selectedType === 'monthly_fin' && isPreOpening) {
      detailTable = {
        title: 'Resumen de Escenarios de Preapertura (Simulación — 26 días/mes)',
        headers: ['Escenario (Simulación)', 'Clientes/día', 'Ticket (€)', 'Venta Mensual (€)', 'Food Cost %', 'EBITDA Sim. (€)', 'Break-even cli/d'],
        rows: scenarioSims.map(({ scenario, result }) => [
          `${scenario.label} (Sim.)`,
          scenario.customersPerDay !== null ? scenario.customersPerDay : 'En blanco',
          scenario.averageTicket !== null ? scenario.averageTicket.toFixed(2) : 'En blanco',
          result.monthlyRevenue !== null ? result.monthlyRevenue.toFixed(2) : 'Sin configurar',
          result.effectiveFoodCostPct !== null ? `${result.effectiveFoodCostPct.toFixed(1)}%` : 'N/D',
          result.monthlyEbitda !== null ? result.monthlyEbitda.toFixed(2) : 'N/D',
          result.breakEvenCustomersPerDay !== null ? result.breakEvenCustomersPerDay : 'N/D',
        ]),
      };
    } else if (selectedType === 'suppliers') {
      detailTable = {
        title: 'Desempeño Comparado de Proveedores',
        headers: ['Proveedor', 'Gasto Neto (€)', 'Cuota %', 'Compras', 'Incidencias', 'Score'],
        rows: supplierMetrics.map((s) => [
          s.supplierName,
          s.totalNetSpend.toFixed(2),
          `${s.spendSharePct.toFixed(1)}%`,
          s.purchaseCount,
          s.incidentCount,
          s.compositeScore !== null ? `${s.compositeScore}/100` : 'Pendiente',
        ]),
      };
    } else if (selectedType === 'inventory') {
      detailTable = {
        title: `Situación de Inventario (${db.businessConfig.stockRotationWindowDays} días)`,
        headers: ['Artículo', 'Stock', 'Consumo/d', 'Cobertura', 'Pedido Sug.', 'Valor (€)'],
        rows: inventoryItems.map((i) => [
          i.product.name,
          `${i.product.currentStock} ${i.product.baseUnit}`,
          i.avgDailyConsumption,
          i.daysOfCoverage !== null ? `${i.daysOfCoverage}d` : 'N/D',
          `${i.recommendedOrderQty} ${i.product.baseUnit}`,
          i.inventoryValue !== null ? i.inventoryValue.toFixed(2) : 'N/D',
        ]),
      };
    } else if (selectedType === 'menu_eng') {
      if (isPreOpening) {
        detailTable = {
          title: 'Análisis Unitario Preapertura (Kasavana & Smith bloqueado sin ventas reales TPV)',
          headers: ['Producto', 'Categoría', 'PVP (€)', 'Coste Receta (€)', 'Margen Unit. (€)', 'Estado'],
          rows: db.menuItems.map((m) => {
            const rm = recipeMetrics[m.id];
            return [
              m.name,
              m.category,
              m.sellingPrice !== null ? m.sellingPrice.toFixed(2) : 'Por definir',
              rm?.recipeCost !== null && rm?.recipeCost !== undefined ? rm.recipeCost.toFixed(2) : 'N/D',
              rm?.grossProfit !== null && rm?.grossProfit !== undefined ? rm.grossProfit.toFixed(2) : 'N/D',
              'Preapertura (sin TPV)',
            ];
          }),
        };
      } else {
        detailTable = {
          title: 'Clasificación Kasavana & Smith (Ventas Reales TPV)',
          headers: ['Producto', 'Uds.', 'Pop. %', 'Margen Unit. (€)', 'Clasificación', 'Acción'],
          rows: menuEng.map((m) => [
            m.name,
            m.unitsSold,
            `${m.popularityPct.toFixed(1)}%`,
            m.contributionMargin !== null ? m.contributionMargin.toFixed(2) : 'N/D',
            m.classification,
            m.recommendations[0] || '',
          ]),
        };
      }
    }

    const executiveSummary = isPreOpening
      ? `Informe emitido en MODO PREAPERTURA para ${db.businessConfig.brandName} (${db.businessConfig.location}) — Período ${periodLabel}. A fecha ${nowStr}, no existen ventas reales de TPV (${db.salesRecords.length} registros); todas las proyecciones de demanda mostradas están etiquetadas explícitamente como Simulación sobre la base de ${db.businessConfig.operatingDaysPerMonth} días/mes. En datos reales, la plataforma consolida ${db.menuItems.length} referencias en carta, ${db.purchases.length} líneas de compra (${formatEUR(totalSpend)} netos), ${db.suppliers.length} proveedores y ${db.products.length} artículos en inventario (${formatEUR(totalStockVal)}).`
      : `Informe emitido en MODO OPERATIVO para ${db.businessConfig.brandName} (${db.businessConfig.location}) correspondiente al período ${periodLabel}. A fecha ${nowStr}, la plataforma consolida ${db.menuItems.length} referencias en carta, ${db.purchases.length} líneas de compra (${formatEUR(totalSpend)} netos), ${db.suppliers.length} proveedores, ${db.products.length} artículos en inventario (${formatEUR(totalStockVal)}) y ${db.salesRecords.length} registros reales de venta (${formatEUR(financials.netSalesActual)} netos). Se identifican ${confirmedProblems.length} problemas confirmados y ${missingItems.length} brechas de datos.`;

    return {
      title: `${titleMap[selectedType]} (${modeBadgeText})`,
      reportType: selectedType,
      periodLabel,
      generatedAt: nowStr,
      dataSources: sources,
      executiveSummary,
      kpis: baseKpis,
      findings,
      problems,
      financialImplications,
      recommendations,
      actionPriorities,
      detailTable,
    };
  }, [
    selectedType,
    periodLabel,
    isPreOpening,
    db,
    recipeMetrics,
    priceMetrics,
    supplierMetrics,
    inventoryItems,
    financials,
    alerts,
  ]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900">Informes Ejecutivos Automatizados</h2>
          <p className="text-sm text-slate-600">
            Informes redactados en español profesional de dirección F&B con distinción estricta entre cifras reales y simulaciones ({isPreOpening ? 'Modo Preapertura' : 'Modo Operativo'}).
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="text"
            value={periodLabel}
            onChange={(e) => setPeriodLabel(e.target.value)}
            placeholder="Período (ej. 2026-12)"
            className="rounded-md border border-slate-200 bg-white px-3 py-1.5 text-sm font-mono w-32"
          />
          <button
            type="button"
            onClick={() =>
              exportExecutiveReportToExcel(
                reportPayload,
                `guay_mimai_${selectedType}_${periodLabel}.xlsx`,
              )
            }
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            <FileSpreadsheet className="h-4 w-4 text-emerald-700" />
            Exportar Excel
          </button>
          <button
            type="button"
            onClick={() => setShowPresentation(true)}
            className="inline-flex items-center gap-1.5 rounded-md bg-[#CE1126] px-4 py-2 text-sm font-semibold text-white hover:bg-red-700"
          >
            <Presentation className="h-4 w-4" />
            Hacer Presentación
          </button>
          <button
            type="button"
            onClick={() =>
              exportExecutiveReportToPdf(
                reportPayload,
                `guay_mimai_${selectedType}_${periodLabel}.pdf`,
              )
            }
            className="inline-flex items-center gap-1.5 rounded-md bg-[#002D62] px-4 py-2 text-sm font-medium text-white hover:bg-blue-900"
          >
            <FileDown className="h-4 w-4" />
            Descargar PDF
          </button>
        </div>
      </div>

      {/* Report Selector Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {REPORT_TYPES.map((rt) => (
          <button
            key={rt.id}
            type="button"
            onClick={() => setSelectedType(rt.id)}
            className={`text-left rounded-lg border p-3.5 transition-colors ${
              selectedType === rt.id
                ? 'border-[#002D62] bg-blue-50/60'
                : 'border-slate-200 bg-white hover:bg-slate-50'
            }`}
          >
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
              <FileText className="h-4 w-4 text-[#002D62] shrink-0" />
              <span>{rt.title}</span>
            </div>
            <p className="mt-1 text-xs text-slate-500">{rt.subtitle}</p>
          </button>
        ))}
      </div>

      {/* Live Preview Document */}
      <div className="rounded-lg border border-slate-200 bg-white p-6 lg:p-8 space-y-6">
        <div className="border-b border-slate-200 pb-4 flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="text-xs font-semibold text-[#CE1126] uppercase tracking-wider">
              GUAY MIMAI · Dirección de Operaciones F&B · {isPreOpening ? 'MODO PREAPERTURA' : 'MODO OPERATIVO'}
            </div>
            <h3 className="text-2xl font-bold text-slate-900 mt-1">{reportPayload.title}</h3>
            <p className="text-xs text-slate-500 mt-1">
              Período: {reportPayload.periodLabel} · Generado: {reportPayload.generatedAt} · {db.businessConfig.location}
            </p>
          </div>
        </div>

        <section className="space-y-2">
          <h4 className="text-sm font-bold text-[#002D62]">1. Resumen Ejecutivo</h4>
          <p className="text-sm text-slate-700 leading-relaxed">{reportPayload.executiveSummary}</p>
        </section>

        <section className="space-y-2">
          <h4 className="text-sm font-bold text-[#002D62]">2. Indicadores Clave de Desempeño (KPIs)</h4>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-3">
            {reportPayload.kpis.map((k) => (
              <div key={k.label} className="rounded border border-slate-200 p-3">
                <div className="text-xs text-slate-500">{k.label}</div>
                <div className="mt-1 text-lg font-bold font-mono tabular-nums text-slate-900">{k.value}</div>
                <div className="mt-1 text-[11px] text-slate-500">{k.note}</div>
              </div>
            ))}
          </div>
        </section>

        {reportPayload.detailTable && reportPayload.detailTable.rows.length > 0 && (
          <section className="space-y-2">
            <h4 className="text-sm font-bold text-[#002D62]">3. {reportPayload.detailTable.title}</h4>
            <div className="overflow-x-auto border border-slate-200 rounded-md">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                  <tr>
                    {reportPayload.detailTable.headers.map((h) => (
                      <th key={h} className="px-3 py-2 font-medium">{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {reportPayload.detailTable.rows.map((row, idx) => (
                    <tr key={idx}>
                      {row.map((cell, ci) => (
                        <td key={ci} className="px-3 py-2 font-mono tabular-nums text-slate-800">
                          {cell}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <section className="space-y-2">
            <h4 className="text-sm font-bold text-[#002D62]">4. Hallazgos Principales</h4>
            <ul className="space-y-1.5 text-sm text-slate-700 list-disc pl-5">
              {reportPayload.findings.map((f, i) => (
                <li key={i}>{f}</li>
              ))}
            </ul>
          </section>
          <section className="space-y-2">
            <h4 className="text-sm font-bold text-[#CE1126]">5. Problemas Identificados</h4>
            <ul className="space-y-1.5 text-sm text-slate-700 list-disc pl-5">
              {reportPayload.problems.map((p, i) => (
                <li key={i}>{p}</li>
              ))}
            </ul>
          </section>
          <section className="space-y-2">
            <h4 className="text-sm font-bold text-[#002D62]">6. Implicaciones Financieras</h4>
            <ul className="space-y-1.5 text-sm text-slate-700 list-disc pl-5">
              {reportPayload.financialImplications.map((f, i) => (
                <li key={i}>{f}</li>
              ))}
            </ul>
          </section>
          <section className="space-y-2">
            <h4 className="text-sm font-bold text-[#002D62]">7. Recomendaciones Estratégicas</h4>
            <ul className="space-y-1.5 text-sm text-slate-700 list-disc pl-5">
              {reportPayload.recommendations.map((r, i) => (
                <li key={i}>{r}</li>
              ))}
            </ul>
          </section>
        </div>

        <section className="space-y-2">
          <h4 className="text-sm font-bold text-[#002D62]">8. Prioridades de Acción</h4>
          <div className="overflow-x-auto border border-slate-200 rounded-md">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                <tr>
                  <th className="px-3 py-2 font-medium">Prioridad</th>
                  <th className="px-3 py-2 font-medium">Acción Correctiva</th>
                  <th className="px-3 py-2 font-medium">Responsable</th>
                  <th className="px-3 py-2 font-medium">Impacto Esperado</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {reportPayload.actionPriorities.map((a, i) => (
                  <tr key={i}>
                    <td className="px-3 py-2 font-semibold text-[#CE1126]">{a.priority}</td>
                    <td className="px-3 py-2 text-slate-900">{a.action}</td>
                    <td className="px-3 py-2 text-slate-600">{a.owner}</td>
                    <td className="px-3 py-2 text-slate-700">{a.impact}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <div className="border-t border-slate-200 pt-3 text-xs text-slate-500">
          <strong>Fuentes de datos trazables:</strong> {reportPayload.dataSources.join(' · ')}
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
        periodLabel={periodLabel}
      />
    </div>
  );
}
