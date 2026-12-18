import React, { useEffect, useMemo, useState } from "react";
import { Check, Eye, EyeOff, Loader2, Settings, X } from "lucide-react";
import {
  AiDiagnosisResponse,
  CaseStudyDataset,
  DemandRecord,
  MachineLearningParams,
  ModelForecastResult,
  ModuleId,
  SupplyChainPlanSummary,
  TimeSeriesParams,
} from "../../types/forecasting";
import {
  computeDescriptiveStats,
  computeSupplyChainPlan,
  generatePythonForecastCode,
  getFuturePeriods,
} from "../../utils/forecastEngine";
import {
  LLM_MODELS,
  LlmModelId,
  getLlmModel,
  readApiKey,
  readSavedModelId,
  requestSupplyChainAnswer,
  requestSupplyChainDiagnosis,
  saveApiKey,
  saveModelId,
} from "../../utils/llmClient";
import { PythonRuntimeLabel, runPythonInProject } from "../../utils/pythonRunner";

interface Module10Props {
  dataset: CaseStudyDataset;
  records: DemandRecord[];
  futurePeriods: string[];
  tsParams: TimeSeriesParams;
  mlParams: MachineLearningParams;
  models: Record<string, ModelForecastResult>;
  ensembleResult: ModelForecastResult;
  planSummary: SupplyChainPlanSummary;
  aiDiagnosis: AiDiagnosisResponse | null;
  onSaveDiagnosis: (diag: AiDiagnosisResponse) => void;
  onNavigate: (id: ModuleId) => void;
}

interface RunOutputState {
  ok: boolean;
  horizon: number | null;
  stdout: string;
  stderr: string;
  figure: string | null;
  durationMs: number;
  error: string | null;
  runtime: PythonRuntimeLabel;
  results: Array<{
    name: string;
    mae: number;
    rmse: number;
    mape: number;
    forecast: number[];
  }>;
  plan: SupplyChainPlanSummary | null;
}

interface PythonResultPayload {
  horizon: number;
  primary: string;
  metrics: Record<string, { mae: number; rmse: number; mape: number }>;
  forecasts: Record<string, { last_fitted: number; forecast: number[] }>;
  safety_stock: number;
  reorder_point: number;
}

const RESULT_MARKER = "__FORECAST_RESULT__";

function parsePythonResult(stdout: string): PythonResultPayload | null {
  const markerLine = stdout
    .split("\n")
    .filter((line) => line.startsWith(RESULT_MARKER))
    .pop();
  if (!markerLine) return null;
  try {
    return JSON.parse(markerLine.slice(RESULT_MARKER.length)) as PythonResultPayload;
  } catch {
    return null;
  }
}

export const Module10PythonAiDiagnosis: React.FC<Module10Props> = ({
  dataset,
  records,
  futurePeriods,
  tsParams,
  mlParams,
  models,
  ensembleResult,
  planSummary,
  aiDiagnosis,
  onSaveDiagnosis,
  onNavigate,
}) => {
  const [selectedCodeModel, setSelectedCodeModel] = useState("Holt-Winters + SARIMA + RF");
  const generatedCode = useMemo(
    () =>
      generatePythonForecastCode(
        dataset,
        records,
        tsParams,
        mlParams,
        selectedCodeModel
      ),
    [dataset, records, tsParams, mlParams, selectedCodeModel]
  );

  const [editableCode, setEditableCode] = useState<string>(generatedCode);
  const [isDirty, setIsDirty] = useState<boolean>(false);
  const [runOutput, setRunOutput] = useState<RunOutputState | null>(null);
  const [outputTab, setOutputTab] = useState<"chart" | "table" | "console">("chart");
  const [copied, setCopied] = useState(false);
  const [running, setRunning] = useState(false);
  const [runStatus, setRunStatus] = useState<string | null>(null);

  useEffect(() => {
    if (!isDirty) {
      setEditableCode(generatedCode);
    }
  }, [generatedCode, isDirty]);

  const [customPrompt, setCustomPrompt] = useState("");
  const [loadingDiag, setLoadingDiag] = useState(false);
  const [diagError, setDiagError] = useState<string | null>(null);

  const initialModelId = readSavedModelId() ?? "deepseek-v4-pro";
  const [showModelDialog, setShowModelDialog] = useState(false);
  const [confirmedModel, setConfirmedModel] = useState<LlmModelId>(initialModelId);
  const [draftModel, setDraftModel] = useState<LlmModelId>(initialModelId);
  const [draftApiKey, setDraftApiKey] = useState<string>(() => readApiKey(initialModelId));
  const [showDraftKey, setShowDraftKey] = useState(false);
  const [activeApiKey, setActiveApiKey] = useState<string>(() => readApiKey(initialModelId));

  const [chatQuestion, setChatQuestion] = useState("");
  const [chatLoading, setChatLoading] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);
  const [chatHistory, setChatHistory] = useState<
    Array<{ role: "user" | "assistant"; text: string }>
  >([]);

  const stats = useMemo(() => computeDescriptiveStats(records), [records]);

  const handleCopyCode = async () => {
    try {
      await navigator.clipboard.writeText(editableCode);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  const handleDownloadPy = () => {
    const blob = new Blob([editableCode], { type: "text/x-python;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `forecast_${dataset.code.toLowerCase()}.py`;
    a.click();
    URL.revokeObjectURL(url);
  };

// 项目内真实执行：本地服务托管时交给本地 Python 解释器，静态托管时自动切换到浏览器内 Python
  const handleRunCode = async () => {
    setRunning(true);
    setRunStatus("正在准备 Python 运行环境...");
    try {
      const data = await runPythonInProject(editableCode, setRunStatus);

      const payload = parsePythonResult(data.stdout);
      let results: RunOutputState["results"] = [];
      let plan: SupplyChainPlanSummary | null = null;
      let parseError: string | null = null;

      if (payload) {
        results = Object.entries(payload.metrics).map(([name, m]) => ({
          name,
          mae: m.mae,
          rmse: m.rmse,
          mape: m.mape,
          forecast: payload.forecasts[name]?.forecast ?? [],
        }));
        const primaryForecast =
          payload.forecasts[payload.primary]?.forecast ??
          Object.values(payload.forecasts)[0]?.forecast ??
          [];
        if (primaryForecast.length > 0 && Number.isFinite(payload.metrics[payload.primary]?.rmse)) {
          const basePlan = computeSupplyChainPlan(
            primaryForecast,
            payload.metrics[payload.primary].rmse,
            dataset
          );
          plan = {
            ...basePlan,
            safetyStock: payload.safety_stock,
            reorderPoint: payload.reorder_point,
          };
        }
      } else if (data.ok) {
        parseError = `脚本输出中未找到 ${RESULT_MARKER} 结果标记，图与表数据不可用（代码末段的结果输出可能被删除）。`;
      }

      setRunOutput({
        ok: data.ok,
        horizon: payload?.horizon ?? null,
        stdout: data.stdout,
        stderr: data.stderr,
        figure: data.figure,
        durationMs: data.durationMs,
        error: data.error ?? parseError,
        runtime: data.runtime,
        results,
        plan,
      });
      setOutputTab(data.error ? "console" : "chart");
    } catch (err: unknown) {
      setRunOutput({
        ok: false,
        horizon: null,
        stdout: "",
        stderr: "",
        figure: null,
        durationMs: 0,
        error: (err as Error).message || "Python 执行失败",
        runtime: "浏览器内 Python",
        results: [],
        plan: null,
      });
      setOutputTab("console");
    } finally {
      setRunning(false);
      setRunStatus(null);
    }
  };

  // 未配置 API-Key 时禁止调用，并自动打开大模型设置
  const ensureApiKey = (): string | null => {
    if (activeApiKey.trim()) return activeApiKey;
    setDiagError("尚未配置 API-Key，请先在“大模型设置”中填写后再调用。");
    setDraftModel(confirmedModel);
    setDraftApiKey("");
    setShowDraftKey(false);
    setShowModelDialog(true);
    return null;
  };

  const handleRunAiDiagnosis = async () => {
    setDiagError(null);
    const apiKey = ensureApiKey();
    if (!apiKey) return;
    setLoadingDiag(true);
    try {
      const modelList = [
        models.sma,
        models.holtWinters,
        models.arima,
        models.randomForest,
        models.xgboost,
        ensembleResult,
      ];
      const bestSingle = [...modelList].sort((a, b) => a.metrics.rmse - b.metrics.rmse)[0];

      const diagnosis = await requestSupplyChainDiagnosis(confirmedModel, apiKey, {
        datasetName: dataset.name,
        industry: dataset.industry,
        unit: dataset.unit,
        horizon: tsParams.horizon,
        summaryStats: {
          count: stats.count,
          mean: stats.mean,
          std: stats.std,
          cv: stats.cv,
          min: stats.min,
          max: stats.max,
          trendSlope: stats.trendSlope,
          seasonalityStrength: stats.seasonalityStrength,
        },
        modelComparison: modelList.map((m) => ({
          name: m.modelName,
          mae: m.metrics.mae,
          rmse: m.metrics.rmse,
          mape: m.metrics.mape,
          bias: m.metrics.bias,
          trackingSignal: m.metrics.trackingSignal,
        })),
        bestModel: bestSingle.modelName,
        forecastValues: futurePeriods.map((p, i) => ({
          period: p,
          value: ensembleResult.forecast[i],
        })),
        supplyChainContext: {
          leadTimePeriods: dataset.leadTimePeriods,
          serviceLevel: dataset.serviceLevel,
          safetyStock: planSummary.safetyStock,
          reorderPoint: planSummary.reorderPoint,
          recommendedOrderQty: planSummary.recommendedFirstOrder,
        },
        customPrompt: customPrompt.trim() || undefined,
      });
      onSaveDiagnosis(diagnosis);
    } catch (err: unknown) {
      setDiagError((err as Error).message || "AI 智能诊断调用失败");
    } finally {
      setLoadingDiag(false);
    }
  };

  const handleAskFollowUp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!chatQuestion.trim()) return;
    const apiKey = ensureApiKey();
    if (!apiKey) return;
    const q = chatQuestion.trim();
    setChatQuestion("");
    setChatError(null);
    setChatHistory((prev) => [...prev, { role: "user", text: q }]);
    setChatLoading(true);
    try {
      const contextSummary = `案例:${dataset.name}, 均值:${stats.mean.toFixed(1)}${dataset.unit}, CV:${(stats.cv * 100).toFixed(1)}%, 组合RMSE:${ensembleResult.metrics.rmse.toFixed(1)}, 组合MAPE:${ensembleResult.metrics.mape.toFixed(2)}%, 安全库存:${planSummary.safetyStock.toFixed(1)}, 再订货点:${planSummary.reorderPoint.toFixed(1)}`;
      const answer = await requestSupplyChainAnswer(confirmedModel, apiKey, q, contextSummary);
      setChatHistory((prev) => [...prev, { role: "assistant", text: answer }]);
    } catch (err: unknown) {
      setChatError((err as Error).message || "AI 顾问响应失败");
    } finally {
      setChatLoading(false);
    }
  };

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-col gap-4 border-b border-slate-200 pb-6 md:flex-row md:items-end md:justify-between">
        <div>
          <p className="text-xs font-medium text-slate-500">第五层：计算与决策 · 模块 10</p>
          <h2 className="mt-1 text-2xl font-semibold tracking-tight text-slate-900">
            Python 预测求解与 AI 智能诊断中心
          </h2>
          <p className="mt-1.5 max-w-3xl text-sm leading-relaxed text-slate-600">
            支持项目内直接运行求解并输出可视化图表与数据表，亦可一键复制完整 Python 脚本至本地环境独立执行；右侧接入大模型进行供应链协同诊断。
          </p>
        </div>
        <button
          onClick={() => onNavigate("11")}
          className="shrink-0 whitespace-nowrap rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-700"
        >
          导出决策报告 →
        </button>
      </div>

      {/* Main Split: Left Python Runner & Output Window / Right AI Diagnosis */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        {/* Python Code & Output Window */}
        <div className="flex flex-col space-y-5 xl:col-span-6">
          <div className="flex flex-col rounded-xl border border-slate-200 bg-white overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-5 py-3.5">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">Python 预测求解代码工作台</h3>
                <p className="text-xs text-slate-500">
                  含完整 {records.length} 期数据 · 英文图表标注 · 支持项目内外直接运行
                </p>
              </div>
              <div className="flex items-center gap-2">
                {isDirty && (
                  <button
                    onClick={() => {
                      setIsDirty(false);
                      setEditableCode(generatedCode);
                    }}
                    className="text-xs font-medium text-blue-600 hover:underline"
                  >
                    还原同步代码
                  </button>
                )}
                <select
                  value={selectedCodeModel}
                  onChange={(e) => {
                    setSelectedCodeModel(e.target.value);
                    setIsDirty(false);
                  }}
                  className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs text-slate-700"
                >
                  <option value="Holt-Winters + SARIMA + RF">全流程融合脚本</option>
                  <option value="Holt-Winters">仅 Holt-Winters</option>
                  <option value="XGBoost + RF">机器学习特征脚本</option>
                </select>
              </div>
            </div>

            <div className="bg-slate-900 p-3">
              <textarea
                value={editableCode}
                onChange={(e) => {
                  setEditableCode(e.target.value);
                  setIsDirty(true);
                }}
                spellCheck={false}
                rows={15}
                className="w-full resize-y bg-transparent font-mono text-[11px] leading-relaxed text-slate-200 focus:outline-none"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 bg-slate-50 px-5 py-3">
              <div className="flex items-center gap-2">
                <button
                  onClick={handleCopyCode}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
                >
                  {copied ? "已复制（可直接外置运行）" : "复制代码"}
                </button>
                <button
                  onClick={handleDownloadPy}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
                >
                  下载 .py
                </button>
              </div>
              <button
                onClick={handleRunCode}
                disabled={running}
                className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-1.5 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-60"
              >
                {running && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                {running ? "正在执行..." : "运行代码"}
              </button>
            </div>
            {runStatus && (
              <p className="border-t border-slate-200 bg-blue-50/60 px-5 py-2 text-[11px] text-blue-700">
                {runStatus}
              </p>
            )}
          </div>

          {/* Dedicated Output Window (Figure + Table + Console) */}
          <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50/70 px-5 py-3">
              <div>
                <h4 className="text-sm font-semibold text-slate-900">代码运行输出窗口</h4>
                <p className="text-[11px] text-slate-500">
                  {runOutput
                    ? runOutput.ok
                      ? `已完成求解 · 预测视野 ${runOutput.horizon ?? "-"} 期 · 用时 ${(
                          runOutput.durationMs / 1000
                        ).toFixed(2)}s · ${runOutput.runtime} 真实执行`
                      : "执行失败，请在“终端 Console”页查看错误信息"
                    : "点击上方“运行代码”按钮，在此查看图、表及控制台结果"}
                </p>
              </div>
              <div className="flex gap-1 rounded-lg bg-slate-200/70 p-0.5 text-xs">
                {(
                  [
                    { id: "chart", label: "图 Output" },
                    { id: "table", label: "表 Metrics" },
                    { id: "console", label: "终端 Console" },
                  ] as const
                ).map((t) => (
                  <button
                    key={t.id}
                    onClick={() => setOutputTab(t.id)}
                    className={`rounded-md px-2.5 py-1 font-medium transition-colors ${
                      outputTab === t.id
                        ? "bg-white text-slate-900 shadow-xs"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
            </div>

            {!runOutput ? (
              <div className="p-8 text-center text-xs text-slate-500">
                点击“运行代码”即可在项目内执行预测计算，并同步渲染英文标题图、评价指标表与安全库存输出。
              </div>
            ) : (
              <div className="p-5 space-y-4">
                {outputTab === "chart" && (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-slate-900">
                        Figure 1: Supply Chain Demand Forecast Comparison
                      </span>
                      <span className="font-mono text-[11px] text-slate-500">
                        matplotlib 渲染 · X: Period Index · Y: Demand Volume
                      </span>
                    </div>
                    {runOutput.figure ? (
                      <img
                        src={runOutput.figure}
                        alt="Supply Chain Demand Forecast Comparison"
                        className="w-full rounded-lg border border-slate-200 bg-white"
                      />
                    ) : (
                      <div className="rounded-lg border border-dashed border-slate-200 bg-slate-50 p-6 text-center text-xs text-slate-500">
                        本次执行未生成图形输出（脚本需保留 plt.show() 才能渲染图表），可在“终端 Console”查看运行日志。
                      </div>
                    )}
                  </div>
                )}

                {outputTab === "table" && (
                  <div className="space-y-4 text-xs">
                    <div className="overflow-x-auto rounded-lg border border-slate-200">
                      <table className="w-full text-left">
                        <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                          <tr>
                            <th className="px-3 py-2 font-medium">Model</th>
                            <th className="px-3 py-2 font-medium text-right">MAE</th>
                            <th className="px-3 py-2 font-medium text-right">RMSE</th>
                            <th className="px-3 py-2 font-medium text-right">MAPE</th>
                            <th className="px-3 py-2 font-medium text-right">F+1</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {runOutput.results.map((r) => (
                            <tr key={r.name}>
                              <td className="px-3 py-2 font-medium text-slate-800">{r.name}</td>
                              <td className="px-3 py-2 text-right font-mono tabular-nums">
                                {r.mae.toFixed(2)}
                              </td>
                              <td className="px-3 py-2 text-right font-mono tabular-nums">
                                {r.rmse.toFixed(2)}
                              </td>
                              <td className="px-3 py-2 text-right font-mono tabular-nums text-blue-700">
                                {Number.isFinite(r.mape) ? `${r.mape.toFixed(2)}%` : "—"}
                              </td>
                              <td className="px-3 py-2 text-right font-mono tabular-nums">
                                {r.forecast[0]?.toFixed(1) ?? "—"}
                              </td>
                            </tr>
                          ))}
                          {runOutput.results.length === 0 && (
                            <tr>
                              <td colSpan={5} className="px-3 py-6 text-center text-slate-500">
                                暂无指标输出，请查看“终端 Console”排查脚本执行情况。
                              </td>
                            </tr>
                          )}
                        </tbody>
                      </table>
                    </div>

                    <div className="grid grid-cols-3 gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3">
                      <div>
                        <span className="text-slate-500">Safety Stock (SS)</span>
                        <p className="mt-0.5 font-mono font-semibold tabular-nums text-teal-700">
                          {runOutput.plan ? runOutput.plan.safetyStock.toFixed(1) : "—"}
                        </p>
                      </div>
                      <div>
                        <span className="text-slate-500">Reorder Point (ROP)</span>
                        <p className="mt-0.5 font-mono font-semibold tabular-nums text-blue-700">
                          {runOutput.plan ? runOutput.plan.reorderPoint.toFixed(1) : "—"}
                        </p>
                      </div>
                      <div>
                        <span className="text-slate-500">EOQ</span>
                        <p className="mt-0.5 font-mono font-semibold tabular-nums text-slate-900">
                          {runOutput.plan ? runOutput.plan.eoq.toFixed(1) : "—"}
                        </p>
                      </div>
                    </div>
                  </div>
                )}

                {outputTab === "console" && (
                  <div className="space-y-3">
                    {runOutput.error && (
                      <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-700">
                        {runOutput.error}
                      </div>
                    )}
                    <pre className="max-h-72 overflow-auto rounded-lg border border-slate-200 bg-slate-900 p-3.5 font-mono text-[11px] leading-relaxed text-emerald-300">
                      {runOutput.stdout.trim() || "（无标准输出）"}
                    </pre>
                    {!runOutput.ok && runOutput.stderr.trim() && (
                      <>
                        <p className="text-[11px] font-semibold text-rose-700">标准错误 (stderr)</p>
                        <pre className="max-h-56 overflow-auto rounded-lg border border-rose-200 bg-rose-950/95 p-3.5 font-mono text-[11px] leading-relaxed text-rose-200">
                          {runOutput.stderr}
                        </pre>
                      </>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* AI Intelligent Diagnosis Panel */}
        <div className="flex flex-col space-y-5 rounded-xl border border-slate-200 bg-white p-6 xl:col-span-6">
          <div className="flex flex-col gap-3 border-b border-slate-100 pb-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h3 className="text-base font-semibold text-slate-900">
                AI 供应链智能诊断与计划建议
              </h3>
              <p className="text-xs text-slate-500">
                当前模型：{getLlmModel(confirmedModel).name} ·{" "}
                {activeApiKey.trim() ? "浏览器直连调用" : "未配置 API-Key（禁止调用）"}
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                onClick={handleRunAiDiagnosis}
                disabled={loadingDiag}
                className="whitespace-nowrap rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-blue-700 disabled:opacity-60"
              >
                {loadingDiag ? "正在智能诊断..." : aiDiagnosis ? "重新生成 AI 诊断" : "生成 AI 智能诊断"}
              </button>
              <button
                onClick={() => {
                  setDraftModel(confirmedModel);
                  setDraftApiKey(readApiKey(confirmedModel));
                  setShowDraftKey(false);
                  setShowModelDialog(true);
                }}
                title="设置大模型"
                aria-label="设置大模型"
                className="rounded-lg border border-slate-200 bg-slate-50 p-2 text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900"
              >
                <Settings className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div className="flex flex-col gap-2 sm:flex-row">
            <input
              type="text"
              value={customPrompt}
              onChange={(e) => setCustomPrompt(e.target.value)}
              placeholder="可选：输入您特别关注的业务问题（例如：下季度促销备货策略或安全库存调整建议）"
              className="flex-1 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-800 focus:border-blue-500 focus:bg-white focus:outline-none"
            />
          </div>

          {diagError && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-700">
              {diagError}
            </div>
          )}

          {loadingDiag && (
            <div className="space-y-3 py-6">
              <div className="h-4 w-3/4 animate-pulse rounded bg-slate-100" />
              <div className="h-4 w-full animate-pulse rounded bg-slate-100" />
              <div className="h-4 w-5/6 animate-pulse rounded bg-slate-100" />
            </div>
          )}

          {!loadingDiag && !aiDiagnosis && !diagError && (
            <div className="rounded-lg border border-dashed border-slate-200 bg-slate-50/70 p-8 text-center">
              <p className="text-sm font-medium text-slate-700">
                尚未生成当前数据集的 AI 智能诊断报告
              </p>
              <p className="mt-1 text-xs text-slate-500">
                点击右上角“生成 AI 智能诊断”，即可获取需求特征归因、模型优选解释与四部门协同行动方案。
              </p>
            </div>
          )}

          {!loadingDiag && aiDiagnosis && (
            <div className="space-y-5 text-xs leading-relaxed">
              <div className="rounded-lg border border-blue-100 bg-blue-50/50 p-4">
                <p className="font-semibold text-blue-900">核心诊断结论</p>
                <p className="mt-1.5 text-slate-700">{aiDiagnosis.executiveSummary}</p>
              </div>

              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <div className="rounded-lg border border-slate-200 p-4">
                  <p className="font-semibold text-slate-900">需求形态与波动归因</p>
                  <p className="mt-1.5 text-slate-600">{aiDiagnosis.patternDiagnosis}</p>
                </div>
                <div className="rounded-lg border border-slate-200 p-4">
                  <p className="font-semibold text-slate-900">模型误差与选型依据</p>
                  <p className="mt-1.5 text-slate-600">{aiDiagnosis.modelRationale}</p>
                </div>
              </div>

              <div>
                <p className="mb-2.5 font-semibold text-slate-900">供应链四部门协同计划建议</p>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {[
                    { title: "采购计划 (Procurement)", text: aiDiagnosis.actionPlan.procurement },
                    { title: "库存控制 (Inventory)", text: aiDiagnosis.actionPlan.inventory },
                    { title: "生产排程 (Production)", text: aiDiagnosis.actionPlan.production },
                    { title: "物流仓储 (Logistics)", text: aiDiagnosis.actionPlan.logistics },
                  ].map((dept) => (
                    <div key={dept.title} className="rounded-lg border border-slate-200 bg-slate-50/60 p-3.5">
                      <p className="font-semibold text-slate-800">{dept.title}</p>
                      <p className="mt-1 text-slate-600">{dept.text}</p>
                    </div>
                  ))}
                </div>
              </div>

              {aiDiagnosis.riskAlerts.length > 0 && (
                <div className="border-t border-slate-100 pt-3">
                  <p className="font-semibold text-rose-700">风险预警与偏差提示</p>
                  <ul className="mt-1.5 list-disc space-y-1 pl-4 text-slate-600">
                    {aiDiagnosis.riskAlerts.map((alert, idx) => (
                      <li key={idx}>{alert}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}

          {/* Standalone LLM Q&A Dialog (kept outside Model Settings modal) */}
          <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/80 pb-2.5">
              <div>
                <p className="text-xs font-semibold text-slate-900">大模型回答问题对话框</p>
                <p className="text-[11px] text-slate-500">
                  围绕当前预测误差、季节分解或库存缓冲直接提问，由已确认大模型在浏览器内直连作答
                </p>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-[11px] font-medium text-slate-600">
                  当前模型：{getLlmModel(confirmedModel).name}
                </span>
                {chatHistory.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setChatHistory([]);
                      setChatError(null);
                    }}
                    className="rounded border border-slate-200 bg-white px-2 py-0.5 text-[11px] text-slate-600 hover:bg-slate-100"
                  >
                    清空对话
                  </button>
                )}
              </div>
            </div>

            <div className="max-h-56 min-h-[112px] space-y-2.5 overflow-y-auto rounded-lg border border-slate-200 bg-white p-3.5 text-xs">
              {chatHistory.length === 0 ? (
                <p className="text-slate-400">
                  请在下方输入供应链需求预测相关问题（例如：为什么 SARIMA 在该案例的 Tracking Signal 偏高？或当前案例为何建议上调安全库存？）。
                </p>
              ) : (
                chatHistory.map((msg, i) => (
                  <div
                    key={i}
                    className={
                      msg.role === "user"
                        ? "rounded-md bg-blue-50/70 px-3 py-2 font-medium text-blue-900"
                        : "rounded-md bg-slate-50 px-3 py-2 text-slate-700 whitespace-pre-wrap leading-relaxed"
                    }
                  >
                    <span className="mr-1.5 font-semibold">
                      {msg.role === "user" ? "提问:" : "模型回答:"}
                    </span>
                    {msg.text}
                  </div>
                ))
              )}
            </div>

            {chatError && <p className="text-xs text-rose-600">{chatError}</p>}

            <form onSubmit={handleAskFollowUp} className="flex gap-2">
              <input
                type="text"
                value={chatQuestion}
                onChange={(e) => setChatQuestion(e.target.value)}
                placeholder="输入问题，例如：当前案例如何结合预测误差调整安全库存？"
                className="flex-1 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-800 focus:border-blue-500 focus:outline-none"
              />
              <button
                type="submit"
                disabled={chatLoading}
                className="shrink-0 whitespace-nowrap rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-60"
              >
                {chatLoading ? "回答中..." : "发送提问"}
              </button>
            </form>
          </div>
        </div>
      </div>

{/* 大模型设置：API-Key 输入 + 模型选择 + 三步确认（浏览器直连调用） */}
      {showModelDialog && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4"
          onClick={() => setShowModelDialog(false)}
        >
          <div
            className="w-full max-w-xl overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between border-b border-slate-100 px-6 py-4">
              <div className="flex items-center gap-2">
                <Settings className="h-4 w-4 text-slate-700" />
                <h3 className="text-sm font-bold text-slate-900">
                  大模型设置（浏览器直连调用）
                </h3>
              </div>
              <button
                onClick={() => setShowModelDialog(false)}
                className="rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                aria-label="关闭设置窗口"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-5 px-6 py-5">
              {/* 1. 手工输入 API-Key */}
              <div className="space-y-2.5">
                <p className="text-sm font-semibold text-slate-900">
                  1. 手工输入 API-Key（必填，未配置前禁止调用）
                </p>
                <div className="relative">
                  <input
                    type={showDraftKey ? "text" : "password"}
                    value={draftApiKey}
                    onChange={(e) => setDraftApiKey(e.target.value)}
                    placeholder={getLlmModel(draftModel).keyPlaceholder}
                    className="w-full rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 pr-11 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-600 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowDraftKey((v) => !v)}
                    className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                    aria-label={showDraftKey ? "隐藏 API-Key" : "显示 API-Key"}
                  >
                    {showDraftKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              {/* 2. 选择大模型 */}
              <div className="space-y-2.5">
                <p className="text-sm font-semibold text-slate-900">2. 选择大模型</p>
                <div className="space-y-2.5">
                  {LLM_MODELS.map((m) => {
                    const selected = draftModel === m.id;
                    return (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => setDraftModel(m.id)}
                        className={`flex w-full items-center justify-between gap-3 rounded-lg border px-4 py-3 text-left transition-colors ${
                          selected
                            ? "border-teal-600 bg-teal-50/50"
                            : "border-slate-200 bg-white hover:bg-slate-50"
                        }`}
                      >
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-slate-900">
                            {m.name}
                            {confirmedModel === m.id && (
                              <span className="ml-2 rounded bg-teal-600/10 px-1.5 py-0.5 align-middle text-[10px] font-medium text-teal-700">
                                当前生效
                              </span>
                            )}
                          </p>
                          <p className="mt-1 truncate font-mono text-[11px] text-slate-500">
                            {m.modelId} · {m.endpoint}
                          </p>
                        </div>
                        {selected && <Check className="h-4 w-4 shrink-0 text-teal-700" />}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 安全提示 */}
              <div className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-3">
                <p className="text-[11px] leading-relaxed text-slate-500">
                  安全提示：API-Key 仅保存于当前浏览器会话（sessionStorage），由浏览器直接向所选模型官方接口发起 HTTPS 请求，不会经过或存储于第三方服务器。
                </p>
              </div>
            </div>

            <div className="flex items-center justify-end gap-3 border-t border-slate-100 px-6 py-4">
              <button
                type="button"
                onClick={() => setShowModelDialog(false)}
                className="rounded-lg border border-slate-200 bg-white px-5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100"
              >
                取消
              </button>
              <button
                type="button"
                disabled={!draftApiKey.trim()}
                onClick={() => {
                  const key = draftApiKey.trim();
                  saveApiKey(draftModel, key);
                  saveModelId(draftModel);
                  setConfirmedModel(draftModel);
                  setActiveApiKey(key);
                  setDiagError(null);
                  setChatError(null);
                  setShowModelDialog(false);
                }}
                title={draftApiKey.trim() ? "确认并启用该大模型" : "请先填写 API-Key"}
                className="rounded-lg bg-teal-700 px-5 py-2 text-xs font-medium text-white transition-colors hover:bg-teal-800 disabled:cursor-not-allowed disabled:opacity-50"
              >
                3. 确认大模型
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
