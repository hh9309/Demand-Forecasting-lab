export type ModuleId =
  | "01"
  | "02"
  | "03"
  | "04"
  | "05"
  | "06"
  | "07"
  | "08"
  | "09"
  | "10"
  | "11";

export type KnowledgeTierId = "tier1" | "tier2" | "tier3" | "tier4" | "tier5";

export interface DemandRecord {
  id: string;
  period: string;
  demand: number;
  price: number;
  promoIndex: number; // 0 to 1
  isHoliday: boolean;
  channel: "线上直营" | "线下分销" | "大客户B2B";
  region: "华东" | "华南" | "华北" | "西南";
  isOutlier?: boolean;
  rawDemand?: number;
}

export interface CaseStudyDataset {
  id: string;
  code: string;
  name: string;
  industry: string;
  skuName: string;
  unit: string;
  frequency: "月度";
  seasonPeriod: number;
  description: string;
  characteristics: string[];
  planningChallenge: string;
  leadTimePeriods: number;
  unitCost: number;
  holdingCostRate: number;
  orderingCost: number;
  serviceLevel: number;
  records: DemandRecord[];
}

export interface DescriptiveStats {
  count: number;
  mean: number;
  median: number;
  std: number;
  cv: number;
  min: number;
  max: number;
  q1: number;
  q3: number;
  iqr: number;
  outlierCount: number;
  trendSlope: number;
  trendIntercept: number;
  seasonalityStrength: number;
}

export interface DecompositionPoint {
  period: string;
  original: number;
  trend: number;
  seasonal: number;
  cyclical: number;
  residual: number;
}

export interface ErrorMetrics {
  mae: number;
  mse: number;
  rmse: number;
  mape: number;
  smape: number;
  r2: number;
  bias: number;
  trackingSignal: number;
}

export interface ModelForecastResult {
  modelKey: string;
  modelName: string;
  category: "统计时间序列" | "机器学习" | "组合预测";
  fitted: number[]; // length === records.length
  forecast: number[]; // length === horizon
  lower80: number[];
  upper80: number[];
  lower95: number[];
  upper95: number[];
  residuals: number[];
  metrics: ErrorMetrics;
  featureImportance?: Array<{ feature: string; importance: number }>;
  paramsSummary: string;
}

export interface TimeSeriesParams {
  smaWindow: number;
  sesAlpha: number;
  holtAlpha: number;
  holtBeta: number;
  hwAlpha: number;
  hwBeta: number;
  hwGamma: number;
  hwMode: "additive" | "multiplicative";
  arimaP: number;
  arimaD: number;
  arimaQ: number;
  horizon: number;
  backtestSplit: number; // number of trailing periods used for validation metrics
}

export interface MachineLearningParams {
  rfTrees: number;
  rfMaxDepth: number;
  xgbLearningRate: number;
  xgbEstimators: number;
  lagOrder: number;
  includePriceFeature: boolean;
  includePromoFeature: boolean;
  includeHolidayFeature: boolean;
}

export interface EnsembleWeights {
  sma: number;
  holtWinters: number;
  arima: number;
  randomForest: number;
  xgboost: number;
}

export interface ScenarioConfig {
  promoBoostPct: number; // -30 to +60
  priceChangePct: number; // -20 to +20
  priceElasticity: number; // -2.5 to -0.2
  supplyShockPct: number; // -40 to +40
  shockStartOffset: number; // 1 to horizon
  shockDuration: number; // 1 to 4
  peakSeasonAmplifier: number; // 0.8 to 1.4
  serviceLevelTarget: number; // 0.85 to 0.99
  leadTimePeriods: number; // 0.5 to 4
}

export interface SupplyChainPlanSummary {
  avgForecastDemand: number;
  peakForecastDemand: number;
  demandStdError: number;
  safetyStock: number;
  reorderPoint: number;
  eoq: number;
  totalHorizonDemand: number;
  recommendedFirstOrder: number;
  estimatedHoldingCost: number;
  stockoutRiskPct: number;
}

export interface AiDiagnosisResponse {
  executiveSummary: string;
  patternDiagnosis: string;
  modelRationale: string;
  actionPlan: {
    procurement: string;
    inventory: string;
    production: string;
    logistics: string;
  };
  riskAlerts: string[];
}
