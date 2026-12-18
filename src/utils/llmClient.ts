import { AiDiagnosisResponse } from "../types/forecasting";

export type LlmModelId = "gemini-3-flash" | "deepseek-v4-pro";

export interface LlmModelOption {
  id: LlmModelId;
  name: string;
  modelId: string;
  endpoint: string;
  keyPlaceholder: string;
}

export const LLM_MODELS: LlmModelOption[] = [
  {
    id: "gemini-3-flash",
    name: "Gemini 3 Flash",
    modelId: "gemini-3-flash-preview",
    endpoint: "generativelanguage.googleapis.com/v1beta",
    keyPlaceholder: "输入 Gemini API-Key（AIza...）",
  },
  {
    id: "deepseek-v4-pro",
    name: "DeepSeek-V4-Pro",
    modelId: "deepseek-v4-pro",
    endpoint: "api.deepseek.com/chat/completions",
    keyPlaceholder: "输入 DeepSeek API-Key（sk-...）",
  },
];

export function getLlmModel(id: LlmModelId): LlmModelOption {
  return LLM_MODELS.find((m) => m.id === id) ?? LLM_MODELS[0];
}

const API_KEY_PREFIX = "df_studio_api_key_";
const MODEL_STORAGE_KEY = "df_studio_llm_model";

export function readApiKey(id: LlmModelId): string {
  try {
    return sessionStorage.getItem(API_KEY_PREFIX + id) ?? "";
  } catch {
    return "";
  }
}

export function saveApiKey(id: LlmModelId, key: string): void {
  try {
    if (key.trim()) {
      sessionStorage.setItem(API_KEY_PREFIX + id, key.trim());
    } else {
      sessionStorage.removeItem(API_KEY_PREFIX + id);
    }
  } catch {
    /* 隐私模式下 sessionStorage 不可用时忽略 */
  }
}

export function readSavedModelId(): LlmModelId | null {
  try {
    const saved = sessionStorage.getItem(MODEL_STORAGE_KEY);
    return LLM_MODELS.some((m) => m.id === saved) ? (saved as LlmModelId) : null;
  } catch {
    return null;
  }
}

export function saveModelId(id: LlmModelId): void {
  try {
    sessionStorage.setItem(MODEL_STORAGE_KEY, id);
  } catch {
    /* 忽略存储异常 */
  }
}

interface CallOptions {
  systemPrompt: string;
  userPrompt: string;
  expectJson?: boolean;
}

async function callGemini(
  model: LlmModelOption,
  apiKey: string,
  { systemPrompt, userPrompt, expectJson }: CallOptions
): Promise<string> {
  const url = `https://${model.endpoint}/models/${encodeURIComponent(
    model.modelId
  )}:generateContent?key=${encodeURIComponent(apiKey)}`;
  const resp = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: systemPrompt }] },
      contents: [{ role: "user", parts: [{ text: userPrompt }] }],
      generationConfig: {
        temperature: 0.6,
        ...(expectJson ? { responseMimeType: "application/json" } : {}),
      },
    }),
  });
  const data = (await resp.json()) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    error?: { message?: string };
  };
  if (!resp.ok) {
    throw new Error(data?.error?.message || `Gemini 接口返回错误 (${resp.status})`);
  }
  const text = (data?.candidates?.[0]?.content?.parts ?? [])
    .map((p) => p.text ?? "")
    .join("")
    .trim();
  if (!text) throw new Error("Gemini 模型未返回有效内容。");
  return text;
}

async function callDeepSeek(
  model: LlmModelOption,
  apiKey: string,
  { systemPrompt, userPrompt, expectJson }: CallOptions
): Promise<string> {
  const resp = await fetch(`https://${model.endpoint}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model: model.modelId,
      temperature: 0.6,
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: userPrompt },
      ],
      ...(expectJson ? { response_format: { type: "json_object" } } : {}),
    }),
  });
  const data = (await resp.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
    error?: { message?: string };
  };
  if (!resp.ok) {
    throw new Error(data?.error?.message || `DeepSeek 接口返回错误 (${resp.status})`);
  }
  const text = data?.choices?.[0]?.message?.content?.trim();
  if (!text) throw new Error("DeepSeek 模型未返回有效内容。");
  return text;
}

async function callLlm(modelId: LlmModelId, apiKey: string, options: CallOptions): Promise<string> {
  if (!apiKey.trim()) {
    throw new Error("尚未配置 API-Key，请先在“大模型设置”中填写后再调用。");
  }
  const model = getLlmModel(modelId);
  try {
    return model.id === "gemini-3-flash"
      ? await callGemini(model, apiKey, options)
      : await callDeepSeek(model, apiKey, options);
  } catch (err) {
    const message = (err as Error).message;
    if (message.includes("Failed to fetch") || (err as Error).name === "TypeError") {
      throw new Error(
        `无法直连 ${model.endpoint}，请检查网络连接、API-Key 是否正确，或该接口是否允许浏览器跨域调用。`
      );
    }
    throw err;
  }
}

function parseJsonObject(raw: string): Record<string, unknown> {
  const cleaned = raw
    .replace(/^```(?:json)?/i, "")
    .replace(/```$/, "")
    .trim();
  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");
  if (start < 0 || end <= start) {
    throw new Error("模型返回内容不是合法 JSON，请重试。");
  }
  return JSON.parse(cleaned.slice(start, end + 1)) as Record<string, unknown>;
}

export interface DiagnosisInput {
  datasetName: string;
  industry: string;
  unit: string;
  horizon: number;
  summaryStats: {
    count: number;
    mean: number;
    std: number;
    cv: number;
    min: number;
    max: number;
    trendSlope: number;
    seasonalityStrength: number;
  };
  modelComparison: Array<{
    name: string;
    mae: number;
    rmse: number;
    mape: number;
    bias: number;
    trackingSignal: number;
  }>;
  bestModel: string;
  forecastValues: Array<{ period: string; value: number }>;
  supplyChainContext: {
    leadTimePeriods: number;
    serviceLevel: number;
    safetyStock: number;
    reorderPoint: number;
    recommendedOrderQty: number;
  };
  customPrompt?: string;
}

const DIAGNOSIS_SYSTEM_PROMPT =
  "你是 Supply Chain Demand Forecasting Studio 的首席供应链智能诊断专家。你的回答必须紧扣用户提供的真实统计量、误差指标和库存参数，给出严谨、可落地的采购、库存、生产与物流协同建议。严禁编造未提供的数字。";

export async function requestSupplyChainDiagnosis(
  modelId: LlmModelId,
  apiKey: string,
  payload: DiagnosisInput
): Promise<AiDiagnosisResponse> {
  const prompt = [
    `请作为资深供应链计划与运筹预测专家，对以下供应链需求预测实验数据进行深度诊断，并输出结构化决策建议（全部使用简体中文）：`,
    ``,
    `【数据集信息】`,
    `- 案例名称：${payload.datasetName}（所属行业：${payload.industry}，计量单位：${payload.unit}）`,
    `- 历史周期数：${payload.summaryStats.count} 期，预测视野：未来 ${payload.horizon} 期`,
    `- 均值：${payload.summaryStats.mean.toFixed(2)}，标准差：${payload.summaryStats.std.toFixed(
      2
    )}，变异系数(CV)：${(payload.summaryStats.cv * 100).toFixed(1)}%`,
    `- 区间范围：${payload.summaryStats.min.toFixed(1)} ~ ${payload.summaryStats.max.toFixed(1)}`,
    `- 线性趋势斜率：${payload.summaryStats.trendSlope.toFixed(2)} /期，季节性强度：${(
      payload.summaryStats.seasonalityStrength * 100
    ).toFixed(1)}%`,
    ``,
    `【多模型回测误差评价】`,
    ...payload.modelComparison.map(
      (m) =>
        `- ${m.name}: MAE=${m.mae.toFixed(2)}, RMSE=${m.rmse.toFixed(2)}, MAPE=${m.mape.toFixed(
          2
        )}%, Bias=${m.bias.toFixed(2)}, TrackingSignal=${m.trackingSignal.toFixed(2)}`
    ),
    `- 当前推荐最优/组合模型：${payload.bestModel}`,
    ``,
    `【未来预测序列】`,
    payload.forecastValues.map((f) => `${f.period}: ${f.value.toFixed(1)}`).join(" | "),
    ``,
    `【下游库存与协同参数】`,
    `- 补货提前期(Lead Time)：${payload.supplyChainContext.leadTimePeriods} 期`,
    `- 目标服务水平：${(payload.supplyChainContext.serviceLevel * 100).toFixed(1)}%`,
    `- 计算安全库存(SS)：${payload.supplyChainContext.safetyStock.toFixed(1)} ${payload.unit}`,
    `- 再订货点(ROP)：${payload.supplyChainContext.reorderPoint.toFixed(1)} ${payload.unit}`,
    `- 建议首期采购/排产量：${payload.supplyChainContext.recommendedOrderQty.toFixed(1)} ${
      payload.unit
    }`,
    payload.customPrompt ? `\n【用户补充关注问题】\n${payload.customPrompt}` : "",
    ``,
    `请严格输出合法 JSON 对象，字段必须包含：executiveSummary (string), patternDiagnosis (string), modelRationale (string), actionPlan ({ procurement, inventory, production, logistics }), riskAlerts (string[])。`,
  ].join("\n");

  const raw = await callLlm(modelId, apiKey, {
    systemPrompt: DIAGNOSIS_SYSTEM_PROMPT,
    userPrompt: prompt,
    expectJson: true,
  });
  const parsed = parseJsonObject(raw);

  const actionPlan = parsed.actionPlan as Record<string, string> | undefined;
  if (
    typeof parsed.executiveSummary !== "string" ||
    typeof parsed.patternDiagnosis !== "string" ||
    typeof parsed.modelRationale !== "string" ||
    !actionPlan
  ) {
    throw new Error("模型返回的诊断内容缺少必要字段，请重试。");
  }

  return {
    executiveSummary: parsed.executiveSummary,
    patternDiagnosis: parsed.patternDiagnosis,
    modelRationale: parsed.modelRationale,
    actionPlan: {
      procurement: String(actionPlan.procurement ?? ""),
      inventory: String(actionPlan.inventory ?? ""),
      production: String(actionPlan.production ?? ""),
      logistics: String(actionPlan.logistics ?? ""),
    },
    riskAlerts: Array.isArray(parsed.riskAlerts) ? parsed.riskAlerts.map((a) => String(a)) : [],
  };
}

export async function requestSupplyChainAnswer(
  modelId: LlmModelId,
  apiKey: string,
  question: string,
  contextSummary: string
): Promise<string> {
  return callLlm(modelId, apiKey, {
    systemPrompt:
      "你是供应链需求预测实验室的智能问答顾问。请基于当前实验数据与统计学/机器学习/供应链计划原理，用清晰、简明、条理分明的简体中文解答问题（不超过350字）。",
    userPrompt: `当前实验上下文：\n${contextSummary || "无额外上下文"}\n\n用户问题：${question}`,
  });
}