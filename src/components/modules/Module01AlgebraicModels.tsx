import React, { useMemo, useState } from "react";
import { TimeSeriesChart } from "../charts/InteractiveCharts";
import { KatexMath } from "../common/KatexMath";
import { ModuleId } from "../../types/forecasting";

interface Module01Props {
  onNavigate: (id: ModuleId) => void;
}

type TheoryTab = "sma" | "exp" | "hw" | "arima" | "error";

const FORMULA_SPECS: Record<
  TheoryTab,
  {
    title: string;
    equations: string[];
    variables: Array<{ symbolLatex: string; meaning: React.ReactNode }>;
    applicability: string;
    supplyChainLink: string;
  }
> = {
  sma: {
    title: "简单移动平均 (SMA) 与加权移动平均 (WMA)",
    equations: [
      String.raw`\text{SMA}:\quad F_{t+1} = \frac{1}{N} \sum_{i=0}^{N-1} Y_{t-i}`,
      String.raw`\text{WMA}:\quad F_{t+1} = \sum_{i=0}^{N-1} w_i \, Y_{t-i}, \qquad \sum_{i=0}^{N-1} w_i = 1`,
    ],
    variables: [
      {
        symbolLatex: "N",
        meaning: (
          <>
            滚动窗口长度（<KatexMath latex="N" /> 越大曲线越平滑，但对趋势转折反应越滞后）
          </>
        ),
      },
      {
        symbolLatex: "Y_{t-i}",
        meaning: (
          <>
            第 <KatexMath latex="t-i" /> 期的历史实际需求量
          </>
        ),
      },
      {
        symbolLatex: "w_i",
        meaning: "人工或衰减赋予的滞后权重，通常越近的时期权重越高",
      },
    ],
    applicability: "适用于无明显趋势与强季节性的平稳型物料（如常规辅料、标准紧固件）。",
    supplyChainLink: "适合用于计算平稳期滚动补货基准量，避免短期偶发订单放大牛鞭效应。",
  },
  exp: {
    title: "一次指数平滑 (SES) 与 Holt 线性趋势模型",
    equations: [
      String.raw`\text{SES}:\quad F_{t+1} = \alpha \, Y_t + (1 - \alpha) F_t`,
      String.raw`\text{Holt}:\quad L_t = \alpha \, Y_t + (1 - \alpha)(L_{t-1} + b_{t-1}), \qquad b_t = \beta(L_t - L_{t-1}) + (1 - \beta)b_{t-1}`,
    ],
    variables: [
      {
        symbolLatex: String.raw`\alpha \in (0, 1)`,
        meaning: (
          <>
            水平平滑系数：越接近 <KatexMath latex="1" /> 越重视最新观测值，响应速度越快
          </>
        ),
      },
      {
        symbolLatex: String.raw`\beta \in (0, 1)`,
        meaning: (
          <>
            趋势平滑系数：控制线性斜率 <KatexMath latex="b_t" /> 的更新灵敏度
          </>
        ),
      },
      {
        symbolLatex: "F_{t+h}",
        meaning: (
          <>
            未来第 <KatexMath latex="h" /> 期的外推预测值：
            <KatexMath latex="F_{t+h} = L_t + h \cdot b_t" className="ml-1" />
          </>
        ),
      },
    ],
    applicability: "SES 适合水平波动序列；Holt 双参数平滑适合处于成长期或衰退期的趋势型 SKU。",
    supplyChainLink: "快速识别新品爬坡斜率，支撑中长期产能扩张与原材料框架协议锁量。",
  },
  hw: {
    title: "Holt-Winters 三参数季节性指数平滑",
    equations: [
      String.raw`\text{加性}:\quad F_{t+h} = L_t + h \cdot b_t + S_{t+h-m}`,
      String.raw`\text{乘性}:\quad F_{t+h} = (L_t + h \cdot b_t) \cdot S_{t+h-m}`,
    ],
    variables: [
      {
        symbolLatex: String.raw`\gamma \in (0, 1)`,
        meaning: (
          <>
            季节平滑系数：动态更新周期长度为 <KatexMath latex="m" /> 的季节因子{" "}
            <KatexMath latex="S_t" />
          </>
        ),
      },
      {
        symbolLatex: "m",
        meaning: (
          <>
            季节周期长度（月度数据通常 <KatexMath latex="m=12" />，周度数据{" "}
            <KatexMath latex="m=52" />）
          </>
        ),
      },
      {
        symbolLatex: String.raw`\text{加性 vs 乘性}`,
        meaning: "季节振幅恒定选加性；季节波峰随销量等比例放大选乘性",
      },
    ],
    applicability: "零售大促、快消饮品、医药流感季等具有显著年度周期的消费与工业需求。",
    supplyChainLink: "提前 1-3 个提前期测算波峰备货需求，防止旺季缺货与淡季库存积压。",
  },
  arima: {
    title: "差分自回归移动平均模型 SARIMA(p,d,q)",
    equations: [
      String.raw`\Phi_p(B)(1 - B)^d Y_t = \Theta_q(B)\varepsilon_t, \qquad B \, Y_t = Y_{t-1}`,
    ],
    variables: [
      {
        symbolLatex: String.raw`p\ \text{(AR阶数)}`,
        meaning: (
          <>
            利用前 <KatexMath latex="p" /> 期历史需求线性组合刻画序列自相关记忆
          </>
        ),
      },
      {
        symbolLatex: String.raw`d\ \text{(差分阶数)}`,
        meaning: (
          <>
            通过 <KatexMath latex="d" /> 阶差分消除非平稳趋势，使序列满足平稳性假设
          </>
        ),
      },
      {
        symbolLatex: String.raw`q\ \text{(MA阶数)}`,
        meaning: (
          <>
            吸收过去 <KatexMath latex="q" /> 期预测冲击残差{" "}
            <KatexMath latex="\varepsilon_{t-j}" /> 对当期预测的修正作用
          </>
        ),
      },
    ],
    applicability: "具有复杂自相关结构、非纯线性趋势且历史样本较长（≥24期）的核心品规。",
    supplyChainLink: "提供严谨的概率置信区间 [Lower95, Upper95]，直接服务高服务水平安全库存设定。",
  },
  error: {
    title: "预测误差评价与库存安全缓冲代数桥接",
    equations: [
      String.raw`\mathrm{RMSE} = \sqrt{\frac{1}{n}\sum_{t=1}^{n}(Y_t - F_t)^2}, \qquad \mathrm{MAPE} = \frac{100\%}{n}\sum_{t=1}^{n}\left|\frac{Y_t - F_t}{Y_t}\right|`,
      String.raw`\mathrm{SS} = z_{\mathrm{SL}} \cdot \mathrm{RMSE} \cdot \sqrt{L}, \qquad \mathrm{ROP} = \mu_D \cdot L + \mathrm{SS}`,
    ],
    variables: [
      {
        symbolLatex: String.raw`\mathrm{MAE} / \mathrm{RMSE}`,
        meaning: (
          <>
            绝对平均误差与均方根误差，<KatexMath latex="\mathrm{RMSE}" />{" "}
            对大偏差惩罚更重，直接映射需求波动标准差
          </>
        ),
      },
      {
        symbolLatex: String.raw`\mathrm{TS}\ \text{(跟踪信号)}`,
        meaning: (
          <>
            <KatexMath latex="\mathrm{TS} = \frac{\sum (Y_t - F_t)}{\mathrm{MAD}}" />，若{" "}
            <KatexMath latex="|\mathrm{TS}| > 4" /> 说明模型存在系统性单边偏差
          </>
        ),
      },
      {
        symbolLatex: String.raw`\mathrm{SS} / \mathrm{ROP}`,
        meaning: (
          <>
            安全库存 <KatexMath latex="\mathrm{SS} = z \cdot \sigma_e \cdot \sqrt{L}" />，再订货点{" "}
            <KatexMath latex="\mathrm{ROP} = \mu_D \cdot L + \mathrm{SS}" />
          </>
        ),
      },
    ],
    applicability: "贯穿所有模型回测评估与下游仓储安全库存、经济订货批量 (EOQ) 决策转化。",
    supplyChainLink: "将统计学预测误差直接量化为资金占用成本与缺货风险，打通预测到计划的最后一公里。",
  },
};

export const Module01AlgebraicModels: React.FC<Module01Props> = ({ onNavigate }) => {
  const [activeTab, setActiveTab] = useState<TheoryTab>("exp");
  const [alpha, setAlpha] = useState(0.35);
  const [windowN, setWindowN] = useState(3);
  const [serviceZ, setServiceZ] = useState(1.65);
  const [leadTime, setLeadTime] = useState(2);

  // Sample sequence for interactive algebraic demonstration
  const sampleY = [100, 118, 108, 126, 134, 122, 142, 150, 146, 162, 158, 174];
  const labels = sampleY.map((_, i) => `T${i + 1}`);

  const demoSeries = useMemo(() => {
    const ses: number[] = [sampleY[0]];
    let lvl = sampleY[0];
    for (let i = 1; i < sampleY.length; i++) {
      ses.push(Number(lvl.toFixed(1)));
      lvl = alpha * sampleY[i] + (1 - alpha) * lvl;
    }

    const sma: number[] = sampleY.map((_, i) => {
      if (i === 0) return sampleY[0];
      const start = Math.max(0, i - windowN);
      const sl = sampleY.slice(start, i);
      return Number((sl.reduce((a, b) => a + b, 0) / sl.length).toFixed(1));
    });

    const sesRmse = Math.sqrt(
      sampleY.reduce((acc, y, i) => acc + Math.pow(y - ses[i], 2), 0) / sampleY.length
    );

    return { ses, sma, sesRmse, nextForecast: Number(lvl.toFixed(1)) };
  }, [alpha, windowN]);

  const spec = FORMULA_SPECS[activeTab];
  const safetyStockDemo = serviceZ * demoSeries.sesRmse * Math.sqrt(leadTime);

  return (
    <div className="space-y-8">
      {/* Header Section */}
      <div className="flex flex-col gap-3 border-b border-slate-200 pb-6 md:flex-row md:items-end md:justify-between">
        <div>
          <p className="text-xs font-medium text-slate-500">第一层：理论与案例 · 模块 01</p>
          <h2 className="mt-1 text-2xl font-semibold tracking-tight text-slate-900">
            需求预测代数模型与误差理论
          </h2>
          <p className="mt-1.5 max-w-3xl text-sm leading-relaxed text-slate-600">
            建立从时间序列代数表达到供应链库存控制的严密数学映射，通过实时交互参数沙盘直观理解平滑系数、滚动窗口与安全库存的联动机制。
          </p>
        </div>
        <button
          onClick={() => onNavigate("02")}
          className="shrink-0 whitespace-nowrap rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-blue-700"
        >
          进入六大行业案例库 →
        </button>
      </div>

      {/* Formula Selector Tabs */}
      <div className="flex flex-wrap gap-1.5 rounded-lg bg-slate-100 p-1">
        {(
          [
            { id: "sma", label: "01. 移动平均 SMA / WMA" },
            { id: "exp", label: "02. 指数平滑 SES / Holt" },
            { id: "hw", label: "03. Holt-Winters 季节模型" },
            { id: "arima", label: "04. SARIMA(p,d,q) 模型" },
            { id: "error", label: "05. 误差指标与安全库存桥接" },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            onClick={() => setActiveTab(tab.id)}
            className={`whitespace-nowrap rounded-md px-3.5 py-2 text-xs font-medium transition-colors ${
              activeTab === tab.id
                ? "bg-white text-slate-900 shadow-xs"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Formula Specification Card */}
      <div className="rounded-xl border border-slate-200 bg-white p-6">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div className="space-y-4 lg:max-w-2xl">
            <h3 className="text-lg font-semibold text-slate-900">{spec.title}</h3>
            <div className="space-y-2 overflow-x-auto rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 text-slate-900">
              {spec.equations.map((eq, idx) => (
                <div key={idx} className="overflow-x-auto py-0.5">
                  <KatexMath latex={eq} displayMode className="text-sm sm:text-base" />
                </div>
              ))}
            </div>
            <div className="space-y-2">
              <p className="text-xs font-semibold text-slate-500">核心参数与代数符号释义</p>
              <div className="divide-y divide-slate-100 border-t border-b border-slate-100">
                {spec.variables.map((v) => (
                  <div
                    key={v.symbolLatex}
                    className="grid grid-cols-1 items-center gap-1 py-2.5 text-sm sm:grid-cols-4"
                  >
                    <span className="font-medium text-blue-700">
                      <KatexMath latex={v.symbolLatex} />
                    </span>
                    <span className="text-slate-600 sm:col-span-3">{v.meaning}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="flex-1 space-y-4 border-t border-slate-100 pt-4 lg:border-t-0 lg:border-l lg:pl-6 lg:pt-0">
            <div>
              <p className="text-xs font-semibold text-slate-500">适用需求形态</p>
              <p className="mt-1 text-sm leading-relaxed text-slate-700">{spec.applicability}</p>
            </div>
            <div className="border-t border-slate-100 pt-4">
              <p className="text-xs font-semibold text-slate-500">供应链协同计划映射</p>
              <p className="mt-1 text-sm leading-relaxed text-slate-700">{spec.supplyChainLink}</p>
            </div>
          </div>
        </div>
      </div>

      {/* Interactive Algebraic Parameter Sandbox */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="rounded-xl border border-slate-200 bg-white p-6 lg:col-span-8">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h3 className="text-base font-semibold text-slate-900">
                代数平滑与滞后响应交互沙盘
              </h3>
              <p className="text-xs text-slate-500">
                拖动右侧 <KatexMath latex="\alpha" /> 与窗口期 <KatexMath latex="N" />，观察预测曲线对上升斜率与短期波动的追踪特性
              </p>
            </div>
            <span className="font-mono text-xs tabular-nums text-slate-600">
              T13预测: <strong>{demoSeries.nextForecast}</strong>
            </span>
          </div>
          <TimeSeriesChart
            labels={labels}
            series={[
              { id: "actual", label: "实际需求 Y_t", color: "#0D9488", values: sampleY },
              {
                id: "ses",
                label: `指数平滑 SES (α=${alpha.toFixed(2)})`,
                color: "#2563EB",
                values: demoSeries.ses,
              },
              {
                id: "sma",
                label: `移动平均 SMA-${windowN}`,
                color: "#D97706",
                values: demoSeries.sma,
                dashed: true,
              },
            ]}
            unit="件"
            height={270}
          />
        </div>

        <div className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-6 lg:col-span-4">
          <div className="space-y-5">
            <h3 className="text-base font-semibold text-slate-900">实时代数控制参数</h3>

            <div>
              <div className="mb-1.5 flex justify-between text-xs">
                <span className="font-medium text-slate-700">
                  平滑系数 <KatexMath latex="\alpha" /> (SES)
                </span>
                <span className="font-mono tabular-nums text-blue-700">{alpha.toFixed(2)}</span>
              </div>
              <input
                type="range"
                min={0.05}
                max={0.95}
                step={0.05}
                value={alpha}
                onChange={(e) => setAlpha(Number(e.target.value))}
                className="w-full accent-blue-600"
              />
            </div>

            <div>
              <div className="mb-1.5 flex justify-between text-xs">
                <span className="font-medium text-slate-700">
                  移动平均窗口 <KatexMath latex="N" /> (SMA)
                </span>
                <span className="font-mono tabular-nums text-amber-700">{windowN} 期</span>
              </div>
              <input
                type="range"
                min={2}
                max={6}
                step={1}
                value={windowN}
                onChange={(e) => setWindowN(Number(e.target.value))}
                className="w-full accent-amber-600"
              />
            </div>

            <div className="border-t border-slate-100 pt-4 space-y-4">
              <div>
                <div className="mb-1.5 flex justify-between text-xs">
                  <span className="font-medium text-slate-700">
                    目标服务水平安全因子 <KatexMath latex="z" />
                  </span>
                  <span className="font-mono tabular-nums text-slate-800">{serviceZ.toFixed(2)}</span>
                </div>
                <input
                  type="range"
                  min={1.04}
                  max={2.33}
                  step={0.05}
                  value={serviceZ}
                  onChange={(e) => setServiceZ(Number(e.target.value))}
                  className="w-full accent-teal-600"
                />
              </div>

              <div>
                <div className="mb-1.5 flex justify-between text-xs">
                  <span className="font-medium text-slate-700">
                    补货提前期 <KatexMath latex="L" />
                  </span>
                  <span className="font-mono tabular-nums text-slate-800">{leadTime} 期</span>
                </div>
                <input
                  type="range"
                  min={1}
                  max={4}
                  step={0.5}
                  value={leadTime}
                  onChange={(e) => setLeadTime(Number(e.target.value))}
                  className="w-full accent-teal-600"
                />
              </div>
            </div>
          </div>

          <div className="mt-6 border-t border-slate-200 pt-4 space-y-3">
            <div className="rounded-md bg-slate-50 px-3 py-1.5 text-center text-xs text-slate-700">
              <KatexMath
                latex={String.raw`\mathrm{SS} = z \cdot \mathrm{RMSE} \cdot \sqrt{L}`}
              />
            </div>
            <div className="grid grid-cols-2 gap-4 text-xs">
              <div>
                <p className="text-slate-500">SES 均方根误差 RMSE</p>
                <p className="mt-1 font-mono text-lg font-semibold tabular-nums text-slate-900">
                  {demoSeries.sesRmse.toFixed(2)}
                </p>
              </div>
              <div>
                <p className="text-slate-500">映射安全库存 SS</p>
                <p className="mt-1 font-mono text-lg font-semibold tabular-nums text-teal-700">
                  {safetyStockDemo.toFixed(1)} 件
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
