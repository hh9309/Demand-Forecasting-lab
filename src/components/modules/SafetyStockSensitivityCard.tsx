import React, { useMemo, useState } from "react";
import {
  CaseStudyDataset,
  ModelForecastResult,
  ScenarioConfig,
  SupplyChainPlanSummary,
} from "../../types/forecasting";
import {
  computeSafetyStockWithLeadTimeVar,
  zScoreForServiceLevel,
} from "../../utils/forecastEngine";

interface SafetyStockSensitivityCardProps {
  dataset: CaseStudyDataset;
  baselineModel: ModelForecastResult;
  scenario: ScenarioConfig;
  scenarioPlan: SupplyChainPlanSummary;
  futureHorizon: number;
  onUpdateScenario: (next: ScenarioConfig) => void;
}

export const SafetyStockSensitivityCard: React.FC<SafetyStockSensitivityCardProps> = ({
  dataset,
  baselineModel,
  scenario,
  scenarioPlan,
  futureHorizon,
  onUpdateScenario,
}) => {
  const [leadTimeStd, setLeadTimeStd] = useState<number>(0.35);
  const [hoveredSigma, setHoveredSigma] = useState<number | null>(null);

  const avgDemand = scenarioPlan.avgForecastDemand;
  const demandStd = scenarioPlan.demandStdError || baselineModel.metrics.rmse;
  const meanLeadTime = scenario.leadTimePeriods;
  const serviceLevel = scenario.serviceLevelTarget;
  const zScore = zScoreForServiceLevel(serviceLevel);

  const currentPoint = useMemo(
    () =>
      computeSafetyStockWithLeadTimeVar(
        avgDemand,
        demandStd,
        meanLeadTime,
        leadTimeStd,
        serviceLevel,
        dataset.unitCost,
        dataset.holdingCostRate,
        futureHorizon
      ),
    [
      avgDemand,
      demandStd,
      meanLeadTime,
      leadTimeStd,
      serviceLevel,
      dataset.unitCost,
      dataset.holdingCostRate,
      futureHorizon,
    ]
  );

  // Curve data across sigma_L from 0.00 to 1.50
  const curveSteps = useMemo(() => {
    const sigmas: number[] = [];
    for (let s = 0; s <= 15; s++) {
      sigmas.push(Number((s * 0.1).toFixed(1)));
    }
    return sigmas.map((sigma) => {
      const currentSl = computeSafetyStockWithLeadTimeVar(
        avgDemand,
        demandStd,
        meanLeadTime,
        sigma,
        serviceLevel,
        dataset.unitCost,
        dataset.holdingCostRate,
        futureHorizon
      );
      const sla99 = computeSafetyStockWithLeadTimeVar(
        avgDemand,
        demandStd,
        meanLeadTime,
        sigma,
        0.99,
        dataset.unitCost,
        dataset.holdingCostRate,
        futureHorizon
      );
      return {
        sigma,
        currentSS: currentSl.variableSafetyStock,
        sla99SS: sla99.variableSafetyStock,
        fixedSS: currentSl.fixedSafetyStock,
        rop: currentSl.reorderPoint,
        leadTimeShare: currentSl.leadTimeRiskSharePct,
      };
    });
  }, [
    avgDemand,
    demandStd,
    meanLeadTime,
    serviceLevel,
    dataset.unitCost,
    dataset.holdingCostRate,
    futureHorizon,
  ]);

  const tableSigmas = [0, 0.2, 0.4, 0.6, 0.8, 1.0, 1.25];
  const tableRows = useMemo(
    () =>
      tableSigmas.map((sigma) =>
        computeSafetyStockWithLeadTimeVar(
          avgDemand,
          demandStd,
          meanLeadTime,
          sigma,
          serviceLevel,
          dataset.unitCost,
          dataset.holdingCostRate,
          futureHorizon
        )
      ),
    [
      avgDemand,
      demandStd,
      meanLeadTime,
      serviceLevel,
      dataset.unitCost,
      dataset.holdingCostRate,
      futureHorizon,
    ]
  );

  // SVG chart dimensions
  const width = 560;
  const height = 250;
  const pad = { top: 20, right: 20, bottom: 36, left: 58 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;

  const maxSS = Math.max(
    10,
    ...curveSteps.map((d) => Math.max(d.currentSS, d.sla99SS))
  ) * 1.1;

  const xForSigma = (sigma: number) => pad.left + (sigma / 1.5) * plotW;
  const yForSS = (ss: number) => pad.top + plotH - (ss / maxSS) * plotH;

  const buildPath = (pts: Array<{ x: number; y: number }>) =>
    pts.map((p, i) => `${i === 0 ? "M" : "L"}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ");

  const currentCurvePath = buildPath(
    curveSteps.map((d) => ({ x: xForSigma(d.sigma), y: yForSS(d.currentSS) }))
  );
  const sla99CurvePath = buildPath(
    curveSteps.map((d) => ({ x: xForSigma(d.sigma), y: yForSS(d.sla99SS) }))
  );
  const fixedY = yForSS(currentPoint.fixedSafetyStock);

  const activeSigma = hoveredSigma ?? leadTimeStd;
  const activePreviewPoint = computeSafetyStockWithLeadTimeVar(
    avgDemand,
    demandStd,
    meanLeadTime,
    activeSigma,
    serviceLevel,
    dataset.unitCost,
    dataset.holdingCostRate,
    futureHorizon
  );

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-6">
      {/* Card Header */}
      <div className="flex flex-col gap-3 border-b border-slate-100 pb-5 lg:flex-row lg:items-start lg:justify-between">
        <div>
          <p className="text-xs font-medium text-blue-700">随机提前期库存缓冲专项测算</p>
          <h3 className="mt-1 text-lg font-semibold text-slate-900">
            安全库存 (SS) 提前期波动敏感性计算器
          </h3>
          <p className="mt-1 max-w-3xl text-xs leading-relaxed text-slate-600">
            传统静态公式仅考虑需求预测误差（σ_D），忽略了供应商交付提前期波动（σ_L）。本模块联合量化需求端与供应端双重不确定性，揭示交期延误方差对安全库存与再订货点的非线性放大效应。
          </p>
        </div>

        {/* Formula box */}
        <div className="shrink-0 rounded-lg border border-slate-200 bg-slate-50 px-4 py-2.5 text-xs text-slate-700">
          <div className="font-mono font-medium text-slate-900">
            SS_var = z · √( L̄ · σ_D² + D̄² · σ_L² )
          </div>
          <div className="mt-1 font-mono text-[11px] text-slate-500 tabular-nums">
            D̄={avgDemand.toFixed(1)} · σ_D={demandStd.toFixed(1)} · L̄={meanLeadTime.toFixed(1)} · z={zScore.toFixed(3)}
          </div>
        </div>
      </div>

      {/* Interactive Controls Row */}
      <div className="grid grid-cols-1 gap-5 rounded-lg border border-slate-200 bg-slate-50/60 p-4 lg:grid-cols-12 lg:items-center">
        <div className="space-y-2 lg:col-span-5">
          <div className="flex items-center justify-between text-xs">
            <span className="font-medium text-slate-800">
              提前期标准差 σ_L (Lead Time Std Dev)
            </span>
            <span className="font-mono font-semibold tabular-nums text-blue-700">
              ±{leadTimeStd.toFixed(2)} 期
            </span>
          </div>
          <input
            type="range"
            min={0}
            max={1.5}
            step={0.05}
            value={leadTimeStd}
            onChange={(e) => setLeadTimeStd(Number(e.target.value))}
            className="w-full accent-blue-600"
          />
          <div className="flex flex-wrap gap-1.5 pt-0.5">
            {[
              { label: "稳定直供 (0.10)", val: 0.1 },
              { label: "常规波动 (0.35)", val: 0.35 },
              { label: "港口/产能拥堵 (0.75)", val: 0.75 },
              { label: "极端断链风险 (1.20)", val: 1.2 },
            ].map((preset) => (
              <button
                key={preset.label}
                type="button"
                onClick={() => setLeadTimeStd(preset.val)}
                className={`rounded-md border px-2 py-1 text-[11px] transition-colors ${
                  Math.abs(leadTimeStd - preset.val) < 0.025
                    ? "border-blue-600 bg-blue-50 font-medium text-blue-700"
                    : "border-slate-200 bg-white text-slate-600 hover:bg-slate-100"
                }`}
              >
                {preset.label}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-2 lg:col-span-3">
          <div className="flex items-center justify-between text-xs">
            <span className="font-medium text-slate-800">平均补货提前期 L̄</span>
            <span className="font-mono font-semibold tabular-nums text-slate-900">
              {meanLeadTime.toFixed(1)} 期
            </span>
          </div>
          <input
            type="range"
            min={0.5}
            max={4}
            step={0.5}
            value={meanLeadTime}
            onChange={(e) =>
              onUpdateScenario({ ...scenario, leadTimePeriods: Number(e.target.value) })
            }
            className="w-full accent-slate-700"
          />
          <p className="text-[11px] text-slate-500">与上方情景面板同步联动</p>
        </div>

        <div className="space-y-2 lg:col-span-4">
          <div className="flex items-center justify-between text-xs">
            <span className="font-medium text-slate-800">目标服务水平 (Service Level)</span>
            <span className="font-mono font-semibold tabular-nums text-slate-900">
              {(serviceLevel * 100).toFixed(0)}% (z={zScore.toFixed(2)})
            </span>
          </div>
          <input
            type="range"
            min={0.85}
            max={0.99}
            step={0.01}
            value={serviceLevel}
            onChange={(e) =>
              onUpdateScenario({ ...scenario, serviceLevelTarget: Number(e.target.value) })
            }
            className="w-full accent-teal-600"
          />
          <p className="text-[11px] text-slate-500">
            变异系数 CV_L = {(leadTimeStd / Math.max(0.1, meanLeadTime)).toFixed(2)}（交期相对波动度）
          </p>
        </div>
      </div>

      {/* 4 KPI Summary Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">固定交期安全库存 SS₀ (σ_L=0)</p>
          <p className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-slate-800">
            {currentPoint.fixedSafetyStock.toFixed(1)}
            <span className="ml-1 text-xs font-normal text-slate-500">{dataset.unit}</span>
          </p>
          <p className="mt-1 text-[11px] text-slate-500">仅覆盖需求侧随机误差缓冲</p>
        </div>

        <div className="rounded-lg border border-blue-200 bg-blue-50/40 p-4">
          <p className="text-xs font-medium text-blue-800">含交期波动安全库存 SS_var</p>
          <p className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-blue-700">
            {currentPoint.variableSafetyStock.toFixed(1)}
            <span className="ml-1 text-xs font-normal text-blue-600">{dataset.unit}</span>
          </p>
          <p className="mt-1 font-mono text-[11px] tabular-nums text-amber-700">
            额外增配 +{currentPoint.extraBuffer.toFixed(1)} {dataset.unit} (+
            {currentPoint.extraBufferPct.toFixed(1)}%)
          </p>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">动态再订货点 ROP_var</p>
          <p className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-slate-900">
            {currentPoint.reorderPoint.toFixed(1)}
            <span className="ml-1 text-xs font-normal text-slate-500">{dataset.unit}</span>
          </p>
          <p className="mt-1 font-mono text-[11px] tabular-nums text-slate-500">
            提前期均需 {(avgDemand * meanLeadTime).toFixed(1)} + 缓冲 {currentPoint.variableSafetyStock.toFixed(1)}
          </p>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">交期波动额外持有成本</p>
          <p className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-slate-900">
            ¥{currentPoint.extraHoldingCost.toFixed(0)}
          </p>
          <p className="mt-1 font-mono text-[11px] tabular-nums text-teal-700">
            交期风险占总方差 {currentPoint.leadTimeRiskSharePct.toFixed(1)}%
          </p>
        </div>
      </div>

      {/* Variance Contribution Bar */}
      <div className="rounded-lg border border-slate-200 bg-slate-50/50 p-4 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="font-semibold text-slate-800">
            库存风险方差构成拆解 (需求侧 L̄·σ_D² vs 供应侧 D̄²·σ_L²)
          </span>
          <span className="font-mono text-[11px] tabular-nums text-slate-600">
            需求波动占比 {currentPoint.demandRiskSharePct.toFixed(1)}% · 提前期波动占比{" "}
            {currentPoint.leadTimeRiskSharePct.toFixed(1)}%
          </span>
        </div>
        <div className="flex h-3 w-full overflow-hidden rounded bg-slate-200">
          <div
            className="bg-blue-600 transition-all duration-200"
            style={{ width: `${currentPoint.demandRiskSharePct}%` }}
            title={`需求预测不确定性贡献 ${currentPoint.demandRiskSharePct.toFixed(1)}%`}
          />
          <div
            className="bg-amber-500 transition-all duration-200"
            style={{ width: `${currentPoint.leadTimeRiskSharePct}%` }}
            title={`提前期波动风险贡献 ${currentPoint.leadTimeRiskSharePct.toFixed(1)}%`}
          />
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600">
          <div className="flex items-center gap-4">
            <span className="inline-flex items-center gap-1.5">
              <span className="inline-block h-2.5 w-2.5 rounded-sm bg-blue-600" />
              需求预测误差项 (L̄·σ_D²)
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="inline-block h-2.5 w-2.5 rounded-sm bg-amber-500" />
              交付提前期波动项 (D̄²·σ_L²)
            </span>
          </div>
          <span className="text-slate-500">
            {currentPoint.leadTimeRiskSharePct > 50
              ? "当前主导风险已转移至供应交期不稳，缩短并稳定供应商交期比单纯微调预测模型降本更显著。"
              : "当前安全库存主要由需求预测误差驱动，优先提升预测精度可有效压降安全缓冲。"}
          </span>
        </div>
      </div>

      {/* Curve Chart + Gradient Matrix Table */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* SVG Sensitivity Curve */}
        <div className="rounded-lg border border-slate-200 p-4 lg:col-span-6">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h4 className="text-sm font-semibold text-slate-900">
                安全库存随提前期标准差 σ_L 敏感性曲线
              </h4>
              <p className="text-[11px] text-slate-500">
                悬停曲线可预览任意 σ_L 下的安全库存与交期风险占比
              </p>
            </div>
            <div className="flex items-center gap-3 text-[11px] text-slate-600">
              <span className="inline-flex items-center gap-1">
                <span className="inline-block h-0.5 w-3 bg-blue-600" />
                当前 {(serviceLevel * 100).toFixed(0)}% SLA
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="inline-block h-0.5 w-3 border-t border-dashed border-teal-600" />
                99% SLA 对照
              </span>
            </div>
          </div>

          <div className="overflow-x-auto">
            <svg viewBox={`0 0 ${width} ${height}`} className="w-full min-w-[440px]">
              {/* Horizontal Grid Lines */}
              {[0, 0.25, 0.5, 0.75, 1].map((t) => {
                const y = pad.top + plotH * (1 - t);
                const val = maxSS * t;
                return (
                  <g key={t}>
                    <line
                      x1={pad.left}
                      x2={width - pad.right}
                      y1={y}
                      y2={y}
                      stroke="#E2E8F0"
                      strokeDasharray={t === 0 ? undefined : "3 3"}
                    />
                    <text
                      x={pad.left - 8}
                      y={y + 3}
                      textAnchor="end"
                      className="fill-slate-500 text-[10px] font-mono tabular-nums"
                    >
                      {val.toFixed(0)}
                    </text>
                  </g>
                );
              })}

              {/* X Axis Labels */}
              {[0, 0.3, 0.6, 0.9, 1.2, 1.5].map((sigma) => {
                const x = xForSigma(sigma);
                return (
                  <text
                    key={sigma}
                    x={x}
                    y={height - 12}
                    textAnchor="middle"
                    className="fill-slate-500 text-[10px] font-mono tabular-nums"
                  >
                    {sigma.toFixed(1)}
                  </text>
                );
              })}
              <text
                x={pad.left + plotW / 2}
                y={height - 1}
                textAnchor="middle"
                className="fill-slate-500 text-[10px]"
              >
                提前期标准差 σ_L（期）
              </text>

              {/* Fixed Lead Time Baseline SS_0 */}
              <line
                x1={pad.left}
                x2={width - pad.right}
                y1={fixedY}
                y2={fixedY}
                stroke="#94A3B8"
                strokeWidth={1.2}
                strokeDasharray="4 4"
              />
              <text
                x={width - pad.right - 4}
                y={fixedY - 5}
                textAnchor="end"
                className="fill-slate-500 text-[10px] font-mono"
              >
                SS₀={currentPoint.fixedSafetyStock.toFixed(0)}
              </text>

              {/* 99% SLA Curve */}
              <path
                d={sla99CurvePath}
                fill="none"
                stroke="#0D9488"
                strokeWidth={1.6}
                strokeDasharray="5 4"
              />

              {/* Current SLA Curve */}
              <path
                d={currentCurvePath}
                fill="none"
                stroke="#2563EB"
                strokeWidth={2.5}
              />

              {/* Active Vertical Marker */}
              <line
                x1={xForSigma(activeSigma)}
                x2={xForSigma(activeSigma)}
                y1={pad.top}
                y2={pad.top + plotH}
                stroke="#1E293B"
                strokeWidth={1}
                strokeDasharray="2 2"
              />
              <circle
                cx={xForSigma(activeSigma)}
                cy={yForSS(activePreviewPoint.variableSafetyStock)}
                r={4.5}
                fill="#2563EB"
                stroke="#FFFFFF"
                strokeWidth={1.5}
              />

              {/* Interactive Hover Targets */}
              {curveSteps.map((d) => (
                <rect
                  key={d.sigma}
                  x={xForSigma(d.sigma) - plotW / 30}
                  y={pad.top}
                  width={plotW / 15}
                  height={plotH}
                  fill="transparent"
                  className="cursor-pointer"
                  onMouseEnter={() => setHoveredSigma(d.sigma)}
                  onMouseLeave={() => setHoveredSigma(null)}
                  onClick={() => setLeadTimeStd(d.sigma)}
                />
              ))}
            </svg>
          </div>

          <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-md bg-slate-50 px-3 py-2 text-[11px] font-mono tabular-nums text-slate-700">
            <span>
              预览 σ_L={activeSigma.toFixed(2)} 期：SS_var={activePreviewPoint.variableSafetyStock.toFixed(1)} {dataset.unit}
            </span>
            <span>
              增幅 +{activePreviewPoint.extraBufferPct.toFixed(1)}% · ROP={activePreviewPoint.reorderPoint.toFixed(1)}
            </span>
          </div>
        </div>

        {/* Gradient Matrix Table */}
        <div className="rounded-lg border border-slate-200 overflow-hidden lg:col-span-6">
          <div className="border-b border-slate-200 bg-slate-50 px-4 py-3 flex items-center justify-between">
            <div>
              <h4 className="text-sm font-semibold text-slate-900">
                提前期波动梯度测算表（点击行快速切换 σ_L）
              </h4>
            </div>
            <span className="font-mono text-[11px] tabular-nums text-slate-500">
              单位：{dataset.unit}
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50/70 text-slate-500">
                <tr>
                  <th className="px-3.5 py-2.5 font-medium">σ_L (期)</th>
                  <th className="px-3.5 py-2.5 font-medium text-right">SS_var</th>
                  <th className="px-3.5 py-2.5 font-medium text-right">额外缓冲 ΔSS</th>
                  <th className="px-3.5 py-2.5 font-medium text-right">ROP_var</th>
                  <th className="px-3.5 py-2.5 font-medium text-right">交期风险占比</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {tableRows.map((row) => {
                  const isActive = Math.abs(row.leadTimeStd - leadTimeStd) < 0.03;
                  return (
                    <tr
                      key={row.leadTimeStd}
                      onClick={() => setLeadTimeStd(row.leadTimeStd)}
                      className={`cursor-pointer transition-colors ${
                        isActive ? "bg-blue-50/70 font-medium" : "hover:bg-slate-50"
                      }`}
                    >
                      <td className="px-3.5 py-2.5 font-mono tabular-nums text-slate-900">
                        ±{row.leadTimeStd.toFixed(2)}
                      </td>
                      <td className="px-3.5 py-2.5 text-right font-mono font-semibold tabular-nums text-blue-700">
                        {row.variableSafetyStock.toFixed(1)}
                      </td>
                      <td className="px-3.5 py-2.5 text-right font-mono tabular-nums text-amber-700">
                        +{row.extraBuffer.toFixed(1)} ({row.extraBufferPct.toFixed(0)}%)
                      </td>
                      <td className="px-3.5 py-2.5 text-right font-mono tabular-nums text-slate-800">
                        {row.reorderPoint.toFixed(1)}
                      </td>
                      <td className="px-3.5 py-2.5 text-right font-mono tabular-nums text-slate-600">
                        {row.leadTimeRiskSharePct.toFixed(1)}%
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
};
