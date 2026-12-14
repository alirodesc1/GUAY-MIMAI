import React, { useMemo, useState } from 'react';
import { Download, Grid2X2 } from 'lucide-react';
import { GuayMimaiDatabase } from '../types/fb';
import {
  KraljicItem,
  KraljicQuadrant,
  ProductPriceMetrics,
  computeKraljicMatrix,
  formatEUR,
} from '../engine/calculations';
import { EmptyState } from '../components/EmptyState';
import { exportRowsToExcel } from '../utils/exporters';

const QUADRANT_INFO: Record<
  KraljicQuadrant,
  { color: string; bg: string; summary: string; strategy: string }
> = {
  Estratégico: {
    color: 'text-[#CE1126]',
    bg: 'bg-red-50/70 border-red-200',
    summary: 'Alto impacto en margen/carta y alto riesgo de suministro.',
    strategy: 'Alianzas estables, contratos de tarifa, 2º proveedor homologado y stock de seguridad.',
  },
  Apalancado: {
    color: 'text-[#002D62]',
    bg: 'bg-blue-50/70 border-blue-200',
    summary: 'Alto impacto en gasto pero múltiples proveedores disponibles.',
    strategy: 'Competencia entre proveedores, licitación periódica, rappels y compra por volumen.',
  },
  'Cuello de Botella': {
    color: 'text-amber-700',
    bg: 'bg-amber-50/70 border-amber-200',
    summary: 'Menor peso en gasto pero difícil sustitución o riesgo de rotura.',
    strategy: 'Stock tampón preventivo, vigilancia de lead time y búsqueda de sustitutos técnicos.',
  },
  Rutinario: {
    color: 'text-emerald-700',
    bg: 'bg-emerald-50/60 border-emerald-200',
    summary: 'Bajo impacto en resultado y suministro abundante.',
    strategy: 'Simplificar pedidos, consolidar entregas semanales y automatizar reposición.',
  },
};

export function KraljicModule({
  db,
  priceMetrics,
  onUpdateDb,
  onGoToProducts,
}: {
  db: GuayMimaiDatabase;
  priceMetrics: Record<string, ProductPriceMetrics>;
  onUpdateDb: (updater: (prev: GuayMimaiDatabase) => GuayMimaiDatabase) => void;
  onGoToProducts: () => void;
}) {
  const [quadrantFilter, setQuadrantFilter] = useState<'all' | KraljicQuadrant>('all');
  const [selectedProductId, setSelectedProductId] = useState<string | null>(null);

  const items: KraljicItem[] = useMemo(
    () => computeKraljicMatrix(db, priceMetrics),
    [db, priceMetrics],
  );

  const filtered = useMemo(
    () => items.filter((i) => quadrantFilter === 'all' || i.quadrant === quadrantFilter),
    [items, quadrantFilter],
  );

  const selectedItem = items.find((i) => i.productId === selectedProductId) ?? items[0];

  const updateProductKraljic = (
    productId: string,
    patch: { profitImpactScore?: number | null; supplyRiskScore?: number | null; strategicNote?: string },
  ) => {
    onUpdateDb((prev) => ({
      ...prev,
      products: prev.products.map((p) =>
        p.id === productId
          ? {
              ...p,
              kraljicManual: {
                ...(p.kraljicManual ?? {}),
                ...patch,
              },
            }
          : p,
      ),
    }));
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900">Matriz de Kraljic — Compras Estratégicas</h2>
          <p className="text-sm text-slate-600">
            Clasificación de artículos según Impacto en el Negocio (gasto y uso en recetas) frente a Riesgo de Suministro (dependencia, lead time y volatilidad).
          </p>
        </div>
        <button
          type="button"
          onClick={() =>
            exportRowsToExcel(
              [
                {
                  sheetName: 'Matriz_Kraljic',
                  rows: items.map((i) => ({
                    Articulo: i.productName,
                    Familia: i.family,
                    Cuadrante: i.quadrant,
                    Impacto_Negocio_0_100: i.profitImpactScore,
                    Riesgo_Suministro_0_100: i.supplyRiskScore,
                    Gasto_EUR: i.annualOrTotalSpend,
                    Recetas_Vinculadas: i.recipeUsageCount,
                    Estrategia_Recomendada: i.strategyRecommendation,
                    Nota: i.strategicNote,
                  })),
                },
              ],
              'guay_mimai_matriz_kraljic.xlsx',
            )
          }
          className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
        >
          <Download className="h-4 w-4" />
          Exportar Kraljic
        </button>
      </div>

      {/* 4 Quadrants Summary */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {(['Estratégico', 'Apalancado', 'Cuello de Botella', 'Rutinario'] as KraljicQuadrant[]).map((q) => {
          const count = items.filter((i) => i.quadrant === q).length;
          const info = QUADRANT_INFO[q];
          const active = quadrantFilter === q;
          return (
            <button
              key={q}
              type="button"
              onClick={() => setQuadrantFilter(active ? 'all' : q)}
              className={`text-left rounded-lg border p-4 transition-all ${
                active ? `${info.bg} ring-1 ring-slate-400` : 'border-slate-200 bg-white hover:bg-slate-50'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className={`text-xs font-bold ${info.color}`}>{q}</span>
                <span className="font-mono font-bold text-lg text-slate-900">{count}</span>
              </div>
              <p className="text-[11px] text-slate-600 mt-1">{info.summary}</p>
            </button>
          );
        })}
      </div>

      {items.length === 0 ? (
        <EmptyState
          title="Sin artículos en el catálogo para clasificar en Kraljic"
          description="Agregue sus materias primas y artículos en Maestro de Artículos con su proveedor principal y precio de tarifa para generar automáticamente la Matriz de Kraljic."
          actionLabel="Ir a Artículos y Ficha"
          onAction={onGoToProducts}
        />
      ) : (
        <>
          {/* Interactive SVG Quadrant Chart + Strategy Card */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="lg:col-span-2 rounded-lg border border-slate-200 bg-white p-5">
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                  <Grid2X2 className="h-4 w-4 text-[#002D62]" />
                  Mapa Visual 2×2 de Kraljic (Riesgo vs Impacto)
                </h3>
                <span className="text-xs text-slate-500">Haga clic en un punto para inspeccionar</span>
              </div>

              <svg viewBox="0 0 600 340" className="w-full h-72 select-none">
                {/* 4 Quadrant Backgrounds */}
                <rect x="60" y="20" width="250" height="140" fill="#EFF6FF" opacity="0.6" />
                <rect x="310" y="20" width="260" height="140" fill="#FEF2F2" opacity="0.65" />
                <rect x="60" y="160" width="250" height="140" fill="#ECFDF5" opacity="0.6" />
                <rect x="310" y="160" width="260" height="140" fill="#FFFBEB" opacity="0.65" />

                {/* Quadrant labels */}
                <text x="72" y="38" fontSize="11" fontWeight="700" fill="#002D62">APALANCADOS</text>
                <text x="558" y="38" textAnchor="end" fontSize="11" fontWeight="700" fill="#CE1126">ESTRATÉGICOS</text>
                <text x="72" y="290" fontSize="11" fontWeight="700" fill="#047857">RUTINARIOS</text>
                <text x="558" y="290" textAnchor="end" fontSize="11" fontWeight="700" fill="#B45309">CUELLO DE BOTELLA</text>

                {/* Dividing axes at 50/50 */}
                <line x1="310" y1="20" x2="310" y2="300" stroke="#94A3B8" strokeDasharray="4 4" />
                <line x1="60" y1="160" x2="570" y2="160" stroke="#94A3B8" strokeDasharray="4 4" />
                <rect x="60" y="20" width="510" height="280" fill="none" stroke="#CBD5E1" />

                {/* Axis titles */}
                <text x="315" y="325" textAnchor="middle" fontSize="11" fill="#475569">
                  Riesgo de Suministro (0 → 100)
                </text>
                <text
                  x="20"
                  y="160"
                  textAnchor="middle"
                  fontSize="11"
                  fill="#475569"
                  transform="rotate(-90 20 160)"
                >
                  Impacto en Negocio (0 → 100)
                </text>

                {/* Plot products */}
                {items.map((it) => {
                  const cx = 60 + (Math.min(100, Math.max(0, it.supplyRiskScore)) / 100) * 510;
                  const cy = 300 - (Math.min(100, Math.max(0, it.profitImpactScore)) / 100) * 280;
                  const isSel = selectedItem?.productId === it.productId;
                  const fill =
                    it.quadrant === 'Estratégico'
                      ? '#CE1126'
                      : it.quadrant === 'Apalancado'
                      ? '#002D62'
                      : it.quadrant === 'Cuello de Botella'
                      ? '#D97706'
                      : '#059669';
                  return (
                    <g
                      key={it.productId}
                      className="cursor-pointer"
                      onClick={() => setSelectedProductId(it.productId)}
                    >
                      <circle
                        cx={cx}
                        cy={cy}
                        r={isSel ? 8 : 6}
                        fill={fill}
                        stroke="#fff"
                        strokeWidth={2}
                      />
                      <text x={cx} y={cy - 10} textAnchor="middle" fontSize="9.5" fontWeight={isSel ? '700' : '500'} fill="#0F172A">
                        {it.productName.slice(0, 18)}
                      </text>
                    </g>
                  );
                })}
              </svg>
            </div>

            {selectedItem && (
              <div className="rounded-lg border border-slate-200 bg-white p-5 flex flex-col justify-between space-y-4">
                <div className="space-y-3">
                  <div className="text-xs font-bold uppercase tracking-wide text-[#002D62]">
                    Detalle Estratégico
                  </div>
                  <div>
                    <h4 className="text-lg font-bold text-slate-900">{selectedItem.productName}</h4>
                    <div className={`text-xs font-semibold mt-0.5 ${QUADRANT_INFO[selectedItem.quadrant].color}`}>
                      Cuadrante: {selectedItem.quadrant}
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-3 text-xs border-y border-slate-100 py-3">
                    <div>
                      <div className="text-slate-500">Impacto Negocio</div>
                      <div className="font-mono font-bold text-slate-900">
                        {selectedItem.profitImpactScore}/100 ({selectedItem.profitImpactSource === 'manual' ? 'Manual' : 'Auto'})
                      </div>
                    </div>
                    <div>
                      <div className="text-slate-500">Riesgo Suministro</div>
                      <div className="font-mono font-bold text-slate-900">
                        {selectedItem.supplyRiskScore}/100 ({selectedItem.supplyRiskSource === 'manual' ? 'Manual' : 'Auto'})
                      </div>
                    </div>
                    <div>
                      <div className="text-slate-500">Gasto Facturado</div>
                      <div className="font-mono font-semibold text-slate-800">{formatEUR(selectedItem.annualOrTotalSpend)}</div>
                    </div>
                    <div>
                      <div className="text-slate-500">Escandallos Vinculados</div>
                      <div className="font-mono font-semibold text-slate-800">{selectedItem.recipeUsageCount} platos</div>
                    </div>
                  </div>
                  <div className="text-xs text-slate-700 leading-relaxed">
                    <strong className="block text-slate-900 mb-1">Estrategia recomendada:</strong>
                    {selectedItem.strategyRecommendation}
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Interactive Kraljic Scoring Table */}
          <div className="rounded-lg border border-slate-200 bg-white overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                <tr>
                  <th className="px-4 py-2.5 font-medium">Artículo</th>
                  <th className="px-4 py-2.5 font-medium">Cuadrante</th>
                  <th className="px-4 py-2.5 font-medium text-right">Gasto (€)</th>
                  <th className="px-4 py-2.5 font-medium text-right">Recetas</th>
                  <th className="px-4 py-2.5 font-medium text-center">Impacto Manual (1-10)</th>
                  <th className="px-4 py-2.5 font-medium text-center">Riesgo Manual (1-10)</th>
                  <th className="px-4 py-2.5 font-medium">Estrategia</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((it) => {
                  const prod = db.products.find((p) => p.id === it.productId);
                  return (
                    <tr
                      key={it.productId}
                      onClick={() => setSelectedProductId(it.productId)}
                      className="hover:bg-slate-50 cursor-pointer"
                    >
                      <td className="px-4 py-2.5 font-semibold text-slate-900">
                        {it.productName}
                        <div className="text-[11px] font-normal text-slate-500">{it.family}</div>
                      </td>
                      <td className={`px-4 py-2.5 font-bold ${QUADRANT_INFO[it.quadrant].color}`}>
                        {it.quadrant}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono">{formatEUR(it.annualOrTotalSpend)}</td>
                      <td className="px-4 py-2.5 text-right font-mono">{it.recipeUsageCount}</td>
                      <td className="px-4 py-2.5 text-center" onClick={(e) => e.stopPropagation()}>
                        <input
                          type="number"
                          min="1"
                          max="10"
                          placeholder={String(Math.round(it.profitImpactScore / 10))}
                          value={prod?.kraljicManual?.profitImpactScore ?? ''}
                          onChange={(e) =>
                            updateProductKraljic(it.productId, {
                              profitImpactScore: e.target.value === '' ? null : Number(e.target.value),
                            })
                          }
                          className="w-16 rounded border border-slate-200 px-2 py-1 text-center font-mono"
                        />
                      </td>
                      <td className="px-4 py-2.5 text-center" onClick={(e) => e.stopPropagation()}>
                        <input
                          type="number"
                          min="1"
                          max="10"
                          placeholder={String(Math.round(it.supplyRiskScore / 10))}
                          value={prod?.kraljicManual?.supplyRiskScore ?? ''}
                          onChange={(e) =>
                            updateProductKraljic(it.productId, {
                              supplyRiskScore: e.target.value === '' ? null : Number(e.target.value),
                            })
                          }
                          className="w-16 rounded border border-slate-200 px-2 py-1 text-center font-mono"
                        />
                      </td>
                      <td className="px-4 py-2.5 text-slate-600 max-w-md">{it.strategyRecommendation}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
