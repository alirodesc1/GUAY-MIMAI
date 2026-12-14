import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  ChevronDown,
  ChevronUp,
  Download,
  Edit2,
  FileDown,
  FileText,
  PackagePlus,
  Plus,
  Scale,
  Trash2,
  X,
} from 'lucide-react';
import {
  GuayMimaiDatabase,
  Product,
  Supplier,
  SupplierCatalogItem,
  SupplierResearch,
} from '../types/fb';
import { ComputedSupplierMetrics, formatEUR, formatPct, round2 } from '../engine/calculations';
import { EmptyState } from '../components/EmptyState';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { exportRowsToExcel, exportSupplierSheetPdf } from '../utils/exporters';
import { SupplierPdfUploadPanel } from '../components/SupplierPdfUploadPanel';

const BLOCKED_SUPPLIERS = ['makro', 'bidfood', 'consum', 'carrefour', 'alcampo'];

const RESEARCH_CATEGORIES = [
  'Carne fresca y picada de vacuno',
  'Productos de cerdo',
  'Panadería y pan de agua',
  'Patatas y congelados',
  'Yuca y productos tropicales',
  'Quesos y lácteos',
  'Verduras y hortalizas',
  'Salsas y condimentos',
  'Bebidas',
  'Packaging y envases takeaway',
  'Limpieza e higiene',
];

const FREQUENCY_PRESETS: { label: string; ordersPerMonth: number; desc: string }[] = [
  { label: '1x / mes', ordersPerMonth: 1, desc: 'Mensual (1 vez/mes)' },
  { label: '2x / mes', ordersPerMonth: 2, desc: 'Quincenal (2 veces/mes)' },
  { label: '4x / mes (Semanal)', ordersPerMonth: 4, desc: '1 vez/semana' },
  { label: '8x / mes (2/sem)', ordersPerMonth: 8, desc: '2 veces/semana' },
  { label: '12x / mes (3/sem)', ordersPerMonth: 12, desc: '3 veces/semana' },
  { label: '26x / mes (Diario)', ordersPerMonth: 26, desc: 'Diario (26 días/mes)' },
];

const WEEKDAY_BTNS: { dow: number; short: string; full: string }[] = [
  { dow: 1, short: 'L', full: 'Lunes' },
  { dow: 2, short: 'M', full: 'Martes' },
  { dow: 3, short: 'X', full: 'Miércoles' },
  { dow: 4, short: 'J', full: 'Jueves' },
  { dow: 5, short: 'V', full: 'Viernes' },
  { dow: 6, short: 'S', full: 'Sábado' },
  { dow: 0, short: 'D', full: 'Domingo' },
];

const EMPTY_SUP_FORM = {
  name: '',
  cifNif: '',
  contactPerson: '',
  phone: '',
  email: '',
  address: '',
  categories: '',
  productsSupplied: '',
  paymentTerms: '30 días',
  deliveryFrequency: '2 veces/semana',
  deliveryDaysOfWeek: [] as number[],
  ordersPerMonth: '',
  estimatedOrderSubtotal: '',
  leadTimeDays: '2',
  minimumOrder: '0',
  deliveryCost: '0',
  discountRate: '0',
  contractConditions: '',
  notes: '',
};

export function SuppliersModule({
  db,
  supplierMetrics,
  onUpdateDb,
}: {
  db: GuayMimaiDatabase;
  supplierMetrics: ComputedSupplierMetrics[];
  onUpdateDb: (updater: (prev: GuayMimaiDatabase) => GuayMimaiDatabase) => void;
}) {
  const [tab, setTab] = useState<'directory' | 'comparison' | 'scoring' | 'research'>('directory');
  const [showSupplierForm, setShowSupplierForm] = useState(false);
  const [editingSupplierId, setEditingSupplierId] = useState<string | null>(null);
  const [expandedSupplierId, setExpandedSupplierId] = useState<string | null>(null);
  const [sheetSupplierId, setSheetSupplierId] = useState<string | null>(null);
  const [deleteSupplierId, setDeleteSupplierId] = useState<string | null>(null);
  const [compareProductName, setCompareProductName] = useState('');
  const [selectedCategoryFilter, setSelectedCategoryFilter] = useState<string>('ALL');
  const [researchError, setResearchError] = useState('');

  const [supForm, setSupForm] = useState(EMPTY_SUP_FORM);

  const [catalogForm, setCatalogForm] = useState({
    itemName: '',
    unit: 'kg' as SupplierCatalogItem['unit'],
    unitCostNet: '',
    vatRate: '10',
    qtyPerOrder: '',
    notes: '',
    syncToProducts: true,
  });

  const [resForm, setResForm] = useState({
    supplierName: '',
    website: '',
    sourceUrl: '',
    category: RESEARCH_CATEGORIES[0],
    product: '',
    presentation: '',
    visiblePrice: '',
    standardizedUnitPrice: '',
    standardizedUnit: 'kg',
    notes: '',
  });

  const [incidentSupId, setIncidentSupId] = useState<string>('');
  const [incidentForm, setIncidentForm] = useState({
    date: new Date().toISOString().slice(0, 10),
    type: 'delay' as 'delay' | 'return' | 'missing_items' | 'quality_issue',
    description: '',
    economicImpact: '0',
  });

  const categoryFilterOptions = useMemo(() => {
    const counts = new Map<string, { label: string; count: number }>();
    for (const sup of db.suppliers) {
      for (const rawCat of sup.categories) {
        const clean = rawCat.trim();
        if (!clean) continue;
        const key = clean.toLowerCase();
        const prev = counts.get(key);
        if (prev) {
          prev.count += 1;
        } else {
          counts.set(key, { label: clean, count: 1 });
        }
      }
    }
    return Array.from(counts.values()).sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
  }, [db.suppliers]);

  const filteredSuppliers = useMemo(() => {
    if (selectedCategoryFilter === 'ALL') return db.suppliers;
    const target = selectedCategoryFilter.toLowerCase();
    return db.suppliers.filter((sup) =>
      sup.categories.some((c) => c.trim().toLowerCase() === target),
    );
  }, [db.suppliers, selectedCategoryFilter]);

  // Portfolio-wide planned totals
  const portfolioSummary = useMemo(() => {
    const totalPlannedOrdersMonth = round2(
      supplierMetrics.reduce((s, m) => s + (m.plannedOrdersPerMonth ?? 0), 0),
    );
    const totalPlannedMonthlyCost = round2(
      supplierMetrics.reduce((s, m) => s + (m.plannedMonthlyCostNet ?? 0), 0),
    );
    const totalPlannedAnnualCost = round2(totalPlannedMonthlyCost * 12);
    const totalActualSpend = round2(supplierMetrics.reduce((s, m) => s + m.totalNetSpend, 0));
    return {
      totalPlannedOrdersMonth,
      totalPlannedMonthlyCost,
      totalPlannedAnnualCost,
      totalActualSpend,
    };
  }, [supplierMetrics]);

  // Live cost preview inside Add/Edit supplier form
  const formLivePreview = useMemo(() => {
    const orders = supForm.ordersPerMonth !== '' ? Number(supForm.ordersPerMonth) : null;
    const subtotal = supForm.estimatedOrderSubtotal !== '' ? Number(supForm.estimatedOrderSubtotal) : null;
    const delivery = Number(supForm.deliveryCost) || 0;
    const disc = Number(supForm.discountRate) || 0;
    const perOrder = subtotal !== null ? round2(subtotal * (1 - disc / 100) + delivery) : null;
    const monthly = orders !== null && perOrder !== null ? round2(orders * perOrder) : null;
    const monthlyDelivery = orders !== null ? round2(orders * delivery) : null;
    const annual = monthly !== null ? round2(monthly * 12) : null;
    return { perOrder, monthly, monthlyDelivery, annual };
  }, [supForm]);

  const distinctPurchasedProducts = useMemo(() => {
    return Array.from(new Set(db.purchases.map((p) => p.articleName))).sort();
  }, [db.purchases]);

  const activeCompareProduct = compareProductName || distinctPurchasedProducts[0] || '';

  const comparisonRows = useMemo(() => {
    if (!activeCompareProduct) return [];
    const matchingPurchases = db.purchases.filter(
      (p) => p.articleName.toLowerCase() === activeCompareProduct.toLowerCase(),
    );

    const bySupplier = new Map<
      string,
      {
        supplierName: string;
        prices: number[];
        totalNet: number;
        totalQty: number;
        unit: string;
        supplierObj?: Supplier;
      }
    >();

    for (const p of matchingPurchases) {
      const supObj = db.suppliers.find(
        (s) => s.id === p.supplierId || s.name.toLowerCase() === p.supplierName.toLowerCase(),
      );
      const qty = p.baseQuantity > 0 ? p.baseQuantity : p.receivedQuantity;
      const unitP = qty > 0 ? p.totalNetAmount / qty : p.netUnitPrice;
      const cur = bySupplier.get(p.supplierName) ?? {
        supplierName: p.supplierName,
        prices: [],
        totalNet: 0,
        totalQty: 0,
        unit: p.unit,
        supplierObj: supObj,
      };
      cur.prices.push(unitP);
      cur.totalNet += p.totalNetAmount;
      cur.totalQty += qty;
      bySupplier.set(p.supplierName, cur);
    }

    return Array.from(bySupplier.values())
      .map((entry) => {
        const avgUnit = entry.totalQty > 0 ? entry.totalNet / entry.totalQty : 0;
        const avgOrderQty = entry.totalQty / entry.prices.length;
        const sup = entry.supplierObj;
        const deliveryCost = sup?.deliveryCost ?? 0;
        const discountRate = sup?.discountRate ?? 0;
        const minOrder = sup?.minimumOrder ?? 0;
        const deliveryAmortizedPerUnit = avgOrderQty > 0 ? deliveryCost / avgOrderQty : 0;
        const realAcquisitionCost = round2(avgUnit * (1 - discountRate / 100) + deliveryAmortizedPerUnit);
        const minP = Math.min(...entry.prices);
        const maxP = Math.max(...entry.prices);
        const spreadPct = minP > 0 ? round2(((maxP - minP) / minP) * 100) : 0;
        const metrics = supplierMetrics.find(
          (sm) => sm.supplierName.toLowerCase() === entry.supplierName.toLowerCase(),
        );

        return {
          supplierName: entry.supplierName,
          unit: entry.unit,
          weightedUnitPrice: round2(avgUnit),
          minOrder,
          discountRate,
          deliveryCost,
          paymentTerms: sup?.paymentTerms || 'Sin definir',
          deliveryConditions: sup?.deliveryFrequency || 'Sin definir',
          spreadPct,
          realAcquisitionCost,
          compositeScore: metrics?.compositeScore ?? null,
        };
      })
      .sort((a, b) => a.realAcquisitionCost - b.realAcquisitionCost);
  }, [activeCompareProduct, db.purchases, db.suppliers, supplierMetrics]);

  const openCreateForm = () => {
    setEditingSupplierId(null);
    setSupForm(EMPTY_SUP_FORM);
    setShowSupplierForm(true);
  };

  const openEditForm = (sup: Supplier) => {
    setEditingSupplierId(sup.id);
    setSupForm({
      name: sup.name,
      cifNif: sup.cifNif,
      contactPerson: sup.contactPerson,
      phone: sup.phone,
      email: sup.email,
      address: sup.address,
      categories: sup.categories.join(', '),
      productsSupplied: sup.productsSupplied.join(', '),
      paymentTerms: sup.paymentTerms,
      deliveryFrequency: sup.deliveryFrequency,
      deliveryDaysOfWeek: sup.deliveryDaysOfWeek ?? [],
      ordersPerMonth: sup.ordersPerMonth !== null && sup.ordersPerMonth !== undefined ? String(sup.ordersPerMonth) : '',
      estimatedOrderSubtotal:
        sup.estimatedOrderSubtotal !== null && sup.estimatedOrderSubtotal !== undefined
          ? String(sup.estimatedOrderSubtotal)
          : '',
      leadTimeDays: sup.leadTimeDays !== null && sup.leadTimeDays !== undefined ? String(sup.leadTimeDays) : '2',
      minimumOrder: String(sup.minimumOrder),
      deliveryCost: String(sup.deliveryCost),
      discountRate: String(sup.discountRate),
      contractConditions: sup.contractConditions,
      notes: sup.notes,
    });
    setShowSupplierForm(true);
  };

  const handleSaveSupplier = (e: React.FormEvent) => {
    e.preventDefault();
    if (!supForm.name.trim()) return;

    const ordersPerMonthVal = supForm.ordersPerMonth !== '' ? Number(supForm.ordersPerMonth) : null;
    const estSubtotalVal = supForm.estimatedOrderSubtotal !== '' ? Number(supForm.estimatedOrderSubtotal) : null;
    const leadTimeVal = supForm.leadTimeDays !== '' ? Number(supForm.leadTimeDays) : null;

    if (editingSupplierId) {
      onUpdateDb((prev) => ({
        ...prev,
        suppliers: prev.suppliers.map((s) =>
          s.id === editingSupplierId
            ? {
                ...s,
                name: supForm.name.trim(),
                cifNif: supForm.cifNif.trim(),
                contactPerson: supForm.contactPerson.trim(),
                phone: supForm.phone.trim(),
                email: supForm.email.trim(),
                address: supForm.address.trim(),
                categories: supForm.categories
                  .split(',')
                  .map((c) => c.trim())
                  .filter(Boolean),
                productsSupplied: supForm.productsSupplied
                  .split(',')
                  .map((p) => p.trim())
                  .filter(Boolean),
                paymentTerms: supForm.paymentTerms.trim() || '30 días',
                deliveryFrequency: supForm.deliveryFrequency.trim(),
                deliveryDaysOfWeek: supForm.deliveryDaysOfWeek,
                ordersPerMonth: ordersPerMonthVal,
                estimatedOrderSubtotal: estSubtotalVal,
                leadTimeDays: leadTimeVal,
                minimumOrder: Number(supForm.minimumOrder) || 0,
                deliveryCost: Number(supForm.deliveryCost) || 0,
                discountRate: Number(supForm.discountRate) || 0,
                contractConditions: supForm.contractConditions.trim(),
                notes: supForm.notes.trim(),
              }
            : s,
        ),
      }));
    } else {
      const newId = `sup-${Date.now()}`;
      const newSup: Supplier = {
        id: newId,
        name: supForm.name.trim(),
        cifNif: supForm.cifNif.trim(),
        contactPerson: supForm.contactPerson.trim(),
        phone: supForm.phone.trim(),
        email: supForm.email.trim(),
        address: supForm.address.trim(),
        categories: supForm.categories
          .split(',')
          .map((c) => c.trim())
          .filter(Boolean),
        productsSupplied: supForm.productsSupplied
          .split(',')
          .map((p) => p.trim())
          .filter(Boolean),
        paymentTerms: supForm.paymentTerms.trim() || '30 días',
        deliveryFrequency: supForm.deliveryFrequency.trim(),
        deliveryDaysOfWeek: supForm.deliveryDaysOfWeek,
        ordersPerMonth: ordersPerMonthVal,
        estimatedOrderSubtotal: estSubtotalVal,
        leadTimeDays: leadTimeVal,
        minimumOrder: Number(supForm.minimumOrder) || 0,
        deliveryCost: Number(supForm.deliveryCost) || 0,
        discountRate: Number(supForm.discountRate) || 0,
        contractConditions: supForm.contractConditions.trim(),
        notes: supForm.notes.trim(),
        catalogItems: [],
        manualScores: {
          priceCompetitiveness: null,
          deliveryReliability: null,
          productQuality: null,
          service: null,
          paymentConditions: null,
        },
        incidents: [],
        createdAt: new Date().toISOString(),
      };
      onUpdateDb((prev) => ({ ...prev, suppliers: [newSup, ...prev.suppliers] }));
      setExpandedSupplierId(newId);
    }

    setSupForm(EMPTY_SUP_FORM);
    setEditingSupplierId(null);
    setShowSupplierForm(false);
  };

  const handleAddCatalogItem = (e: React.FormEvent, sup: Supplier) => {
    e.preventDefault();
    const name = catalogForm.itemName.trim();
    const cost = Number(catalogForm.unitCostNet);
    if (!name || Number.isNaN(cost) || cost < 0) return;
    const qtyPerOrder = catalogForm.qtyPerOrder !== '' ? Number(catalogForm.qtyPerOrder) : null;
    const vatRate = Number(catalogForm.vatRate) || 10;

    onUpdateDb((prev) => {
      let linkedProductId: string | undefined;
      let nextProducts = prev.products;

      if (catalogForm.syncToProducts) {
        const existingProd = prev.products.find(
          (p) => p.name.toLowerCase() === name.toLowerCase(),
        );
        const delivPerWeek = sup.ordersPerMonth ? round2(sup.ordersPerMonth / 4.33) : 2;
        if (existingProd) {
          linkedProductId = existingProd.id;
          nextProducts = prev.products.map((p) =>
            p.id === existingProd.id
              ? {
                  ...p,
                  primarySupplierId: sup.id,
                  manualReferencePrice: cost,
                  manualPriceNote: `Tarifa ${sup.name}`,
                  leadTimeDays: sup.leadTimeDays ?? p.leadTimeDays,
                  deliveriesPerWeek: delivPerWeek || p.deliveriesPerWeek,
                }
              : p,
          );
        } else {
          linkedProductId = `prod-${Date.now()}`;
          const newProd: Product = {
            id: linkedProductId,
            code: `PRV-${prev.products.length + 1}`,
            name,
            family: sup.categories[0] || 'Materia Prima',
            subfamily: sup.name,
            category: sup.categories[0] || 'Proveedor',
            baseUnit: catalogForm.unit,
            currentStock: 0,
            minStock: qtyPerOrder ? round2(qtyPerOrder) : 5,
            maxStock: qtyPerOrder ? round2(qtyPerOrder * 3) : 30,
            safetyStock: qtyPerOrder ? round2(qtyPerOrder * 0.5) : 2,
            leadTimeDays: sup.leadTimeDays ?? 2,
            deliveriesPerWeek: delivPerWeek || 2,
            storageLocation: 'Almacén',
            primarySupplierId: sup.id,
            manualReferencePrice: cost,
            manualPriceNote: `Tarifa ${sup.name}`,
            createdAt: new Date().toISOString(),
          };
          nextProducts = [newProd, ...prev.products];
        }
      }

      const newCatalogItem: SupplierCatalogItem = {
        id: `cat-${Date.now()}`,
        productId: linkedProductId,
        itemName: name,
        unit: catalogForm.unit,
        unitCostNet: round2(cost),
        vatRate,
        qtyPerOrder,
        notes: catalogForm.notes.trim(),
      };

      const nextSuppliers = prev.suppliers.map((s) => {
        if (s.id !== sup.id) return s;
        const nextCatalog = [...(s.catalogItems ?? []), newCatalogItem];
        const nextSupplied = Array.from(new Set([...s.productsSupplied, name]));
        return {
          ...s,
          catalogItems: nextCatalog,
          productsSupplied: nextSupplied,
        };
      });

      return {
        ...prev,
        products: nextProducts,
        suppliers: nextSuppliers,
      };
    });

    setCatalogForm({
      itemName: '',
      unit: 'kg',
      unitCostNet: '',
      vatRate: '10',
      qtyPerOrder: '',
      notes: '',
      syncToProducts: true,
    });
  };

  const updateCatalogItemField = (
    supId: string,
    itemId: string,
    patch: Partial<SupplierCatalogItem>,
  ) => {
    onUpdateDb((prev) => {
      let linkedProductId: string | undefined;
      let newUnitCost: number | undefined;

      const nextSuppliers = prev.suppliers.map((s) => {
        if (s.id !== supId) return s;
        return {
          ...s,
          catalogItems: (s.catalogItems ?? []).map((item) => {
            if (item.id !== itemId) return item;
            if (patch.unitCostNet !== undefined && item.productId) {
              linkedProductId = item.productId;
              newUnitCost = patch.unitCostNet;
            }
            return { ...item, ...patch };
          }),
        };
      });

      const nextProducts =
        linkedProductId && newUnitCost !== undefined
          ? prev.products.map((p) =>
              p.id === linkedProductId ? { ...p, manualReferencePrice: newUnitCost } : p,
            )
          : prev.products;

      return { ...prev, suppliers: nextSuppliers, products: nextProducts };
    });
  };

  const removeCatalogItem = (supId: string, itemId: string) => {
    onUpdateDb((prev) => ({
      ...prev,
      suppliers: prev.suppliers.map((s) =>
        s.id === supId
          ? { ...s, catalogItems: (s.catalogItems ?? []).filter((x) => x.id !== itemId) }
          : s,
      ),
    }));
  };

  const handleAddResearch = (e: React.FormEvent) => {
    e.preventDefault();
    setResearchError('');
    const lower = `${resForm.supplierName} ${resForm.website} ${resForm.sourceUrl}`.toLowerCase();
    const blockedHit = BLOCKED_SUPPLIERS.find((b) => lower.includes(b));
    if (blockedHit) {
      setResearchError(
        `Política de compras GUAY MIMAI: No se permite utilizar "${blockedHit.toUpperCase()}" como recomendación de prospección de proveedores. Priorice distribuidores especializados de hostelería en España.`,
      );
      return;
    }
    if (!resForm.supplierName.trim() || !resForm.product.trim()) return;

    const item: SupplierResearch = {
      id: `res-${Date.now()}`,
      supplierName: resForm.supplierName.trim(),
      website: resForm.website.trim(),
      sourceUrl: resForm.sourceUrl.trim(),
      category: resForm.category,
      product: resForm.product.trim(),
      presentation: resForm.presentation.trim(),
      visiblePrice: resForm.visiblePrice ? Number(resForm.visiblePrice) : null,
      standardizedUnitPrice: resForm.standardizedUnitPrice ? Number(resForm.standardizedUnitPrice) : null,
      standardizedUnit: resForm.standardizedUnit,
      notes: resForm.notes.trim(),
      addedAt: new Date().toISOString().slice(0, 10),
    };
    onUpdateDb((prev) => ({
      ...prev,
      supplierResearch: [item, ...prev.supplierResearch],
    }));
    setResForm((f) => ({
      ...f,
      supplierName: '',
      website: '',
      sourceUrl: '',
      product: '',
      presentation: '',
      visiblePrice: '',
      standardizedUnitPrice: '',
      notes: '',
    }));
  };

  const handleLogIncident = (e: React.FormEvent) => {
    e.preventDefault();
    if (!incidentSupId || !incidentForm.description.trim()) return;
    onUpdateDb((prev) => ({
      ...prev,
      suppliers: prev.suppliers.map((s) =>
        s.id === incidentSupId
          ? {
              ...s,
              incidents: [
                {
                  id: `inc-${Date.now()}`,
                  date: incidentForm.date,
                  type: incidentForm.type,
                  description: incidentForm.description.trim(),
                  economicImpact: Number(incidentForm.economicImpact) || 0,
                },
                ...s.incidents,
              ],
            }
          : s,
      ),
    }));
    setIncidentForm({
      date: new Date().toISOString().slice(0, 10),
      type: 'delay',
      description: '',
      economicImpact: '0',
    });
    setIncidentSupId('');
  };

  const updateSupplierManualScore = (
    supId: string,
    field: keyof Supplier['manualScores'],
    value: string,
  ) => {
    const num = value === '' ? null : Math.max(1, Math.min(10, Number(value)));
    onUpdateDb((prev) => ({
      ...prev,
      suppliers: prev.suppliers.map((s) =>
        s.id === supId ? { ...s, manualScores: { ...s.manualScores, [field]: num } } : s,
      ),
    }));
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900">Proveedores, Costes y Frecuencia de Compra</h2>
          <p className="text-sm text-slate-600">
            Añade tus proveedores con sus tarifas por artículo, portes, pedido mínimo y cuántas veces al mes les comprarás. Sincronizado con Escandallos.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() =>
              exportRowsToExcel(
                [
                  {
                    sheetName: 'Proveedores',
                    rows: supplierMetrics.map((m) => {
                      const sup = db.suppliers.find((s) => s.id === m.supplierId);
                      return {
                        Proveedor: m.supplierName,
                        Categorias: sup?.categories.join(', ') || '',
                        Pedidos_Mes_Planificados: m.plannedOrdersPerMonth ?? 'Sin definir',
                        Coste_Pedido_Est_EUR: m.plannedOrderCostNet ?? 'Sin definir',
                        Coste_Mensual_Est_EUR: m.plannedMonthlyCostNet ?? 'Sin definir',
                        Coste_Anual_Est_EUR: m.plannedAnnualCostNet ?? 'Sin definir',
                        Pedido_Minimo_EUR: sup?.minimumOrder ?? 0,
                        Portes_EUR: sup?.deliveryCost ?? 0,
                        Descuento_Pct: sup?.discountRate ?? 0,
                        Pago: sup?.paymentTerms ?? '',
                        Gasto_Real_Facturado_EUR: m.totalNetSpend,
                        Score_Global: m.compositeScore ?? 'Pendiente',
                      };
                    }),
                  },
                ],
                'guay_mimai_proveedores.xlsx',
              )
            }
            className="inline-flex items-center gap-2 rounded-md border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            <Download className="h-4 w-4" />
            Exportar Excel
          </button>
          <button
            type="button"
            onClick={() => {
              if (showSupplierForm && !editingSupplierId) {
                setShowSupplierForm(false);
              } else {
                openCreateForm();
              }
            }}
            className="inline-flex items-center gap-2 rounded-md bg-[#002D62] px-4 py-2 text-sm font-medium text-white hover:bg-blue-900"
          >
            <Plus className="h-4 w-4" />
            Nuevo proveedor
          </button>
        </div>
      </div>

      {/* Portfolio KPI Summary */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <div className="text-xs text-slate-500">Proveedores Activos</div>
          <div className="mt-1 text-xl font-bold font-mono tabular-nums text-slate-900">
            {db.suppliers.length}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">
            {db.suppliers.reduce((s, sup) => s + (sup.catalogItems?.length ?? 0), 0)} artículos en tarifario
          </div>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <div className="text-xs text-slate-500">Compras Planificadas / Mes</div>
          <div className="mt-1 text-xl font-bold font-mono tabular-nums text-slate-900">
            {portfolioSummary.totalPlannedOrdersMonth > 0 ? `${portfolioSummary.totalPlannedOrdersMonth} pedidos` : '—'}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">Frecuencia agregada mensual</div>
        </div>
        <div className="rounded-lg border border-blue-200 bg-blue-50/40 p-4">
          <div className="text-xs text-[#002D62] font-medium">Coste Mensual Estimado (Plan)</div>
          <div className="mt-1 text-xl font-bold font-mono tabular-nums text-[#002D62]">
            {portfolioSummary.totalPlannedMonthlyCost > 0
              ? formatEUR(portfolioSummary.totalPlannedMonthlyCost)
              : '—'}
          </div>
          <div className="text-[11px] text-slate-600 mt-0.5">
            Incluye portes y descuentos configurados
          </div>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <div className="text-xs text-slate-500">Coste Anual Est. / Facturado Real</div>
          <div className="mt-1 text-xl font-bold font-mono tabular-nums text-slate-900">
            {portfolioSummary.totalPlannedAnnualCost > 0
              ? formatEUR(portfolioSummary.totalPlannedAnnualCost)
              : '—'}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5 font-mono">
            Facturado real: {formatEUR(portfolioSummary.totalActualSpend)}
          </div>
        </div>
      </div>

      {/* Sub-navigation tabs */}
      <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1 w-fit">
        {[
          { id: 'directory', label: 'Proveedores, Frecuencia y Tarifas' },
          { id: 'comparison', label: 'Comparador Coste Real' },
          { id: 'scoring', label: 'Scoring y Pesos' },
          { id: 'research', label: 'Prospección España' },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id as typeof tab)}
            className={`px-3.5 py-1.5 text-sm font-medium rounded-md transition-colors whitespace-nowrap ${
              tab === t.id ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Create / Edit Supplier Form */}
      {showSupplierForm && (
        <form onSubmit={handleSaveSupplier} className="rounded-lg border border-slate-200 bg-white p-5 space-y-5">
          <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
            <h3 className="text-sm font-bold text-[#002D62]">
              {editingSupplierId ? 'Editar proveedor y condiciones de compra' : 'Nuevo proveedor: datos, frecuencia y costes'}
            </h3>
            <button
              type="button"
              onClick={() => {
                setShowSupplierForm(false);
                setEditingSupplierId(null);
              }}
              className="text-xs text-slate-500 hover:text-slate-800"
            >
              Cerrar
            </button>
          </div>

          {/* Identification */}
          <div className="space-y-2">
            <div className="text-xs font-semibold text-slate-700">1. Identificación y contacto</div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div>
                <label className="block text-[11px] text-slate-500 mb-1">Razón social / Nombre *</label>
                <input
                  required
                  placeholder="Ej. Cárnicas Madrid Norte S.L."
                  value={supForm.name}
                  onChange={(e) => setSupForm({ ...supForm, name: e.target.value })}
                  className="w-full rounded-md border border-slate-300 px-3 py-1.5 text-sm"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-500 mb-1">CIF / NIF</label>
                <input
                  placeholder="B12345678"
                  value={supForm.cifNif}
                  onChange={(e) => setSupForm({ ...supForm, cifNif: e.target.value })}
                  className="w-full rounded-md border border-slate-300 px-3 py-1.5 text-sm"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-500 mb-1">Persona de contacto</label>
                <input
                  placeholder="Nombre comercial / cuenta"
                  value={supForm.contactPerson}
                  onChange={(e) => setSupForm({ ...supForm, contactPerson: e.target.value })}
                  className="w-full rounded-md border border-slate-300 px-3 py-1.5 text-sm"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-500 mb-1">Teléfono</label>
                <input
                  placeholder="+34 600 000 000"
                  value={supForm.phone}
                  onChange={(e) => setSupForm({ ...supForm, phone: e.target.value })}
                  className="w-full rounded-md border border-slate-300 px-3 py-1.5 text-sm"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-500 mb-1">Email pedidos</label>
                <input
                  placeholder="pedidos@proveedor.es"
                  value={supForm.email}
                  onChange={(e) => setSupForm({ ...supForm, email: e.target.value })}
                  className="w-full rounded-md border border-slate-300 px-3 py-1.5 text-sm"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-500 mb-1">Categorías que suministra</label>
                <input
                  placeholder="Carnes, Panadería, Bebidas..."
                  value={supForm.categories}
                  onChange={(e) => setSupForm({ ...supForm, categories: e.target.value })}
                  className="w-full rounded-md border border-slate-300 px-3 py-1.5 text-sm"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-[11px] text-slate-500 mb-1">Dirección / Almacén origen</label>
                <input
                  placeholder="Mercamadrid / Polígono..."
                  value={supForm.address}
                  onChange={(e) => setSupForm({ ...supForm, address: e.target.value })}
                  className="w-full rounded-md border border-slate-300 px-3 py-1.5 text-sm"
                />
              </div>
            </div>
          </div>

          {/* Frequency & Purchase Cadence */}
          <div className="space-y-2 border-t border-slate-100 pt-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-semibold text-slate-700">
                2. Frecuencia de compra (¿cuántas veces al mes comprarás?) y logística
              </div>
              <div className="flex flex-wrap gap-1.5">
                {FREQUENCY_PRESETS.map((p) => (
                  <button
                    key={p.ordersPerMonth}
                    type="button"
                    onClick={() =>
                      setSupForm({
                        ...supForm,
                        ordersPerMonth: String(p.ordersPerMonth),
                        deliveryFrequency: p.desc,
                      })
                    }
                    className={`rounded border px-2 py-0.5 text-[11px] font-medium transition-colors ${
                      Number(supForm.ordersPerMonth) === p.ordersPerMonth
                        ? 'border-[#002D62] bg-blue-50 text-[#002D62]'
                        : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div>
                <label className="block text-[11px] text-slate-500 mb-1">Veces que comprarás al mes</label>
                <input
                  type="number"
                  min="0"
                  step="0.5"
                  placeholder="Ej. 8 (2 veces/semana)"
                  value={supForm.ordersPerMonth}
                  onChange={(e) => setSupForm({ ...supForm, ordersPerMonth: e.target.value })}
                  className="w-full rounded-md border border-slate-300 px-3 py-1.5 text-sm font-mono"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-500 mb-1">Descripción frecuencia / días reparto</label>
                <input
                  placeholder="Ej. Martes y Viernes"
                  value={supForm.deliveryFrequency}
                  onChange={(e) => setSupForm({ ...supForm, deliveryFrequency: e.target.value })}
                  className="w-full rounded-md border border-slate-300 px-3 py-1.5 text-sm"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-500 mb-1">Plazo de entrega (lead time días)</label>
                <input
                  type="number"
                  min="0"
                  placeholder="2"
                  value={supForm.leadTimeDays}
                  onChange={(e) => setSupForm({ ...supForm, leadTimeDays: e.target.value })}
                  className="w-full rounded-md border border-slate-300 px-3 py-1.5 text-sm font-mono"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-500 mb-1">Condiciones de pago</label>
                <input
                  placeholder="Contado / 15 días / 30 días"
                  value={supForm.paymentTerms}
                  onChange={(e) => setSupForm({ ...supForm, paymentTerms: e.target.value })}
                  className="w-full rounded-md border border-slate-300 px-3 py-1.5 text-sm"
                />
              </div>
            </div>
            <div className="pt-1 flex flex-wrap items-center gap-2">
              <span className="text-[11px] text-slate-500">Días de reparto en calendario:</span>
              {WEEKDAY_BTNS.map((d) => {
                const active = supForm.deliveryDaysOfWeek.includes(d.dow);
                return (
                  <button
                    key={d.dow}
                    type="button"
                    title={d.full}
                    onClick={() =>
                      setSupForm((prev) => ({
                        ...prev,
                        deliveryDaysOfWeek: active
                          ? prev.deliveryDaysOfWeek.filter((x) => x !== d.dow)
                          : [...prev.deliveryDaysOfWeek, d.dow],
                      }))
                    }
                    className={`w-7 h-7 rounded text-xs font-semibold border transition-colors ${
                      active
                        ? 'bg-[#002D62] text-white border-[#002D62]'
                        : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    {d.short}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Costs & Commercial Terms */}
          <div className="space-y-2 border-t border-slate-100 pt-4">
            <div className="text-xs font-semibold text-slate-700">
              3. Costes por pedido y condiciones comerciales
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div>
                <label className="block text-[11px] text-slate-500 mb-1">
                  Importe medio por pedido (€ neto)
                </label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  placeholder="Opcional (o calcula desde artículos)"
                  value={supForm.estimatedOrderSubtotal}
                  onChange={(e) => setSupForm({ ...supForm, estimatedOrderSubtotal: e.target.value })}
                  className="w-full rounded-md border border-slate-300 px-3 py-1.5 text-sm font-mono"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-500 mb-1">Pedido mínimo (€)</label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={supForm.minimumOrder}
                  onChange={(e) => setSupForm({ ...supForm, minimumOrder: e.target.value })}
                  className="w-full rounded-md border border-slate-300 px-3 py-1.5 text-sm font-mono"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-500 mb-1">Coste portes / envío por pedido (€)</label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={supForm.deliveryCost}
                  onChange={(e) => setSupForm({ ...supForm, deliveryCost: e.target.value })}
                  className="w-full rounded-md border border-slate-300 px-3 py-1.5 text-sm font-mono"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-500 mb-1">Descuento comercial (%)</label>
                <input
                  type="number"
                  min="0"
                  max="100"
                  step="0.1"
                  value={supForm.discountRate}
                  onChange={(e) => setSupForm({ ...supForm, discountRate: e.target.value })}
                  className="w-full rounded-md border border-slate-300 px-3 py-1.5 text-sm font-mono"
                />
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              <input
                placeholder="Condiciones contractuales (ej. rappel anual 3%, devolución mermas...)"
                value={supForm.contractConditions}
                onChange={(e) => setSupForm({ ...supForm, contractConditions: e.target.value })}
                className="rounded-md border border-slate-300 px-3 py-1.5 text-sm"
              />
              <input
                placeholder="Notas operativas adicionales..."
                value={supForm.notes}
                onChange={(e) => setSupForm({ ...supForm, notes: e.target.value })}
                className="rounded-md border border-slate-300 px-3 py-1.5 text-sm"
              />
            </div>

            {formLivePreview.perOrder !== null && (
              <div className="rounded-md bg-blue-50/70 border border-blue-200 p-3 grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs mt-2">
                <div>
                  <span className="text-slate-500 block">Coste neto / pedido</span>
                  <span className="font-mono font-bold text-slate-900">{formatEUR(formLivePreview.perOrder)}</span>
                </div>
                <div>
                  <span className="text-slate-500 block">Portes mensuales est.</span>
                  <span className="font-mono font-bold text-slate-900">
                    {formatEUR(formLivePreview.monthlyDelivery)}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 block">Coste mensual estimado</span>
                  <span className="font-mono font-bold text-[#002D62]">{formatEUR(formLivePreview.monthly)}</span>
                </div>
                <div>
                  <span className="text-slate-500 block">Proyección anual est.</span>
                  <span className="font-mono font-bold text-slate-900">{formatEUR(formLivePreview.annual)}</span>
                </div>
              </div>
            )}
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => {
                setShowSupplierForm(false);
                setEditingSupplierId(null);
              }}
              className="rounded-md border border-slate-200 px-4 py-1.5 text-sm text-slate-600"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="rounded-md bg-[#002D62] px-4 py-1.5 text-sm font-medium text-white"
            >
              {editingSupplierId ? 'Actualizar proveedor' : 'Guardar proveedor y abrir tarifario'}
            </button>
          </div>
        </form>
      )}

      {tab === 'directory' && (
        <>
          <SupplierPdfUploadPanel db={db} onUpdateDb={onUpdateDb} />

          {db.suppliers.length === 0 ? (
            <EmptyState
              title="Sin proveedores registrados"
              description="Añada aquí sus proveedores reales con su frecuencia de compra (veces/mes), portes, pedido mínimo y tarifario de artículos. Los costes por artículo se conectan automáticamente con Escandallos y Carta."
              actionLabel="Registrar primer proveedor"
              onAction={openCreateForm}
            />
          ) : (
            <div className="space-y-4">
              {categoryFilterOptions.length > 0 && (
                <div className="rounded-lg border border-slate-200 bg-white px-4 py-3 flex flex-wrap items-center gap-2 text-xs">
                  <span className="font-semibold text-slate-600 mr-1">Clasificación por categoría:</span>
                  <button
                    type="button"
                    onClick={() => setSelectedCategoryFilter('ALL')}
                    className={`rounded-md px-2.5 py-1 font-medium border transition-colors ${
                      selectedCategoryFilter === 'ALL'
                        ? 'bg-[#002D62] text-white border-[#002D62]'
                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    Todos ({db.suppliers.length})
                  </button>
                  {categoryFilterOptions.map((cat) => {
                    const active = selectedCategoryFilter.toLowerCase() === cat.label.toLowerCase();
                    return (
                      <button
                        key={cat.label}
                        type="button"
                        onClick={() => setSelectedCategoryFilter(cat.label)}
                        className={`rounded-md px-2.5 py-1 font-medium border transition-colors ${
                          active
                            ? 'bg-[#002D62] text-white border-[#002D62]'
                            : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                        }`}
                      >
                        {cat.label} ({cat.count})
                      </button>
                    );
                  })}
                </div>
              )}

              {filteredSuppliers.map((sup) => {
                const m = supplierMetrics.find((x) => x.supplierId === sup.id)!;
                const isExpanded = expandedSupplierId === sup.id;
                const catalog = sup.catalogItems ?? [];
                const catalogOrderSum = round2(
                  catalog.reduce(
                    (sum, it) =>
                      sum +
                      (it.formatPrice !== undefined && it.formatPrice !== null
                        ? it.formatPrice
                        : it.unitCostNet * (it.qtyPerOrder ?? 0)),
                    0,
                  ),
                );

                return (
                  <div key={sup.id} className="rounded-lg border border-slate-200 bg-white overflow-hidden">
                    <div className="p-4 lg:p-5 flex flex-wrap items-center justify-between gap-4">
                      <div className="min-w-[220px] flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="text-base font-bold text-slate-900">{sup.name}</h3>
                          {sup.categories.length > 0 && (
                            <span className="text-xs text-[#002D62] font-medium">
                              · {sup.categories.join(', ')}
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-slate-500 mt-1 space-x-2">
                          <span>{sup.cifNif || 'Sin CIF'}</span>
                          <span>·</span>
                          <span>Pago: {sup.paymentTerms}</span>
                          <span>·</span>
                          <span>Mínimo: {formatEUR(sup.minimumOrder)}</span>
                          <span>·</span>
                          <span>Portes: {formatEUR(sup.deliveryCost)}</span>
                          {sup.discountRate > 0 && (
                            <>
                              <span>·</span>
                              <span className="text-emerald-700 font-medium">Dto: {sup.discountRate}%</span>
                            </>
                          )}
                        </div>
                        {(sup.contactPerson || sup.phone || sup.email) && (
                          <div className="text-xs text-slate-500 mt-0.5">
                            Contacto: {[sup.contactPerson, sup.phone, sup.email].filter(Boolean).join(' · ')}
                          </div>
                        )}
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs">
                        <div>
                          <div className="text-slate-500">Frecuencia compra</div>
                          <div className="font-mono font-bold text-slate-900 mt-0.5">
                            {m.plannedOrdersPerMonth !== null
                              ? `${m.plannedOrdersPerMonth} veces/mes`
                              : sup.deliveryFrequency || 'Sin definir'}
                          </div>
                        </div>
                        <div>
                          <div className="text-slate-500">Coste / pedido est.</div>
                          <div className="font-mono font-bold text-slate-900 mt-0.5">
                            {m.plannedOrderCostNet !== null ? formatEUR(m.plannedOrderCostNet) : '—'}
                          </div>
                        </div>
                        <div>
                          <div className="text-slate-500">Coste mensual est.</div>
                          <div className="font-mono font-bold text-[#002D62] mt-0.5">
                            {m.plannedMonthlyCostNet !== null ? formatEUR(m.plannedMonthlyCostNet) : '—'}
                          </div>
                        </div>
                        <div>
                          <div className="text-slate-500">Facturado real / Score</div>
                          <div className="font-mono font-semibold text-slate-800 mt-0.5">
                            {formatEUR(m.totalNetSpend)} · {m.compositeScore !== null ? `${m.compositeScore}/100` : 'N/D'}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setSheetSupplierId(sup.id)}
                          className="inline-flex items-center gap-1 rounded-md border border-[#002D62]/30 bg-blue-50/50 px-2.5 py-1.5 text-xs font-semibold text-[#002D62] hover:bg-blue-100"
                          title="Abrir Ficha de Proveedor"
                        >
                          <FileText className="h-3.5 w-3.5" />
                          Ficha
                        </button>
                        <button
                          type="button"
                          onClick={() => setExpandedSupplierId(isExpanded ? null : sup.id)}
                          className={`inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-semibold transition-colors ${
                            isExpanded
                              ? 'border-[#002D62] bg-[#002D62] text-white'
                              : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                          }`}
                        >
                          <PackagePlus className="h-3.5 w-3.5" />
                          Artículos y Costes ({catalog.length})
                          {isExpanded ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                        </button>
                        <button
                          type="button"
                          onClick={() => openEditForm(sup)}
                          className="rounded-md border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-50 hover:text-slate-900"
                          title="Editar datos y frecuencia"
                        >
                          <Edit2 className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setIncidentSupId(sup.id)}
                          className="rounded-md border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:text-[#CE1126]"
                        >
                          + Incidencia
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteSupplierId(sup.id)}
                          className="p-1.5 text-slate-400 hover:text-red-700"
                          title="Eliminar proveedor"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>

                    {/* Expanded Catalog & Cost Planning Panel */}
                    {isExpanded && (
                      <div className="border-t border-slate-200 bg-slate-50/70 p-4 lg:p-5 space-y-4">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <h4 className="text-xs font-bold uppercase tracking-wide text-[#002D62]">
                              Tarifario de artículos y planificación mensual — {sup.name}
                            </h4>
                            <p className="text-xs text-slate-600">
                              Añada cada producto que le compra, su precio neto y la cantidad por pedido. Al sincronizar con el maestro de artículos, sus escandallos toman este precio automáticamente.
                            </p>
                          </div>
                          <div className="flex items-center gap-2 text-xs bg-white border border-slate-200 rounded-md px-3 py-1.5">
                            <span className="text-slate-500">Veces/mes:</span>
                            <input
                              type="number"
                              min="0"
                              step="0.5"
                              placeholder="0"
                              value={sup.ordersPerMonth ?? ''}
                              onChange={(e) => {
                                const val = e.target.value === '' ? null : Number(e.target.value);
                                onUpdateDb((prev) => ({
                                  ...prev,
                                  suppliers: prev.suppliers.map((s) =>
                                    s.id === sup.id ? { ...s, ordersPerMonth: val } : s,
                                  ),
                                }));
                              }}
                              className="w-16 rounded border border-slate-200 px-2 py-0.5 text-right font-mono font-semibold"
                            />
                          </div>
                        </div>

                        {/* Add Catalog Item Form */}
                        <form
                          onSubmit={(e) => handleAddCatalogItem(e, sup)}
                          className="rounded-md border border-slate-200 bg-white p-3.5 space-y-3"
                        >
                          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5">
                            <input
                              required
                              placeholder="Producto (ej. Carne vacuno picada) *"
                              value={catalogForm.itemName}
                              onChange={(e) => setCatalogForm({ ...catalogForm, itemName: e.target.value })}
                              className="rounded-md border border-slate-300 px-2.5 py-1.5 text-xs lg:col-span-2"
                            />
                            <div className="flex gap-1.5">
                              <input
                                type="number"
                                step="0.01"
                                min="0"
                                required
                                placeholder="Coste neto € *"
                                value={catalogForm.unitCostNet}
                                onChange={(e) => setCatalogForm({ ...catalogForm, unitCostNet: e.target.value })}
                                className="w-2/3 rounded-md border border-slate-300 px-2.5 py-1.5 text-xs font-mono"
                              />
                              <select
                                value={catalogForm.unit}
                                onChange={(e) =>
                                  setCatalogForm({
                                    ...catalogForm,
                                    unit: e.target.value as SupplierCatalogItem['unit'],
                                  })
                                }
                                className="w-1/3 rounded-md border border-slate-300 px-1.5 py-1.5 text-xs"
                              >
                                <option value="kg">/kg</option>
                                <option value="g">/g</option>
                                <option value="L">/L</option>
                                <option value="ml">/ml</option>
                                <option value="ud">/ud</option>
                              </select>
                            </div>
                            <input
                              type="number"
                              step="0.01"
                              min="0"
                              placeholder="Cant. por pedido"
                              value={catalogForm.qtyPerOrder}
                              onChange={(e) => setCatalogForm({ ...catalogForm, qtyPerOrder: e.target.value })}
                              className="rounded-md border border-slate-300 px-2.5 py-1.5 text-xs font-mono"
                            />
                            <select
                              value={catalogForm.vatRate}
                              onChange={(e) => setCatalogForm({ ...catalogForm, vatRate: e.target.value })}
                              className="rounded-md border border-slate-300 px-2.5 py-1.5 text-xs font-mono"
                            >
                              <option value="4">IVA 4%</option>
                              <option value="10">IVA 10%</option>
                              <option value="21">IVA 21%</option>
                            </select>
                            <button
                              type="submit"
                              className="inline-flex items-center justify-center gap-1 rounded-md bg-[#002D62] px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-900"
                            >
                              <Plus className="h-3.5 w-3.5" />
                              Añadir artículo
                            </button>
                          </div>
                          <label className="inline-flex items-center gap-2 text-xs text-slate-600">
                            <input
                              type="checkbox"
                              checked={catalogForm.syncToProducts}
                              onChange={(e) =>
                                setCatalogForm({ ...catalogForm, syncToProducts: e.target.checked })
                              }
                            />
                            Sincronizar automáticamente con Maestro de Artículos y Escandallos
                          </label>
                        </form>

                        {/* Catalog Table */}
                        <div className="overflow-x-auto rounded-md border border-slate-200 bg-white">
                          <table className="w-full text-left text-xs">
                            <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                              <tr>
                                <th className="px-3 py-2 font-medium">Artículo</th>
                                <th className="px-3 py-2 font-medium text-right">Coste neto (€/ud)</th>
                                <th className="px-3 py-2 font-medium text-right">IVA</th>
                                <th className="px-3 py-2 font-medium text-right">Cant. / pedido</th>
                                <th className="px-3 py-2 font-medium text-right">Importe / pedido</th>
                                <th className="px-3 py-2 font-medium text-right">Volumen / mes</th>
                                <th className="px-3 py-2 font-medium text-right">Coste / mes</th>
                                <th className="px-3 py-2 font-medium">Escandallo</th>
                                <th className="px-3 py-2 font-medium text-right">Quitar</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                              {catalog.length === 0 ? (
                                <tr>
                                  <td colSpan={9} className="px-4 py-6 text-center text-slate-500">
                                    Aún no hay artículos en el tarifario de {sup.name}. Añada el primero arriba.
                                  </td>
                                </tr>
                              ) : (
                                catalog.map((it) => {
                                  const orderAmt =
                                    it.formatPrice !== undefined && it.formatPrice !== null
                                      ? it.formatPrice
                                      : it.qtyPerOrder !== null
                                      ? round2(it.unitCostNet * it.qtyPerOrder)
                                      : null;
                                  const itemFreq = it.ordersPerMonth ?? sup.ordersPerMonth ?? null;
                                  const monthlyQty =
                                    it.qtyPerOrder !== null && itemFreq
                                      ? round2(it.qtyPerOrder * itemFreq)
                                      : null;
                                  const monthlyCost =
                                    orderAmt !== null && itemFreq
                                      ? round2(orderAmt * itemFreq)
                                      : null;

                                  return (
                                    <tr key={it.id} className="hover:bg-slate-50">
                                      <td className="px-3 py-2 font-medium text-slate-900">
                                        <div>{it.itemName}</div>
                                        {(it.categoryLabel || it.purchaseFormat || it.deliveryFrequencyLabel) && (
                                          <div className="text-[11px] font-normal text-slate-500 mt-0.5">
                                            {[
                                              it.categoryLabel,
                                              it.purchaseFormat ? `Formato: ${it.purchaseFormat}` : null,
                                              it.deliveryFrequencyLabel ? `Frec: ${it.deliveryFrequencyLabel}` : null,
                                            ]
                                              .filter(Boolean)
                                              .join(' · ')}
                                          </div>
                                        )}
                                      </td>
                                      <td className="px-3 py-2 text-right">
                                        <input
                                          type="number"
                                          step="0.01"
                                          min="0"
                                          value={it.unitCostNet}
                                          onChange={(e) =>
                                            updateCatalogItemField(sup.id, it.id, {
                                              unitCostNet: Number(e.target.value) || 0,
                                              formatPrice: undefined,
                                            })
                                          }
                                          className="w-20 rounded border border-slate-200 px-1.5 py-0.5 text-right font-mono"
                                        />
                                        <span className="ml-1 text-slate-500">/{it.unit}</span>
                                      </td>
                                      <td className="px-3 py-2 text-right font-mono">{it.vatRate}%</td>
                                      <td className="px-3 py-2 text-right">
                                        <input
                                          type="number"
                                          step="0.01"
                                          min="0"
                                          placeholder="—"
                                          value={it.qtyPerOrder ?? ''}
                                          onChange={(e) =>
                                            updateCatalogItemField(sup.id, it.id, {
                                              qtyPerOrder:
                                                e.target.value === '' ? null : Number(e.target.value),
                                              formatPrice: undefined,
                                            })
                                          }
                                          className="w-20 rounded border border-slate-200 px-1.5 py-0.5 text-right font-mono"
                                        />
                                      </td>
                                      <td className="px-3 py-2 text-right font-mono tabular-nums">
                                        {orderAmt !== null ? formatEUR(orderAmt) : '—'}
                                      </td>
                                      <td className="px-3 py-2 text-right font-mono tabular-nums">
                                        {monthlyQty !== null ? `${monthlyQty} ${it.unit}` : '—'}
                                      </td>
                                      <td className="px-3 py-2 text-right font-mono tabular-nums font-semibold text-[#002D62]">
                                        {monthlyCost !== null ? formatEUR(monthlyCost) : '—'}
                                      </td>
                                      <td className="px-3 py-2">
                                        {it.productId ? (
                                          <span className="text-emerald-700 font-medium">Vinculado</span>
                                        ) : (
                                          <span className="text-slate-400">Solo tarifario</span>
                                        )}
                                      </td>
                                      <td className="px-3 py-2 text-right">
                                        <button
                                          type="button"
                                          onClick={() => removeCatalogItem(sup.id, it.id)}
                                          className="text-slate-400 hover:text-red-700"
                                        >
                                          <Trash2 className="h-3.5 w-3.5 inline" />
                                        </button>
                                      </td>
                                    </tr>
                                  );
                                })
                              )}
                            </tbody>
                            {catalog.length > 0 && (
                              <tfoot className="bg-slate-50 border-t border-slate-200 font-semibold text-xs">
                                <tr>
                                  <td colSpan={4} className="px-3 py-2 text-slate-600">
                                    Total mercancía por pedido (sin portes/dto): {formatEUR(catalogOrderSum)} · Pedido neto final (c/ dto {sup.discountRate}% + portes {formatEUR(sup.deliveryCost)}): {formatEUR(m.plannedOrderCostNet)}
                                  </td>
                                  <td className="px-3 py-2 text-right font-mono">{formatEUR(m.plannedOrderCostNet)}</td>
                                  <td className="px-3 py-2 text-right font-mono">
                                    {sup.ordersPerMonth ? `${sup.ordersPerMonth}x/mes` : '—'}
                                  </td>
                                  <td className="px-3 py-2 text-right font-mono text-[#002D62]">
                                    {formatEUR(m.plannedMonthlyCostNet)}
                                  </td>
                                  <td colSpan={2} className="px-3 py-2 text-slate-500">
                                    Anual: {formatEUR(m.plannedAnnualCostNet)}
                                  </td>
                                </tr>
                              </tfoot>
                            )}
                          </table>
                        </div>

                        {(sup.contractConditions || sup.notes) && (
                          <div className="text-xs text-slate-600 bg-white rounded border border-slate-200 px-3 py-2">
                            {sup.contractConditions && (
                              <div>
                                <strong>Condiciones:</strong> {sup.contractConditions}
                              </div>
                            )}
                            {sup.notes && (
                              <div>
                                <strong>Notas:</strong> {sup.notes}
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}

              {incidentSupId && (
                <form
                  onSubmit={handleLogIncident}
                  className="rounded-lg border border-slate-200 bg-white p-4 space-y-3"
                >
                  <h4 className="text-sm font-semibold text-slate-900">
                    Registrar incidencia para {db.suppliers.find((s) => s.id === incidentSupId)?.name}
                  </h4>
                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                    <input
                      type="date"
                      value={incidentForm.date}
                      onChange={(e) => setIncidentForm({ ...incidentForm, date: e.target.value })}
                      className="rounded-md border border-slate-300 px-3 py-1.5 text-sm"
                    />
                    <select
                      value={incidentForm.type}
                      onChange={(e) =>
                        setIncidentForm({
                          ...incidentForm,
                          type: e.target.value as typeof incidentForm.type,
                        })
                      }
                      className="rounded-md border border-slate-300 px-3 py-1.5 text-sm"
                    >
                      <option value="delay">Retraso entrega</option>
                      <option value="missing_items">Producto faltante</option>
                      <option value="return">Devolución</option>
                      <option value="quality_issue">Calidad deficiente</option>
                    </select>
                    <input
                      required
                      placeholder="Descripción de la incidencia"
                      value={incidentForm.description}
                      onChange={(e) => setIncidentForm({ ...incidentForm, description: e.target.value })}
                      className="rounded-md border border-slate-300 px-3 py-1.5 text-sm sm:col-span-2"
                    />
                  </div>
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setIncidentSupId('')}
                      className="rounded-md border border-slate-200 px-3 py-1.5 text-xs text-slate-600"
                    >
                      Cancelar
                    </button>
                    <button
                      type="submit"
                      className="rounded-md bg-[#CE1126] px-3 py-1.5 text-xs font-medium text-white"
                    >
                      Registrar incidencia
                    </button>
                  </div>
                </form>
              )}
            </div>
          )}
        </>
      )}

      {tab === 'comparison' && (
        <div className="rounded-lg border border-slate-200 bg-white p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                <Scale className="h-4 w-4 text-[#002D62]" />
                Comparativa de coste real de adquisición por producto
              </h3>
              <p className="text-xs text-slate-500">
                Incluye precio unitario ponderado, descuento comercial y amortización de costes de transporte.
              </p>
            </div>
            <select
              value={activeCompareProduct}
              onChange={(e) => setCompareProductName(e.target.value)}
              className="rounded-md border border-slate-200 px-3 py-1.5 text-sm"
            >
              {distinctPurchasedProducts.length === 0 ? (
                <option value="">Sin productos comprados</option>
              ) : (
                distinctPurchasedProducts.map((p) => (
                  <option key={p} value={p}>{p}</option>
                ))
              )}
            </select>
          </div>

          {comparisonRows.length === 0 ? (
            <div className="text-sm text-slate-500 py-8 text-center">
              Registre compras de un mismo artículo en uno o más proveedores para comparar el coste real de adquisición.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 text-xs text-slate-600 border-b border-slate-200">
                  <tr>
                    <th className="px-4 py-2.5 font-medium">Proveedor</th>
                    <th className="px-4 py-2.5 font-medium text-right">Precio ponderado</th>
                    <th className="px-4 py-2.5 font-medium text-right">Dto %</th>
                    <th className="px-4 py-2.5 font-medium text-right">Portes</th>
                    <th className="px-4 py-2.5 font-medium text-right">Pedido mín.</th>
                    <th className="px-4 py-2.5 font-medium">Condiciones</th>
                    <th className="px-4 py-2.5 font-medium text-right">Volatilidad</th>
                    <th className="px-4 py-2.5 font-medium text-right">Coste Real Adq.</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {comparisonRows.map((row, idx) => (
                    <tr key={row.supplierName} className="hover:bg-slate-50">
                      <td className="px-4 py-2.5 font-medium text-slate-900">
                        {row.supplierName}
                        {idx === 0 && (
                          <span className="ml-2 text-xs font-semibold text-emerald-700">
                            · Mejor coste real
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                        {formatEUR(row.weightedUnitPrice)}/{row.unit}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums">{row.discountRate}%</td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums">{formatEUR(row.deliveryCost)}</td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums">{formatEUR(row.minOrder)}</td>
                      <td className="px-4 py-2.5 text-xs text-slate-600">
                        {row.paymentTerms} · {row.deliveryConditions}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums">{row.spreadPct}%</td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums font-bold text-[#002D62]">
                        {formatEUR(row.realAcquisitionCost)}/{row.unit}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {tab === 'scoring' && (
        <div className="space-y-4">
          <div className="rounded-lg border border-slate-200 bg-white p-5">
            <h3 className="text-sm font-semibold text-slate-900 mb-3">
              Ponderación configurable de evaluación de proveedores (%)
            </h3>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
              {[
                { key: 'priceCompetitiveness', label: 'Competitividad precio' },
                { key: 'deliveryReliability', label: 'Fiabilidad entrega' },
                { key: 'productQuality', label: 'Calidad producto' },
                { key: 'service', label: 'Servicio' },
                { key: 'paymentConditions', label: 'Condiciones pago' },
              ].map((w) => (
                <div key={w.key}>
                  <label className="block text-xs text-slate-600 mb-1">{w.label}</label>
                  <input
                    type="number"
                    min="0"
                    max="100"
                    value={db.businessConfig.supplierScoreWeights[w.key as keyof typeof db.businessConfig.supplierScoreWeights]}
                    onChange={(e) =>
                      onUpdateDb((prev) => ({
                        ...prev,
                        businessConfig: {
                          ...prev.businessConfig,
                          supplierScoreWeights: {
                            ...prev.businessConfig.supplierScoreWeights,
                            [w.key]: Number(e.target.value) || 0,
                          },
                        },
                      }))
                    }
                    className="w-full rounded-md border border-slate-300 px-3 py-1.5 text-sm font-mono"
                  />
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-lg border border-slate-200 bg-white overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs text-slate-600 border-b border-slate-200">
                <tr>
                  <th className="px-4 py-2.5 font-medium">Proveedor</th>
                  <th className="px-4 py-2.5 font-medium text-center">Precio (1-10)</th>
                  <th className="px-4 py-2.5 font-medium text-center">Fiabilidad (1-10)</th>
                  <th className="px-4 py-2.5 font-medium text-center">Calidad (1-10)</th>
                  <th className="px-4 py-2.5 font-medium text-center">Servicio (1-10)</th>
                  <th className="px-4 py-2.5 font-medium text-center">Pago (1-10)</th>
                  <th className="px-4 py-2.5 font-medium text-right">Score Ponderado</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {db.suppliers.map((sup) => {
                  const met = supplierMetrics.find((m) => m.supplierId === sup.id);
                  return (
                    <tr key={sup.id}>
                      <td className="px-4 py-2.5 font-medium text-slate-900">{sup.name}</td>
                      {(
                        [
                          'priceCompetitiveness',
                          'deliveryReliability',
                          'productQuality',
                          'service',
                          'paymentConditions',
                        ] as (keyof Supplier['manualScores'])[]
                      ).map((field) => (
                        <td key={field} className="px-4 py-2 text-center">
                          <input
                            type="number"
                            min="1"
                            max="10"
                            placeholder="—"
                            value={sup.manualScores[field] ?? ''}
                            onChange={(e) => updateSupplierManualScore(sup.id, field, e.target.value)}
                            className="w-16 rounded border border-slate-200 px-2 py-1 text-center text-sm font-mono"
                          />
                        </td>
                      ))}
                      <td className="px-4 py-2.5 text-right font-mono font-bold text-[#002D62]">
                        {met?.compositeScore !== null && met?.compositeScore !== undefined
                          ? `${met.compositeScore}/100`
                          : '—'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'research' && (
        <div className="space-y-5">
          <form onSubmit={handleAddResearch} className="rounded-lg border border-slate-200 bg-white p-5 space-y-4">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                Registro de prospección y cotizaciones de proveedores en España (Hostelería)
              </h3>
              <p className="text-xs text-slate-500">
                Registre cotizaciones reales verificadas con URL de origen. Restricción activa: no se admiten Makro, Bidfood, Consum, Carrefour ni Alcampo.
              </p>
            </div>
            {researchError && (
              <div className="flex items-start gap-2 rounded-md border border-red-200 bg-red-50 p-3 text-xs text-red-800">
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                <span>{researchError}</span>
              </div>
            )}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <input
                required
                placeholder="Proveedor hostelería España *"
                value={resForm.supplierName}
                onChange={(e) => setResForm({ ...resForm, supplierName: e.target.value })}
                className="rounded-md border border-slate-300 px-3 py-1.5 text-sm"
              />
              <select
                value={resForm.category}
                onChange={(e) => setResForm({ ...resForm, category: e.target.value })}
                className="rounded-md border border-slate-300 px-3 py-1.5 text-sm"
              >
                {RESEARCH_CATEGORIES.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
              <input
                required
                placeholder="Producto cotizado *"
                value={resForm.product}
                onChange={(e) => setResForm({ ...resForm, product: e.target.value })}
                className="rounded-md border border-slate-300 px-3 py-1.5 text-sm"
              />
              <input
                placeholder="Presentación (ej. Caja 5kg)"
                value={resForm.presentation}
                onChange={(e) => setResForm({ ...resForm, presentation: e.target.value })}
                className="rounded-md border border-slate-300 px-3 py-1.5 text-sm"
              />
              <input
                type="number"
                step="0.01"
                placeholder="Precio visible (€)"
                value={resForm.visiblePrice}
                onChange={(e) => setResForm({ ...resForm, visiblePrice: e.target.value })}
                className="rounded-md border border-slate-300 px-3 py-1.5 text-sm font-mono"
              />
              <div className="flex gap-2">
                <input
                  type="number"
                  step="0.01"
                  placeholder="Precio estandarizado €"
                  value={resForm.standardizedUnitPrice}
                  onChange={(e) => setResForm({ ...resForm, standardizedUnitPrice: e.target.value })}
                  className="w-2/3 rounded-md border border-slate-300 px-3 py-1.5 text-sm font-mono"
                />
                <select
                  value={resForm.standardizedUnit}
                  onChange={(e) => setResForm({ ...resForm, standardizedUnit: e.target.value })}
                  className="w-1/3 rounded-md border border-slate-300 px-2 py-1.5 text-sm"
                >
                  <option value="kg">/kg</option>
                  <option value="L">/L</option>
                  <option value="ud">/ud</option>
                </select>
              </div>
              <input
                placeholder="Sitio web"
                value={resForm.website}
                onChange={(e) => setResForm({ ...resForm, website: e.target.value })}
                className="rounded-md border border-slate-300 px-3 py-1.5 text-sm"
              />
              <input
                placeholder="URL fuente cotización"
                value={resForm.sourceUrl}
                onChange={(e) => setResForm({ ...resForm, sourceUrl: e.target.value })}
                className="rounded-md border border-slate-300 px-3 py-1.5 text-sm"
              />
            </div>
            <div className="flex justify-end">
              <button
                type="submit"
                className="rounded-md bg-[#002D62] px-4 py-1.5 text-sm font-medium text-white"
              >
                Guardar cotización verificada
              </button>
            </div>
          </form>

          <div className="rounded-lg border border-slate-200 bg-white overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs text-slate-600 border-b border-slate-200">
                <tr>
                  <th className="px-4 py-2.5 font-medium">Proveedor</th>
                  <th className="px-4 py-2.5 font-medium">Categoría</th>
                  <th className="px-4 py-2.5 font-medium">Producto / Presentación</th>
                  <th className="px-4 py-2.5 font-medium text-right">Precio visible</th>
                  <th className="px-4 py-2.5 font-medium text-right">Precio estándar</th>
                  <th className="px-4 py-2.5 font-medium">Fuente</th>
                  <th className="px-4 py-2.5 font-medium text-right">Acción</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {db.supplierResearch.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-8 text-center text-sm text-slate-500">
                      Sin cotizaciones de prospección registradas aún. Añada presupuestos reales de proveedores especializados en España.
                    </td>
                  </tr>
                ) : (
                  db.supplierResearch.map((r) => (
                    <tr key={r.id}>
                      <td className="px-4 py-2.5 font-medium text-slate-900">
                        {r.supplierName}
                        {r.website && <div className="text-xs text-slate-500">{r.website}</div>}
                      </td>
                      <td className="px-4 py-2.5 text-xs text-slate-600">{r.category}</td>
                      <td className="px-4 py-2.5">
                        <div className="font-medium text-slate-800">{r.product}</div>
                        <div className="text-xs text-slate-500">{r.presentation}</div>
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                        {formatEUR(r.visiblePrice)}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums font-semibold text-[#002D62]">
                        {r.standardizedUnitPrice !== null
                          ? `${formatEUR(r.standardizedUnitPrice)}/${r.standardizedUnit}`
                          : '—'}
                      </td>
                      <td className="px-4 py-2.5 text-xs text-slate-600 max-w-[180px] truncate">
                        {r.sourceUrl || r.addedAt}
                      </td>
                      <td className="px-4 py-2.5 text-right">
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateDb((prev) => ({
                              ...prev,
                              supplierResearch: prev.supplierResearch.filter((x) => x.id !== r.id),
                            }))
                          }
                          className="text-slate-400 hover:text-red-700"
                        >
                          <Trash2 className="h-4 w-4 inline" />
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Ficha de Proveedor Modal */}
      {sheetSupplierId && (() => {
        const sup = db.suppliers.find((s) => s.id === sheetSupplierId);
        if (!sup) return null;
        const met = supplierMetrics.find((m) => m.supplierId === sup.id);
        const supReceipts = db.goodsReceipts.filter(
          (r) => r.supplierId === sup.id || r.supplierName.toLowerCase() === sup.name.toLowerCase(),
        );
        const supPurchases = db.purchases.filter(
          (p) => p.supplierId === sup.id || p.supplierName.toLowerCase() === sup.name.toLowerCase(),
        );
        const dayNames = (sup.deliveryDaysOfWeek ?? [])
          .map((d) => WEEKDAY_BTNS.find((w) => w.dow === d)?.full)
          .filter(Boolean)
          .join(', ');

        const fieldsForPdf: [string, string][] = [
          ['Razón social', sup.name],
          ['CIF / NIF', sup.cifNif || 'Sin registrar'],
          ['Persona de contacto', sup.contactPerson || 'Sin registrar'],
          ['Teléfono / Email', `${sup.phone || '—'} · ${sup.email || '—'}`],
          ['Dirección / Almacén', sup.address || 'Sin registrar'],
          ['Categorías', sup.categories.join(', ') || 'Sin definir'],
          ['Condiciones de pago', sup.paymentTerms || 'Sin definir'],
          ['Frecuencia de compra', met?.plannedOrdersPerMonth ? `${met.plannedOrdersPerMonth} pedidos/mes` : sup.deliveryFrequency || 'Sin definir'],
          ['Días de reparto en calendario', dayNames || 'Sin asignar'],
          ['Plazo entrega (lead time)', `${sup.leadTimeDays ?? 2} días`],
          ['Pedido mínimo / Portes / Dto', `${formatEUR(sup.minimumOrder)} / ${formatEUR(sup.deliveryCost)} / ${sup.discountRate}%`],
          ['Coste mensual estimado (Plan)', met?.plannedMonthlyCostNet !== null && met?.plannedMonthlyCostNet !== undefined ? formatEUR(met.plannedMonthlyCostNet) : 'Sin calcular'],
          ['Gasto real facturado', `${formatEUR(met?.totalNetSpend ?? 0)} (${supPurchases.length} líneas)`],
          ['Score global', met?.compositeScore !== null && met?.compositeScore !== undefined ? `${met.compositeScore}/100` : 'Pendiente'],
          ['Condiciones contractuales', sup.contractConditions || '—'],
          ['Notas', sup.notes || '—'],
        ];

        return (
          <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
            <div className="bg-white rounded-xl border border-slate-200 shadow-2xl w-full max-w-4xl max-h-[90vh] flex flex-col overflow-hidden">
              <div className="bg-[#002D62] text-white px-6 py-4 flex items-center justify-between border-b-4 border-[#CE1126]">
                <div>
                  <div className="text-[11px] text-blue-200 uppercase font-semibold">Ficha Homologada de Proveedor</div>
                  <h3 className="text-lg font-bold">{sup.name}</h3>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      exportSupplierSheetPdf({
                        supplierName: sup.name,
                        subtitle: `${sup.cifNif || 'Sin CIF'} · ${sup.categories.join(', ') || 'Proveedor F&B'} · GUAY MIMAI`,
                        fields: fieldsForPdf,
                        catalogRows: (sup.catalogItems ?? []).map((it) => {
                          const lineOrder =
                            it.formatPrice !== undefined && it.formatPrice !== null
                              ? it.formatPrice
                              : it.qtyPerOrder !== null
                              ? round2(it.unitCostNet * it.qtyPerOrder)
                              : null;
                          const itemFreq = it.ordersPerMonth ?? sup.ordersPerMonth ?? null;
                          return [
                            it.itemName,
                            it.unit,
                            it.unitCostNet.toFixed(2),
                            `${it.vatRate}%`,
                            it.qtyPerOrder ?? '—',
                            lineOrder !== null && itemFreq
                              ? round2(lineOrder * itemFreq).toFixed(2)
                              : '—',
                          ];
                        }),
                        incidentsRows: sup.incidents.map((inc) => [
                          inc.date,
                          inc.type,
                          inc.description,
                          inc.economicImpact.toFixed(2),
                        ]),
                      })
                    }
                    className="inline-flex items-center gap-1.5 rounded-md bg-white text-[#002D62] px-3 py-1.5 text-xs font-semibold hover:bg-blue-50"
                  >
                    <FileDown className="h-3.5 w-3.5" />
                    Descargar Ficha PDF
                  </button>
                  <button
                    type="button"
                    onClick={() => setSheetSupplierId(null)}
                    className="p-1.5 rounded-md text-blue-100 hover:bg-white/10 hover:text-white"
                  >
                    <X className="h-5 w-5" />
                  </button>
                </div>
              </div>

              <div className="p-6 overflow-y-auto space-y-6 text-sm">
                {/* Summary Grid */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="rounded-lg border border-slate-200 p-4 space-y-2 text-xs">
                    <div className="font-bold text-[#002D62] text-sm">Datos Fiscales y Contacto</div>
                    <div><strong>CIF / NIF:</strong> {sup.cifNif || 'Sin registrar'}</div>
                    <div><strong>Contacto:</strong> {sup.contactPerson || '—'}</div>
                    <div><strong>Teléfono:</strong> {sup.phone || '—'} · <strong>Email:</strong> {sup.email || '—'}</div>
                    <div><strong>Dirección:</strong> {sup.address || '—'}</div>
                    <div><strong>Categorías:</strong> {sup.categories.join(', ') || '—'}</div>
                  </div>
                  <div className="rounded-lg border border-slate-200 p-4 space-y-2 text-xs">
                    <div className="font-bold text-[#002D62] text-sm">Condiciones Comerciales y Logística</div>
                    <div><strong>Pago:</strong> {sup.paymentTerms} · <strong>Lead Time:</strong> {sup.leadTimeDays ?? 2} días</div>
                    <div><strong>Frecuencia:</strong> {met?.plannedOrdersPerMonth ? `${met.plannedOrdersPerMonth} pedidos/mes` : sup.deliveryFrequency}</div>
                    <div><strong>Días calendario:</strong> {dayNames || 'Sin días asignados'}</div>
                    <div><strong>Mínimo:</strong> {formatEUR(sup.minimumOrder)} · <strong>Portes:</strong> {formatEUR(sup.deliveryCost)} · <strong>Dto:</strong> {sup.discountRate}%</div>
                    <div><strong>Plan Mensual Est.:</strong> <span className="font-mono font-bold text-[#002D62]">{formatEUR(met?.plannedMonthlyCostNet)}</span> · <strong>Facturado Real:</strong> <span className="font-mono font-bold">{formatEUR(met?.totalNetSpend ?? 0)}</span></div>
                  </div>
                </div>

                {/* Catalog */}
                <div className="space-y-2">
                  <div className="text-sm font-bold text-slate-900">Tarifario de Artículos ({sup.catalogItems?.length ?? 0})</div>
                  {(sup.catalogItems ?? []).length === 0 ? (
                    <div className="text-xs text-slate-500 border border-dashed border-slate-200 rounded p-4">
                      Sin artículos configurados en el tarifario de este proveedor.
                    </div>
                  ) : (
                    <div className="overflow-x-auto border border-slate-200 rounded-md">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                          <tr>
                            <th className="px-3 py-2">Artículo</th>
                            <th className="px-3 py-2 text-right">Coste Neto</th>
                            <th className="px-3 py-2 text-right">IVA</th>
                            <th className="px-3 py-2 text-right">Cant./Pedido</th>
                            <th className="px-3 py-2 text-right">Est. Mensual</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {(sup.catalogItems ?? []).map((it) => (
                            <tr key={it.id}>
                              <td className="px-3 py-2 font-medium text-slate-900">{it.itemName}</td>
                              <td className="px-3 py-2 text-right font-mono">{formatEUR(it.unitCostNet)}/{it.unit}</td>
                              <td className="px-3 py-2 text-right font-mono">{it.vatRate}%</td>
                              <td className="px-3 py-2 text-right font-mono">{it.qtyPerOrder ?? '—'}</td>
                              <td className="px-3 py-2 text-right font-mono font-semibold text-[#002D62]">
                                {it.qtyPerOrder !== null && sup.ordersPerMonth
                                  ? formatEUR(round2(it.unitCostNet * it.qtyPerOrder * sup.ordersPerMonth))
                                  : '—'}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>

                {/* Receptions & Incidents */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="rounded-lg border border-slate-200 p-4 space-y-2">
                    <div className="text-xs font-bold text-slate-900">Últimas Recepciones ({supReceipts.length})</div>
                    {supReceipts.length === 0 ? (
                      <div className="text-xs text-slate-500">Sin albaranes de recepción registrados.</div>
                    ) : (
                      <div className="space-y-1.5 text-xs">
                        {supReceipts.slice(0, 5).map((r) => (
                          <div key={r.id} className="flex justify-between border-b border-slate-100 pb-1">
                            <span>{r.receivedDate} · Alb. {r.deliveryNoteNumber}</span>
                            <span className={r.status === 'accepted' ? 'text-emerald-700 font-semibold' : 'text-[#CE1126] font-semibold'}>
                              {r.status === 'accepted' ? 'Conforme' : r.status}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                  <div className="rounded-lg border border-slate-200 p-4 space-y-2">
                    <div className="text-xs font-bold text-[#CE1126]">Incidencias ({sup.incidents.length})</div>
                    {sup.incidents.length === 0 ? (
                      <div className="text-xs text-slate-500">Sin incidencias registradas.</div>
                    ) : (
                      <div className="space-y-1.5 text-xs">
                        {sup.incidents.slice(0, 5).map((inc) => (
                          <div key={inc.id} className="border-b border-slate-100 pb-1">
                            <div className="flex justify-between font-medium">
                              <span>{inc.date} · {inc.type}</span>
                              <span className="font-mono">{formatEUR(inc.economicImpact)}</span>
                            </div>
                            <div className="text-slate-600">{inc.description}</div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      <ConfirmDialog
        open={deleteSupplierId !== null}
        title="Eliminar proveedor"
        message="Se eliminará el proveedor del directorio. Las compras históricas conservarán el nombre del proveedor para trazabilidad contable."
        confirmLabel="Eliminar"
        onCancel={() => setDeleteSupplierId(null)}
        onConfirm={() => {
          if (deleteSupplierId) {
            onUpdateDb((prev) => ({
              ...prev,
              suppliers: prev.suppliers.filter((s) => s.id !== deleteSupplierId),
            }));
          }
          setDeleteSupplierId(null);
        }}
      />
    </div>
  );
}
