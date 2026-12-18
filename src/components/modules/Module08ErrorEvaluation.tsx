import React, { useMemo, useState } from "react";
import {
  CaseStudyDataset,
  DemandRecord,
  ModelForecastResult,
  ModuleId,
  TimeSeriesParams,
} from "../../types/forecasting";
import { computeErrorMetrics, computeResidualACFAndPACF } from "../../utils/forecastEngine";
import {
  BarComparisonChart,
  CalibrationScatterChart,
  ResidualACFChart,
  TimeSeriesChart,
} from "../charts/InteractiveCharts";

interface Module08Props {
  dataset: CaseStudyDataset;
  records: DemandRecord[];
  models: Record<string, ModelForecastResult>;
  ensembleResult: ModelForecastResult;
  tsParams: TimeSeriesParams;
  onUpdateParams: (next: TimeSeriesParams) => void;
  onNavigate: (id: ModuleId) => void;
}

export const Module08ErrorEvaluation: React.FC<Module08Props> = ({
  dataset,
  records,
  models,
  ensembleResult,
  tsParams,
  onUpdateParams,
  onNavigate,
}) => {
  const [targetModelKey, setTargetModelKey] = useState<string>("ensemble");
  const [acfMode, setAcfMode] = useState<"acf" | "pacf">("acf");

  const allModels: Record<string, ModelForecastResult> = {
    ...models,
    ensemble: ensembleResult,
  };
  const activeModel = allModels[targetModelKey] ?? ensembleResult;
  const actual = records.map((r) => r.demand);

  const sliceMetrics = useMemo(
    () => computeErrorMetrics(actual, activeModel.fitted, tsParams.backtestSplit),
    [actual, activeModel.fitted, tsParams.backtestSplit]
  );

  const evalRecords = records.slice(-tsParams.backtestSplit);
  const evalFitted = activeModel.fitted.slice(-tsParams.backtestSplit);
  const evalResiduals = evalRecords.map((r, i) => r.demand - evalFitted[i]);

  // Residual Histogram (6 buckets centered around 0)
  const residualHistogram = useMemo(() => {
    if (evalResiduals.length === 0) return [];
    const maxAbs = Math.max(20, ...evalResiduals.map((v) => Math.abs(v)));
    const edges = [-maxAbs, -0.5 * maxAbs, -0.15 * maxAbs, 0.15 * maxAbs, 0.5 * maxAbs, maxAbs];
    const counts = new Array(5).fill(0);
    evalResiduals.forEach((e) => {
      for (let b = 0; b < 5; b++) {
        if (e <= edges[b + 1] || b === 4) {
          counts[b]++;
          break;
        }
      }
    });
    return counts.map((c, idx) => ({
      label: `${edges[idx].toFixed(0)}~${edges[idx + 1].toFixed(0)}`,
      value: c,
      color: idx === 2 ? "#0D9488" : idx === 0 || idx === 4 ? "#DC2626" : "#2563EB",
    }));
  }, [evalResiduals]);

  const acfDiagnostics = useMemo(
    () => computeResidualACFAndPACF(activeModel.residuals, 12),
    [activeModel.residuals]
  );

  const exceededLagCount = useMemo(
    () =>
      acfDiagnostics.points.filter((pt) => {
        const val = acfMode === "acf" ? pt.acf : pt.pacf;
        return Math.abs(val) > acfDiagnostics.sigBound;
      }).length,
    [acfDiagnostics, acfMode]
  );

  const calibrationPoints = useMemo(
    () =>
      evalRecords.map((rec, i) => ({
        period: rec.period,
        actual: rec.demand,
        predicted: evalFitted[i] ?? rec.demand,
      })),
    [evalRecords, evalFitted]
  );

  const tsAlert = Math.abs(sliceMetrics.trackingSignal) > 4;

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-col gap-4 border-b border-slate-200 pb-6 md:flex-row md:items-end md:justify-between">
        <div>
          <p className="text-xs font-medium text-slate-500">第四层：评价与模拟 · 模块 08</p>
          <h2 className="mt-1 text-2xl font-semibold tracking-tight text-slate-900">
            预测误差诊断与模型精度评价
          </h2>
          <p className="mt-1.5 max-w-3xl text-sm leading-relaxed text-slate-600">
            切片评估不同回测期数下的 MAE、MSE、RMSE、MAPE、sMAPE 与跟踪信号 (Tracking Signal)，排查系统性偏高或偏低偏差。
          </p>
        </div>
        <button
          onClick={() => onNavigate("09")}
          className="shrink-0 whitespace-nowrap rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-700"
        >
          进入需求情景敏感性模拟 →
        </button>
      </div>

      {/* Model & Backtest Window Slicers */}
      <div className="flex flex-col gap-4 rounded-xl border border-slate-200 bg-white p-5 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-3 text-xs">
          <span className="font-medium text-slate-500">待诊断模型：</span>
          <select
            value={targetModelKey}
            onChange={(e) => setTargetModelKey(e.target.value)}
            className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 font-medium text-slate-800"
          >
            <option value="ensemble">加权组合预测 (Ensemble)</option>
            <option value="holtWinters">Holt-Winters 季节模型</option>
            <option value="arima">SARIMA 自回归模型</option>
            <option value="xgboost">XGBoost 梯度提升树</option>
            <option value="randomForest">随机森林 (Random Forest)</option>
            <option value="holt">Holt 线性趋势</option>
            <option value="sma">移动平均 (SMA)</option>
          </select>
        </div>

        <div className="flex items-center gap-3 text-xs">
          <span className="font-medium text-slate-500">回测验证窗口切片：</span>
          <div className="flex rounded-lg bg-slate-100 p-0.5">
            {[6, 12, 18, 24].map((w) => (
              <button
                key={w}
                onClick={() => onUpdateParams({ ...tsParams, backtestSplit: w })}
                className={`whitespace-nowrap rounded-md px-3 py-1 font-mono font-medium ${
                  tsParams.backtestSplit === w
                    ? "bg-white text-slate-900 shadow-xs"
                    : "text-slate-600"
                }`}
              >
                近 {w} 期
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* 6 Core Metric Cards */}
      <div className="grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-6">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">平均绝对误差 MAE</p>
          <p className="mt-1.5 font-mono text-lg font-semibold tabular-nums text-slate-900">
            {sliceMetrics.mae.toFixed(2)}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">均方误差 MSE</p>
          <p className="mt-1.5 font-mono text-lg font-semibold tabular-nums text-slate-900">
            {sliceMetrics.mse.toFixed(0)}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">均方根误差 RMSE</p>
          <p className="mt-1.5 font-mono text-lg font-semibold tabular-nums text-blue-700">
            {sliceMetrics.rmse.toFixed(2)}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">平均百分比误差 MAPE</p>
          <p className="mt-1.5 font-mono text-lg font-semibold tabular-nums text-teal-700">
            {sliceMetrics.mape.toFixed(2)}%
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">平均偏差 Bias (MBE)</p>
          <p className="mt-1.5 font-mono text-lg font-semibold tabular-nums text-slate-900">
            {sliceMetrics.bias >= 0 ? "+" : ""}
            {sliceMetrics.bias.toFixed(1)}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">跟踪信号 TS (±4阈值)</p>
          <p
            className={`mt-1.5 font-mono text-lg font-semibold tabular-nums ${
              tsAlert ? "text-rose-600" : "text-teal-700"
            }`}
          >
            {sliceMetrics.trackingSignal.toFixed(2)}
          </p>
          <p className={`mt-0.5 text-[11px] font-medium ${tsAlert ? "text-rose-600" : "text-teal-700"}`}>
            {tsAlert ? "▲ 存在单边漂移风险" : "● 偏差受控"}
          </p>
        </div>
      </div>

      {/* Residual Series + Error Distribution */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="rounded-xl border border-slate-200 bg-white p-6 lg:col-span-7">
          <h3 className="mb-1 text-base font-semibold text-slate-900">
            残差时序波动图 (e_t = 实际值 - 预测值)
          </h3>
          <p className="mb-3 text-xs text-slate-500">
            理想模型的残差应围绕 0 线随机分布，无明显趋势漂移或周期残留
          </p>
          <TimeSeriesChart
            labels={evalRecords.map((r) => r.period)}
            series={[
              { id: "resid", label: "预测残差", color: "#DC2626", values: evalResiduals },
              {
                id: "zero",
                label: "零误差基准",
                color: "#94A3B8",
                values: evalResiduals.map(() => 0),
                dashed: true,
                strokeWidth: 1.2,
              },
            ]}
            unit={dataset.unit}
            height={235}
          />
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-6 lg:col-span-5">
          <h3 className="mb-1 text-base font-semibold text-slate-900">误差分布直方图</h3>
          <p className="mb-4 text-xs text-slate-500">
            sMAPE={sliceMetrics.smape.toFixed(2)}% · 决定系数 R²={sliceMetrics.r2.toFixed(3)}
          </p>
          <BarComparisonChart items={residualHistogram} unit="期" horizontal />
        </div>
      </div>

      {/* Residual ACF/PACF + 45° Actual vs Predicted Calibration Scatter */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="rounded-xl border border-slate-200 bg-white p-6 lg:col-span-6 space-y-3">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h3 className="text-base font-semibold text-slate-900">
                残差滞后自相关诊断 ({acfMode === "acf" ? "ACF" : "PACF"})
              </h3>
              <p className="text-xs text-slate-500">
                基于全部 {activeModel.residuals.length} 期残差检测 1~12 期滞后相关性 ·{" "}
                {exceededLagCount === 0
                  ? "全部滞后项处于白噪声区间"
                  : `有 ${exceededLagCount} 阶滞后超出 ±1.96/√n 显著边界`}
              </p>
            </div>
            <div className="flex rounded-lg bg-slate-100 p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setAcfMode("acf")}
                className={`rounded-md px-2.5 py-1 font-medium ${
                  acfMode === "acf" ? "bg-white text-slate-900 shadow-xs" : "text-slate-600"
                }`}
              >
                ACF 自相关
              </button>
              <button
                type="button"
                onClick={() => setAcfMode("pacf")}
                className={`rounded-md px-2.5 py-1 font-medium ${
                  acfMode === "pacf" ? "bg-white text-slate-900 shadow-xs" : "text-slate-600"
                }`}
              >
                PACF 偏自相关
              </button>
            </div>
          </div>

          <ResidualACFChart
            items={acfDiagnostics.points}
            sigBound={acfDiagnostics.sigBound}
            mode={acfMode}
            height={240}
          />
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-6 lg:col-span-6 space-y-3">
          <div>
            <h3 className="text-base font-semibold text-slate-900">
              实际需求 vs 预测值 45° 校准散点图
            </h3>
            <p className="text-xs text-slate-500">
              评估当前回测窗口（近 {evalRecords.length} 期）是否存在高低位系统性斜率倾斜或尺度偏差
            </p>
          </div>
          <CalibrationScatterChart
            points={calibrationPoints}
            unit={dataset.unit}
            height={240}
          />
        </div>
      </div>

      {/* Period Audit Table */}
      <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        <div className="border-b border-slate-200 px-6 py-3.5">
          <h3 className="text-sm font-semibold text-slate-900">
            回测期逐期误差明细审计 ({activeModel.modelName})
          </h3>
        </div>
        <div className="max-h-64 overflow-auto">
          <table className="w-full text-left text-xs">
            <thead className="sticky top-0 bg-slate-50 text-slate-500 border-b border-slate-200">
              <tr>
                <th className="px-4 py-2.5 font-medium">周期</th>
                <th className="px-4 py-2.5 font-medium text-right">实际需求</th>
                <th className="px-4 py-2.5 font-medium text-right">模型拟合</th>
                <th className="px-4 py-2.5 font-medium text-right">残差 (Y - F)</th>
                <th className="px-4 py-2.5 font-medium text-right">绝对误差 |e|</th>
                <th className="px-4 py-2.5 font-medium text-right">百分比误差 APE</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {evalRecords.map((rec, i) => {
                const f = evalFitted[i];
                const err = rec.demand - f;
                const ape = rec.demand > 0 ? (Math.abs(err) / rec.demand) * 100 : 0;
                return (
                  <tr key={rec.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-2 font-mono text-slate-700">{rec.period}</td>
                    <td className="px-4 py-2 text-right font-mono tabular-nums text-slate-900">
                      {rec.demand.toFixed(1)}
                    </td>
                    <td className="px-4 py-2 text-right font-mono tabular-nums text-slate-700">
                      {f.toFixed(1)}
                    </td>
                    <td
                      className={`px-4 py-2 text-right font-mono tabular-nums ${
                        err >= 0 ? "text-teal-700" : "text-rose-600"
                      }`}
                    >
                      {err >= 0 ? "+" : ""}
                      {err.toFixed(1)}
                    </td>
                    <td className="px-4 py-2 text-right font-mono tabular-nums text-slate-700">
                      {Math.abs(err).toFixed(1)}
                    </td>
                    <td className="px-4 py-2 text-right font-mono tabular-nums text-slate-800">
                      {ape.toFixed(2)}%
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
