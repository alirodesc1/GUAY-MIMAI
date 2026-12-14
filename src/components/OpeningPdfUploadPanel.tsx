import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Download,
  Eye,
  FileText,
  FileUp,
  RefreshCw,
  Sparkles,
  Trash2,
  TrendingUp,
} from 'lucide-react';
import {
  ExpenseRecord,
  FinancialConfig,
  GuayMimaiDatabase,
  NavSectionId,
  OpeningExpenseDocument,
} from '../types/fb';
import {
  ComputedRecipeMetrics,
  FinancialSummary,
  computeProductPriceMetrics,
  computeScenarioProjection,
  formatEUR,
  formatPct,
  round2,
} from '../engine/calculations';
import { buildThreeSalesScenarios } from '../utils/scenarioBuilder';

interface ExtractedExpenseDraft {
  id: string;
  description: string;
  amount: number;
  costType: 'fixed' | 'variable' | 'startup';
  category: ExpenseRecord['category'];
  vatIncluded: boolean;
  vatRate: number;
}

const FIXED_CATEGORY_TO_BUDGET_KEY: Record<
  string,
  keyof FinancialConfig['monthlyBudgetFixed']
> = {
  rent: 'rent',
  personnel: 'personnel',
  utilities: 'utilities',
  insurance: 'insurance',
  software: 'software',
  marketing: 'marketing',
  maintenance: 'maintenance',
  other_operating: 'otherOperating',
};

const STARTUP_CATEGORY_TO_INV_KEY: Record<
  string,
  keyof FinancialConfig['initialInvestmentBreakdown']
> = {
  business_transfer: 'businessTransfer',
  equipment: 'equipment',
  furniture: 'furniture',
  renovation: 'renovation',
  licenses: 'licenses',
  initial_inventory: 'initialInventory',
  deposit_legal: 'otherStartup',
  other_startup: 'otherStartup',
};

const VALID_FIXED_CATEGORIES = new Set<ExpenseRecord['category']>([
  'rent',
  'personnel',
  'utilities',
  'insurance',
  'software',
  'marketing',
  'maintenance',
  'other_operating',
]);

const VALID_VARIABLE_CATEGORIES = new Set<ExpenseRecord['category']>([
  'packaging',
  'other_variable',
]);

const VALID_STARTUP_CATEGORIES = new Set<ExpenseRecord['category']>([
  'business_transfer',
  'equipment',
  'renovation',
  'furniture',
  'licenses',
  'initial_inventory',
  'deposit_legal',
  'other_startup',
]);

const EXPENSE_CATEGORY_LABELS: Record<string, string> = {
  rent: 'Alquiler local',
  personnel: 'Personal / Nóminas y SS',
  utilities: 'Suministros (luz, agua, gas, internet)',
  insurance: 'Seguros (RC y local)',
  software: 'Software / TPV / Gestión',
  marketing: 'Marketing',
  maintenance: 'Mantenimiento',
  other_operating: 'Otros fijos operativos',
  packaging: 'Packaging / Takeaway (variable)',
  other_variable: 'Otros costes variables',
  business_transfer: 'Traspaso del local',
  equipment: 'Maquinaria, equipamiento y tecnología',
  renovation: 'Obra, reforma e iluminación',
  furniture: 'Mobiliario y mostrador',
  licenses: 'Licencias, cambio de actividad y sociedad',
  initial_inventory: 'Stock inicial apertura',
  deposit_legal: 'Fianzas, notaría y gestoría',
  other_startup: 'Otros gastos de apertura',
};

function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      const commaIdx = result.indexOf(',');
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(new Error('No se pudo leer el archivo seleccionado.'));
    reader.readAsDataURL(file);
  });
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function normalizeExtractedExpense(
  raw: {
    description?: string;
    amount?: number;
    costType?: string;
    category?: string;
    vatIncluded?: boolean;
    vatRate?: number;
  },
  idx: number,
): ExtractedExpenseDraft | null {
  const desc = (raw.description || '').trim();
  const amt = typeof raw.amount === 'number' && Number.isFinite(raw.amount) ? round2(raw.amount) : 0;
  if (!desc || !(amt > 0)) return null;

  const rawType = (raw.costType || '').toLowerCase().trim();
  const rawCat = (raw.category || '').trim() as ExpenseRecord['category'];

  let costType: 'fixed' | 'variable' | 'startup' = 'fixed';
  if (rawType === 'variable' || VALID_VARIABLE_CATEGORIES.has(rawCat)) {
    costType = 'variable';
  } else if (rawType === 'startup' || VALID_STARTUP_CATEGORIES.has(rawCat)) {
    costType = 'startup';
  }

  let category: ExpenseRecord['category'];
  if (costType === 'startup') {
    category = VALID_STARTUP_CATEGORIES.has(rawCat) ? rawCat : 'other_startup';
  } else if (costType === 'variable') {
    category = VALID_VARIABLE_CATEGORIES.has(rawCat) ? rawCat : 'packaging';
  } else {
    category = VALID_FIXED_CATEGORIES.has(rawCat) ? rawCat : 'other_operating';
  }

  return {
    id: `draft-${Date.now()}-${idx}`,
    description: desc,
    amount: amt,
    costType,
    category,
    vatIncluded: Boolean(raw.vatIncluded),
    vatRate:
      typeof raw.vatRate === 'number' && Number.isFinite(raw.vatRate) ? raw.vatRate : 21,
  };
}

function getNetAmount(amount: number, vatIncluded: boolean, vatRate: number): number {
  if (!vatIncluded || vatRate <= 0) return round2(amount);
  return round2(amount / (1 + vatRate / 100));
}

export function OpeningPdfUploadPanel({
  db,
  recipeMetrics,
  financials,
  onUpdateDb,
  onNavigate,
}: {
  db: GuayMimaiDatabase;
  recipeMetrics: Record<string, ComputedRecipeMetrics>;
  financials: FinancialSummary;
  onUpdateDb: (updater: (prev: GuayMimaiDatabase) => GuayMimaiDatabase) => void;
  onNavigate?: (section: NavSectionId) => void;
}) {
  const [docNote, setDocNote] = useState('');
  const [isDragging, setIsDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [extractingId, setExtractingId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState('');
  const [statusMsg, setStatusMsg] = useState('');
  const [viewerDocId, setViewerDocId] = useState<string | null>(null);
  const [draftPreview, setDraftPreview] = useState<{
    docId: string;
    filename: string;
    summaryNotes?: string;
    items: ExtractedExpenseDraft[];
  } | null>(null);

  const docs = db.openingDocuments ?? [];
  const docsRef = useRef(docs);
  docsRef.current = docs;
  const syncedDiskRef = useRef(false);

  const priceMetrics = useMemo(
    () => computeProductPriceMetrics(db.products, db.purchases),
    [db.products, db.purchases],
  );

  useEffect(() => {
    if (syncedDiskRef.current) return;
    let active = true;
    const timer = window.setTimeout(() => {
      fetch('/api/opening-docs/list')
        .then((res) => (res.ok ? res.json() : null))
        .then(
          (
            data: {
              files?: Array<{
                storedFilename: string;
                filename: string;
                mimeType: string;
                sizeBytes: number;
                uploadedAt: string;
              }>;
            } | null,
          ) => {
            if (!active || !data?.files?.length) return;
            syncedDiskRef.current = true;
            const current = docsRef.current;
            const missing = data.files.filter(
              (f) => !current.some((d) => d.storedFilename === f.storedFilename),
            );
            if (missing.length > 0) {
              const toAdd: OpeningExpenseDocument[] = missing.map((f) => ({
                id: `odoc-disk-${f.storedFilename.slice(0, 18)}`,
                filename: f.filename,
                storedFilename: f.storedFilename,
                mimeType: f.mimeType,
                sizeBytes: f.sizeBytes,
                uploadedAt: f.uploadedAt,
              }));
              onUpdateDb((prev) => {
                const existing = prev.openingDocuments ?? [];
                const uniqueNew = toAdd.filter(
                  (a) => !existing.some((d) => d.storedFilename === a.storedFilename),
                );
                if (uniqueNew.length === 0) return prev;
                return { ...prev, openingDocuments: [...uniqueNew, ...existing] };
              });
            }
          },
        )
        .catch(() => {
          // Ignore offline
        });
    }, 300);

    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [onUpdateDb]);

  const applyExtractedAndBuildScenarios = (
    items: ExtractedExpenseDraft[],
    docId: string,
    filename: string,
  ) => {
    const valid = items.filter((it) => it.description.trim() && it.amount > 0);
    if (valid.length === 0) {
      setErrorMsg(`No hay partidas válidas con importe mayor que 0 para aplicar desde "${filename}".`);
      return;
    }

    const fixedLines = valid.filter((it) => it.costType === 'fixed');
    const variableLines = valid.filter((it) => it.costType === 'variable');
    const startupLines = valid.filter((it) => it.costType === 'startup');
    const today = new Date().toISOString().slice(0, 10);
    const nowIso = new Date().toISOString();

    const fixedBuckets: Record<keyof FinancialConfig['monthlyBudgetFixed'], number> = {
      rent: 0,
      personnel: 0,
      utilities: 0,
      insurance: 0,
      software: 0,
      marketing: 0,
      maintenance: 0,
      otherOperating: 0,
    };

    const newFixedRecords: ExpenseRecord[] = fixedLines.map((it, idx) => {
      const bucketKey = FIXED_CATEGORY_TO_BUDGET_KEY[it.category] ?? 'otherOperating';
      const net = getNetAmount(it.amount, it.vatIncluded, it.vatRate);
      fixedBuckets[bucketKey] = round2(fixedBuckets[bucketKey] + net);
      return {
        id: `exp-opdf-fix-${Date.now()}-${idx}`,
        date: today,
        category: it.category,
        costType: 'fixed',
        description: `${it.description.trim()} (${filename})`,
        amount: round2(it.amount),
        vatIncluded: it.vatIncluded,
        vatRate: it.vatRate,
        recurringMonthly: true,
        syncedToBudget: true,
      };
    });

    let varPackagingSum = 0;
    let varOtherSum = 0;
    const newVariableRecords: ExpenseRecord[] = variableLines.map((it, idx) => {
      const net = getNetAmount(it.amount, it.vatIncluded, it.vatRate);
      if (it.category === 'packaging') varPackagingSum = round2(varPackagingSum + net);
      else varOtherSum = round2(varOtherSum + net);
      return {
        id: `exp-opdf-var-${Date.now()}-${idx}`,
        date: today,
        category: it.category,
        costType: 'variable',
        description: `${it.description.trim()} (${filename})`,
        amount: round2(it.amount),
        vatIncluded: it.vatIncluded,
        vatRate: it.vatRate,
        recurringMonthly: true,
        syncedToBudget: true,
      };
    });

    const invBuckets: Record<
      Exclude<keyof FinancialConfig['initialInvestmentBreakdown'], 'totalReference'>,
      number
    > = {
      businessTransfer: 0,
      equipment: 0,
      furniture: 0,
      renovation: 0,
      licenses: 0,
      initialInventory: 0,
      otherStartup: 0,
    };

    const newStartupRecords: ExpenseRecord[] = startupLines.map((it, idx) => {
      const invKey = STARTUP_CATEGORY_TO_INV_KEY[it.category] ?? 'otherStartup';
      const net = getNetAmount(it.amount, it.vatIncluded, it.vatRate);
      if (invKey !== 'totalReference') {
        invBuckets[invKey] = round2(invBuckets[invKey] + net);
      }
      return {
        id: `exp-opdf-cap-${Date.now()}-${idx}`,
        date: today,
        category: it.category,
        costType: 'startup',
        description: `${it.description.trim()} (${filename})`,
        amount: round2(it.amount),
        vatIncluded: it.vatIncluded,
        vatRate: it.vatRate,
        recurringMonthly: false,
        syncedToBudget: true,
      };
    });

    const fixedPdfTotal = round2(
      Object.values(fixedBuckets).reduce((sum, val) => sum + val, 0),
    );
    const startupPdfNetTotal = round2(
      Object.values(invBuckets).reduce((sum, val) => sum + val, 0),
    );
    const pdfGrandTotal = round2(fixedPdfTotal + varPackagingSum + varOtherSum + startupPdfNetTotal);

    onUpdateDb((prev) => {
      const nextRent =
        fixedBuckets.rent > 0
          ? fixedBuckets.rent
          : prev.financialConfig.monthlyBudgetFixed.rent;

      const preservedExpenses = prev.expenses.filter((e) => {
        if (e.id.startsWith('exp-opdf-')) return false;
        if (e.syncedToBudget) return false;
        if (fixedBuckets.rent > 0 && e.id === 'exp-rent-base') return false;
        return true;
      });

      const nextBudgetFixed: FinancialConfig['monthlyBudgetFixed'] = {
        rent: nextRent,
        personnel: fixedBuckets.personnel > 0 ? fixedBuckets.personnel : null,
        utilities: fixedBuckets.utilities > 0 ? fixedBuckets.utilities : null,
        insurance: fixedBuckets.insurance > 0 ? fixedBuckets.insurance : null,
        software: fixedBuckets.software > 0 ? fixedBuckets.software : null,
        marketing: fixedBuckets.marketing > 0 ? fixedBuckets.marketing : null,
        maintenance: fixedBuckets.maintenance > 0 ? fixedBuckets.maintenance : null,
        otherOperating: fixedBuckets.otherOperating > 0 ? fixedBuckets.otherOperating : null,
      };

      const nextVarExtra: FinancialConfig['monthlyVariableExtra'] = {
        packaging: varPackagingSum > 0 ? varPackagingSum : null,
        otherVariable: varOtherSum > 0 ? varOtherSum : null,
      };

      const nextInv: FinancialConfig['initialInvestmentBreakdown'] =
        startupLines.length > 0
          ? {
              businessTransfer: invBuckets.businessTransfer,
              equipment: invBuckets.equipment > 0 ? invBuckets.equipment : null,
              furniture: invBuckets.furniture > 0 ? invBuckets.furniture : null,
              renovation: invBuckets.renovation > 0 ? invBuckets.renovation : null,
              licenses: invBuckets.licenses > 0 ? invBuckets.licenses : null,
              initialInventory: invBuckets.initialInventory > 0 ? invBuckets.initialInventory : null,
              otherStartup: invBuckets.otherStartup > 0 ? invBuckets.otherStartup : null,
              totalReference: pdfGrandTotal,
            }
          : prev.financialConfig.initialInvestmentBreakdown;

      const updatedExpenses = [
        ...newStartupRecords,
        ...newFixedRecords,
        ...newVariableRecords,
        ...preservedExpenses,
      ];

      const budgetFixedSum =
        (nextBudgetFixed.rent || 0) +
        (nextBudgetFixed.personnel || 0) +
        (nextBudgetFixed.utilities || 0) +
        (nextBudgetFixed.insurance || 0) +
        (nextBudgetFixed.software || 0) +
        (nextBudgetFixed.marketing || 0) +
        (nextBudgetFixed.maintenance || 0) +
        (nextBudgetFixed.otherOperating || 0);

      const extraManualFixed = updatedExpenses
        .filter((e) => e.costType === 'fixed' && e.id !== 'exp-rent-base' && !e.syncedToBudget)
        .reduce((s, e) => s + getNetAmount(e.amount, e.vatIncluded, e.vatRate), 0);

      const totalMonthlyFixed = round2(budgetFixedSum + extraManualFixed);

      const totalStartupFromLog = updatedExpenses
        .filter((e) => e.costType === 'startup' && !e.syncedToBudget)
        .reduce((s, e) => s + getNetAmount(e.amount, e.vatIncluded, e.vatRate), 0);

      const hasDetailedInv =
        nextInv.equipment !== null ||
        nextInv.furniture !== null ||
        nextInv.renovation !== null ||
        nextInv.licenses !== null ||
        nextInv.initialInventory !== null ||
        nextInv.otherStartup !== null ||
        totalStartupFromLog > 0;

      const totalInitialInvestment = hasDetailedInv
        ? round2(
            (nextInv.businessTransfer || 0) +
              (nextInv.equipment || 0) +
              (nextInv.furniture || 0) +
              (nextInv.renovation || 0) +
              (nextInv.licenses || 0) +
              (nextInv.initialInventory || 0) +
              (nextInv.otherStartup || 0) +
              totalStartupFromLog,
          )
        : nextInv.totalReference;

      const scenarios = buildThreeSalesScenarios({
        fixedCostsMonthly: totalMonthlyFixed,
        initialInvestmentTotal: totalInitialInvestment,
        operatingDaysPerMonth: prev.businessConfig.operatingDaysPerMonth,
        menuItems: prev.menuItems,
        recipeMetrics,
        existingScenarios: prev.forecastScenarios,
        sourceLabel: filename,
      });

      return {
        ...prev,
        businessConfig: {
          ...prev.businessConfig,
          monthlyRent: nextRent,
          businessTransfer:
            invBuckets.businessTransfer > 0
              ? invBuckets.businessTransfer
              : prev.businessConfig.businessTransfer,
          estimatedInitialInvestment: pdfGrandTotal > 0 ? pdfGrandTotal : prev.businessConfig.estimatedInitialInvestment,
        },
        financialConfig: {
          ...prev.financialConfig,
          monthlyBudgetFixed: nextBudgetFixed,
          monthlyVariableExtra: nextVarExtra,
          initialInvestmentBreakdown: nextInv,
        },
        expenses: updatedExpenses,
        forecastScenarios: scenarios,
        openingDocuments: (prev.openingDocuments ?? []).map((d) =>
          d.id === docId
            ? {
                ...d,
                appliedExpensesCount: valid.length,
                generatedScenariosAt: nowIso,
              }
            : d,
        ),
      };
    });

    setStatusMsg(
      `Aplicadas ${valid.length} partidas de "${filename}" (${formatEUR(fixedPdfTotal)}/mes fijos · ${formatEUR(varPackagingSum)}/mes packaging · ${formatEUR(startupPdfNetTotal)} CAPEX) y generados los 3 escenarios: Conservador, Realista y Optimista.`,
    );
  };

  const runExtractionForDoc = async (doc: OpeningExpenseDocument, autoApply: boolean) => {
    setErrorMsg('');
    setExtractingId(doc.id);
    try {
      const res = await fetch('/api/opening-docs/extract', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          storedFilename: doc.storedFilename,
          mimeType: doc.mimeType,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || 'No se pudo analizar el PDF de gastos con IA.');
      }

      const rawList = Array.isArray(data.expenses) ? data.expenses : [];
      const items = rawList
        .map((r: Record<string, unknown>, idx: number) => normalizeExtractedExpense(r, idx))
        .filter((x: ExtractedExpenseDraft | null): x is ExtractedExpenseDraft => Boolean(x));

      const summaryNotes =
        typeof data.summaryNotes === 'string' && data.summaryNotes.trim()
          ? data.summaryNotes.trim()
          : undefined;

      setDraftPreview({
        docId: doc.id,
        filename: doc.filename,
        summaryNotes,
        items,
      });

      if (items.length === 0) {
        setErrorMsg(
          `El documento "${doc.filename}" se guardó correctamente, pero no se detectaron líneas de gasto con importes en euros.`,
        );
        return;
      }

      if (autoApply) {
        applyExtractedAndBuildScenarios(items, doc.id, doc.filename);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Error analizando el PDF.');
    } finally {
      setExtractingId(null);
    }
  };

  const processOpeningFile = async (file: File) => {
    setErrorMsg('');
    setStatusMsg('');
    const lower = file.name.toLowerCase();
    const isPdf = file.type === 'application/pdf' || lower.endsWith('.pdf');
    const isImage =
      file.type.startsWith('image/') ||
      lower.endsWith('.png') ||
      lower.endsWith('.jpg') ||
      lower.endsWith('.jpeg') ||
      lower.endsWith('.webp');

    if (!isPdf && !isImage) {
      setErrorMsg('Suba un documento PDF (.pdf) o imagen (.png, .jpg, .webp) con los gastos fijos y de apertura.');
      return;
    }

    setUploading(true);
    try {
      const base64 = await readFileAsBase64(file);
      const fallbackMime = isPdf ? 'application/pdf' : file.type || 'image/png';

      const uploadRes = await fetch('/api/opening-docs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          filename: file.name,
          mimeType: file.type || fallbackMime,
          base64,
        }),
      });
      if (!uploadRes.ok) {
        const err = await uploadRes.json().catch(() => ({}));
        throw new Error(err.error || 'No se pudo guardar el PDF de gastos de apertura.');
      }

      const meta = (await uploadRes.json()) as {
        id: string;
        storedFilename: string;
        mimeType: string;
        sizeBytes: number;
        uploadedAt: string;
      };

      let extractedTextPreview: string | undefined;
      if (isPdf) {
        try {
          const pdfRes = await fetch('/api/parse-pdf', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ base64 }),
          });
          if (pdfRes.ok) {
            const pdfData = (await pdfRes.json()) as { text?: string };
            if (pdfData.text?.trim()) {
              extractedTextPreview = pdfData.text.slice(0, 5000);
            }
          }
        } catch {
          // Optional
        }
      }

      const newDoc: OpeningExpenseDocument = {
        id: meta.id,
        filename: file.name,
        storedFilename: meta.storedFilename,
        mimeType: meta.mimeType,
        sizeBytes: meta.sizeBytes,
        uploadedAt: meta.uploadedAt,
        notes: docNote.trim() || undefined,
        extractedTextPreview,
      };

      onUpdateDb((prev) => ({
        ...prev,
        openingDocuments: [newDoc, ...(prev.openingDocuments ?? [])],
      }));
      setDocNote('');
      setUploading(false);

      await runExtractionForDoc(newDoc, true);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Error subiendo el documento.');
      setUploading(false);
    }
  };

  const handleRecalculateFromCurrentCosts = () => {
    setErrorMsg('');
    const scenarios = buildThreeSalesScenarios({
      fixedCostsMonthly: financials.fixedCostsTotal,
      initialInvestmentTotal: financials.initialInvestmentTotal,
      operatingDaysPerMonth: db.businessConfig.operatingDaysPerMonth,
      menuItems: db.menuItems,
      recipeMetrics,
      existingScenarios: db.forecastScenarios,
      sourceLabel: 'Estructura actual de Gastos Fijos',
    });
    onUpdateDb((prev) => ({
      ...prev,
      forecastScenarios: scenarios,
    }));
    setStatusMsg(
      'Recalculados los 3 escenarios (Conservador, Realista y Optimista) con los costes fijos e inversión actual.',
    );
  };

  const handleDeleteDoc = async (doc: OpeningExpenseDocument) => {
    try {
      await fetch(`/api/opening-docs/${encodeURIComponent(doc.storedFilename)}`, {
        method: 'DELETE',
      });
    } catch {
      // Ignore
    }
    onUpdateDb((prev) => ({
      ...prev,
      openingDocuments: (prev.openingDocuments ?? []).filter((d) => d.id !== doc.id),
    }));
    if (viewerDocId === doc.id) setViewerDocId(null);
    if (draftPreview?.docId === doc.id) setDraftPreview(null);
  };

  const scenarioSummaries = useMemo(
    () =>
      db.forecastScenarios.map((sc) => ({
        scenario: sc,
        result: computeScenarioProjection(
          sc,
          db,
          recipeMetrics,
          priceMetrics,
          financials.fixedCostsTotal,
          financials.initialInvestmentTotal,
        ),
      })),
    [
      db,
      recipeMetrics,
      priceMetrics,
      financials.fixedCostsTotal,
      financials.initialInvestmentTotal,
    ],
  );

  const hasConfiguredScenarios = scenarioSummaries.some((s) => s.result.isConfigured);

  const draftFixedSum = useMemo(
    () =>
      round2(
        (draftPreview?.items ?? [])
          .filter((i) => i.costType === 'fixed')
          .reduce((s, i) => s + getNetAmount(i.amount, i.vatIncluded, i.vatRate), 0),
      ),
    [draftPreview],
  );

  const draftStartupSum = useMemo(
    () =>
      round2(
        (draftPreview?.items ?? [])
          .filter((i) => i.costType === 'startup')
          .reduce((s, i) => s + getNetAmount(i.amount, i.vatIncluded, i.vatRate), 0),
      ),
    [draftPreview],
  );

  return (
    <div className="rounded-lg border border-slate-200 bg-white p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-bold text-[#002D62] flex items-center gap-1.5">
            <FileUp className="h-4 w-4 text-[#CE1126]" />
            PDF de Gastos Fijos y Preapertura → 3 Escenarios de Ventas
          </h3>
          <p className="text-xs text-slate-600 mt-0.5">
            Suba su PDF con todos los gastos fijos mensuales y costes antes de abrir. La plataforma los extrae automáticamente y genera 3 escenarios de ventas calibrados (Conservador, Realista y Optimista).
          </p>
        </div>
        <span className="text-xs font-mono text-slate-500">
          {docs.length} {docs.length === 1 ? 'documento guardado' : 'documentos guardados'}
        </span>
      </div>

      {/* Upload / Dropzone */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setIsDragging(false);
          const file = e.dataTransfer.files?.[0];
          if (file) void processOpeningFile(file);
        }}
        className={`rounded-lg border-2 border-dashed p-3.5 transition-colors flex flex-wrap items-center justify-between gap-3 ${
          isDragging ? 'border-[#CE1126] bg-red-50/40' : 'border-slate-300 bg-slate-50/50'
        }`}
      >
        <div className="flex flex-wrap items-center gap-2.5 flex-1 min-w-[260px]">
          <input
            type="text"
            value={docNote}
            onChange={(e) => setDocNote(e.target.value)}
            placeholder="Nota opcional (ej: Presupuesto gastos fijos preapertura Madrid)"
            className="flex-1 min-w-[220px] rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs"
          />
          <label className="inline-flex items-center gap-1.5 cursor-pointer rounded-md bg-[#002D62] px-4 py-1.5 text-xs font-semibold text-white hover:bg-blue-900 shrink-0">
            <FileUp className="h-3.5 w-3.5" />
            <span>
              {uploading
                ? 'Subiendo PDF...'
                : extractingId
                ? 'Analizando gastos...'
                : 'Subir PDF de Gastos Fijos'}
            </span>
            <input
              type="file"
              disabled={uploading || Boolean(extractingId)}
              accept=".pdf,.png,.jpg,.jpeg,.webp,application/pdf,image/png,image/jpeg,image/webp"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) {
                  void processOpeningFile(file);
                  e.target.value = '';
                }
              }}
              className="hidden"
            />
          </label>
        </div>
        <span className="text-[11px] text-slate-500">
          Arrastre aquí un archivo .PDF (o imagen) con gastos fijos / apertura
        </span>
      </div>

      {errorMsg && (
        <div className="flex items-center gap-2 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {statusMsg && (
        <div className="flex items-center gap-2 rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{statusMsg}</span>
        </div>
      )}

      {/* Editable Draft Preview of Extracted PDF Expenses */}
      {draftPreview && draftPreview.items.length > 0 && (
        <div className="rounded-md border border-blue-200 bg-blue-50/40 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs font-bold text-[#002D62] flex items-center gap-1.5">
              <Sparkles className="h-4 w-4 text-[#CE1126]" />
              Partidas detectadas en &ldquo;{draftPreview.filename}&rdquo; ({draftPreview.items.length}{' '}
              líneas · Fijos: {formatEUR(draftFixedSum)}/mes · Apertura: {formatEUR(draftStartupSum)})
            </div>
            <button
              type="button"
              onClick={() => setDraftPreview(null)}
              className="text-xs text-slate-500 hover:text-slate-800"
            >
              Ocultar detalle
            </button>
          </div>

          {draftPreview.summaryNotes && (
            <p className="text-xs text-slate-600 bg-white rounded border border-slate-200 px-3 py-2">
              {draftPreview.summaryNotes}
            </p>
          )}

          <div className="overflow-x-auto rounded border border-slate-200 bg-white max-h-64 overflow-y-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-600 border-b border-slate-200 sticky top-0">
                <tr>
                  <th className="px-3 py-1.5 font-medium">Concepto</th>
                  <th className="px-3 py-1.5 font-medium">Tipo</th>
                  <th className="px-3 py-1.5 font-medium">Categoría</th>
                  <th className="px-3 py-1.5 font-medium text-right">Importe (€)</th>
                  <th className="px-3 py-1.5 font-medium text-center">IVA incl.</th>
                  <th className="px-3 py-1.5 font-medium text-right">Quitar</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {draftPreview.items.map((item) => (
                  <tr key={item.id}>
                    <td className="px-2.5 py-1.5">
                      <input
                        type="text"
                        value={item.description}
                        onChange={(e) =>
                          setDraftPreview((prev) =>
                            prev
                              ? {
                                  ...prev,
                                  items: prev.items.map((x) =>
                                    x.id === item.id ? { ...x, description: e.target.value } : x,
                                  ),
                                }
                              : null,
                          )
                        }
                        className="w-full rounded border border-slate-200 px-2 py-1 text-xs"
                      />
                    </td>
                    <td className="px-2.5 py-1.5">
                      <select
                        value={item.costType}
                        onChange={(e) => {
                          const nextType = e.target.value as 'fixed' | 'variable' | 'startup';
                          const nextCat: ExpenseRecord['category'] =
                            nextType === 'fixed'
                              ? 'other_operating'
                              : nextType === 'variable'
                              ? 'packaging'
                              : 'other_startup';
                          setDraftPreview((prev) =>
                            prev
                              ? {
                                  ...prev,
                                  items: prev.items.map((x) =>
                                    x.id === item.id
                                      ? { ...x, costType: nextType, category: nextCat }
                                      : x,
                                  ),
                                }
                              : null,
                          );
                        }}
                        className="rounded border border-slate-200 px-2 py-1 text-xs"
                      >
                        <option value="fixed">Fijo mensual</option>
                        <option value="variable">Variable mensual</option>
                        <option value="startup">Apertura (CAPEX)</option>
                      </select>
                    </td>
                    <td className="px-2.5 py-1.5">
                      <select
                        value={item.category}
                        onChange={(e) =>
                          setDraftPreview((prev) =>
                            prev
                              ? {
                                  ...prev,
                                  items: prev.items.map((x) =>
                                    x.id === item.id
                                      ? { ...x, category: e.target.value as ExpenseRecord['category'] }
                                      : x,
                                  ),
                                }
                              : null,
                          )
                        }
                        className="rounded border border-slate-200 px-2 py-1 text-xs"
                      >
                        {Array.from(
                          item.costType === 'fixed'
                            ? VALID_FIXED_CATEGORIES
                            : item.costType === 'variable'
                            ? VALID_VARIABLE_CATEGORIES
                            : VALID_STARTUP_CATEGORIES,
                        ).map((cat) => (
                          <option key={cat} value={cat}>
                            {EXPENSE_CATEGORY_LABELS[cat] ?? cat}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="px-2.5 py-1.5 text-right">
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        value={item.amount}
                        onChange={(e) =>
                          setDraftPreview((prev) =>
                            prev
                              ? {
                                  ...prev,
                                  items: prev.items.map((x) =>
                                    x.id === item.id
                                      ? { ...x, amount: Number(e.target.value) || 0 }
                                      : x,
                                  ),
                                }
                              : null,
                          )
                        }
                        className="w-24 rounded border border-slate-200 px-2 py-1 text-right font-mono text-xs"
                      />
                    </td>
                    <td className="px-2.5 py-1.5 text-center">
                      <input
                        type="checkbox"
                        checked={item.vatIncluded}
                        onChange={(e) =>
                          setDraftPreview((prev) =>
                            prev
                              ? {
                                  ...prev,
                                  items: prev.items.map((x) =>
                                    x.id === item.id ? { ...x, vatIncluded: e.target.checked } : x,
                                  ),
                                }
                              : null,
                          )
                        }
                      />
                    </td>
                    <td className="px-2.5 py-1.5 text-right">
                      <button
                        type="button"
                        onClick={() =>
                          setDraftPreview((prev) =>
                            prev
                              ? { ...prev, items: prev.items.filter((x) => x.id !== item.id) }
                              : null,
                          )
                        }
                        className="text-slate-400 hover:text-red-700"
                        title="Eliminar línea"
                      >
                        <Trash2 className="h-3.5 w-3.5 inline" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="flex flex-wrap justify-end gap-2">
            <button
              type="button"
              onClick={() =>
                applyExtractedAndBuildScenarios(
                  draftPreview.items,
                  draftPreview.docId,
                  draftPreview.filename,
                )
              }
              className="inline-flex items-center gap-1.5 rounded-md bg-[#CE1126] px-4 py-1.5 text-xs font-semibold text-white hover:bg-red-700"
            >
              <TrendingUp className="h-3.5 w-3.5" />
              Aplicar gastos del PDF y generar 3 escenarios (Conservador / Realista / Optimista)
            </button>
          </div>
        </div>
      )}

      {/* 3 Generated Sales Scenarios Summary Card */}
      <div className="rounded-md border border-slate-200 bg-slate-50/70 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h4 className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
              <TrendingUp className="h-4 w-4 text-[#002D62]" />
              3 Escenarios de Ventas Calibrados sobre Costes Fijos ({formatEUR(financials.fixedCostsTotal)}/mes) e Inversión ({formatEUR(financials.initialInvestmentTotal)})
            </h4>
            <p className="text-[11px] text-slate-600 mt-0.5">
              Calculados automáticamente con los precios y escandallos reales de la carta GUAY MIMAI para cubrir punto de equilibrio y retorno de inversión.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleRecalculateFromCurrentCosts}
              className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Recalcular 3 escenarios
            </button>
            {onNavigate && (
              <button
                type="button"
                onClick={() => onNavigate('forecasting')}
                className="inline-flex items-center gap-1 rounded bg-[#002D62] px-3 py-1 text-xs font-semibold text-white hover:bg-blue-900"
              >
                Abrir simulador en Previsión de Ventas
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>

        {!hasConfiguredScenarios ? (
          <div className="rounded border border-dashed border-slate-300 bg-white px-4 py-4 text-xs text-slate-600 text-center">
            Suba su PDF de gastos fijos arriba o pulse <strong>&ldquo;Recalcular 3 escenarios&rdquo;</strong> para generar los escenarios Conservador, Realista y Optimista.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {scenarioSummaries.map(({ scenario, result }) => {
              const badgeClass =
                scenario.id === 'conservative'
                  ? 'border-amber-200 bg-amber-50/50'
                  : scenario.id === 'optimistic'
                  ? 'border-emerald-200 bg-emerald-50/50'
                  : 'border-blue-200 bg-blue-50/50';
              const titleColor =
                scenario.id === 'conservative'
                  ? 'text-amber-900'
                  : scenario.id === 'optimistic'
                  ? 'text-emerald-900'
                  : 'text-[#002D62]';

              return (
                <div
                  key={scenario.id}
                  className={`rounded-md border p-3.5 bg-white space-y-2 ${badgeClass}`}
                >
                  <div className="flex items-center justify-between">
                    <span className={`text-sm font-bold ${titleColor}`}>
                      Escenario {scenario.label}
                    </span>
                    <span className="text-[11px] font-mono text-slate-500">
                      {scenario.operatingDaysPerMonth}d/mes
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-xs">
                    <div>
                      <span className="text-slate-500 block text-[11px]">Clientes / día</span>
                      <strong className="font-mono text-slate-900">
                        {scenario.customersPerDay ?? '—'} ({result.dailyTransactions ?? '—'} aj.)
                      </strong>
                    </div>
                    <div>
                      <span className="text-slate-500 block text-[11px]">Ticket medio</span>
                      <strong className="font-mono text-slate-900">
                        {formatEUR(scenario.averageTicket)}
                      </strong>
                    </div>
                    <div>
                      <span className="text-slate-500 block text-[11px]">Ventas / mes</span>
                      <strong className="font-mono text-[#002D62]">
                        {formatEUR(result.monthlyRevenue)}
                      </strong>
                    </div>
                    <div>
                      <span className="text-slate-500 block text-[11px]">Food Cost est.</span>
                      <strong className="font-mono text-slate-900">
                        {formatPct(result.effectiveFoodCostPct)}
                      </strong>
                    </div>
                    <div>
                      <span className="text-slate-500 block text-[11px]">EBITDA / mes</span>
                      <strong
                        className={`font-mono ${
                          (result.monthlyEbitda ?? 0) >= 0 ? 'text-emerald-700' : 'text-[#CE1126]'
                        }`}
                      >
                        {formatEUR(result.monthlyEbitda)}
                      </strong>
                    </div>
                    <div>
                      <span className="text-slate-500 block text-[11px]">Equilibrio / Payback</span>
                      <strong className="font-mono text-slate-900">
                        {result.breakEvenCustomersPerDay ?? '—'} cli/d ·{' '}
                        {result.paybackMonths ? `${result.paybackMonths}m` : '—'}
                      </strong>
                    </div>
                  </div>
                  {scenario.assumptionsNote && (
                    <p className="text-[11px] text-slate-600 border-t border-slate-200/70 pt-1.5 leading-snug">
                      {scenario.assumptionsNote}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Saved Opening PDF Documents List */}
      {docs.length > 0 && (
        <div className="rounded-md border border-slate-200 divide-y divide-slate-100">
          {docs.map((doc) => {
            const isViewerOpen = viewerDocId === doc.id;
            const isPdf =
              doc.mimeType === 'application/pdf' || doc.filename.toLowerCase().endsWith('.pdf');
            return (
              <div key={doc.id} className="p-3 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <FileText className="h-4 w-4 text-[#CE1126] shrink-0" />
                    <div className="min-w-0">
                      <div className="font-semibold text-slate-900 truncate">{doc.filename}</div>
                      <div className="text-[11px] text-slate-500 flex flex-wrap items-center gap-2">
                        <span className="font-mono">
                          {doc.uploadedAt.slice(0, 16).replace('T', ' ')}
                        </span>
                        <span>· {formatBytes(doc.sizeBytes)}</span>
                        {doc.notes && <span>· {doc.notes}</span>}
                        {doc.appliedExpensesCount !== undefined && doc.appliedExpensesCount > 0 && (
                          <span className="text-emerald-700 font-medium">
                            · {doc.appliedExpensesCount} partidas aplicadas
                          </span>
                        )}
                        {doc.generatedScenariosAt && (
                          <span className="text-[#002D62] font-medium">
                            · 3 escenarios generados
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={extractingId === doc.id}
                      onClick={() => void runExtractionForDoc(doc, true)}
                      className="inline-flex items-center gap-1 rounded bg-[#CE1126] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-red-700 disabled:opacity-50"
                    >
                      <Sparkles className="h-3.5 w-3.5" />
                      {extractingId === doc.id
                        ? 'Analizando...'
                        : 'Analizar PDF y generar 3 escenarios'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setViewerDocId(isViewerOpen ? null : doc.id)}
                      className="inline-flex items-center gap-1 rounded border border-slate-200 px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                    >
                      <Eye className="h-3.5 w-3.5" />
                      {isViewerOpen ? 'Cerrar' : isPdf ? 'Ver PDF' : 'Ver imagen'}
                    </button>
                    <a
                      href={`/api/opening-docs/${encodeURIComponent(doc.storedFilename)}`}
                      download={doc.filename}
                      className="inline-flex items-center gap-1 rounded border border-slate-200 px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                    >
                      <Download className="h-3.5 w-3.5" />
                      Descargar
                    </a>
                    <button
                      type="button"
                      onClick={() => void handleDeleteDoc(doc)}
                      className="inline-flex items-center gap-1 rounded border border-slate-200 px-2 py-1 text-[11px] text-slate-500 hover:border-red-200 hover:text-red-700"
                      title="Eliminar documento"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                {isViewerOpen && (
                  <div className="rounded border border-slate-200 overflow-hidden bg-slate-100">
                    {isPdf ? (
                      <iframe
                        title={doc.filename}
                        src={`/api/opening-docs/${encodeURIComponent(doc.storedFilename)}?inline=1`}
                        className="w-full h-[460px] bg-white"
                      />
                    ) : (
                      <img
                        src={`/api/opening-docs/${encodeURIComponent(doc.storedFilename)}?inline=1`}
                        alt={doc.filename}
                        className="max-h-[460px] mx-auto object-contain"
                      />
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
