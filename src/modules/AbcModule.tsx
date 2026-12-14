import React, { useMemo, useState } from 'react';
import { Download } from 'lucide-react';
import { GuayMimaiDatabase } from '../types/fb';
import { InventoryAnalysisItem, computeAbcAnalysis, formatEUR, formatPct } from '../engine/calculations';
import { ParetoChart } from '../components/Charts';
import { EmptyState } from '../components/EmptyState';
import { exportRowsToCsv, exportRowsToExcel } from '../utils/exporters';

type AbcDimension = 'product_spend' | 'supplier_spend' | 'family_spend' | 'subfamily_spend' | 'inventory_consumption';

export function AbcModule({
  db,
  inventoryItems,
  onUpdateDb,
}: {
  db: GuayMimaiDatabase;
  inventoryItems: InventoryAnalysisItem[];
  onUpdateDb: (updater: (prev: GuayMimaiDatabase) => GuayMimaiDatabase) => void;
}) {
  const [dimension, setDimension] = useState<AbcDimension>('product_spend');

  const aMax = db.businessConfig.abcThresholds.aMaxPct;
  const bMax = db.businessConfig.abcThresholds.bMaxPct;

  const abcRows = useMemo(() => {
    const map = new Map<string, { label: string; sublabel?: string; value: number }>();

    if (dimension === 'product_spend') {
      for (const p of db.purchases) {
        const key = p.articleName.toLowerCase();
        const cur = map.get(key) ?? { label: p.articleName, sublabel: p.family, value: 0 };
        cur.value += p.totalNetAmount;
        map.set(key, cur);
      }
    } else if (dimension === 'supplier_spend') {
      for (const p of db.purchases) {
        const key = p.supplierName.toLowerCase();
        const cur = map.get(key) ?? { label: p.supplierName, value: 0 };
        cur.value += p.totalNetAmount;
        map.set(key, cur);
      }
    } else if (dimension === 'family_spend') {
      for (const p of db.purchases) {
        const fam = p.family || 'Sin familia';
        const cur = map.get(fam) ?? { label: fam, value: 0 };
        cur.value += p.totalNetAmount;
        map.set(fam, cur);
      }
    } else if (dimension === 'subfamily_spend') {
      for (const p of db.purchases) {
        const sub = p.subfamily || p.category || 'Sin subfamilia';
        const cur = map.get(sub) ?? { label: sub, value: 0 };
        cur.value += p.totalNetAmount;
        map.set(sub, cur);
      }
    } else {
      for (const inv of inventoryItems) {
        const unitCost = inv.effectiveUnitPrice || 0;
        const consumptionVal = inv.totalConsumedWindow * unitCost;
        if (consumptionVal > 0) {
          map.set(inv.product.id, {
            label: inv.product.name,
            sublabel: inv.product.family,
            value: consumptionVal,
          });
        }
      }
    }

    const input = Array.from(map.entries()).map(([key, v]) => ({ key, ...v }));
    return computeAbcAnalysis(input, aMax, bMax);
  }, [dimension, db.purchases, inventoryItems, aMax, bMax]);

  const summary = useMemo(() => {
    const total = abcRows.reduce((s, r) => s + r.value, 0);
    const countA = abcRows.filter((r) => r.classification === 'A');
    const countB = abcRows.filter((r) => r.classification === 'B');
    const countC = abcRows.filter((r) => r.classification === 'C');
    return {
      total,
      a: { count: countA.length, value: countA.reduce((s, r) => s + r.value, 0) },
      b: { count: countB.length, value: countB.reduce((s, r) => s + r.value, 0) },
      c: { count: countC.length, value: countC.reduce((s, r) => s + r.value, 0) },
    };
  }, [abcRows]);

  const handleExport = (fmt: 'xlsx' | 'csv') => {
    const rows = abcRows.map((r, idx) => ({
      Ranking: idx + 1,
      Elemento: r.label,
      Detalle: r.sublabel || '',
      Valor_EUR: r.value,
      Participacion_Pct: r.sharePct,
      Acumulado_EUR: r.cumulativeValue,
      Acumulado_Pct: r.cumulativePct,
      Clase_ABC: r.classification,
    }));
    if (fmt === 'xlsx') {
      exportRowsToExcel([{ sheetName: 'Analisis_ABC', rows }], `guay_mimai_abc_${dimension}.xlsx`);
    } else {
      exportRowsToCsv(rows, `guay_mimai_abc_${dimension}.csv`);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900">Análisis ABC / Pareto</h2>
          <p className="text-sm text-slate-600">
            Clasificación dinámica de concentración de gasto y valor de consumo según umbrales configurables.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-2 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs">
            <span>Clase A hasta %:</span>
            <input
              type="number"
              min="50"
              max="90"
              value={aMax}
              onChange={(e) =>
                onUpdateDb((prev) => ({
                  ...prev,
                  businessConfig: {
                    ...prev.businessConfig,
                    abcThresholds: { ...prev.businessConfig.abcThresholds, aMaxPct: Number(e.target.value) || 80 },
                  },
                }))
              }
              className="w-12 font-mono text-right border-b border-slate-300"
            />
            <span>Clase B hasta %:</span>
            <input
              type="number"
              min="80"
              max="99"
              value={bMax}
              onChange={(e) =>
                onUpdateDb((prev) => ({
                  ...prev,
                  businessConfig: {
                    ...prev.businessConfig,
                    abcThresholds: { ...prev.businessConfig.abcThresholds, bMaxPct: Number(e.target.value) || 95 },
                  },
                }))
              }
              className="w-12 font-mono text-right border-b border-slate-300"
            />
          </div>
          <button
            type="button"
            onClick={() => handleExport('xlsx')}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-sm font-medium text-slate-700"
          >
            <Download className="h-4 w-4" />
            Excel
          </button>
          <button
            type="button"
            onClick={() => handleExport('csv')}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-sm font-medium text-slate-700"
          >
            CSV
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1 w-fit">
        {[
          { id: 'product_spend', label: 'Por Producto' },
          { id: 'supplier_spend', label: 'Por Proveedor' },
          { id: 'family_spend', label: 'Por Familia' },
          { id: 'subfamily_spend', label: 'Por Subfamilia' },
          { id: 'inventory_consumption', label: 'Valor de Consumo' },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setDimension(t.id as AbcDimension)}
            className={`px-3 py-1.5 text-sm font-medium rounded-md transition-colors whitespace-nowrap ${
              dimension === t.id ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {abcRows.length === 0 ? (
        <EmptyState
          title="Sin datos suficientes para Análisis ABC"
          description="Registre o importe compras reales (o consumos de inventario con coste) para calcular la curva de Pareto y clasificación A/B/C."
        />
      ) : (
        <>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="rounded-lg border border-slate-200 bg-white p-4">
              <div className="text-xs font-semibold text-[#002D62]">Clase A (Hasta {aMax}% acumulado)</div>
              <div className="mt-1 text-2xl font-bold font-mono tabular-nums text-slate-900">
                {summary.a.count} elementos · {formatEUR(summary.a.value)}
              </div>
              <div className="mt-1 text-xs text-slate-500">
                {summary.total > 0 ? formatPct((summary.a.value / summary.total) * 100) : '0%'} del total · Máxima prioridad de negociación
              </div>
            </div>
            <div className="rounded-lg border border-slate-200 bg-white p-4">
              <div className="text-xs font-semibold text-blue-700">Clase B ({aMax}% – {bMax}%)</div>
              <div className="mt-1 text-2xl font-bold font-mono tabular-nums text-slate-900">
                {summary.b.count} elementos · {formatEUR(summary.b.value)}
              </div>
              <div className="mt-1 text-xs text-slate-500">
                {summary.total > 0 ? formatPct((summary.b.value / summary.total) * 100) : '0%'} del total · Control periódico
              </div>
            </div>
            <div className="rounded-lg border border-slate-200 bg-white p-4">
              <div className="text-xs font-semibold text-slate-600">Clase C (Resto)</div>
              <div className="mt-1 text-2xl font-bold font-mono tabular-nums text-slate-900">
                {summary.c.count} elementos · {formatEUR(summary.c.value)}
              </div>
              <div className="mt-1 text-xs text-slate-500">
                {summary.total > 0 ? formatPct((summary.c.value / summary.total) * 100) : '0%'} del total · Gestión simplificada
              </div>
            </div>
          </div>

          <div className="rounded-lg border border-slate-200 bg-white p-5">
            <h3 className="text-sm font-semibold text-slate-900 mb-3">Diagrama de Pareto (Top 15 + Curva acumulada %)</h3>
            <ParetoChart items={abcRows} />
          </div>

          <div className="rounded-lg border border-slate-200 bg-white overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs text-slate-600 border-b border-slate-200">
                <tr>
                  <th className="px-4 py-2.5 font-medium">#</th>
                  <th className="px-4 py-2.5 font-medium">Elemento</th>
                  <th className="px-4 py-2.5 font-medium text-right">Valor neto</th>
                  <th className="px-4 py-2.5 font-medium text-right">% Individual</th>
                  <th className="px-4 py-2.5 font-medium text-right">Acumulado</th>
                  <th className="px-4 py-2.5 font-medium text-right">% Acumulado</th>
                  <th className="px-4 py-2.5 font-medium text-center">Clasificación</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {abcRows.map((r, idx) => (
                  <tr key={r.key} className="hover:bg-slate-50">
                    <td className="px-4 py-2.5 font-mono text-xs text-slate-500">{idx + 1}</td>
                    <td className="px-4 py-2.5 font-medium text-slate-900">
                      {r.label}
                      {r.sublabel && <span className="ml-2 text-xs font-normal text-slate-500">· {r.sublabel}</span>}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums">{formatEUR(r.value)}</td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums">{formatPct(r.sharePct)}</td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums">{formatEUR(r.cumulativeValue)}</td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums font-semibold">
                      {formatPct(r.cumulativePct)}
                    </td>
                    <td
                      className={`px-4 py-2.5 text-center font-mono font-bold ${
                        r.classification === 'A'
                          ? 'text-[#002D62]'
                          : r.classification === 'B'
                          ? 'text-blue-600'
                          : 'text-slate-500'
                      }`}
                    >
                      {r.classification}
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
