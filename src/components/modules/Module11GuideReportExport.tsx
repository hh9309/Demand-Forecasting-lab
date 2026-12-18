import React, { useMemo, useState } from "react";
import { CASE_STUDIES } from "../../data/caseStudies";
import {
  AiDiagnosisResponse,
  CaseStudyDataset,
  DemandRecord,
  ModelForecastResult,
  ModuleId,
  ScenarioConfig,
  SupplyChainPlanSummary,
} from "../../types/forecasting";
import { computeDescriptiveStats } from "../../utils/forecastEngine";

interface Module11Props {
  dataset: CaseStudyDataset;
  records: DemandRecord[];
  futurePeriods: string[];
  models: Record<string, ModelForecastResult>;
  ensembleResult: ModelForecastResult;
  planSummary: SupplyChainPlanSummary;
  scenario: ScenarioConfig;
  scenarioPlan: SupplyChainPlanSummary;
  aiDiagnosis: AiDiagnosisResponse | null;
  completedModules: ModuleId[];
  onToggleComplete: (id: ModuleId) => void;
  onSelectCase: (caseId: string) => void;
  onNavigate: (id: ModuleId) => void;
}

const LEARNING_PATH: Array<{
  tier: string;
  modules: Array<{ id: ModuleId; title: string; goal: string }>;
}> = [
  {
    tier: "阶段一：数据采集与理论建模",
    modules: [
      { id: "01", title: "01 需求预测代数模型", goal: "掌握移动平均、指数平滑与安全库存代数映射" },
      { id: "02", title: "02 六大实战案例库", goal: "理解六大行业场景需求规律与计划痛点" },
      { id: "03", title: "03 需求数据管理与可视化", goal: "完成多维切片探查与 IQR 异常峰值清洗" },
    ],
  },
  {
    tier: "阶段二：趋势与季节分解",
    modules: [
      { id: "04", title: "04 趋势分析与季节性分解", goal: "辨识加法/乘性季节结构与年度峰谷节拍" },
    ],
  },
  {
    tier: "阶段三：统计预测与机器学习",
    modules: [
      { id: "05", title: "05 时间序列预测", goal: "调优 Holt-Winters 与 SARIMA 参数及置信区间" },
      { id: "06", title: "06 机器学习与智能预测", goal: "融合价格、促销特征训练随机森林与 XGBoost" },
    ],
  },
  {
    tier: "阶段四：模型评价与情景模拟",
    modules: [
      { id: "07", title: "07 多模型比较与组合预测", goal: "实施 Inverse-RMSE² 最优组合权重分配" },
      { id: "08", title: "08 预测误差与模型评价", goal: "监控 RMSE、MAPE 与 Tracking Signal 偏差警报" },
      { id: "09", title: "09 需求情景模拟与敏感性", goal: "推演价格弹性、促销与冲击对 ROP 的传导" },
    ],
  },
  {
    tier: "阶段五：AI 诊断与协同报告",
    modules: [
      { id: "10", title: "10 Python求解与AI诊断", goal: "导出可复现脚本并生成 AI 四部门协同建议" },
      { id: "11", title: "11 知识导引与报告导出", goal: "下载原始案例数据、预览并导出六部分决策报告" },
    ],
  },
];

export const Module11GuideReportExport: React.FC<Module11Props> = ({
  dataset,
  records,
  futurePeriods,
  models,
  ensembleResult,
  planSummary,
  scenario,
  scenarioPlan,
  aiDiagnosis,
  completedModules,
  onToggleComplete,
  onSelectCase,
  onNavigate,
}) => {
  const [showPreview, setShowPreview] = useState<boolean>(true);
  const [previewSection, setPreviewSection] = useState<"all" | 1 | 2 | 3 | 4 | 5 | 6>("all");

  const stats = useMemo(() => computeDescriptiveStats(records), [records]);

  const modelList = useMemo(
    () => [
      models.sma,
      models.holtWinters,
      models.arima,
      models.randomForest,
      models.xgboost,
      ensembleResult,
    ],
    [models, ensembleResult]
  );

  const downloadFile = (content: string, filename: string, mime: string) => {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  // Download raw data for any of the 6 case studies
  const handleDownloadRawCaseCsv = (caseItem: CaseStudyDataset) => {
    const header = "period,raw_demand,price,promo_index,is_holiday,channel,region\n";
    const body = caseItem.records
      .map(
        (r) =>
          `${r.period},${r.rawDemand ?? r.demand},${r.price},${r.promoIndex},${r.isHoliday ? 1 : 0},${r.channel},${r.region}`
      )
      .join("\n");
    downloadFile(
      "\uFEFF" + header + body,
      `${caseItem.code}_${caseItem.industry}_原始需求数据.csv`,
      "text/csv;charset=utf-8;"
    );
  };

  const handleDownloadRawCaseJson = (caseItem: CaseStudyDataset) => {
    const payload = {
      code: caseItem.code,
      name: caseItem.name,
      industry: caseItem.industry,
      skuName: caseItem.skuName,
      unit: caseItem.unit,
      leadTimePeriods: caseItem.leadTimePeriods,
      serviceLevel: caseItem.serviceLevel,
      rawRecords: caseItem.records.map((r) => ({
        period: r.period,
        rawDemand: r.rawDemand ?? r.demand,
        price: r.price,
        promoIndex: r.promoIndex,
        isHoliday: r.isHoliday,
        channel: r.channel,
        region: r.region,
      })),
    };
    downloadFile(
      JSON.stringify(payload, null, 2),
      `${caseItem.code}_${caseItem.industry}_raw_data.json`,
      "application/json;charset=utf-8;"
    );
  };

  const buildMarkdownReport = () => {
    const modelRows = modelList
      .map(
        (m) =>
          `| ${m.modelName} | ${m.metrics.mae.toFixed(2)} | ${m.metrics.rmse.toFixed(2)} | ${m.metrics.mape.toFixed(2)}% | ${m.metrics.trackingSignal.toFixed(2)} |`
      )
      .join("\n");

    const forecastRows = futurePeriods
      .map(
        (p, i) =>
          `| ${p} | ${ensembleResult.forecast[i].toFixed(1)} | ${ensembleResult.lower80[i].toFixed(1)}~${ensembleResult.upper80[i].toFixed(1)} | ${ensembleResult.lower95[i].toFixed(1)}~${ensembleResult.upper95[i].toFixed(1)} |`
      )
      .join("\n");

    return `# Supply Chain Demand Forecasting Studio 供应链协同决策报告

## 01. 案例标的与数据特征概览
- **案例名称**: ${dataset.name} (${dataset.code})
- **所属行业 / 标的物料**: ${dataset.industry} · ${dataset.skuName}（单位：${dataset.unit}）
- **统计摘要**: 样本 ${stats.count} 期，均值 ${stats.mean.toFixed(1)}，标准差 ${stats.std.toFixed(1)}，变异系数 CV ${(stats.cv * 100).toFixed(1)}%
- **核心计划挑战**: ${dataset.planningChallenge}

## 02. 趋势识别与季节性分解诊断
- **线性趋势斜率**: ${stats.trendSlope >= 0 ? "+" : ""}${stats.trendSlope.toFixed(2)} ${dataset.unit}/期
- **季节性强度**: ${(stats.seasonalityStrength * 100).toFixed(1)}%（年度周期 ${dataset.seasonPeriod} 期）
- **结构判别**: ${stats.seasonalityStrength > 0.45 ? "具备显著年度季节周期，推荐乘性或加性季节分解与 Holt-Winters / SARIMA 联合建模。" : "以趋势与随机波动为主，宜结合平滑外推与机器学习特征回归。"}

## 03. 多模型回测精度对比评价
| 模型名称 | MAE | RMSE | MAPE | Tracking Signal |
| :--- | ---: | ---: | ---: | ---: |
${modelRows}

## 04. 未来 ${futurePeriods.length} 期组合预测与置信区间
| 预测周期 | 组合预测均值 (${dataset.unit}) | 80% 置信区间 | 95% 置信区间 |
| :--- | ---: | ---: | ---: |
${forecastRows}

## 05. 情景压力测试与供应链协同计划 (S&OP)
- **采购协同 (EOQ / 首期锁定)**: EOQ = ${planSummary.eoq.toFixed(0)} ${dataset.unit}，首期建议采购 ${planSummary.recommendedFirstOrder.toFixed(0)} ${dataset.unit}
- **库存控制 (SS / ROP)**: 安全库存 ${planSummary.safetyStock.toFixed(0)} ${dataset.unit}，再订货点 ${planSummary.reorderPoint.toFixed(0)} ${dataset.unit}
- **生产排程与物流仓容**: 期均负荷 ${planSummary.avgForecastDemand.toFixed(0)} ${dataset.unit}，波峰 ${planSummary.peakForecastDemand.toFixed(0)} ${dataset.unit}，95% 仓容上限 ${(ensembleResult.upper95[0] ?? 0).toFixed(0)} ${dataset.unit}
- **情景敏感对比**: 当前情景设定（价格 ${scenario.priceChangePct >= 0 ? "+" : ""}${scenario.priceChangePct}%，促销 ${scenario.promoBoostPct >= 0 ? "+" : ""}${scenario.promoBoostPct}%，冲击 ${scenario.supplyShockPct >= 0 ? "+" : ""}${scenario.supplyShockPct}%）下，推演总需求为 ${scenarioPlan.totalHorizonDemand.toFixed(0)} ${dataset.unit}，联动安全库存 ${scenarioPlan.safetyStock.toFixed(0)} ${dataset.unit}。

## 06. AI 智能诊断与风险预警结论
${
  aiDiagnosis
    ? `- **核心结论**: ${aiDiagnosis.executiveSummary}
- **采购计划**: ${aiDiagnosis.actionPlan.procurement}
- **库存控制**: ${aiDiagnosis.actionPlan.inventory}
- **生产排程**: ${aiDiagnosis.actionPlan.production}
- **物流仓储**: ${aiDiagnosis.actionPlan.logistics}
- **风险预警**: ${aiDiagnosis.riskAlerts.join("；")}`
    : "尚未在模块 10 运行 AI 诊断；建议进入模块 10 点击“生成 AI 智能诊断”以补充智能归因与风险预警。"
}
`;
  };

  const handleExportMarkdown = () => {
    downloadFile(
      buildMarkdownReport(),
      `${dataset.code}_六部分决策报告.md`,
      "text/markdown;charset=utf-8;"
    );
  };

  const handleExportForecastCsv = () => {
    const header =
      "period,ensemble_forecast,lower_80,upper_80,lower_95,upper_95,holt_winters,sarima,xgboost\n";
    const rows = futurePeriods
      .map(
        (p, i) =>
          `${p},${ensembleResult.forecast[i].toFixed(2)},${ensembleResult.lower80[i].toFixed(2)},${ensembleResult.upper80[i].toFixed(2)},${ensembleResult.lower95[i].toFixed(2)},${ensembleResult.upper95[i].toFixed(2)},${models.holtWinters.forecast[i].toFixed(2)},${models.arima.forecast[i].toFixed(2)},${models.xgboost.forecast[i].toFixed(2)}`
      )
      .join("\n");
    downloadFile(
      "\uFEFF" + header + rows,
      `${dataset.code}_预测结果序列.csv`,
      "text/csv;charset=utf-8;"
    );
  };

  const handleExportJson = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      dataset: {
        code: dataset.code,
        name: dataset.name,
        industry: dataset.industry,
        unit: dataset.unit,
      },
      summaryStats: stats,
      modelComparison: modelList.map((m) => ({
        name: m.modelName,
        metrics: m.metrics,
      })),
      forecast: futurePeriods.map((period, i) => ({
        period,
        ensemble: Number(ensembleResult.forecast[i].toFixed(2)),
        lower95: Number(ensembleResult.lower95[i].toFixed(2)),
        upper95: Number(ensembleResult.upper95[i].toFixed(2)),
      })),
      supplyChainPlan: planSummary,
      scenarioPlan,
      aiDiagnosis,
    };
    downloadFile(
      JSON.stringify(payload, null, 2),
      `${dataset.code}_决策数据包.json`,
      "application/json;charset=utf-8;"
    );
  };

  const progressPct = Math.round((completedModules.length / 11) * 100);
  const showSec = (n: 1 | 2 | 3 | 4 | 5 | 6) =>
    previewSection === "all" || previewSection === n;

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-col gap-4 border-b border-slate-200 pb-6 md:flex-row md:items-end md:justify-between">
        <div>
          <p className="text-xs font-medium text-slate-500">第五层：计算与决策 · 模块 11</p>
          <h2 className="mt-1 text-2xl font-semibold tracking-tight text-slate-900">
            学习知识导引与供应链协同报告导出
          </h2>
          <p className="mt-1.5 max-w-3xl text-sm leading-relaxed text-slate-600">
            提供六大案例原始数据独立下载、六部分标准化决策报告在线预览与多格式导出，并追踪五层次实验学习进度。
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0 no-print">
          <button
            onClick={() => setShowPreview((v) => !v)}
            className="whitespace-nowrap rounded-lg border border-blue-200 bg-blue-50 px-3.5 py-2 text-xs font-medium text-blue-700 hover:bg-blue-100"
          >
            {showPreview ? "收起报告预览" : "预览六部分报告"}
          </button>
          <button
            onClick={handleExportMarkdown}
            className="whitespace-nowrap rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-blue-700"
          >
            导出报告 (.md)
          </button>
          <button
            onClick={handleExportForecastCsv}
            className="whitespace-nowrap rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            导出预测 (.csv)
          </button>
          <button
            onClick={handleExportJson}
            className="whitespace-nowrap rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            导出 (.json)
          </button>
          <button
            onClick={() => window.print()}
            className="whitespace-nowrap rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            打印 PDF
          </button>
        </div>
      </div>

      {/* Section A: Six Case Studies Raw Data Download & Quick Switch */}
      <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-4 no-print">
        <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h3 className="text-base font-semibold text-slate-900">
              六大案例切片原始数据下载中心
            </h3>
            <p className="text-xs text-slate-500">
              下载未经平滑处理的原始历史需求序列（CSV / JSON），或一键切换当前报告预览标的
            </p>
          </div>
          <span className="text-xs font-medium text-slate-600">
            当前报告标的：<strong className="text-blue-700">{dataset.code} · {dataset.industry}</strong>
          </span>
        </div>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
          {CASE_STUDIES.map((c) => {
            const isActive = c.id === dataset.id;
            return (
              <div
                key={c.id}
                className={`flex flex-col justify-between rounded-lg border p-4 transition-colors ${
                  isActive ? "border-blue-600 bg-blue-50/30" : "border-slate-200 bg-white"
                }`}
              >
                <div>
                  <div className="flex items-center justify-between text-xs text-slate-500">
                    <span>
                      {c.code} · {c.industry} · {c.records.length}期
                    </span>
                    {isActive && <span className="font-semibold text-blue-700">当前预览</span>}
                  </div>
                  <p className="mt-1 text-xs font-semibold text-slate-900 truncate">{c.skuName}</p>
                </div>

                <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3">
                  <button
                    onClick={() => handleDownloadRawCaseCsv(c)}
                    className="whitespace-nowrap rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
                  >
                    原始 CSV
                  </button>
                  <button
                    onClick={() => handleDownloadRawCaseJson(c)}
                    className="whitespace-nowrap rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
                  >
                    原始 JSON
                  </button>
                  <button
                    onClick={() => {
                      onSelectCase(c.id);
                      setShowPreview(true);
                    }}
                    className={`ml-auto whitespace-nowrap rounded-md px-2.5 py-1 text-[11px] font-medium ${
                      isActive
                        ? "bg-blue-600 text-white"
                        : "text-blue-700 hover:bg-blue-50"
                    }`}
                  >
                    {isActive ? "预览中" : "切换预览"}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Section B: 6-Part Structured Report Live Preview */}
      {showPreview && (
        <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
          <div className="flex flex-col gap-3 border-b border-slate-200 bg-slate-50/70 px-6 py-4 lg:flex-row lg:items-center lg:justify-between">
            <div>
              <h3 className="text-base font-semibold text-slate-900">
                供应链协同决策报告在线预览（六大部分）
              </h3>
              <p className="text-xs text-slate-500">
                标的：{dataset.name} · 导出内容与当前预览结构完全一致
              </p>
            </div>

            <div className="flex flex-wrap gap-1 rounded-lg bg-slate-200/70 p-1 text-xs no-print">
              {(
                [
                  { id: "all", label: "全部6部分" },
                  { id: 1, label: "01 概览" },
                  { id: 2, label: "02 分解" },
                  { id: 3, label: "03 评价" },
                  { id: 4, label: "04 预测" },
                  { id: 5, label: "05 协同" },
                  { id: 6, label: "06 AI诊断" },
                ] as const
              ).map((tab) => (
                <button
                  key={String(tab.id)}
                  onClick={() => setPreviewSection(tab.id)}
                  className={`whitespace-nowrap rounded-md px-2.5 py-1 font-medium transition-colors ${
                    previewSection === tab.id
                      ? "bg-white text-slate-900 shadow-xs"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <div className="divide-y divide-slate-200 p-6 space-y-6 text-xs">
            {/* Part 1 */}
            {showSec(1) && (
              <section className="space-y-3 pt-1">
                <h4 className="text-sm font-semibold text-slate-900">
                  01. 案例标的与需求数据特征概览
                </h4>
                <div className="grid grid-cols-2 gap-4 sm:grid-cols-4 rounded-lg border border-slate-100 bg-slate-50/60 p-3.5">
                  <div>
                    <span className="text-slate-500">行业与标的</span>
                    <p className="mt-0.5 font-semibold text-slate-900">
                      {dataset.industry} · {dataset.skuName}
                    </p>
                  </div>
                  <div>
                    <span className="text-slate-500">样本期数 / 均值</span>
                    <p className="mt-0.5 font-mono font-semibold tabular-nums text-slate-900">
                      {stats.count} 期 / {stats.mean.toFixed(1)} {dataset.unit}
                    </p>
                  </div>
                  <div>
                    <span className="text-slate-500">标准差 / 变异系数</span>
                    <p className="mt-0.5 font-mono font-semibold tabular-nums text-slate-900">
                      {stats.std.toFixed(1)} / {(stats.cv * 100).toFixed(1)}%
                    </p>
                  </div>
                  <div>
                    <span className="text-slate-500">提前期 / 服务水平</span>
                    <p className="mt-0.5 font-mono font-semibold tabular-nums text-slate-900">
                      {dataset.leadTimePeriods} 期 / {(dataset.serviceLevel * 100).toFixed(0)}%
                    </p>
                  </div>
                </div>
                <p className="text-slate-600 leading-relaxed">
                  计划痛点：{dataset.planningChallenge}
                </p>
              </section>
            )}

            {/* Part 2 */}
            {showSec(2) && (
              <section className="space-y-2 pt-5">
                <h4 className="text-sm font-semibold text-slate-900">
                  02. 趋势识别与季节性分解特征
                </h4>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div className="rounded-lg border border-slate-200 p-3">
                    <span className="text-slate-500">线性趋势斜率</span>
                    <p className="mt-1 font-mono text-sm font-semibold tabular-nums text-slate-900">
                      {stats.trendSlope >= 0 ? "+" : ""}
                      {stats.trendSlope.toFixed(2)} {dataset.unit}/期
                    </p>
                  </div>
                  <div className="rounded-lg border border-slate-200 p-3">
                    <span className="text-slate-500">季节性强度</span>
                    <p className="mt-1 font-mono text-sm font-semibold tabular-nums text-blue-700">
                      {(stats.seasonalityStrength * 100).toFixed(1)}%（周期 {dataset.seasonPeriod} 期）
                    </p>
                  </div>
                  <div className="rounded-lg border border-slate-200 p-3">
                    <span className="text-slate-500">特征结构诊断</span>
                    <p className="mt-1 font-medium text-teal-700">
                      {stats.seasonalityStrength > 0.45
                        ? "强季节周期形态，适配季节平滑与树模型"
                        : "趋势驱动为主，适配指数平滑与线性回归"}
                    </p>
                  </div>
                </div>
              </section>
            )}

            {/* Part 3 */}
            {showSec(3) && (
              <section className="space-y-3 pt-5">
                <h4 className="text-sm font-semibold text-slate-900">
                  03. 多模型回测精度对比评价
                </h4>
                <div className="overflow-x-auto rounded-lg border border-slate-200">
                  <table className="w-full text-left">
                    <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                      <tr>
                        <th className="px-3 py-2 font-medium">模型名称</th>
                        <th className="px-3 py-2 font-medium text-right">MAE</th>
                        <th className="px-3 py-2 font-medium text-right">RMSE</th>
                        <th className="px-3 py-2 font-medium text-right">MAPE</th>
                        <th className="px-3 py-2 font-medium text-right">Tracking Signal</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {modelList.map((m) => (
                        <tr
                          key={m.modelKey}
                          className={m.modelKey === "ensemble" ? "bg-blue-50/50 font-medium" : ""}
                        >
                          <td className="px-3 py-2 text-slate-900">{m.modelName}</td>
                          <td className="px-3 py-2 text-right font-mono tabular-nums">
                            {m.metrics.mae.toFixed(1)}
                          </td>
                          <td className="px-3 py-2 text-right font-mono tabular-nums">
                            {m.metrics.rmse.toFixed(1)}
                          </td>
                          <td className="px-3 py-2 text-right font-mono tabular-nums text-blue-700">
                            {m.metrics.mape.toFixed(2)}%
                          </td>
                          <td className="px-3 py-2 text-right font-mono tabular-nums">
                            {m.metrics.trackingSignal.toFixed(2)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            )}

            {/* Part 4 */}
            {showSec(4) && (
              <section className="space-y-3 pt-5">
                <h4 className="text-sm font-semibold text-slate-900">
                  04. 未来 {futurePeriods.length} 期组合预测序列与置信区间
                </h4>
                <div className="overflow-x-auto rounded-lg border border-slate-200">
                  <table className="w-full text-left">
                    <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                      <tr>
                        <th className="px-3 py-2 font-medium">周期</th>
                        <th className="px-3 py-2 font-medium text-right">
                          组合预测 ({dataset.unit})
                        </th>
                        <th className="px-3 py-2 font-medium text-right">80% 置信区间</th>
                        <th className="px-3 py-2 font-medium text-right">95% 置信区间</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {futurePeriods.map((p, i) => (
                        <tr key={p}>
                          <td className="px-3 py-2 font-mono text-slate-800">{p}</td>
                          <td className="px-3 py-2 text-right font-mono font-semibold tabular-nums text-blue-700">
                            {ensembleResult.forecast[i].toFixed(1)}
                          </td>
                          <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-600">
                            {ensembleResult.lower80[i].toFixed(1)} ~{" "}
                            {ensembleResult.upper80[i].toFixed(1)}
                          </td>
                          <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-700">
                            {ensembleResult.lower95[i].toFixed(1)} ~{" "}
                            {ensembleResult.upper95[i].toFixed(1)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            )}

            {/* Part 5 */}
            {showSec(5) && (
              <section className="space-y-3 pt-5">
                <h4 className="text-sm font-semibold text-slate-900">
                  05. 情景敏感性与供应链协同计划 (S&OP)
                </h4>
                <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-4">
                  <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3.5">
                    <p className="font-semibold text-slate-800">采购协同 (Procurement)</p>
                    <p className="mt-1 font-mono text-sm font-semibold tabular-nums text-blue-700">
                      EOQ {planSummary.eoq.toFixed(0)} / 首单 {planSummary.recommendedFirstOrder.toFixed(0)} {dataset.unit}
                    </p>
                  </div>
                  <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3.5">
                    <p className="font-semibold text-slate-800">库存控制 (Inventory)</p>
                    <p className="mt-1 font-mono text-sm font-semibold tabular-nums text-teal-700">
                      SS {planSummary.safetyStock.toFixed(0)} / ROP {planSummary.reorderPoint.toFixed(0)} {dataset.unit}
                    </p>
                  </div>
                  <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3.5">
                    <p className="font-semibold text-slate-800">生产排程 (Production)</p>
                    <p className="mt-1 font-mono text-sm font-semibold tabular-nums text-slate-900">
                      均值 {planSummary.avgForecastDemand.toFixed(0)} · 波峰 {planSummary.peakForecastDemand.toFixed(0)}
                    </p>
                  </div>
                  <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3.5">
                    <p className="font-semibold text-slate-800">情景压力测试对比</p>
                    <p className="mt-1 font-mono text-sm font-semibold tabular-nums text-amber-700">
                      推演总量 {scenarioPlan.totalHorizonDemand.toFixed(0)} {dataset.unit}
                    </p>
                  </div>
                </div>
              </section>
            )}

            {/* Part 6 */}
            {showSec(6) && (
              <section className="space-y-2.5 pt-5">
                <h4 className="text-sm font-semibold text-slate-900">
                  06. AI 智能诊断结论与风险预警
                </h4>
                {aiDiagnosis ? (
                  <div className="space-y-2.5 rounded-lg border border-blue-100 bg-blue-50/40 p-4 text-slate-700">
                    <p>
                      <strong className="text-slate-900">核心结论：</strong>
                      {aiDiagnosis.executiveSummary}
                    </p>
                    <p>
                      <strong className="text-slate-900">四部门协同：</strong>
                      采购（{aiDiagnosis.actionPlan.procurement}）；库存（
                      {aiDiagnosis.actionPlan.inventory}）；生产（
                      {aiDiagnosis.actionPlan.production}）；物流（
                      {aiDiagnosis.actionPlan.logistics}）。
                    </p>
                    <p>
                      <strong className="text-rose-700">风险预警：</strong>
                      {aiDiagnosis.riskAlerts.join("；")}
                    </p>
                  </div>
                ) : (
                  <div className="flex items-center justify-between rounded-lg border border-dashed border-slate-200 bg-slate-50 px-4 py-3 text-slate-600">
                    <span>尚未生成当前标的的 AI 智能诊断结论，前往模块 10 一键诊断后将自动嵌入本节。</span>
                    <button
                      onClick={() => onNavigate("10")}
                      className="shrink-0 font-medium text-blue-600 hover:underline no-print"
                    >
                      前往模块 10 →
                    </button>
                  </div>
                )}
              </section>
            )}
          </div>
        </div>
      )}

      {/* Section C: 5-Stage Learning Path Checklist */}
      <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-5 no-print">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-base font-semibold text-slate-900">
              五层次实验学习主线与完成度追踪
            </h3>
            <p className="text-xs text-slate-500">勾选标记已完成模块，或点击快捷跳转回看</p>
          </div>
          <span className="font-mono text-sm font-semibold tabular-nums text-blue-700">
            已完成 {completedModules.length} / 11 ({progressPct}%)
          </span>
        </div>

        <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
          <div
            className="h-full bg-blue-600 transition-all duration-300"
            style={{ width: `${progressPct}%` }}
          />
        </div>

        <div className="divide-y divide-slate-100">
          {LEARNING_PATH.map((stage) => (
            <div key={stage.tier} className="py-3.5 space-y-2">
              <p className="text-xs font-semibold text-slate-700">{stage.tier}</p>
              <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2 lg:grid-cols-3">
                {stage.modules.map((mod) => {
                  const done = completedModules.includes(mod.id);
                  return (
                    <div
                      key={mod.id}
                      className={`flex items-start justify-between gap-3 rounded-lg border p-3 ${
                        done ? "border-teal-200 bg-teal-50/40" : "border-slate-200 bg-white"
                      }`}
                    >
                      <label className="flex cursor-pointer items-start gap-2.5">
                        <input
                          type="checkbox"
                          checked={done}
                          onChange={() => onToggleComplete(mod.id)}
                          className="mt-0.5 accent-teal-600"
                        />
                        <div>
                          <p className="text-xs font-semibold text-slate-900">{mod.title}</p>
                          <p className="mt-0.5 text-[11px] text-slate-500">{mod.goal}</p>
                        </div>
                      </label>
                      <button
                        onClick={() => onNavigate(mod.id)}
                        className="shrink-0 text-[11px] font-medium text-blue-600 hover:underline"
                      >
                        打开
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
