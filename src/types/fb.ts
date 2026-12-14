export type NavSectionId =
  | 'dashboard'
  | 'daily_summary'
  | 'process_diagram'
  | 'purchasing'
  | 'receiving'
  | 'suppliers'
  | 'products'
  | 'inventory'
  | 'abc'
  | 'kraljic'
  | 'menu'
  | 'escandallos'
  | 'menu_engineering'
  | 'forecasting'
  | 'financials'
  | 'alerts'
  | 'reports'
  | 'data_hub';

export type TaxTreatment = 'vat_inclusive' | 'vat_exclusive';

export interface BusinessConfig {
  brandName: string;
  conceptSubtitle: string;
  location: string;
  premisesSqm: number;
  monthlyRent: number;
  businessTransfer: number;
  estimatedInitialInvestment: number;
  operatingDaysPerMonth: number;
  workforceCount: number;
  serviceModel: string;
  equipmentList: string[];
  foodVatRate: number; // e.g., 10% Spain hospitality VAT
  beverageVatRate: number; // e.g., 10% or 21%
  taxTreatment: TaxTreatment;
  abcThresholds: {
    aMaxPct: number; // default 80
    bMaxPct: number; // default 95
  };
  menuEngineeringPopularityFactor: number; // default 0.70 (Kasavana & Smith)
  stockRotationWindowDays: number; // default 50
  supplierScoreWeights: {
    priceCompetitiveness: number;
    deliveryReliability: number;
    productQuality: number;
    service: number;
    paymentConditions: number;
  };
  alertThresholds: {
    maxFoodCostPct: number; // e.g., 35%
    priceSpikePct: number; // e.g., 15%
    maxSupplierDependencyPct: number; // e.g., 45%
    slowMovingDays: number; // e.g., 30
  };
}

export interface SupplierIncident {
  id: string;
  date: string;
  type: 'delay' | 'return' | 'missing_items' | 'quality_issue';
  description: string;
  economicImpact: number;
}

export interface SupplierCatalogItem {
  id: string;
  productId?: string;
  itemName: string;
  unit: 'kg' | 'g' | 'L' | 'ml' | 'ud';
  unitCostNet: number;
  vatRate: number;
  qtyPerOrder: number | null;
  categoryLabel?: string;
  purchaseFormat?: string;
  formatPrice?: number;
  orderQtyLabel?: string;
  deliveryFrequencyLabel?: string;
  ordersPerMonth?: number | null;
  notes?: string;
}

export interface Supplier {
  id: string;
  name: string;
  cifNif: string;
  contactPerson: string;
  phone: string;
  email: string;
  address: string;
  categories: string[];
  productsSupplied: string[];
  paymentTerms: string;
  deliveryFrequency: string;
  deliveryDaysOfWeek?: number[]; // 0=Dom, 1=Lun ... 6=Sab
  ordersPerMonth?: number | null;
  estimatedOrderSubtotal?: number | null;
  leadTimeDays?: number | null;
  minimumOrder: number;
  deliveryCost: number;
  discountRate: number; // %
  contractConditions: string;
  notes: string;
  catalogItems?: SupplierCatalogItem[];
  manualScores: {
    priceCompetitiveness: number | null; // 1-10
    deliveryReliability: number | null; // 1-10
    productQuality: number | null; // 1-10
    service: number | null; // 1-10
    paymentConditions: number | null; // 1-10
  };
  incidents: SupplierIncident[];
  createdAt: string;
}

export interface SupplierResearch {
  id: string;
  supplierName: string;
  website: string;
  sourceUrl: string;
  category: string;
  product: string;
  presentation: string;
  visiblePrice: number | null;
  standardizedUnitPrice: number | null;
  standardizedUnit: string;
  notes: string;
  addedAt: string;
}

export interface Product {
  id: string;
  code: string;
  name: string;
  family: string;
  subfamily: string;
  category: string;
  baseUnit: 'kg' | 'g' | 'L' | 'ml' | 'ud';
  currentStock: number;
  minStock: number;
  maxStock: number;
  safetyStock: number;
  leadTimeDays: number;
  deliveriesPerWeek: number;
  storageLocation: string;
  expirationDate?: string;
  primarySupplierId?: string;
  /** Only used when no real purchase invoices exist yet; explicitly flagged in UI */
  manualReferencePrice?: number | null;
  manualPriceNote?: string;
  kraljicManual?: {
    profitImpactScore?: number | null; // 1-10
    supplyRiskScore?: number | null; // 1-10
    strategicNote?: string;
  };
  createdAt: string;
}

export interface GoodsReceiptLine {
  id: string;
  productId?: string;
  articleName: string;
  unit: string;
  orderedQty: number;
  receivedQty: number;
  unitCostNet: number;
  lotNumber: string;
  expirationDate: string;
  temperatureC: number | null;
  packagingOk: boolean;
  accepted: boolean;
  notes: string;
}

export interface GoodsReceiptRecord {
  id: string;
  receiptNumber: string;
  scheduledDate: string;
  receivedDate: string;
  receivedTime: string;
  supplierId?: string;
  supplierName: string;
  deliveryNoteNumber: string;
  receiverName: string;
  status: 'accepted' | 'partial_incident' | 'rejected';
  overallTempC: number | null;
  hygieneCheckPassed: boolean;
  documentationOk: boolean;
  lines: GoodsReceiptLine[];
  notes: string;
  stockUpdated: boolean;
}

export interface PurchaseRecord {
  id: string;
  invoiceNumber: string;
  purchaseDate: string; // YYYY-MM-DD
  deliveryDate?: string;
  supplierId?: string;
  supplierName: string;
  productId?: string;
  articleCode: string;
  articleName: string;
  family: string;
  subfamily: string;
  category: string;
  orderedQuantity?: number;
  receivedQuantity: number;
  unit: string;
  conversionToBase: number;
  baseQuantity: number;
  grossUnitPrice: number;
  discountPct: number;
  netUnitPrice: number;
  vatRate: number;
  totalNetAmount: number;
  totalGrossAmount: number;
  priceMode: 'net' | 'gross' | 'unspecified';
  isDuplicate?: boolean;
  warnings: string[];
  importBatchId?: string;
}

export interface StockMovement {
  id: string;
  date: string;
  productId: string;
  productName: string;
  type: 'in' | 'out' | 'adjustment' | 'sale_deduction';
  quantity: number; // in baseUnit
  unitCost?: number | null;
  reference: string;
  notes?: string;
}

export interface WasteRecord {
  id: string;
  date: string;
  productId: string;
  productName: string;
  category: string;
  reason: 'expired' | 'damaged' | 'production_loss' | 'other';
  quantity: number; // in baseUnit
  notes?: string;
}

export interface RecipeIngredientLine {
  id: string;
  productId?: string;
  ingredientName: string;
  supplierName?: string;
  purchaseUnit: string;
  purchasePrice: number | null;
  priceSource: 'weighted_avg_purchase' | 'latest_purchase' | 'manual_estimate' | 'missing';
  purchaseQuantity: number;
  edibleYieldPct: number; // 1-100
  wastePct: number; // 0-99
  recipeQuantity: number; // net quantity used in recipe unit (same base unit)
  unitConversionFactor: number; // converts purchaseUnit to recipe unit
}

export interface RecipeVersion {
  id: string;
  versionLabel: string;
  savedAt: string;
  totalCost: number;
  sellingPrice: number | null;
  foodCostPct: number | null;
  notes: string;
  ingredientsSnapshot: RecipeIngredientLine[];
}

export type MenuCategory = 'Chimis' | 'Sides' | 'Beverages' | 'Other';
export type PriceStatus = 'confirmed' | 'to_confirm' | 'to_configure';

export interface RecipeDocument {
  id: string;
  menuItemId: string;
  filename: string;
  storedFilename: string;
  mimeType: string;
  sizeBytes: number;
  uploadedAt: string;
  notes?: string;
}

export interface MenuItemProcessStep {
  id: string;
  order: number;
  title: string;
  station: string;
  durationMinutes: number | null;
  responsible: string;
  instructions: string;
  qualityControl: string;
}

export interface MenuItem {
  id: string;
  name: string;
  description: string;
  category: MenuCategory;
  sellingPrice: number | null;
  priceStatus: PriceStatus;
  portionSize: string;
  prepTimeMinutes: number;
  allergens: string[];
  imageUrl?: string;
  available: boolean;
  /** Preliminary reference cost from brief (e.g. 7.44 for El Guay) */
  preliminaryRecipeCost: number | null;
  /** When true and ingredients.length > 0, dynamic ingredient sum overrides preliminary cost */
  useDynamicIngredients: boolean;
  ingredients: RecipeIngredientLine[];
  versionHistory: RecipeVersion[];
  processParagraph?: string;
  processSteps?: MenuItemProcessStep[];
  documents?: RecipeDocument[];
  notes?: string;
}

export interface ComboItem {
  id: string;
  name: string;
  comboType: 'chimi_side' | 'chimi_beverage' | 'chimi_side_beverage';
  menuItemIds: string[];
  comboSellingPrice: number | null;
  available: boolean;
  notes?: string;
}

export interface SalesRecord {
  id: string;
  date: string; // YYYY-MM-DD
  menuItemId?: string;
  comboId?: string;
  itemName: string;
  category: string;
  quantity: number;
  unitSellingPrice: number;
  grossRevenue: number;
  vatRate: number;
  netRevenue: number;
  source: 'manual' | 'import';
  importBatchId?: string;
}

export type OperatingMode = 'pre_opening' | 'operational';

export interface CustomerBehaviorAssumptions {
  itemsPerTransaction: number | null;
  comboAttachRatePct: number | null;
  beverageAttachRatePct: number | null;
  takeawaySharePct: number | null;
}

export interface ForecastScenario {
  id: 'conservative' | 'realistic' | 'optimistic';
  label: string;
  customersPerDay: number | null;
  averageTicket: number | null;
  operatingDaysPerMonth: number;
  weekdayMultiplier: number | null;
  weekendMultiplier: number | null;
  monthlyGrowthPct: number | null;
  marketingLiftPct: number | null;
  estimatedFoodCostPct: number | null;
  seasonalMultipliers: (number | null)[]; // 12 months
  productMixPct: Record<string, number | null>; // menuItemId -> % share
  customerBehavior: CustomerBehaviorAssumptions;
  assumptionsNote: string;
}

export interface ExpenseRecord {
  id: string;
  date: string; // YYYY-MM-DD
  category:
    | 'rent'
    | 'personnel'
    | 'utilities'
    | 'insurance'
    | 'software'
    | 'marketing'
    | 'maintenance'
    | 'packaging'
    | 'business_transfer'
    | 'equipment'
    | 'renovation'
    | 'furniture'
    | 'licenses'
    | 'initial_inventory'
    | 'deposit_legal'
    | 'other_startup'
    | 'other_variable'
    | 'other_operating';
  costType: 'fixed' | 'variable' | 'startup';
  description: string;
  amount: number;
  vatIncluded: boolean;
  vatRate: number;
  recurringMonthly: boolean;
  syncedToBudget?: boolean;
}

export interface FinancialConfig {
  otherRevenueMonthly: number;
  monthlyBudgetFixed: {
    rent: number;
    personnel: number | null;
    utilities: number | null;
    insurance: number | null;
    software: number | null;
    marketing: number | null;
    maintenance: number | null;
    otherOperating: number | null;
  };
  monthlyVariableExtra: {
    packaging: number | null;
    otherVariable: number | null;
  };
  initialInvestmentBreakdown: {
    businessTransfer: number; // 84950
    equipment: number | null;
    furniture: number | null;
    renovation: number | null;
    licenses: number | null;
    initialInventory: number | null;
    otherStartup: number | null;
    totalReference: number; // 170706.01
  };
}

export interface ImportBatch {
  id: string;
  filename: string;
  datasetType:
    | 'invoices'
    | 'purchasing'
    | 'suppliers'
    | 'inventory'
    | 'recipes'
    | 'menu'
    | 'sales'
    | 'expenses';
  uploadedAt: string;
  recordCount: number;
  status: 'success' | 'partial' | 'failed';
  errors: string[];
  warnings: string[];
  dataSource: string;
  rawHeaders: string[];
}

export interface ChimiProfitabilityDocument {
  id: string;
  filename: string;
  storedFilename: string;
  mimeType: string;
  sizeBytes: number;
  uploadedAt: string;
  notes?: string;
  extractedTextPreview?: string;
  appliedItemsCount?: number;
}

export interface SavedProcessParagraph {
  id: string;
  title: string;
  text: string;
  stepsCount: number;
  appliedScope?: string;
  updatedAt: string;
}

export interface SupplierDocument {
  id: string;
  filename: string;
  storedFilename: string;
  mimeType: string;
  sizeBytes: number;
  uploadedAt: string;
  supplierId?: string;
  supplierName?: string;
  notes?: string;
  extractedTextPreview?: string;
  appliedItemsCount?: number;
}

export interface OpeningExpenseDocument {
  id: string;
  filename: string;
  storedFilename: string;
  mimeType: string;
  sizeBytes: number;
  uploadedAt: string;
  notes?: string;
  extractedTextPreview?: string;
  appliedExpensesCount?: number;
  generatedScenariosAt?: string;
}

export interface ReceivingDocument {
  id: string;
  filename: string;
  storedFilename: string;
  mimeType: string;
  sizeBytes: number;
  uploadedAt: string;
  scope?: 'recepcion' | 'calendario' | 'general';
  supplierId?: string;
  supplierName?: string;
  notes?: string;
  extractedTextPreview?: string;
  appliedCount?: number;
}

export interface GuayMimaiDatabase {
  version: number;
  lastUpdatedAt: string;
  businessConfig: BusinessConfig;
  suppliers: Supplier[];
  supplierResearch: SupplierResearch[];
  products: Product[];
  purchases: PurchaseRecord[];
  goodsReceipts: GoodsReceiptRecord[];
  stockMovements: StockMovement[];
  wasteRecords: WasteRecord[];
  menuItems: MenuItem[];
  combos: ComboItem[];
  salesRecords: SalesRecord[];
  forecastScenarios: ForecastScenario[];
  expenses: ExpenseRecord[];
  financialConfig: FinancialConfig;
  importHistory: ImportBatch[];
  chimiDocuments?: ChimiProfitabilityDocument[];
  supplierDocuments?: SupplierDocument[];
  openingDocuments?: OpeningExpenseDocument[];
  receivingDocuments?: ReceivingDocument[];
  masterProcessParagraph?: string;
  savedProcessParagraphs?: SavedProcessParagraph[];
}
