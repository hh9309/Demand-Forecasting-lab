import React, { useState } from "react";

export interface SeriesLine {
  id: string;
  label: string;
  color: string;
  values: Array<number | null>;
  dashed?: boolean;
  strokeWidth?: number;
}

interface TimeSeriesChartProps {
  labels: string[];
  series: SeriesLine[];
  splitIndex?: number;
  bandLower?: number[];
  bandUpper?: number[];
  bandLabel?: string;
  outlierIndices?: number[];
  unit?: string;
  height?: number;
}

export const TimeSeriesChart: React.FC<TimeSeriesChartProps> = ({
  labels,
  series,
  splitIndex,
  bandLower,
  bandUpper,
  bandLabel = "95% 置信区间",
  outlierIndices = [],
  unit = "",
  height = 320,
}) => {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const width = 920;
  const padLeft = 58;
  const padRight = 24;
  const padTop = 20;
  const padBottom = 38;
  const innerW = width - padLeft - padRight;
  const innerH = height - padTop - padBottom;

  const allVals: number[] = [];
  series.forEach((s) =>
    s.values.forEach((v) => {
      if (v !== null && Number.isFinite(v)) allVals.push(v);
    })
  );
  if (bandLower) bandLower.forEach((v) => Number.isFinite(v) && allVals.push(v));
  if (bandUpper) bandUpper.forEach((v) => Number.isFinite(v) && allVals.push(v));

  const rawMin = allVals.length ? Math.min(...allVals) : 0;
  const rawMax = allVals.length ? Math.max(...allVals) : 100;
  const span = Math.max(10, rawMax - rawMin);
  const yMin = rawMin < 0 ? rawMin - span * 0.1 : Math.max(0, rawMin - span * 0.1);
  const yMax = rawMax + span * 0.12;

  const n = Math.max(2, labels.length);
  const xOf = (i: number) => padLeft + (i / (n - 1)) * innerW;
  const yOf = (v: number) => padTop + innerH - ((v - yMin) / (yMax - yMin)) * innerH;

  const yTicks = 5;
  const tickVals = Array.from({ length: yTicks }, (_, i) => yMin + ((yMax - yMin) * i) / (yTicks - 1));

  // Build confidence band polygon if available
  let bandPolygon = "";
  if (bandLower && bandUpper && splitIndex !== undefined && bandLower.length > 0) {
    const startI = splitIndex;
    const upperPts: string[] = [];
    const lowerPts: string[] = [];
    for (let i = 0; i < bandUpper.length; i++) {
      const idx = startI + i;
      if (idx < labels.length) {
        upperPts.push(`${xOf(idx).toFixed(1)},${yOf(bandUpper[i]).toFixed(1)}`);
        lowerPts.unshift(`${xOf(idx).toFixed(1)},${yOf(bandLower[i]).toFixed(1)}`);
      }
    }
    if (upperPts.length > 0) {
      bandPolygon = [...upperPts, ...lowerPts].join(" ");
    }
  }

  const labelStep = Math.max(1, Math.ceil(labels.length / 10));

  return (
    <div className="relative w-full select-none">
      {/* Legend Row */}
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-600">
        <div className="flex flex-wrap items-center gap-4">
          {series.map((s) => (
            <div key={s.id} className="flex items-center gap-1.5">
              <span
                className="inline-block h-0.5 w-4"
                style={{
                  backgroundColor: s.color,
                  borderTop: s.dashed ? `2px dashed ${s.color}` : undefined,
                }}
              />
              <span className="font-medium text-slate-700">{s.label}</span>
            </div>
          ))}
          {bandPolygon && (
            <div className="flex items-center gap-1.5">
              <span className="inline-block h-2.5 w-4 rounded-xs bg-blue-500/15 border border-blue-400/40" />
              <span className="text-slate-500">{bandLabel}</span>
            </div>
          )}
        </div>
        {hoverIdx !== null && labels[hoverIdx] && (
          <div className="font-mono tabular-nums text-slate-700">
            <span>{labels[hoverIdx]}</span>
            {series.map((s) => {
              const val = s.values[hoverIdx];
              if (val === null || val === undefined) return null;
              return (
                <span key={s.id} className="ml-3">
                  <span style={{ color: s.color }}>{s.label}:</span>{" "}
                  <strong>{val.toFixed(1)}</strong> {unit}
                </span>
              );
            })}
          </div>
        )}
      </div>

      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full overflow-visible"
        onMouseLeave={() => setHoverIdx(null)}
      >
        {/* Forecast Horizon Shaded Backdrop */}
        {splitIndex !== undefined && splitIndex < labels.length && (
          <rect
            x={xOf(Math.max(0, splitIndex - 1))}
            y={padTop}
            width={width - padRight - xOf(Math.max(0, splitIndex - 1))}
            height={innerH}
            fill="#EFF6FF"
            opacity={0.55}
          />
        )}

        {/* Horizontal Gridlines & Y Ticks */}
        {tickVals.map((tv, i) => {
          const y = yOf(tv);
          return (
            <g key={i}>
              <line
                x1={padLeft}
                x2={width - padRight}
                y1={y}
                y2={y}
                stroke="#E2E8F0"
                strokeWidth={1}
              />
              <text
                x={padLeft - 8}
                y={y + 4}
                textAnchor="end"
                className="fill-slate-400 text-[11px] font-mono tabular-nums"
              >
                {Math.abs(tv) >= 1000 ? `${(tv / 1000).toFixed(1)}k` : tv.toFixed(0)}
              </text>
            </g>
          );
        })}

        {/* Zero Reference Line when series spans negative & positive */}
        {yMin < 0 && yMax > 0 && (
          <line
            x1={padLeft}
            x2={width - padRight}
            y1={yOf(0)}
            y2={yOf(0)}
            stroke="#94A3B8"
            strokeDasharray="3 3"
            strokeWidth={1}
          />
        )}

        {/* Split Line */}
        {splitIndex !== undefined && splitIndex > 0 && splitIndex < labels.length && (
          <g>
            <line
              x1={xOf(splitIndex - 0.5)}
              x2={xOf(splitIndex - 0.5)}
              y1={padTop}
              y2={padTop + innerH}
              stroke="#94A3B8"
              strokeDasharray="4 4"
              strokeWidth={1.2}
            />
            <text
              x={xOf(splitIndex - 0.5) + 6}
              y={padTop + 13}
              className="fill-blue-700 text-[11px] font-medium"
            >
              预测视野起点
            </text>
          </g>
        )}

        {/* Confidence Band */}
        {bandPolygon && (
          <polygon points={bandPolygon} fill="#3B82F6" fillOpacity={0.14} />
        )}

        {/* Data Series Paths */}
        {series.map((s) => {
          const segments: string[] = [];
          let currentPath = "";
          s.values.forEach((v, i) => {
            if (v === null || !Number.isFinite(v)) {
              if (currentPath) {
                segments.push(currentPath);
                currentPath = "";
              }
            } else {
              const cmd = currentPath === "" ? "M" : "L";
              currentPath += `${cmd}${xOf(i).toFixed(1)},${yOf(v).toFixed(1)} `;
            }
          });
          if (currentPath) segments.push(currentPath);

          return (
            <g key={s.id}>
              {segments.map((d, idx) => (
                <path
                  key={idx}
                  d={d}
                  fill="none"
                  stroke={s.color}
                  strokeWidth={s.strokeWidth ?? 2.2}
                  strokeDasharray={s.dashed ? "5 4" : undefined}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              ))}
            </g>
          );
        })}

        {/* Outlier Highlight Rings */}
        {outlierIndices.map((idx) => {
          const val = series[0]?.values[idx];
          if (val === null || val === undefined) return null;
          return (
            <g key={`out-${idx}`}>
              <circle
                cx={xOf(idx)}
                cy={yOf(val)}
                r={5.5}
                fill="#FEF2F2"
                stroke="#DC2626"
                strokeWidth={2}
              />
            </g>
          );
        })}

        {/* X Axis Ticks */}
        {labels.map((lbl, i) => {
          if (i % labelStep !== 0 && i !== labels.length - 1) return null;
          return (
            <text
              key={lbl + i}
              x={xOf(i)}
              y={height - 10}
              textAnchor="middle"
              className="fill-slate-500 text-[11px] font-mono tabular-nums"
            >
              {lbl}
            </text>
          );
        })}

        {/* Hover Crosshair & Points */}
        {hoverIdx !== null && (
          <g>
            <line
              x1={xOf(hoverIdx)}
              x2={xOf(hoverIdx)}
              y1={padTop}
              y2={padTop + innerH}
              stroke="#64748B"
              strokeWidth={1}
              strokeDasharray="3 3"
            />
            {series.map((s) => {
              const v = s.values[hoverIdx];
              if (v === null || v === undefined) return null;
              return (
                <circle
                  key={s.id}
                  cx={xOf(hoverIdx)}
                  cy={yOf(v)}
                  r={4}
                  fill="#FFFFFF"
                  stroke={s.color}
                  strokeWidth={2.2}
                />
              );
            })}
          </g>
        )}

        {/* Invisible Hover Columns */}
        {labels.map((_, i) => {
          const colW = innerW / Math.max(1, labels.length - 1);
          return (
            <rect
              key={i}
              x={Math.max(padLeft, xOf(i) - colW / 2)}
              y={padTop}
              width={colW}
              height={innerH}
              fill="transparent"
              onMouseEnter={() => setHoverIdx(i)}
            />
          );
        })}
      </svg>
    </div>
  );
};

// ---------------------------------------------------------------------------
// Bar Comparison Chart (Horizontal or Vertical)
// ---------------------------------------------------------------------------
interface BarItem {
  label: string;
  value: number;
  color?: string;
  subLabel?: string;
}

interface BarComparisonChartProps {
  items: BarItem[];
  unit?: string;
  horizontal?: boolean;
  height?: number;
}

export const BarComparisonChart: React.FC<BarComparisonChartProps> = ({
  items,
  unit = "",
  horizontal = false,
  height = 240,
}) => {
  const maxVal = Math.max(1, ...items.map((d) => Math.abs(d.value)));

  if (horizontal) {
    return (
      <div className="space-y-2.5">
        {items.map((item) => {
          const pct = Math.min(100, (Math.abs(item.value) / maxVal) * 100);
          return (
            <div key={item.label} className="space-y-1">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-slate-700 truncate pr-3">{item.label}</span>
                <span className="font-mono tabular-nums text-slate-800 shrink-0">
                  {item.value.toFixed(1)}
                  {unit}
                </span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-sm bg-slate-100">
                <div
                  className="h-full transition-all duration-300"
                  style={{
                    width: `${pct}%`,
                    backgroundColor: item.color ?? "#2563EB",
                  }}
                />
              </div>
            </div>
          );
        })}
      </div>
    );
  }

  const width = 620;
  const padLeft = 44;
  const padBottom = 30;
  const padTop = 18;
  const innerW = width - padLeft - 16;
  const innerH = height - padTop - padBottom;
  const barSlot = innerW / Math.max(1, items.length);
  const barW = Math.min(36, barSlot * 0.62);

  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="w-full">
      <line
        x1={padLeft}
        x2={width - 16}
        y1={padTop + innerH}
        y2={padTop + innerH}
        stroke="#CBD5E1"
        strokeWidth={1}
      />
      {items.map((item, idx) => {
        const h = (Math.abs(item.value) / maxVal) * innerH;
        const x = padLeft + idx * barSlot + (barSlot - barW) / 2;
        const y = padTop + innerH - h;
        return (
          <g key={item.label + idx}>
            <rect
              x={x}
              y={y}
              width={barW}
              height={Math.max(2, h)}
              rx={2}
              fill={item.color ?? "#0D9488"}
              fillOpacity={0.85}
            />
            <text
              x={x + barW / 2}
              y={y - 5}
              textAnchor="middle"
              className="fill-slate-600 text-[10px] font-mono tabular-nums"
            >
              {item.value >= 1000 ? `${(item.value / 1000).toFixed(1)}k` : item.value.toFixed(0)}
            </text>
            <text
              x={x + barW / 2}
              y={height - 10}
              textAnchor="middle"
              className="fill-slate-500 text-[10px] font-mono"
            >
              {item.label}
            </text>
          </g>
        );
      })}
    </svg>
  );
};

// ---------------------------------------------------------------------------
// Tornado Sensitivity Chart
// ---------------------------------------------------------------------------
interface TornadoItem {
  driver: string;
  lowImpactPct: number;
  highImpactPct: number;
}

export const SensitivityTornadoChart: React.FC<{ items: TornadoItem[] }> = ({ items }) => {
  const maxAbs = Math.max(
    10,
    ...items.flatMap((i) => [Math.abs(i.lowImpactPct), Math.abs(i.highImpactPct)])
  );

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between text-xs text-slate-500 border-b border-slate-100 pb-2">
        <span>负向冲击 (需求减少 %)</span>
        <span>基准线 (0%)</span>
        <span>正向拉动 (需求增加 %)</span>
      </div>
      {items.map((item) => {
        const leftWidth = (Math.abs(Math.min(0, item.lowImpactPct)) / maxAbs) * 50;
        const rightWidth = (Math.max(0, item.highImpactPct) / maxAbs) * 50;
        return (
          <div key={item.driver} className="space-y-1">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-slate-700">{item.driver}</span>
              <span className="font-mono tabular-nums text-slate-600">
                {item.lowImpactPct.toFixed(1)}% ~ +{item.highImpactPct.toFixed(1)}%
              </span>
            </div>
            <div className="relative h-4 w-full rounded-sm bg-slate-100">
              <div className="absolute left-1/2 top-0 bottom-0 w-px bg-slate-400 z-10" />
              <div
                className="absolute top-0.5 bottom-0.5 bg-rose-500/80 rounded-l-xs"
                style={{ right: "50%", width: `${leftWidth}%` }}
              />
              <div
                className="absolute top-0.5 bottom-0.5 bg-teal-600/85 rounded-r-xs"
                style={{ left: "50%", width: `${rightWidth}%` }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
};

// ---------------------------------------------------------------------------
// Radar Comparison Chart
// ---------------------------------------------------------------------------
interface RadarModelData {
  name: string;
  color: string;
  scores: number[]; // 5 values between 0 and 100
}

export const RadarComparisonChart: React.FC<{
  axes: string[];
  models: RadarModelData[];
}> = ({ axes, models }) => {
  const size = 280;
  const cx = size / 2;
  const cy = size / 2;
  const r = 92;
  const count = axes.length;

  const angleOf = (i: number) => -Math.PI / 2 + (2 * Math.PI * i) / count;
  const pointOf = (i: number, pct: number) => {
    const a = angleOf(i);
    const dist = (pct / 100) * r;
    return [cx + dist * Math.cos(a), cy + dist * Math.sin(a)];
  };

  return (
    <div className="flex flex-col items-center">
      <svg viewBox={`0 0 ${size} ${size}`} className="w-64 h-64">
        {[25, 50, 75, 100].map((lvl) => {
          const pts = axes.map((_, i) => pointOf(i, lvl).join(",")).join(" ");
          return (
            <polygon
              key={lvl}
              points={pts}
              fill="none"
              stroke="#E2E8F0"
              strokeWidth={1}
            />
          );
        })}
        {axes.map((ax, i) => {
          const [x2, y2] = pointOf(i, 100);
          const [lx, ly] = pointOf(i, 122);
          return (
            <g key={ax}>
              <line x1={cx} y1={cy} x2={x2} y2={y2} stroke="#CBD5E1" strokeWidth={1} />
              <text
                x={lx}
                y={ly + 3}
                textAnchor="middle"
                className="fill-slate-600 text-[10px] font-medium"
              >
                {ax}
              </text>
            </g>
          );
        })}
        {models.map((m) => {
          const pts = m.scores.map((s, i) => pointOf(i, s).join(",")).join(" ");
          return (
            <polygon
              key={m.name}
              points={pts}
              fill={m.color}
              fillOpacity={0.14}
              stroke={m.color}
              strokeWidth={2}
            />
          );
        })}
      </svg>
      <div className="mt-2 flex flex-wrap justify-center gap-3 text-xs">
        {models.map((m) => (
          <div key={m.name} className="flex items-center gap-1.5 text-slate-700">
            <span className="h-2.5 w-2.5 rounded-xs" style={{ backgroundColor: m.color }} />
            <span>{m.name}</span>
          </div>
        ))}
      </div>
    </div>
  );
};

// ---------------------------------------------------------------------------
// Sparkline Chart
// ---------------------------------------------------------------------------
export const SparklineChart: React.FC<{
  values: number[];
  color?: string;
  height?: number;
}> = ({ values, color = "#2563EB", height = 44 }) => {
  const width = 180;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = Math.max(1, max - min);
  const pts = values
    .map((v, i) => {
      const x = (i / Math.max(1, values.length - 1)) * width;
      const y = height - 4 - ((v - min) / span) * (height - 8);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");

  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-11 overflow-visible">
      <polyline fill="none" stroke={color} strokeWidth={1.8} points={pts} strokeLinecap="round" />
    </svg>
  );
};

// ---------------------------------------------------------------------------
// Residual ACF / PACF Chart with ±1.96/sqrt(n) Significance Bounds
// ---------------------------------------------------------------------------
export interface ResidualAcfItem {
  lag: number;
  acf: number;
  pacf: number;
}

export const ResidualACFChart: React.FC<{
  items: ResidualAcfItem[];
  sigBound: number;
  mode: "acf" | "pacf";
  height?: number;
}> = ({ items, sigBound, mode, height = 240 }) => {
  const [hoverLag, setHoverLag] = useState<number | null>(null);

  const width = 560;
  const pad = { top: 22, right: 20, bottom: 32, left: 48 };
  const innerW = width - pad.left - pad.right;
  const innerH = height - pad.top - pad.bottom;

  const vals = items.map((d) => (mode === "acf" ? d.acf : d.pacf));
  const yAbsMax = Math.min(1, Math.max(0.5, sigBound * 1.45, ...vals.map(Math.abs)) * 1.12);

  const yOf = (v: number) =>
    pad.top + innerH / 2 - (v / yAbsMax) * (innerH / 2);
  const zeroY = yOf(0);
  const upperY = yOf(sigBound);
  const lowerY = yOf(-sigBound);

  const slotW = innerW / Math.max(1, items.length);
  const barW = Math.min(22, slotW * 0.56);

  const hoveredItem = hoverLag !== null ? items.find((d) => d.lag === hoverLag) : null;

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600">
        <div className="flex flex-wrap items-center gap-3">
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-2.5 w-2.5 rounded-xs bg-blue-600" />
            正常白噪声范围
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-2.5 w-2.5 rounded-xs bg-rose-600" />
            显著自相关超界
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-0.5 w-3.5 border-t border-dashed border-amber-600" />
            ±1.96/√n = ±{sigBound.toFixed(2)}
          </span>
        </div>
        {hoveredItem && (
          <span className="font-mono tabular-nums text-slate-800">
            Lag-{hoveredItem.lag}: ACF={hoveredItem.acf.toFixed(3)} · PACF={hoveredItem.pacf.toFixed(3)}
          </span>
        )}
      </div>

      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full"
        onMouseLeave={() => setHoverLag(null)}
      >
        {/* Y Gridlines */}
        {[-yAbsMax, -yAbsMax / 2, 0, yAbsMax / 2, yAbsMax].map((tv, i) => {
          const y = yOf(tv);
          return (
            <g key={i}>
              <line
                x1={pad.left}
                x2={width - pad.right}
                y1={y}
                y2={y}
                stroke={tv === 0 ? "#64748B" : "#E2E8F0"}
                strokeWidth={tv === 0 ? 1.2 : 1}
              />
              <text
                x={pad.left - 8}
                y={y + 3}
                textAnchor="end"
                className="fill-slate-400 text-[10px] font-mono tabular-nums"
              >
                {tv.toFixed(2)}
              </text>
            </g>
          );
        })}

        {/* Significance Band Shading & Dashed Lines */}
        <rect
          x={pad.left}
          y={upperY}
          width={innerW}
          height={Math.max(0, lowerY - upperY)}
          fill="#FEF3C7"
          fillOpacity={0.28}
        />
        <line
          x1={pad.left}
          x2={width - pad.right}
          y1={upperY}
          y2={upperY}
          stroke="#D97706"
          strokeDasharray="4 4"
          strokeWidth={1.3}
        />
        <line
          x1={pad.left}
          x2={width - pad.right}
          y1={lowerY}
          y2={lowerY}
          stroke="#D97706"
          strokeDasharray="4 4"
          strokeWidth={1.3}
        />

        {/* Lag Bars */}
        {items.map((item, idx) => {
          const val = mode === "acf" ? item.acf : item.pacf;
          const xCenter = pad.left + idx * slotW + slotW / 2;
          const barX = xCenter - barW / 2;
          const valY = yOf(val);
          const barY = Math.min(zeroY, valY);
          const barH = Math.max(2, Math.abs(zeroY - valY));
          const isSig = Math.abs(val) > sigBound;
          const isHovered = hoverLag === item.lag;

          return (
            <g
              key={item.lag}
              onMouseEnter={() => setHoverLag(item.lag)}
              className="cursor-pointer"
            >
              <rect
                x={pad.left + idx * slotW}
                y={pad.top}
                width={slotW}
                height={innerH}
                fill={isHovered ? "#F8FAFC" : "transparent"}
              />
              <rect
                x={barX}
                y={barY}
                width={barW}
                height={barH}
                rx={2}
                fill={isSig ? "#DC2626" : "#2563EB"}
                fillOpacity={isHovered ? 1 : 0.85}
              />
              <text
                x={xCenter}
                y={height - 10}
                textAnchor="middle"
                className="fill-slate-500 text-[10px] font-mono tabular-nums"
              >
                L{item.lag}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
};

// ---------------------------------------------------------------------------
// 45° Calibration Scatter Chart (Actual vs Predicted + ±10% Envelope)
// ---------------------------------------------------------------------------
export interface CalibrationPoint {
  period: string;
  actual: number;
  predicted: number;
}

export const CalibrationScatterChart: React.FC<{
  points: CalibrationPoint[];
  unit?: string;
  height?: number;
}> = ({ points, unit = "", height = 240 }) => {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const width = 560;
  const pad = { top: 20, right: 24, bottom: 36, left: 58 };
  const innerW = width - pad.left - pad.right;
  const innerH = height - pad.top - pad.bottom;

  const allVals = points.flatMap((p) => [p.actual, p.predicted]).filter(Number.isFinite);
  const rawMin = allVals.length ? Math.min(...allVals) : 0;
  const rawMax = allVals.length ? Math.max(...allVals) : 100;
  const span = Math.max(10, rawMax - rawMin);
  const minV = Math.max(0, rawMin - span * 0.1);
  const maxV = rawMax + span * 0.12;

  const xOf = (v: number) => pad.left + ((v - minV) / (maxV - minV)) * innerW;
  const yOf = (v: number) => pad.top + innerH - ((v - minV) / (maxV - minV)) * innerH;

  // OLS fit: actual = a + b * predicted
  const n = points.length;
  const meanX = n > 0 ? points.reduce((s, p) => s + p.predicted, 0) / n : 0;
  const meanY = n > 0 ? points.reduce((s, p) => s + p.actual, 0) / n : 0;
  let num = 0;
  let den = 0;
  for (const p of points) {
    num += (p.predicted - meanX) * (p.actual - meanY);
    den += (p.predicted - meanX) * (p.predicted - meanX);
  }
  const slope = den > 1e-9 ? num / den : 1;
  const intercept = meanY - slope * meanX;

  const ticks = 5;
  const tickVals = Array.from(
    { length: ticks },
    (_, i) => minV + ((maxV - minV) * i) / (ticks - 1)
  );

  // ±10% band polygon clipped roughly to domain
  const bandPts = [
    `${xOf(minV).toFixed(1)},${yOf(Math.min(maxV, minV * 1.1)).toFixed(1)}`,
    `${xOf(maxV).toFixed(1)},${yOf(Math.min(maxV, maxV * 1.1)).toFixed(1)}`,
    `${xOf(maxV).toFixed(1)},${yOf(Math.max(minV, maxV * 0.9)).toFixed(1)}`,
    `${xOf(minV).toFixed(1)},${yOf(Math.max(minV, minV * 0.9)).toFixed(1)}`,
  ].join(" ");

  const olsY1 = Math.max(minV, Math.min(maxV, intercept + slope * minV));
  const olsY2 = Math.max(minV, Math.min(maxV, intercept + slope * maxV));
  const within10Count = points.filter(
    (p) => p.actual > 0 && Math.abs(p.actual - p.predicted) / p.actual <= 0.1
  ).length;
  const within10Pct = n > 0 ? (within10Count / n) * 100 : 0;

  const hovered = hoverIdx !== null ? points[hoverIdx] : null;

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600">
        <div className="flex flex-wrap items-center gap-3">
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-0.5 w-3.5 border-t border-dashed border-slate-500" />
            45° 完美校准线 (Y=F)
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-0.5 w-3.5 bg-teal-600" />
            校准回归线 (斜率={slope.toFixed(2)})
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-2.5 w-3.5 rounded-xs bg-blue-500/15 border border-blue-400/30" />
            ±10% 校准带 ({within10Pct.toFixed(0)}% 命中)
          </span>
        </div>
        {hovered && (
          <span className="font-mono tabular-nums text-slate-800">
            {hovered.period}: 实际 {hovered.actual.toFixed(1)} / 预测 {hovered.predicted.toFixed(1)}{" "}
            {unit}
          </span>
        )}
      </div>

      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full"
        onMouseLeave={() => setHoverIdx(null)}
      >
        {/* Grid */}
        {tickVals.map((tv, i) => {
          const x = xOf(tv);
          const y = yOf(tv);
          return (
            <g key={i}>
              <line x1={pad.left} x2={width - pad.right} y1={y} y2={y} stroke="#E2E8F0" />
              <line x1={x} x2={x} y1={pad.top} y2={pad.top + innerH} stroke="#F1F5F9" />
              <text
                x={pad.left - 8}
                y={y + 3}
                textAnchor="end"
                className="fill-slate-400 text-[10px] font-mono tabular-nums"
              >
                {tv >= 1000 ? `${(tv / 1000).toFixed(1)}k` : tv.toFixed(0)}
              </text>
              <text
                x={x}
                y={height - 14}
                textAnchor="middle"
                className="fill-slate-400 text-[10px] font-mono tabular-nums"
              >
                {tv >= 1000 ? `${(tv / 1000).toFixed(1)}k` : tv.toFixed(0)}
              </text>
            </g>
          );
        })}

        {/* Axis Titles */}
        <text
          x={pad.left + innerW / 2}
          y={height - 2}
          textAnchor="middle"
          className="fill-slate-500 text-[10px]"
        >
          模型预测值 F ({unit})
        </text>

        {/* ±10% Envelope */}
        <polygon points={bandPts} fill="#3B82F6" fillOpacity={0.1} />

        {/* 45° Diagonal Reference */}
        <line
          x1={xOf(minV)}
          y1={yOf(minV)}
          x2={xOf(maxV)}
          y2={yOf(maxV)}
          stroke="#64748B"
          strokeDasharray="5 4"
          strokeWidth={1.4}
        />

        {/* OLS Calibration Line */}
        <line
          x1={xOf(minV)}
          y1={yOf(olsY1)}
          x2={xOf(maxV)}
          y2={yOf(olsY2)}
          stroke="#0D9488"
          strokeWidth={1.8}
        />

        {/* Scatter Points */}
        {points.map((p, idx) => {
          const cx = xOf(p.predicted);
          const cy = yOf(p.actual);
          const isHov = hoverIdx === idx;
          return (
            <circle
              key={p.period + idx}
              cx={cx}
              cy={cy}
              r={isHov ? 6 : 4}
              fill={isHov ? "#1D4ED8" : "#2563EB"}
              fillOpacity={0.82}
              stroke="#FFFFFF"
              strokeWidth={1.2}
              className="cursor-pointer"
              onMouseEnter={() => setHoverIdx(idx)}
            />
          );
        })}
      </svg>
    </div>
  );
};

