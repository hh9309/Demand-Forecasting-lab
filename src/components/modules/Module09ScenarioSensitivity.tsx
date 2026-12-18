import React from "react";
import {
  CaseStudyDataset,
  DemandRecord,
  ModelForecastResult,
  ModuleId,
  ScenarioConfig,
  SupplyChainPlanSummary,
} from "../../types/forecasting";
import {
  applyScenarioSimulation,
  computeSupplyChainPlan,
} from "../../utils/forecastEngine";
import { SensitivityTornadoChart, TimeSeriesChart } from "../charts/InteractiveCharts";
import { RealDemandScenarioAnimation } from "./RealDemandScenarioAnimation";
import { SafetyStockSensitivityCard } from "./SafetyStockSensitivityCard";

interface Module09Props {
  dataset: CaseStudyDataset;
  records: DemandRecord[];
  futurePeriods: string[];
  baselineModel: ModelForecastResult;
  scenario: ScenarioConfig;
  onUpdateScenario: (next: ScenarioConfig) => void;
  baselinePlan: SupplyChainPlanSummary;
  scenarioPlan: SupplyChainPlanSummary;
  onNavigate: (id: ModuleId) => void;
}

export const Module09ScenarioSensitivity: React.FC<Module09Props> = ({
  dataset,
  records,
  futurePeriods,
  baselineModel,
  scenario,
  onUpdateScenario,
  baselinePlan,
  scenarioPlan,
  onNavigate,
}) => {
  const scenarioForecast = applyScenarioSimulation(
    baselineModel.forecast,
    futurePeriods,
    scenario
  );

  const recentRecords = records.slice(-12);
  const labels = [...recentRecords.map((r) => r.period), ...futurePeriods];
  const actualSeries: Array<number | null> = [
    ...recentRecords.map((r) => r.demand),
    ...futurePeriods.map(() => null),
  ];
  const baseSeries: Array<number | null> = [
    ...recentRecords.slice(0, -1).map(() => null),
    baselineModel.fitted[baselineModel.fitted.length - 1],
    ...baselineModel.forecast,
  ];
  const scenSeries: Array<number | null> = [
    ...recentRecords.slice(0, -1).map(() => null),
    baselineModel.fitted[baselineModel.fitted.length - 1],
    ...scenarioForecast,
  ];

  // Tornado Sensitivity Analysis (ceteris paribus one-factor-at-a-time)
  const baseTotal = baselineModel.forecast.reduce((a, b) => a + b, 0) || 1;
  const evalDriver = (patchLow: Partial<ScenarioConfig>, patchHigh: Partial<ScenarioConfig>) => {
    const lowArr = applyScenarioSimulation(baselineModel.forecast, futurePeriods, {
      ...scenario,
      ...patchLow,
    });
    const highArr = applyScenarioSimulation(baselineModel.forecast, futurePeriods, {
      ...scenario,
      ...patchHigh,
    });
    const lowPct = ((lowArr.reduce((a, b) => a + b, 0) - baseTotal) / baseTotal) * 100;
    const highPct = ((highArr.reduce((a, b) => a + b, 0) - baseTotal) / baseTotal) * 100;
    return { lowPct: Math.min(lowPct, highPct), highPct: Math.max(lowPct, highPct) };
  };

  const defaultBase: ScenarioConfig = {
    promoBoostPct: 0,
    priceChangePct: 0,
    priceElasticity: scenario.priceElasticity,
    supplyShockPct: 0,
    shockStartOffset: scenario.shockStartOffset,
    shockDuration: scenario.shockDuration,
    peakSeasonAmplifier: 1,
    serviceLevelTarget: scenario.serviceLevelTarget,
    leadTimePeriods: scenario.leadTimePeriods,
  };

  const calcDelta = (patchLow: Partial<ScenarioConfig>, patchHigh: Partial<ScenarioConfig>) => {
    const l = applyScenarioSimulation(baselineModel.forecast, futurePeriods, {
      ...defaultBase,
      ...patchLow,
    }).reduce((a, b) => a + b, 0);
    const h = applyScenarioSimulation(baselineModel.forecast, futurePeriods, {
      ...defaultBase,
      ...patchHigh,
    }).reduce((a, b) => a + b, 0);
    const p1 = ((l - baseTotal) / baseTotal) * 100;
    const p2 = ((h - baseTotal) / baseTotal) * 100;
    return { lowImpactPct: Math.min(p1, p2), highImpactPct: Math.max(p1, p2) };
  };

  const tornadoItems = [
    {
      driver: "销售价格变动 (±15%)",
      ...calcDelta({ priceChangePct: 15 }, { priceChangePct: -15 }),
    },
    {
      driver: "促销活动投入 (±40%)",
      ...calcDelta({ promoBoostPct: -40 }, { promoBoostPct: 40 }),
    },
    {
      driver: "突发需求/供给冲击 (±30%)",
      ...calcDelta({ supplyShockPct: -30 }, { supplyShockPct: 30 }),
    },
    {
      driver: "旺季波峰放大系数 (0.85~1.3)",
      ...calcDelta({ peakSeasonAmplifier: 0.85 }, { peakSeasonAmplifier: 1.3 }),
    },
  ];
  void evalDriver;

  const applyPreset = (preset: "baseline" | "promo-boom" | "price-hike" | "disruption") => {
    if (preset === "baseline") {
      onUpdateScenario({
        promoBoostPct: 0,
        priceChangePct: 0,
        priceElasticity: -1.1,
        supplyShockPct: 0,
        shockStartOffset: 2,
        shockDuration: 2,
        peakSeasonAmplifier: 1.0,
        serviceLevelTarget: dataset.serviceLevel,
        leadTimePeriods: dataset.leadTimePeriods,
      });
    } else if (preset === "promo-boom") {
      onUpdateScenario({
        ...scenario,
        promoBoostPct: 35,
        priceChangePct: -8,
        supplyShockPct: 12,
        peakSeasonAmplifier: 1.2,
      });
    } else if (preset === "price-hike") {
      onUpdateScenario({
        ...scenario,
        promoBoostPct: -15,
        priceChangePct: 12,
        supplyShockPct: 0,
        peakSeasonAmplifier: 0.95,
      });
    } else {
      onUpdateScenario({
        ...scenario,
        promoBoostPct: 0,
        priceChangePct: 5,
        supplyShockPct: -28,
        shockStartOffset: 1,
        shockDuration: 3,
        leadTimePeriods: Math.min(4, dataset.leadTimePeriods + 1),
      });
    }
  };

  // Recompute plan if needed for quick check
  void computeSupplyChainPlan;

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-col gap-4 border-b border-slate-200 pb-6 md:flex-row md:items-end md:justify-between">
        <div>
          <p className="text-xs font-medium text-slate-500">第四层：评价与模拟 · 模块 09</p>
          <h2 className="mt-1 text-2xl font-semibold tracking-tight text-slate-900">
            需求情景模拟与供应链敏感性分析
          </h2>
          <p className="mt-1.5 max-w-3xl text-sm leading-relaxed text-slate-600">
            模拟促销力度调整、价格弹性传导、突发需求冲击与交付提前期延长，量化外部市场波动对安全库存 (SS)、再订货点 (ROP) 与采购资金的影响。
          </p>
        </div>
        <button
          onClick={() => onNavigate("10")}
          className="shrink-0 whitespace-nowrap rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-700"
        >
          进入 Python 求解与 AI 诊断 →
        </button>
      </div>

      {/* Preset Scenario Selector */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4">
        <span className="text-xs font-medium text-slate-600">快速压力测试情景预设：</span>
        <div className="flex flex-wrap gap-2">
          <button
            onClick={() => applyPreset("baseline")}
            className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            恢复基准情景
          </button>
          <button
            onClick={() => applyPreset("promo-boom")}
            className="rounded-lg border border-teal-200 bg-teal-50/70 px-3 py-1.5 text-xs font-medium text-teal-800 hover:bg-teal-100"
          >
            大促爆单 + 降价冲量
          </button>
          <button
            onClick={() => applyPreset("price-hike")}
            className="rounded-lg border border-amber-200 bg-amber-50/70 px-3 py-1.5 text-xs font-medium text-amber-800 hover:bg-amber-100"
          >
            原材料涨价 + 提价收缩
          </button>
          <button
            onClick={() => applyPreset("disruption")}
            className="rounded-lg border border-rose-200 bg-rose-50/70 px-3 py-1.5 text-xs font-medium text-rose-800 hover:bg-rose-100"
          >
            供应链中断 + 交期延误
          </button>
        </div>
      </div>

      {/* Simulation Chart + Driver Sliders */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="rounded-xl border border-slate-200 bg-white p-6 lg:col-span-8">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-semibold text-slate-900">
                基准预测 vs 市场冲击情景推演曲线
              </h3>
              <p className="text-xs text-slate-500">
                基于 {baselineModel.modelName} 预测基线进行多因子敏感性叠加
              </p>
            </div>
            <span className="font-mono text-xs tabular-nums text-slate-700">
              视野总需求变化：
              <strong
                className={`ml-1 ${
                  scenarioPlan.totalHorizonDemand >= baselinePlan.totalHorizonDemand
                    ? "text-teal-700"
                    : "text-rose-600"
                }`}
              >
                {(
                  ((scenarioPlan.totalHorizonDemand - baselinePlan.totalHorizonDemand) /
                    Math.max(1, baselinePlan.totalHorizonDemand)) *
                  100
                ).toFixed(1)}
                %
              </strong>
            </span>
          </div>

          <TimeSeriesChart
            labels={labels}
            splitIndex={recentRecords.length}
            series={[
              { id: "actual", label: "近期实际需求", color: "#0F172A", values: actualSeries },
              {
                id: "base",
                label: "基准预测",
                color: "#64748B",
                values: baseSeries,
                dashed: true,
              },
              {
                id: "scen",
                label: "情景模拟推演",
                color: "#2563EB",
                values: scenSeries,
                strokeWidth: 2.6,
              },
            ]}
            unit={dataset.unit}
            height={310}
          />
        </div>

        {/* Sliders */}
        <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-4 lg:col-span-4">
          <h3 className="text-base font-semibold text-slate-900">情景因子调节面板</h3>

          <div>
            <div className="mb-1 flex justify-between text-xs">
              <span className="text-slate-700">价格调整幅度</span>
              <span className="font-mono tabular-nums text-blue-700">
                {scenario.priceChangePct >= 0 ? "+" : ""}
                {scenario.priceChangePct}%
              </span>
            </div>
            <input
              type="range"
              min={-20}
              max={20}
              step={1}
              value={scenario.priceChangePct}
              onChange={(e) =>
                onUpdateScenario({ ...scenario, priceChangePct: Number(e.target.value) })
              }
              className="w-full accent-blue-600"
            />
          </div>

          <div>
            <div className="mb-1 flex justify-between text-xs">
              <span className="text-slate-700">价格需求弹性系数</span>
              <span className="font-mono tabular-nums text-slate-800">
                {scenario.priceElasticity.toFixed(1)}
              </span>
            </div>
            <input
              type="range"
              min={-2.5}
              max={-0.2}
              step={0.1}
              value={scenario.priceElasticity}
              onChange={(e) =>
                onUpdateScenario({ ...scenario, priceElasticity: Number(e.target.value) })
              }
              className="w-full accent-blue-600"
            />
          </div>

          <div>
            <div className="mb-1 flex justify-between text-xs">
              <span className="text-slate-700">促销投入增减</span>
              <span className="font-mono tabular-nums text-teal-700">
                {scenario.promoBoostPct >= 0 ? "+" : ""}
                {scenario.promoBoostPct}%
              </span>
            </div>
            <input
              type="range"
              min={-30}
              max={60}
              step={5}
              value={scenario.promoBoostPct}
              onChange={(e) =>
                onUpdateScenario({ ...scenario, promoBoostPct: Number(e.target.value) })
              }
              className="w-full accent-teal-600"
            />
          </div>

          <div>
            <div className="mb-1 flex justify-between text-xs">
              <span className="text-slate-700">突发事件需求冲击 (第{scenario.shockStartOffset}期起)</span>
              <span className="font-mono tabular-nums text-rose-600">
                {scenario.supplyShockPct >= 0 ? "+" : ""}
                {scenario.supplyShockPct}%
              </span>
            </div>
            <input
              type="range"
              min={-40}
              max={40}
              step={2}
              value={scenario.supplyShockPct}
              onChange={(e) =>
                onUpdateScenario({ ...scenario, supplyShockPct: Number(e.target.value) })
              }
              className="w-full accent-rose-600"
            />
          </div>

          <div className="border-t border-slate-100 pt-3 space-y-3">
            <div>
              <div className="mb-1 flex justify-between text-xs">
                <span className="text-slate-700">补货提前期 (Lead Time)</span>
                <span className="font-mono tabular-nums text-slate-900">
                  {scenario.leadTimePeriods.toFixed(1)} 期
                </span>
              </div>
              <input
                type="range"
                min={0.5}
                max={4}
                step={0.5}
                value={scenario.leadTimePeriods}
                onChange={(e) =>
                  onUpdateScenario({ ...scenario, leadTimePeriods: Number(e.target.value) })
                }
                className="w-full accent-slate-700"
              />
            </div>

            <div>
              <div className="mb-1 flex justify-between text-xs">
                <span className="text-slate-700">目标服务水平 (Service Level)</span>
                <span className="font-mono tabular-nums text-slate-900">
                  {(scenario.serviceLevelTarget * 100).toFixed(0)}%
                </span>
              </div>
              <input
                type="range"
                min={0.85}
                max={0.99}
                step={0.01}
                value={scenario.serviceLevelTarget}
                onChange={(e) =>
                  onUpdateScenario({ ...scenario, serviceLevelTarget: Number(e.target.value) })
                }
                className="w-full accent-slate-700"
              />
            </div>
          </div>
        </div>
      </div>

      {/* Tornado Sensitivity & Downstream Supply Chain Plan Delta */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="rounded-xl border border-slate-200 bg-white p-6 lg:col-span-5">
          <h3 className="mb-1 text-base font-semibold text-slate-900">
            单因素敏感性龙卷风图 (Tornado)
          </h3>
          <p className="mb-4 text-xs text-slate-500">
            识别对未来需求总量影响最剧烈的商业驱动因素
          </p>
          <SensitivityTornadoChart items={tornadoItems} />
        </div>

        <div className="rounded-xl border border-slate-200 bg-white overflow-hidden lg:col-span-7">
          <div className="border-b border-slate-200 px-6 py-4">
            <h3 className="text-sm font-semibold text-slate-900">
              下游供应链库存与采购计划联动对比
            </h3>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="px-4 py-2.5 font-medium">供应链计划指标</th>
                  <th className="px-4 py-2.5 font-medium text-right">基准情景</th>
                  <th className="px-4 py-2.5 font-medium text-right">当前推演情景</th>
                  <th className="px-4 py-2.5 font-medium text-right">变动幅度</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {[
                  {
                    label: `未来预测总需求 (${dataset.unit})`,
                    base: baselinePlan.totalHorizonDemand,
                    scen: scenarioPlan.totalHorizonDemand,
                  },
                  {
                    label: `安全库存 SS (${dataset.unit})`,
                    base: baselinePlan.safetyStock,
                    scen: scenarioPlan.safetyStock,
                  },
                  {
                    label: `再订货点 ROP (${dataset.unit})`,
                    base: baselinePlan.reorderPoint,
                    scen: scenarioPlan.reorderPoint,
                  },
                  {
                    label: `经济订货批量 EOQ (${dataset.unit})`,
                    base: baselinePlan.eoq,
                    scen: scenarioPlan.eoq,
                  },
                  {
                    label: `建议首期采购/排产量 (${dataset.unit})`,
                    base: baselinePlan.recommendedFirstOrder,
                    scen: scenarioPlan.recommendedFirstOrder,
                  },
                  {
                    label: "周期预估库存持有成本 (元)",
                    base: baselinePlan.estimatedHoldingCost,
                    scen: scenarioPlan.estimatedHoldingCost,
                  },
                ].map((row) => {
                  const pct =
                    row.base > 0 ? ((row.scen - row.base) / row.base) * 100 : 0;
                  return (
                    <tr key={row.label} className="hover:bg-slate-50/70">
                      <td className="px-4 py-2.5 font-medium text-slate-800">{row.label}</td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-600">
                        {row.base.toFixed(1)}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono font-semibold tabular-nums text-slate-900">
                        {row.scen.toFixed(1)}
                      </td>
                      <td
                        className={`px-4 py-2.5 text-right font-mono tabular-nums ${
                          pct > 1
                            ? "text-teal-700"
                            : pct < -1
                              ? "text-rose-600"
                              : "text-slate-500"
                        }`}
                      >
                        {pct >= 0 ? "+" : ""}
                        {pct.toFixed(1)}%
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Dedicated Safety Stock Lead-Time Variability Sensitivity Calculation Card */}
      <SafetyStockSensitivityCard
        dataset={dataset}
        baselineModel={baselineModel}
        scenario={scenario}
        scenarioPlan={scenarioPlan}
        futureHorizon={futurePeriods.length}
        onUpdateScenario={onUpdateScenario}
      />

      {/* Bottom Real Demand Scenario Animation & 300-word Essence */}
      <RealDemandScenarioAnimation unit={dataset.unit} />
    </div>
  );
};
