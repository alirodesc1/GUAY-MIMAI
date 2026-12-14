import { ComputedRecipeMetrics, round2 } from '../engine/calculations';
import { ForecastScenario, MenuItem } from '../types/fb';

export interface BuildScenariosInput {
  fixedCostsMonthly: number;
  initialInvestmentTotal: number;
  operatingDaysPerMonth: number;
  menuItems: MenuItem[];
  recipeMetrics: Record<string, ComputedRecipeMetrics>;
  existingScenarios?: ForecastScenario[];
  sourceLabel?: string;
}

export function deriveMenuBenchmarks(
  menuItems: MenuItem[],
  recipeMetrics: Record<string, ComputedRecipeMetrics>,
): {
  avgFoodCostPct: number;
  avgChimiTicket: number;
} {
  const costedItems = menuItems.filter((m) => {
    const rm = recipeMetrics[m.id];
    return rm && rm.foodCostPct !== null && rm.foodCostPct > 0 && rm.foodCostPct < 95;
  });

  const avgFoodCostPct =
    costedItems.length > 0
      ? round2(
          costedItems.reduce((s, m) => s + (recipeMetrics[m.id]?.foodCostPct ?? 0), 0) /
            costedItems.length,
        )
      : 38;

  const pricedChimis = menuItems.filter(
    (m) => m.category === 'Chimis' && m.sellingPrice !== null && m.sellingPrice > 0,
  );
  const avgChimiPrice =
    pricedChimis.length > 0
      ? pricedChimis.reduce((s, m) => s + (m.sellingPrice ?? 0), 0) / pricedChimis.length
      : 16;

  return {
    avgFoodCostPct: Math.max(25, Math.min(62, avgFoodCostPct)),
    avgChimiTicket: round2(avgChimiPrice),
  };
}

export function buildThreeSalesScenarios({
  fixedCostsMonthly,
  initialInvestmentTotal,
  operatingDaysPerMonth,
  menuItems,
  recipeMetrics,
  existingScenarios = [],
  sourceLabel,
}: BuildScenariosInput): ForecastScenario[] {
  const opDays = Math.max(1, operatingDaysPerMonth || 26);
  const { avgFoodCostPct, avgChimiTicket } = deriveMenuBenchmarks(menuItems, recipeMetrics);

  // Blended food cost accounts for higher-margin sides & beverages alongside chimis
  const blendedFoodCostRealistic = round2(Math.max(28, Math.min(52, avgFoodCostPct * 0.88)));
  const fcConservative = round2(Math.min(58, blendedFoodCostRealistic + 2));
  const fcRealistic = blendedFoodCostRealistic;
  const fcOptimistic = round2(Math.max(26, blendedFoodCostRealistic - 2));

  // Realistic street-food tickets: chimi + partial side/beverage attach
  const ticketConservative = round2(Math.max(14, avgChimiTicket + 1.5));
  const ticketRealistic = round2(Math.max(16, avgChimiTicket + 3.5));
  const ticketOptimistic = round2(Math.max(18, avgChimiTicket + 6));

  const effectiveFixed = Math.max(fixedCostsMonthly, 950);
  const cmRatioRealistic = Math.max(0.25, 1 - fcRealistic / 100);
  const breakEvenMonthlySales = effectiveFixed / cmRatioRealistic;

  // Multipliers on weekday/weekend blended factor (8 weekend days / 26 operating days)
  const calcBlendedMult = (wd: number, we: number, mktPct: number) => {
    const weekendShare = 8 / 26;
    return ((1 - weekendShare) * wd + weekendShare * we) * (1 + mktPct / 100);
  };

  const specs: Array<{
    id: ForecastScenario['id'];
    label: string;
    revMultiplierOnBreakEven: number;
    minMonthlyRevFloor: number;
    ticket: number;
    foodCostPct: number;
    wdMult: number;
    weMult: number;
    growthPct: number;
    mktPct: number;
    itemsPerTx: number;
    comboAttach: number;
    bevAttach: number;
    takeaway: number;
    tag: string;
  }> = [
    {
      id: 'conservative',
      label: 'Conservador',
      revMultiplierOnBreakEven: 1.05,
      minMonthlyRevFloor: 14000,
      ticket: ticketConservative,
      foodCostPct: fcConservative,
      wdMult: 0.9,
      weMult: 1.15,
      growthPct: 0.5,
      mktPct: 0,
      itemsPerTx: 1.3,
      comboAttach: 20,
      bevAttach: 45,
      takeaway: 40,
      tag: 'Cobertura ajustada del punto de equilibrio (rampa inicial prudente)',
    },
    {
      id: 'realistic',
      label: 'Realista',
      revMultiplierOnBreakEven: 1.35,
      minMonthlyRevFloor: 20000,
      ticket: ticketRealistic,
      foodCostPct: fcRealistic,
      wdMult: 0.95,
      weMult: 1.25,
      growthPct: 1.5,
      mktPct: 3,
      itemsPerTx: 1.6,
      comboAttach: 35,
      bevAttach: 60,
      takeaway: 45,
      tag: 'Operación estable (+35% sobre punto de equilibrio y retorno gradual de inversión)',
    },
    {
      id: 'optimistic',
      label: 'Optimista',
      revMultiplierOnBreakEven: 1.75,
      minMonthlyRevFloor: 28000,
      ticket: ticketOptimistic,
      foodCostPct: fcOptimistic,
      wdMult: 1.0,
      weMult: 1.35,
      growthPct: 2.5,
      mktPct: 6,
      itemsPerTx: 1.9,
      comboAttach: 50,
      bevAttach: 75,
      takeaway: 50,
      tag: 'Tracción alta (+75% sobre punto de equilibrio, alto attach de combos y bebidas)',
    },
  ];

  return specs.map((sp) => {
    const existing = existingScenarios.find((e) => e.id === sp.id);
    const targetMonthlyRev = Math.max(
      sp.minMonthlyRevFloor,
      breakEvenMonthlySales * sp.revMultiplierOnBreakEven,
    );
    const blendedMult = calcBlendedMult(sp.wdMult, sp.weMult, sp.mktPct);
    const customersPerDay = Math.max(
      18,
      Math.ceil(targetMonthlyRev / (opDays * sp.ticket * blendedMult)),
    );
    const projectedMonthlyRev = round2(Math.round(customersPerDay * blendedMult * opDays) * sp.ticket);
    const projectedEbitda = round2(
      projectedMonthlyRev * (1 - sp.foodCostPct / 100) - effectiveFixed,
    );
    const payback =
      projectedEbitda > 0 && initialInvestmentTotal > 0
        ? round2(initialInvestmentTotal / projectedEbitda)
        : null;

    return {
      id: sp.id,
      label: sp.label,
      customersPerDay,
      averageTicket: sp.ticket,
      operatingDaysPerMonth: opDays,
      weekdayMultiplier: sp.wdMult,
      weekendMultiplier: sp.weMult,
      monthlyGrowthPct: sp.growthPct,
      marketingLiftPct: sp.mktPct,
      estimatedFoodCostPct: sp.foodCostPct,
      seasonalMultipliers: existing?.seasonalMultipliers ?? Array(12).fill(null),
      productMixPct: existing?.productMixPct ?? {},
      customerBehavior: {
        itemsPerTransaction: sp.itemsPerTx,
        comboAttachRatePct: sp.comboAttach,
        beverageAttachRatePct: sp.bevAttach,
        takeawaySharePct: sp.takeaway,
      },
      assumptionsNote: `${sp.tag}. Base: ${round2(effectiveFixed).toLocaleString('es-ES')} €/mes fijos${
        sourceLabel ? ` (${sourceLabel})` : ''
      }, FC est. ${sp.foodCostPct}%, EBITDA est. ${round2(projectedEbitda).toLocaleString('es-ES')} €/mes${
        payback ? `, payback ~${payback} meses` : ''
      }.`,
    };
  });
}
