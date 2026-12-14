import {
  GuayMimaiDatabase,
  Product,
  Supplier,
  SupplierCatalogItem,
} from '../types/fb';
import { parseNumeric } from './importers';

export function normalizeEntityKey(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ');
}

function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

export function normalizeCatalogUnit(u?: string): SupplierCatalogItem['unit'] {
  const s = (u || '').toLowerCase().trim();
  if (s === 'g' || s === 'gr' || s === 'gramo' || s === 'gramos') return 'g';
  if (s === 'l' || s === 'lt' || s === 'litro' || s === 'litros') return 'L';
  if (s === 'ml' || s === 'cl') return 'ml';
  if (
    s === 'ud' ||
    s === 'uds' ||
    s === 'unidad' ||
    s === 'unidades' ||
    s === 'caja' ||
    s === 'paq' ||
    s === 'bote' ||
    s === 'rollo' ||
    s === 'metros' ||
    s === 'metro'
  ) {
    return 'ud';
  }
  return 'kg';
}

export function parseFrequencyInfo(rawFreq: string): {
  label: string;
  ordersPerMonth: number | null;
  deliveriesPerWeek: number;
} {
  const clean = rawFreq.trim();
  if (!clean) {
    return { label: '', ordersPerMonth: null, deliveriesPerWeek: 1 };
  }
  const lower = normalizeEntityKey(clean);

  const timesWeekMatch = lower.match(/(\d+(?:[.,]\d+)?)\s*(?:x|veces)?\s*(?:por\s*)?sem/);
  if (timesWeekMatch) {
    const perWeek = Number(timesWeekMatch[1].replace(',', '.'));
    if (Number.isFinite(perWeek) && perWeek > 0) {
      return {
        label: clean,
        ordersPerMonth: round2(perWeek * 4),
        deliveriesPerWeek: perWeek,
      };
    }
  }

  if (lower.includes('semanal')) {
    return { label: clean, ordersPerMonth: 4, deliveriesPerWeek: 1 };
  }
  if (lower.includes('quincenal') || lower.includes('cada 15')) {
    return { label: clean, ordersPerMonth: 2, deliveriesPerWeek: 0.5 };
  }
  if (lower.includes('mensual')) {
    return { label: clean, ordersPerMonth: 1, deliveriesPerWeek: 0.25 };
  }
  if (lower.includes('diari')) {
    return { label: clean, ordersPerMonth: 26, deliveriesPerWeek: 6 };
  }

  const timesMonthMatch = lower.match(/(\d+(?:[.,]\d+)?)\s*(?:x|veces)?\s*(?:por\s*)?mes/);
  if (timesMonthMatch) {
    const perMonth = Number(timesMonthMatch[1].replace(',', '.'));
    if (Number.isFinite(perMonth) && perMonth > 0) {
      return {
        label: clean,
        ordersPerMonth: round2(perMonth),
        deliveriesPerWeek: round2(perMonth / 4),
      };
    }
  }

  return { label: clean, ordersPerMonth: null, deliveriesPerWeek: 1 };
}

export function parseOrderQuantityAndUnit(
  rawQty: string,
  rawUnitFallback?: string,
  rawFormat?: string,
): {
  qtyPerOrder: number | null;
  unit: SupplierCatalogItem['unit'];
  orderQtyLabel: string;
} {
  const cleanQty = rawQty.trim();
  const cleanFormat = (rawFormat || '').trim();
  const combinedSource = cleanQty || cleanFormat;

  const metroMatch = cleanQty.match(/^(\d+(?:[.,]\d+)?)\s*(?:metros?|m)\b/i);
  if (metroMatch) {
    return {
      qtyPerOrder: 1,
      unit: 'ud',
      orderQtyLabel: cleanQty,
    };
  }

  const qtyMatch = cleanQty.match(/^(\d+(?:[.,]\d+)?)\s*([a-zA-Z]+)?/);
  if (qtyMatch) {
    const num = Number(qtyMatch[1].replace(',', '.'));
    const unitToken = qtyMatch[2] || rawUnitFallback || '';
    const unit = unitToken
      ? normalizeCatalogUnit(unitToken)
      : inferUnitFromText(combinedSource);
    return {
      qtyPerOrder: Number.isFinite(num) ? num : null,
      unit,
      orderQtyLabel: cleanQty,
    };
  }

  const pureNum = parseNumeric(cleanQty);
  return {
    qtyPerOrder: pureNum,
    unit: rawUnitFallback ? normalizeCatalogUnit(rawUnitFallback) : inferUnitFromText(combinedSource),
    orderQtyLabel: cleanQty,
  };
}

function inferUnitFromText(text: string): SupplierCatalogItem['unit'] {
  const lower = text.toLowerCase();
  if (/\b\d+(?:[.,]\d+)?\s*(?:ud|uds|unidad|unidades|lata|latas|bote|botes|rollo)\b/.test(lower)) {
    return 'ud';
  }
  if (/\b(?:caja\s*\d+\s*latas|bote|pack|uds)\b/.test(lower)) {
    return 'ud';
  }
  if (/\b\d+(?:[.,]\d+)?\s*ml\b/.test(lower)) return 'ml';
  if (/\b\d+(?:[.,]\d+)?\s*(?:l|lt|litro|litros)\b/.test(lower)) return 'L';
  if (/\b\d+(?:[.,]\d+)?\s*(?:gr|g|gramos)\b/.test(lower)) return 'g';
  return 'kg';
}

export interface RawMultiSupplierRow {
  supplierName: string;
  category?: string;
  itemName: string;
  purchaseFormat?: string;
  formatPrice: number;
  qtyRaw?: string;
  unitRaw?: string;
  vatRate?: number | null;
  deliveryFrequency?: string;
}

export interface ClassifiedSupplierGroup {
  key: string;
  supplierName: string;
  categories: string[];
  frequencies: string[];
  ordersPerMonth: number | null;
  deliveryFrequency: string;
  estimatedOrderTotal: number;
  estimatedMonthlyTotal: number;
  items: Array<{
    itemName: string;
    categoryLabel?: string;
    purchaseFormat?: string;
    formatPrice: number;
    unit: SupplierCatalogItem['unit'];
    unitCostNet: number;
    qtyPerOrder: number | null;
    orderQtyLabel?: string;
    vatRate: number;
    deliveryFrequencyLabel?: string;
    ordersPerMonth: number | null;
  }>;
}

export function groupRowsByUniqueSupplier(rows: RawMultiSupplierRow[]): ClassifiedSupplierGroup[] {
  const groups = new Map<string, ClassifiedSupplierGroup>();

  for (const row of rows) {
    const supName = row.supplierName.trim();
    const itemName = row.itemName.trim();
    if (!supName || !itemName || !Number.isFinite(row.formatPrice) || row.formatPrice < 0) continue;

    const supKey = normalizeEntityKey(supName);
    let group = groups.get(supKey);
    if (!group) {
      group = {
        key: supKey,
        supplierName: supName,
        categories: [],
        frequencies: [],
        ordersPerMonth: null,
        deliveryFrequency: '',
        estimatedOrderTotal: 0,
        estimatedMonthlyTotal: 0,
        items: [],
      };
      groups.set(supKey, group);
    }

    const cat = row.category?.trim();
    if (cat && !group.categories.some((c) => normalizeEntityKey(c) === normalizeEntityKey(cat))) {
      group.categories.push(cat);
    }

    const freqInfo = parseFrequencyInfo(row.deliveryFrequency || '');
    if (
      freqInfo.label &&
      !group.frequencies.some((f) => normalizeEntityKey(f) === normalizeEntityKey(freqInfo.label))
    ) {
      group.frequencies.push(freqInfo.label);
    }

    const parsedQty = parseOrderQuantityAndUnit(
      row.qtyRaw || '',
      row.unitRaw,
      row.purchaseFormat,
    );

    const qtyForUnitCost =
      parsedQty.qtyPerOrder !== null && parsedQty.qtyPerOrder > 0 ? parsedQty.qtyPerOrder : 1;
    const unitCostNet = round2(row.formatPrice / qtyForUnitCost);
    const vatRate =
      typeof row.vatRate === 'number' && Number.isFinite(row.vatRate)
        ? row.vatRate
        : cat && normalizeEntityKey(cat).includes('bebida')
        ? 21
        : 10;

    // Deduplicate items inside the same supplier by normalized itemName
    const itemKey = normalizeEntityKey(itemName);
    const existingItemIdx = group.items.findIndex((i) => normalizeEntityKey(i.itemName) === itemKey);
    const nextItem = {
      itemName,
      categoryLabel: cat || undefined,
      purchaseFormat: row.purchaseFormat?.trim() || undefined,
      formatPrice: round2(row.formatPrice),
      unit: parsedQty.unit,
      unitCostNet,
      qtyPerOrder: parsedQty.qtyPerOrder,
      orderQtyLabel: parsedQty.orderQtyLabel || undefined,
      vatRate,
      deliveryFrequencyLabel: freqInfo.label || undefined,
      ordersPerMonth: freqInfo.ordersPerMonth,
    };

    if (existingItemIdx >= 0) {
      group.items[existingItemIdx] = nextItem;
    } else {
      group.items.push(nextItem);
    }
  }

  for (const group of groups.values()) {
    const orderFreqs = group.items
      .map((i) => i.ordersPerMonth)
      .filter((v): v is number => v !== null && v > 0);
    group.ordersPerMonth = orderFreqs.length > 0 ? Math.max(...orderFreqs) : null;
    group.deliveryFrequency = group.frequencies.join(' · ') || 'Según pedido';
    group.estimatedOrderTotal = round2(group.items.reduce((s, it) => s + it.formatPrice, 0));
    group.estimatedMonthlyTotal = round2(
      group.items.reduce(
        (s, it) => s + it.formatPrice * (it.ordersPerMonth ?? group.ordersPerMonth ?? 0),
        0,
      ),
    );
  }

  return Array.from(groups.values());
}

export function mergeClassifiedSuppliersIntoDb(
  prev: GuayMimaiDatabase,
  groups: ClassifiedSupplierGroup[],
  sourceFilename: string,
  docId?: string,
): {
  nextDb: GuayMimaiDatabase;
  suppliersCreated: number;
  suppliersUpdated: number;
  totalItemsApplied: number;
} {
  // First deduplicate existing suppliers just in case any duplicate already existed
  const dedupedSuppliers: Supplier[] = [];
  const seenSupKeys = new Map<string, number>();

  for (const existing of prev.suppliers) {
    const key = normalizeEntityKey(existing.name);
    const prevIdx = seenSupKeys.get(key);
    if (prevIdx === undefined) {
      seenSupKeys.set(key, dedupedSuppliers.length);
      dedupedSuppliers.push({
        ...existing,
        categories: [...existing.categories],
        productsSupplied: [...existing.productsSupplied],
        catalogItems: [...(existing.catalogItems ?? [])],
      });
    } else {
      // Merge duplicate into first occurrence
      const target = dedupedSuppliers[prevIdx];
      const mergedCats = new Set([...target.categories, ...existing.categories]);
      const mergedSupplied = new Set([...target.productsSupplied, ...existing.productsSupplied]);
      const mergedCatalog = [...(target.catalogItems ?? [])];
      for (const ci of existing.catalogItems ?? []) {
        if (!mergedCatalog.some((c) => normalizeEntityKey(c.itemName) === normalizeEntityKey(ci.itemName))) {
          mergedCatalog.push(ci);
        }
      }
      dedupedSuppliers[prevIdx] = {
        ...target,
        categories: Array.from(mergedCats),
        productsSupplied: Array.from(mergedSupplied),
        catalogItems: mergedCatalog,
      };
    }
  }

  const nextProducts: Product[] = [...prev.products];
  const nowIso = new Date().toISOString();
  const baseStamp = Date.now();
  let suppliersCreated = 0;
  let suppliersUpdated = 0;
  let totalItemsApplied = 0;

  groups.forEach((group, gIdx) => {
    const supKey = normalizeEntityKey(group.supplierName);
    let supIdx = dedupedSuppliers.findIndex((s) => normalizeEntityKey(s.name) === supKey);
    let targetSup: Supplier;

    if (supIdx >= 0) {
      suppliersUpdated += 1;
      targetSup = { ...dedupedSuppliers[supIdx] };
    } else {
      suppliersCreated += 1;
      targetSup = {
        id: `sup-xls-${baseStamp}-${gIdx}`,
        name: group.supplierName,
        cifNif: '',
        contactPerson: '',
        phone: '',
        email: '',
        address: '',
        categories: [...group.categories],
        productsSupplied: [],
        paymentTerms: '30 días',
        deliveryFrequency: group.deliveryFrequency,
        deliveryDaysOfWeek: [],
        ordersPerMonth: group.ordersPerMonth,
        estimatedOrderSubtotal: group.estimatedOrderTotal,
        leadTimeDays: 2,
        minimumOrder: 0,
        deliveryCost: 0,
        discountRate: 0,
        contractConditions: `Importado y clasificado desde ${sourceFilename}`,
        notes: `Tarifario clasificado automáticamente (${group.items.length} artículos) desde ${sourceFilename}`,
        catalogItems: [],
        manualScores: {
          priceCompetitiveness: null,
          deliveryReliability: null,
          productQuality: null,
          service: null,
          paymentConditions: null,
        },
        incidents: [],
        createdAt: nowIso,
      };
      dedupedSuppliers.push(targetSup);
      supIdx = dedupedSuppliers.length - 1;
    }

    // Merge categories without duplicates
    const catList = [...targetSup.categories];
    for (const c of group.categories) {
      if (!catList.some((ec) => normalizeEntityKey(ec) === normalizeEntityKey(c))) {
        catList.push(c);
      }
    }

    const existingCatalog = [...(targetSup.catalogItems ?? [])];
    const suppliedList = [...targetSup.productsSupplied];

    group.items.forEach((it, itemIdx) => {
      totalItemsApplied += 1;
      const itemKey = normalizeEntityKey(it.itemName);

      if (!suppliedList.some((p) => normalizeEntityKey(p) === itemKey)) {
        suppliedList.push(it.itemName);
      }

      const prodIdx = nextProducts.findIndex((p) => normalizeEntityKey(p.name) === itemKey);
      let linkedProdId: string;
      const itemFreqWeekly =
        it.ordersPerMonth && it.ordersPerMonth > 0 ? round2(it.ordersPerMonth / 4) : 1;

      if (prodIdx >= 0) {
        linkedProdId = nextProducts[prodIdx].id;
        nextProducts[prodIdx] = {
          ...nextProducts[prodIdx],
          category: it.categoryLabel || nextProducts[prodIdx].category,
          family: it.categoryLabel || nextProducts[prodIdx].family,
          subfamily: targetSup.name,
          baseUnit: it.unit,
          deliveriesPerWeek: itemFreqWeekly,
          primarySupplierId: targetSup.id,
          manualReferencePrice: it.unitCostNet,
          manualPriceNote: `Tarifa ${targetSup.name} (${it.purchaseFormat || formatPriceNote(it.formatPrice)})`,
        };
      } else {
        linkedProdId = `prod-xls-${baseStamp}-${gIdx}-${itemIdx}`;
        const minQty = it.qtyPerOrder ?? 1;
        nextProducts.push({
          id: linkedProdId,
          code: `PRV-${String(nextProducts.length + 1).padStart(3, '0')}`,
          name: it.itemName,
          family: it.categoryLabel || catList[0] || 'Materia Prima',
          subfamily: targetSup.name,
          category: it.categoryLabel || catList[0] || 'General',
          baseUnit: it.unit,
          currentStock: 0,
          minStock: round2(minQty),
          maxStock: round2(minQty * 3),
          safetyStock: round2(minQty * 0.5),
          leadTimeDays: targetSup.leadTimeDays ?? 2,
          deliveriesPerWeek: itemFreqWeekly,
          storageLocation: 'Almacén',
          primarySupplierId: targetSup.id,
          manualReferencePrice: it.unitCostNet,
          manualPriceNote: `Tarifa ${targetSup.name} (${it.purchaseFormat || formatPriceNote(it.formatPrice)})`,
          createdAt: nowIso,
        });
      }

      const notesParts = [
        it.purchaseFormat ? `Formato: ${it.purchaseFormat}` : null,
        it.orderQtyLabel ? `Pedido: ${it.orderQtyLabel}` : null,
        it.deliveryFrequencyLabel ? `Frec.: ${it.deliveryFrequencyLabel}` : null,
      ].filter(Boolean);

      const catIdx = existingCatalog.findIndex((c) => normalizeEntityKey(c.itemName) === itemKey);
      const nextCatalogItem: SupplierCatalogItem = {
        id: catIdx >= 0 ? existingCatalog[catIdx].id : `cat-xls-${baseStamp}-${gIdx}-${itemIdx}`,
        productId: linkedProdId,
        itemName: it.itemName,
        unit: it.unit,
        unitCostNet: it.unitCostNet,
        vatRate: it.vatRate,
        qtyPerOrder: it.qtyPerOrder,
        categoryLabel: it.categoryLabel,
        purchaseFormat: it.purchaseFormat,
        formatPrice: it.formatPrice,
        orderQtyLabel: it.orderQtyLabel,
        deliveryFrequencyLabel: it.deliveryFrequencyLabel,
        ordersPerMonth: it.ordersPerMonth,
        notes: notesParts.join(' · ') || `Desde ${sourceFilename}`,
      };

      if (catIdx >= 0) {
        existingCatalog[catIdx] = nextCatalogItem;
      } else {
        existingCatalog.push(nextCatalogItem);
      }
    });

    dedupedSuppliers[supIdx] = {
      ...targetSup,
      categories: catList,
      productsSupplied: suppliedList,
      deliveryFrequency: group.deliveryFrequency || targetSup.deliveryFrequency,
      ordersPerMonth: group.ordersPerMonth ?? targetSup.ordersPerMonth ?? null,
      estimatedOrderSubtotal: group.estimatedOrderTotal,
      catalogItems: existingCatalog,
    };
  });

  const nextSupplierDocs = (prev.supplierDocuments ?? []).map((d) =>
    docId && d.id === docId
      ? {
          ...d,
          supplierName: `${groups.length} proveedores clasificados`,
          appliedItemsCount: totalItemsApplied,
        }
      : d,
  );

  return {
    nextDb: {
      ...prev,
      suppliers: dedupedSuppliers,
      products: nextProducts,
      supplierDocuments: nextSupplierDocs,
    },
    suppliersCreated,
    suppliersUpdated,
    totalItemsApplied,
  };
}

function formatPriceNote(val: number): string {
  return `${val.toFixed(2)} €`;
}
