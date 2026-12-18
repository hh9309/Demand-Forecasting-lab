import React, { useEffect, useMemo, useState } from "react";
import { Menu, X } from "lucide-react";
import { CASE_STUDIES } from "./data/caseStudies";
import {
  AiDiagnosisResponse,
  CaseStudyDataset,
  DemandRecord,
  EnsembleWeights,
  MachineLearningParams,
  ModelForecastResult,
  ModuleId,
  ScenarioConfig,
  TimeSeriesParams,
} from "./types/forecasting";
import {
  applyScenarioSimulation,
  buildEnsembleModel,
  cleanOutliersInRecords,
  computeOptimalWeights,
  computeSupplyChainPlan,
  getFuturePeriods,
  runARIMA,
  runHoltLinear,
  runHoltWinters,
  runRandomForest,
  runSES,
  runSMA,
  runXGBoost,
} from "./utils/forecastEngine";
import { Module01AlgebraicModels } from "./components/modules/Module01AlgebraicModels";
import { Module02CaseLibrary } from "./components/modules/Module02CaseLibrary";
import { Module03DataManagement } from "./components/modules/Module03DataManagement";
import { Module04TrendSeasonality } from "./components/modules/Module04TrendSeasonality";
import { Module05TimeSeriesModels } from "./components/modules/Module05TimeSeriesModels";
import { Module06MachineLearning } from "./components/modules/Module06MachineLearning";
import { Module07ModelComparison } from "./components/modules/Module07ModelComparison";
import { Module08ErrorEvaluation } from "./components/modules/Module08ErrorEvaluation";
import { Module09ScenarioSensitivity } from "./components/modules/Module09ScenarioSensitivity";
import { Module10PythonAiDiagnosis } from "./components/modules/Module10PythonAiDiagnosis";
import { Module11GuideReportExport } from "./components/modules/Module11GuideReportExport";

interface NavItem {
  id: ModuleId;
  label: string;
}

interface NavTier {
  tierTitle: string;
  items: NavItem[];
}

const NAV_TIERS: NavTier[] = [
  {
    tierTitle: "第一层 · 理论与案例",
    items: [
      { id: "01", label: "01 需求预测代数模型" },
      { id: "02", label: "02 六大实战案例库" },
    ],
  },
  {
    tierTitle: "第二层 · 数据与特征",
    items: [
      { id: "03", label: "03 需求数据管理与可视化" },
      { id: "04", label: "04 趋势分析与季节性分解" },
    ],
  },
  {
    tierTitle: "第三层 · 模型与算法",
    items: [
      { id: "05", label: "05 时间序列预测" },
      { id: "06", label: "06 机器学习与智能预测" },
    ],
  },
  {
    tierTitle: "第四层 · 评价与模拟",
    items: [
      { id: "07", label: "07 多模型比较与组合预测" },
      { id: "08", label: "08 预测误差与模型评价" },
      { id: "09", label: "09 需求情景模拟与敏感性" },
    ],
  },
  {
    tierTitle: "第五层 · 计算与决策",
    items: [
      { id: "10", label: "10 Python求解与AI诊断" },
      { id: "11", label: "11 知识导引与报告导出" },
    ],
  },
];

export default function App() {
  const [activeModule, setActiveModule] = useState<ModuleId>("02");
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [showOverviewModal, setShowOverviewModal] = useState(false);

  const [activeCaseId, setActiveCaseId] = useState<string>(() => {
    return localStorage.getItem("sc_studio_case_id") || CASE_STUDIES[0].id;
  });

  const baseDataset = useMemo(
    () => CASE_STUDIES.find((c) => c.id === activeCaseId) ?? CASE_STUDIES[0],
    [activeCaseId]
  );

  const [customDataset, setCustomDataset] = useState<CaseStudyDataset | null>(null);
  const activeDataset = customDataset ?? baseDataset;

  const [records, setRecords] = useState<DemandRecord[]>(() => activeDataset.records);

  const [tsParams, setTsParams] = useState<TimeSeriesParams>({
    smaWindow: 4,
    sesAlpha: 0.35,
    holtAlpha: 0.35,
    holtBeta: 0.15,
    hwAlpha: 0.35,
    hwBeta: 0.15,
    hwGamma: 0.35,
    hwMode: "multiplicative",
    arimaP: 2,
    arimaD: 1,
    arimaQ: 1,
    horizon: 6,
    backtestSplit: 12,
  });

  const [mlParams, setMlParams] = useState<MachineLearningParams>({
    rfTrees: 20,
    rfMaxDepth: 4,
    xgbLearningRate: 0.15,
    xgbEstimators: 25,
    lagOrder: 3,
    includePriceFeature: true,
    includePromoFeature: true,
    includeHolidayFeature: true,
  });

  const [ensembleWeights, setEnsembleWeights] = useState<EnsembleWeights>({
    sma: 0.05,
    holtWinters: 0.35,
    arima: 0.2,
    randomForest: 0.15,
    xgboost: 0.25,
  });

  const [scenario, setScenario] = useState<ScenarioConfig>({
    promoBoostPct: 0,
    priceChangePct: 0,
    priceElasticity: -1.1,
    supplyShockPct: 0,
    shockStartOffset: 2,
    shockDuration: 2,
    peakSeasonAmplifier: 1.0,
    serviceLevelTarget: activeDataset.serviceLevel,
    leadTimePeriods: activeDataset.leadTimePeriods,
  });

  const [aiDiagnosis, setAiDiagnosis] = useState<AiDiagnosisResponse | null>(null);

  const [completedModules, setCompletedModules] = useState<ModuleId[]>(() => {
    try {
      const saved = localStorage.getItem("sc_studio_completed");
      return saved ? (JSON.parse(saved) as ModuleId[]) : ["01"];
    } catch {
      return ["01"];
    }
  });

  useEffect(() => {
    localStorage.setItem("sc_studio_case_id", activeCaseId);
  }, [activeCaseId]);

  useEffect(() => {
    localStorage.setItem("sc_studio_completed", JSON.stringify(completedModules));
  }, [completedModules]);

  const handleSelectCase = (caseId: string) => {
    const found = CASE_STUDIES.find((c) => c.id === caseId);
    if (!found) return;
    setCustomDataset(null);
    setActiveCaseId(caseId);
    setRecords(found.records);
    setAiDiagnosis(null);
    setScenario((prev) => ({
      ...prev,
      promoBoostPct: 0,
      priceChangePct: 0,
      supplyShockPct: 0,
      peakSeasonAmplifier: 1.0,
      serviceLevelTarget: found.serviceLevel,
      leadTimePeriods: found.leadTimePeriods,
    }));
  };

  const handleCleanOutliers = (method: "iqr-winsorize" | "moving-median" | "restore") => {
    setRecords((prev) => cleanOutliersInRecords(prev, method));
  };

  const handleImportRecords = (newRecords: DemandRecord[], customName?: string) => {
    const customDs: CaseStudyDataset = {
      ...baseDataset,
      id: "custom-csv",
      code: "CUSTOM",
      name: customName || "自定义导入需求序列",
      industry: "自定义导入",
      records: newRecords,
    };
    setCustomDataset(customDs);
    setRecords(newRecords);
    setAiDiagnosis(null);
  };

  // Compute all forecasting models reactively
  const actualValues = useMemo(() => records.map((r) => r.demand), [records]);
  const futurePeriods = useMemo(() => {
    const last = records[records.length - 1]?.period || "2026-12";
    return getFuturePeriods(last, tsParams.horizon);
  }, [records, tsParams.horizon]);

  const models = useMemo<Record<string, ModelForecastResult>>(() => {
    const sma = runSMA(actualValues, tsParams.smaWindow, tsParams.horizon, tsParams.backtestSplit);
    const ses = runSES(actualValues, tsParams.sesAlpha, tsParams.horizon, tsParams.backtestSplit);
    const holt = runHoltLinear(
      actualValues,
      tsParams.holtAlpha,
      tsParams.holtBeta,
      tsParams.horizon,
      tsParams.backtestSplit
    );
    const holtWinters = runHoltWinters(
      actualValues,
      activeDataset.seasonPeriod,
      tsParams.hwAlpha,
      tsParams.hwBeta,
      tsParams.hwGamma,
      tsParams.hwMode,
      tsParams.horizon,
      tsParams.backtestSplit
    );
    const arima = runARIMA(
      actualValues,
      tsParams.arimaP,
      tsParams.arimaD,
      tsParams.arimaQ,
      activeDataset.seasonPeriod,
      tsParams.horizon,
      tsParams.backtestSplit
    );
    const randomForest = runRandomForest(
      records,
      mlParams,
      tsParams.horizon,
      tsParams.backtestSplit
    );
    const xgboost = runXGBoost(
      records,
      mlParams,
      tsParams.horizon,
      tsParams.backtestSplit
    );

    return { sma, ses, holt, holtWinters, arima, randomForest, xgboost };
  }, [actualValues, records, activeDataset.seasonPeriod, tsParams, mlParams]);

  const ensembleResult = useMemo(
    () => buildEnsembleModel(models, ensembleWeights, actualValues, tsParams.backtestSplit),
    [models, ensembleWeights, actualValues, tsParams.backtestSplit]
  );

  const baselinePlan = useMemo(
    () =>
      computeSupplyChainPlan(
        ensembleResult.forecast,
        ensembleResult.metrics.rmse,
        activeDataset
      ),
    [ensembleResult, activeDataset]
  );

  const scenarioForecast = useMemo(
    () => applyScenarioSimulation(ensembleResult.forecast, futurePeriods, scenario),
    [ensembleResult.forecast, futurePeriods, scenario]
  );

  const scenarioPlan = useMemo(
    () =>
      computeSupplyChainPlan(
        scenarioForecast,
        ensembleResult.metrics.rmse,
        activeDataset,
        scenario.leadTimePeriods,
        scenario.serviceLevelTarget
      ),
    [scenarioForecast, ensembleResult.metrics.rmse, activeDataset, scenario]
  );

  const handleAutoOptimizeWeights = () => {
    setEnsembleWeights(computeOptimalWeights(models));
  };

  const handleToggleComplete = (id: ModuleId) => {
    setCompletedModules((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const navigateTo = (id: ModuleId) => {
    setActiveModule(id);
    setMobileMenuOpen(false);
    setCompletedModules((prev) => (prev.includes(id) ? prev : [...prev, id]));
  };

  const activeNavMeta = useMemo(() => {
    for (const tier of NAV_TIERS) {
      const found = tier.items.find((i) => i.id === activeModule);
      if (found) return { tierTitle: tier.tierTitle, itemLabel: found.label };
    }
    return { tierTitle: "", itemLabel: "" };
  }, [activeModule]);

  return (
    <div className="flex min-h-screen bg-[#F7F9FB] text-slate-900">
      {/* Left Sidebar Navigation (Desktop Fixed + Mobile Drawer) */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-40 bg-slate-900/30 lg:hidden"
          onClick={() => setMobileMenuOpen(false)}
        />
      )}

      <aside
        className={`fixed inset-y-0 left-0 z-50 flex w-[264px] shrink-0 flex-col border-r border-slate-200 bg-white transition-transform duration-200 lg:static lg:translate-x-0 ${
          mobileMenuOpen ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <div className="min-w-0">
            <h1 className="truncate text-sm font-bold tracking-tight text-slate-900">
              Demand Forecasting Studio
            </h1>
            <p className="mt-0.5 truncate text-[11px] text-slate-500">
              供应链需求预测智能决策实验室
            </p>
          </div>
          <button
            onClick={() => setMobileMenuOpen(false)}
            className="rounded-md p-1 text-slate-500 hover:bg-slate-100 lg:hidden"
            aria-label="关闭导航"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-5">
          {NAV_TIERS.map((tier) => (
            <div key={tier.tierTitle}>
              <p className="mb-1.5 px-2.5 text-[11px] font-semibold text-slate-400">
                {tier.tierTitle}
              </p>
              <div className="space-y-0.5">
                {tier.items.map((item) => {
                  const isActive = activeModule === item.id;
                  return (
                    <button
                      key={item.id}
                      onClick={() => navigateTo(item.id)}
                      className={`flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left text-[13px] transition-colors ${
                        isActive
                          ? "bg-blue-50 text-blue-700 font-semibold"
                          : "text-slate-600 hover:bg-slate-50 hover:text-slate-900"
                      }`}
                    >
                      <span className="truncate">{item.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        <div className="border-t border-slate-200 p-4 space-y-2.5">
          <div className="text-[11px] text-slate-500">
            <span>学习进度：</span>
            <span className="font-mono font-semibold tabular-nums text-slate-800">
              {completedModules.length} / 11 模块
            </span>
          </div>
          <button
            onClick={() => setShowOverviewModal(true)}
            className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100"
          >
            平台定位与核心主线说明
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Clean Workspace Top Bar */}
        <header className="sticky top-0 z-30 flex items-center justify-between gap-4 border-b border-slate-200 bg-white/95 px-4 py-3 backdrop-blur-xs lg:px-8">
          <div className="flex min-w-0 items-center gap-3">
            <button
              onClick={() => setMobileMenuOpen(true)}
              className="rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-50 lg:hidden"
              aria-label="打开导航菜单"
            >
              <Menu className="h-4 w-4" />
            </button>

            <div className="min-w-0 text-xs text-slate-500">
              <span className="hidden sm:inline">{activeNavMeta.tierTitle}</span>
              <span className="mx-1.5 hidden sm:inline">/</span>
              <span className="font-semibold text-slate-900 truncate">
                {activeNavMeta.itemLabel}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <div className="hidden md:flex items-center gap-2 text-xs">
              <span className="text-slate-400">当前案例</span>
              <select
                value={customDataset ? "custom" : activeCaseId}
                onChange={(e) => {
                  if (e.target.value !== "custom") handleSelectCase(e.target.value);
                }}
                className="max-w-[230px] truncate rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-800 focus:border-blue-500 focus:outline-none"
              >
                {CASE_STUDIES.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.code} · {c.industry}（{c.skuName}）
                  </option>
                ))}
                {customDataset && <option value="custom">CUSTOM · 自定义导入数据</option>}
              </select>
            </div>

            <button
              onClick={() => navigateTo(activeModule === "10" ? "11" : "10")}
              className="whitespace-nowrap shrink-0 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-medium text-white transition-colors hover:bg-slate-800"
            >
              {activeModule === "10" ? "导出决策报告" : "AI 智能诊断"}
            </button>
          </div>
        </header>

        {/* Active Module Viewport */}
        <main className="mx-auto w-full max-w-[1280px] flex-1 px-4 py-6 lg:px-8 lg:py-8">
          {activeModule === "01" && <Module01AlgebraicModels onNavigate={navigateTo} />}

          {activeModule === "02" && (
            <Module02CaseLibrary
              cases={CASE_STUDIES}
              activeCaseId={activeDataset.id}
              onSelectCase={handleSelectCase}
              onNavigate={navigateTo}
            />
          )}

          {activeModule === "03" && (
            <Module03DataManagement
              dataset={activeDataset}
              records={records}
              onCleanOutliers={handleCleanOutliers}
              onImportRecords={handleImportRecords}
              onNavigate={navigateTo}
            />
          )}

          {activeModule === "04" && (
            <Module04TrendSeasonality
              dataset={activeDataset}
              records={records}
              onNavigate={navigateTo}
            />
          )}

          {activeModule === "05" && (
            <Module05TimeSeriesModels
              dataset={activeDataset}
              records={records}
              futurePeriods={futurePeriods}
              tsParams={tsParams}
              onUpdateParams={setTsParams}
              models={models}
              onNavigate={navigateTo}
            />
          )}

          {activeModule === "06" && (
            <Module06MachineLearning
              dataset={activeDataset}
              records={records}
              futurePeriods={futurePeriods}
              horizon={tsParams.horizon}
              mlParams={mlParams}
              onUpdateMlParams={setMlParams}
              rfResult={models.randomForest}
              xgbResult={models.xgboost}
              onNavigate={navigateTo}
            />
          )}

          {activeModule === "07" && (
            <Module07ModelComparison
              dataset={activeDataset}
              records={records}
              futurePeriods={futurePeriods}
              models={models}
              ensembleResult={ensembleResult}
              weights={ensembleWeights}
              onUpdateWeights={setEnsembleWeights}
              onAutoOptimizeWeights={handleAutoOptimizeWeights}
              onNavigate={navigateTo}
            />
          )}

          {activeModule === "08" && (
            <Module08ErrorEvaluation
              dataset={activeDataset}
              records={records}
              models={models}
              ensembleResult={ensembleResult}
              tsParams={tsParams}
              onUpdateParams={setTsParams}
              onNavigate={navigateTo}
            />
          )}

          {activeModule === "09" && (
            <Module09ScenarioSensitivity
              dataset={activeDataset}
              records={records}
              futurePeriods={futurePeriods}
              baselineModel={ensembleResult}
              scenario={scenario}
              onUpdateScenario={setScenario}
              baselinePlan={baselinePlan}
              scenarioPlan={scenarioPlan}
              onNavigate={navigateTo}
            />
          )}

          {activeModule === "10" && (
            <Module10PythonAiDiagnosis
              dataset={activeDataset}
              records={records}
              futurePeriods={futurePeriods}
              tsParams={tsParams}
              mlParams={mlParams}
              models={models}
              ensembleResult={ensembleResult}
              planSummary={baselinePlan}
              aiDiagnosis={aiDiagnosis}
              onSaveDiagnosis={setAiDiagnosis}
              onNavigate={navigateTo}
            />
          )}

          {activeModule === "11" && (
            <Module11GuideReportExport
              dataset={activeDataset}
              records={records}
              futurePeriods={futurePeriods}
              models={models}
              ensembleResult={ensembleResult}
              planSummary={baselinePlan}
              scenario={scenario}
              scenarioPlan={scenarioPlan}
              aiDiagnosis={aiDiagnosis}
              completedModules={completedModules}
              onToggleComplete={handleToggleComplete}
              onSelectCase={handleSelectCase}
              onNavigate={navigateTo}
            />
          )}
        </main>
      </div>

      {/* Platform Introduction & Knowledge Line Modal */}
      {showOverviewModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4"
          onClick={() => setShowOverviewModal(false)}
        >
          <div
            className="max-h-[85vh] w-full max-w-2xl overflow-y-auto rounded-xl border border-slate-200 bg-white p-6 shadow-xl space-y-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between border-b border-slate-100 pb-4">
              <div>
                <h2 className="text-lg font-semibold text-slate-900">
                  Supply Chain Demand Forecasting Studio
                </h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  供应链需求预测交互式实验与智能决策平台 · 平台定位与学习主线
                </p>
              </div>
              <button
                onClick={() => setShowOverviewModal(false)}
                className="rounded-md p-1 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <p className="text-xs leading-relaxed text-slate-600">
              供应链需求预测是现代供应链管理的重要基础，也是连接市场需求、采购计划、库存控制与生产决策的关键环节。本平台围绕 11 个功能模块构建交互式实验环境，将统计学、时间序列分析、机器学习和供应链管理有机结合，完成从传统历史数据统计分析向面向未来的智能需求感知与协同决策的升级。
            </p>

            <div className="space-y-2">
              <p className="text-xs font-semibold text-slate-800">核心学习主线</p>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-5 text-center text-[11px]">
                {[
                  "1. 需求数据采集与分析",
                  "2. 趋势识别与季节分解",
                  "3. 统计预测与机器学习",
                  "4. 模型评价与情景模拟",
                  "5. AI诊断与协同计划",
                ].map((step) => (
                  <div
                    key={step}
                    className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-2.5 font-medium text-slate-700"
                  >
                    {step}
                  </div>
                ))}
              </div>
            </div>

            <div className="flex justify-end border-t border-slate-100 pt-4">
              <button
                onClick={() => setShowOverviewModal(false)}
                className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800"
              >
                返回实验室
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
