import React, { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, FileDown, Globe, Presentation, X } from 'lucide-react';
import { GuayMimaiDatabase, OperatingMode } from '../types/fb';
import {
  ComputedRecipeMetrics,
  ComputedSupplierMetrics,
  FinancialSummary,
  InventoryAnalysisItem,
  ProductPriceMetrics,
  SmartAlert,
  computeKraljicMatrix,
  computeScenarioProjection,
  formatEUR,
  formatPct,
  round2,
} from '../engine/calculations';
import {
  PresentationSlide,
  exportExecutivePresentationHtml,
  exportExecutivePresentationPdf,
} from '../utils/exporters';

export function PresentationModal({
  open,
  onClose,
  db,
  operatingMode,
  recipeMetrics,
  priceMetrics,
  supplierMetrics,
  inventoryItems,
  financials,
  alerts,
  periodLabel,
}: {
  open: boolean;
  onClose: () => void;
  db: GuayMimaiDatabase;
  operatingMode: OperatingMode;
  recipeMetrics: Record<string, ComputedRecipeMetrics>;
  priceMetrics: Record<string, ProductPriceMetrics>;
  supplierMetrics: ComputedSupplierMetrics[];
  inventoryItems: InventoryAnalysisItem[];
  financials: FinancialSummary;
  alerts: SmartAlert[];
  periodLabel: string;
}) {
  const [slideIdx, setSlideIdx] = useState(0);
  const [customTitle, setCustomTitle] = useState('Presentación Ejecutiva F&B — GUAY MIMAI');
  const [customNote, setCustomNote] = useState('');

  const isPreOpening = operatingMode === 'pre_opening';
  const modeLabel = isPreOpening ? 'MODO PREAPERTURA' : 'MODO OPERATIVO';

  const slides: PresentationSlide[] = useMemo(() => {
    const totalSpend = round2(db.purchases.reduce((s, p) => s + p.totalNetAmount, 0));
    const totalStockVal = round2(inventoryItems.reduce((s, i) => s + (i.inventoryValue || 0), 0));
    const totalWaste = round2(inventoryItems.reduce((s, i) => s + i.wasteCostWindow, 0));
    const kraljicItems = computeKraljicMatrix(db, priceMetrics);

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
    const realisticSim = scenarioSims.find((s) => s.scenario.id === 'realistic') ?? scenarioSims[1];

    const chimiItems = db.menuItems.filter((m) => m.category === 'Chimis');
    const avgChimiFc = (() => {
      const vals = chimiItems
        .map((c) => recipeMetrics[c.id]?.foodCostPct)
        .filter((v): v is number => v !== null && v !== undefined);
      return vals.length > 0 ? round2(vals.reduce((a, b) => a + b, 0) / vals.length) : null;
    })();

    const plannedMonthlySuppliers = round2(
      supplierMetrics.reduce((s, m) => s + (m.plannedMonthlyCostNet ?? 0), 0),
    );

    return [
      {
        id: 'cover',
        title: customTitle.trim() || 'Presentación Ejecutiva — GUAY MIMAI',
        subtitle: `${db.businessConfig.conceptSubtitle} · ${db.businessConfig.location} · ${modeLabel}`,
        kpis: [
          {
            label: 'Local y Superficie',
            value: `${db.businessConfig.premisesSqm} m²`,
            note: 'Fast-casual esquina dominicana',
          },
          {
            label: 'Inversión Ref.',
            value: formatEUR(financials.initialInvestmentTotal),
            note: `Traspaso ${formatEUR(db.businessConfig.businessTransfer)}`,
          },
          {
            label: 'Días Operativos / Mes',
            value: `${db.businessConfig.operatingDaysPerMonth} días`,
            note: `${db.businessConfig.workforceCount} empleados planificados`,
          },
          {
            label: 'Alquiler Mensual',
            value: formatEUR(db.businessConfig.monthlyRent),
            note: 'Calle General Margallo, Madrid',
          },
        ],
        bullets: [
          `Proyecto en ${modeLabel}: ${
            isPreOpening
              ? 'todas las proyecciones comerciales están etiquetadas como Simulación y separadas de compras/escandallos reales.'
              : `${db.salesRecords.length} registros reales TPV activos en el período.`
          }`,
          `Carta configurada con ${db.menuItems.length} referencias (Chimis, Guarniciones y Bebidas) y seguimiento de costes unitarios.`,
          customNote.trim()
            ? `Nota de dirección: ${customNote.trim()}`
            : `Equipamiento productivo: ${db.businessConfig.equipmentList.slice(0, 5).join(', ')}.`,
        ],
        callout: `Período analizado: ${periodLabel} · Datos 100% trazables al sistema operativo GUAY MIMAI.`,
      },
      {
        id: 'kpis',
        title: 'Indicadores Clave Reales y Estado del Negocio',
        subtitle: `Cifras reales registradas a fecha de corte (${modeLabel})`,
        kpis: [
          {
            label: isPreOpening ? 'Ventas Reales TPV' : 'Ingresos Netos Reales',
            value: formatEUR(financials.netSalesActual),
            note: isPreOpening ? '0 tickets (Preapertura)' : `${financials.transactionCountActual} uds.`,
          },
          {
            label: 'Compras Facturadas (Neto)',
            value: formatEUR(totalSpend),
            note: `${db.purchases.length} líneas en ${db.suppliers.length} prov.`,
          },
          {
            label: 'Valoración Inventario',
            value: formatEUR(totalStockVal),
            note: `Mermas (${db.businessConfig.stockRotationWindowDays}d): ${formatEUR(totalWaste)}`,
          },
          {
            label: 'Costes Fijos Mensuales',
            value: formatEUR(financials.fixedCostsTotal),
            note: `${financials.missingCostFields.length} partidas por completar`,
          },
        ],
        bullets: [
          `Recepciones de mercancía registradas: ${db.goodsReceipts.length} albaranes inspeccionados en control APPCC.`,
          `Catálogo maestro: ${db.products.length} artículos dados de alta y vinculados a inventarios/escandallos.`,
          `Alertas activas: ${alerts.length} (${alerts.filter((a) => a.kind === 'confirmed_problem').length} problemas confirmados, ${alerts.filter((a) => a.kind === 'missing_data').length} brechas de datos).`,
        ],
        callout:
          financials.missingCostFields.length > 0
            ? `Pendiente para trazabilidad P&L completa: ${financials.missingCostFields.join(', ')}.`
            : 'Estructura de costes fijos y operativos completa.',
      },
      {
        id: 'menu',
        title: 'Rentabilidad de Carta y Escandallos Base',
        subtitle: `PVP, Coste de Receta, Food Cost % y Margen Bruto unitario (Food Cost medio Chimis: ${formatPct(avgChimiFc)})`,
        table: {
          headers: ['Producto', 'Categoría', 'PVP (€)', 'Coste (€)', 'Food Cost %', 'Margen (€)', 'Margen %'],
          rows: db.menuItems.slice(0, 10).map((m) => {
            const rm = recipeMetrics[m.id];
            return [
              m.name,
              m.category,
              m.sellingPrice !== null ? formatEUR(m.sellingPrice) : 'Por definir',
              formatEUR(rm?.recipeCost),
              formatPct(rm?.foodCostPct),
              formatEUR(rm?.grossProfit),
              formatPct(rm?.grossMarginPct),
            ];
          }),
        },
        callout: `Objetivo Food Cost máximo configurado: ${db.businessConfig.alertThresholds.maxFoodCostPct}%. Los combos con bebida y guarnición diluyen el coste cárnico.`,
      },
      {
        id: 'suppliers_kraljic',
        title: 'Proveedores, Frecuencia de Compra y Matriz de Kraljic',
        subtitle: `Planificación de aprovisionamiento (${db.suppliers.length} proveedores · ${kraljicItems.length} artículos evaluados)`,
        kpis: [
          {
            label: 'Proveedores Homologados',
            value: String(db.suppliers.length),
            note: `${db.suppliers.reduce((s, x) => s + (x.catalogItems?.length ?? 0), 0)} refs. en tarifario`,
          },
          {
            label: 'Gasto Planificado / Mes',
            value: plannedMonthlySuppliers > 0 ? formatEUR(plannedMonthlySuppliers) : '—',
            note: 'Incluye frecuencia, portes y dto.',
          },
          {
            label: 'Artículos Estratégicos (Kraljic)',
            value: String(kraljicItems.filter((k) => k.quadrant === 'Estratégico').length),
            note: 'Alto impacto + alto riesgo',
          },
          {
            label: 'Cuello de Botella (Kraljic)',
            value: String(kraljicItems.filter((k) => k.quadrant === 'Cuello de Botella').length),
            note: 'Requieren stock seguridad / plan B',
          },
        ],
        table:
          supplierMetrics.length > 0
            ? {
                headers: ['Proveedor', 'Frecuencia/Mes', 'Coste Pedido Est.', 'Coste Mensual Est.', 'Facturado Real', 'Score'],
                rows: supplierMetrics.slice(0, 6).map((s) => [
                  s.supplierName,
                  s.plannedOrdersPerMonth !== null ? `${s.plannedOrdersPerMonth}x/mes` : 'N/D',
                  formatEUR(s.plannedOrderCostNet),
                  formatEUR(s.plannedMonthlyCostNet),
                  formatEUR(s.totalNetSpend),
                  s.compositeScore !== null ? `${s.compositeScore}/100` : 'Pendiente',
                ]),
              }
            : undefined,
        bullets:
          supplierMetrics.length === 0
            ? [
                'Aún no hay proveedores cargados en el directorio. Registre proveedores y su frecuencia mensual en Proveedores y Costes.',
                'La Matriz de Kraljic clasificará automáticamente cada ingrediente en Estratégico, Apalancado, Cuello de Botella o Rutinario.',
              ]
            : undefined,
      },
      {
        id: 'scenarios',
        title: isPreOpening
          ? 'Escenarios de Preapertura (Simulación)'
          : 'Proyección Financiera y Escenarios Comparados',
        subtitle: 'Simulaciones sobre base de 26 días operativos/mes (No constituye demanda real)',
        table: {
          headers: ['Escenario (Simulación)', 'Clientes/día', 'Ticket (€)', 'Venta Mensual (€)', 'Food Cost %', 'EBITDA Sim. (€)', 'Break-even cli/d'],
          rows: scenarioSims.map(({ scenario, result }) => [
            `${scenario.label} (Sim.)`,
            scenario.customersPerDay ?? 'En blanco',
            scenario.averageTicket !== null ? formatEUR(scenario.averageTicket) : 'En blanco',
            result.monthlyRevenue !== null ? formatEUR(result.monthlyRevenue) : 'Sin configurar',
            formatPct(result.effectiveFoodCostPct),
            result.monthlyEbitda !== null ? formatEUR(result.monthlyEbitda) : 'N/D',
            result.breakEvenCustomersPerDay !== null ? `${result.breakEvenCustomersPerDay}/d` : 'N/D',
          ]),
        },
        callout: realisticSim.result.isConfigured
          ? `Escenario Realista (Simulación): ${formatEUR(realisticSim.result.monthlyRevenue)}/mes · Payback estimado: ${realisticSim.result.paybackMonths ?? '—'} meses.`
          : 'Configure clientes/día y ticket medio en Previsión de Ventas para activar las simulaciones de rentabilidad.',
      },
      {
        id: 'roadmap',
        title: 'Prioridades de Acción y Próximos Pasos',
        subtitle: 'Hoja de ruta operativa y financiera de GUAY MIMAI',
        bullets: [
          '1. Cerrar PVP definitivos pendientes (bebidas, Arepitas de yuca y confirmar El Tiguere) para completar el margen de toda la carta.',
          '2. Cargar tarifas reales de proveedores homologados (carnes, pan de agua, queso y bebidas) y vincular sus artículos a los escandallos.',
          '3. Completar partidas de personal (7 empleados), suministros y packaging en Gestión Financiera para obtener el Prime Cost real.',
          '4. Registrar recepciones de mercancía con control de temperatura/lotes y actualizar inventario diario.',
          isPreOpening
            ? '5. Importar el primer cierre TPV tras la inauguración para transicionar automáticamente a Modo Operativo y desbloquear Menu Engineering.'
            : '5. Revisar semanalmente la matriz Kasavana & Smith para impulsar Stars y reformular Dogs/Plowhorses.',
        ],
        callout: `GUAY MIMAI · ${db.businessConfig.location} · Presentación ejecutiva lista para comité de dirección e inversores.`,
      },
    ];
  }, [
    customTitle,
    customNote,
    db,
    operatingMode,
    isPreOpening,
    modeLabel,
    recipeMetrics,
    priceMetrics,
    supplierMetrics,
    inventoryItems,
    financials,
    alerts,
    periodLabel,
  ]);

  if (!open) return null;

  const activeSlide = slides[slideIdx] ?? slides[0];
  const meta = {
    brandName: db.businessConfig.brandName,
    modeLabel,
    periodLabel,
    location: db.businessConfig.location,
    generatedAt: new Date().toLocaleString('es-ES'),
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/75 flex items-center justify-center p-3 lg:p-6">
      <div className="bg-white rounded-xl shadow-2xl w-full max-w-6xl max-h-[94vh] flex flex-col overflow-hidden border border-slate-200">
        {/* Top Modal Controls */}
        <div className="px-5 py-3.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Presentation className="h-5 w-5 text-[#002D62]" />
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                Constructor de Presentación Ejecutiva ({slides.length} diapositivas 16:9)
              </h3>
              <p className="text-xs text-slate-500">
                Personaliza el título o nota de dirección y descarga tu presentación lista para exponer.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() =>
                exportExecutivePresentationHtml(
                  slides,
                  meta,
                  `guay_mimai_presentacion_${periodLabel}.html`,
                )
              }
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <Globe className="h-3.5 w-3.5 text-[#002D62]" />
              Descargar HTML Interactivo
            </button>
            <button
              type="button"
              onClick={() =>
                exportExecutivePresentationPdf(
                  slides,
                  meta,
                  `guay_mimai_presentacion_${periodLabel}.pdf`,
                )
              }
              className="inline-flex items-center gap-1.5 rounded-md bg-[#CE1126] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-red-700"
            >
              <FileDown className="h-3.5 w-3.5" />
              Descargar Presentación PDF (16:9)
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-md text-slate-500 hover:bg-slate-200"
              aria-label="Cerrar presentación"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Customizer Bar */}
        <div className="px-5 py-2.5 bg-white border-b border-slate-200 grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
          <input
            value={customTitle}
            onChange={(e) => setCustomTitle(e.target.value)}
            placeholder="Título principal de portada..."
            className="rounded-md border border-slate-200 px-3 py-1.5"
          />
          <input
            value={customNote}
            onChange={(e) => setCustomNote(e.target.value)}
            placeholder="Nota ejecutiva o mensaje clave para portada (opcional)..."
            className="rounded-md border border-slate-200 px-3 py-1.5"
          />
        </div>

        {/* 16:9 Slide Stage */}
        <div className="flex-1 overflow-y-auto bg-slate-900 p-4 lg:p-6 flex flex-col items-center justify-center">
          <div className="w-full max-w-4xl aspect-[16/9] bg-white rounded-lg shadow-xl overflow-hidden flex flex-col border border-slate-700">
            {/* Slide Header */}
            <div className="bg-[#002D62] text-white px-7 py-4 border-b-4 border-[#CE1126] flex items-center justify-between gap-4">
              <div>
                <h4 className="text-lg lg:text-xl font-bold leading-tight">{activeSlide.title}</h4>
                <p className="text-xs text-blue-200 mt-0.5">{activeSlide.subtitle}</p>
              </div>
              <div className="text-right text-xs text-blue-100 shrink-0">
                <div className="font-semibold">{db.businessConfig.brandName} · {modeLabel}</div>
                <div className="font-mono mt-0.5">
                  Diapositiva {slideIdx + 1} / {slides.length}
                </div>
              </div>
            </div>

            {/* Slide Body */}
            <div className="flex-1 p-6 overflow-y-auto space-y-4 flex flex-col">
              {activeSlide.kpis && activeSlide.kpis.length > 0 && (
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                  {activeSlide.kpis.map((k) => (
                    <div key={k.label} className="rounded-md border border-slate-200 bg-slate-50 p-3">
                      <div className="text-[11px] text-slate-500">{k.label}</div>
                      <div className="text-lg font-bold font-mono tabular-nums text-[#002D62] mt-1">
                        {k.value}
                      </div>
                      {k.note && <div className="text-[11px] text-slate-600 mt-0.5">{k.note}</div>}
                    </div>
                  ))}
                </div>
              )}

              {activeSlide.table && activeSlide.table.rows.length > 0 && (
                <div className="overflow-x-auto border border-slate-200 rounded-md">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-[#002D62] text-white">
                      <tr>
                        {activeSlide.table.headers.map((h) => (
                          <th key={h} className="px-3 py-1.5 font-medium">{h}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {activeSlide.table.rows.map((r, ri) => (
                        <tr key={ri}>
                          {r.map((c, ci) => (
                            <td key={ci} className="px-3 py-1.5 font-mono tabular-nums text-slate-800">
                              {c}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {activeSlide.bullets && activeSlide.bullets.length > 0 && (
                <ul className="space-y-1.5 text-sm text-slate-700 list-disc pl-5">
                  {activeSlide.bullets.map((b, bi) => (
                    <li key={bi}>{b}</li>
                  ))}
                </ul>
              )}

              {activeSlide.callout && (
                <div className="mt-auto rounded-md border border-blue-200 bg-blue-50 px-4 py-2.5 text-xs font-semibold text-[#002D62]">
                  {activeSlide.callout}
                </div>
              )}
            </div>

            {/* Slide Footer */}
            <div className="px-7 py-2 border-t border-slate-200 text-[11px] text-slate-400 flex items-center justify-between">
              <span>{db.businessConfig.location} · Período {periodLabel}</span>
              <span>{meta.generatedAt}</span>
            </div>
          </div>
        </div>

        {/* Slide Navigator Footer */}
        <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={() => setSlideIdx((i) => (i - 1 + slides.length) % slides.length)}
            className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
          >
            <ChevronLeft className="h-4 w-4" />
            Anterior
          </button>

          <div className="flex items-center gap-1.5 overflow-x-auto">
            {slides.map((s, idx) => (
              <button
                key={s.id}
                type="button"
                onClick={() => setSlideIdx(idx)}
                className={`px-2.5 py-1 rounded text-xs font-medium whitespace-nowrap ${
                  idx === slideIdx
                    ? 'bg-[#002D62] text-white'
                    : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-100'
                }`}
              >
                {idx + 1}. {s.id === 'cover' ? 'Portada' : s.id === 'kpis' ? 'KPIs' : s.id === 'menu' ? 'Carta' : s.id === 'suppliers_kraljic' ? 'Kraljic' : s.id === 'scenarios' ? 'Escenarios' : 'Roadmap'}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setSlideIdx((i) => (i + 1) % slides.length)}
            className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
          >
            Siguiente
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );
}
