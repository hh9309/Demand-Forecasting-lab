import React, { useEffect, useMemo, useState } from "react";
import { Pause, Play, RotateCcw, StepForward } from "lucide-react";

type RealScenarioKey = "steady" | "promo" | "elasticity" | "bullwhip";

interface ScenarioMeta {
  key: RealScenarioKey;
  label: string;
  subtitle: string;
  stateLabel: string;
  stateColor: string;
  leadTimeDelay: string;
}

const SCENARIOS: ScenarioMeta[] = [
  {
    key: "steady",
    label: "01. 日常平稳补货",
    subtitle: "终端消费节拍均衡，信息流与物流同频共振，安全库存充裕。",
    stateLabel: "● 协同稳态",
    stateColor: "text-teal-700",
    leadTimeDelay: "1.5 期",
  },
  {
    key: "promo",
    label: "02. 大促爆单脉冲",
    subtitle: "瞬时流量拉升 165%，终端订单激增考验前置仓缓冲与紧急排产。",
    stateLabel: "▲ 波峰承压",
    stateColor: "text-amber-700",
    leadTimeDelay: "2.0 期",
  },
  {
    key: "elasticity",
    label: "03. 提价弹性收缩",
    subtitle: "售价上调抑制终端买气，上游惯性排产造成区域仓与成品库水位攀升。",
    stateLabel: "▲ 库存淤积",
    stateColor: "text-blue-700",
    leadTimeDelay: "1.5 期",
  },
  {
    key: "bullwhip",
    label: "04. 牛鞭效应与断供扰动",
    subtitle: "上游交付延迟叠加恐慌性加单，需求波动沿供应链逐级震荡放大。",
    stateLabel: "▲ 震荡预警",
    stateColor: "text-rose-700",
    leadTimeDelay: "3.5 期",
  },
];

const TOTAL_TICKS = 24;

interface RealDemandScenarioAnimationProps {
  unit: string;
}

export const RealDemandScenarioAnimation: React.FC<RealDemandScenarioAnimationProps> = ({
  unit,
}) => {
  const [scenarioKey, setScenarioKey] = useState<RealScenarioKey>("promo");
  const [tick, setTick] = useState<number>(8);
  const [isPlaying, setIsPlaying] = useState<boolean>(true);
  const [speedMs, setSpeedMs] = useState<number>(650);

  useEffect(() => {
    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
    if (prefersReduced) {
      setIsPlaying(false);
    }
  }, []);

  useEffect(() => {
    if (!isPlaying) return;
    const timer = window.setInterval(() => {
      setTick((prev) => (prev + 1) % TOTAL_TICKS);
    }, speedMs);
    return () => window.clearInterval(timer);
  }, [isPlaying, speedMs]);

  const seriesData = useMemo(() => {
    const marketDemand: number[] = [];
    const upstreamOrders: number[] = [];
    const inventoryLevel: number[] = [];

    let inv = 62;
    for (let t = 0; t < TOTAL_TICKS; t++) {
      let m = 50 + Math.sin(t * 0.55) * 6;
      let order = m;

      if (scenarioKey === "steady") {
        m = 52 + Math.sin(t * 0.45) * 5;
        order = m + Math.cos(t * 0.45) * 3;
        inv = 60 + Math.sin(t * 0.35) * 8;
      } else if (scenarioKey === "promo") {
        const spike = t >= 8 && t <= 12 ? Math.exp(-Math.pow((t - 10) / 1.7, 2)) * 46 : 0;
        m = 50 + spike + Math.sin(t * 0.5) * 4;
        const laggedOrder =
          t >= 10 && t <= 15 ? Math.exp(-Math.pow((t - 12) / 2.0, 2)) * 52 : 0;
        order = 52 + laggedOrder;
        inv = Math.max(12, Math.min(92, inv + (order - m) * 0.45));
      } else if (scenarioKey === "elasticity") {
        const drop = t >= 7 ? -22 * (1 - Math.exp(-(t - 7) / 2.5)) : 0;
        m = 56 + drop + Math.sin(t * 0.4) * 3;
        const slowCut = t >= 11 ? -16 * (1 - Math.exp(-(t - 11) / 3)) : 0;
        order = 56 + slowCut;
        inv = Math.max(20, Math.min(96, inv + (order - m) * 0.55));
      } else {
        // bullwhip
        const shock = t >= 6 && t <= 10 ? 22 : t >= 11 && t <= 15 ? -14 : 0;
        m = 50 + shock + Math.sin(t * 0.8) * 5;
        const amplified =
          t >= 7 ? Math.sin((t - 7) * 0.9) * 36 * Math.exp(-(t - 7) * 0.05) + 12 : 0;
        order = Math.max(18, Math.min(98, 52 + amplified));
        inv = Math.max(8, Math.min(95, 55 + Math.cos((t - 6) * 0.85) * 32));
      }

      marketDemand.push(Number(m.toFixed(1)));
      upstreamOrders.push(Number(order.toFixed(1)));
      inventoryLevel.push(Number(inv.toFixed(1)));
    }
    return { marketDemand, upstreamOrders, inventoryLevel };
  }, [scenarioKey]);

  const currentMarket = seriesData.marketDemand[tick] ?? 50;
  const currentOrder = seriesData.upstreamOrders[tick] ?? 50;
  const currentInv = seriesData.inventoryLevel[tick] ?? 60;
  const bullwhipRatio = currentOrder / Math.max(1, currentMarket);
  const activeMeta = SCENARIOS.find((s) => s.key === scenarioKey) ?? SCENARIOS[0];

  // SVG Wave coordinates
  const waveW = 860;
  const waveH = 128;
  const xAt = (i: number) => 42 + (i / (TOTAL_TICKS - 1)) * (waveW - 68);
  const yAt = (v: number) => waveH - 22 - ((Math.min(100, Math.max(0, v)) / 100) * (waveH - 36));

  const marketPath = seriesData.marketDemand
    .slice(0, tick + 1)
    .map((v, i) => `${i === 0 ? "M" : "L"}${xAt(i).toFixed(1)},${yAt(v).toFixed(1)}`)
    .join(" ");

  const orderPath = seriesData.upstreamOrders
    .slice(0, tick + 1)
    .map((v, i) => `${i === 0 ? "M" : "L"}${xAt(i).toFixed(1)},${yAt(v).toFixed(1)}`)
    .join(" ");

  // Animated pulse offset along pipeline (0..1)
  const pulsePhase = (tick % 4) / 4;

  const nodes = [
    { x: 96, title: "终端消费市场", metric: `${Math.round(currentMarket * 24)} ${unit}`, sub: "实时需求发生" },
    { x: 274, title: "零售与渠道", metric: `${Math.round(currentMarket * 25)} ${unit}`, sub: "POS 订单汇总" },
    { x: 452, title: "区域分拨中心", metric: `水位 ${currentInv.toFixed(0)}%`, sub: currentInv < 28 ? "触发 ROP 补货" : "缓冲受控" },
    { x: 630, title: "工厂主排程", metric: `${Math.round(currentOrder * 24)} ${unit}`, sub: "产能负荷响应" },
    { x: 808, title: "上游采购供应", metric: `交期 ${activeMeta.leadTimeDelay}`, sub: "原材料锁单" },
  ];

  const invBarColor =
    currentInv < 28 ? "#DC2626" : currentInv > 82 ? "#D97706" : "#0D9488";

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-6">
      {/* Section Header + Playback Controls */}
      <div className="flex flex-col gap-4 border-b border-slate-100 pb-5 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <p className="text-xs font-medium text-slate-500">动态情景推演实验室</p>
          <h3 className="mt-0.5 text-lg font-semibold text-slate-900">
            真实需求场景的供应链传导动画推演
          </h3>
          <p className="mt-1 text-xs text-slate-600">{activeMeta.subtitle}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            onClick={() => setIsPlaying((p) => !p)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-medium text-white hover:bg-slate-800"
          >
            {isPlaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
            <span>{isPlaying ? "暂停推演" : "播放动画"}</span>
          </button>
          <button
            onClick={() => {
              setIsPlaying(false);
              setTick((t) => (t + 1) % TOTAL_TICKS);
            }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <StepForward className="h-3.5 w-3.5" />
            <span>单步</span>
          </button>
          <button
            onClick={() => {
              setTick(0);
              setIsPlaying(true);
            }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>重置</span>
          </button>
          <button
            onClick={() => setSpeedMs((s) => (s === 650 ? 350 : 650))}
            className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-xs font-medium text-slate-700 hover:bg-slate-100"
          >
            {speedMs === 350 ? "2.0x 速" : "1.0x 速"}
          </button>
        </div>
      </div>

      {/* Scenario Switcher Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1 rounded-lg bg-slate-100 p-1">
          {SCENARIOS.map((s) => (
            <button
              key={s.key}
              onClick={() => {
                setScenarioKey(s.key);
                setTick(6);
              }}
              className={`whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                scenarioKey === s.key
                  ? "bg-white text-slate-900 shadow-xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              {s.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-4 text-xs font-mono tabular-nums">
          <span className={activeMeta.stateColor + " font-sans font-semibold"}>
            {activeMeta.stateLabel}
          </span>
          <span className="text-slate-500">
            推进周期: <strong className="text-slate-900">T{tick + 1}/{TOTAL_TICKS}</strong>
          </span>
          <span className="text-slate-500">
            需求放大比: <strong className="text-blue-700">{bullwhipRatio.toFixed(2)}x</strong>
          </span>
        </div>
      </div>

      {/* Animated SVG Stage */}
      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-[#FAFBFD] p-4">
        <svg viewBox="0 0 904 300" className="w-full min-w-[680px]">
          <defs>
            <marker
              id="arrowBlue"
              markerWidth="6"
              markerHeight="6"
              refX="5"
              refY="3"
              orient="auto"
            >
              <path d="M0,0 L6,3 L0,6 Z" fill="#2563EB" />
            </marker>
            <marker
              id="arrowTeal"
              markerWidth="6"
              markerHeight="6"
              refX="5"
              refY="3"
              orient="auto"
            >
              <path d="M0,0 L6,3 L0,6 Z" fill="#0D9488" />
            </marker>
          </defs>

          {/* Pipeline Links: Top = Information/Order Flow (Left -> Right), Bottom = Physical Goods Flow (Right -> Left) */}
          {[0, 1, 2, 3].map((idx) => {
            const x1 = nodes[idx].x + 58;
            const x2 = nodes[idx + 1].x - 58;
            const span = x2 - x1;
            const infoX = x1 + span * pulsePhase;
            const goodsX = x2 - span * pulsePhase;
            const infoR = Math.min(6.5, 3 + (currentOrder / 100) * 3.5);
            const goodsR = Math.min(6.5, 3 + (currentInv / 100) * 3.2);

            return (
              <g key={idx}>
                {/* Information / Order Signal (Market -> Upstream) */}
                <line
                  x1={x1}
                  y1={62}
                  x2={x2}
                  y2={62}
                  stroke="#BFDBFE"
                  strokeWidth={2}
                  markerEnd="url(#arrowBlue)"
                />
                <circle
                  cx={infoX}
                  cy={62}
                  r={infoR}
                  fill="#2563EB"
                  style={{ transition: "cx 0.45s linear" }}
                />

                {/* Physical Goods Flow (Upstream -> Market) */}
                <line
                  x1={x2}
                  y1={96}
                  x2={x1}
                  y2={96}
                  stroke="#99F6E4"
                  strokeWidth={2}
                  markerEnd="url(#arrowTeal)"
                />
                <circle
                  cx={goodsX}
                  cy={96}
                  r={goodsR}
                  fill="#0D9488"
                  style={{ transition: "cx 0.45s linear" }}
                />
              </g>
            );
          })}

          {/* Flow Direction Captions */}
          <text x={452} y={22} textAnchor="middle" className="fill-blue-700 text-[10px] font-medium">
            需求订单信息流（市场感知 → 排产计划 → 采购锁单）
          </text>
          <text x={452} y={142} textAnchor="middle" className="fill-teal-700 text-[10px] font-medium">
            实物交付物流（原料供应 → 产线制造 → 区域仓配 → 终端履约）
          </text>

          {/* 5 Supply Chain Node Cards */}
          {nodes.map((node, idx) => (
            <g key={node.title}>
              <rect
                x={node.x - 58}
                y={40}
                width={116}
                height={78}
                rx={8}
                fill="#FFFFFF"
                stroke={idx === 2 ? invBarColor : "#CBD5E1"}
                strokeWidth={idx === 2 ? 1.6 : 1}
              />
              <text
                x={node.x}
                y={60}
                textAnchor="middle"
                className="fill-slate-900 text-[11px] font-semibold"
              >
                {node.title}
              </text>
              <text
                x={node.x}
                y={80}
                textAnchor="middle"
                className="fill-blue-700 text-[12px] font-mono font-semibold tabular-nums"
              >
                {node.metric}
              </text>
              <text
                x={node.x}
                y={100}
                textAnchor="middle"
                className="fill-slate-500 text-[10px]"
              >
                {node.sub}
              </text>

              {/* Dynamic Inventory Gauge on Center Warehouse Node */}
              {idx === 2 && (
                <g>
                  <rect
                    x={node.x - 42}
                    y={106}
                    width={84}
                    height={5}
                    rx={2}
                    fill="#E2E8F0"
                  />
                  <rect
                    x={node.x - 42}
                    y={106}
                    width={(84 * Math.min(100, currentInv)) / 100}
                    height={5}
                    rx={2}
                    fill={invBarColor}
                    style={{ transition: "width 0.35s ease" }}
                  />
                </g>
              )}
            </g>
          ))}

          {/* Bottom Synchronized Demand vs Order Waveform */}
          <g transform="translate(22, 162)">
            <rect
              x={0}
              y={0}
              width={waveW}
              height={waveH}
              rx={8}
              fill="#FFFFFF"
              stroke="#E2E8F0"
              strokeWidth={1}
            />
            {/* Safety Threshold & Baseline */}
            <line
              x1={42}
              x2={waveW - 26}
              y1={yAt(52)}
              y2={yAt(52)}
              stroke="#CBD5E1"
              strokeDasharray="4 4"
              strokeWidth={1}
            />
            <text x={46} y={18} className="fill-slate-500 text-[10px] font-medium">
              实时波形对比：终端实际需求 (青色) vs 上游排产/采购指令 (蓝色)
            </text>

            {/* Paths */}
            {marketPath && (
              <path
                d={marketPath}
                fill="none"
                stroke="#0D9488"
                strokeWidth={2.2}
                strokeLinecap="round"
              />
            )}
            {orderPath && (
              <path
                d={orderPath}
                fill="none"
                stroke="#2563EB"
                strokeWidth={2.2}
                strokeDasharray="5 3"
                strokeLinecap="round"
              />
            )}

            {/* Current Playhead Marker */}
            <line
              x1={xAt(tick)}
              x2={xAt(tick)}
              y1={24}
              y2={waveH - 18}
              stroke="#64748B"
              strokeDasharray="2 2"
              strokeWidth={1}
            />
            <circle cx={xAt(tick)} cy={yAt(currentMarket)} r={4} fill="#0D9488" />
            <circle cx={xAt(tick)} cy={yAt(currentOrder)} r={4} fill="#2563EB" />

            {/* Period Axis Labels */}
            {[0, 5, 11, 17, 23].map((tIdx) => (
              <text
                key={tIdx}
                x={xAt(tIdx)}
                y={waveH - 6}
                textAnchor="middle"
                className="fill-slate-400 text-[10px] font-mono"
              >
                T{tIdx + 1}
              </text>
            ))}
          </g>
        </svg>
      </div>

      {/* 300-Character Essence Exposition */}
      <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-5">
        <div className="mb-2 flex items-center justify-between">
          <h4 className="text-sm font-semibold text-slate-900">
            供应链需求情景的精髓阐释
          </h4>
          <span className="text-xs text-slate-400">情景思维与协同决策内核</span>
        </div>
        <p className="text-sm leading-relaxed text-slate-700">
          供应链需求情景的精髓，在于突破单一“点预测”的确定性幻觉，构建应对市场不确定性的多维弹性决策空间。真实商业世界从不沿历史均值平滑演进：促销脉冲、价格弹性传导、季节波峰叠加与突发供给扰动往往共振发生。若计划体系缺乏情景推演，终端微小波动经零售、分拨、排产向采购逐级放大，便会引发剧烈的“牛鞭效应”，使企业长期困于旺季缺货与淡季积压的两难境地。情景模拟与敏感性分析的真正价值，是在风险落地前完成“假设冲击—链条传导—参数重估”的闭环预演，识别最关键的驱动变量，并将需求方差科学转化为动态安全库存、再订货点与柔性产能缓冲，驱动供应链从被动响应迈向智能感知与全局协同均衡。
        </p>
      </div>
    </section>
  );
};
