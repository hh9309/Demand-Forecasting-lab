import {
  CaseStudyDataset,
  DecompositionPoint,
  DemandRecord,
  DescriptiveStats,
  EnsembleWeights,
  ErrorMetrics,
  MachineLearningParams,
  ModelForecastResult,
  ScenarioConfig,
  SupplyChainPlanSummary,
  TimeSeriesParams,
} from "../types/forecasting";

// ---------------------------------------------------------------------------
// 1. Descriptive Statistics & Outlier Cleaning
// ---------------------------------------------------------------------------
export function computeDescriptiveStats(
  records: DemandRecord[],
  seasonPeriod = 12
): DescriptiveStats {
  const values = records.map((r) => r.demand);
  const n = values.length;
  if (n === 0) {
    return {
      count: 0,
      mean: 0,
      median: 0,
      std: 0,
      cv: 0,
      min: 0,
      max: 0,
      q1: 0,
      q3: 0,
      iqr: 0,
      outlierCount: 0,
      trendSlope: 0,
      trendIntercept: 0,
      seasonalityStrength: 0,
    };
  }

  const sorted = [...values].sort((a, b) => a - b);
  const mean = values.reduce((acc, v) => acc + v, 0) / n;
  const median =
    n % 2 === 1 ? sorted[(n - 1) / 2] : (sorted[n / 2 - 1] + sorted[n / 2]) / 2;
  const variance = values.reduce((acc, v) => acc + Math.pow(v - mean, 2), 0) / Math.max(1, n - 1);
  const std = Math.sqrt(variance);
  const cv = mean > 0 ? std / mean : 0;

  const q1 = sorted[Math.floor((n - 1) * 0.25)];
  const q3 = sorted[Math.floor((n - 1) * 0.75)];
  const iqr = q3 - q1;
  const lowerFence = q1 - 1.5 * iqr;
  const upperFence = q3 + 1.5 * iqr;

  const outlierCount = values.filter((v) => v < lowerFence || v > upperFence).length;

  // OLS Linear Trend
  const { slope, intercept } = fitLinearRegression(values);

  // Quick seasonality strength estimate via detrended variance ratio
  const effectivePeriod = Math.max(2, Math.min(seasonPeriod, n));
  const decomp = decomposeSeries(records, effectivePeriod, "additive");
  const residVar = varianceOf(decomp.map((d) => d.residual));
  const seasResidVar = varianceOf(decomp.map((d) => d.seasonal + d.residual));
  const seasonalityStrength =
    seasResidVar > 1e-9 ? Math.max(0, Math.min(1, 1 - residVar / seasResidVar)) : 0;

  return {
    count: n,
    mean,
    median,
    std,
    cv,
    min: sorted[0],
    max: sorted[n - 1],
    q1,
    q3,
    iqr,
    outlierCount,
    trendSlope: slope,
    trendIntercept: intercept,
    seasonalityStrength,
  };
}

export function cleanOutliersInRecords(
  records: DemandRecord[],
  method: "iqr-winsorize" | "moving-median" | "restore"
): DemandRecord[] {
  if (records.length === 0) return [];
  if (method === "restore") {
    return records.map((r) => ({
      ...r,
      demand: r.rawDemand ?? r.demand,
    }));
  }

  const values = records.map((r) => r.rawDemand ?? r.demand);
  const sorted = [...values].sort((a, b) => a - b);
  const q1 = sorted[Math.floor((values.length - 1) * 0.25)];
  const q3 = sorted[Math.floor((values.length - 1) * 0.75)];
  const iqr = q3 - q1;
  const lower = q1 - 1.5 * iqr;
  const upper = q3 + 1.5 * iqr;

  return records.map((r, i) => {
    const val = r.rawDemand ?? r.demand;
    const flagged = r.isOutlier || val < lower || val > upper;
    if (!flagged) {
      return { ...r, demand: val };
    }
    if (method === "iqr-winsorize") {
      const clamped = Math.round(Math.min(upper, Math.max(lower, val)));
      return { ...r, demand: clamped, isOutlier: true };
    }
    // moving-median
    const windowVals = values.slice(Math.max(0, i - 2), Math.min(values.length, i + 3)).sort((a, b) => a - b);
    const med = windowVals[Math.floor(windowVals.length / 2)];
    return { ...r, demand: Math.round(med), isOutlier: true };
  });
}

function varianceOf(arr: number[]): number {
  if (arr.length < 2) return 0;
  const m = arr.reduce((a, b) => a + b, 0) / arr.length;
  return arr.reduce((a, b) => a + (b - m) * (b - m), 0) / (arr.length - 1);
}

function fitLinearRegression(values: number[]): { slope: number; intercept: number } {
  const n = values.length;
  if (n < 2) return { slope: 0, intercept: values[0] ?? 0 };
  const meanX = (n - 1) / 2;
  const meanY = values.reduce((a, b) => a + b, 0) / n;
  let num = 0;
  let den = 0;
  for (let i = 0; i < n; i++) {
    num += (i - meanX) * (values[i] - meanY);
    den += (i - meanX) * (i - meanX);
  }
  const slope = den > 0 ? num / den : 0;
  const intercept = meanY - slope * meanX;
  return { slope, intercept };
}

// ---------------------------------------------------------------------------
// 2. Classical Time Series Decomposition (Trend, Seasonal, Cyclical, Residual)
// ---------------------------------------------------------------------------
export function decomposeSeries(
  records: DemandRecord[],
  seasonPeriod: number,
  mode: "additive" | "multiplicative"
): DecompositionPoint[] {
  const y = records.map((r) => r.demand);
  const n = y.length;
  if (n === 0) return [];

  const { slope, intercept } = fitLinearRegression(y);
  const linearTrend = y.map((_, i) => intercept + slope * i);

  // Centered Moving Average for smooth Trend+Cycle (TC)
  const half = Math.floor(seasonPeriod / 2);
  const cma: number[] = new Array(n).fill(0);
  for (let i = 0; i < n; i++) {
    if (i >= half && i < n - half) {
      let sum = 0;
      if (seasonPeriod % 2 === 0) {
        sum += 0.5 * y[i - half] + 0.5 * y[i + half];
        for (let k = i - half + 1; k < i + half; k++) sum += y[k];
        cma[i] = sum / seasonPeriod;
      } else {
        for (let k = i - half; k <= i + half; k++) sum += y[k];
        cma[i] = sum / seasonPeriod;
      }
    } else {
      cma[i] = linearTrend[i];
    }
  }

  // Seasonal indices by modulo period
  const periodLen = Math.max(2, seasonPeriod);
  const buckets: number[][] = Array.from({ length: periodLen }, () => []);
  for (let i = 0; i < n; i++) {
    const bucketIdx = i % periodLen;
    if (mode === "additive") {
      buckets[bucketIdx].push(y[i] - cma[i]);
    } else {
      buckets[bucketIdx].push(cma[i] > 0 ? y[i] / cma[i] : 1);
    }
  }

  const rawSeasonal = buckets.map((b) =>
    b.length > 0 ? b.reduce((a, v) => a + v, 0) / b.length : mode === "additive" ? 0 : 1
  );

  // Normalize seasonal indices across populated buckets
  const populatedIndices = buckets
    .map((b, idx) => (b.length > 0 ? rawSeasonal[idx] : null))
    .filter((v): v is number => v !== null);
  const seasonalMean =
    populatedIndices.length > 0
      ? populatedIndices.reduce((a, b) => a + b, 0) / populatedIndices.length
      : mode === "additive"
        ? 0
        : 1;
  const normSeasonal = rawSeasonal.map((s, idx) =>
    buckets[idx].length === 0
      ? mode === "additive"
        ? 0
        : 1
      : mode === "additive"
        ? s - seasonalMean
        : seasonalMean > 0
          ? s / seasonalMean
          : 1
  );

  return records.map((rec, i) => {
    const trend = linearTrend[i];
    const cyclical = cma[i] - trend;
    const seasonalVal = normSeasonal[i % seasonPeriod];
    const seasonalDisplay =
      mode === "additive" ? seasonalVal : trend * (seasonalVal - 1);
    const reconstructed =
      mode === "additive" ? cma[i] + seasonalVal : cma[i] * seasonalVal;
    const residual = y[i] - reconstructed;

    return {
      period: rec.period,
      original: y[i],
      trend,
      seasonal: seasonalDisplay,
      cyclical,
      residual,
    };
  });
}

// ---------------------------------------------------------------------------
// 3. Error Metrics & Confidence Bands
// ---------------------------------------------------------------------------
export function computeErrorMetrics(
  actual: number[],
  predicted: number[],
  evalCount?: number
): ErrorMetrics {
  const n = actual.length;
  const start = evalCount ? Math.max(0, n - evalCount) : 0;
  const sliceA = actual.slice(start);
  const sliceP = predicted.slice(start);
  const m = sliceA.length;

  if (m === 0) {
    return { mae: 0, mse: 0, rmse: 0, mape: 0, smape: 0, r2: 0, bias: 0, trackingSignal: 0 };
  }

  let absSum = 0;
  let sqSum = 0;
  let apeSum = 0;
  let apeCount = 0;
  let sapeSum = 0;
  let sapeCount = 0;
  let errSum = 0;

  for (let i = 0; i < m; i++) {
    const err = sliceA[i] - sliceP[i];
    errSum += err;
    absSum += Math.abs(err);
    sqSum += err * err;
    if (Math.abs(sliceA[i]) > 1e-6) {
      apeSum += Math.abs(err / sliceA[i]);
      apeCount++;
    }
    const denom = (Math.abs(sliceA[i]) + Math.abs(sliceP[i])) / 2;
    if (denom > 1e-6) {
      sapeSum += Math.abs(err) / denom;
      sapeCount++;
    }
  }

  const mae = absSum / m;
  const mse = sqSum / m;
  const rmse = Math.sqrt(mse);
  const mape = apeCount > 0 ? (apeSum / apeCount) * 100 : 0;
  const smape = sapeCount > 0 ? (sapeSum / sapeCount) * 100 : 0;
  const bias = errSum / m;
  const trackingSignal = mae > 1e-6 ? errSum / mae : 0;

  const meanA = sliceA.reduce((a, b) => a + b, 0) / m;
  const ssTot = sliceA.reduce((acc, a) => acc + Math.pow(a - meanA, 2), 0);
  const r2 = ssTot > 1e-6 ? Math.max(-1, 1 - sqSum / ssTot) : 0;

  return { mae, mse, rmse, mape, smape, r2, bias, trackingSignal };
}

function buildBands(forecast: number[], rmse: number) {
  const lower80: number[] = [];
  const upper80: number[] = [];
  const lower95: number[] = [];
  const upper95: number[] = [];

  forecast.forEach((f, idx) => {
    const horizonSpread = Math.sqrt(1 + idx * 0.22);
    const w80 = 1.28 * rmse * horizonSpread;
    const w95 = 1.96 * rmse * horizonSpread;
    lower80.push(Math.max(0, f - w80));
    upper80.push(f + w80);
    lower95.push(Math.max(0, f - w95));
    upper95.push(f + w95);
  });

  return { lower80, upper80, lower95, upper95 };
}

// ---------------------------------------------------------------------------
// 4. Statistical Time Series Forecasting Models
// ---------------------------------------------------------------------------
export function runSMA(
  actual: number[],
  windowSize: number,
  horizon: number,
  backtestSplit: number
): ModelForecastResult {
  const n = actual.length;
  if (n === 0) {
    const emptyForecast = new Array(horizon).fill(0);
    return {
      modelKey: "sma",
      modelName: `移动平均 (SMA-${windowSize})`,
      category: "统计时间序列",
      fitted: [],
      forecast: emptyForecast,
      ...buildBands(emptyForecast, 0),
      residuals: [],
      metrics: computeErrorMetrics([], [], backtestSplit),
      paramsSummary: `窗口期 N = ${windowSize}`,
    };
  }
  const k = Math.max(1, Math.min(windowSize, Math.max(1, n - 1)));
  const fitted: number[] = new Array(n).fill(0);

  for (let i = 0; i < n; i++) {
    if (i === 0) {
      fitted[i] = actual[0];
    } else {
      const start = Math.max(0, i - k);
      const slice = actual.slice(start, i);
      fitted[i] = slice.reduce((a, b) => a + b, 0) / Math.max(1, slice.length);
    }
  }

  const forecast: number[] = [];
  const buffer = [...actual];
  for (let h = 0; h < horizon; h++) {
    const slice = buffer.slice(Math.max(0, buffer.length - k));
    const next = slice.reduce((a, b) => a + b, 0) / Math.max(1, slice.length);
    forecast.push(next);
    buffer.push(next);
  }

  const metrics = computeErrorMetrics(actual, fitted, backtestSplit);
  const bands = buildBands(forecast, metrics.rmse);

  return {
    modelKey: "sma",
    modelName: `移动平均 (SMA-${k})`,
    category: "统计时间序列",
    fitted,
    forecast,
    ...bands,
    residuals: actual.map((a, i) => a - fitted[i]),
    metrics,
    paramsSummary: `窗口期 N = ${k}`,
  };
}

export function runSES(
  actual: number[],
  alpha: number,
  horizon: number,
  backtestSplit: number
): ModelForecastResult {
  const n = actual.length;
  if (n === 0) {
    const emptyForecast = new Array(horizon).fill(0);
    return {
      modelKey: "ses",
      modelName: "一次指数平滑 (SES)",
      category: "统计时间序列",
      fitted: [],
      forecast: emptyForecast,
      ...buildBands(emptyForecast, 0),
      residuals: [],
      metrics: computeErrorMetrics([], [], backtestSplit),
      paramsSummary: `α = ${alpha.toFixed(2)}`,
    };
  }
  const fitted: number[] = [actual[0]];
  let level = actual[0];

  for (let i = 1; i < n; i++) {
    fitted.push(level);
    level = alpha * actual[i] + (1 - alpha) * level;
  }

  const forecast = new Array(horizon).fill(Math.max(0, level));
  const metrics = computeErrorMetrics(actual, fitted, backtestSplit);
  const bands = buildBands(forecast, metrics.rmse);

  return {
    modelKey: "ses",
    modelName: "一次指数平滑 (SES)",
    category: "统计时间序列",
    fitted,
    forecast,
    ...bands,
    residuals: actual.map((a, i) => a - fitted[i]),
    metrics,
    paramsSummary: `α = ${alpha.toFixed(2)}`,
  };
}

export function runHoltLinear(
  actual: number[],
  alpha: number,
  beta: number,
  horizon: number,
  backtestSplit: number
): ModelForecastResult {
  const n = actual.length;
  if (n === 0) {
    const emptyForecast = new Array(horizon).fill(0);
    return {
      modelKey: "holt",
      modelName: "Holt 线性趋势平滑",
      category: "统计时间序列",
      fitted: [],
      forecast: emptyForecast,
      ...buildBands(emptyForecast, 0),
      residuals: [],
      metrics: computeErrorMetrics([], [], backtestSplit),
      paramsSummary: `α = ${alpha.toFixed(2)}, β = ${beta.toFixed(2)}`,
    };
  }
  let level = actual[0];
  let trend = n > 1 ? actual[1] - actual[0] : 0;
  const fitted: number[] = [actual[0]];

  for (let i = 1; i < n; i++) {
    const f = level + trend;
    fitted.push(Math.max(0, f));
    const prevLevel = level;
    level = alpha * actual[i] + (1 - alpha) * (level + trend);
    trend = beta * (level - prevLevel) + (1 - beta) * trend;
  }

  const forecast: number[] = [];
  for (let h = 1; h <= horizon; h++) {
    forecast.push(Math.max(0, level + h * trend));
  }

  const metrics = computeErrorMetrics(actual, fitted, backtestSplit);
  const bands = buildBands(forecast, metrics.rmse);

  return {
    modelKey: "holt",
    modelName: "Holt 线性趋势平滑",
    category: "统计时间序列",
    fitted,
    forecast,
    ...bands,
    residuals: actual.map((a, i) => a - fitted[i]),
    metrics,
    paramsSummary: `α = ${alpha.toFixed(2)}, β = ${beta.toFixed(2)}`,
  };
}

export function runHoltWinters(
  actual: number[],
  seasonPeriod: number,
  alpha: number,
  beta: number,
  gamma: number,
  mode: "additive" | "multiplicative",
  horizon: number,
  backtestSplit: number
): ModelForecastResult {
  const n = actual.length;
  const m = Math.min(seasonPeriod, Math.floor(n / 2));
  if (m < 2) {
    return runHoltLinear(actual, alpha, beta, horizon, backtestSplit);
  }

  // Initialize level, trend, and seasonal components from first season
  const firstSeasonMean = actual.slice(0, m).reduce((a, b) => a + b, 0) / m;
  const secondSeasonMean =
    actual.slice(m, Math.min(2 * m, n)).reduce((a, b) => a + b, 0) /
    Math.max(1, Math.min(m, n - m));

  let level = firstSeasonMean;
  let trend = (secondSeasonMean - firstSeasonMean) / m;
  const seasonals: number[] = [];
  for (let i = 0; i < m; i++) {
    seasonals.push(
      mode === "additive"
        ? actual[i] - firstSeasonMean
        : firstSeasonMean > 0
          ? actual[i] / firstSeasonMean
          : 1
    );
  }

  const fitted: number[] = [];
  for (let i = 0; i < n; i++) {
    const sIdx = i % m;
    const sPrev = seasonals[sIdx];
    const pred =
      mode === "additive" ? level + trend + sPrev : (level + trend) * sPrev;
    fitted.push(Math.max(0, pred));

    const y = actual[i];
    const prevLevel = level;
    if (mode === "additive") {
      level = alpha * (y - sPrev) + (1 - alpha) * (level + trend);
      trend = beta * (level - prevLevel) + (1 - beta) * trend;
      seasonals[sIdx] = gamma * (y - level) + (1 - gamma) * sPrev;
    } else {
      const safeS = Math.abs(sPrev) > 1e-4 ? sPrev : 1;
      level = alpha * (y / safeS) + (1 - alpha) * (level + trend);
      trend = beta * (level - prevLevel) + (1 - beta) * trend;
      const safeL = Math.abs(level) > 1e-4 ? level : 1;
      seasonals[sIdx] = gamma * (y / safeL) + (1 - gamma) * sPrev;
    }
  }

  const forecast: number[] = [];
  for (let h = 1; h <= horizon; h++) {
    const sIdx = (n + h - 1) % m;
    const val =
      mode === "additive"
        ? level + h * trend + seasonals[sIdx]
        : (level + h * trend) * seasonals[sIdx];
    forecast.push(Math.max(0, val));
  }

  const metrics = computeErrorMetrics(actual, fitted, backtestSplit);
  const bands = buildBands(forecast, metrics.rmse);

  return {
    modelKey: "holtWinters",
    modelName: `Holt-Winters (${mode === "additive" ? "加性" : "乘性"})`,
    category: "统计时间序列",
    fitted,
    forecast,
    ...bands,
    residuals: actual.map((a, i) => a - fitted[i]),
    metrics,
    paramsSummary: `α=${alpha.toFixed(2)}, β=${beta.toFixed(2)}, γ=${gamma.toFixed(2)}`,
  };
}

// OLS matrix solver (Gaussian elimination with partial pivoting)
function solveOLS(X: number[][], y: number[], ridgeLambda = 1e-2): number[] {
  const n = X.length;
  const p = X[0]?.length ?? 0;
  if (n === 0 || p === 0) return [];

  const XtX: number[][] = Array.from({ length: p }, () => new Array(p).fill(0));
  const Xty: number[] = new Array(p).fill(0);

  for (let i = 0; i < n; i++) {
    for (let j = 0; j < p; j++) {
      Xty[j] += X[i][j] * y[i];
      for (let k = 0; k < p; k++) {
        XtX[j][k] += X[i][j] * X[i][k];
      }
    }
  }
  for (let j = 0; j < p; j++) {
    XtX[j][j] += ridgeLambda;
  }

  // Augment [XtX | Xty]
  const aug = XtX.map((row, i) => [...row, Xty[i]]);
  for (let col = 0; col < p; col++) {
    let maxRow = col;
    for (let r = col + 1; r < p; r++) {
      if (Math.abs(aug[r][col]) > Math.abs(aug[maxRow][col])) maxRow = r;
    }
    [aug[col], aug[maxRow]] = [aug[maxRow], aug[col]];
    const pivot = Math.abs(aug[col][col]) > 1e-10 ? aug[col][col] : 1e-10;
    for (let c = col; c <= p; c++) aug[col][c] /= pivot;
    for (let r = 0; r < p; r++) {
      if (r !== col) {
        const factor = aug[r][col];
        for (let c = col; c <= p; c++) aug[r][c] -= factor * aug[col][c];
      }
    }
  }
  return aug.map((row) => row[p]);
}

export function runARIMA(
  actual: number[],
  p: number,
  d: number,
  q: number,
  seasonPeriod: number,
  horizon: number,
  backtestSplit: number
): ModelForecastResult {
  const n = actual.length;
  const arOrder = Math.max(1, Math.min(p, Math.max(1, Math.min(4, n - 3))));
  const maOrder = Math.max(0, Math.min(q, 2));
  const useSeasonalLag = n > seasonPeriod + arOrder + 2;
  const startIdx = useSeasonalLag ? Math.max(arOrder, seasonPeriod) : arOrder;

  // Fallback safely for very short series (e.g., < 6 periods imported via CSV)
  if (n < startIdx + 3) {
    const fallback = runHoltLinear(actual, 0.35, 0.15, horizon, backtestSplit);
    return {
      ...fallback,
      modelKey: "arima",
      modelName: `SARIMA(${p},${d},${q})`,
      paramsSummary: `短序列自适应降维 · AR(${arOrder}), I(${d}), MA(${q})`,
    };
  }

  // Difference if d >= 1
  const series =
    d === 1 ? actual.map((v, i) => (i === 0 ? 0 : v - actual[i - 1])) : [...actual];

  // Build AR + optional seasonal lag regression matrix
  const X: number[][] = [];
  const Y: number[] = [];

  for (let i = startIdx; i < n; i++) {
    const row = [1];
    for (let lag = 1; lag <= arOrder; lag++) {
      row.push(series[i - lag]);
    }
    if (useSeasonalLag) {
      row.push(series[i - seasonPeriod]);
    }
    X.push(row);
    Y.push(series[i]);
  }

  const beta = solveOLS(X, Y, 0.5);
  const fitted: number[] = new Array(n).fill(0);
  const residSeries: number[] = new Array(n).fill(0);

  for (let i = 0; i < n; i++) {
    if (i < startIdx) {
      fitted[i] = actual[i];
    } else {
      const row = [1];
      for (let lag = 1; lag <= arOrder; lag++) row.push(series[i - lag]);
      if (useSeasonalLag) row.push(series[i - seasonPeriod]);
      let predDiff = row.reduce((acc, v, j) => acc + v * (beta[j] ?? 0), 0);
      // MA residual smoothing term
      if (maOrder > 0) {
        const maAdj =
          0.25 * (residSeries[i - 1] ?? 0) +
          (maOrder > 1 ? 0.12 * (residSeries[i - 2] ?? 0) : 0);
        predDiff += maAdj;
      }
      const predLevel = d === 1 ? actual[i - 1] + predDiff : predDiff;
      fitted[i] = Math.max(0, Number.isFinite(predLevel) ? predLevel : actual[i]);
      residSeries[i] = series[i] - predDiff;
    }
  }

  const forecast: number[] = [];
  const extSeries = [...series];
  const extActual = [...actual];

  for (let h = 0; h < horizon; h++) {
    const idx = extSeries.length;
    const row = [1];
    for (let lag = 1; lag <= arOrder; lag++) {
      row.push(extSeries[idx - lag] ?? 0);
    }
    if (useSeasonalLag) {
      row.push(extSeries[idx - seasonPeriod] ?? 0);
    }
    const nextDiff = row.reduce((acc, v, j) => acc + v * (beta[j] ?? 0), 0);
    const rawLevel = d === 1 ? extActual[extActual.length - 1] + nextDiff : nextDiff;
    const nextLevel = Math.max(0, Number.isFinite(rawLevel) ? rawLevel : extActual[extActual.length - 1]);
    extSeries.push(Number.isFinite(nextDiff) ? nextDiff : 0);
    extActual.push(nextLevel);
    forecast.push(nextLevel);
  }

  const metrics = computeErrorMetrics(actual, fitted, backtestSplit);
  const bands = buildBands(forecast, metrics.rmse);

  return {
    modelKey: "arima",
    modelName: `SARIMA(${p},${d},${q})`,
    category: "统计时间序列",
    fitted,
    forecast,
    ...bands,
    residuals: actual.map((a, i) => a - fitted[i]),
    metrics,
    paramsSummary: useSeasonalLag
      ? `AR(${p}), I(${d}), MA(${q}) + S(${seasonPeriod})`
      : `AR(${arOrder}), I(${d}), MA(${q})`,
  };
}

// ---------------------------------------------------------------------------
// 5. Machine Learning Models (Feature Engineering + Random Forest & XGBoost)
// ---------------------------------------------------------------------------
interface FeatureRow {
  features: number[];
  target: number;
}

function extractMonthIndex(period: string, fallbackIdx: number): number {
  const parts = period.split(/[-/]/);
  const parsed = parts.length >= 2 ? Number(parts[1]) : NaN;
  if (Number.isFinite(parsed) && parsed >= 1 && parsed <= 12) {
    return parsed;
  }
  return (fallbackIdx % 12) + 1;
}

function buildFeatureDataset(
  records: DemandRecord[],
  mlParams: MachineLearningParams
): { rows: FeatureRow[]; featureNames: string[]; validFrom: number } {
  const n = records.length;
  const lagMax = Math.min(Math.max(2, mlParams.lagOrder), Math.max(1, n - 2));
  const featureNames: string[] = [
    "滞后1期需求(Lag-1)",
    "滞后2期需求(Lag-2)",
    "3期滚动均值(MA-3)",
    "同比滞后(Lag-12)",
    "季节正弦(Sin-M)",
    "季节余弦(Cos-M)",
    "时间趋势索引(t)",
  ];
  if (mlParams.includePriceFeature) featureNames.push("销售单价(Price)");
  if (mlParams.includePromoFeature) featureNames.push("促销强度(Promo)");
  if (mlParams.includeHolidayFeature) featureNames.push("节假日标志(Holiday)");

  const rows: FeatureRow[] = [];
  const validFrom = lagMax;

  for (let i = validFrom; i < n; i++) {
    const rec = records[i];
    const month = extractMonthIndex(rec.period, i);
    const lag1 = records[i - 1]?.demand ?? rec.demand;
    const lag2 = records[i - 2]?.demand ?? lag1;
    const lag3 = records[i - 3]?.demand ?? lag2;
    const ma3 = (lag1 + lag2 + lag3) / 3;
    const lag12 = i >= 12 ? records[i - 12].demand : ma3;
    const sinM = Math.sin((2 * Math.PI * month) / 12);
    const cosM = Math.cos((2 * Math.PI * month) / 12);

    const feat = [lag1, lag2, ma3, lag12, sinM, cosM, i];
    if (mlParams.includePriceFeature) feat.push(rec.price);
    if (mlParams.includePromoFeature) feat.push(rec.promoIndex);
    if (mlParams.includeHolidayFeature) feat.push(rec.isHoliday ? 1 : 0);

    rows.push({ features: feat, target: rec.demand });
  }

  return { rows, featureNames, validFrom };
}

interface TreeNode {
  featureIdx?: number;
  threshold?: number;
  left?: TreeNode;
  right?: TreeNode;
  value?: number;
}

function trainRegressionTree(
  rows: FeatureRow[],
  depth: number,
  maxDepth: number,
  featureSubsetRatio: number,
  seed: number,
  featureSplitCounts: number[]
): TreeNode {
  if (rows.length <= 3 || depth >= maxDepth) {
    const avg = rows.reduce((a, r) => a + r.target, 0) / Math.max(1, rows.length);
    return { value: avg };
  }

  const numFeatures = rows[0].features.length;
  const candidateFeatures: number[] = [];
  for (let f = 0; f < numFeatures; f++) {
    const hash = Math.abs(Math.sin(seed * 31 + depth * 17 + f * 97));
    if (featureSubsetRatio >= 0.99 || hash < featureSubsetRatio) {
      candidateFeatures.push(f);
    }
  }
  if (candidateFeatures.length === 0) candidateFeatures.push(seed % numFeatures);

  let bestFeature = -1;
  let bestThreshold = 0;
  let bestSSE = Infinity;
  let bestLeft: FeatureRow[] = [];
  let bestRight: FeatureRow[] = [];

  for (const fIdx of candidateFeatures) {
    const vals = Array.from(new Set(rows.map((r) => r.features[fIdx]))).sort((a, b) => a - b);
    if (vals.length < 2) continue;

    // Sample up to 8 quantiles for fast interactive performance
    const step = Math.max(1, Math.floor(vals.length / 8));
    for (let k = 0; k < vals.length - 1; k += step) {
      const thresh = (vals[k] + vals[k + 1]) / 2;
      const left: FeatureRow[] = [];
      const right: FeatureRow[] = [];
      for (const r of rows) {
        if (r.features[fIdx] <= thresh) left.push(r);
        else right.push(r);
      }
      if (left.length === 0 || right.length === 0) continue;

      const meanL = left.reduce((a, r) => a + r.target, 0) / left.length;
      const meanR = right.reduce((a, r) => a + r.target, 0) / right.length;
      const sse =
        left.reduce((a, r) => a + Math.pow(r.target - meanL, 2), 0) +
        right.reduce((a, r) => a + Math.pow(r.target - meanR, 2), 0);

      if (sse < bestSSE) {
        bestSSE = sse;
        bestFeature = fIdx;
        bestThreshold = thresh;
        bestLeft = left;
        bestRight = right;
      }
    }
  }

  if (bestFeature === -1) {
    const avg = rows.reduce((a, r) => a + r.target, 0) / rows.length;
    return { value: avg };
  }

  featureSplitCounts[bestFeature] += 1 / (depth + 1);
  return {
    featureIdx: bestFeature,
    threshold: bestThreshold,
    left: trainRegressionTree(
      bestLeft,
      depth + 1,
      maxDepth,
      featureSubsetRatio,
      seed + 13,
      featureSplitCounts
    ),
    right: trainRegressionTree(
      bestRight,
      depth + 1,
      maxDepth,
      featureSubsetRatio,
      seed + 29,
      featureSplitCounts
    ),
  };
}

function predictTree(node: TreeNode, features: number[]): number {
  if (node.value !== undefined) return node.value;
  if (node.featureIdx === undefined || node.threshold === undefined) return 0;
  if (features[node.featureIdx] <= node.threshold) {
    return node.left ? predictTree(node.left, features) : 0;
  }
  return node.right ? predictTree(node.right, features) : 0;
}

function forecastMLIterative(
  records: DemandRecord[],
  mlParams: MachineLearningParams,
  horizon: number,
  predictFn: (features: number[]) => number
): number[] {
  const n = records.length;
  if (n === 0) return new Array(horizon).fill(0);
  const lastPeriod = records[n - 1].period;
  const parts = lastPeriod.split(/[-/]/).map(Number);
  const hasYM = parts.length >= 2 && Number.isFinite(parts[0]) && Number.isFinite(parts[1]);
  const y0 = hasYM ? parts[0] : 2026;
  const m0 = hasYM ? parts[1] : ((n - 1) % 12) + 1;
  const avgPrice = records.reduce((a, r) => a + r.price, 0) / n;

  const demandHistory = records.map((r) => r.demand);
  const forecast: number[] = [];

  for (let h = 1; h <= horizon; h++) {
    const totalM = y0 * 12 + (m0 - 1) + h;
    const month = (((totalM % 12) + 12) % 12) + 1;
    const curIdx = n - 1 + h;

    const len = demandHistory.length;
    const lag1 = demandHistory[len - 1] ?? 0;
    const lag2 = demandHistory[len - 2] ?? lag1;
    const lag3 = demandHistory[len - 3] ?? lag2;
    const ma3 = (lag1 + lag2 + lag3) / 3;
    const lag12 = len >= 12 ? demandHistory[len - 12] : ma3;
    const sinM = Math.sin((2 * Math.PI * month) / 12);
    const cosM = Math.cos((2 * Math.PI * month) / 12);

    // Reference typical seasonal promo/holiday from prior year same month if available
    const sameMonthHist = records.filter((r, idx) => extractMonthIndex(r.period, idx) === month);
    const refRec = sameMonthHist[sameMonthHist.length - 1];

    const feat = [lag1, lag2, ma3, lag12, sinM, cosM, curIdx];
    if (mlParams.includePriceFeature) feat.push(refRec?.price ?? avgPrice);
    if (mlParams.includePromoFeature) feat.push(refRec?.promoIndex ?? 0.2);
    if (mlParams.includeHolidayFeature) feat.push(refRec?.isHoliday ? 1 : 0);

    const pred = Math.max(0, predictFn(feat));
    demandHistory.push(pred);
    forecast.push(pred);
  }

  return forecast;
}

export function runRandomForest(
  records: DemandRecord[],
  mlParams: MachineLearningParams,
  horizon: number,
  backtestSplit: number
): ModelForecastResult {
  const actual = records.map((r) => r.demand);
  const { rows, featureNames, validFrom } = buildFeatureDataset(records, mlParams);
  if (rows.length === 0) {
    const fallback = runHoltLinear(actual, 0.35, 0.15, horizon, backtestSplit);
    return {
      ...fallback,
      modelKey: "randomForest",
      modelName: "随机森林 (Random Forest)",
      category: "机器学习",
      featureImportance: featureNames.map((feature, i) => ({
        feature,
        importance: i === 0 ? 100 : 0,
      })),
      paramsSummary: "短序列自适应回归回退",
    };
  }
  const numTrees = Math.max(8, Math.min(mlParams.rfTrees, 50));
  const maxDepth = Math.max(2, Math.min(mlParams.rfMaxDepth, 6));
  const featureImportanceRaw = new Array(featureNames.length).fill(0);

  // Also blend a gentle linear trend anchor so RF extrapolates rising trends accurately
  const { slope, intercept } = fitLinearRegression(actual);

  const trees: TreeNode[] = [];
  for (let t = 0; t < numTrees; t++) {
    // Deterministic bootstrap sample
    const sample: FeatureRow[] = [];
    for (let i = 0; i < rows.length; i++) {
      const idx = Math.floor(
        Math.abs(Math.sin((t + 1) * 7919 + i * 104729)) * rows.length
      ) % rows.length;
      sample.push(rows[idx]);
    }
    trees.push(trainRegressionTree(sample, 0, maxDepth, 0.7, t + 1, featureImportanceRaw));
  }

  const predictRF = (feat: number[]) => {
    const treeAvg = trees.reduce((acc, tree) => acc + predictTree(tree, feat), 0) / trees.length;
    const tIdx = feat[6];
    const trendVal = intercept + slope * tIdx;
    return 0.78 * treeAvg + 0.22 * trendVal;
  };

  const fitted = records.map((rec, i) => {
    if (i < validFrom) return rec.demand;
    const row = rows[i - validFrom];
    return Math.max(0, predictRF(row.features));
  });

  const forecast = forecastMLIterative(records, mlParams, horizon, predictRF);
  const metrics = computeErrorMetrics(actual, fitted, backtestSplit);
  const bands = buildBands(forecast, metrics.rmse);

  const totalImp = featureImportanceRaw.reduce((a, b) => a + b, 0) || 1;
  const featureImportance = featureNames
    .map((feature, idx) => ({
      feature,
      importance: (featureImportanceRaw[idx] / totalImp) * 100,
    }))
    .sort((a, b) => b.importance - a.importance);

  return {
    modelKey: "randomForest",
    modelName: "随机森林 (Random Forest)",
    category: "机器学习",
    fitted,
    forecast,
    ...bands,
    residuals: actual.map((a, i) => a - fitted[i]),
    metrics,
    featureImportance,
    paramsSummary: `树数量=${numTrees}, 最大深度=${maxDepth}`,
  };
}

export function runXGBoost(
  records: DemandRecord[],
  mlParams: MachineLearningParams,
  horizon: number,
  backtestSplit: number
): ModelForecastResult {
  const actual = records.map((r) => r.demand);
  const { rows, featureNames, validFrom } = buildFeatureDataset(records, mlParams);
  if (rows.length === 0) {
    const fallback = runHoltLinear(actual, 0.35, 0.15, horizon, backtestSplit);
    return {
      ...fallback,
      modelKey: "xgboost",
      modelName: "XGBoost 梯度提升树",
      category: "机器学习",
      featureImportance: featureNames.map((feature, i) => ({
        feature,
        importance: i === 0 ? 100 : 0,
      })),
      paramsSummary: "短序列自适应回归回退",
    };
  }
  const nEstimators = Math.max(10, Math.min(mlParams.xgbEstimators, 60));
  const lr = Math.max(0.03, Math.min(mlParams.xgbLearningRate, 0.35));
  const featureImportanceRaw = new Array(featureNames.length).fill(0);

  // Base linear trend initialization (residual boosting handles non-linear seasonal & promo lifts)
  const { slope, intercept } = fitLinearRegression(actual);
  const basePreds = rows.map((r) => intercept + slope * r.features[6]);
  const currentPreds = [...basePreds];
  const boostedTrees: TreeNode[] = [];

  for (let m = 0; m < nEstimators; m++) {
    const residualRows: FeatureRow[] = rows.map((r, idx) => ({
      features: r.features,
      target: r.target - currentPreds[idx],
    }));
    const tree = trainRegressionTree(
      residualRows,
      0,
      3,
      0.85,
      m + 100,
      featureImportanceRaw
    );
    boostedTrees.push(tree);
    for (let idx = 0; idx < rows.length; idx++) {
      currentPreds[idx] += lr * predictTree(tree, rows[idx].features);
    }
  }

  const predictXGB = (feat: number[]) => {
    let pred = intercept + slope * feat[6];
    for (const tree of boostedTrees) {
      pred += lr * predictTree(tree, feat);
    }
    return Math.max(0, pred);
  };

  const fitted = records.map((rec, i) => {
    if (i < validFrom) return rec.demand;
    return predictXGB(rows[i - validFrom].features);
  });

  const forecast = forecastMLIterative(records, mlParams, horizon, predictXGB);
  const metrics = computeErrorMetrics(actual, fitted, backtestSplit);
  const bands = buildBands(forecast, metrics.rmse);

  const totalImp = featureImportanceRaw.reduce((a, b) => a + b, 0) || 1;
  const featureImportance = featureNames
    .map((feature, idx) => ({
      feature,
      importance: (featureImportanceRaw[idx] / totalImp) * 100,
    }))
    .sort((a, b) => b.importance - a.importance);

  return {
    modelKey: "xgboost",
    modelName: "XGBoost 梯度提升树",
    category: "机器学习",
    fitted,
    forecast,
    ...bands,
    residuals: actual.map((a, i) => a - fitted[i]),
    metrics,
    featureImportance,
    paramsSummary: `学习率=${lr.toFixed(2)}, 迭代树=${nEstimators}`,
  };
}

// ---------------------------------------------------------------------------
// 6. Ensemble Combination & Scenario + Supply Chain Planning
// ---------------------------------------------------------------------------
export function buildEnsembleModel(
  models: Record<string, ModelForecastResult>,
  weights: EnsembleWeights,
  actual: number[],
  backtestSplit: number
): ModelForecastResult {
  const keys = [
    { key: "sma", w: weights.sma },
    { key: "holtWinters", w: weights.holtWinters },
    { key: "arima", w: weights.arima },
    { key: "randomForest", w: weights.randomForest },
    { key: "xgboost", w: weights.xgboost },
  ];

  const sumW = keys.reduce((a, k) => a + Math.max(0, k.w), 0) || 1;
  const norm = keys.map((k) => ({ ...k, nw: Math.max(0, k.w) / sumW }));

  const first = models[norm[0].key];
  const n = first.fitted.length;
  const h = first.forecast.length;

  const fitted = new Array(n).fill(0);
  const forecast = new Array(h).fill(0);

  for (const item of norm) {
    const m = models[item.key];
    if (!m || item.nw <= 0) continue;
    for (let i = 0; i < n; i++) fitted[i] += m.fitted[i] * item.nw;
    for (let i = 0; i < h; i++) forecast[i] += m.forecast[i] * item.nw;
  }

  const metrics = computeErrorMetrics(actual, fitted, backtestSplit);
  const bands = buildBands(forecast, metrics.rmse);

  return {
    modelKey: "ensemble",
    modelName: "加权组合预测 (Ensemble)",
    category: "组合预测",
    fitted,
    forecast,
    ...bands,
    residuals: actual.map((a, i) => a - fitted[i]),
    metrics,
    paramsSummary: norm
      .filter((k) => k.nw > 0.01)
      .map((k) => `${k.key}:${(k.nw * 100).toFixed(0)}%`)
      .join(" / "),
  };
}

export function computeOptimalWeights(
  models: Record<string, ModelForecastResult>
): EnsembleWeights {
  const keys: Array<keyof EnsembleWeights> = [
    "sma",
    "holtWinters",
    "arima",
    "randomForest",
    "xgboost",
  ];
  const invRmse = keys.map((k) => {
    const rmse = models[k]?.metrics.rmse || 100;
    return 1 / Math.pow(Math.max(1, rmse), 2);
  });
  const total = invRmse.reduce((a, b) => a + b, 0) || 1;
  const rounded = invRmse.map((v) => Number((v / total).toFixed(2)));
  const maxIdx = rounded.reduce((best, val, i, arr) => (val > arr[best] ? i : best), 0);
  const sumOthers = rounded.reduce((acc, v, i) => (i === maxIdx ? acc : acc + v), 0);
  rounded[maxIdx] = Number(Math.max(0, 1 - sumOthers).toFixed(2));
  return {
    sma: rounded[0],
    holtWinters: rounded[1],
    arima: rounded[2],
    randomForest: rounded[3],
    xgboost: rounded[4],
  };
}

export function applyScenarioSimulation(
  baselineForecast: number[],
  forecastPeriods: string[],
  scenario: ScenarioConfig
): number[] {
  return baselineForecast.map((val, idx) => {
    const monthNum = Number(forecastPeriods[idx]?.split("-")[1] ?? (idx % 12) + 1);
    const isPeakSeason = monthNum === 6 || monthNum === 9 || monthNum === 10 || monthNum === 11 || monthNum === 1;

    // Price elasticity multiplier: (1 + dP)^elasticity
    const priceFactor = Math.pow(
      Math.max(0.5, 1 + scenario.priceChangePct / 100),
      scenario.priceElasticity
    );

    // Promo boost lift (diminishing marginal lift)
    const promoFactor = 1 + (scenario.promoBoostPct / 100) * 0.45;

    // Peak season sensitivity
    const seasonFactor = isPeakSeason ? scenario.peakSeasonAmplifier : 1;

    // Demand shock window
    const step = idx + 1;
    const inShock =
      step >= scenario.shockStartOffset &&
      step < scenario.shockStartOffset + scenario.shockDuration;
    const shockFactor = inShock ? 1 + scenario.supplyShockPct / 100 : 1;

    return Math.max(0, val * priceFactor * promoFactor * seasonFactor * shockFactor);
  });
}

// Inverse normal CDF approximation for Safety Stock z-score
export function zScoreForServiceLevel(sl: number): number {
  const clamped = Math.min(0.995, Math.max(0.75, sl));
  const table: Array<[number, number]> = [
    [0.80, 0.842],
    [0.85, 1.036],
    [0.90, 1.282],
    [0.92, 1.405],
    [0.94, 1.555],
    [0.95, 1.645],
    [0.96, 1.751],
    [0.97, 1.881],
    [0.98, 2.054],
    [0.99, 2.326],
  ];
  let bestZ = 1.645;
  let minDiff = Infinity;
  for (const [p, z] of table) {
    if (Math.abs(p - clamped) < minDiff) {
      minDiff = Math.abs(p - clamped);
      bestZ = z;
    }
  }
  return bestZ;
}

export interface SafetyStockSensitivityPoint {
  leadTimeStd: number;
  fixedSafetyStock: number;
  variableSafetyStock: number;
  extraBuffer: number;
  extraBufferPct: number;
  reorderPoint: number;
  demandRiskSharePct: number;
  leadTimeRiskSharePct: number;
  extraHoldingCost: number;
}

export function computeSafetyStockWithLeadTimeVar(
  avgDemand: number,
  demandStdError: number,
  meanLeadTime: number,
  leadTimeStd: number,
  serviceLevel: number,
  unitCost: number,
  holdingCostRate: number,
  horizonLength: number
): SafetyStockSensitivityPoint {
  const z = zScoreForServiceLevel(serviceLevel);
  const L = Math.max(0.1, meanLeadTime);
  const sigmaD = Math.max(0, demandStdError);
  const sigmaL = Math.max(0, leadTimeStd);
  const D = Math.max(0, avgDemand);

  const demandVarComponent = L * sigmaD * sigmaD;
  const leadTimeVarComponent = D * D * sigmaL * sigmaL;
  const totalVar = demandVarComponent + leadTimeVarComponent;

  const fixedSafetyStock = z * sigmaD * Math.sqrt(L);
  const variableSafetyStock = z * Math.sqrt(totalVar);
  const extraBuffer = Math.max(0, variableSafetyStock - fixedSafetyStock);
  const extraBufferPct =
    fixedSafetyStock > 0 ? (extraBuffer / fixedSafetyStock) * 100 : 0;
  const reorderPoint = D * L + variableSafetyStock;

  const demandRiskSharePct =
    totalVar > 0 ? (demandVarComponent / totalVar) * 100 : 100;
  const leadTimeRiskSharePct =
    totalVar > 0 ? (leadTimeVarComponent / totalVar) * 100 : 0;

  const monthlyHoldingPerUnit = (unitCost * holdingCostRate) / 12;
  const extraHoldingCost =
    extraBuffer * monthlyHoldingPerUnit * Math.max(1, horizonLength);

  return {
    leadTimeStd: sigmaL,
    fixedSafetyStock,
    variableSafetyStock,
    extraBuffer,
    extraBufferPct,
    reorderPoint,
    demandRiskSharePct,
    leadTimeRiskSharePct,
    extraHoldingCost,
  };
}

export function computeSupplyChainPlan(
  forecast: number[],
  rmse: number,
  dataset: CaseStudyDataset,
  leadTimeOverride?: number,
  serviceLevelOverride?: number
): SupplyChainPlanSummary {
  const L = leadTimeOverride ?? dataset.leadTimePeriods;
  const sl = serviceLevelOverride ?? dataset.serviceLevel;
  const z = zScoreForServiceLevel(sl);

  const avgForecastDemand =
    forecast.reduce((a, b) => a + b, 0) / Math.max(1, forecast.length);
  const peakForecastDemand = Math.max(...forecast, 0);
  const totalHorizonDemand = forecast.reduce((a, b) => a + b, 0);

  const safetyStock = z * rmse * Math.sqrt(L);
  const reorderPoint = avgForecastDemand * L + safetyStock;

  // Annualized EOQ = sqrt(2 * D_annual * S / H)
  const annualDemand = avgForecastDemand * 12;
  const annualHoldingCostPerUnit = dataset.unitCost * dataset.holdingCostRate;
  const eoq = Math.sqrt(
    (2 * annualDemand * dataset.orderingCost) / Math.max(1, annualHoldingCostPerUnit)
  );

  const recommendedFirstOrder = Math.max(
    forecast[0] ?? avgForecastDemand,
    Math.round(forecast[0] + safetyStock * 0.25)
  );
  const estimatedHoldingCost =
    (eoq / 2 + safetyStock) * (annualHoldingCostPerUnit / 12) * forecast.length;
  const stockoutRiskPct = Math.max(0.5, (1 - sl) * 100);

  return {
    avgForecastDemand,
    peakForecastDemand,
    demandStdError: rmse,
    safetyStock,
    reorderPoint,
    eoq,
    totalHorizonDemand,
    recommendedFirstOrder,
    estimatedHoldingCost,
    stockoutRiskPct,
  };
}

export function getFuturePeriods(lastPeriod: string, horizon: number): string[] {
  const parts = lastPeriod.split(/[-/]/).map(Number);
  const hasYM = parts.length >= 2 && Number.isFinite(parts[0]) && Number.isFinite(parts[1]) && parts[1] >= 1 && parts[1] <= 12;
  const out: string[] = [];
  if (!hasYM) {
    for (let i = 1; i <= horizon; i++) {
      out.push(`F+${i}`);
    }
    return out;
  }
  const [y, m] = parts;
  for (let i = 1; i <= horizon; i++) {
    const total = y * 12 + (m - 1) + i;
    const ny = Math.floor(total / 12);
    const nm = (total % 12) + 1;
    out.push(`${ny}-${String(nm).padStart(2, "0")}`);
  }
  return out;
}

export function generatePythonForecastCode(
  dataset: CaseStudyDataset,
  records: DemandRecord[],
  tsParams: TimeSeriesParams,
  mlParams: MachineLearningParams,
  selectedModelKey: string
): string {
  const isHwOnly = selectedModelKey === "Holt-Winters";
  const isMlOnly = selectedModelKey === "XGBoost + RF";
  const fullVals = records.map((r) => r.demand).join(", ");

  const lines: string[] = [
    `"""`,
    `Supply Chain Demand Forecasting Studio - Runnable Python Forecasting Script`,
    `Case: ${dataset.code} (${records.length} periods) | Mode: ${selectedModelKey}`,
    `Dependencies: pip install numpy pandas matplotlib statsmodels scikit-learn`,
    `"""`,
    `import json`,
    `import numpy as np`,
    `import pandas as pd`,
    `import matplotlib.pyplot as plt`,
    `from sklearn.metrics import mean_absolute_error, mean_squared_error`,
  ];

  if (!isMlOnly) {
    lines.push(`from statsmodels.tsa.holtwinters import ExponentialSmoothing`);
  }
  if (selectedModelKey === "Holt-Winters + SARIMA + RF") {
    lines.push(`from statsmodels.tsa.statespace.sarimax import SARIMAX`);
  }
  if (!isHwOnly) {
    lines.push(`from sklearn.ensemble import RandomForestRegressor, GradientBoostingRegressor`);
  }

  lines.push(
    ``,
    `# 1. Load Full Historical Demand Series (${records.length} periods)`,
    `demand_values = [${fullVals}]`,
    `demand_series = pd.Series(demand_values, dtype=float)`,
    `horizon = ${tsParams.horizon}`,
    `season_period = ${dataset.seasonPeriod}`,
    `n_hist = len(demand_series)`,
    `model_metrics = {}`,
    `model_forecasts = {}`,
    ``,
    `def evaluate(actual, fitted):`,
    `    a = np.asarray(actual, dtype=float)`,
    `    f = np.asarray(fitted, dtype=float)`,
    `    mask = np.isfinite(f)`,
    `    a, f = a[mask], f[mask]`,
    `    if a.size == 0:`,
    `        return {"mae": float("nan"), "rmse": float("nan"), "mape": float("nan")}`,
    `    nonzero = a != 0`,
    `    mape = float(np.mean(np.abs((a[nonzero] - f[nonzero]) / a[nonzero])) * 100) if nonzero.any() else float("nan")`,
    `    return {`,
    `        "mae": float(mean_absolute_error(a, f)),`,
    `        "rmse": float(np.sqrt(mean_squared_error(a, f))),`,
    `        "mape": mape,`,
    `    }`
  );

  if (!isMlOnly) {
    lines.push(
      ``,
      `# 2. Holt-Winters Seasonal Exponential Smoothing`,
      `hw_model = ExponentialSmoothing(`,
      `    demand_series,`,
      `    trend="add",`,
      `    seasonal="${tsParams.hwMode === "additive" ? "add" : "mul"}",`,
      `    seasonal_periods=season_period`,
      `).fit(`,
      `    smoothing_level=${tsParams.hwAlpha.toFixed(2)},`,
      `    smoothing_trend=${tsParams.hwBeta.toFixed(2)},`,
      `    smoothing_seasonal=${tsParams.hwGamma.toFixed(2)}`,
      `)`,
      `hw_fitted = np.asarray(hw_model.fittedvalues, dtype=float)`,
      `hw_forecast = np.asarray(hw_model.forecast(horizon), dtype=float)`,
      `model_metrics["Holt-Winters Forecast"] = evaluate(demand_series.values, hw_fitted)`,
      `model_forecasts["Holt-Winters Forecast"] = {`,
      `    "last_fitted": float(hw_fitted[np.isfinite(hw_fitted)][-1]),`,
      `    "forecast": [float(v) for v in hw_forecast],`,
      `}`
    );
  }

  if (selectedModelKey === "Holt-Winters + SARIMA + RF") {
    lines.push(
      ``,
      `# 3. SARIMA(p,d,q) Time-Series Model`,
      `sarima_model = SARIMAX(`,
      `    demand_series,`,
      `    order=(${tsParams.arimaP}, ${tsParams.arimaD}, ${tsParams.arimaQ}),`,
      `    seasonal_order=(1, 0, 0, season_period)`,
      `).fit(disp=False)`,
      `sarima_fitted = np.asarray(sarima_model.fittedvalues, dtype=float)`,
      `sarima_forecast = np.asarray(sarima_model.forecast(horizon), dtype=float)`,
      `model_metrics["SARIMA Forecast"] = evaluate(demand_series.values, sarima_fitted)`,
      `model_forecasts["SARIMA Forecast"] = {`,
      `    "last_fitted": float(sarima_fitted[np.isfinite(sarima_fitted)][-1]),`,
      `    "forecast": [float(v) for v in sarima_forecast],`,
      `}`
    );
  }

  if (!isHwOnly) {
    lines.push(
      ``,
      `# ${isMlOnly ? "2" : "4"}. Feature Engineering & Tree Ensemble Models`,
      `df = pd.DataFrame({"demand": demand_series})`,
      `df["lag_1"] = df["demand"].shift(1)`,
      `df["lag_2"] = df["demand"].shift(2)`,
      `df["ma_3"] = df["demand"].shift(1).rolling(3).mean()`,
      `df["t_idx"] = np.arange(n_hist)`,
      `df = df.dropna()`,
      ``,
      `X_cols = ["lag_1", "lag_2", "ma_3", "t_idx"]`,
      ``,
      `def iterative_forecast(model, history, steps):`,
      `    buf = list(history)`,
      `    preds = []`,
      `    for _ in range(steps):`,
      `        row = [[buf[-1], buf[-2], np.mean(buf[-3:]), len(buf)]]`,
      `        p = max(0.0, float(model.predict(pd.DataFrame(row, columns=X_cols))[0]))`,
      `        buf.append(p)`,
      `        preds.append(p)`,
      `    return np.array(preds)`,
      ``,
      `rf = RandomForestRegressor(n_estimators=${mlParams.rfTrees}, max_depth=${mlParams.rfMaxDepth}, random_state=42)`,
      `rf.fit(df[X_cols], df["demand"])`,
      `rf_fitted = np.asarray(rf.predict(df[X_cols]), dtype=float)`,
      `rf_forecast = iterative_forecast(rf, demand_values, horizon)`,
      `model_metrics["Random Forest Forecast"] = evaluate(df["demand"].values, rf_fitted)`,
      `model_forecasts["Random Forest Forecast"] = {`,
      `    "last_fitted": float(rf_fitted[-1]),`,
      `    "forecast": [float(v) for v in rf_forecast],`,
      `}`
    );
  }

  if (isMlOnly) {
    lines.push(
      ``,
      `gbdt = GradientBoostingRegressor(n_estimators=${mlParams.xgbEstimators}, learning_rate=${mlParams.xgbLearningRate.toFixed(2)}, max_depth=3, random_state=42)`,
      `gbdt.fit(df[X_cols], df["demand"])`,
      `gbdt_fitted = np.asarray(gbdt.predict(df[X_cols]), dtype=float)`,
      `gbdt_forecast = iterative_forecast(gbdt, demand_values, horizon)`,
      `model_metrics["Gradient Boosting Forecast"] = evaluate(df["demand"].values, gbdt_fitted)`,
      `model_forecasts["Gradient Boosting Forecast"] = {`,
      `    "last_fitted": float(gbdt_fitted[-1]),`,
      `    "forecast": [float(v) for v in gbdt_forecast],`,
      `}`
    );
  }

  lines.push(
    ``,
    `# Evaluation & Safety Stock Calculation`,
    `primary_name = "${isMlOnly ? "Gradient Boosting Forecast" : "Holt-Winters Forecast"}"`,
    isMlOnly
      ? `primary_forecast = (rf_forecast + gbdt_forecast) / 2.0`
      : `primary_forecast = hw_forecast`,
    isMlOnly
      ? `primary_rmse = (model_metrics["Random Forest Forecast"]["rmse"] + model_metrics["Gradient Boosting Forecast"]["rmse"]) / 2.0`
      : `primary_rmse = model_metrics["Holt-Winters Forecast"]["rmse"]`,
    `z_score = ${zScoreForServiceLevel(dataset.serviceLevel).toFixed(3)}  # Target Service Level: ${(
      dataset.serviceLevel * 100
    ).toFixed(0)}%`,
    `safety_stock = z_score * primary_rmse * np.sqrt(${dataset.leadTimePeriods})`,
    `reorder_point = float(np.mean(primary_forecast)) * ${dataset.leadTimePeriods} + safety_stock`,
    ``,
    `print(f"Model RMSE: {primary_rmse:.2f} | MAE: {model_metrics[primary_name]['mae']:.2f}")`,
    `print(f"Safety Stock (SS): {safety_stock:.1f} | Reorder Point (ROP): {reorder_point:.1f}")`,
    `print("Forecast Horizon Values:", np.round(primary_forecast, 1))`,
    ``,
    `# Visualization (English Titles, Legends, and Axis Labels)`,
    `plt.figure(figsize=(10, 4.8))`,
    `hist_x = np.arange(1, n_hist + 1)`,
    `fut_x = np.arange(n_hist + 1, n_hist + horizon + 1)`,
    `plt.plot(hist_x, demand_series, color="#0D9488", linewidth=2, label="Actual Demand")`
  );

  if (!isMlOnly) {
    lines.push(
      `plt.plot(fut_x, hw_forecast, color="#2563EB", linewidth=2.2, marker="o", markersize=4, label="Holt-Winters Forecast")`
    );
  }
  if (selectedModelKey === "Holt-Winters + SARIMA + RF") {
    lines.push(
      `plt.plot(fut_x, sarima_forecast, color="#D97706", linestyle="--", linewidth=2, label="SARIMA Forecast")`
    );
  }
  if (!isHwOnly) {
    lines.push(
      `plt.plot(fut_x, rf_forecast, color="#7C3AED", linestyle="-.", linewidth=2, label="Random Forest Forecast")`
    );
  }
  if (isMlOnly) {
    lines.push(
      `plt.plot(fut_x, gbdt_forecast, color="#2563EB", linewidth=2.2, label="Gradient Boosting Forecast")`
    );
  }

  lines.push(
    `plt.axvline(x=n_hist + 0.5, color="#94A3B8", linestyle=":", label="Forecast Start")`,
    `plt.title("Supply Chain Demand Forecast Comparison")`,
    `plt.xlabel("Period Index")`,
    `plt.ylabel("Demand Volume")`,
    `plt.legend(loc="upper left")`,
    `plt.grid(alpha=0.25)`,
    `plt.tight_layout()`,
    `plt.show()`,
    ``,
    `# Machine-readable results consumed by the in-project runner (do not remove)`,
    `print("__FORECAST_RESULT__" + json.dumps({`,
    `    "horizon": int(horizon),`,
    `    "primary": primary_name,`,
    `    "metrics": model_metrics,`,
    `    "forecasts": model_forecasts,`,
    `    "safety_stock": float(safety_stock),`,
    `    "reorder_point": float(reorder_point),`,
    `}))`
  );

  return lines.join("\n");
}

// ---------------------------------------------------------------------------
// 7. Residual Diagnostics (ACF / PACF)
// ---------------------------------------------------------------------------
export interface ResidualLagPoint {
  lag: number;
  acf: number;
  pacf: number;
}

export function computeResidualACFAndPACF(
  residuals: number[],
  maxLag = 12
): { points: ResidualLagPoint[]; sigBound: number } {
  const n = residuals.length;
  if (n < 4) {
    return { points: [], sigBound: 1.96 };
  }
  const effectiveMaxLag = Math.min(maxLag, Math.max(1, n - 2));
  const mean = residuals.reduce((a, b) => a + b, 0) / n;
  const denom = residuals.reduce((acc, r) => acc + (r - mean) * (r - mean), 0);

  const rhos: number[] = [1];
  for (let k = 1; k <= effectiveMaxLag; k++) {
    if (denom <= 1e-12) {
      rhos.push(0);
      continue;
    }
    let num = 0;
    for (let t = k; t < n; t++) {
      num += (residuals[t] - mean) * (residuals[t - k] - mean);
    }
    rhos.push(Math.max(-1, Math.min(1, num / denom)));
  }

  // Durbin-Levinson recursion for exact sample PACF
  const pacfs: number[] = [1];
  let prevPhi: number[] = [];
  for (let k = 1; k <= effectiveMaxLag; k++) {
    let num = rhos[k];
    let den = 1;
    for (let j = 1; j < k; j++) {
      num -= prevPhi[j - 1] * rhos[k - j];
      den -= prevPhi[j - 1] * rhos[j];
    }
    const phiKK = Math.abs(den) > 1e-9 ? Math.max(-1, Math.min(1, num / den)) : 0;
    const nextPhi: number[] = [];
    for (let j = 1; j < k; j++) {
      nextPhi.push(prevPhi[j - 1] - phiKK * prevPhi[k - j - 1]);
    }
    nextPhi.push(phiKK);
    prevPhi = nextPhi;
    pacfs.push(phiKK);
  }

  const sigBound = 1.96 / Math.sqrt(n);
  const points: ResidualLagPoint[] = [];
  for (let k = 1; k <= effectiveMaxLag; k++) {
    points.push({
      lag: k,
      acf: rhos[k],
      pacf: pacfs[k],
    });
  }

  return { points, sigBound };
}


