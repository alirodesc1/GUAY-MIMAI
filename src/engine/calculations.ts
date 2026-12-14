import {
  BusinessConfig,
  ComboItem,
  ForecastScenario,
  GuayMimaiDatabase,
  MenuItem,
  Product,
  PurchaseRecord,
  SalesRecord,
  Supplier,
} from '../types/fb';

export interface ProductPriceMetrics {
  productId: string;
  productName: string;
  articleCode: string;
  baseUnit: string;
  totalExpenditureNet: number;
  totalExpenditureGross: number;
  totalBaseQty: number;
  purchaseCount: number;
  avgQtyPerPurchase: number;
  weightedAvgNetPrice: number | null;
  simpleAvgNetPrice: number | null;
  minNetPrice: number | null;
  maxNetPrice: number | null;
  latestNetPrice: number | null;
  previousNetPrice: number | null;
  priceVariationPct: number | null;
  priceSource: 'weighted_avg_purchase' | 'manual_estimate' | 'missing';
  effectiveUnitPrice: number | null;
  history: { date: string; netUnitPrice: number; supplierName: string; invoiceNumber: string; qty: number }[];
}

export interface ComputedRecipeMetrics {
  menuItemId: string;
  name: string;
  category: MenuItem['category'];
  sellingPrice: number | null;
  netSellingPrice: number | null;
  priceStatus: MenuItem['priceStatus'];
  recipeCost: number | null;
  costSource: 'dynamic_ingredients' | 'preliminary_reference' | 'missing';
  hasMissingIngredientPrices: boolean;
  hasEstimatedIngredientPrices: boolean;
  foodCostPct: number | null;
  grossProfit: number | null;
  grossMarginPct: number | null;
  resolvedIngredients: {
    id: string;
    ingredientName: string;
    supplierName: string;
    purchaseUnit: string;
    purchasePrice: number | null;
    priceSource: 'weighted_avg_purchase' | 'latest_purchase' | 'manual_estimate' | 'missing';
    edibleYieldPct: number;
    wastePct: number;
    recipeQuantity: number;
    grossQuantityRequired: number;
    lineCost: number | null;
  }[];
}

export interface ComputedComboMetrics {
  comboId: string;
  name: string;
  comboType: ComboItem['comboType'];
  comboSellingPrice: number | null;
  alacarteTotalPrice: number | null;
  customerSavings: number | null;
  totalRecipeCost: number | null;
  foodCostPct: number | null;
  grossProfit: number | null;
  itemNames: string[];
}

export interface ComputedSupplierMetrics {
  supplierId: string;
  supplierName: string;
  totalNetSpend: number;
  totalGrossSpend: number;
  spendSharePct: number;
  productCount: number;
  purchaseCount: number;
  avgInvoiceValue: number;
  avgProductUnitPrice: number | null;
  deliveryCompliancePct: number | null;
  incidentCount: number;
  returnCount: number;
  missingProductCount: number;
  compositeScore: number | null;
  dependencyRisk: 'high' | 'moderate' | 'low' | 'none';
  plannedOrdersPerMonth: number | null;
  plannedOrderCostNet: number | null;
  plannedMonthlyCostNet: number | null;
  plannedAnnualCostNet: number | null;
  catalogItemCount: number;
}

export interface AbcItem {
  key: string;
  label: string;
  sublabel?: string;
  value: number;
  sharePct: number;
  cumulativeValue: number;
  cumulativePct: number;
  classification: 'A' | 'B' | 'C';
}

export interface InventoryAnalysisItem {
  product: Product;
  effectiveUnitPrice: number | null;
  inventoryValue: number | null;
  totalConsumedWindow: number;
  avgDailyConsumption: number;
  daysOfCoverage: number | null;
  stockRotation: number | null;
  reorderPoint: number;
  recommendedOrderQty: number;
  status: 'stockout' | 'low' | 'optimal' | 'overstock' | 'slow_moving' | 'no_movement';
  wasteQtyWindow: number;
  wasteCostWindow: number;
  expiringSoon: boolean;
}

export type MenuEngineeringClass = 'Star' | 'Plowhorse' | 'Puzzle' | 'Dog' | 'Insufficient Data';

export interface MenuEngineeringItem {
  menuItemId: string;
  name: string;
  category: string;
  unitsSold: number;
  popularityPct: number;
  popularityBenchmarkPct: number;
  sellingPrice: number | null;
  recipeCost: number | null;
  contributionMargin: number | null;
  avgContributionMargin: number;
  totalRevenue: number;
  totalRecipeCost: number;
  totalContribution: number;
  foodCostPct: number | null;
  classification: MenuEngineeringClass;
  recommendations: string[];
}

export interface SmartAlert {
  id: string;
  domain: 'purchasing' | 'suppliers' | 'inventory' | 'menu' | 'financials';
  severity: 'critical' | 'warning' | 'info';
  kind: 'confirmed_problem' | 'potential_risk' | 'missing_data';
  title: string;
  whatHappened: string;
  whyItMatters: string;
  impactText: string;
  recommendedAction: string;
}

export interface FinancialSummary {
  grossSalesActual: number;
  netSalesActual: number;
  otherRevenue: number;
  totalRevenueActual: number;
  actualFoodAndBevPurchasesNet: number;
  actualPackagingAndOtherVar: number;
  totalVariableCosts: number;
  grossProfit: number;
  grossMarginPct: number | null;
  foodCostPct: number | null;
  fixedCostsTotal: number;
  laborCostTotal: number;
  laborCostPct: number | null;
  primeCost: number;
  primeCostPct: number | null;
  ebitda: number;
  operatingMarginPct: number | null;
  breakEvenSalesMonthly: number | null;
  breakEvenTransactionsMonthly: number | null;
  averageTicketActual: number | null;
  transactionCountActual: number;
  revenuePerOperatingDay: number | null;
  revenuePerEmployee: number | null;
  paybackMonths: number | null;
  initialInvestmentTotal: number;
  taxTreatmentNote: string;
  missingCostFields: string[];
}

export function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

export function formatEUR(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) return '—';
  return new Intl.NumberFormat('es-ES', {
    style: 'currency',
    currency: 'EUR',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value);
}

export function formatPct(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) return '—';
  return `${value.toFixed(1)}%`;
}

export function computeProductPriceMetrics(
  products: Product[],
  purchases: PurchaseRecord[],
): Record<string, ProductPriceMetrics> {
  const map: Record<string, ProductPriceMetrics> = {};

  // Index purchases by productId or normalized articleName/code
  const purchasesByKey = new Map<string, PurchaseRecord[]>();
  for (const p of purchases) {
    const prod =
      products.find((pr) => pr.id === p.productId) ||
      products.find(
        (pr) =>
          (p.articleCode && pr.code.toLowerCase() === p.articleCode.toLowerCase()) ||
          pr.name.toLowerCase() === p.articleName.toLowerCase(),
      );
    const key = prod ? prod.id : `unlinked:${p.articleCode || p.articleName.toLowerCase()}`;
    const list = purchasesByKey.get(key) ?? [];
    list.push(p);
    purchasesByKey.set(key, list);
  }

  for (const prod of products) {
    const list = (purchasesByKey.get(prod.id) ?? []).slice().sort((a, b) => a.purchaseDate.localeCompare(b.purchaseDate));
    let totalNet = 0;
    let totalGross = 0;
    let totalQty = 0;
    const unitPrices: number[] = [];
    const history: ProductPriceMetrics['history'] = [];

    for (const rec of list) {
      const qty = rec.baseQuantity > 0 ? rec.baseQuantity : rec.receivedQuantity * (rec.conversionToBase || 1);
      const unitNet = qty > 0 ? rec.totalNetAmount / qty : rec.netUnitPrice;
      totalNet += rec.totalNetAmount;
      totalGross += rec.totalGrossAmount;
      totalQty += qty;
      if (unitNet > 0) unitPrices.push(unitNet);
      history.push({
        date: rec.purchaseDate,
        netUnitPrice: round2(unitNet),
        supplierName: rec.supplierName,
        invoiceNumber: rec.invoiceNumber,
        qty: round2(qty),
      });
    }

    const weightedAvg = totalQty > 0 ? totalNet / totalQty : null;
    const simpleAvg = unitPrices.length > 0 ? unitPrices.reduce((s, v) => s + v, 0) / unitPrices.length : null;
    const minPrice = unitPrices.length > 0 ? Math.min(...unitPrices) : null;
    const maxPrice = unitPrices.length > 0 ? Math.max(...unitPrices) : null;
    const latestPrice = history.length > 0 ? history[history.length - 1].netUnitPrice : null;
    const prevPrice = history.length > 1 ? history[history.length - 2].netUnitPrice : null;
    const firstPrice = history.length > 1 ? history[0].netUnitPrice : null;
    const priceVarPct =
      firstPrice && latestPrice && firstPrice > 0 ? ((latestPrice - firstPrice) / firstPrice) * 100 : null;

    const hasManual = prod.manualReferencePrice !== null && prod.manualReferencePrice !== undefined;
    const effective = weightedAvg !== null ? weightedAvg : hasManual ? prod.manualReferencePrice! : null;
    const priceSource: ProductPriceMetrics['priceSource'] =
      weightedAvg !== null ? 'weighted_avg_purchase' : hasManual ? 'manual_estimate' : 'missing';

    map[prod.id] = {
      productId: prod.id,
      productName: prod.name,
      articleCode: prod.code,
      baseUnit: prod.baseUnit,
      totalExpenditureNet: round2(totalNet),
      totalExpenditureGross: round2(totalGross),
      totalBaseQty: round2(totalQty),
      purchaseCount: list.length,
      avgQtyPerPurchase: list.length > 0 ? round2(totalQty / list.length) : 0,
      weightedAvgNetPrice: weightedAvg !== null ? round2(weightedAvg) : null,
      simpleAvgNetPrice: simpleAvg !== null ? round2(simpleAvg) : null,
      minNetPrice: minPrice !== null ? round2(minPrice) : null,
      maxNetPrice: maxPrice !== null ? round2(maxPrice) : null,
      latestNetPrice: latestPrice !== null ? round2(latestPrice) : null,
      previousNetPrice: prevPrice !== null ? round2(prevPrice) : null,
      priceVariationPct: priceVarPct !== null ? round2(priceVarPct) : null,
      priceSource,
      effectiveUnitPrice: effective !== null ? round2(effective) : null,
      history,
    };
  }

  return map;
}

export function computeRecipeMetrics(
  menuItems: MenuItem[],
  products: Product[],
  priceMetrics: Record<string, ProductPriceMetrics>,
  businessConfig?: BusinessConfig,
): Record<string, ComputedRecipeMetrics> {
  const result: Record<string, ComputedRecipeMetrics> = {};

  for (const item of menuItems) {
    let hasMissing = false;
    let hasEstimated = false;

    const resolvedIngredients = item.ingredients.map((line) => {
      const prod = line.productId ? products.find((p) => p.id === line.productId) : undefined;
      const pm = prod ? priceMetrics[prod.id] : undefined;

      let effectivePrice: number | null = null;
      let priceSource: 'weighted_avg_purchase' | 'latest_purchase' | 'manual_estimate' | 'missing' = 'missing';

      if (pm && pm.weightedAvgNetPrice !== null) {
        effectivePrice = pm.weightedAvgNetPrice;
        priceSource = 'weighted_avg_purchase';
      }
      if (effectivePrice === null && prod?.manualReferencePrice !== null && prod?.manualReferencePrice !== undefined) {
        effectivePrice = prod.manualReferencePrice;
        priceSource = 'manual_estimate';
        hasEstimated = true;
      } else if (effectivePrice === null && line.purchasePrice !== null && line.purchasePrice !== undefined) {
        effectivePrice = line.purchasePrice;
        priceSource = line.priceSource === 'missing' ? 'manual_estimate' : line.priceSource;
        if (priceSource === 'manual_estimate') hasEstimated = true;
      }

      if (effectivePrice === null) hasMissing = true;

      const yieldFactor = Math.max(1, Math.min(100, line.edibleYieldPct || 100)) / 100;
      const grossQty = line.recipeQuantity / yieldFactor;
      const conv = line.unitConversionFactor > 0 ? line.unitConversionFactor : 1;
      const lineCost = effectivePrice !== null ? (grossQty / conv) * effectivePrice : null;

      return {
        id: line.id,
        ingredientName: prod ? prod.name : line.ingredientName,
        supplierName: line.supplierName || 'Sin asignar',
        purchaseUnit: prod ? prod.baseUnit : line.purchaseUnit,
        purchasePrice: effectivePrice !== null ? round2(effectivePrice) : null,
        priceSource,
        edibleYieldPct: line.edibleYieldPct,
        wastePct: round2(100 - line.edibleYieldPct),
        recipeQuantity: line.recipeQuantity,
        grossQuantityRequired: round2(grossQty),
        lineCost: lineCost !== null ? round2(lineCost) : null,
      };
    });

    let recipeCost: number | null = null;
    let costSource: ComputedRecipeMetrics['costSource'] = 'missing';

    if (item.useDynamicIngredients && resolvedIngredients.length > 0) {
      const pricedLines = resolvedIngredients.filter((l) => l.lineCost !== null);
      if (pricedLines.length > 0) {
        recipeCost = round2(pricedLines.reduce((acc, l) => acc + (l.lineCost || 0), 0));
        costSource = 'dynamic_ingredients';
      }
    } else if (!item.useDynamicIngredients && item.preliminaryRecipeCost !== null) {
      recipeCost = item.preliminaryRecipeCost;
      costSource = 'preliminary_reference';
    } else if (resolvedIngredients.length > 0) {
      const pricedLines = resolvedIngredients.filter((l) => l.lineCost !== null);
      if (pricedLines.length > 0) {
        recipeCost = round2(pricedLines.reduce((acc, l) => acc + (l.lineCost || 0), 0));
        costSource = 'dynamic_ingredients';
      }
    } else if (item.preliminaryRecipeCost !== null) {
      recipeCost = item.preliminaryRecipeCost;
      costSource = 'preliminary_reference';
    }

    const selling = item.sellingPrice;
    const vatRate =
      item.category === 'Beverages'
        ? businessConfig?.beverageVatRate ?? 10
        : businessConfig?.foodVatRate ?? 10;
    const isVatInc = (businessConfig?.taxTreatment ?? 'vat_inclusive') === 'vat_inclusive';
    const rawNetSelling =
      selling !== null
        ? isVatInc
          ? selling / (1 + vatRate / 100)
          : selling
        : null;
    const netSelling = rawNetSelling !== null ? round2(rawNetSelling) : null;

    const foodCostPct =
      rawNetSelling && rawNetSelling > 0 && recipeCost !== null
        ? round2((recipeCost / rawNetSelling) * 100)
        : null;
    const grossProfit =
      rawNetSelling !== null && recipeCost !== null ? round2(rawNetSelling - recipeCost) : null;
    const grossMarginPct =
      rawNetSelling && rawNetSelling > 0 && grossProfit !== null
        ? round2((grossProfit / rawNetSelling) * 100)
        : null;

    result[item.id] = {
      menuItemId: item.id,
      name: item.name,
      category: item.category,
      sellingPrice: selling,
      netSellingPrice: netSelling,
      priceStatus: item.priceStatus,
      recipeCost,
      costSource,
      hasMissingIngredientPrices: hasMissing,
      hasEstimatedIngredientPrices: hasEstimated,
      foodCostPct,
      grossProfit,
      grossMarginPct,
      resolvedIngredients,
    };
  }

  return result;
}

export function computeComboMetrics(
  combos: ComboItem[],
  menuItems: MenuItem[],
  recipeMetrics: Record<string, ComputedRecipeMetrics>,
): ComputedComboMetrics[] {
  return combos.map((combo) => {
    const items = combo.menuItemIds
      .map((id) => menuItems.find((m) => m.id === id))
      .filter((m): m is MenuItem => Boolean(m));
    const itemNames = items.map((i) => i.name);

    const allPriced = items.length > 0 && items.every((i) => i.sellingPrice !== null);
    const alacarteTotalPrice = allPriced
      ? round2(items.reduce((sum, i) => sum + (i.sellingPrice || 0), 0))
      : null;

    const allCosted = items.length > 0 && items.every((i) => recipeMetrics[i.id]?.recipeCost !== null);
    const totalRecipeCost = allCosted
      ? round2(items.reduce((sum, i) => sum + (recipeMetrics[i.id]?.recipeCost || 0), 0))
      : null;

    const sell = combo.comboSellingPrice;
    const customerSavings =
      alacarteTotalPrice !== null && sell !== null ? round2(alacarteTotalPrice - sell) : null;
    const foodCostPct =
      sell && sell > 0 && totalRecipeCost !== null ? round2((totalRecipeCost / sell) * 100) : null;
    const grossProfit = sell !== null && totalRecipeCost !== null ? round2(sell - totalRecipeCost) : null;

    return {
      comboId: combo.id,
      name: combo.name,
      comboType: combo.comboType,
      comboSellingPrice: sell,
      alacarteTotalPrice,
      customerSavings,
      totalRecipeCost,
      foodCostPct,
      grossProfit,
      itemNames,
    };
  });
}

export function computeSupplierMetrics(
  suppliers: Supplier[],
  purchases: PurchaseRecord[],
  config: BusinessConfig,
): ComputedSupplierMetrics[] {
  const totalSpend = purchases.reduce((sum, p) => sum + p.totalNetAmount, 0);

  return suppliers.map((sup) => {
    const supPurchases = purchases.filter(
      (p) => p.supplierId === sup.id || p.supplierName.toLowerCase() === sup.name.toLowerCase(),
    );
    const supNet = supPurchases.reduce((sum, p) => sum + p.totalNetAmount, 0);
    const supGross = supPurchases.reduce((sum, p) => sum + p.totalGrossAmount, 0);
    const uniqueInvoices = new Set(supPurchases.map((p) => p.invoiceNumber || p.id)).size;
    const uniqueProducts = new Set(supPurchases.map((p) => p.articleName.toLowerCase())).size;

    const unitPrices = supPurchases.filter((p) => p.baseQuantity > 0).map((p) => p.totalNetAmount / p.baseQuantity);
    const avgUnitPrice =
      unitPrices.length > 0 ? round2(unitPrices.reduce((s, v) => s + v, 0) / unitPrices.length) : null;

    // Delivery compliance from deliveryDate vs purchaseDate + incidents
    const withDelivery = supPurchases.filter((p) => p.orderedQuantity && p.orderedQuantity > 0);
    const compliantCount = withDelivery.filter((p) => p.receivedQuantity >= (p.orderedQuantity || 0)).length;
    const deliveryCompliancePct =
      withDelivery.length > 0 ? round2((compliantCount / withDelivery.length) * 100) : null;

    const incidentCount = sup.incidents.length;
    const returnCount = sup.incidents.filter((i) => i.type === 'return').length;
    const missingCount = sup.incidents.filter((i) => i.type === 'missing_items').length;

    const weights = config.supplierScoreWeights;
    const totalWeight =
      weights.priceCompetitiveness +
      weights.deliveryReliability +
      weights.productQuality +
      weights.service +
      weights.paymentConditions;

    const scores = sup.manualScores;
    const autoReliability =
      scores.deliveryReliability !== null
        ? scores.deliveryReliability
        : deliveryCompliancePct !== null
        ? Math.max(1, Math.min(10, deliveryCompliancePct / 10))
        : null;

    const entries: [number | null, number][] = [
      [scores.priceCompetitiveness, weights.priceCompetitiveness],
      [autoReliability, weights.deliveryReliability],
      [scores.productQuality, weights.productQuality],
      [scores.service, weights.service],
      [scores.paymentConditions, weights.paymentConditions],
    ];

    let weightedSum = 0;
    let appliedWeight = 0;
    for (const [val, w] of entries) {
      if (val !== null && val !== undefined) {
        weightedSum += val * w;
        appliedWeight += w;
      }
    }
    const compositeScore = appliedWeight > 0 && totalWeight > 0 ? round2((weightedSum / appliedWeight) * 10) : null; // 0-100 scale

    const sharePct = totalSpend > 0 ? round2((supNet / totalSpend) * 100) : 0;
    const dependencyRisk: ComputedSupplierMetrics['dependencyRisk'] =
      totalSpend === 0
        ? 'none'
        : sharePct >= config.alertThresholds.maxSupplierDependencyPct
        ? 'high'
        : sharePct >= 25
        ? 'moderate'
        : 'low';

    const catalog = sup.catalogItems ?? [];
    const getItemOrderCost = (item: NonNullable<Supplier['catalogItems']>[number]) =>
      item.formatPrice !== undefined && item.formatPrice !== null
        ? item.formatPrice
        : item.unitCostNet * (item.qtyPerOrder ?? 0);

    const catalogOrderSubtotal = catalog.reduce(
      (sum, item) => sum + getItemOrderCost(item),
      0,
    );
    const hasCatalogQty = catalog.some(
      (item) => (item.qtyPerOrder ?? 0) > 0 || (item.formatPrice ?? 0) > 0,
    );
    const baseOrderSubtotal = hasCatalogQty
      ? catalogOrderSubtotal
      : sup.estimatedOrderSubtotal ?? null;
    const discountFactor = 1 - (sup.discountRate || 0) / 100;
    const plannedOrderCostNet =
      baseOrderSubtotal !== null
        ? round2(baseOrderSubtotal * discountFactor + (sup.deliveryCost || 0))
        : sup.deliveryCost > 0
        ? round2(sup.deliveryCost)
        : null;
    const plannedOrdersPerMonth = sup.ordersPerMonth ?? null;

    const hasPerItemFrequencies = catalog.some(
      (item) => item.ordersPerMonth !== null && item.ordersPerMonth !== undefined,
    );
    const plannedMonthlyCostNet = hasPerItemFrequencies && hasCatalogQty
      ? round2(
          catalog.reduce((sum, item) => {
            const freq = item.ordersPerMonth ?? plannedOrdersPerMonth ?? 0;
            return sum + getItemOrderCost(item) * discountFactor * freq;
          }, 0) +
            (sup.deliveryCost || 0) * (plannedOrdersPerMonth ?? 0),
        )
      : plannedOrdersPerMonth !== null && plannedOrderCostNet !== null
      ? round2(plannedOrdersPerMonth * plannedOrderCostNet)
      : null;
    const plannedAnnualCostNet =
      plannedMonthlyCostNet !== null ? round2(plannedMonthlyCostNet * 12) : null;

    return {
      supplierId: sup.id,
      supplierName: sup.name,
      totalNetSpend: round2(supNet),
      totalGrossSpend: round2(supGross),
      spendSharePct: sharePct,
      productCount: Math.max(uniqueProducts, sup.productsSupplied.length, catalog.length),
      purchaseCount: supPurchases.length,
      avgInvoiceValue: uniqueInvoices > 0 ? round2(supNet / uniqueInvoices) : 0,
      avgProductUnitPrice: avgUnitPrice,
      deliveryCompliancePct,
      incidentCount,
      returnCount,
      missingProductCount: missingCount,
      compositeScore,
      dependencyRisk,
      plannedOrdersPerMonth,
      plannedOrderCostNet,
      plannedMonthlyCostNet,
      plannedAnnualCostNet,
      catalogItemCount: catalog.length,
    };
  });
}

export function computeAbcAnalysis(
  items: { key: string; label: string; sublabel?: string; value: number }[],
  aMaxPct: number,
  bMaxPct: number,
): AbcItem[] {
  const positive = items.filter((i) => i.value > 0).sort((a, b) => b.value - a.value);
  const total = positive.reduce((s, i) => s + i.value, 0);
  if (total <= 0) return [];

  let cumulative = 0;
  return positive.map((item) => {
    cumulative += item.value;
    const sharePct = (item.value / total) * 100;
    const cumulativePct = (cumulative / total) * 100;
    const prevCumPct = ((cumulative - item.value) / total) * 100;
    const classification: 'A' | 'B' | 'C' =
      prevCumPct < aMaxPct ? 'A' : prevCumPct < bMaxPct ? 'B' : 'C';

    return {
      key: item.key,
      label: item.label,
      sublabel: item.sublabel,
      value: round2(item.value),
      sharePct: round2(sharePct),
      cumulativeValue: round2(cumulative),
      cumulativePct: round2(cumulativePct),
      classification,
    };
  });
}

export type KraljicQuadrant = 'Estratégico' | 'Apalancado' | 'Cuello de Botella' | 'Rutinario';

export interface KraljicItem {
  productId: string;
  productName: string;
  category: string;
  family: string;
  annualOrTotalSpend: number;
  recipeUsageCount: number;
  supplyRiskScore: number; // 0-100
  profitImpactScore: number; // 0-100
  supplyRiskSource: 'manual' | 'calculated';
  profitImpactSource: 'manual' | 'calculated';
  quadrant: KraljicQuadrant;
  strategyRecommendation: string;
  strategicNote: string;
}

export function computeKraljicMatrix(
  db: GuayMimaiDatabase,
  priceMetrics: Record<string, ProductPriceMetrics>,
): KraljicItem[] {
  const totalSpendAll = Object.values(priceMetrics).reduce((s, pm) => s + pm.totalExpenditureNet, 0);
  const maxSpend = Math.max(1, ...Object.values(priceMetrics).map((pm) => pm.totalExpenditureNet));

  return db.products.map((prod) => {
    const pm = priceMetrics[prod.id];
    const spend = pm?.totalExpenditureNet ?? 0;

    // Count how many menu recipes depend on this ingredient
    const recipeUsageCount = db.menuItems.filter((mi) =>
      mi.ingredients.some((ing) => ing.productId === prod.id),
    ).length;

    // Count alternative suppliers (from purchases + supplier catalog)
    const purchaseSupNames = new Set(
      db.purchases
        .filter(
          (p) =>
            p.productId === prod.id || p.articleName.toLowerCase() === prod.name.toLowerCase(),
        )
        .map((p) => p.supplierName.toLowerCase()),
    );
    const catalogSupCount = db.suppliers.filter((s) =>
      (s.catalogItems ?? []).some(
        (c) => c.productId === prod.id || c.itemName.toLowerCase() === prod.name.toLowerCase(),
      ),
    ).length;
    const supplierOptions = Math.max(purchaseSupNames.size, catalogSupCount, prod.primarySupplierId ? 1 : 0);

    // Calculated Profit Impact (0-100): combines spend share + recipe criticality + Chimi core dependency
    const spendNorm = totalSpendAll > 0 ? Math.min(100, (spend / maxSpend) * 75 + (spend / totalSpendAll) * 100) : 0;
    const recipeNorm = Math.min(100, recipeUsageCount * 22);
    const autoImpact = round2(Math.min(95, Math.max(15, spendNorm * 0.6 + recipeNorm * 0.4 || 30)));

    // Calculated Supply Risk (0-100): single/no supplier, lead time, price volatility
    const supplierRisk = supplierOptions <= 1 ? 45 : supplierOptions === 2 ? 25 : 10;
    const leadRisk = Math.min(30, (prod.leadTimeDays || 1) * 6);
    const volRisk =
      pm?.priceVariationPct !== null && pm?.priceVariationPct !== undefined
        ? Math.min(25, Math.abs(pm.priceVariationPct))
        : 10;
    const autoRisk = round2(Math.min(95, Math.max(10, supplierRisk + leadRisk + volRisk)));

    const manualImpact = prod.kraljicManual?.profitImpactScore;
    const manualRisk = prod.kraljicManual?.supplyRiskScore;

    const profitImpactScore =
      manualImpact !== null && manualImpact !== undefined ? round2(manualImpact * 10) : autoImpact;
    const supplyRiskScore =
      manualRisk !== null && manualRisk !== undefined ? round2(manualRisk * 10) : autoRisk;

    const highImpact = profitImpactScore >= 50;
    const highRisk = supplyRiskScore >= 50;

    let quadrant: KraljicQuadrant = 'Rutinario';
    let strategyRecommendation =
      'Estandarizar pedidos, automatizar reposición y consolidar entregas para reducir carga administrativa.';
    if (highImpact && highRisk) {
      quadrant = 'Estratégico';
      strategyRecommendation =
        'Acuerdos marco a largo plazo, stock de seguridad reforzado, homologación de 2º proveedor y seguimiento semanal de calidad.';
    } else if (highImpact && !highRisk) {
      quadrant = 'Apalancado';
      strategyRecommendation =
        'Licitación competitiva entre múltiples proveedores, negociación por volumen/rappel y optimización de coste unitario.';
    } else if (!highImpact && highRisk) {
      quadrant = 'Cuello de Botella';
      strategyRecommendation =
        'Asegurar continuidad de suministro con stock tampón, buscar sustitutos técnicos en carta y diversificar origen.';
    }

    return {
      productId: prod.id,
      productName: prod.name,
      category: prod.category,
      family: prod.family,
      annualOrTotalSpend: round2(spend),
      recipeUsageCount,
      supplyRiskScore,
      profitImpactScore,
      supplyRiskSource: manualRisk !== null && manualRisk !== undefined ? 'manual' : 'calculated',
      profitImpactSource: manualImpact !== null && manualImpact !== undefined ? 'manual' : 'calculated',
      quadrant,
      strategyRecommendation,
      strategicNote: prod.kraljicManual?.strategicNote || '',
    };
  });
}

export function computeInventoryAnalysis(
  db: GuayMimaiDatabase,
  priceMetrics: Record<string, ProductPriceMetrics>,
  windowDays: number,
): InventoryAnalysisItem[] {
  const cutoffDate = new Date();
  cutoffDate.setDate(cutoffDate.getDate() - windowDays);
  const cutoffIso = cutoffDate.toISOString().slice(0, 10);

  const soonDate = new Date();
  soonDate.setDate(soonDate.getDate() + 7);
  const soonIso = soonDate.toISOString().slice(0, 10);

  return db.products.map((prod) => {
    const pm = priceMetrics[prod.id];
    const effectiveUnitPrice = pm?.effectiveUnitPrice ?? null;
    const inventoryValue =
      effectiveUnitPrice !== null ? round2(prod.currentStock * effectiveUnitPrice) : null;

    const moves = db.stockMovements.filter(
      (m) => m.productId === prod.id && m.date >= cutoffIso,
    );
    const consumedFromMovements = moves
      .filter((m) => m.type === 'out' || m.type === 'sale_deduction')
      .reduce((s, m) => s + Math.abs(m.quantity), 0);

    // Also include recipe-linked sales consumption if recorded
    let consumedFromSales = 0;
    const windowSales = db.salesRecords.filter((s) => s.date >= cutoffIso);
    for (const sale of windowSales) {
      if (!sale.menuItemId) continue;
      const mi = db.menuItems.find((m) => m.id === sale.menuItemId);
      if (!mi) continue;
      for (const ing of mi.ingredients) {
        if (ing.productId === prod.id) {
          const yieldFactor = Math.max(1, ing.edibleYieldPct || 100) / 100;
          const conv = ing.unitConversionFactor > 0 ? ing.unitConversionFactor : 1;
          consumedFromSales += ((ing.recipeQuantity / yieldFactor) / conv) * sale.quantity;
        }
      }
    }

    const totalConsumedWindow = round2(consumedFromMovements + consumedFromSales);
    const avgDailyConsumption = windowDays > 0 ? round2(totalConsumedWindow / windowDays) : 0;
    const daysOfCoverage =
      avgDailyConsumption > 0 ? round2(prod.currentStock / avgDailyConsumption) : null;

    const stockRotation =
      prod.currentStock > 0 && totalConsumedWindow > 0
        ? round2(totalConsumedWindow / prod.currentStock)
        : null;

    const reorderPoint = round2(avgDailyConsumption * prod.leadTimeDays + prod.safetyStock);

    // Respect delivery pattern (e.g., 2 deliveries/week -> 3.5 days cycle coverage) and supplier MOQ
    const deliveryIntervalDays = prod.deliveriesPerWeek > 0 ? 7 / prod.deliveriesPerWeek : 7;
    const targetStockForCycle =
      avgDailyConsumption > 0
        ? Math.min(
            prod.maxStock || Infinity,
            Math.max(prod.minStock, avgDailyConsumption * (prod.leadTimeDays + deliveryIntervalDays) + prod.safetyStock),
          )
        : prod.minStock;

    let recommendedOrderQty = Math.max(0, round2(targetStockForCycle - prod.currentStock));
    // Check supplier minimum order if applicable
    if (recommendedOrderQty > 0 && prod.primarySupplierId && effectiveUnitPrice && effectiveUnitPrice > 0) {
      const sup = db.suppliers.find((s) => s.id === prod.primarySupplierId);
      if (sup && sup.minimumOrder > 0) {
        const minQtyForMoq = sup.minimumOrder / effectiveUnitPrice;
        if (recommendedOrderQty < minQtyForMoq && prod.maxStock >= prod.currentStock + minQtyForMoq) {
          recommendedOrderQty = round2(minQtyForMoq);
        }
      }
    }

    const wasteWindow = db.wasteRecords.filter(
      (w) => w.productId === prod.id && w.date >= cutoffIso,
    );
    const wasteQtyWindow = round2(wasteWindow.reduce((s, w) => s + w.quantity, 0));
    const wasteCostWindow =
      effectiveUnitPrice !== null ? round2(wasteQtyWindow * effectiveUnitPrice) : 0;

    let status: InventoryAnalysisItem['status'] = 'optimal';
    if (prod.currentStock <= 0) {
      status = 'stockout';
    } else if (prod.currentStock <= Math.max(prod.minStock, reorderPoint)) {
      status = 'low';
    } else if (prod.maxStock > 0 && prod.currentStock > prod.maxStock) {
      status = 'overstock';
    } else if (totalConsumedWindow === 0 && moves.length === 0) {
      status = 'no_movement';
    } else if (daysOfCoverage !== null && daysOfCoverage > db.businessConfig.alertThresholds.slowMovingDays) {
      status = 'slow_moving';
    }

    const expiringSoon = Boolean(prod.expirationDate && prod.expirationDate <= soonIso);

    return {
      product: prod,
      effectiveUnitPrice,
      inventoryValue,
      totalConsumedWindow,
      avgDailyConsumption,
      daysOfCoverage,
      stockRotation,
      reorderPoint,
      recommendedOrderQty,
      status,
      wasteQtyWindow,
      wasteCostWindow,
      expiringSoon,
    };
  });
}

export function computeMenuEngineering(
  menuItems: MenuItem[],
  recipeMetrics: Record<string, ComputedRecipeMetrics>,
  salesRecords: SalesRecord[],
  popularityFactor: number,
  categoryFilter?: string,
): MenuEngineeringItem[] {
  const filteredMenu = menuItems.filter(
    (m) => !categoryFilter || categoryFilter === 'all' || m.category === categoryFilter,
  );

  // Aggregate actual sales per menuItemId
  const salesByItem = new Map<string, { qty: number; revenue: number }>();
  for (const s of salesRecords) {
    if (!s.menuItemId) continue;
    const prev = salesByItem.get(s.menuItemId) ?? { qty: 0, revenue: 0 };
    salesByItem.set(s.menuItemId, {
      qty: prev.qty + s.quantity,
      revenue: prev.revenue + s.grossRevenue,
    });
  }

  const analyzable = filteredMenu.filter((m) => {
    const rm = recipeMetrics[m.id];
    const sold = salesByItem.get(m.id)?.qty ?? 0;
    return rm && rm.sellingPrice !== null && rm.recipeCost !== null && sold > 0;
  });

  const totalUnitsSold = analyzable.reduce((s, m) => s + (salesByItem.get(m.id)?.qty ?? 0), 0);
  const totalContribution = analyzable.reduce((s, m) => {
    const rm = recipeMetrics[m.id];
    const sold = salesByItem.get(m.id)?.qty ?? 0;
    const cm = (rm.sellingPrice || 0) - (rm.recipeCost || 0);
    return s + cm * sold;
  }, 0);

  const avgContributionMargin = totalUnitsSold > 0 ? round2(totalContribution / totalUnitsSold) : 0;
  const popularityBenchmarkPct =
    analyzable.length > 0 ? round2((100 / analyzable.length) * popularityFactor) : 0;

  return filteredMenu.map((item) => {
    const rm = recipeMetrics[item.id];
    const sales = salesByItem.get(item.id) ?? { qty: 0, revenue: 0 };
    const unitsSold = sales.qty;
    const popularityPct = totalUnitsSold > 0 ? round2((unitsSold / totalUnitsSold) * 100) : 0;
    const selling = rm?.sellingPrice ?? null;
    const cost = rm?.recipeCost ?? null;
    const cm = selling !== null && cost !== null ? round2(selling - cost) : null;
    const totalRev = round2(sales.revenue > 0 ? sales.revenue : (selling || 0) * unitsSold);
    const totalCost = cost !== null ? round2(cost * unitsSold) : 0;
    const totalContrib = cm !== null ? round2(cm * unitsSold) : 0;

    let classification: MenuEngineeringClass = 'Insufficient Data';
    const recommendations: string[] = [];

    if (cm !== null && unitsSold > 0 && totalUnitsSold > 0) {
      const highPop = popularityPct >= popularityBenchmarkPct;
      const highMargin = cm >= avgContributionMargin;

      if (highPop && highMargin) {
        classification = 'Star';
        recommendations.push(
          'Mantener calidad y gramaje estándar sin alterar la receta.',
          'Destacar en zona visual prioritaria de carta y sugerir en upselling con bebida.',
        );
      } else if (highPop && !highMargin) {
        classification = 'Plowhorse';
        recommendations.push(
          `Evaluar ajuste gradual de PVP (+€0.50 a +€1.00) dado su alto tirón (${popularityPct}% de ventas).`,
          'Renegociar ingredientes principales o estandarizar gramajes para reducir food cost.',
          'Empaquetar en combos con guarniciones/bebidas de alto margen.',
        );
      } else if (!highPop && highMargin) {
        classification = 'Puzzle';
        recommendations.push(
          `Potenciar visibilidad en carta y prescripción en barra (margen unitario de ${formatEUR(cm)}).`,
          'Probar degustaciones o mención destacada en combos promocionales.',
        );
      } else {
        classification = 'Dog';
        recommendations.push(
          'Revisar relevancia en carta: baja rotación y bajo margen de contribución.',
          'Considerar reformulación de costes o sustitución por producto más rentable.',
        );
      }
    } else {
      if (selling === null) recommendations.push('Configurar precio de venta definitivo.');
      if (cost === null) recommendations.push('Completar escandallo con costes reales de ingredientes.');
      if (unitsSold === 0) recommendations.push('Importar o registrar ventas reales para activar clasificación Kasavana & Smith.');
    }

    return {
      menuItemId: item.id,
      name: item.name,
      category: item.category,
      unitsSold,
      popularityPct,
      popularityBenchmarkPct,
      sellingPrice: selling,
      recipeCost: cost,
      contributionMargin: cm,
      avgContributionMargin,
      totalRevenue: totalRev,
      totalRecipeCost: totalCost,
      totalContribution: totalContrib,
      foodCostPct: rm?.foodCostPct ?? null,
      classification,
      recommendations,
    };
  });
}

export function computeFinancialSummary(db: GuayMimaiDatabase): FinancialSummary {
  const cfg = db.businessConfig;
  const fin = db.financialConfig;

  const grossSalesActual = round2(db.salesRecords.reduce((s, r) => s + r.grossRevenue, 0));
  const netSalesActual = round2(
    db.salesRecords.reduce((s, r) => {
      if (r.netRevenue > 0) return s + r.netRevenue;
      const vat = r.vatRate || cfg.foodVatRate;
      return s + (cfg.taxTreatment === 'vat_inclusive' ? r.grossRevenue / (1 + vat / 100) : r.grossRevenue);
    }, 0),
  );

  const totalRevenueActual = round2(netSalesActual + (fin.otherRevenueMonthly || 0));
  const actualPurchasesNet = round2(db.purchases.reduce((s, p) => s + p.totalNetAmount, 0));

  const varExpensesFromLog = db.expenses
    .filter((e) => e.costType === 'variable' && !e.syncedToBudget)
    .reduce((s, e) => s + (e.vatIncluded ? e.amount / (1 + e.vatRate / 100) : e.amount), 0);

  const packagingBudget = fin.monthlyVariableExtra.packaging || 0;
  const otherVarBudget = fin.monthlyVariableExtra.otherVariable || 0;
  const actualPackagingAndOtherVar = round2(varExpensesFromLog + packagingBudget + otherVarBudget);
  const totalVariableCosts = round2(actualPurchasesNet + actualPackagingAndOtherVar);

  const grossProfit = round2(totalRevenueActual - totalVariableCosts);
  const grossMarginPct =
    totalRevenueActual > 0 ? round2((grossProfit / totalRevenueActual) * 100) : null;
  const foodCostPct =
    netSalesActual > 0 ? round2((actualPurchasesNet / netSalesActual) * 100) : null;

  const fixedBudget = fin.monthlyBudgetFixed;
  const fixedFromBudget =
    (fixedBudget.rent || 0) +
    (fixedBudget.personnel || 0) +
    (fixedBudget.utilities || 0) +
    (fixedBudget.insurance || 0) +
    (fixedBudget.software || 0) +
    (fixedBudget.marketing || 0) +
    (fixedBudget.maintenance || 0) +
    (fixedBudget.otherOperating || 0);

  const extraFixedExpenses = db.expenses
    .filter((e) => e.costType === 'fixed' && e.id !== 'exp-rent-base' && !e.syncedToBudget)
    .reduce((s, e) => s + (e.vatIncluded ? e.amount / (1 + e.vatRate / 100) : e.amount), 0);

  const fixedCostsTotal = round2(fixedFromBudget + extraFixedExpenses);
  const personnelFromLog = db.expenses
    .filter((e) => e.category === 'personnel' && !e.syncedToBudget)
    .reduce((s, e) => s + (e.vatIncluded ? e.amount / (1 + e.vatRate / 100) : e.amount), 0);
  const laborCostTotal = round2((fixedBudget.personnel || 0) + personnelFromLog);
  const laborCostPct =
    netSalesActual > 0 && laborCostTotal > 0 ? round2((laborCostTotal / netSalesActual) * 100) : null;

  const primeCost = round2(actualPurchasesNet + laborCostTotal);
  const primeCostPct =
    netSalesActual > 0 ? round2((primeCost / netSalesActual) * 100) : null;

  const ebitda = round2(grossProfit - fixedCostsTotal);
  const operatingMarginPct =
    totalRevenueActual > 0 ? round2((ebitda / totalRevenueActual) * 100) : null;

  const contributionRatio =
    totalRevenueActual > 0 ? grossProfit / totalRevenueActual : null;
  const breakEvenSalesMonthly =
    contributionRatio && contributionRatio > 0 ? round2(fixedCostsTotal / contributionRatio) : null;

  const transactionCountActual = db.salesRecords.reduce((s, r) => s + r.quantity, 0);
  const averageTicketActual =
    transactionCountActual > 0 ? round2(grossSalesActual / transactionCountActual) : null;

  const breakEvenTransactionsMonthly =
    breakEvenSalesMonthly && averageTicketActual && averageTicketActual > 0
      ? Math.ceil(breakEvenSalesMonthly / averageTicketActual)
      : null;

  const revenuePerOperatingDay =
    netSalesActual > 0 && cfg.operatingDaysPerMonth > 0
      ? round2(netSalesActual / cfg.operatingDaysPerMonth)
      : null;
  const revenuePerEmployee =
    netSalesActual > 0 && cfg.workforceCount > 0
      ? round2(netSalesActual / cfg.workforceCount)
      : null;

  const inv = fin.initialInvestmentBreakdown;
  const startupExpensesSum = db.expenses
    .filter((e) => e.costType === 'startup' && !e.syncedToBudget)
    .reduce((s, e) => s + (e.vatIncluded ? e.amount / (1 + e.vatRate / 100) : e.amount), 0);
  const customInvSum =
    (inv.businessTransfer || 0) +
    (inv.equipment || 0) +
    (inv.furniture || 0) +
    (inv.renovation || 0) +
    (inv.licenses || 0) +
    (inv.initialInventory || 0) +
    (inv.otherStartup || 0) +
    startupExpensesSum;
  const hasDetailedInv =
    inv.equipment !== null ||
    inv.furniture !== null ||
    inv.renovation !== null ||
    inv.licenses !== null ||
    inv.initialInventory !== null ||
    inv.otherStartup !== null ||
    startupExpensesSum > 0;
  const initialInvestmentTotal = hasDetailedInv ? round2(customInvSum) : inv.totalReference;

  const paybackMonths =
    ebitda > 0 ? round2(initialInvestmentTotal / ebitda) : null;

  const missingCostFields: string[] = [];
  if (fixedBudget.personnel === null && personnelFromLog === 0) {
    missingCostFields.push('Coste mensual de personal (7 empleados)');
  }

  const taxTreatmentNote =
    cfg.taxTreatment === 'vat_inclusive'
      ? `Precios de venta tratados con IVA incluido (Comida ${cfg.foodVatRate}%, Bebida ${cfg.beverageVatRate}%). Base imponible neta calculada automáticamente.`
      : `Cifras de venta tratadas como base imponible sin IVA (IVA ${cfg.foodVatRate}% / ${cfg.beverageVatRate}% excluido).`;

  return {
    grossSalesActual,
    netSalesActual,
    otherRevenue: fin.otherRevenueMonthly || 0,
    totalRevenueActual,
    actualFoodAndBevPurchasesNet: actualPurchasesNet,
    actualPackagingAndOtherVar,
    totalVariableCosts,
    grossProfit,
    grossMarginPct,
    foodCostPct,
    fixedCostsTotal,
    laborCostTotal,
    laborCostPct,
    primeCost,
    primeCostPct,
    ebitda,
    operatingMarginPct,
    breakEvenSalesMonthly,
    breakEvenTransactionsMonthly,
    averageTicketActual,
    transactionCountActual,
    revenuePerOperatingDay,
    revenuePerEmployee,
    paybackMonths,
    initialInvestmentTotal,
    taxTreatmentNote,
    missingCostFields,
  };
}

export function getOperatingMode(db: GuayMimaiDatabase): 'pre_opening' | 'operational' {
  return db.salesRecords.length === 0 ? 'pre_opening' : 'operational';
}

export interface ProjectedItemDemand {
  menuItemId: string;
  name: string;
  category: MenuItem['category'];
  mixPct: number;
  projectedMonthlyUnits: number;
  projectedMonthlyRevenue: number | null;
  projectedMonthlyRecipeCost: number | null;
}

export interface ProjectedIngredientRequirement {
  productId: string;
  productName: string;
  baseUnit: string;
  projectedMonthlyConsumption: number;
  projectedDailyConsumption: number;
  currentStock: number;
  safetyAndLeadTimeBuffer: number;
  recommendedPurchaseQty: number;
  unitCost: number | null;
  estimatedPurchaseBudget: number | null;
}

export interface ScenarioSimulationResult {
  isConfigured: boolean;
  dailyTransactions: number | null;
  weeklyTransactions: number | null;
  monthlyTransactions: number | null;
  dailyRevenue: number | null;
  weeklyRevenue: number | null;
  monthlyRevenue: number | null;
  annualRevenue: number | null;
  foodCostSource: 'recipe_mix' | 'estimated_pct' | 'unconfigured';
  effectiveFoodCostPct: number | null;
  monthlyFoodCost: number | null;
  monthlyContributionMargin: number | null;
  contributionMarginPct: number | null;
  monthlyEbitda: number | null;
  breakEvenSalesMonthly: number | null;
  breakEvenTransactionsMonthly: number | null;
  breakEvenCustomersPerDay: number | null;
  paybackMonths: number | null;
  monthlyBreakdown: { month: string; revenue: number; foodCost: number; ebitda: number }[];
  itemDemands: ProjectedItemDemand[];
  ingredientRequirements: ProjectedIngredientRequirement[];
  totalMixPctConfigured: number;
  totalProjectedPurchaseBudget: number | null;
}

export function computeScenarioProjection(
  scenario: ForecastScenario,
  db: GuayMimaiDatabase,
  recipeMetrics: Record<string, ComputedRecipeMetrics>,
  priceMetrics: Record<string, ProductPriceMetrics>,
  fixedMonthlyCosts: number,
  initialInvestmentTotal: number,
): ScenarioSimulationResult {
  if (scenario.customersPerDay === null || scenario.averageTicket === null) {
    return {
      isConfigured: false,
      dailyTransactions: null,
      weeklyTransactions: null,
      monthlyTransactions: null,
      dailyRevenue: null,
      weeklyRevenue: null,
      monthlyRevenue: null,
      annualRevenue: null,
      foodCostSource: 'unconfigured',
      effectiveFoodCostPct: null,
      monthlyFoodCost: null,
      monthlyContributionMargin: null,
      contributionMarginPct: null,
      monthlyEbitda: null,
      breakEvenSalesMonthly: null,
      breakEvenTransactionsMonthly: null,
      breakEvenCustomersPerDay: null,
      paybackMonths: null,
      monthlyBreakdown: [],
      itemDemands: [],
      ingredientRequirements: [],
      totalMixPctConfigured: 0,
      totalProjectedPurchaseBudget: null,
    };
  }

  const baseDays = scenario.operatingDaysPerMonth || 26;
  const wdMult = scenario.weekdayMultiplier ?? 1;
  const weMult = scenario.weekendMultiplier ?? 1;
  const weekendShare = 8 / 26;
  const blendedMultiplier = (1 - weekendShare) * wdMult + weekendShare * weMult;
  const marketingFactor = 1 + (scenario.marketingLiftPct ?? 0) / 100;

  const dailyTransactions = round2(scenario.customersPerDay * blendedMultiplier * marketingFactor);
  const monthlyTransactions = Math.round(dailyTransactions * baseDays);
  const weeklyTransactions = round2(dailyTransactions * (baseDays / 4.33));

  const monthlyRevenue = round2(monthlyTransactions * scenario.averageTicket);
  const dailyRevenue = round2(monthlyRevenue / baseDays);
  const weeklyRevenue = round2(dailyRevenue * 6);

  // Product Sales Mix -> Item Demand & Recipe Food Cost
  const itemsPerTx = scenario.customerBehavior.itemsPerTransaction ?? 1;
  const totalUnitsProjected = monthlyTransactions * itemsPerTx;
  const mixEntries = Object.entries(scenario.productMixPct || {}).filter(
    ([, val]) => val !== null && val !== undefined && val > 0,
  ) as [string, number][];
  const totalMixPctConfigured = round2(mixEntries.reduce((s, [, v]) => s + v, 0));

  const itemDemands: ProjectedItemDemand[] = mixEntries
    .map(([menuItemId, pct]) => {
      const mi = db.menuItems.find((m) => m.id === menuItemId);
      if (!mi) return null;
      const rm = recipeMetrics[mi.id];
      const units = round2(totalUnitsProjected * (pct / 100));
      const rev = mi.sellingPrice !== null ? round2(units * mi.sellingPrice) : null;
      const cost = rm?.recipeCost !== null && rm?.recipeCost !== undefined ? round2(units * rm.recipeCost) : null;
      return {
        menuItemId,
        name: mi.name,
        category: mi.category,
        mixPct: pct,
        projectedMonthlyUnits: units,
        projectedMonthlyRevenue: rev,
        projectedMonthlyRecipeCost: cost,
      };
    })
    .filter((x): x is ProjectedItemDemand => Boolean(x));

  // Projected Ingredient Consumption & Purchasing / Inventory Needs
  const ingMap = new Map<string, number>();
  for (const demand of itemDemands) {
    const mi = db.menuItems.find((m) => m.id === demand.menuItemId);
    if (!mi) continue;
    for (const line of mi.ingredients) {
      if (!line.productId) continue;
      const yieldFactor = Math.max(1, line.edibleYieldPct || 100) / 100;
      const conv = line.unitConversionFactor > 0 ? line.unitConversionFactor : 1;
      const grossPerPortion = (line.recipeQuantity / yieldFactor) / conv;
      const totalMonthlyQty = grossPerPortion * demand.projectedMonthlyUnits;
      ingMap.set(line.productId, (ingMap.get(line.productId) ?? 0) + totalMonthlyQty);
    }
  }

  const ingredientRequirements: ProjectedIngredientRequirement[] = Array.from(ingMap.entries()).map(
    ([productId, monthlyQty]) => {
      const prod = db.products.find((p) => p.id === productId);
      const pm = priceMetrics[productId];
      const dailyQty = baseDays > 0 ? monthlyQty / baseDays : 0;
      const safetyAndLeadTimeBuffer = prod
        ? round2(dailyQty * prod.leadTimeDays + prod.safetyStock)
        : 0;
      const currentStock = prod?.currentStock ?? 0;
      const recommendedPurchaseQty = Math.max(
        0,
        round2(monthlyQty + safetyAndLeadTimeBuffer - currentStock),
      );
      const unitCost = pm?.effectiveUnitPrice ?? null;
      const estimatedPurchaseBudget =
        unitCost !== null ? round2(recommendedPurchaseQty * unitCost) : null;

      return {
        productId,
        productName: prod?.name || productId,
        baseUnit: prod?.baseUnit || 'ud',
        projectedMonthlyConsumption: round2(monthlyQty),
        projectedDailyConsumption: round2(dailyQty),
        currentStock,
        safetyAndLeadTimeBuffer,
        recommendedPurchaseQty,
        unitCost,
        estimatedPurchaseBudget,
      };
    },
  );

  const budgetedItems = ingredientRequirements.filter((i) => i.estimatedPurchaseBudget !== null);
  const totalProjectedPurchaseBudget =
    budgetedItems.length > 0
      ? round2(budgetedItems.reduce((s, i) => s + (i.estimatedPurchaseBudget || 0), 0))
      : null;

  // Determine Food Cost from recipe mix if >= 50% mix configured & costed, else explicit estimatedFoodCostPct
  let foodCostSource: ScenarioSimulationResult['foodCostSource'] = 'unconfigured';
  let effectiveFoodCostPct: number | null = null;
  let monthlyFoodCost: number | null = null;

  const mixCostSum = itemDemands.reduce((s, d) => s + (d.projectedMonthlyRecipeCost || 0), 0);
  if (totalMixPctConfigured >= 50 && mixCostSum > 0 && monthlyRevenue > 0) {
    // Scale up proportionally if mix is e.g. 80%
    const scaledCost = round2(mixCostSum * (100 / totalMixPctConfigured));
    monthlyFoodCost = scaledCost;
    effectiveFoodCostPct = round2((scaledCost / monthlyRevenue) * 100);
    foodCostSource = 'recipe_mix';
  } else if (scenario.estimatedFoodCostPct !== null) {
    effectiveFoodCostPct = scenario.estimatedFoodCostPct;
    monthlyFoodCost = round2(monthlyRevenue * (effectiveFoodCostPct / 100));
    foodCostSource = 'estimated_pct';
  }

  const monthNames = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
  const growthRate = (scenario.monthlyGrowthPct ?? 0) / 100;
  const fcRatio = effectiveFoodCostPct !== null ? effectiveFoodCostPct / 100 : 0;

  const monthlyBreakdown = monthNames.map((m, idx) => {
    const seasonal = scenario.seasonalMultipliers[idx] ?? 1;
    const growth = Math.pow(1 + growthRate, idx);
    const rev = round2(monthlyRevenue * seasonal * growth);
    const fc = effectiveFoodCostPct !== null ? round2(rev * fcRatio) : 0;
    const ebitda = round2(rev - fc - fixedMonthlyCosts);
    return { month: m, revenue: rev, foodCost: fc, ebitda };
  });

  const annualRevenue = round2(monthlyBreakdown.reduce((s, r) => s + r.revenue, 0));
  const monthlyContributionMargin =
    monthlyFoodCost !== null ? round2(monthlyRevenue - monthlyFoodCost) : null;
  const contributionMarginPct =
    monthlyContributionMargin !== null && monthlyRevenue > 0
      ? round2((monthlyContributionMargin / monthlyRevenue) * 100)
      : null;
  const monthlyEbitda =
    monthlyContributionMargin !== null
      ? round2(monthlyContributionMargin - fixedMonthlyCosts)
      : null;

  const cmRatio =
    contributionMarginPct !== null && contributionMarginPct > 0 ? contributionMarginPct / 100 : null;
  const breakEvenSalesMonthly =
    cmRatio && fixedMonthlyCosts > 0 ? round2(fixedMonthlyCosts / cmRatio) : null;
  const breakEvenTransactionsMonthly =
    breakEvenSalesMonthly && scenario.averageTicket > 0
      ? Math.ceil(breakEvenSalesMonthly / scenario.averageTicket)
      : null;
  const breakEvenCustomersPerDay =
    breakEvenTransactionsMonthly && baseDays > 0
      ? round2(breakEvenTransactionsMonthly / (baseDays * blendedMultiplier * marketingFactor))
      : null;
  const paybackMonths =
    monthlyEbitda !== null && monthlyEbitda > 0
      ? round2(initialInvestmentTotal / monthlyEbitda)
      : null;

  return {
    isConfigured: true,
    dailyTransactions,
    weeklyTransactions,
    monthlyTransactions,
    dailyRevenue,
    weeklyRevenue,
    monthlyRevenue,
    annualRevenue,
    foodCostSource,
    effectiveFoodCostPct,
    monthlyFoodCost,
    monthlyContributionMargin,
    contributionMarginPct,
    monthlyEbitda,
    breakEvenSalesMonthly,
    breakEvenTransactionsMonthly,
    breakEvenCustomersPerDay,
    paybackMonths,
    monthlyBreakdown,
    itemDemands,
    ingredientRequirements,
    totalMixPctConfigured,
    totalProjectedPurchaseBudget,
  };
}

export function generateSmartAlerts(
  db: GuayMimaiDatabase,
  priceMetrics: Record<string, ProductPriceMetrics>,
  recipeMetrics: Record<string, ComputedRecipeMetrics>,
  supplierMetrics: ComputedSupplierMetrics[],
  inventoryItems: InventoryAnalysisItem[],
  financials: FinancialSummary,
): SmartAlert[] {
  const alerts: SmartAlert[] = [];
  const thresholds = db.businessConfig.alertThresholds;

  // 1. Pre-opening supplier & operational readiness checks (no invoice/TPV upload nagging)
  if (db.suppliers.length === 0) {
    alerts.push({
      id: 'missing-suppliers',
      domain: 'suppliers',
      severity: 'warning',
      kind: 'missing_data',
      title: 'Pendiente registrar proveedores, precios y frecuencia de reparto',
      whatHappened: 'Aún no hay proveedores cargados con sus tarifas ni días/veces de compra al mes.',
      whyItMatters: 'El coste real de escandallos, el calendario de recepciones y el presupuesto mensual dependen de tus proveedores.',
      impactText: '0 proveedores activos',
      recommendedAction: 'Añade tus proveedores, sus precios por artículo y cuántas veces vendrán en el módulo Proveedores.',
    });
  } else {
    const incompleteSups = db.suppliers.filter(
      (s) => !s.ordersPerMonth || (s.catalogItems?.length ?? 0) === 0,
    );
    if (incompleteSups.length > 0) {
      alerts.push({
        id: 'incomplete-suppliers',
        domain: 'suppliers',
        severity: 'info',
        kind: 'missing_data',
        title: `${incompleteSups.length} proveedor(es) sin tarifario o frecuencia mensual`,
        whatHappened: `Falta completar artículos/precios o pedidos al mes en: ${incompleteSups.map((s) => s.name).slice(0, 3).join(', ')}.`,
        whyItMatters: 'Completar precios y frecuencia permite proyectar el gasto mensual y vincular costes a los chimis.',
        impactText: `${incompleteSups.length} proveedores incompletos`,
        recommendedAction: 'Abre Artículos y Costes en Proveedores para asignar precios y entregas mensuales.',
      });
    }
  }

  if (db.salesRecords.length === 0) {
    alerts.push({
      id: 'pre-opening-mode',
      domain: 'financials',
      severity: 'info',
      kind: 'missing_data',
      title: 'Proyecto en Modo Preapertura (26 días/mes)',
      whatHappened: 'GUAY MIMAI está en fase de preparación previa a la apertura comercial.',
      whyItMatters: 'La plataforma trabaja con tus proveedores, PVP/márgenes de chimis, gastos de apertura y escenarios simulados.',
      impactText: 'Modo Preapertura activo',
      recommendedAction: 'Completa tus proveedores, escandallos de chimis, gastos de apertura y escenarios de demanda.',
    });
  }

  // 2. Purchasing price spikes & duplicate invoices
  const dupInvoices = db.purchases.filter((p) => p.isDuplicate);
  if (dupInvoices.length > 0) {
    alerts.push({
      id: 'dup-invoices',
      domain: 'purchasing',
      severity: 'critical',
      kind: 'confirmed_problem',
      title: `${dupInvoices.length} línea(s) con posible factura duplicada`,
      whatHappened: `Se detectaron coincidencias de número de factura, proveedor y fecha (${dupInvoices.map((d) => d.invoiceNumber).slice(0, 3).join(', ')}).`,
      whyItMatters: 'Las facturas duplicadas inflan el gasto total, distorsionan el Food Cost y alteran la valoración de inventario.',
      impactText: `Exposición estimada: ${formatEUR(dupInvoices.reduce((s, d) => s + d.totalGrossAmount, 0))}`,
      recommendedAction: 'Revisar el listado de compras y eliminar o validar los registros marcados como duplicados.',
    });
  }

  for (const pm of Object.values(priceMetrics)) {
    if (pm.priceVariationPct !== null && pm.priceVariationPct >= thresholds.priceSpikePct) {
      alerts.push({
        id: `spike-${pm.productId}`,
        domain: 'purchasing',
        severity: 'critical',
        kind: 'confirmed_problem',
        title: `Subida de precio en ${pm.productName} (+${pm.priceVariationPct.toFixed(1)}%)`,
        whatHappened: `El precio neto pasó de ${formatEUR(pm.minNetPrice)} a ${formatEUR(pm.latestNetPrice)} por ${pm.baseUnit}.`,
        whyItMatters: 'Impacta directamente en el coste unitario de los escandallos vinculados y reduce el margen bruto.',
        impactText: `Desviación unitaria: +${formatEUR((pm.latestNetPrice || 0) - (pm.minNetPrice || 0))}/${pm.baseUnit}`,
        recommendedAction: 'Comparar cotizaciones alternativas en Gestión de Proveedores y renegociar tarifa.',
      });
    }
  }

  // 3. Supplier dependency & incidents
  for (const sm of supplierMetrics) {
    if (sm.dependencyRisk === 'high') {
      alerts.push({
        id: `sup-dep-${sm.supplierId}`,
        domain: 'suppliers',
        severity: 'warning',
        kind: 'potential_risk',
        title: `Alta dependencia del proveedor ${sm.supplierName} (${sm.spendSharePct}%)`,
        whatHappened: `${sm.supplierName} concentra el ${sm.spendSharePct}% del gasto total neto de compras.`,
        whyItMatters: 'Superar el umbral de concentración reduce poder de negociación y aumenta el riesgo de rotura de suministro.',
        impactText: `Gasto concentrado: ${formatEUR(sm.totalNetSpend)}`,
        recommendedAction: 'Homologar un segundo proveedor de respaldo para los artículos críticos de este proveedor.',
      });
    }
    if (sm.incidentCount >= 2) {
      alerts.push({
        id: `sup-inc-${sm.supplierId}`,
        domain: 'suppliers',
        severity: 'critical',
        kind: 'confirmed_problem',
        title: `Incidencias recurrentes con ${sm.supplierName} (${sm.incidentCount})`,
        whatHappened: `Se han registrado ${sm.incidentCount} incidencias (${sm.returnCount} devoluciones, ${sm.missingProductCount} faltantes).`,
        whyItMatters: 'Las entregas incompletas o fuera de plazo ponen en riesgo el servicio en plancha y freidora.',
        impactText: `${sm.incidentCount} incidencias operativas`,
        recommendedAction: 'Revisar evaluación del proveedor y exigir compromiso SLA o reasignar pedidos.',
      });
    }
  }

  // 4. Inventory alerts
  for (const inv of inventoryItems) {
    if (inv.status === 'stockout') {
      alerts.push({
        id: `inv-out-${inv.product.id}`,
        domain: 'inventory',
        severity: 'critical',
        kind: 'confirmed_problem',
        title: `Rotura de stock: ${inv.product.name}`,
        whatHappened: `El stock actual es 0 ${inv.product.baseUnit} frente a un stock mínimo de ${inv.product.minStock} ${inv.product.baseUnit}.`,
        whyItMatters: 'Impide la preparación de platos asociados y genera pérdida directa de ventas.',
        impactText: `Pedido sugerido: ${inv.recommendedOrderQty} ${inv.product.baseUnit}`,
        recommendedAction: 'Emitir pedido urgente al proveedor homologado y verificar entrega.',
      });
    } else if (inv.status === 'low') {
      alerts.push({
        id: `inv-low-${inv.product.id}`,
        domain: 'inventory',
        severity: 'warning',
        kind: 'potential_risk',
        title: `Stock bajo punto de reorden: ${inv.product.name}`,
        whatHappened: `Stock actual (${inv.product.currentStock} ${inv.product.baseUnit}) por debajo del punto de pedido (${inv.reorderPoint} ${inv.product.baseUnit}).`,
        whyItMatters: `Cobertura restante estimada: ${inv.daysOfCoverage !== null ? `${inv.daysOfCoverage} días` : 'por determinar'} frente a lead time de ${inv.product.leadTimeDays} días.`,
        impactText: `Cantidad recomendada: ${inv.recommendedOrderQty} ${inv.product.baseUnit}`,
        recommendedAction: 'Incluir este artículo en la próxima orden de compra semanal.',
      });
    } else if (inv.expiringSoon) {
      alerts.push({
        id: `inv-exp-${inv.product.id}`,
        domain: 'inventory',
        severity: 'warning',
        kind: 'potential_risk',
        title: `Caducidad próxima en ${inv.product.name}`,
        whatHappened: `Fecha de caducidad registrada: ${inv.product.expirationDate}.`,
        whyItMatters: 'Riesgo inmediato de merma económica si no se rota el lote.',
        impactText: inv.inventoryValue !== null ? `Valor en riesgo: ${formatEUR(inv.inventoryValue)}` : 'Valor pendiente de coste',
        recommendedAction: 'Aplicar rotación FIFO inmediata o priorizar salida en sugerencias del día.',
      });
    }
  }

  // 5. Menu & Food Cost alerts
  for (const rm of Object.values(recipeMetrics)) {
    if (rm.foodCostPct !== null && rm.foodCostPct > thresholds.maxFoodCostPct) {
      alerts.push({
        id: `menu-fc-${rm.menuItemId}`,
        domain: 'menu',
        severity: rm.foodCostPct >= 50 ? 'critical' : 'warning',
        kind: 'confirmed_problem',
        title: `Food Cost elevado en ${rm.name}: ${rm.foodCostPct.toFixed(1)}%`,
        whatHappened: `Coste de escandallo (${formatEUR(rm.recipeCost)}) sobre PVP (${formatEUR(rm.sellingPrice)}) supera el objetivo máximo (${thresholds.maxFoodCostPct}%).`,
        whyItMatters: 'Un Food Cost cercano o superior al 50% comprime el margen necesario para cubrir personal y alquiler en Madrid.',
        impactText: `Margen bruto unitario actual: ${formatEUR(rm.grossProfit)}`,
        recommendedAction: 'Revisar gramajes de proteína/queso, negociar materia prima o ajustar PVP / estrategia de combo.',
      });
    }
    if (rm.priceStatus !== 'confirmed') {
      alerts.push({
        id: `menu-price-pending-${rm.menuItemId}`,
        domain: 'menu',
        severity: 'info',
        kind: 'missing_data',
        title: `${rm.name}: PVP ${rm.priceStatus === 'to_confirm' ? 'por confirmar' : 'por configurar'}`,
        whatHappened: `El artículo de carta ${rm.name} (${rm.category}) tiene precio pendiente de cierre definitivo.`,
        whyItMatters: 'Sin PVP definitivo y escandallo cerrado no es posible proyectar margen real por categoría.',
        impactText: rm.recipeCost !== null ? `Coste ref.: ${formatEUR(rm.recipeCost)}` : 'Sin escandallo',
        recommendedAction: 'Definir precio de venta final y vincular ingredientes en Gestión de Carta / Escandallos.',
      });
    }
  }

  // 6. Financial alerts
  if (financials.missingCostFields.length > 0) {
    alerts.push({
      id: 'fin-missing-costs',
      domain: 'financials',
      severity: 'warning',
      kind: 'missing_data',
      title: 'Estructura de costes fijos incompleta',
      whatHappened: `Faltan partidas clave en el módulo financiero: ${financials.missingCostFields.join(', ')}.`,
      whyItMatters: 'El EBITDA, Prime Cost y Punto de Equilibrio pueden mostrarse subestimados si falta el coste laboral de los 7 empleados o suministros.',
      impactText: `Inversión inicial ref.: ${formatEUR(financials.initialInvestmentTotal)}`,
      recommendedAction: 'Completar el presupuesto mensual de costes fijos en Gestión Financiera.',
    });
  }

  if (financials.netSalesActual > 0 && financials.ebitda < 0) {
    alerts.push({
      id: 'fin-negative-ebitda',
      domain: 'financials',
      severity: 'critical',
      kind: 'confirmed_problem',
      title: 'EBITDA negativo en el período analizado',
      whatHappened: `El resultado operativo actual es de ${formatEUR(financials.ebitda)} con ventas netas de ${formatEUR(financials.netSalesActual)}.`,
      whyItMatters: 'Los ingresos actuales no cubren la suma de costes variables y estructura fija del local.',
      impactText: financials.breakEvenSalesMonthly ? `Punto de equilibrio: ${formatEUR(financials.breakEvenSalesMonthly)}/mes` : 'Revisar margen',
      recommendedAction: 'Incrementar ticket medio vía combos, optimizar Food Cost de chimis y controlar turnos de personal.',
    });
  }

  return alerts;
}
