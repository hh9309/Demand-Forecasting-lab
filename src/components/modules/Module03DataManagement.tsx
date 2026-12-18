import React, { useMemo, useState } from "react";
import { CaseStudyDataset, DemandRecord, ModuleId } from "../../types/forecasting";
import { computeDescriptiveStats } from "../../utils/forecastEngine";
import { BarComparisonChart, TimeSeriesChart } from "../charts/InteractiveCharts";

interface Module03Props {
  dataset: CaseStudyDataset;
  records: DemandRecord[];
  onCleanOutliers: (method: "iqr-winsorize" | "moving-median" | "restore") => void;
  onImportRecords: (newRecords: DemandRecord[], customName?: string) => void;
  onNavigate: (id: ModuleId) => void;
}

export const Module03DataManagement: React.FC<Module03Props> = ({
  dataset,
  records,
  onCleanOutliers,
  onImportRecords,
  onNavigate,
}) => {
  const [channelSlice, setChannelSlice] = useState<string>("全部");
  const [regionSlice, setRegionSlice] = useState<string>("全部");
  const [windowSlice, setWindowSlice] = useState<"12" | "24" | "all">("all");
  const [showImportPanel, setShowImportPanel] = useState(false);
  const [csvText, setCsvText] = useState(
    "period,demand,price,promoIndex\n2025-01,1320,1299,0.2\n2025-02,1180,1299,0.1\n2025-03,1410,1250,0.3"
  );
  const [importError, setImportError] = useState<string | null>(null);

  const slicedRecords = useMemo(() => {
    let filtered = records;
    if (channelSlice !== "全部") {
      filtered = filtered.filter((r) => r.channel === channelSlice);
    }
    if (regionSlice !== "全部") {
      filtered = filtered.filter((r) => r.region === regionSlice);
    }
    if (windowSlice === "12") {
      filtered = filtered.slice(-12);
    } else if (windowSlice === "24") {
      filtered = filtered.slice(-24);
    }
    return filtered;
  }, [records, channelSlice, regionSlice, windowSlice]);

  const stats = useMemo(() => computeDescriptiveStats(slicedRecords), [slicedRecords]);

  // Build Demand Frequency Histogram (6 bins)
  const histogramBars = useMemo(() => {
    if (slicedRecords.length === 0) return [];
    const vals = slicedRecords.map((r) => r.demand);
    const min = Math.min(...vals);
    const max = Math.max(...vals);
    const bins = 6;
    const step = Math.max(1, (max - min) / bins);
    const counts = new Array(bins).fill(0);
    vals.forEach((v) => {
      const idx = Math.min(bins - 1, Math.floor((v - min) / step));
      counts[idx]++;
    });
    return counts.map((c, i) => ({
      label: `${Math.round(min + i * step)}-${Math.round(min + (i + 1) * step)}`,
      value: c,
      color: "#2563EB",
    }));
  }, [slicedRecords]);

  const outlierIndices = useMemo(() => {
    const out: number[] = [];
    const lower = stats.q1 - 1.5 * stats.iqr;
    const upper = stats.q3 + 1.5 * stats.iqr;
    slicedRecords.forEach((r, idx) => {
      if (r.isOutlier || r.demand < lower || r.demand > upper) out.push(idx);
    });
    return out;
  }, [slicedRecords, stats]);

  const handleParseCsv = () => {
    try {
      const lines = csvText
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean);
      if (lines.length < 7) {
        setImportError("至少需要包含表头与 6 行以上连续周期数据。");
        return;
      }
      const dataLines = lines[0].toLowerCase().includes("period") ? lines.slice(1) : lines;
      const parsed: DemandRecord[] = dataLines.map((line, idx) => {
        const cols = line.split(",").map((c) => c.trim());
        const period = cols[0] || `P${idx + 1}`;
        const demand = Number(cols[1]);
        if (!Number.isFinite(demand) || demand < 0) {
          throw new Error(`第 ${idx + 1} 行需求数值无效`);
        }
        const price = Number(cols[2]) || dataset.unitCost * 1.4;
        const promoIndex = Number(cols[3]) || 0.15;
        return {
          id: `custom-${idx}`,
          period,
          demand,
          rawDemand: demand,
          price,
          promoIndex: Math.min(1, Math.max(0, promoIndex)),
          isHoliday: false,
          channel: "线上直营",
          region: "华东",
        };
      });
      setImportError(null);
      onImportRecords(parsed, "自定义导入需求序列");
      setShowImportPanel(false);
    } catch (e: unknown) {
      setImportError((e as Error).message || "CSV 解析失败");
    }
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        setCsvText(reader.result);
      }
    };
    reader.readAsText(file);
  };

  const handleDownloadCsv = () => {
    const header = "period,demand,price,promoIndex,channel,region\n";
    const body = slicedRecords
      .map((r) => `${r.period},${r.demand},${r.price},${r.promoIndex},${r.channel},${r.region}`)
      .join("\n");
    const blob = new Blob([header + body], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${dataset.code}_demand_data.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-col gap-4 border-b border-slate-200 pb-6 md:flex-row md:items-end md:justify-between">
        <div>
          <p className="text-xs font-medium text-slate-500">第二层：数据与特征 · 模块 03</p>
          <h2 className="mt-1 text-2xl font-semibold tracking-tight text-slate-900">
            需求数据管理、切片与可视化
          </h2>
          <p className="mt-1.5 max-w-3xl text-sm leading-relaxed text-slate-600">
            支持多维度业务切片（渠道、区域、时间跨度）、IQR 异常脉冲识别与清洗修复，以及自定义 CSV 数据导入导出。
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            onClick={() => setShowImportPanel(!showImportPanel)}
            className="whitespace-nowrap rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            {showImportPanel ? "收起导入面板" : "导入 CSV 数据"}
          </button>
          <button
            onClick={handleDownloadCsv}
            className="whitespace-nowrap rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            导出当前切片 CSV
          </button>
          <button
            onClick={() => onNavigate("04")}
            className="whitespace-nowrap rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-blue-700"
          >
            趋势与季节分解 →
          </button>
        </div>
      </div>

      {/* Optional CSV Import Drawer */}
      {showImportPanel && (
        <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">自定义需求数据导入 (CSV 格式)</h3>
              <p className="text-xs text-slate-500">格式要求：period,demand,price,promoIndex（至少 7 期数据）</p>
            </div>
            <label className="cursor-pointer rounded-lg border border-slate-300 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100">
              选择本地 .csv 文件
              <input type="file" accept=".csv,.txt" onChange={handleFileUpload} className="hidden" />
            </label>
          </div>
          <textarea
            value={csvText}
            onChange={(e) => setCsvText(e.target.value)}
            rows={5}
            className="w-full rounded-lg border border-slate-200 bg-slate-50 p-3 font-mono text-xs text-slate-800 focus:border-blue-500 focus:outline-none"
          />
          {importError && <p className="text-xs font-medium text-rose-600">{importError}</p>}
          <div className="flex justify-end gap-2">
            <button
              onClick={() => setShowImportPanel(false)}
              className="rounded-lg px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100"
            >
              取消
            </button>
            <button
              onClick={handleParseCsv}
              className="rounded-lg bg-blue-600 px-4 py-1.5 text-xs font-medium text-white hover:bg-blue-700"
            >
              解析并替换实验数据
            </button>
          </div>
        </div>
      )}

      {/* Multi-Dimensional Slicers & Outlier Cleaning Bar */}
      <div className="flex flex-col gap-4 rounded-xl border border-slate-200 bg-white p-5 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-4">
          <div className="flex items-center gap-2 text-xs">
            <span className="font-medium text-slate-500">渠道切片</span>
            <select
              value={channelSlice}
              onChange={(e) => setChannelSlice(e.target.value)}
              className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-800"
            >
              <option value="全部">全部渠道</option>
              <option value="线上直营">线上直营</option>
              <option value="线下分销">线下分销</option>
              <option value="大客户B2B">大客户B2B</option>
            </select>
          </div>

          <div className="flex items-center gap-2 text-xs">
            <span className="font-medium text-slate-500">区域切片</span>
            <select
              value={regionSlice}
              onChange={(e) => setRegionSlice(e.target.value)}
              className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-800"
            >
              <option value="全部">全国大区</option>
              <option value="华东">华东区</option>
              <option value="华南">华南区</option>
              <option value="华北">华北区</option>
              <option value="西南">西南区</option>
            </select>
          </div>

          <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-0.5 text-xs">
            {(
              [
                { id: "12", label: "近12期" },
                { id: "24", label: "近24期" },
                { id: "all", label: "全量周期" },
              ] as const
            ).map((w) => (
              <button
                key={w.id}
                onClick={() => setWindowSlice(w.id)}
                className={`rounded-md px-2.5 py-1 font-medium transition-colors ${
                  windowSlice === w.id ? "bg-white text-slate-900 shadow-xs" : "text-slate-600"
                }`}
              >
                {w.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3 lg:border-t-0 lg:pt-0">
          <span className="text-xs font-medium text-slate-500 mr-1">异常值清洗:</span>
          <button
            onClick={() => onCleanOutliers("iqr-winsorize")}
            className="whitespace-nowrap rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            IQR 盖帽修正
          </button>
          <button
            onClick={() => onCleanOutliers("moving-median")}
            className="whitespace-nowrap rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            中位数平滑插补
          </button>
          <button
            onClick={() => onCleanOutliers("restore")}
            className="whitespace-nowrap rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-500 hover:bg-slate-50"
          >
            还原原始值
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-6">
        {[
          { label: "有效样本期数", value: `${stats.count} 期` },
          { label: "需求均值 (Mean)", value: `${stats.mean.toFixed(1)} ${dataset.unit}` },
          { label: "标准差 (Std)", value: `${stats.std.toFixed(1)} ${dataset.unit}` },
          { label: "变异系数 (CV)", value: `${(stats.cv * 100).toFixed(1)}%` },
          { label: "极差 (Min - Max)", value: `${stats.min.toFixed(0)} ~ ${stats.max.toFixed(0)}` },
          {
            label: "IQR 异常检测",
            value: `${outlierIndices.length} 个异常点`,
            highlight: outlierIndices.length > 0,
          },
        ].map((kpi) => (
          <div key={kpi.label} className="rounded-xl border border-slate-200 bg-white p-4">
            <p className="text-xs text-slate-500">{kpi.label}</p>
            <p
              className={`mt-1.5 font-mono text-base font-semibold tabular-nums ${
                kpi.highlight ? "text-rose-600" : "text-slate-900"
              }`}
            >
              {kpi.value}
            </p>
          </div>
        ))}
      </div>

      {/* Charts: Main Time Series + Frequency Histogram */}
      {slicedRecords.length >= 2 ? (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="rounded-xl border border-slate-200 bg-white p-6 lg:col-span-8">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-base font-semibold text-slate-900">历史需求时序与异常点标识</h3>
              <span className="text-xs text-slate-500">红圈标记：IQR 异常尖峰点</span>
            </div>
            <TimeSeriesChart
              labels={slicedRecords.map((r) => r.period)}
              series={[
                {
                  id: "demand",
                  label: `实际需求 (${dataset.unit})`,
                  color: "#0D9488",
                  values: slicedRecords.map((r) => r.demand),
                },
              ]}
              outlierIndices={outlierIndices}
              unit={dataset.unit}
              height={285}
            />
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-6 lg:col-span-4">
            <h3 className="mb-1 text-base font-semibold text-slate-900">需求分布直方图</h3>
            <p className="mb-4 text-xs text-slate-500">
              Q1={stats.q1.toFixed(0)} · 中位数={stats.median.toFixed(0)} · Q3={stats.q3.toFixed(0)}
            </p>
            <BarComparisonChart items={histogramBars} unit="期" horizontal height={240} />
          </div>
        </div>
      ) : (
        <div className="rounded-xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
          当前交叉切片条件下样本量不足（少于 2 期），请放宽渠道或区域筛选条件。
        </div>
      )}

      {/* High-Density Data Ledger Table */}
      <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <h3 className="text-sm font-semibold text-slate-900">历史需求台账明细（当前切片）</h3>
          <span className="text-xs text-slate-500">共 {slicedRecords.length} 条记录</span>
        </div>
        <div className="max-h-72 overflow-auto">
          <table className="w-full text-left text-xs">
            <thead className="sticky top-0 bg-slate-50 text-slate-500 border-b border-slate-200">
              <tr>
                <th className="px-4 py-2.5 font-medium">周期</th>
                <th className="px-4 py-2.5 font-medium text-right">清洗后需求 ({dataset.unit})</th>
                <th className="px-4 py-2.5 font-medium text-right">原始需求</th>
                <th className="px-4 py-2.5 font-medium text-right">单价 (元)</th>
                <th className="px-4 py-2.5 font-medium text-right">促销指数</th>
                <th className="px-4 py-2.5 font-medium">渠道 · 区域</th>
                <th className="px-4 py-2.5 font-medium">数据状态</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {slicedRecords.map((rec, i) => {
                const isAnomaly = outlierIndices.includes(i);
                const wasCleaned = rec.rawDemand !== undefined && rec.rawDemand !== rec.demand;
                return (
                  <tr key={rec.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-2 font-mono tabular-nums text-slate-700">{rec.period}</td>
                    <td className="px-4 py-2 text-right font-mono font-semibold tabular-nums text-slate-900">
                      {rec.demand.toLocaleString()}
                    </td>
                    <td className="px-4 py-2 text-right font-mono tabular-nums text-slate-500">
                      {(rec.rawDemand ?? rec.demand).toLocaleString()}
                    </td>
                    <td className="px-4 py-2 text-right font-mono tabular-nums text-slate-700">
                      {rec.price.toFixed(0)}
                    </td>
                    <td className="px-4 py-2 text-right font-mono tabular-nums text-slate-700">
                      {(rec.promoIndex * 100).toFixed(0)}%
                    </td>
                    <td className="px-4 py-2 text-slate-600">
                      {rec.channel} · {rec.region}
                    </td>
                    <td className="px-4 py-2">
                      {wasCleaned ? (
                        <span className="font-medium text-teal-700">已平滑修正</span>
                      ) : isAnomaly ? (
                        <span className="font-medium text-rose-600">▲ 异常峰值</span>
                      ) : (
                        <span className="text-slate-500">正常</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
