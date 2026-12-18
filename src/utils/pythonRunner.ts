export interface PythonRunResult {
  ok: boolean;
  exitCode: number | null;
  stdout: string;
  stderr: string;
  figure: string | null;
  durationMs: number;
  error: string | null;
  runtime: "本地 Python" | "浏览器内 Python";
}

export type PythonRuntimeLabel = PythonRunResult["runtime"];

// 浏览器内 Python 运行时（CDN 动态加载，无需构建期依赖）
const PYODIDE_VERSION = "0.28.0";
const PYODIDE_CDN = `https://cdn.jsdelivr.net/pyodide/v${PYODIDE_VERSION}/full/`;
const FIGURE_PATH = "/tmp/studio_figure.png";

// 与后端一致：把 plt.show() 重定向为落盘 PNG，便于前端直接展示
const PRELUDE = [
  "import os as _os",
  "import matplotlib as _mpl",
  '_mpl.use("Agg")',
  "import matplotlib.pyplot as _plt",
  `STUDIO_FIGURE_PATH = "${FIGURE_PATH}"`,
  "def _studio_show(*_args, **_kwargs):",
  "    try:",
  "        _plt.savefig(STUDIO_FIGURE_PATH, dpi=110, bbox_inches='tight')",
  "    except Exception as _exc:",
  "        print('Figure save failed:', _exc)",
  "_plt.show = _studio_show",
  "def _studio_reset():",
  "    try:",
  "        _plt.close('all')",
  "    except Exception:",
  "        pass",
  "    try:",
  "        _os.remove(STUDIO_FIGURE_PATH)",
  "    except OSError:",
  "        pass",
].join("\n");

class BackendUnavailableError extends Error {}

async function detectRunnerMode(): Promise<"server" | "browser"> {
  try {
    const resp = await fetch("/api/health", {
      headers: { Accept: "application/json" },
      cache: "no-store",
    });
    const contentType = resp.headers.get("content-type") ?? "";
    if (resp.ok && contentType.includes("application/json")) {
      return "server";
    }
  } catch {
    /* 静态托管下 /api 不存在，走浏览器内执行 */
  }
  return "browser";
}

async function runOnServer(code: string): Promise<PythonRunResult> {
  const startedAt = Date.now();
  const resp = await fetch("/api/run-python", {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({ code }),
  });
  const raw = await resp.text();
  let data: Partial<PythonRunResult> | null = null;
  try {
    data = JSON.parse(raw) as Partial<PythonRunResult>;
  } catch {
    // 静态托管（如 GitHub Pages）会返回 index.html，需切换到浏览器内执行
    throw new BackendUnavailableError("当前站点未提供 Python 执行接口。");
  }
  if (!resp.ok && !data?.error) {
    throw new Error(`Python 执行请求失败 (${resp.status})`);
  }
  return {
    ok: Boolean(data?.ok),
    exitCode: data?.exitCode ?? null,
    stdout: data?.stdout ?? "",
    stderr: data?.stderr ?? "",
    figure: data?.figure ?? null,
    durationMs: data?.durationMs ?? Date.now() - startedAt,
    error: data?.error ?? null,
    runtime: "本地 Python",
  };
}

type PyodideRuntime = {
  FS: { readFile: (path: string) => Uint8Array };
  runPythonAsync: (code: string) => Promise<unknown>;
  loadPackage: (names: string[]) => Promise<void>;
  setStdout: (opts: { batched: (text: string) => void }) => void;
  setStderr: (opts: { batched: (text: string) => void }) => void;
};

let pyodidePromise: Promise<PyodideRuntime> | null = null;

function loadPyodideScript(): Promise<void> {
  return new Promise((resolve, reject) => {
    if ((window as unknown as { loadPyodide?: unknown }).loadPyodide) {
      resolve();
      return;
    }
    const script = document.createElement("script");
    script.src = `${PYODIDE_CDN}pyodide.js`;
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () =>
      reject(new Error("无法从 CDN 加载 Python 运行环境，请检查网络连接后重试。"));
    document.head.appendChild(script);
  });
}

function getPyodide(onStatus?: (status: string) => void): Promise<PyodideRuntime> {
  if (!pyodidePromise) {
    pyodidePromise = (async () => {
      onStatus?.("正在加载浏览器内 Python 运行环境（首次约需 30-60 秒）...");
      await loadPyodideScript();
      const loader = (
        window as unknown as { loadPyodide: (opts: { indexURL: string }) => Promise<PyodideRuntime> }
      ).loadPyodide;
      const py = await loader({ indexURL: PYODIDE_CDN });
      onStatus?.("正在装载 numpy / pandas / scikit-learn / statsmodels / matplotlib ...");
      await py.loadPackage(["numpy", "pandas", "scikit-learn", "statsmodels", "matplotlib"]);
      await py.runPythonAsync(PRELUDE);
      return py;
    })().catch((err) => {
      pyodidePromise = null;
      throw err;
    });
  }
  return pyodidePromise;
}

function toDataUrl(bytes: Uint8Array): string {
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return `data:image/png;base64,${btoa(binary)}`;
}

async function runInBrowser(
  code: string,
  onStatus?: (status: string) => void
): Promise<PythonRunResult> {
  const py = await getPyodide(onStatus);
  onStatus?.("正在浏览器内执行 Python 预测脚本...");

  const startedAt = Date.now();
  let stdout = "";
  let stderr = "";
  let error: string | null = null;

  py.setStdout({ batched: (text) => (stdout += `${text}\n`) });
  py.setStderr({ batched: (text) => (stderr += `${text}\n`) });

  try {
    await py.runPythonAsync("_studio_reset()");
    await py.runPythonAsync(code);
  } catch (err) {
    error = (err as Error).message || "Python 脚本执行异常";
  }

  let figure: string | null = null;
  try {
    figure = toDataUrl(py.FS.readFile(FIGURE_PATH));
  } catch {
    figure = null;
  }

  return {
    ok: !error,
    exitCode: error ? 1 : 0,
    stdout,
    stderr,
    figure,
    durationMs: Date.now() - startedAt,
    error,
    runtime: "浏览器内 Python",
  };
}

/**
 * 项目内运行 Python：
 * - 由 Express 服务（本地 / 云服务器）托管时，交给真实的本地 Python 解释器执行；
 * - 纯静态托管（GitHub Pages 等）时，自动切换到浏览器内 Pyodide 执行，避免 404 HTML 导致 JSON 解析报错。
 */
export async function runPythonInProject(
  code: string,
  onStatus?: (status: string) => void
): Promise<PythonRunResult> {
  const mode = await detectRunnerMode();
  if (mode === "server") {
    try {
      return await runOnServer(code);
    } catch (err) {
      if (!(err instanceof BackendUnavailableError)) throw err;
    }
  }
  return runInBrowser(code, onStatus);
}