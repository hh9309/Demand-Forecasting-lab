import { CaseStudyDataset, DemandRecord } from "../types/forecasting";

function generateMonthlyPeriods(startYear: number, startMonth: number, count: number): string[] {
  const periods: string[] = [];
  for (let i = 0; i < count; i++) {
    const totalMonths = (startYear * 12 + (startMonth - 1)) + i;
    const year = Math.floor(totalMonths / 12);
    const month = (totalMonths % 12) + 1;
    periods.push(`${year}-${String(month).padStart(2, "0")}`);
  }
  return periods;
}

function deterministicNoise(seed: number, index: number): number {
  const x = Math.sin(seed * 9301 + index * 49297 + 233280) * 10000;
  return x - Math.floor(x) - 0.5;
}

function buildRecords(
  count: number,
  seed: number,
  generator: (idx: number, period: string, monthNum: number) => Omit<DemandRecord, "id" | "period" | "rawDemand">
): DemandRecord[] {
  const periods = generateMonthlyPeriods(2024, 1, count);
  return periods.map((period, idx) => {
    const monthNum = Number(period.split("-")[1]);
    const item = generator(idx, period, monthNum);
    return {
      id: `${seed}-${idx}`,
      period,
      ...item,
      rawDemand: item.demand,
    };
  });
}

export const CASE_STUDIES: CaseStudyDataset[] = [
  {
    id: "retail-ecommerce",
    code: "CASE-01",
    name: "零售电商：智能家居核心SKU全渠道需求",
    industry: "零售电商",
    skuName: "无线智能空气净化器 Pro",
    unit: "台",
    frequency: "月度",
    seasonPeriod: 12,
    description:
      "覆盖36个月全渠道销售数据，呈现显著的“618”“双11”大促脉冲与秋冬季节性需求攀升，同时包含一次异常团购尖峰。",
    characteristics: ["强促销脉冲", "双十一/冬季高峰", "温和上升趋势", "含异常值样本"],
    planningChallenge: "大促前备货不足易导致缺货损失，大促后需求回落易造成高库存周转天数。",
    leadTimePeriods: 1.5,
    unitCost: 680,
    holdingCostRate: 0.18,
    orderingCost: 1200,
    serviceLevel: 0.95,
    records: buildRecords(36, 101, (idx, _p, m) => {
      const channels: DemandRecord["channel"][] = ["线上直营", "线下分销", "大客户B2B"];
      const regions: DemandRecord["region"][] = ["华东", "华南", "华北", "西南"];
      const isPromoPeak = m === 6 || m === 11;
      const promoIndex = isPromoPeak ? 0.88 : m === 12 || m === 5 ? 0.45 : 0.18;
      const isHoliday = m === 1 || m === 10 || m === 11;
      const price = isPromoPeak ? 1099 : 1299;
      const seasonalFactor =
        m === 11 ? 1.48 : m === 6 ? 1.32 : m === 12 ? 1.24 : m === 1 ? 1.15 : m === 7 || m === 8 ? 0.84 : 0.96;
      const base = 1150 + idx * 24;
      let demand = Math.round(base * seasonalFactor + promoIndex * 420 + deterministicNoise(101, idx) * 140);
      let isOutlier = false;
      if (idx === 19) {
        demand = Math.round(demand * 1.48); // 企采团购异常峰值
        isOutlier = true;
      }
      return {
        demand,
        price,
        promoIndex,
        isHoliday,
        channel: channels[idx % 3],
        region: regions[idx % 4],
        isOutlier,
      };
    }),
  },
  {
    id: "discrete-manufacturing",
    code: "CASE-02",
    name: "离散制造：工业伺服电机与驱动器组件",
    industry: "离散制造",
    skuName: "750W高精度交流伺服电机",
    unit: "套",
    frequency: "月度",
    seasonPeriod: 12,
    description:
      "面向自动化设备OEM客户的36个月出货序列，受工业资本开支周期、春节停工与季度末集中交付影响明显。",
    characteristics: ["季度交付冲量", "春节假期低谷", "稳健线性增长", "B2B长交期"],
    planningChallenge: "核心磁钢与编码器采购提前期长达6周，需要提前识别季度交付节拍与年度增速。",
    leadTimePeriods: 2.0,
    unitCost: 1450,
    holdingCostRate: 0.14,
    orderingCost: 2400,
    serviceLevel: 0.96,
    records: buildRecords(36, 202, (idx, _p, m) => {
      const channels: DemandRecord["channel"][] = ["大客户B2B", "线下分销", "线上直营"];
      const regions: DemandRecord["region"][] = ["华东", "华南", "华北", "西南"];
      const quarterEnd = m === 3 || m === 6 || m === 9 || m === 12;
      const seasonalFactor = m === 2 ? 0.68 : quarterEnd ? 1.18 : m === 8 ? 0.91 : 1.0;
      const promoIndex = quarterEnd ? 0.35 : 0.1;
      const price = idx > 20 ? 2260 : 2350;
      const demand = Math.round((620 + idx * 11) * seasonalFactor + deterministicNoise(202, idx) * 65);
      return {
        demand,
        price,
        promoIndex,
        isHoliday: m === 2 || m === 10,
        channel: channels[idx % 2 === 0 ? 0 : 1],
        region: regions[idx % 4],
        isOutlier: false,
      };
    }),
  },
  {
    id: "automotive-parts",
    code: "CASE-03",
    name: "汽车零部件：新能源汽车热管理电子膨胀阀",
    industry: "汽车零部件",
    skuName: "EV热泵集成电子膨胀阀模块",
    unit: "件",
    frequency: "月度",
    seasonPeriod: 12,
    description:
      "新能源整车厂配套需求呈快速爬坡趋势，受冬夏极端气候热管理需求与“金九银十”车市旺季双重驱动。",
    characteristics: ["高斜率成长趋势", "金九银十旺季", "阶梯式产能扩张", "低容错交付"],
    planningChallenge: "传统移动平均易系统性低估快速爬坡趋势，需结合趋势外推与主机厂排产特征。",
    leadTimePeriods: 1.5,
    unitCost: 390,
    holdingCostRate: 0.16,
    orderingCost: 1800,
    serviceLevel: 0.98,
    records: buildRecords(36, 303, (idx, _p, m) => {
      const regions: DemandRecord["region"][] = ["华东", "华南", "华北", "西南"];
      const seasonalFactor =
        m === 9 || m === 10 ? 1.24 : m === 11 || m === 12 ? 1.28 : m === 2 ? 0.78 : m === 7 ? 1.08 : 0.98;
      const base = 1800 + idx * 82 + (idx > 18 ? (idx - 18) * 28 : 0);
      const demand = Math.round(base * seasonalFactor + deterministicNoise(303, idx) * 180);
      return {
        demand,
        price: 580 - Math.floor(idx / 12) * 20,
        promoIndex: m === 9 || m === 10 ? 0.42 : 0.12,
        isHoliday: m === 2 || m === 10,
        channel: "大客户B2B",
        region: regions[idx % 4],
        isOutlier: false,
      };
    }),
  },
  {
    id: "fmcg-beverage",
    code: "CASE-04",
    name: "快消品 FMCG：无糖电解质功能饮品箱装",
    industry: "快消品",
    skuName: "500ml×15瓶装电解质水",
    unit: "箱",
    frequency: "月度",
    seasonPeriod: 12,
    description:
      "典型的乘性季节周期序列，夏季（6-8月）需求达到冬季的2.3倍，且对终端价格折扣与商超陈列促销极度敏感。",
    characteristics: ["强乘性季节波动", "价格弹性显著", "高频短交期补货", "商超渠道主导"],
    planningChallenge: "夏季高温与促销叠加带来极大波峰，需严格控制冬季临期库存积压风险。",
    leadTimePeriods: 0.5,
    unitCost: 34,
    holdingCostRate: 0.24,
    orderingCost: 650,
    serviceLevel: 0.94,
    records: buildRecords(36, 404, (idx, _p, m) => {
      const channels: DemandRecord["channel"][] = ["线下分销", "线上直营", "大客户B2B"];
      const regions: DemandRecord["region"][] = ["华南", "华东", "西南", "华北"];
      const tempCurve = [0.62, 0.65, 0.78, 0.94, 1.18, 1.48, 1.66, 1.62, 1.24, 0.95, 0.76, 0.66];
      const seasonalFactor = tempCurve[m - 1];
      const promoIndex = m >= 5 && m <= 8 ? 0.75 : m === 11 ? 0.48 : 0.2;
      const price = promoIndex > 0.6 ? 49.9 : 56.0;
      const demand = Math.round(
        (4200 + idx * 35) * seasonalFactor + promoIndex * 650 + deterministicNoise(404, idx) * 280
      );
      return {
        demand,
        price,
        promoIndex,
        isHoliday: m === 5 || m === 10,
        channel: channels[idx % 3],
        region: regions[idx % 4],
        isOutlier: false,
      };
    }),
  },
  {
    id: "pharma-cold-chain",
    code: "CASE-05",
    name: "医药冷链：呼吸系统生物制剂冷链配送量",
    industry: "医药冷链",
    skuName: "2-8℃冷链生物检测试剂盒",
    unit: "盒",
    frequency: "月度",
    seasonPeriod: 12,
    description:
      "受冬春流感季驱动呈现反夏季高峰形态，对冷链断链与效期损耗要求苛刻，服务水平目标高达99%。",
    characteristics: ["冬春高发周期", "极高服务水平", "严格冷链效期", "含突发公共卫生波动"],
    planningChallenge: "缺货直接影响临床供应，而过期报废成本极高，要求高精度置信区间上限控制。",
    leadTimePeriods: 1.0,
    unitCost: 210,
    holdingCostRate: 0.28,
    orderingCost: 1500,
    serviceLevel: 0.99,
    records: buildRecords(36, 505, (idx, _p, m) => {
      const regions: DemandRecord["region"][] = ["华北", "华东", "华南", "西南"];
      const seasonalCurve = [1.45, 1.38, 1.24, 0.96, 0.82, 0.74, 0.72, 0.78, 0.92, 1.08, 1.28, 1.48];
      let demand = Math.round((1520 + idx * 14) * seasonalCurve[m - 1] + deterministicNoise(505, idx) * 95);
      let isOutlier = false;
      if (idx === 13) {
        demand = Math.round(demand * 1.36); // 冬季流感集中爆发
        isOutlier = true;
      }
      return {
        demand,
        price: 320,
        promoIndex: 0.05,
        isHoliday: m === 1 || m === 2,
        channel: idx % 3 === 0 ? "线下分销" : "大客户B2B",
        region: regions[idx % 4],
        isOutlier,
      };
    }),
  },
  {
    id: "cross-border-logistics",
    code: "CASE-06",
    name: "跨境物流：欧美航线海外仓备货集运货量",
    industry: "跨境物流",
    skuName: "标准海运拼箱备货体积",
    unit: "CBM",
    frequency: "月度",
    seasonPeriod: 12,
    description:
      "跨境卖家向海外仓补货的月度集运体积序列，提前1-2个月反映欧美黑五、圣诞备货潮与中国春节前抢运效应。",
    characteristics: ["前置备货脉冲", "长海运提前期", "运价敏感度高", "黑五/春节双峰"],
    planningChallenge: "海运提前期长达3个月，必须基于未来6期预测提前锁定舱位与海外仓库容。",
    leadTimePeriods: 3.0,
    unitCost: 920,
    holdingCostRate: 0.15,
    orderingCost: 3100,
    serviceLevel: 0.95,
    records: buildRecords(36, 606, (idx, _p, m) => {
      const regions: DemandRecord["region"][] = ["华南", "华东", "华北", "西南"];
      const seasonalCurve = [1.26, 0.72, 0.88, 0.94, 1.02, 1.08, 1.12, 1.28, 1.46, 1.42, 1.05, 0.96];
      const promoIndex = m === 8 || m === 9 || m === 10 ? 0.72 : m === 1 ? 0.52 : 0.15;
      const demand = Math.round(
        (840 + idx * 18) * seasonalCurve[m - 1] + promoIndex * 110 + deterministicNoise(606, idx) * 70
      );
      return {
        demand,
        price: 1180 - Math.round(Math.sin(idx * 0.4) * 90),
        promoIndex,
        isHoliday: m === 1 || m === 11 || m === 12,
        channel: idx % 2 === 0 ? "线上直营" : "大客户B2B",
        region: regions[idx % 4],
        isOutlier: false,
      };
    }),
  },
];
