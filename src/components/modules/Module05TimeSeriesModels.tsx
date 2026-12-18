import React, { useState } from "react";
import {
  CaseStudyDataset,
  DemandRecord,
  ModelForecastResult,
  ModuleId,
  TimeSeriesParams,
} from "../../types/forecasting";
import { TimeSeriesChart } from "../charts/InteractiveCharts";

interface Module05Props {
  dataset: CaseStudyDataset;
  records: DemandRecord[];
  futurePeriods: string[];
  tsParams: TimeSeriesParams;
  onUpdateParams: (next: TimeSeriesParams) => void;
  models: Record<string, ModelForecastResult>;
  onNavigate: (id: ModuleId) => void;
}

type TsModelChoice = "sma" | "ses" | "holt" | "holtWinters" | "arima";

export const Module05TimeSeriesModels: React.FC<Module05Props> = ({
  dataset,
  records,
  futurePeriods,
  tsParams,
  onUpdateParams,
  models,
  onNavigate,
}) => {
  const [selectedModel, setSelectedModel] = useState<TsModelChoice>("holtWinters");
  const [bandLevel, setBandLevel] = useState<"80" | "95">("95");

  const activeResult = models[selectedModel];
  const allLabels = [...records.map((r) => r.period), ...futurePeriods];
  const splitIndex = records.length;

  const actualSeries: Array<number | null> = [
    ...records.map((r) => r.demand),
    ...futurePeriods.map(() => null),
  ];

  const fittedSeries: Array<number | null> = [
    ...activeResult.fitted,
    ...futurePeriods.map(() => null),
  ];

  const forecastSeries: Array<number | null> = [
    ...records.slice(0, -1).map(() => null),
    activeResult.fitted[activeResult.fitted.length - 1],
    ...activeResult.forecast,
  ];

  const bandLower = bandLevel === "95" ? activeResult.lower95 : activeResult.lower80;
  const bandUpper = bandLevel === "95" ? activeResult.upper95 : activeResult.upper80;

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-col gap-4 border-b border-slate-200 pb-6 md:flex-row md:items-end md:justify-between">
        <div>
          <p className="text-xs font-medium text-slate-500">第三层：模型与算法 · 模块 05</p>
          <h2 className="mt-1 text-2xl font-semibold tracking-tight text-slate-900">
            经典统计时间序列预测实验室
          </h2>
          <p className="mt-1.5 max-w-3xl text-sm leading-relaxed text-slate-600">
            实时运行移动平均、指数平滑、Holt-Winters 季节模型与 SARIMA 自回归差分模型，动态调节平滑系数与预测视野，观察拟合精度与置信区间变化。
          </p>
        </div>
        <button
          onClick={() => onNavigate("06")}
          className="shrink-0 whitespace-nowrap rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-700"
        >
          进入机器学习智能预测 →
        </button>
      </div>

      {/* Model Selection Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap gap-1 rounded-lg bg-slate-100 p-1">
          {(
            [
              { id: "sma", label: "移动平均 SMA" },
              { id: "ses", label: "一次指数平滑 SES" },
              { id: "holt", label: "Holt 线性趋势" },
              { id: "holtWinters", label: "Holt-Winters 季节平滑" },
              { id: "arima", label: "SARIMA(p,d,q)" },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              onClick={() => setSelectedModel(tab.id)}
              className={`whitespace-nowrap rounded-md px-3.5 py-2 text-xs font-medium transition-colors ${
                selectedModel === tab.id
                  ? "bg-white text-slate-900 shadow-xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2 text-xs">
          <span className="text-slate-500">置信区间</span>
          <div className="flex rounded-lg bg-slate-100 p-0.5">
            {(["80", "95"] as const).map((lvl) => (
              <button
                key={lvl}
                onClick={() => setBandLevel(lvl)}
                className={`rounded-md px-2.5 py-1 font-mono font-medium ${
                  bandLevel === lvl ? "bg-white text-slate-900 shadow-xs" : "text-slate-600"
                }`}
              >
                {lvl}%
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Interactive Chart + Parameter Deck */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="rounded-xl border border-slate-200 bg-white p-6 lg:col-span-8">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-semibold text-slate-900">{activeResult.modelName}</h3>
              <p className="text-xs text-slate-500">
                参数配置：{activeResult.paramsSummary} · 回测窗口：近 {tsParams.backtestSplit} 期
              </p>
            </div>
            <div className="flex items-center gap-4 text-xs font-mono tabular-nums">
              <span className="text-slate-600">
                RMSE: <strong className="text-slate-900">{activeResult.metrics.rmse.toFixed(1)}</strong>
              </span>
              <span className="text-slate-600">
                MAPE:{" "}
                <strong className="text-blue-700">{activeResult.metrics.mape.toFixed(2)}%</strong>
              </span>
            </div>
          </div>

          <TimeSeriesChart
            labels={allLabels}
            splitIndex={splitIndex}
            bandLower={bandLower}
            bandUpper={bandUpper}
            bandLabel={`${bandLevel}% 预测置信区间`}
            series={[
              { id: "actual", label: "历史实际需求", color: "#0D9488", values: actualSeries },
              {
                id: "fitted",
                label: "样本内拟合",
                color: "#64748B",
                values: fittedSeries,
                dashed: true,
                strokeWidth: 1.6,
              },
              {
                id: "forecast",
                label: "未来预测值",
                color: "#2563EB",
                values: forecastSeries,
                strokeWidth: 2.5,
              },
            ]}
            unit={dataset.unit}
            height={320}
          />
        </div>

        {/* Parameter Controls */}
        <div className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-6 lg:col-span-4">
          <div className="space-y-5">
            <h3 className="text-base font-semibold text-slate-900">模型超参数调节</h3>

            <div>
              <div className="mb-1.5 flex justify-between text-xs">
                <span className="font-medium text-slate-700">未来预测视野 (Horizon)</span>
                <span className="font-mono tabular-nums text-blue-700">{tsParams.horizon} 期</span>
              </div>
              <input
                type="range"
                min={3}
                max={12}
                step={1}
                value={tsParams.horizon}
                onChange={(e) =>
                  onUpdateParams({ ...tsParams, horizon: Number(e.target.value) })
                }
                className="w-full accent-blue-600"
              />
            </div>

            {selectedModel === "sma" && (
              <div>
                <div className="mb-1.5 flex justify-between text-xs">
                  <span className="font-medium text-slate-700">滑动窗口期 N</span>
                  <span className="font-mono tabular-nums text-blue-700">{tsParams.smaWindow} 期</span>
                </div>
                <input
                  type="range"
                  min={2}
                  max={12}
                  step={1}
                  value={tsParams.smaWindow}
                  onChange={(e) =>
                    onUpdateParams({ ...tsParams, smaWindow: Number(e.target.value) })
                  }
                  className="w-full accent-blue-600"
                />
              </div>
            )}

            {selectedModel === "ses" && (
              <div>
                <div className="mb-1.5 flex justify-between text-xs">
                  <span className="font-medium text-slate-700">水平平滑系数 α</span>
                  <span className="font-mono tabular-nums text-blue-700">
                    {tsParams.sesAlpha.toFixed(2)}
                  </span>
                </div>
                <input
                  type="range"
                  min={0.05}
                  max={0.95}
                  step={0.05}
                  value={tsParams.sesAlpha}
                  onChange={(e) =>
                    onUpdateParams({ ...tsParams, sesAlpha: Number(e.target.value) })
                  }
                  className="w-full accent-blue-600"
                />
              </div>
            )}

            {selectedModel === "holt" && (
              <>
                <div>
                  <div className="mb-1.5 flex justify-between text-xs">
                    <span className="font-medium text-slate-700">水平平滑系数 α</span>
                    <span className="font-mono tabular-nums text-blue-700">
                      {tsParams.holtAlpha.toFixed(2)}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.05}
                    max={0.95}
                    step={0.05}
                    value={tsParams.holtAlpha}
                    onChange={(e) =>
                      onUpdateParams({ ...tsParams, holtAlpha: Number(e.target.value) })
                    }
                    className="w-full accent-blue-600"
                  />
                </div>
                <div>
                  <div className="mb-1.5 flex justify-between text-xs">
                    <span className="font-medium text-slate-700">趋势平滑系数 β</span>
                    <span className="font-mono tabular-nums text-blue-700">
                      {tsParams.holtBeta.toFixed(2)}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.05}
                    max={0.85}
                    step={0.05}
                    value={tsParams.holtBeta}
                    onChange={(e) =>
                      onUpdateParams({ ...tsParams, holtBeta: Number(e.target.value) })
                    }
                    className="w-full accent-blue-600"
                  />
                </div>
              </>
            )}

            {selectedModel === "holtWinters" && (
              <>
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-slate-700">季节结构模式</span>
                  <div className="flex rounded-lg bg-slate-100 p-0.5">
                    {(["additive", "multiplicative"] as const).map((m) => (
                      <button
                        key={m}
                        onClick={() => onUpdateParams({ ...tsParams, hwMode: m })}
                        className={`rounded-md px-2.5 py-1 font-medium ${
                          tsParams.hwMode === m
                            ? "bg-white text-slate-900 shadow-xs"
                            : "text-slate-600"
                        }`}
                      >
                        {m === "additive" ? "加性" : "乘性"}
                      </button>
                    ))}
                  </div>
                </div>
                <div>
                  <div className="mb-1 flex justify-between text-xs">
                    <span className="font-medium text-slate-700">水平系数 α</span>
                    <span className="font-mono tabular-nums text-blue-700">
                      {tsParams.hwAlpha.toFixed(2)}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.05}
                    max={0.9}
                    step={0.05}
                    value={tsParams.hwAlpha}
                    onChange={(e) =>
                      onUpdateParams({ ...tsParams, hwAlpha: Number(e.target.value) })
                    }
                    className="w-full accent-blue-600"
                  />
                </div>
                <div>
                  <div className="mb-1 flex justify-between text-xs">
                    <span className="font-medium text-slate-700">趋势系数 β</span>
                    <span className="font-mono tabular-nums text-blue-700">
                      {tsParams.hwBeta.toFixed(2)}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.05}
                    max={0.7}
                    step={0.05}
                    value={tsParams.hwBeta}
                    onChange={(e) =>
                      onUpdateParams({ ...tsParams, hwBeta: Number(e.target.value) })
                    }
                    className="w-full accent-blue-600"
                  />
                </div>
                <div>
                  <div className="mb-1 flex justify-between text-xs">
                    <span className="font-medium text-slate-700">季节系数 γ</span>
                    <span className="font-mono tabular-nums text-blue-700">
                      {tsParams.hwGamma.toFixed(2)}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.05}
                    max={0.9}
                    step={0.05}
                    value={tsParams.hwGamma}
                    onChange={(e) =>
                      onUpdateParams({ ...tsParams, hwGamma: Number(e.target.value) })
                    }
                    className="w-full accent-blue-600"
                  />
                </div>
              </>
            )}

            {selectedModel === "arima" && (
              <>
                <div>
                  <div className="mb-1 flex justify-between text-xs">
                    <span className="font-medium text-slate-700">自回归阶数 p (AR)</span>
                    <span className="font-mono tabular-nums text-blue-700">{tsParams.arimaP}</span>
                  </div>
                  <input
                    type="range"
                    min={1}
                    max={4}
                    step={1}
                    value={tsParams.arimaP}
                    onChange={(e) =>
                      onUpdateParams({ ...tsParams, arimaP: Number(e.target.value) })
                    }
                    className="w-full accent-blue-600"
                  />
                </div>
                <div>
                  <div className="mb-1 flex justify-between text-xs">
                    <span className="font-medium text-slate-700">差分阶数 d (I)</span>
                    <span className="font-mono tabular-nums text-blue-700">{tsParams.arimaD}</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={1}
                    value={tsParams.arimaD}
                    onChange={(e) =>
                      onUpdateParams({ ...tsParams, arimaD: Number(e.target.value) })
                    }
                    className="w-full accent-blue-600"
                  />
                </div>
                <div>
                  <div className="mb-1 flex justify-between text-xs">
                    <span className="font-medium text-slate-700">移动平均阶数 q (MA)</span>
                    <span className="font-mono tabular-nums text-blue-700">{tsParams.arimaQ}</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={2}
                    step={1}
                    value={tsParams.arimaQ}
                    onChange={(e) =>
                      onUpdateParams({ ...tsParams, arimaQ: Number(e.target.value) })
                    }
                    className="w-full accent-blue-600"
                  />
                </div>
              </>
            )}
          </div>

          <div className="mt-6 border-t border-slate-100 pt-4 grid grid-cols-2 gap-3 text-xs">
            <div>
              <span className="text-slate-500">未来均值预测</span>
              <p className="mt-1 font-mono text-base font-semibold tabular-nums text-slate-900">
                {(
                  activeResult.forecast.reduce((a, b) => a + b, 0) /
                  Math.max(1, activeResult.forecast.length)
                ).toFixed(1)}{" "}
                {dataset.unit}
              </p>
            </div>
            <div>
              <span className="text-slate-500">决定系数 R²</span>
              <p className="mt-1 font-mono text-base font-semibold tabular-nums text-teal-700">
                {activeResult.metrics.r2.toFixed(3)}
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Forecast Table */}
      <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-3.5">
          <h3 className="text-sm font-semibold text-slate-900">
            未来 {tsParams.horizon} 期点预测与置信区间输出表
          </h3>
          <span className="text-xs text-slate-500">单位：{dataset.unit}</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
              <tr>
                <th className="px-4 py-2.5 font-medium">预测周期</th>
                <th className="px-4 py-2.5 font-medium text-right">点预测均值</th>
                <th className="px-4 py-2.5 font-medium text-right">80% 区间下限</th>
                <th className="px-4 py-2.5 font-medium text-right">80% 区间上限</th>
                <th className="px-4 py-2.5 font-medium text-right">95% 区间下限</th>
                <th className="px-4 py-2.5 font-medium text-right">95% 区间上限</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {futurePeriods.map((p, idx) => (
                <tr key={p} className="hover:bg-slate-50/70">
                  <td className="px-4 py-2 font-mono font-medium text-slate-800">{p}</td>
                  <td className="px-4 py-2 text-right font-mono font-semibold tabular-nums text-blue-700">
                    {activeResult.forecast[idx].toFixed(1)}
                  </td>
                  <td className="px-4 py-2 text-right font-mono tabular-nums text-slate-600">
                    {activeResult.lower80[idx].toFixed(1)}
                  </td>
                  <td className="px-4 py-2 text-right font-mono tabular-nums text-slate-600">
                    {activeResult.upper80[idx].toFixed(1)}
                  </td>
                  <td className="px-4 py-2 text-right font-mono tabular-nums text-slate-500">
                    {activeResult.lower95[idx].toFixed(1)}
                  </td>
                  <td className="px-4 py-2 text-right font-mono tabular-nums text-slate-800">
                    {activeResult.upper95[idx].toFixed(1)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
