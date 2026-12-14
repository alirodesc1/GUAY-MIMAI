import React, { useMemo, useState } from 'react';
import { Download, Lock } from 'lucide-react';
import { GuayMimaiDatabase, NavSectionId, OperatingMode } from '../types/fb';
import { ComputedRecipeMetrics, computeMenuEngineering, formatEUR, formatPct } from '../engine/calculations';
import { MenuEngineeringScatter } from '../components/Charts';
import { exportRowsToExcel } from '../utils/exporters';

const CLASS_STYLES: Record<string, string> = {
  Star: 'text-emerald-700 font-semibold',
  Plowhorse: 'text-amber-700 font-semibold',
  Puzzle: 'text-blue-700 font-semibold',
  Dog: 'text-[#CE1126] font-semibold',
  'Insufficient Data': 'text-slate-400',
};

export function MenuEngineeringModule({
  db,
  operatingMode,
  recipeMetrics,
  onUpdateDb,
  onNavigate,
}: {
  db: GuayMimaiDatabase;
  operatingMode: OperatingMode;
  recipeMetrics: Record<string, ComputedRecipeMetrics>;
  onUpdateDb: (updater: (prev: GuayMimaiDatabase) => GuayMimaiDatabase) => void;
  onNavigate: (section: NavSectionId) => void;
}) {
  const [catFilter, setCatFilter] = useState('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  const scopedSales = useMemo(
    () =>
      db.salesRecords.filter((s) => {
        if (dateFrom && s.date < dateFrom) return false;
        if (dateTo && s.date > dateTo) return false;
        return true;
      }),
    [db.salesRecords, dateFrom, dateTo],
  );

  const items = useMemo(
    () =>
      computeMenuEngineering(
        db.menuItems,
        recipeMetrics,
        scopedSales,
        db.businessConfig.menuEngineeringPopularityFactor,
        catFilter,
      ),
    [db.menuItems, recipeMetrics, scopedSales, db.businessConfig.menuEngineeringPopularityFactor, catFilter],
  );

  const analyzableCount = items.filter((i) => i.classification !== 'Insufficient Data').length;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900">Ingeniería de Menú (Kasavana & Smith)</h2>
          <p className="text-sm text-slate-600">
            Clasificación matricial por Popularidad real y Margen de Contribución. No utiliza demanda simulada.
          </p>
        </div>
        {operatingMode === 'operational' && (
          <div className="flex flex-wrap items-center gap-2">
            <label className="text-xs text-slate-600 flex items-center gap-1.5 bg-white border border-slate-200 rounded-md px-3 py-1.5">
              Índice popularidad (%):
              <input
                type="number"
                min="50"
                max="100"
                value={Math.round(db.businessConfig.menuEngineeringPopularityFactor * 100)}
                onChange={(e) =>
                  onUpdateDb((prev) => ({
                    ...prev,
                    businessConfig: {
                      ...prev.businessConfig,
                      menuEngineeringPopularityFactor: Math.max(
                        0.5,
                        Math.min(1, (Number(e.target.value) || 70) / 100),
                      ),
                    },
                  }))
                }
                className="w-12 font-mono text-right border-b border-slate-300"
              />
            </label>
            <button
              type="button"
              onClick={() =>
                exportRowsToExcel(
                  [
                    {
                      sheetName: 'Menu_Engineering',
                      rows: items.map((i) => ({
                        Producto: i.name,
                        Categoria: i.category,
                        Unidades_Vendidas: i.unitsSold,
                        Popularidad_Pct: i.popularityPct,
                        PVP_EUR: i.sellingPrice ?? 'N/D',
                        Coste_Receta_EUR: i.recipeCost ?? 'N/D',
                        Margen_Contribucion_EUR: i.contributionMargin ?? 'N/D',
                        Food_Cost_Pct: i.foodCostPct ?? 'N/D',
                        Clasificacion: i.classification,
                        Recomendaciones: i.recommendations.join(' | '),
                      })),
                    },
                  ],
                  'guay_mimai_menu_engineering.xlsx',
                )
              }
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700"
            >
              <Download className="h-4 w-4" />
              Exportar Excel
            </button>
          </div>
        )}
      </div>

      {operatingMode === 'pre_opening' ? (
        <div className="rounded-lg border border-slate-200 bg-white p-8 space-y-4">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-slate-100 text-[#002D62] shrink-0">
              <Lock className="h-5 w-5" />
            </div>
            <div>
              <div className="text-xs font-semibold text-[#002D62]">MODO PREAPERTURA</div>
              <h3 className="text-base font-bold text-slate-900 mt-0.5">
                Ingeniería de Menú real en espera de datos de ventas TPV
              </h3>
              <p className="text-sm text-slate-600 mt-1 leading-relaxed max-w-2xl">
                En etapa de Preapertura, GUAY MIMAI trabaja con tus PVP, costes de escandallo y margen bruto unitario por plato sin suponer popularidad ficticia. La matriz Kasavana & Smith se activará automáticamente cuando el restaurante opere con ventas reales.
              </p>
              <div className="mt-4 flex flex-wrap gap-3">
                <button
                  type="button"
                  onClick={() => onNavigate('menu')}
                  className="rounded-md bg-[#002D62] px-4 py-2 text-sm font-medium text-white hover:bg-blue-900"
                >
                  Configurar PVP y Margen de Chimis
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('escandallos')}
                  className="rounded-md border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Revisar Escandallos
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('forecasting')}
                  className="rounded-md border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Simular demanda en Preapertura
                </button>
              </div>
            </div>
          </div>

          {/* Static Reference Margins Preview (non-popularity) */}
          <div className="border-t border-slate-200 pt-4">
            <div className="text-xs font-semibold text-slate-700 mb-2">
              Referencia previa de márgenes unitarios (sin clasificación de popularidad todavía)
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                  <tr>
                    <th className="px-3 py-2 font-medium">Producto</th>
                    <th className="px-3 py-2 font-medium">Categoría</th>
                    <th className="px-3 py-2 font-medium text-right">PVP</th>
                    <th className="px-3 py-2 font-medium text-right">Coste Receta</th>
                    <th className="px-3 py-2 font-medium text-right">Margen Unit. Teórico</th>
                    <th className="px-3 py-2 font-medium text-right">Food Cost %</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {db.menuItems.map((m) => {
                    const rm = recipeMetrics[m.id];
                    return (
                      <tr key={m.id}>
                        <td className="px-3 py-2 font-medium text-slate-900">{m.name}</td>
                        <td className="px-3 py-2 text-slate-600">{m.category}</td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums">
                          {formatEUR(m.sellingPrice)}
                        </td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums">
                          {formatEUR(rm?.recipeCost)}
                        </td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums font-semibold text-[#002D62]">
                          {formatEUR(rm?.grossProfit)}
                        </td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums">
                          {formatPct(rm?.foodCostPct)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : (
        <>
          <div className="rounded-lg border border-slate-200 bg-white p-3.5 flex flex-wrap items-center gap-3">
            <select
              value={catFilter}
              onChange={(e) => setCatFilter(e.target.value)}
              className="rounded-md border border-slate-200 px-3 py-1.5 text-sm"
            >
              <option value="all">Todas las categorías</option>
              <option value="Chimis">Chimis</option>
              <option value="Sides">Guarniciones</option>
              <option value="Beverages">Bebidas</option>
            </select>
            <input
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              className="rounded-md border border-slate-200 px-2.5 py-1.5 text-sm"
            />
            <input
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              className="rounded-md border border-slate-200 px-2.5 py-1.5 text-sm"
            />
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            {(['Star', 'Plowhorse', 'Puzzle', 'Dog'] as const).map((cls) => {
              const count = items.filter((i) => i.classification === cls).length;
              const desc =
                cls === 'Star'
                  ? 'Alta popularidad · Alto margen'
                  : cls === 'Plowhorse'
                  ? 'Alta popularidad · Bajo margen'
                  : cls === 'Puzzle'
                  ? 'Baja popularidad · Alto margen'
                  : 'Baja popularidad · Bajo margen';
              return (
                <div key={cls} className="rounded-lg border border-slate-200 bg-white p-4">
                  <div className={`text-xs ${CLASS_STYLES[cls]}`}>{cls}</div>
                  <div className="mt-1 text-2xl font-bold font-mono tabular-nums text-slate-900">{count}</div>
                  <div className="text-xs text-slate-500 mt-0.5">{desc}</div>
                </div>
              );
            })}
          </div>

          <div className="rounded-lg border border-slate-200 bg-white p-5">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <h3 className="text-sm font-semibold text-slate-900">Matriz visual de Ingeniería de Menú</h3>
              {analyzableCount > 0 && (
                <span className="text-xs text-slate-500 font-mono tabular-nums">
                  Umbral popularidad: {items[0]?.popularityBenchmarkPct}% · Margen medio ponderado:{' '}
                  {formatEUR(items[0]?.avgContributionMargin)}
                </span>
              )}
            </div>
            <MenuEngineeringScatter items={items} />
          </div>

          <div className="rounded-lg border border-slate-200 bg-white overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs text-slate-600 border-b border-slate-200">
                <tr>
                  <th className="px-4 py-2.5 font-medium">Producto</th>
                  <th className="px-4 py-2.5 font-medium text-right">Uds.</th>
                  <th className="px-4 py-2.5 font-medium text-right">Pop. %</th>
                  <th className="px-4 py-2.5 font-medium text-right">Ingresos</th>
                  <th className="px-4 py-2.5 font-medium text-right">Coste Receta</th>
                  <th className="px-4 py-2.5 font-medium text-right">Margen Unit.</th>
                  <th className="px-4 py-2.5 font-medium text-right">FC %</th>
                  <th className="px-4 py-2.5 font-medium">Clasificación</th>
                  <th className="px-4 py-2.5 font-medium">Acción recomendada</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {items.map((i) => (
                  <tr key={i.menuItemId} className="hover:bg-slate-50">
                    <td className="px-4 py-2.5 font-medium text-slate-900">
                      {i.name}
                      <div className="text-xs font-normal text-slate-500">{i.category}</div>
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums">{i.unitsSold}</td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums">{formatPct(i.popularityPct)}</td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums">{formatEUR(i.totalRevenue)}</td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums">{formatEUR(i.recipeCost)}</td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums font-semibold">
                      {formatEUR(i.contributionMargin)}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums">{formatPct(i.foodCostPct)}</td>
                    <td className={`px-4 py-2.5 text-xs ${CLASS_STYLES[i.classification]}`}>
                      {i.classification}
                    </td>
                    <td className="px-4 py-2.5 text-xs text-slate-600 max-w-xs">
                      {i.recommendations[0]}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
