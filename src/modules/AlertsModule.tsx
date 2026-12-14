import React, { useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, Info, ShieldAlert } from 'lucide-react';
import { GuayMimaiDatabase } from '../types/fb';
import { SmartAlert } from '../engine/calculations';

export function AlertsModule({
  db,
  alerts,
  onUpdateDb,
}: {
  db: GuayMimaiDatabase;
  alerts: SmartAlert[];
  onUpdateDb: (updater: (prev: GuayMimaiDatabase) => GuayMimaiDatabase) => void;
}) {
  const [domainFilter, setDomainFilter] = useState<'all' | SmartAlert['domain']>('all');
  const [kindFilter, setKindFilter] = useState<'all' | SmartAlert['kind']>('all');

  const filtered = useMemo(
    () =>
      alerts.filter((a) => {
        if (domainFilter !== 'all' && a.domain !== domainFilter) return false;
        if (kindFilter !== 'all' && a.kind !== kindFilter) return false;
        return true;
      }),
    [alerts, domainFilter, kindFilter],
  );

  const confirmedCount = alerts.filter((a) => a.kind === 'confirmed_problem').length;
  const riskCount = alerts.filter((a) => a.kind === 'potential_risk').length;
  const missingCount = alerts.filter((a) => a.kind === 'missing_data').length;

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold text-slate-900">Centro de Alertas y Recomendaciones Inteligentes</h2>
        <p className="text-sm text-slate-600">
          Detección automática de desviaciones en compras, proveedores, stock, escandallos y finanzas, diferenciando problemas confirmados de riesgos o datos faltantes.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <div className="text-xs font-semibold text-[#CE1126]">Problemas Confirmados</div>
          <div className="mt-1 text-2xl font-bold font-mono tabular-nums text-slate-900">
            {confirmedCount}
          </div>
          <div className="text-xs text-slate-500 mt-0.5">Desviaciones verificadas sobre datos reales</div>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <div className="text-xs font-semibold text-amber-700">Riesgos Potenciales</div>
          <div className="mt-1 text-2xl font-bold font-mono tabular-nums text-slate-900">
            {riskCount}
          </div>
          <div className="text-xs text-slate-500 mt-0.5">Dependencia, stock preventivo o caducidad</div>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <div className="text-xs font-semibold text-[#002D62]">Datos Faltantes por Completar</div>
          <div className="mt-1 text-2xl font-bold font-mono tabular-nums text-slate-900">
            {missingCount}
          </div>
          <div className="text-xs text-slate-500 mt-0.5">Información requerida para trazabilidad total</div>
        </div>
      </div>

      {/* Configurable Thresholds */}
      <div className="rounded-lg border border-slate-200 bg-white p-4">
        <div className="text-xs font-semibold text-slate-800 mb-3">Umbrales de disparo automático</div>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
          <label className="block">
            <span className="text-slate-600">Food Cost máx. (%)</span>
            <input
              type="number"
              value={db.businessConfig.alertThresholds.maxFoodCostPct}
              onChange={(e) =>
                onUpdateDb((prev) => ({
                  ...prev,
                  businessConfig: {
                    ...prev.businessConfig,
                    alertThresholds: {
                      ...prev.businessConfig.alertThresholds,
                      maxFoodCostPct: Number(e.target.value) || 35,
                    },
                  },
                }))
              }
              className="mt-1 w-full rounded border border-slate-300 px-2.5 py-1.5 font-mono"
            />
          </label>
          <label className="block">
            <span className="text-slate-600">Subida precio alerta (%)</span>
            <input
              type="number"
              value={db.businessConfig.alertThresholds.priceSpikePct}
              onChange={(e) =>
                onUpdateDb((prev) => ({
                  ...prev,
                  businessConfig: {
                    ...prev.businessConfig,
                    alertThresholds: {
                      ...prev.businessConfig.alertThresholds,
                      priceSpikePct: Number(e.target.value) || 12,
                    },
                  },
                }))
              }
              className="mt-1 w-full rounded border border-slate-300 px-2.5 py-1.5 font-mono"
            />
          </label>
          <label className="block">
            <span className="text-slate-600">Dependencia proveedor máx. (%)</span>
            <input
              type="number"
              value={db.businessConfig.alertThresholds.maxSupplierDependencyPct}
              onChange={(e) =>
                onUpdateDb((prev) => ({
                  ...prev,
                  businessConfig: {
                    ...prev.businessConfig,
                    alertThresholds: {
                      ...prev.businessConfig.alertThresholds,
                      maxSupplierDependencyPct: Number(e.target.value) || 45,
                    },
                  },
                }))
              }
              className="mt-1 w-full rounded border border-slate-300 px-2.5 py-1.5 font-mono"
            />
          </label>
          <label className="block">
            <span className="text-slate-600">Días baja rotación</span>
            <input
              type="number"
              value={db.businessConfig.alertThresholds.slowMovingDays}
              onChange={(e) =>
                onUpdateDb((prev) => ({
                  ...prev,
                  businessConfig: {
                    ...prev.businessConfig,
                    alertThresholds: {
                      ...prev.businessConfig.alertThresholds,
                      slowMovingDays: Number(e.target.value) || 30,
                    },
                  },
                }))
              }
              className="mt-1 w-full rounded border border-slate-300 px-2.5 py-1.5 font-mono"
            />
          </label>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-3">
        <select
          value={domainFilter}
          onChange={(e) => setDomainFilter(e.target.value as typeof domainFilter)}
          className="rounded-md border border-slate-200 bg-white px-3 py-1.5 text-sm"
        >
          <option value="all">Todas las áreas</option>
          <option value="purchasing">Compras</option>
          <option value="suppliers">Proveedores</option>
          <option value="inventory">Inventario</option>
          <option value="menu">Carta y Escandallos</option>
          <option value="financials">Finanzas</option>
        </select>
        <select
          value={kindFilter}
          onChange={(e) => setKindFilter(e.target.value as typeof kindFilter)}
          className="rounded-md border border-slate-200 bg-white px-3 py-1.5 text-sm"
        >
          <option value="all">Todos los tipos</option>
          <option value="confirmed_problem">Problemas confirmados</option>
          <option value="potential_risk">Riesgos potenciales</option>
          <option value="missing_data">Datos faltantes</option>
        </select>
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-lg border border-slate-200 bg-white p-8 text-center text-sm text-slate-600 flex flex-col items-center gap-2">
          <CheckCircle2 className="h-6 w-6 text-emerald-700" />
          <span>No hay alertas activas para el filtro seleccionado.</span>
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((a) => {
            const Icon =
              a.kind === 'confirmed_problem'
                ? ShieldAlert
                : a.kind === 'potential_risk'
                ? AlertTriangle
                : Info;
            const labelColor =
              a.severity === 'critical'
                ? 'text-[#CE1126]'
                : a.severity === 'warning'
                ? 'text-amber-700'
                : 'text-[#002D62]';
            const kindLabel =
              a.kind === 'confirmed_problem'
                ? 'Problema confirmado'
                : a.kind === 'potential_risk'
                ? 'Riesgo potencial'
                : 'Dato faltante';

            return (
              <div key={a.id} className="rounded-lg border border-slate-200 bg-white p-5 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Icon className={`h-4 w-4 ${labelColor}`} />
                    <span className={`text-xs font-semibold ${labelColor}`}>{kindLabel}</span>
                    <span className="text-xs text-slate-400">·</span>
                    <span className="text-xs text-slate-500 uppercase tracking-wide">{a.domain}</span>
                  </div>
                  <span className="text-xs font-mono font-medium text-slate-700">{a.impactText}</span>
                </div>
                <h3 className="text-base font-semibold text-slate-900">{a.title}</h3>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-1 text-xs text-slate-600">
                  <div>
                    <div className="font-semibold text-slate-800 mb-0.5">Qué ocurrió</div>
                    <p>{a.whatHappened}</p>
                  </div>
                  <div>
                    <div className="font-semibold text-slate-800 mb-0.5">Por qué importa</div>
                    <p>{a.whyItMatters}</p>
                  </div>
                  <div>
                    <div className="font-semibold text-[#002D62] mb-0.5">Acción correctiva recomendada</div>
                    <p>{a.recommendedAction}</p>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
