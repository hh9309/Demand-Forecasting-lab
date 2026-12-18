import React, { useState } from "react";
import {
  CaseStudyDataset,
  DemandRecord,
  MachineLearningParams,
  ModelForecastResult,
  ModuleId,
} from "../../types/forecasting";
import { BarComparisonChart, TimeSeriesChart } from "../charts/InteractiveCharts";

interface Module06Props {
  dataset: CaseStudyDataset;
  records: DemandRecord[];
  futurePeriods: string[];
  horizon: number;
  mlParams: MachineLearningParams;
  onUpdateMlParams: (next: MachineLearningParams) => void;
  rfResult: ModelForecastResult;
  xgbResult: ModelForecastResult;
  onNavigate: (id: ModuleId) => void;
}

export const Module06MachineLearning: React.FC<Module06Props> = ({
  dataset,
  records,
  futurePeriods,
  horizon,
  mlParams,
  onUpdateMlParams,
  rfResult,
  xgbResult,
  onNavigate,
}) => {
  const [algoTab, setAlgoTab] = useState<"both" | "randomForest" | "xgboost">("both");

  const allLabels = [...records.map((r) => r.period), ...futurePeriods];
  const splitIndex = records.length;

  const actualSeries: Array<number | null> = [
    ...records.map((r) => r.demand),
    ...futurePeriods.map(() => null),
  ];

  const rfFull: Array<number | null> = [...rfResult.fitted, ...rfResult.forecast];
  const xgbFull: Array<number | null> = [...xgbResult.fitted, ...xgbResult.forecast];

  const chartSeries = [
    { id: "actual", label: "实际历史需求", color: "#0D9488", values: actualSeries },
    ...(algoTab === "both" || algoTab === "randomForest"
      ? [{ id: "rf", label: "随机森林 (Random Forest)", color: "#2563EB", values: rfFull }]
      : []),
    ...(algoTab === "both" || algoTab === "xgboost"
      ? [
          {
            id: "xgb",
            label: "XGBoost 梯度提升树",
            color: "#7C3AED",
            values: xgbFull,
            dashed: algoTab === "both",
          },
        ]
      : []),
  ];

  const activeImportance =
    (algoTab === "randomForest"
      ? rfResult.featureImportance
      : xgbResult.featureImportance) ?? [];

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-col gap-4 border-b border-slate-200 pb-6 md:flex-row md:items-end md:justify-between">
        <div>
          <p className="text-xs font-medium text-slate-500">第三层：模型与算法 · 模块 06</p>
          <h2 className="mt-1 text-2xl font-semibold tracking-tight text-slate-900">
            机器学习与多特征智能预测
          </h2>
          <p className="mt-1.5 max-w-3xl text-sm leading-relaxed text-slate-600">
            融合滞后时序特征、周期三角编码及价格/促销/节假日等外部商业协变量，在浏览器内实时训练回归树集成模型并解析特征贡献度。
          </p>
        </div>
        <button
          onClick={() => onNavigate("07")}
          className="shrink-0 whitespace-nowrap rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-700"
        >
          多模型对比与组合预测 →
        </button>
      </div>

      {/* Algorithm Switcher & Feature Engineering Toggles */}
      <div className="flex flex-col gap-4 rounded-xl border border-slate-200 bg-white p-5 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1 text-xs shrink-0">
          {(
            [
              { id: "both", label: "双模型叠加对比" },
              { id: "randomForest", label: "随机森林 (Bagging)" },
              { id: "xgboost", label: "XGBoost (Boosting)" },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              onClick={() => setAlgoTab(tab.id)}
              className={`whitespace-nowrap rounded-md px-3 py-1.5 font-medium transition-colors ${
                algoTab === tab.id ? "bg-white text-slate-900 shadow-xs" : "text-slate-600"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-4 text-xs">
          <span className="font-medium text-slate-500">外部协变量特征切片：</span>
          <label className="flex cursor-pointer items-center gap-1.5 text-slate-700">
            <input
              type="checkbox"
              checked={mlParams.includePriceFeature}
              onChange={(e) =>
                onUpdateMlParams({ ...mlParams, includePriceFeature: e.target.checked })
              }
              className="accent-blue-600"
            />
            <span>销售单价 (Price)</span>
          </label>
          <label className="flex cursor-pointer items-center gap-1.5 text-slate-700">
            <input
              type="checkbox"
              checked={mlParams.includePromoFeature}
              onChange={(e) =>
                onUpdateMlParams({ ...mlParams, includePromoFeature: e.target.checked })
              }
              className="accent-blue-600"
            />
            <span>促销强度 (Promo)</span>
          </label>
          <label className="flex cursor-pointer items-center gap-1.5 text-slate-700">
            <input
              type="checkbox"
              checked={mlParams.includeHolidayFeature}
              onChange={(e) =>
                onUpdateMlParams({ ...mlParams, includeHolidayFeature: e.target.checked })
              }
              className="accent-blue-600"
            />
            <span>节假日标志 (Holiday)</span>
          </label>
        </div>
      </div>

      {/* Main ML Chart & Hyperparameter Sliders */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="rounded-xl border border-slate-200 bg-white p-6 lg:col-span-8">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-semibold text-slate-900">
                机器学习特征回归拟合与未来 {horizon} 期迭代外推
              </h3>
              <p className="text-xs text-slate-500">
                采用递归多步外推策略，融合线性趋势基线与非线性决策树残差学习
              </p>
            </div>
            <div className="flex items-center gap-4 text-xs font-mono tabular-nums">
              <span>
                RF MAPE: <strong className="text-blue-700">{rfResult.metrics.mape.toFixed(2)}%</strong>
              </span>
              <span>
                XGB MAPE:{" "}
                <strong className="text-violet-700">{xgbResult.metrics.mape.toFixed(2)}%</strong>
              </span>
            </div>
          </div>

          <TimeSeriesChart
            labels={allLabels}
            splitIndex={splitIndex}
            bandLower={algoTab === "randomForest" ? rfResult.lower95 : xgbResult.lower95}
            bandUpper={algoTab === "randomForest" ? rfResult.upper95 : xgbResult.upper95}
            bandLabel="机器学习 95% 预测区间"
            series={chartSeries}
            unit={dataset.unit}
            height={310}
          />
        </div>

        {/* Hyperparameters & Metrics */}
        <div className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-6 lg:col-span-4">
          <div className="space-y-4">
            <h3 className="text-base font-semibold text-slate-900">树模型超参数控制台</h3>

            <div>
              <div className="mb-1 flex justify-between text-xs">
                <span className="font-medium text-slate-700">随机森林决策树数量</span>
                <span className="font-mono tabular-nums text-blue-700">{mlParams.rfTrees} 棵</span>
              </div>
              <input
                type="range"
                min={8}
                max={40}
                step={4}
                value={mlParams.rfTrees}
                onChange={(e) =>
                  onUpdateMlParams({ ...mlParams, rfTrees: Number(e.target.value) })
                }
                className="w-full accent-blue-600"
              />
            </div>

            <div>
              <div className="mb-1 flex justify-between text-xs">
                <span className="font-medium text-slate-700">随机森林最大深度</span>
                <span className="font-mono tabular-nums text-blue-700">
                  {mlParams.rfMaxDepth} 层
                </span>
              </div>
              <input
                type="range"
                min={2}
                max={6}
                step={1}
                value={mlParams.rfMaxDepth}
                onChange={(e) =>
                  onUpdateMlParams({ ...mlParams, rfMaxDepth: Number(e.target.value) })
                }
                className="w-full accent-blue-600"
              />
            </div>

            <div className="border-t border-slate-100 pt-3">
              <div className="mb-1 flex justify-between text-xs">
                <span className="font-medium text-slate-700">XGBoost 迭代轮数</span>
                <span className="font-mono tabular-nums text-violet-700">
                  {mlParams.xgbEstimators} 轮
                </span>
              </div>
              <input
                type="range"
                min={10}
                max={50}
                step={5}
                value={mlParams.xgbEstimators}
                onChange={(e) =>
                  onUpdateMlParams({ ...mlParams, xgbEstimators: Number(e.target.value) })
                }
                className="w-full accent-violet-600"
              />
            </div>

            <div>
              <div className="mb-1 flex justify-between text-xs">
                <span className="font-medium text-slate-700">XGBoost 学习率 (η)</span>
                <span className="font-mono tabular-nums text-violet-700">
                  {mlParams.xgbLearningRate.toFixed(2)}
                </span>
              </div>
              <input
                type="range"
                min={0.05}
                max={0.35}
                step={0.05}
                value={mlParams.xgbLearningRate}
                onChange={(e) =>
                  onUpdateMlParams({ ...mlParams, xgbLearningRate: Number(e.target.value) })
                }
                className="w-full accent-violet-600"
              />
            </div>
          </div>

          <div className="mt-5 border-t border-slate-100 pt-4 grid grid-cols-2 gap-3 text-xs">
            <div>
              <span className="text-slate-500">RF 回测 RMSE</span>
              <p className="mt-1 font-mono text-base font-semibold tabular-nums text-slate-900">
                {rfResult.metrics.rmse.toFixed(1)}
              </p>
            </div>
            <div>
              <span className="text-slate-500">XGB 回测 RMSE</span>
              <p className="mt-1 font-mono text-base font-semibold tabular-nums text-violet-700">
                {xgbResult.metrics.rmse.toFixed(1)}
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Feature Importance & ML vs Statistical Insight */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="rounded-xl border border-slate-200 bg-white p-6 lg:col-span-6">
          <h3 className="mb-1 text-base font-semibold text-slate-900">
            特征重要性贡献度排序 (Feature Importance)
          </h3>
          <p className="mb-4 text-xs text-slate-500">
            基于回归树节点分裂信息增益占比计算，量化价格、促销与时序滞后项对需求波动的解释力
          </p>
          <BarComparisonChart
            items={activeImportance.map((f, idx) => ({
              label: f.feature,
              value: f.importance,
              color: idx < 3 ? "#2563EB" : "#0D9488",
            }))}
            unit="%"
            horizontal
          />
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-6 lg:col-span-6">
          <h3 className="mb-1 text-base font-semibold text-slate-900">特征工程矩阵与模型特性</h3>
          <p className="mb-4 text-xs text-slate-500">
            对比统计时间序列与树集成学习在供应链特征融合上的能力差异
          </p>
          <div className="divide-y divide-slate-100 text-xs">
            {[
              {
                dim: "时序自回归记忆",
                desc: "Lag-1、Lag-2、Lag-12 同比滞后与 3 期滚动均值自动捕捉动量与跨年周期。",
              },
              {
                dim: "周期三角正交编码",
                desc: "Sin(2π·m/12) 与 Cos(2π·m/12) 消除 12 月与 1 月的整数边界跳变。",
              },
              {
                dim: "商业促销与弹性感知",
                desc: "显式引入促销力度与销售单价，可响应历史未曾发生过的降价促销组合。",
              },
              {
                dim: "残差 Boosting 优势",
                desc: "XGBoost 通过串行拟合前序树残差，在非线性波峰处往往比单棵树或线性模型更精准。",
              },
            ].map((row) => (
              <div key={row.dim} className="py-3 grid grid-cols-1 gap-1 sm:grid-cols-3">
                <span className="font-semibold text-slate-800">{row.dim}</span>
                <span className="text-slate-600 sm:col-span-2">{row.desc}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
