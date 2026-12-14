import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  BookOpen,
  Boxes,
  Calculator,
  CalendarCheck,
  CalendarDays,
  Database,
  FileText,
  GitMerge,
  Grid2X2,
  Landmark,
  LayoutDashboard,
  Menu as MenuIcon,
  Package,
  PieChart,
  ShoppingCart,
  TrendingUp,
  Truck,
  Upload,
  X,
} from 'lucide-react';
import { ForecastScenario, GuayMimaiDatabase, NavSectionId } from './types/fb';
import { createInitialDatabase } from './data/initialSeed';
import {
  computeComboMetrics,
  computeFinancialSummary,
  computeInventoryAnalysis,
  computeProductPriceMetrics,
  computeRecipeMetrics,
  computeSupplierMetrics,
  generateSmartAlerts,
  getOperatingMode,
} from './engine/calculations';
import { DashboardModule } from './modules/DashboardModule';
import { DailySummaryModule } from './modules/DailySummaryModule';
import { ProcessDiagramModule } from './modules/ProcessDiagramModule';
import { PurchasingModule } from './modules/PurchasingModule';
import { ReceivingModule } from './modules/ReceivingModule';
import { SuppliersModule } from './modules/SuppliersModule';
import { ProductsModule } from './modules/ProductsModule';
import { InventoryModule } from './modules/InventoryModule';
import { AbcModule } from './modules/AbcModule';
import { KraljicModule } from './modules/KraljicModule';
import { MenuModule } from './modules/MenuModule';
import { EscandallosModule } from './modules/EscandallosModule';
import { ForecastingModule } from './modules/ForecastingModule';
import { MenuEngineeringModule } from './modules/MenuEngineeringModule';
import { FinancialsModule } from './modules/FinancialsModule';
import { AlertsModule } from './modules/AlertsModule';
import { ReportsModule } from './modules/ReportsModule';
import { DataHubModule } from './modules/DataHubModule';

const LOCAL_CACHE_KEY = 'guay_mimai_db_cache_v1';

const NAV_GROUPS: {
  groupLabel: string;
  items: { id: NavSectionId; label: string; icon: React.ComponentType<{ className?: string }> }[];
}[] = [
  {
    groupLabel: 'Dirección',
    items: [
      { id: 'dashboard', label: 'Resumen Ejecutivo', icon: LayoutDashboard },
      { id: 'daily_summary', label: 'Resumen del Día', icon: CalendarCheck },
      { id: 'process_diagram', label: 'Diagrama de Procesos', icon: GitMerge },
      { id: 'alerts', label: 'Alertas y Acciones', icon: AlertTriangle },
      { id: 'reports', label: 'Informes y Presentación', icon: FileText },
    ],
  },
  {
    groupLabel: 'Aprovisionamiento',
    items: [
      { id: 'suppliers', label: 'Proveedores y Ficha', icon: Truck },
      { id: 'receiving', label: 'Recepción y Calendario', icon: CalendarDays },
      { id: 'products', label: 'Artículos y Ficha', icon: Package },
      { id: 'inventory', label: 'Inventario y Mermas', icon: Boxes },
      { id: 'purchasing', label: 'Órdenes de Compra', icon: ShoppingCart },
      { id: 'abc', label: 'Análisis ABC / Pareto', icon: PieChart },
      { id: 'kraljic', label: 'Matriz de Kraljic', icon: Grid2X2 },
    ],
  },
  {
    groupLabel: 'Oferta y Rentabilidad',
    items: [
      { id: 'menu', label: 'Carta, PVP y Márgenes', icon: BookOpen },
      { id: 'escandallos', label: 'Escandallos / Recetas', icon: Calculator },
      { id: 'menu_engineering', label: 'Menu Engineering', icon: BarChart3 },
    ],
  },
  {
    groupLabel: 'Apertura y Planificación',
    items: [
      { id: 'financials', label: 'Gastos Apertura y Finanzas', icon: Landmark },
      { id: 'forecasting', label: 'Previsión de Ventas', icon: TrendingUp },
      { id: 'data_hub', label: 'Configuración Local', icon: Database },
    ],
  },
];

function normalizeDatabase(raw: GuayMimaiDatabase): GuayMimaiDatabase {
  const fallbackScenarios = createInitialDatabase().forecastScenarios;
  const normalizedScenarios: ForecastScenario[] = (raw.forecastScenarios || fallbackScenarios).map(
    (sc, idx) => {
      const legacy = sc as unknown as Record<string, unknown>;
      const isUntouchedLegacySeed =
        'categoryMix' in legacy && !('customerBehavior' in legacy) && sc.customersPerDay === null;
      if (isUntouchedLegacySeed) {
        return fallbackScenarios[idx] ?? fallbackScenarios[0];
      }
      return {
        ...sc,
        operatingDaysPerMonth: sc.operatingDaysPerMonth || 26,
        productMixPct: sc.productMixPct ?? {},
        customerBehavior: sc.customerBehavior ?? {
          itemsPerTransaction: null,
          comboAttachRatePct: null,
          beverageAttachRatePct: null,
          takeawaySharePct: null,
        },
        seasonalMultipliers:
          Array.isArray(sc.seasonalMultipliers) && sc.seasonalMultipliers.length === 12
            ? sc.seasonalMultipliers
            : Array(12).fill(null),
      };
    },
  );
  const seenSupKeys = new Map<string, number>();
  const dedupedSuppliers: typeof raw.suppliers = [];
  for (const s of raw.suppliers || []) {
    const key = s.name
      .trim()
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/\s+/g, ' ');
    if (!seenSupKeys.has(key)) {
      seenSupKeys.set(key, dedupedSuppliers.length);
      dedupedSuppliers.push({
        ...s,
        catalogItems: s.catalogItems ?? [],
        deliveryDaysOfWeek: s.deliveryDaysOfWeek ?? [],
      });
    }
  }

  return {
    ...raw,
    suppliers: dedupedSuppliers,
    menuItems: (raw.menuItems || []).map((m) => ({
      ...m,
      documents: m.documents ?? [],
    })),
    goodsReceipts: raw.goodsReceipts ?? [],
    forecastScenarios: normalizedScenarios,
    supplierDocuments: raw.supplierDocuments ?? [],
    openingDocuments: raw.openingDocuments ?? [],
    receivingDocuments: raw.receivingDocuments ?? [],
    masterProcessParagraph: raw.masterProcessParagraph ?? '',
    savedProcessParagraphs: raw.savedProcessParagraphs ?? [],
  };
}

export default function App() {
  const [db, setDb] = useState<GuayMimaiDatabase>(() => createInitialDatabase());
  const [loading, setLoading] = useState(true);
  const [savingError, setSavingError] = useState<string | null>(null);
  const [activeSection, setActiveSection] = useState<NavSectionId>('dashboard');
  const [selectedRecipeId, setSelectedRecipeId] = useState<string>('menu-el-guay');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const saveTimerRef = useRef<number | null>(null);
  const latestDbRef = useRef<GuayMimaiDatabase>(db);
  const pendingSaveRef = useRef(false);
  latestDbRef.current = db;

  useEffect(() => {
    const handleBeforeUnload = () => {
      if (!pendingSaveRef.current) return;
      try {
        void fetch('/api/db', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(latestDbRef.current),
          keepalive: true,
        });
      } catch {
        // Ignore network errors during unload
      }
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, []);

  useEffect(() => {
    let mounted = true;
    (async () => {
      let localCached: GuayMimaiDatabase | null = null;
      try {
        const rawLocal = localStorage.getItem(LOCAL_CACHE_KEY);
        if (rawLocal) {
          localCached = normalizeDatabase(JSON.parse(rawLocal) as GuayMimaiDatabase);
        }
      } catch {
        localCached = null;
      }

      try {
        const res = await fetch('/api/db');
        if (res.ok) {
          const serverDb = (await res.json()) as GuayMimaiDatabase;
          if (mounted && serverDb?.businessConfig) {
            const cleanServer = normalizeDatabase(serverDb);
            // Check if localStorage has unsynced process paragraphs or newer edits
            const serverHasParagraphs =
              Boolean(cleanServer.masterProcessParagraph?.trim()) ||
              (cleanServer.savedProcessParagraphs?.length ?? 0) > 0 ||
              cleanServer.menuItems.some((m) => Boolean(m.processParagraph?.trim()));
            const localHasParagraphs =
              Boolean(localCached?.masterProcessParagraph?.trim()) ||
              (localCached?.savedProcessParagraphs?.length ?? 0) > 0 ||
              Boolean(localCached?.menuItems.some((m) => Boolean(m.processParagraph?.trim())));

            let merged = cleanServer;
            let needsResyncToServer = false;

            if (localCached && !serverHasParagraphs && localHasParagraphs) {
              const localItemsById = new Map(localCached.menuItems.map((m) => [m.id, m]));
              merged = {
                ...cleanServer,
                masterProcessParagraph:
                  localCached.masterProcessParagraph || cleanServer.masterProcessParagraph,
                savedProcessParagraphs:
                  (localCached.savedProcessParagraphs?.length ?? 0) > 0
                    ? localCached.savedProcessParagraphs
                    : cleanServer.savedProcessParagraphs,
                menuItems: cleanServer.menuItems.map((m) => {
                  const lm = localItemsById.get(m.id);
                  if (!lm || (!lm.processParagraph && !(lm.processSteps?.length ?? 0))) return m;
                  return {
                    ...m,
                    processParagraph: lm.processParagraph ?? m.processParagraph,
                    processSteps: lm.processSteps ?? m.processSteps,
                  };
                }),
              };
              needsResyncToServer = true;
            }

            setDb((prev) => ({
              ...merged,
              chimiDocuments:
                merged.chimiDocuments && merged.chimiDocuments.length > 0
                  ? merged.chimiDocuments
                  : prev.chimiDocuments ?? [],
              supplierDocuments:
                merged.supplierDocuments && merged.supplierDocuments.length > 0
                  ? merged.supplierDocuments
                  : prev.supplierDocuments ?? [],
              openingDocuments:
                merged.openingDocuments && merged.openingDocuments.length > 0
                  ? merged.openingDocuments
                  : prev.openingDocuments ?? [],
              receivingDocuments:
                merged.receivingDocuments && merged.receivingDocuments.length > 0
                  ? merged.receivingDocuments
                  : prev.receivingDocuments ?? [],
            }));
            localStorage.setItem(LOCAL_CACHE_KEY, JSON.stringify(merged));
            if (needsResyncToServer) {
              void fetch('/api/db', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(merged),
              });
            }
            setLoading(false);
            return;
          }
        }
      } catch {
        // Fallback to localStorage cache if server unreachable
      }
      try {
        if (localCached && mounted) {
          setDb(localCached);
        }
      } catch {
        // Use clean initial seed
      } finally {
        if (mounted) setLoading(false);
      }
    })();
    return () => {
      mounted = false;
    };
  }, []);

  const persistDb = useCallback((nextDb: GuayMimaiDatabase) => {
    latestDbRef.current = nextDb;
    pendingSaveRef.current = true;
    try {
      localStorage.setItem(LOCAL_CACHE_KEY, JSON.stringify(nextDb));
    } catch {
      // Ignore storage quota warning
    }
    if (saveTimerRef.current) {
      window.clearTimeout(saveTimerRef.current);
    }
    saveTimerRef.current = window.setTimeout(async () => {
      try {
        const res = await fetch('/api/db', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(nextDb),
          keepalive: true,
        });
        if (!res.ok) throw new Error('Error guardando datos en el servidor');
        pendingSaveRef.current = false;
        setSavingError(null);
      } catch (err) {
        setSavingError(err instanceof Error ? err.message : 'Error de sincronización');
      }
    }, 150);
  }, []);

  const handleUpdateDb = useCallback(
    (updater: (prev: GuayMimaiDatabase) => GuayMimaiDatabase) => {
      setDb((prev) => {
        const updated = { ...updater(prev), lastUpdatedAt: new Date().toISOString() };
        persistDb(updated);
        return updated;
      });
    },
    [persistDb],
  );

  const handleResetSeed = useCallback(async () => {
    try {
      const res = await fetch('/api/reset-seed', { method: 'POST' });
      if (res.ok) {
        const fresh = (await res.json()) as GuayMimaiDatabase;
        setDb(fresh);
        localStorage.setItem(LOCAL_CACHE_KEY, JSON.stringify(fresh));
        return;
      }
    } catch {
      // fallback
    }
    const fresh = createInitialDatabase();
    setDb(fresh);
    localStorage.setItem(LOCAL_CACHE_KEY, JSON.stringify(fresh));
  }, []);

  // Reactive interconnected computations across all 14 modules
  const priceMetrics = useMemo(
    () => computeProductPriceMetrics(db.products, db.purchases),
    [db.products, db.purchases],
  );
  const recipeMetrics = useMemo(
    () => computeRecipeMetrics(db.menuItems, db.products, priceMetrics, db.businessConfig),
    [db.menuItems, db.products, priceMetrics, db.businessConfig],
  );
  const comboMetrics = useMemo(
    () => computeComboMetrics(db.combos, db.menuItems, recipeMetrics),
    [db.combos, db.menuItems, recipeMetrics],
  );
  const supplierMetrics = useMemo(
    () => computeSupplierMetrics(db.suppliers, db.purchases, db.businessConfig),
    [db.suppliers, db.purchases, db.businessConfig],
  );
  const inventoryItems = useMemo(
    () => computeInventoryAnalysis(db, priceMetrics, db.businessConfig.stockRotationWindowDays),
    [db, priceMetrics],
  );
  const operatingMode = useMemo(() => getOperatingMode(db), [db]);
  const financials = useMemo(() => computeFinancialSummary(db), [db]);
  const alerts = useMemo(
    () =>
      generateSmartAlerts(
        db,
        priceMetrics,
        recipeMetrics,
        supplierMetrics,
        inventoryItems,
        financials,
      ),
    [db, priceMetrics, recipeMetrics, supplierMetrics, inventoryItems, financials],
  );

  const activeNavLabel =
    NAV_GROUPS.flatMap((g) => g.items).find((i) => i.id === activeSection)?.label || 'Dashboard';

  const navigate = (section: NavSectionId) => {
    setActiveSection(section);
    setMobileMenuOpen(false);
  };

  return (
    <div className="min-h-screen flex bg-slate-50 text-slate-900">
      {/* Sidebar Navigation (Dominican Navy) */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 w-64 bg-[#002D62] text-white flex flex-col transition-transform duration-200 lg:static lg:translate-x-0 ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="px-5 py-5 border-b border-white/10 flex items-center justify-between">
          <div>
            <div className="flex items-center gap-2">
              <span className="inline-block h-3 w-1.5 bg-[#CE1126] rounded-xs" />
              <span className="font-display text-lg font-bold tracking-tight">GUAY MIMAI</span>
            </div>
            <div className="text-[11px] text-blue-200/80 mt-0.5">F&B Intelligence · Madrid</div>
          </div>
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            className="lg:hidden text-white/80 hover:text-white"
            aria-label="Cerrar menú"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-5">
          {NAV_GROUPS.map((group) => (
            <div key={group.groupLabel}>
              <div className="px-2.5 mb-1.5 text-[11px] font-semibold text-blue-200/70 tracking-wide">
                {group.groupLabel}
              </div>
              <div className="space-y-0.5">
                {group.items.map((item) => {
                  const Icon = item.icon;
                  const active = activeSection === item.id;
                  const alertCount = item.id === 'alerts' ? alerts.length : 0;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => navigate(item.id)}
                      className={`w-full flex items-center justify-between rounded-md px-2.5 py-2 text-sm transition-colors text-left ${
                        active
                          ? 'bg-white text-[#002D62] font-semibold'
                          : 'text-blue-100 hover:bg-white/10 hover:text-white'
                      }`}
                    >
                      <span className="flex items-center gap-2.5 truncate">
                        <Icon className="h-4 w-4 shrink-0" />
                        <span className="truncate">{item.label}</span>
                      </span>
                      {alertCount > 0 && (
                        <span
                          className={`text-[11px] font-mono tabular-nums ${
                            active ? 'text-[#CE1126] font-bold' : 'text-red-300'
                          }`}
                        >
                          {alertCount}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        <div className="px-5 py-3 border-t border-white/10 text-[11px] text-blue-200/80 space-y-0.5">
          <div className="font-semibold text-white">
            {operatingMode === 'pre_opening' ? 'Modo Preapertura' : 'Modo Operativo (TPV)'}
          </div>
          <div>Calle General Margallo, Madrid</div>
        </div>
      </aside>

      {/* Main Content Shell */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Clean 3-Zone Top Bar */}
        <header className="sticky top-0 z-30 h-14 bg-white border-b border-slate-200 px-4 lg:px-8 flex items-center justify-between gap-8">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-1.5 rounded-md text-slate-600 hover:bg-slate-100"
              aria-label="Abrir navegación"
            >
              <MenuIcon className="h-5 w-5" />
            </button>
            <span className="text-sm font-semibold text-slate-900 whitespace-nowrap truncate">
              GUAY MIMAI / {activeNavLabel}
            </span>
          </div>

          <div className="hidden md:flex items-center gap-5 text-xs text-slate-600">
            <button
              type="button"
              onClick={() => navigate('suppliers')}
              className="hover:text-slate-900 whitespace-nowrap"
            >
              Proveedores
            </button>
            <button
              type="button"
              onClick={() => navigate('menu')}
              className="hover:text-slate-900 whitespace-nowrap"
            >
              Chimis, PVP y Margen
            </button>
            <button
              type="button"
              onClick={() => navigate('escandallos')}
              className="hover:text-slate-900 whitespace-nowrap"
            >
              Escandallos
            </button>
            <button
              type="button"
              onClick={() => navigate('financials')}
              className="hover:text-slate-900 whitespace-nowrap"
            >
              Gastos Apertura
            </button>
            <button
              type="button"
              onClick={() => navigate('receiving')}
              className="hover:text-slate-900 whitespace-nowrap"
            >
              Calendario Recepción
            </button>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {savingError && (
              <span className="text-xs text-[#CE1126] font-medium">{savingError}</span>
            )}
            <button
              type="button"
              onClick={() => navigate('process_diagram')}
              className="inline-flex items-center gap-1.5 rounded-md bg-[#002D62] px-3.5 py-1.5 text-xs font-medium text-white hover:bg-blue-900 whitespace-nowrap shrink-0"
            >
              <GitMerge className="h-3.5 w-3.5" />
              Diagrama de Procesos
            </button>
          </div>
        </header>

        {/* Main Viewport */}
        <main className="flex-1 p-4 lg:p-8 max-w-[1440px] w-full mx-auto">
          {loading ? (
            <div className="space-y-4">
              <div className="h-24 rounded-lg bg-slate-200/70 animate-pulse" />
              <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                <div className="h-24 rounded-lg bg-slate-200/70 animate-pulse" />
                <div className="h-24 rounded-lg bg-slate-200/70 animate-pulse" />
                <div className="h-24 rounded-lg bg-slate-200/70 animate-pulse" />
                <div className="h-24 rounded-lg bg-slate-200/70 animate-pulse" />
              </div>
            </div>
          ) : (
            <>
              {activeSection === 'dashboard' && (
                <DashboardModule
                  db={db}
                  operatingMode={operatingMode}
                  recipeMetrics={recipeMetrics}
                  priceMetrics={priceMetrics}
                  supplierMetrics={supplierMetrics}
                  inventoryItems={inventoryItems}
                  financials={financials}
                  alerts={alerts}
                  onUpdateDb={handleUpdateDb}
                  onNavigate={navigate}
                />
              )}
              {activeSection === 'daily_summary' && (
                <DailySummaryModule
                  db={db}
                  operatingMode={operatingMode}
                  inventoryItems={inventoryItems}
                  financials={financials}
                  alerts={alerts}
                  onNavigate={navigate}
                />
              )}
              {activeSection === 'process_diagram' && (
                <ProcessDiagramModule
                  db={db}
                  operatingMode={operatingMode}
                  recipeMetrics={recipeMetrics}
                  supplierMetrics={supplierMetrics}
                  inventoryItems={inventoryItems}
                  financials={financials}
                  alerts={alerts}
                  onUpdateDb={handleUpdateDb}
                  onNavigate={navigate}
                />
              )}
              {activeSection === 'purchasing' && (
                <PurchasingModule
                  db={db}
                  priceMetrics={priceMetrics}
                  onUpdateDb={handleUpdateDb}
                  onNavigate={navigate}
                />
              )}
              {activeSection === 'receiving' && (
                <ReceivingModule
                  db={db}
                  onUpdateDb={handleUpdateDb}
                />
              )}
              {activeSection === 'suppliers' && (
                <SuppliersModule
                  db={db}
                  supplierMetrics={supplierMetrics}
                  onUpdateDb={handleUpdateDb}
                />
              )}
              {activeSection === 'products' && (
                <ProductsModule
                  db={db}
                  priceMetrics={priceMetrics}
                  onUpdateDb={handleUpdateDb}
                />
              )}
              {activeSection === 'inventory' && (
                <InventoryModule
                  db={db}
                  inventoryItems={inventoryItems}
                  onUpdateDb={handleUpdateDb}
                />
              )}
              {activeSection === 'abc' && (
                <AbcModule
                  db={db}
                  inventoryItems={inventoryItems}
                  onUpdateDb={handleUpdateDb}
                />
              )}
              {activeSection === 'kraljic' && (
                <KraljicModule
                  db={db}
                  priceMetrics={priceMetrics}
                  onUpdateDb={handleUpdateDb}
                  onGoToProducts={() => navigate('products')}
                />
              )}
              {activeSection === 'menu' && (
                <MenuModule
                  db={db}
                  recipeMetrics={recipeMetrics}
                  comboMetrics={comboMetrics}
                  onUpdateDb={handleUpdateDb}
                  onOpenEscandallo={(id) => {
                    setSelectedRecipeId(id);
                    navigate('escandallos');
                  }}
                />
              )}
              {activeSection === 'escandallos' && (
                <EscandallosModule
                  db={db}
                  selectedMenuItemId={selectedRecipeId}
                  onSelectMenuItem={setSelectedRecipeId}
                  recipeMetrics={recipeMetrics}
                  priceMetrics={priceMetrics}
                  onUpdateDb={handleUpdateDb}
                />
              )}
              {activeSection === 'forecasting' && (
                <ForecastingModule
                  db={db}
                  operatingMode={operatingMode}
                  recipeMetrics={recipeMetrics}
                  priceMetrics={priceMetrics}
                  financials={financials}
                  onUpdateDb={handleUpdateDb}
                />
              )}
              {activeSection === 'menu_engineering' && (
                <MenuEngineeringModule
                  db={db}
                  operatingMode={operatingMode}
                  recipeMetrics={recipeMetrics}
                  onUpdateDb={handleUpdateDb}
                  onNavigate={navigate}
                />
              )}
              {activeSection === 'financials' && (
                <FinancialsModule
                  db={db}
                  financials={financials}
                  supplierMetrics={supplierMetrics}
                  recipeMetrics={recipeMetrics}
                  onUpdateDb={handleUpdateDb}
                  onNavigate={navigate}
                />
              )}
              {activeSection === 'alerts' && (
                <AlertsModule
                  db={db}
                  alerts={alerts}
                  onUpdateDb={handleUpdateDb}
                />
              )}
              {activeSection === 'reports' && (
                <ReportsModule
                  db={db}
                  operatingMode={operatingMode}
                  recipeMetrics={recipeMetrics}
                  priceMetrics={priceMetrics}
                  supplierMetrics={supplierMetrics}
                  inventoryItems={inventoryItems}
                  financials={financials}
                  alerts={alerts}
                />
              )}
              {activeSection === 'data_hub' && (
                <DataHubModule
                  db={db}
                  onUpdateDb={handleUpdateDb}
                  onResetSeed={handleResetSeed}
                />
              )}
            </>
          )}
        </main>
      </div>
    </div>
  );
}
