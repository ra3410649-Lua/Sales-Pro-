import React from 'react';
import { formatBRL, formatPercent } from '../utils/salesEngine';

export const GoalProgressBar: React.FC<{
  label: string;
  realized: number;
  goal: number;
  subtitle?: string;
}> = ({ label, realized, goal, subtitle }) => {
  const pct = goal > 0 ? (realized / goal) * 100 : 0;
  const clampedWidth = Math.min(100, Math.max(0, pct));
  const remaining = Math.max(0, goal - realized);
  const surplus = Math.max(0, realized - goal);

  let barColor = 'bg-blue-600';
  let statusText = 'Em andamento';
  let statusColor = 'text-blue-700';

  if (pct >= 100) {
    barColor = 'bg-emerald-600';
    statusText = 'Meta atingida';
    statusColor = 'text-emerald-700';
  } else if (pct < 50) {
    barColor = 'bg-red-600';
    statusText = 'Abaixo do ritmo';
    statusColor = 'text-red-700';
  } else if (pct >= 80) {
    barColor = 'bg-blue-600';
    statusText = 'Próximo da meta';
    statusColor = 'text-blue-700';
  }

  return (
    <div className="space-y-2">
      <div className="flex items-baseline justify-between gap-4">
        <div>
          <p className="text-sm font-semibold text-slate-900">{label}</p>
          {subtitle && <p className="text-xs text-slate-500">{subtitle}</p>}
        </div>
        <div className="text-right tabular-nums">
          <span className="text-sm font-semibold text-slate-900">{formatPercent(pct)}</span>
          <span className={`ml-2 text-xs font-medium ${statusColor}`}>{statusText}</span>
        </div>
      </div>

      <div className="w-full h-2.5 bg-slate-100 rounded-full overflow-hidden border border-slate-200/70">
        <div
          className={`h-full rounded-full transition-all duration-300 ${barColor}`}
          style={{ width: `${clampedWidth}%` }}
        />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 tabular-nums">
        <span>
          Realizado: <strong className="text-slate-900">{formatBRL(realized)}</strong> · Meta:{' '}
          <strong className="text-slate-900">{formatBRL(goal)}</strong>
        </span>
        {remaining > 0 ? (
          <span>
            Falta: <strong className="text-slate-900">{formatBRL(remaining)}</strong>
          </span>
        ) : (
          <span className="text-emerald-700 font-medium">
            Superação: +{formatBRL(surplus)}
          </span>
        )}
      </div>
    </div>
  );
};

export const SalesEvolutionChart: React.FC<{
  series: Array<{ label: string; dateKey: string; revenue: number; orders: number }>;
}> = ({ series }) => {
  if (series.length === 0) {
    return (
      <div className="h-56 flex items-center justify-center text-sm text-slate-500 bg-slate-50/60 rounded-lg border border-dashed border-slate-200">
        Nenhuma venda válida registrada no período selecionado.
      </div>
    );
  }

  const maxRev = Math.max(...series.map((d) => d.revenue), 1);
  const width = 680;
  const height = 220;
  const padL = 66;
  const padR = 20;
  const padT = 20;
  const padB = 34;
  const chartW = width - padL - padR;
  const chartH = height - padT - padB;

  const points = series.map((item, idx) => {
    const x = series.length === 1 ? padL + chartW / 2 : padL + (idx / (series.length - 1)) * chartW;
    const y = padT + chartH - (item.revenue / maxRev) * chartH;
    return { ...item, x, y };
  });

  const linePath = points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x} ${p.y}`).join(' ');
  const areaPath =
    points.length > 1
      ? `${linePath} L ${points[points.length - 1].x} ${padT + chartH} L ${points[0].x} ${padT + chartH} Z`
      : '';

  const ticks = [0, 0.25, 0.5, 0.75, 1];

  return (
    <div className="w-full overflow-x-auto">
      <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-56 min-w-[440px]" role="img" aria-label="Gráfico de evolução das vendas">
        <defs>
          <linearGradient id="salesAreaGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#2563EB" stopOpacity="0.20" />
            <stop offset="100%" stopColor="#2563EB" stopOpacity="0.01" />
          </linearGradient>
        </defs>

        {ticks.map((t) => {
          const y = padT + chartH - t * chartH;
          const val = maxRev * t;
          return (
            <g key={t}>
              <line x1={padL} y1={y} x2={width - padR} y2={y} stroke="#E2E8F0" strokeDasharray="3 3" />
              <text
                x={padL - 8}
                y={y + 4}
                textAnchor="end"
                className="fill-slate-500 text-[10px] font-mono"
              >
                {val >= 1000 ? `R$ ${(val / 1000).toFixed(0)}k` : `R$ ${val.toFixed(0)}`}
              </text>
            </g>
          );
        })}

        {areaPath && <path d={areaPath} fill="url(#salesAreaGrad)" />}
        {points.length > 1 && (
          <path d={linePath} fill="none" stroke="#1D4ED8" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
        )}

        {points.map((p) => (
          <g key={p.dateKey}>
            <circle cx={p.x} cy={p.y} r="4.5" fill="#FFFFFF" stroke="#1D4ED8" strokeWidth="2.5">
              <title>{`${p.label}: ${formatBRL(p.revenue)} (${p.orders} pedido${p.orders === 1 ? '' : 's'})`}</title>
            </circle>
            <text
              x={p.x}
              y={height - 10}
              textAnchor="middle"
              className="fill-slate-600 text-[10px] font-mono"
            >
              {p.label}
            </text>
          </g>
        ))}
      </svg>
    </div>
  );
};

export const HorizontalBarComparison: React.FC<{
  items: Array<{ label: string; value: number; target?: number; secondaryLabel?: string }>;
  barClassName?: string;
}> = ({ items, barClassName = 'bg-blue-600' }) => {
  if (items.length === 0) {
    return (
      <div className="py-8 text-center text-sm text-slate-500 border border-dashed border-slate-200 rounded-lg">
        Sem dados disponíveis para os filtros selecionados.
      </div>
    );
  }
  const maxVal = Math.max(...items.map((i) => Math.max(i.value, i.target ?? 0)), 1);

  return (
    <div className="space-y-3.5">
      {items.map((item) => {
        const widthPct = Math.min(100, (item.value / maxVal) * 100);
        const targetPct = item.target ? Math.min(100, (item.target / maxVal) * 100) : null;
        return (
          <div key={item.label} className="space-y-1">
            <div className="flex items-center justify-between gap-3 text-xs">
              <span className="font-medium text-slate-800 truncate">{item.label}</span>
              <span className="font-mono tabular-nums text-slate-700 shrink-0">
                {formatBRL(item.value)}
                {item.secondaryLabel ? ` · ${item.secondaryLabel}` : ''}
              </span>
            </div>
            <div className="relative h-2.5 bg-slate-100 rounded-full overflow-hidden">
              <div
                className={`h-full rounded-full transition-all duration-300 ${barClassName}`}
                style={{ width: `${widthPct}%` }}
              />
              {targetPct !== null && (
                <div
                  title={`Meta: ${formatBRL(item.target ?? 0)}`}
                  className="absolute top-0 bottom-0 w-0.5 bg-navy-900"
                  style={{ left: `${targetPct}%` }}
                />
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
};
