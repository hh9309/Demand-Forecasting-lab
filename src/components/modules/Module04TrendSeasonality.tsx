import React, { useMemo, useState } from "react";
import { CaseStudyDataset, DemandRecord, ModuleId } from "../../types/forecasting";
import { computeDescriptiveStats, decomposeSeries } from "../../utils/forecastEngine";
import { BarComparisonChart, TimeSeriesChart } from "../charts/InteractiveCharts";

interface Module04Props {
  dataset: CaseStudyDataset;
  records: DemandRecord[];
  onNavigate: (id: ModuleId) => void;
}

export const Module04TrendSeasonality: React.FC<Module04Props> = ({
  dataset,
  records,
  onNavigate,
}) => {
  const [mode, setMode] = useState<"additive" | "multiplicative">("multiplicative");
  const [sliceView, setSliceView] = useState<"all" | "trend-cycle" | "seasonal-matrix">("all");

  const decomp = useMemo(
    () => decomposeSeries(records, dataset.seasonPeriod, mode),
    [records, dataset.seasonPeriod, mode]
  );
  const stats = useMemo(() => computeDescriptiveStats(records), [records]);

  const labels = decomp.map((d) => d.period);

  // Average seasonal profile across 12 months
  const monthlySeasonalBars = useMemo(() => {
    const sums = new Array(12).fill(0);
    const cnts = new Array(12).fill(0);
    records.forEach((r, idx) => {
      const m = Number(r.period.split("-")[1]) - 1;
      if (m >= 0 && m < 12) {
        sums[m] += decomp[idx]?.seasonal ?? 0;
        cnts[m]++;
      }
    });
    return sums.map((s, m) => ({
      label: `${m + 1}月`,
      value: cnts[m] > 0 ? s / cnts[m] : 0,
      color: (cnts[m] > 0 ? s / cnts[m] : 0) >= 0 ? "#0D9488" : "#D97706",
    }));
  }, [records, decomp]);

  // Year x Month Heatmap
  const heatmapData = useMemo(() => {
    const yearsMap: Record<string, Array<number | null>> = {};
    records.forEach((r) => {
      const [y, mStr] = r.period.split("-");
      const mIdx = Number(mStr) - 1;
      if (!yearsMap[y]) yearsMap[y] = new Array(12).fill(null);
      if (mIdx >= 0 && mIdx < 12) yearsMap[y][mIdx] = r.demand;
    });
    const maxVal = Math.max(...records.map((r) => r.demand), 1);
    const minVal = Math.min(...records.map((r) => r.demand), 0);
    return { years: Object.entries(yearsMap), minVal, maxVal };
  }, [records]);

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-col gap-4 border-b border-slate-200 pb-6 md:flex-row md:items-end md:justify-between">
        <div>
          <p className="text-xs font-medium text-slate-500">第二层：数据与特征 · 模块 04</p>
          <h2 className="mt-1 text-2xl font-semibold tracking-tight text-slate-900">
            趋势分析与季节性分解
          </h2>
          <p className="mt-1.5 max-w-3xl text-sm leading-relaxed text-slate-600">
            将原始需求序列拆解为长期趋势 (Trend)、周期波动 (Cyclical)、季节成分 (Seasonal) 与随机残差 (Residual)，辨识序列的加法或乘性结构特征。
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1 text-xs">
            <button
              onClick={() => setMode("additive")}
              className={`whitespace-nowrap rounded-md px-3 py-1.5 font-medium transition-colors ${
                mode === "additive" ? "bg-white text-slate-900 shadow-xs" : "text-slate-600"
              }`}
            >
              加法模型 (Y = T+S+C+E)
            </button>
            <button
              onClick={() => setMode("multiplicative")}
              className={`whitespace-nowrap rounded-md px-3 py-1.5 font-medium transition-colors ${
                mode === "multiplicative" ? "bg-white text-slate-900 shadow-xs" : "text-slate-600"
              }`}
            >
              乘性模型 (Y = T×S×C×E)
            </button>
          </div>
          <button
            onClick={() => onNavigate("05")}
            className="whitespace-nowrap rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-blue-700"
          >
            前往时间序列预测 →
          </button>
        </div>
      </div>

      {/* Diagnostic Metrics + View Slice Switch */}
      <div className="flex flex-col gap-4 rounded-xl border border-slate-200 bg-white p-5 lg:flex-row lg:items-center lg:justify-between">
        <div className="grid grid-cols-2 gap-6 sm:grid-cols-4 text-xs">
          <div>
            <span className="text-slate-500">线性趋势斜率</span>
            <p className="mt-1 font-mono text-base font-semibold tabular-nums text-slate-900">
              {stats.trendSlope >= 0 ? "+" : ""}
              {stats.trendSlope.toFixed(1)} {dataset.unit}/期
            </p>
          </div>
          <div>
            <span className="text-slate-500">季节性强度指标</span>
            <p className="mt-1 font-mono text-base font-semibold tabular-nums text-blue-700">
              {(stats.seasonalityStrength * 100).toFixed(1)}%
            </p>
          </div>
          <div>
            <span className="text-slate-500">年度季节周期</span>
            <p className="mt-1 font-mono text-base font-semibold tabular-nums text-slate-900">
              {dataset.seasonPeriod} 期
            </p>
          </div>
          <div>
            <span className="text-slate-500">建议模型族</span>
            <p className="mt-1 font-semibold text-teal-700">
              {stats.seasonalityStrength > 0.45 ? "Holt-Winters / SARIMA" : "Holt 趋势 / ML回归"}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1 text-xs shrink-0">
          {(
            [
              { id: "all", label: "四成分分解全景" },
              { id: "trend-cycle", label: "趋势与周期对比" },
              { id: "seasonal-matrix", label: "月度矩阵切片" },
            ] as const
          ).map((s) => (
            <button
              key={s.id}
              onClick={() => setSliceView(s.id)}
              className={`whitespace-nowrap rounded-md px-3 py-1.5 font-medium transition-colors ${
                sliceView === s.id ? "bg-white text-slate-900 shadow-xs" : "text-slate-600"
              }`}
            >
              {s.label}
            </button>
          ))}
        </div>
      </div>

      {/* Main Decomposition Charts */}
      {sliceView !== "seasonal-matrix" && (
        <div className="space-y-6">
          <div className="rounded-xl border border-slate-200 bg-white p-6">
            <h3 className="mb-3 text-base font-semibold text-slate-900">
              原始序列 vs 长期线性趋势 (T) 与移动平均趋势周期 (TC)
            </h3>
            <TimeSeriesChart
              labels={labels}
              series={[
                {
                  id: "orig",
                  label: "原始实际需求",
                  color: "#0D9488",
                  values: decomp.map((d) => d.original),
                },
                {
                  id: "trend",
                  label: "长期线性趋势 (T)",
                  color: "#2563EB",
                  values: decomp.map((d) => d.trend),
                  dashed: true,
                },
                {
                  id: "tc",
                  label: "中心移动平均 (T+C)",
                  color: "#7C3AED",
                  values: decomp.map((d) => d.trend + d.cyclical),
                },
              ]}
              unit={dataset.unit}
              height={265}
            />
          </div>

          {sliceView === "all" && (
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
              <div className="rounded-xl border border-slate-200 bg-white p-6">
                <h3 className="mb-3 text-base font-semibold text-slate-900">
                  季节波动成分 (Seasonal)
                </h3>
                <TimeSeriesChart
                  labels={labels}
                  series={[
                    {
                      id: "seasonal",
                      label: "季节偏移量",
                      color: "#D97706",
                      values: decomp.map((d) => d.seasonal),
                    },
                  ]}
                  unit={dataset.unit}
                  height={210}
                />
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-6">
                <h3 className="mb-3 text-base font-semibold text-slate-900">
                  周期扰动与随机残差 (Cyclical & Residual)
                </h3>
                <TimeSeriesChart
                  labels={labels}
                  series={[
                    {
                      id: "cyclical",
                      label: "周期成分 (C)",
                      color: "#6366F1",
                      values: decomp.map((d) => d.cyclical),
                    },
                    {
                      id: "residual",
                      label: "随机残差 (E)",
                      color: "#DC2626",
                      values: decomp.map((d) => d.residual),
                      dashed: true,
                    },
                  ]}
                  unit={dataset.unit}
                  height={210}
                />
              </div>
            </div>
          )}
        </div>
      )}

      {/* Monthly Seasonal Profile + Year x Month Heatmap */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="rounded-xl border border-slate-200 bg-white p-6 lg:col-span-5">
          <h3 className="mb-1 text-base font-semibold text-slate-900">1-12月平均季节效应</h3>
          <p className="mb-4 text-xs text-slate-500">正值代表旺季拉升，负值代表淡季回落</p>
          <BarComparisonChart items={monthlySeasonalBars} unit={` ${dataset.unit}`} height={230} />
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-6 lg:col-span-7">
          <h3 className="mb-1 text-base font-semibold text-slate-900">年度 × 月份需求强度热力矩阵</h3>
          <p className="mb-4 text-xs text-slate-500">纵向对比跨年同期增长，横向识别年度峰谷节拍</p>
          <div className="overflow-x-auto">
            <table className="w-full text-center text-xs">
              <thead>
                <tr className="text-slate-500">
                  <th className="py-2 pr-2 text-left font-medium">年份</th>
                  {Array.from({ length: 12 }, (_, m) => (
                    <th key={m} className="py-2 font-medium">
                      {m + 1}月
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {heatmapData.years.map(([year, months]) => (
                  <tr key={year}>
                    <td className="py-2 pr-2 text-left font-mono font-semibold text-slate-700">
                      {year}
                    </td>
                    {months.map((val, idx) => {
                      if (val === null) {
                        return (
                          <td key={idx} className="p-1 font-mono text-slate-300">
                            -
                          </td>
                        );
                      }
                      const ratio =
                        (val - heatmapData.minVal) /
                        Math.max(1, heatmapData.maxVal - heatmapData.minVal);
                      const bgAlpha = 0.08 + ratio * 0.65;
                      const textClass = ratio > 0.62 ? "text-white" : "text-slate-800";
                      return (
                        <td key={idx} className="p-0.5">
                          <div
                            className={`rounded-sm py-1.5 font-mono text-[11px] tabular-nums ${textClass}`}
                            style={{ backgroundColor: `rgba(13, 148, 136, ${bgAlpha.toFixed(2)})` }}
                            title={`${year}-${String(idx + 1).padStart(2, "0")}: ${val} ${dataset.unit}`}
                          >
                            {val >= 1000 ? `${(val / 1000).toFixed(1)}k` : val}
                          </div>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
};
