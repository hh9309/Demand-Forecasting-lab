import React, { useState } from "react";
import { CaseStudyDataset, ModuleId } from "../../types/forecasting";
import { computeDescriptiveStats } from "../../utils/forecastEngine";
import { SparklineChart } from "../charts/InteractiveCharts";

interface Module02Props {
  cases: CaseStudyDataset[];
  activeCaseId: string;
  onSelectCase: (caseId: string) => void;
  onNavigate: (id: ModuleId) => void;
}

export const Module02CaseLibrary: React.FC<Module02Props> = ({
  cases,
  activeCaseId,
  onSelectCase,
  onNavigate,
}) => {
  const [sectorFilter, setSectorFilter] = useState<string>("全部");

  const sectors = ["全部", "零售消费", "制造与汽车", "医药与跨境"];
  const filteredCases = cases.filter((c) => {
    if (sectorFilter === "全部") return true;
    if (sectorFilter === "零售消费") return c.industry === "零售电商" || c.industry === "快消品";
    if (sectorFilter === "制造与汽车") return c.industry === "离散制造" || c.industry === "汽车零部件";
    return c.industry === "医药冷链" || c.industry === "跨境物流";
  });

  const activeCase = cases.find((c) => c.id === activeCaseId) ?? cases[0];

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-col gap-4 border-b border-slate-200 pb-6 md:flex-row md:items-end md:justify-between">
        <div>
          <p className="text-xs font-medium text-slate-500">第一层：理论与案例 · 模块 02</p>
          <h2 className="mt-1 text-2xl font-semibold tracking-tight text-slate-900">
            六大行业实战案例库
          </h2>
          <p className="mt-1.5 max-w-3xl text-sm leading-relaxed text-slate-600">
            选择任意真实业务形态的 36 期历史需求序列一键载入实验工作台，后续数据清洗、季节分解、模型求解与 AI 诊断将自动围绕所选案例展开。
          </p>
        </div>
        <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1 shrink-0">
          {sectors.map((sec) => (
            <button
              key={sec}
              onClick={() => setSectorFilter(sec)}
              className={`whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                sectorFilter === sec
                  ? "bg-white text-slate-900 shadow-xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              {sec}
            </button>
          ))}
        </div>
      </div>

      {/* Case Grid */}
      <div className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">
        {filteredCases.map((item) => {
          const stats = computeDescriptiveStats(item.records);
          const isSelected = item.id === activeCaseId;
          return (
            <div
              key={item.id}
              className={`flex flex-col justify-between rounded-xl border bg-white p-5 transition-colors ${
                isSelected ? "border-blue-600 ring-1 ring-blue-600/20" : "border-slate-200 hover:border-slate-300"
              }`}
            >
              <div className="space-y-3">
                <div className="flex items-center justify-between text-xs text-slate-500">
                  <span>
                    {item.code} · {item.industry} · {item.records.length}期{item.frequency}
                  </span>
                  {isSelected && (
                    <span className="font-semibold text-blue-700">当前载入</span>
                  )}
                </div>

                <div>
                  <h3 className="text-base font-semibold text-slate-900 leading-snug">
                    {item.name}
                  </h3>
                  <p className="mt-1 text-xs text-slate-500">
                    标的物料：{item.skuName}（单位：{item.unit}）
                  </p>
                </div>

                <div className="py-1">
                  <SparklineChart
                    values={item.records.map((r) => r.demand)}
                    color={isSelected ? "#2563EB" : "#0D9488"}
                  />
                </div>

                <p className="text-xs leading-relaxed text-slate-600">{item.description}</p>

                <p className="text-xs text-slate-500">
                  特征：{item.characteristics.join(" · ")}
                </p>
              </div>

              <div className="mt-5 border-t border-slate-100 pt-4">
                <div className="mb-4 grid grid-cols-3 gap-2 text-xs">
                  <div>
                    <span className="text-slate-400">月均需求</span>
                    <p className="font-mono font-semibold tabular-nums text-slate-800">
                      {stats.mean.toFixed(0)}
                    </p>
                  </div>
                  <div>
                    <span className="text-slate-400">变异系数</span>
                    <p className="font-mono font-semibold tabular-nums text-slate-800">
                      {(stats.cv * 100).toFixed(1)}%
                    </p>
                  </div>
                  <div>
                    <span className="text-slate-400">交期 / SL</span>
                    <p className="font-mono font-semibold tabular-nums text-slate-800">
                      {item.leadTimePeriods}期 / {(item.serviceLevel * 100).toFixed(0)}%
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    onClick={() => onSelectCase(item.id)}
                    className={`flex-1 whitespace-nowrap rounded-lg px-3 py-2 text-xs font-medium transition-colors ${
                      isSelected
                        ? "bg-slate-900 text-white"
                        : "bg-blue-600 text-white hover:bg-blue-700"
                    }`}
                  >
                    {isSelected ? "已载入实验台" : "载入案例数据"}
                  </button>
                  <button
                    onClick={() => {
                      onSelectCase(item.id);
                      onNavigate("03");
                    }}
                    className="whitespace-nowrap rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    探查数据 →
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Active Case Planning Challenge Banner */}
      <div className="rounded-xl border border-slate-200 bg-white p-6">
        <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div className="space-y-1">
            <p className="text-xs font-medium text-slate-500">
              当前实验标的：{activeCase.code} · {activeCase.industry}
            </p>
            <h4 className="text-base font-semibold text-slate-900">
              核心供应链协同痛点：{activeCase.planningChallenge}
            </h4>
          </div>
          <div className="flex items-center gap-3 shrink-0">
            <button
              onClick={() => onNavigate("03")}
              className="whitespace-nowrap rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              03 数据清洗与可视化
            </button>
            <button
              onClick={() => onNavigate("05")}
              className="whitespace-nowrap rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-700"
            >
              05 直接运行时间序列预测
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
