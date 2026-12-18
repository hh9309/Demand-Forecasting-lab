import React from "react";
import {
  CaseStudyDataset,
  DemandRecord,
  EnsembleWeights,
  ModelForecastResult,
  ModuleId,
} from "../../types/forecasting";
import { RadarComparisonChart, TimeSeriesChart } from "../charts/InteractiveCharts";

interface Module07Props {
  dataset: CaseStudyDataset;
  records: DemandRecord[];
  futurePeriods: string[];
  models: Record<string, ModelForecastResult>;
  ensembleResult: ModelForecastResult;
  weights: EnsembleWeights;
  onUpdateWeights: (next: EnsembleWeights) => void;
  onAutoOptimizeWeights: () => void;
  onNavigate: (id: ModuleId) => void;
}

export const Module07ModelComparison: React.FC<Module07Props> = ({
  dataset,
  records,
  futurePeriods,
  models,
  ensembleResult,
  weights,
  onUpdateWeights,
  onAutoOptimizeWeights,
  onNavigate,
}) => {
  const allLabels = [...records.map((r) => r.period), ...futurePeriods];
  const splitIndex = records.length;

  const modelList = [
    models.sma,
    models.holtWinters,
    models.arima,
    models.randomForest,
    models.xgboost,
    ensembleResult,
  ];

  const weightSum =
    weights.sma +
    weights.holtWinters +
    weights.arima +
    weights.randomForest +
    weights.xgboost;

  const actualSeries: Array<number | null> = [
    ...records.map((r) => r.demand),
    ...futurePeriods.map(() => null),
  ];

  const toFullSeries = (m: ModelForecastResult): Array<number | null> => [
    ...m.fitted.slice(-12),
    ...m.forecast,
  ];

  const recentLabels = [...records.slice(-12).map((r) => r.period), ...futurePeriods];
  const recentActual: Array<number | null> = [
    ...records.slice(-12).map((r) => r.demand),
    ...futurePeriods.map(() => null),
  ];

  const bestSingle = [...modelList]
    .filter((m) => m.modelKey !== "ensemble")
    .sort((a, b) => a.metrics.rmse - b.metrics.rmse)[0];

  const toRadarScore = (m: ModelForecastResult): number[] => {
    const acc = Math.max(20, Math.min(98, 100 - m.metrics.mape * 2.4));
    const stability = Math.max(25, Math.min(96, 100 - Math.abs(m.metrics.trackingSignal) * 8));
    const trendCap = m.modelKey === "sma" ? 45 : m.modelKey === "holtWinters" ? 88 : 85;
    const seasonCap = m.modelKey === "sma" ? 38 : m.modelKey === "holtWinters" ? 94 : 84;
    const interp =
      m.modelKey === "sma" || m.modelKey === "holtWinters"
        ? 92
        : m.modelKey === "arima"
          ? 80
          : 72;
    return [acc, stability, trendCap, seasonCap, interp];
  };

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-col gap-4 border-b border-slate-200 pb-6 md:flex-row md:items-end md:justify-between">
        <div>
          <p className="text-xs font-medium text-slate-500">第四层：评价与模拟 · 模块 07</p>
          <h2 className="mt-1 text-2xl font-semibold tracking-tight text-slate-900">
            多模型横向对比与加权组合预测
          </h2>
          <p className="mt-1.5 max-w-3xl text-sm leading-relaxed text-slate-600">
            同屏比较五大统计与机器学习模型在回测期与未来视野的预测轨迹，利用逆均方根误差 (Inverse-RMSE²) 准则自动优化组合权重，降低单一模型结构偏差风险。
          </p>
        </div>
        <button
          onClick={() => onNavigate("08")}
          className="shrink-0 whitespace-nowrap rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-700"
        >
          查看误差诊断详情 →
        </button>
      </div>

      {/* Overlay Multi-Model Chart + Weight Optimizer */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="rounded-xl border border-slate-200 bg-white p-6 lg:col-span-8">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-semibold text-slate-900">
                近12期拟合与未来 {futurePeriods.length} 期多模型预测轨迹对比
              </h3>
              <p className="text-xs text-slate-500">
                最优单模型：{bestSingle?.modelName} (RMSE={bestSingle?.metrics.rmse.toFixed(1)}) ·
                组合模型 RMSE={ensembleResult.metrics.rmse.toFixed(1)}
              </p>
            </div>
          </div>

          <TimeSeriesChart
            labels={recentLabels}
            splitIndex={Math.min(12, records.length)}
            bandLower={ensembleResult.lower95}
            bandUpper={ensembleResult.upper95}
            bandLabel="组合预测 95% 区间"
            series={[
              { id: "actual", label: "实际需求", color: "#0F172A", values: recentActual, strokeWidth: 2.5 },
              {
                id: "hw",
                label: "Holt-Winters",
                color: "#0D9488",
                values: toFullSeries(models.holtWinters),
                dashed: true,
                strokeWidth: 1.6,
              },
              {
                id: "arima",
                label: "SARIMA",
                color: "#D97706",
                values: toFullSeries(models.arima),
                dashed: true,
                strokeWidth: 1.6,
              },
              {
                id: "xgb",
                label: "XGBoost",
                color: "#7C3AED",
                values: toFullSeries(models.xgboost),
                dashed: true,
                strokeWidth: 1.6,
              },
              {
                id: "ensemble",
                label: "加权组合预测",
                color: "#2563EB",
                values: toFullSeries(ensembleResult),
                strokeWidth: 2.8,
              },
            ]}
            unit={dataset.unit}
            height={315}
          />
          <p className="mt-2 text-xs text-slate-400">
            注：全量序列共 {allLabels.length} 期（{splitIndex} 期历史 + {futurePeriods.length} 期预测），此处聚焦最近 12 期与未来预测以突显模型分化。
          </p>
        </div>

        {/* Ensemble Weight Sliders */}
        <div className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-6 lg:col-span-4">
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-slate-900">组合权重分配器</h3>
              <button
                onClick={onAutoOptimizeWeights}
                className="whitespace-nowrap rounded-lg bg-blue-50 px-2.5 py-1.5 text-xs font-medium text-blue-700 hover:bg-blue-100"
              >
                最优 RMSE 自动赋权
              </button>
            </div>

            {(
              [
                { key: "sma", label: "移动平均 (SMA)" },
                { key: "holtWinters", label: "Holt-Winters 季节" },
                { key: "arima", label: "SARIMA 自回归" },
                { key: "randomForest", label: "随机森林 (RF)" },
                { key: "xgboost", label: "XGBoost 梯度提升" },
              ] as const
            ).map((item) => {
              const rawVal = weights[item.key];
              const pct = weightSum > 0 ? (rawVal / weightSum) * 100 : 0;
              return (
                <div key={item.key}>
                  <div className="mb-1 flex justify-between text-xs">
                    <span className="font-medium text-slate-700">{item.label}</span>
                    <span className="font-mono tabular-nums text-slate-900">
                      {pct.toFixed(0)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={rawVal}
                    onChange={(e) =>
                      onUpdateWeights({ ...weights, [item.key]: Number(e.target.value) })
                    }
                    className="w-full accent-blue-600"
                  />
                </div>
              );
            })}
          </div>

          <div className="mt-5 flex items-center justify-between border-t border-slate-100 pt-4 text-xs">
            <button
              onClick={() =>
                onUpdateWeights({
                  sma: 0.2,
                  holtWinters: 0.2,
                  arima: 0.2,
                  randomForest: 0.2,
                  xgboost: 0.2,
                })
              }
              className="text-slate-600 hover:text-slate-900 underline"
            >
              重置为等权重 (20%×5)
            </button>
            <span className="font-mono tabular-nums text-blue-700 font-semibold">
              组合 MAPE: {ensembleResult.metrics.mape.toFixed(2)}%
            </span>
          </div>
        </div>
      </div>

      {/* Benchmark Table + Radar Chart */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="rounded-xl border border-slate-200 bg-white overflow-hidden lg:col-span-7">
          <div className="border-b border-slate-200 px-6 py-4">
            <h3 className="text-sm font-semibold text-slate-900">六大模型核心精度与未来首期预测对比</h3>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="px-4 py-2.5 font-medium">模型名称</th>
                  <th className="px-4 py-2.5 font-medium text-right">MAE</th>
                  <th className="px-4 py-2.5 font-medium text-right">RMSE</th>
                  <th className="px-4 py-2.5 font-medium text-right">MAPE</th>
                  <th className="px-4 py-2.5 font-medium text-right">未来均值</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {modelList.map((m) => {
                  const avgF =
                    m.forecast.reduce((a, b) => a + b, 0) / Math.max(1, m.forecast.length);
                  const isEnsemble = m.modelKey === "ensemble";
                  return (
                    <tr
                      key={m.modelKey}
                      className={isEnsemble ? "bg-blue-50/50 font-medium" : "hover:bg-slate-50/70"}
                    >
                      <td className="px-4 py-2.5 text-slate-900">
                        {m.modelName}
                        <span className="ml-2 text-[11px] text-slate-400">{m.category}</span>
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-700">
                        {m.metrics.mae.toFixed(1)}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-900">
                        {m.metrics.rmse.toFixed(1)}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums text-blue-700">
                        {m.metrics.mape.toFixed(2)}%
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-900">
                        {avgF.toFixed(1)} {dataset.unit}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {actualSeries.length > 0 && (
            <div className="border-t border-slate-100 px-6 py-3 text-xs text-slate-500">
              结论提示：多模型组合预测通常能够平抑单一模型在结构转折点上的方差波动，提供更稳健的安全库存基线。
            </div>
          )}
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-6 lg:col-span-5">
          <h3 className="mb-1 text-base font-semibold text-slate-900">模型五维能力雷达图</h3>
          <p className="mb-2 text-xs text-slate-500">
            综合评估预测精度、追踪稳定性、趋势外推与季节适应能力
          </p>
          <RadarComparisonChart
            axes={["预测精度", "稳定性", "趋势捕捉", "季节适应", "可解释性"]}
            models={[
              { name: "Holt-Winters", color: "#0D9488", scores: toRadarScore(models.holtWinters) },
              { name: "XGBoost", color: "#7C3AED", scores: toRadarScore(models.xgboost) },
              { name: "加权组合", color: "#2563EB", scores: toRadarScore(ensembleResult) },
            ]}
          />
        </div>
      </div>
    </div>
  );
};
