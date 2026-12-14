import React, { useState } from 'react';
import { formatEUR } from '../engine/calculations';

interface BarPoint {
  label: string;
  value: number;
  secondaryValue?: number;
  hint?: string;
}

export function SimpleBarChart({
  data,
  height = 220,
  primaryColor = '#002D62',
  secondaryColor = '#CE1126',
  valueFormatter = (v: number) => formatEUR(v),
  emptyText = 'Sin datos suficientes para graficar',
}: {
  data: BarPoint[];
  height?: number;
  primaryColor?: string;
  secondaryColor?: string;
  valueFormatter?: (v: number) => string;
  emptyText?: string;
}) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  if (!data || data.length === 0) {
    return (
      <div
        className="flex items-center justify-center border border-dashed border-slate-200 rounded-lg bg-slate-50/70 text-xs text-slate-500"
        style={{ height }}
      >
        {emptyText}
      </div>
    );
  }

  const maxVal = Math.max(
    1,
    ...data.map((d) => Math.max(d.value, d.secondaryValue ?? 0)),
  );
  const w = 640;
  const padL = 56;
  const padR = 16;
  const padT = 18;
  const padB = 34;
  const chartW = w - padL - padR;
  const chartH = height - padT - padB;
  const slotW = chartW / data.length;
  const barW = Math.min(34, Math.max(10, slotW * 0.56));

  return (
    <div className="relative w-full">
      <svg viewBox={`0 0 ${w} ${height}`} className="w-full h-auto overflow-visible">
        {[0, 0.25, 0.5, 0.75, 1].map((ratio) => {
          const y = padT + chartH * (1 - ratio);
          return (
            <g key={ratio}>
              <line x1={padL} x2={w - padR} y1={y} y2={y} stroke="#E2E8F0" strokeDasharray="3 3" />
              <text
                x={padL - 8}
                y={y + 3}
                textAnchor="end"
                className="fill-slate-400 text-[10px] font-mono tabular-nums"
              >
                {valueFormatter(maxVal * ratio)}
              </text>
            </g>
          );
        })}

        {data.map((d, idx) => {
          const cx = padL + idx * slotW + slotW / 2;
          const barH = (d.value / maxVal) * chartH;
          const y = padT + chartH - barH;
          const hasSec = d.secondaryValue !== undefined;
          const singleW = hasSec ? barW * 0.48 : barW;
          const secH = hasSec ? ((d.secondaryValue || 0) / maxVal) * chartH : 0;
          const secY = padT + chartH - secH;

          return (
            <g
              key={`${d.label}-${idx}`}
              onMouseEnter={() => setHoverIdx(idx)}
              onMouseLeave={() => setHoverIdx(null)}
              className="cursor-pointer"
            >
              <rect
                x={hasSec ? cx - singleW - 1 : cx - singleW / 2}
                y={y}
                width={singleW}
                height={Math.max(1, barH)}
                rx={3}
                fill={primaryColor}
                opacity={hoverIdx === idx ? 1 : 0.88}
              />
              {hasSec && (
                <rect
                  x={cx + 1}
                  y={secY}
                  width={singleW}
                  height={Math.max(1, secH)}
                  rx={3}
                  fill={secondaryColor}
                  opacity={hoverIdx === idx ? 1 : 0.88}
                />
              )}
              <text
                x={cx}
                y={height - 12}
                textAnchor="middle"
                className="fill-slate-500 text-[10px]"
              >
                {d.label.length > 10 ? `${d.label.slice(0, 9)}…` : d.label}
              </text>
            </g>
          );
        })}
      </svg>
      {hoverIdx !== null && data[hoverIdx] && (
        <div className="mt-1 flex items-center justify-between text-xs text-slate-600 bg-slate-100 px-3 py-1.5 rounded border border-slate-200 font-mono tabular-nums">
          <span className="font-sans font-medium text-slate-800">{data[hoverIdx].label}</span>
          <span>
            {valueFormatter(data[hoverIdx].value)}
            {data[hoverIdx].secondaryValue !== undefined
              ? ` · Ref: ${valueFormatter(data[hoverIdx].secondaryValue!)}`
              : ''}
            {data[hoverIdx].hint ? ` · ${data[hoverIdx].hint}` : ''}
          </span>
        </div>
      )}
    </div>
  );
}

export function SimpleLineChart({
  data,
  height = 200,
  strokeColor = '#002D62',
  valueFormatter = (v: number) => formatEUR(v),
  emptyText = 'Sin serie temporal disponible',
}: {
  data: { label: string; value: number }[];
  height?: number;
  strokeColor?: string;
  valueFormatter?: (v: number) => string;
  emptyText?: string;
}) {
  if (!data || data.length === 0) {
    return (
      <div
        className="flex items-center justify-center border border-dashed border-slate-200 rounded-lg bg-slate-50/70 text-xs text-slate-500"
        style={{ height }}
      >
        {emptyText}
      </div>
    );
  }

  const w = 640;
  const padL = 58;
  const padR = 20;
  const padT = 18;
  const padB = 34;
  const chartW = w - padL - padR;
  const chartH = height - padT - padB;
  const minVal = Math.min(0, ...data.map((d) => d.value));
  const maxVal = Math.max(1, ...data.map((d) => d.value));
  const span = maxVal - minVal || 1;

  const coords = data.map((d, idx) => {
    const x = data.length === 1 ? padL + chartW / 2 : padL + (idx / (data.length - 1)) * chartW;
    const y = padT + chartH - ((d.value - minVal) / span) * chartH;
    return { x, y, ...d };
  });

  const pathD = coords.map((c, i) => `${i === 0 ? 'M' : 'L'} ${c.x} ${c.y}`).join(' ');

  return (
    <svg viewBox={`0 0 ${w} ${height}`} className="w-full h-auto overflow-visible">
      {[0, 0.5, 1].map((r) => {
        const val = minVal + span * r;
        const y = padT + chartH * (1 - r);
        return (
          <g key={r}>
            <line x1={padL} x2={w - padR} y1={y} y2={y} stroke="#E2E8F0" strokeDasharray="3 3" />
            <text
              x={padL - 8}
              y={y + 3}
              textAnchor="end"
              className="fill-slate-400 text-[10px] font-mono tabular-nums"
            >
              {valueFormatter(val)}
            </text>
          </g>
        );
      })}
      <path d={pathD} fill="none" stroke={strokeColor} strokeWidth={2.5} strokeLinejoin="round" />
      {coords.map((c, idx) => (
        <g key={idx}>
          <circle cx={c.x} cy={c.y} r={4} fill="#FFFFFF" stroke={strokeColor} strokeWidth={2} />
          <text x={c.x} y={height - 12} textAnchor="middle" className="fill-slate-500 text-[10px]">
            {c.label.length > 9 ? c.label.slice(0, 8) : c.label}
          </text>
        </g>
      ))}
    </svg>
  );
}

export function ParetoChart({
  items,
  height = 240,
}: {
  items: { label: string; value: number; cumulativePct: number; classification: 'A' | 'B' | 'C' }[];
  height?: number;
}) {
  if (!items || items.length === 0) {
    return (
      <div
        className="flex items-center justify-center border border-dashed border-slate-200 rounded-lg bg-slate-50/70 text-xs text-slate-500"
        style={{ height }}
      >
        Sin datos para generar el diagrama de Pareto ABC
      </div>
    );
  }

  const visible = items.slice(0, 15);
  const w = 680;
  const padL = 56;
  const padR = 46;
  const padT = 20;
  const padB = 40;
  const chartW = w - padL - padR;
  const chartH = height - padT - padB;
  const maxVal = Math.max(1, ...visible.map((v) => v.value));
  const slotW = chartW / visible.length;
  const barW = Math.min(30, Math.max(10, slotW * 0.58));

  const linePts = visible
    .map((item, idx) => {
      const cx = padL + idx * slotW + slotW / 2;
      const cy = padT + chartH * (1 - item.cumulativePct / 100);
      return `${idx === 0 ? 'M' : 'L'} ${cx} ${cy}`;
    })
    .join(' ');

  return (
    <svg viewBox={`0 0 ${w} ${height}`} className="w-full h-auto overflow-visible">
      {[0, 25, 50, 80, 100].map((pct) => {
        const y = padT + chartH * (1 - pct / 100);
        return (
          <g key={pct}>
            <line
              x1={padL}
              x2={w - padR}
              y1={y}
              y2={y}
              stroke={pct === 80 ? '#CE1126' : '#E2E8F0'}
              strokeDasharray={pct === 80 ? '4 2' : '3 3'}
            />
            <text
              x={w - padR + 6}
              y={y + 3}
              textAnchor="start"
              className="fill-slate-400 text-[10px] font-mono tabular-nums"
            >
              {pct}%
            </text>
          </g>
        );
      })}

      {visible.map((item, idx) => {
        const cx = padL + idx * slotW + slotW / 2;
        const barH = (item.value / maxVal) * chartH;
        const y = padT + chartH - barH;
        const fill =
          item.classification === 'A'
            ? '#002D62'
            : item.classification === 'B'
            ? '#3B82F6'
            : '#94A3B8';
        return (
          <g key={item.label + idx}>
            <rect x={cx - barW / 2} y={y} width={barW} height={Math.max(1, barH)} rx={2} fill={fill} />
            <text x={cx} y={height - 14} textAnchor="middle" className="fill-slate-500 text-[9px]">
              {item.label.length > 8 ? `${item.label.slice(0, 7)}…` : item.label}
            </text>
          </g>
        );
      })}

      <path d={linePts} fill="none" stroke="#CE1126" strokeWidth={2} />
      {visible.map((item, idx) => {
        const cx = padL + idx * slotW + slotW / 2;
        const cy = padT + chartH * (1 - item.cumulativePct / 100);
        return <circle key={idx} cx={cx} cy={cy} r={3} fill="#CE1126" />;
      })}
    </svg>
  );
}

export function MenuEngineeringScatter({
  items,
}: {
  items: {
    name: string;
    popularityPct: number;
    popularityBenchmarkPct: number;
    contributionMargin: number | null;
    avgContributionMargin: number;
    classification: string;
  }[];
}) {
  const valid = items.filter((i) => i.contributionMargin !== null && i.popularityPct > 0);
  if (valid.length === 0) {
    return (
      <div className="flex items-center justify-center h-64 border border-dashed border-slate-200 rounded-lg bg-slate-50 text-xs text-slate-500">
        Registre ventas reales y escandallos completos para visualizar la matriz Kasavana & Smith
      </div>
    );
  }

  const w = 640;
  const h = 280;
  const padL = 58;
  const padR = 24;
  const padT = 24;
  const padB = 38;
  const chartW = w - padL - padR;
  const chartH = h - padT - padB;

  const maxPop = Math.max(
    valid[0].popularityBenchmarkPct * 2,
    ...valid.map((v) => v.popularityPct * 1.15),
  );
  const maxCm = Math.max(
    valid[0].avgContributionMargin * 1.8,
    ...valid.map((v) => (v.contributionMargin || 0) * 1.15),
  );

  const benchX = padL + (valid[0].popularityBenchmarkPct / maxPop) * chartW;
  const benchY = padT + chartH - (valid[0].avgContributionMargin / maxCm) * chartH;

  const colorMap: Record<string, string> = {
    Star: '#15803D',
    Plowhorse: '#B45309',
    Puzzle: '#1D4ED8',
    Dog: '#CE1126',
  };

  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-auto overflow-visible">
      <rect x={padL} y={padT} width={chartW} height={chartH} fill="#F8FAFC" stroke="#E2E8F0" />
      <line x1={benchX} x2={benchX} y1={padT} y2={padT + chartH} stroke="#94A3B8" strokeDasharray="4 4" />
      <line x1={padL} x2={padL + chartW} y1={benchY} y2={benchY} stroke="#94A3B8" strokeDasharray="4 4" />

      <text x={padL + 8} y={padT + 14} className="fill-blue-700 text-[10px] font-semibold">
        Puzzles (Baja pop · Alto margen)
      </text>
      <text x={padL + chartW - 8} y={padT + 14} textAnchor="end" className="fill-emerald-700 text-[10px] font-semibold">
        Stars (Alta pop · Alto margen)
      </text>
      <text x={padL + 8} y={padT + chartH - 8} className="fill-red-700 text-[10px] font-semibold">
        Dogs (Baja pop · Bajo margen)
      </text>
      <text x={padL + chartW - 8} y={padT + chartH - 8} textAnchor="end" className="fill-amber-700 text-[10px] font-semibold">
        Plowhorses (Alta pop · Bajo margen)
      </text>

      {valid.map((it) => {
        const cx = padL + (it.popularityPct / maxPop) * chartW;
        const cy = padT + chartH - ((it.contributionMargin || 0) / maxCm) * chartH;
        const fill = colorMap[it.classification] || '#475569';
        return (
          <g key={it.name}>
            <circle cx={cx} cy={cy} r={6} fill={fill} opacity={0.9} />
            <text x={cx + 8} y={cy + 3} className="fill-slate-800 text-[10px] font-medium">
              {it.name}
            </text>
          </g>
        );
      })}

      <text x={padL + chartW / 2} y={h - 8} textAnchor="middle" className="fill-slate-500 text-[10px]">
        Popularidad (% mix ventas)
      </text>
      <text
        x={16}
        y={padT + chartH / 2}
        textAnchor="middle"
        transform={`rotate(-90 16 ${padT + chartH / 2})`}
        className="fill-slate-500 text-[10px]"
      >
        Margen de Contribución (€)
      </text>
    </svg>
  );
}
