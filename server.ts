import "dotenv/config";
import express from "express";
import fs from "fs";
import os from "os";
import path from "path";
import { spawn } from "child_process";
import { fileURLToPath } from "url";
import { GoogleGenAI } from "@google/genai";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;

// Python 解释器优先级：PYTHON_BIN 环境变量 > 项目内 .venv > 系统 python
function resolvePythonBin(): string {
  const venvBin =
    process.platform === "win32"
      ? path.resolve(__dirname, ".venv/Scripts/python.exe")
      : path.resolve(__dirname, ".venv/bin/python");
  const fromEnv = process.env.PYTHON_BIN;
  const candidates = [fromEnv, venvBin].filter((p): p is string => Boolean(p));
  const found = candidates.find((p) => fs.existsSync(p));
  return found ?? (process.platform === "win32" ? "python" : "python3");
}

// 让脚本中的 plt.show() 把图像落盘，供前端直接展示
const MATPLOTLIB_PRELUDE = [
  "import os as _os",
  "import matplotlib as _mpl",
  '_mpl.use("Agg")',
  "import matplotlib.pyplot as _plt",
  "def _studio_show(*_args, **_kwargs):",
  "    try:",
  '        _plt.savefig(_os.environ["STUDIO_FIGURE_PATH"], dpi=110, bbox_inches="tight")',
  "    except Exception as _exc:",
  '        print("Figure save failed:", _exc)',
  "_plt.show = _studio_show",
  "",
  "",
].join("\n");

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === "MY_GEMINI_API_KEY") {
    throw new Error(
      "GEMINI_API_KEY 未配置或无效。请在 AI Studio 的 Settings > Secrets 面板中设置有效的 API 密钥。"
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { "User-Agent": "aistudio-build" } },
  });
}

interface DiagnosisPayload {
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

const diagnosisSchema = {
  type: "object",
  properties: {
    executiveSummary: {
      type: "string",
      description: "用简明专业中文总结当前需求特征、趋势变化与预测结论（120-180字）。",
    },
    patternDiagnosis: {
      type: "string",
      description: "分析时间序列的趋势性、季节性强度、变异系数(CV)及异常波动风险。",
    },
    modelRationale: {
      type: "string",
      description: "评价各预测模型在MAE/RMSE/MAPE与Tracking Signal上的表现，解释推荐模型或组合权重的合理性。",
    },
    actionPlan: {
      type: "object",
      properties: {
        procurement: { type: "string", description: "面向采购部门的具体补货频次与锁定采购建议。" },
        inventory: { type: "string", description: "面向库存控制的安全库存、再订货点与防缺货/防积压建议。" },
        production: { type: "string", description: "面向生产排程的产能平滑与安全缓冲建议。" },
        logistics: { type: "string", description: "面向仓储物流的波峰运力储备与配送计划建议。" },
      },
      required: ["procurement", "inventory", "production", "logistics"],
    },
    riskAlerts: {
      type: "array",
      items: { type: "string" },
      description: "列出2-4条需要注意的预测偏差或供应链风险预警。",
    },
  },
  required: [
    "executiveSummary",
    "patternDiagnosis",
    "modelRationale",
    "actionPlan",
    "riskAlerts",
  ],
};

async function startServer() {
  const app = express();
  app.use(express.json({ limit: "2mb" }));

  app.get("/api/health", (_req, res) => {
    res.json({ status: "ok", timestamp: new Date().toISOString() });
  });

  // 项目内真实执行 Python 预测脚本：捕获 stdout / stderr，并把 matplotlib 图形回传为 PNG
  app.post("/api/run-python", (req, res) => {
    const code = typeof req.body?.code === "string" ? (req.body.code as string) : "";
    if (!code.trim()) {
      res.status(400).json({ ok: false, error: "缺少可执行的 Python 代码。" });
      return;
    }
    if (code.length > 300000) {
      res.status(413).json({ ok: false, error: "代码长度超过 300KB 上限。" });
      return;
    }

    const workDir = fs.mkdtempSync(path.join(os.tmpdir(), "df-studio-py-"));
    const scriptPath = path.join(workDir, "forecast_run.py");
    const figurePath = path.join(workDir, "figure.png");
    fs.writeFileSync(scriptPath, MATPLOTLIB_PRELUDE + code, "utf8");

    const startedAt = Date.now();
    const pythonBin = resolvePythonBin();
    let stdout = "";
    let stderr = "";
    let timedOut = false;
    let settled = false;

    const child = spawn(pythonBin, [scriptPath], {
      cwd: __dirname,
      env: {
        ...process.env,
        MPLBACKEND: "Agg",
        PYTHONIOENCODING: "utf-8",
        PYTHONUTF8: "1",
        STUDIO_FIGURE_PATH: figurePath,
      },
    });

    const finish = (payload: Record<string, unknown>, cleanupWorkDir: boolean) => {
      if (settled) return;
      settled = true;
      let figure: string | null = null;
      try {
        if (fs.existsSync(figurePath)) {
          figure = `data:image/png;base64,${fs.readFileSync(figurePath).toString("base64")}`;
        }
      } catch {
        figure = null;
      }
      if (cleanupWorkDir) {
        fs.rmSync(workDir, { recursive: true, force: true });
      }
      res.json({ ...payload, stdout, stderr, figure, durationMs: Date.now() - startedAt });
    };

    const timer = setTimeout(() => {
      timedOut = true;
      child.kill();
    }, 120000);

    child.stdout.on("data", (chunk: Buffer) => {
      stdout += chunk.toString("utf8");
    });
    child.stderr.on("data", (chunk: Buffer) => {
      stderr += chunk.toString("utf8");
    });
    child.on("error", (err: Error) => {
      clearTimeout(timer);
      finish(
        {
          ok: false,
          exitCode: null,
          error: `无法启动 Python 解释器（${pythonBin}）：${err.message}。请先在项目目录创建虚拟环境并安装依赖。`,
        },
        true
      );
    });
    child.on("close", (exitCode: number | null) => {
      clearTimeout(timer);
      const ok = exitCode === 0 && !timedOut;
      finish(
        {
          ok,
          exitCode,
          error: timedOut
            ? "Python 执行超时（超过 120 秒），已终止。"
            : ok
              ? null
              : `Python 进程异常退出（exit code ${exitCode}），请查看终端输出。`,
        },
        true
      );
    });
  });

  async function callDeepSeekServer(
    systemPrompt: string,
    userPrompt: string,
    expectJson: boolean
  ): Promise<string> {
    const dsKey = process.env.DEEPSEEK_API_KEY;
    if (!dsKey || dsKey === "MY_DEEPSEEK_API_KEY") {
      throw new Error(
        "服务端未配置 DEEPSEEK_API_KEY。请在环境变量或 Secrets 面板中设置有效的 DeepSeek API 密钥，或切换回 Gemini Flash 模型。"
      );
    }
    const resp = await fetch("https://api.deepseek.com/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${dsKey}`,
      },
      body: JSON.stringify({
        model: "deepseek-chat",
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
    const content = data?.choices?.[0]?.message?.content?.trim();
    if (!content) {
      throw new Error("DeepSeek 模型未返回有效内容。");
    }
    return content;
  }

  app.post("/api/diagnose", async (req, res) => {
    try {
      const payload = req.body as DiagnosisPayload & { modelProvider?: string };
      if (!payload || !payload.datasetName || !Array.isArray(payload.modelComparison)) {
        res.status(400).json({ error: "请求参数不完整，缺少数据集或模型对比指标。" });
        return;
      }

      const systemInst =
        "你是 Supply Chain Demand Forecasting Studio 的首席供应链智能诊断专家。你的回答必须紧扣用户提供的真实统计量、误差指标和库存参数，给出严谨、可落地的采购、库存、生产与物流协同建议。严禁编造未提供的数字。";

      const prompt = [
        `请作为资深供应链计划与运筹预测专家，对以下供应链需求预测实验数据进行深度诊断，并输出结构化决策建议（全部使用简体中文）：`,
        ``,
        `【数据集信息】`,
        `- 案例名称：${payload.datasetName}（所属行业：${payload.industry}，计量单位：${payload.unit}）`,
        `- 历史周期数：${payload.summaryStats.count} 期，预测视野：未来 ${payload.horizon} 期`,
        `- 均值：${payload.summaryStats.mean.toFixed(2)}，标准差：${payload.summaryStats.std.toFixed(2)}，变异系数(CV)：${(payload.summaryStats.cv * 100).toFixed(1)}%`,
        `- 区间范围：${payload.summaryStats.min.toFixed(1)} ~ ${payload.summaryStats.max.toFixed(1)}`,
        `- 线性趋势斜率：${payload.summaryStats.trendSlope.toFixed(2)} /期，季节性强度：${(payload.summaryStats.seasonalityStrength * 100).toFixed(1)}%`,
        ``,
        `【多模型回测误差评价】`,
        ...payload.modelComparison.map(
          (m) =>
            `- ${m.name}: MAE=${m.mae.toFixed(2)}, RMSE=${m.rmse.toFixed(2)}, MAPE=${m.mape.toFixed(2)}%, Bias=${m.bias.toFixed(2)}, TrackingSignal=${m.trackingSignal.toFixed(2)}`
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
        `- 建议首期采购/排产量：${payload.supplyChainContext.recommendedOrderQty.toFixed(1)} ${payload.unit}`,
        payload.customPrompt ? `\n【用户补充关注问题】\n${payload.customPrompt}` : "",
      ].join("\n");

      if (payload.modelProvider === "deepseek-v4-pro") {
        const jsonPrompt = `${prompt}\n\n请严格输出合法 JSON 对象，字段必须包含：executiveSummary (string), patternDiagnosis (string), modelRationale (string), actionPlan ({ procurement, inventory, production, logistics }), riskAlerts (string[])。`;
        const rawText = await callDeepSeekServer(systemInst, jsonPrompt, true);
        const parsed = JSON.parse(rawText);
        res.json({ diagnosis: parsed });
        return;
      }

      const ai = getAiClient();
      const interaction = await ai.interactions.create({
        model: "gemini-4-hydrogen",
        input: prompt,
        system_instruction: systemInst,
        store: false,
        response_format: {
          type: "text",
          mime_type: "application/json",
          schema: diagnosisSchema,
        },
      });

      const rawText = interaction.output_text?.trim();
      if (!rawText) {
        res.status(502).json({ error: "AI 模型返回内容为空，请重试。" });
        return;
      }

      const parsed = JSON.parse(rawText);
      res.json({ diagnosis: parsed });
    } catch (error: unknown) {
      const errObj = error as { status?: number; message?: string };
      const status = typeof errObj?.status === "number" ? errObj.status : 500;
      const message =
        errObj?.message || "调用智能诊断服务失败，请检查网络连接或服务端密钥配置。";
      console.error("[/api/diagnose] Error:", message);
      res.status(status >= 400 && status < 600 ? status : 500).json({ error: message });
    }
  });

  app.post("/api/diagnose/chat", async (req, res) => {
    try {
      const { question, contextSummary, modelProvider } = req.body as {
        question?: string;
        contextSummary?: string;
        modelProvider?: string;
      };
      if (!question || !question.trim()) {
        res.status(400).json({ error: "请输入需要咨询的供应链预测问题。" });
        return;
      }

      const sysInst =
        "你是供应链需求预测实验室的智能问答顾问。请基于当前实验数据与统计学/机器学习/供应链计划原理，用清晰、简明、条理分明的简体中文解答问题（不超过350字）。";
      const userPrompt = `当前实验上下文：\n${contextSummary || "无额外上下文"}\n\n用户问题：${question}`;

      if (modelProvider === "deepseek-v4-pro") {
        const answer = await callDeepSeekServer(sysInst, userPrompt, false);
        res.json({ answer });
        return;
      }

      const ai = getAiClient();
      const interaction = await ai.interactions.create({
        model: "gemini-4-hydrogen",
        input: userPrompt,
        system_instruction: sysInst,
        store: false,
      });

      const answer = interaction.output_text?.trim();
      if (!answer) {
        res.status(502).json({ error: "AI 顾问未返回有效回复。" });
        return;
      }

      res.json({ answer });
    } catch (error: unknown) {
      const errObj = error as { status?: number; message?: string };
      const status = typeof errObj?.status === "number" ? errObj.status : 500;
      const message = errObj?.message || "AI 问答请求失败，请检查服务端密钥或稍后重试。";
      console.error("[/api/diagnose/chat] Error:", message);
      res.status(status >= 400 && status < 600 ? status : 500).json({ error: message });
    }
  });

  if (process.env.NODE_ENV !== "production") {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, "dist");
    app.use(express.static(distPath));
    app.get("*", (_req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Supply Chain Demand Forecasting Studio running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});
