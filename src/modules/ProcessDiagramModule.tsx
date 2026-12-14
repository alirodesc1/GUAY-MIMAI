import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Bookmark,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  Edit3,
  FileText,
  GitMerge,
  Info,
  Save,
  Search,
  Sparkles,
  Trash2,
} from 'lucide-react';
import {
  GuayMimaiDatabase,
  MenuCategory,
  MenuItem,
  MenuItemProcessStep,
  NavSectionId,
  OperatingMode,
  SavedProcessParagraph,
} from '../types/fb';
import {
  ComputedRecipeMetrics,
  ComputedSupplierMetrics,
  FinancialSummary,
  InventoryAnalysisItem,
  SmartAlert,
  formatEUR,
  round2,
} from '../engine/calculations';
import { exportProcessDiagramsToPdf } from '../utils/exporters';

function inferStationFromText(text: string): string {
  const s = text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
  if (s.includes('plancha') || s.includes('tostar') || s.includes('sellar') || s.includes('asar') || s.includes('carne')) {
    return 'Plancha';
  }
  if (s.includes('freid') || s.includes('freir') || s.includes('frit') || s.includes('papas') || s.includes('yuca') || s.includes('toston') || s.includes('platano')) {
    return 'Freidora';
  }
  if (s.includes('empaquet') || s.includes('envolver') || s.includes('bolsa') || s.includes('pase') || s.includes('entregar') || s.includes('servir') || s.includes('cliente')) {
    return 'Empaquetado / Pase';
  }
  if (s.includes('montar') || s.includes('armar') || s.includes('pan') || s.includes('salsa') || s.includes('repollo') || s.includes('queso') || s.includes('barra')) {
    return 'Montaje / Barra';
  }
  if (s.includes('camara') || s.includes('nevera') || s.includes('frio') || s.includes('congel') || s.includes('almacen')) {
    return 'Almacén / Frío';
  }
  if (s.includes('mise') || s.includes('cortar') || s.includes('picar') || s.includes('pesar') || s.includes('preparar') || s.includes('comanda')) {
    return 'Mise en place';
  }
  return 'Cocina / Proceso';
}

function inferMinutesFromText(text: string): number | null {
  const minMatch = text.match(/(\d+(?:[.,]\d+)?)\s*(?:min|minutos?|m\b)/i);
  if (minMatch) {
    const val = Number(minMatch[1].replace(',', '.'));
    return Number.isFinite(val) ? val : null;
  }
  const secMatch = text.match(/(\d+(?:[.,]\d+)?)\s*(?:seg|segundos?|s\b)/i);
  if (secMatch) {
    const sec = Number(secMatch[1].replace(',', '.'));
    return Number.isFinite(sec) ? round2(sec / 60) : null;
  }
  return null;
}

export function parseParagraphToProcessSteps(paragraph: string): MenuItemProcessStep[] {
  const raw = paragraph.trim();
  if (!raw) return [];

  // 1. Try splitting by inline or multi-line enumerations: "1. ...", "1) ...", "1- ...", "Paso 1: ..."
  const numberedRegex = /(?:^|\s|\n)(?:paso\s*)?\d{1,2}\s*(?:[.)\-:])\s+/gi;
  const matches = Array.from(raw.matchAll(numberedRegex));

  let chunks: string[] = [];

  if (matches.length >= 2) {
    for (let i = 0; i < matches.length; i++) {
      const start = (matches[i].index ?? 0) + matches[i][0].length;
      const end = i + 1 < matches.length ? (matches[i + 1].index ?? raw.length) : raw.length;
      const piece = raw.slice(start, end).trim().replace(/[;,\s]+$/, '');
      if (piece) chunks.push(piece);
    }
  } else {
    // 2. Try splitting by newlines (with optional bullets)
    const lines = raw
      .split(/\r?\n/)
      .map((l) => l.replace(/^\s*(?:[-•*]|\d+[.)\-:])\s*/, '').trim())
      .filter(Boolean);

    if (lines.length >= 2) {
      chunks = lines;
    } else if (raw.includes(';')) {
      chunks = raw
        .split(';')
        .map((s) => s.replace(/^\s*(?:[-•*]|\d+[.)\-:])\s*/, '').trim())
        .filter(Boolean);
    } else {
      // 3. Fallback: split by sentence period followed by space + letter, or single step
      const sentences = raw
        .split(/\.\s+(?=[A-ZÁÉÍÓÚÑ0-9])/)
        .map((s) => s.replace(/^\s*(?:[-•*]|\d+[.)\-:])\s*/, '').replace(/\.$/, '').trim())
        .filter(Boolean);
      chunks = sentences.length > 0 ? sentences : [raw];
    }
  }

  return chunks.map((chunk, idx) => {
    const cleanChunk = chunk.replace(/\s+/g, ' ').trim();
    return {
      id: `pstep-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 5)}`,
      order: idx + 1,
      title: cleanChunk,
      station: inferStationFromText(cleanChunk),
      durationMinutes: inferMinutesFromText(cleanChunk),
      responsible: '',
      instructions: '',
      qualityControl: '',
    };
  });
}

function stepsToParagraph(steps?: MenuItemProcessStep[]): string {
  if (!steps || steps.length === 0) return '';
  return [...steps]
    .sort((a, b) => a.order - b.order)
    .map((s, idx) => `${idx + 1}. ${s.title}`)
    .join(' ');
}

function getStationAccent(station: string): { bar: string; label: string } {
  const s = station.toLowerCase();
  if (s.includes('plancha')) return { bar: 'bg-[#CE1126]', label: 'text-[#CE1126]' };
  if (s.includes('montaje') || s.includes('barra')) return { bar: 'bg-[#002D62]', label: 'text-[#002D62]' };
  if (s.includes('freidora')) return { bar: 'bg-amber-600', label: 'text-amber-700' };
  if (s.includes('mise')) return { bar: 'bg-emerald-600', label: 'text-emerald-700' };
  if (s.includes('empaquetado') || s.includes('pase')) return { bar: 'bg-indigo-600', label: 'text-indigo-700' };
  if (s.includes('almacén') || s.includes('frío')) return { bar: 'bg-sky-600', label: 'text-sky-700' };
  return { bar: 'bg-slate-600', label: 'text-slate-700' };
}

function ProcessFlowchart({
  itemName,
  portionSize,
  steps,
}: {
  itemName: string;
  portionSize?: string;
  steps: MenuItemProcessStep[];
}) {
  const ordered = [...steps].sort((a, b) => a.order - b.order);
  const totalStepMinutes = round2(ordered.reduce((s, st) => s + (st.durationMinutes || 0), 0));

  return (
    <div className="flex flex-wrap items-stretch gap-y-4 gap-x-2">
      {/* START NODE */}
      <div className="w-32 shrink-0 rounded-lg border border-slate-300 bg-slate-900 text-white p-3 flex flex-col justify-between">
        <div className="text-[10px] font-bold text-blue-200 tracking-wide">INICIO</div>
        <div className="text-xs font-bold mt-1">Comanda / Pedido</div>
        <div className="text-[10px] text-slate-300 mt-2 font-mono">{portionSize || '1 unidad'}</div>
      </div>

      <div className="flex items-center justify-center text-slate-400 px-0.5">
        <ArrowRight className="h-4 w-4" />
      </div>

      {/* PROCESS STEP NODES */}
      {ordered.map((step, idx) => {
        const accent = getStationAccent(step.station);
        return (
          <React.Fragment key={step.id}>
            <div className="w-56 sm:w-60 shrink-0 rounded-lg border border-slate-200 bg-slate-50/70 overflow-hidden flex flex-col justify-between hover:border-[#002D62] transition-colors">
              <div>
                <div className={`h-1.5 w-full ${accent.bar}`} />
                <div className="p-3 space-y-1.5">
                  <div className="flex items-center justify-between gap-2 text-[10px] font-bold">
                    <span className={accent.label}>
                      PASO {String(idx + 1).padStart(2, '0')} · {step.station.toUpperCase()}
                    </span>
                    {step.durationMinutes !== null && (
                      <span className="inline-flex items-center gap-0.5 font-mono text-slate-700">
                        <Clock className="h-3 w-3" />
                        {step.durationMinutes}m
                      </span>
                    )}
                  </div>
                  <div className="text-xs font-bold text-slate-900 leading-snug">{step.title}</div>
                  {step.instructions && (
                    <p className="text-[11px] text-slate-600 leading-relaxed">{step.instructions}</p>
                  )}
                </div>
              </div>
              {(step.qualityControl || step.responsible) && (
                <div className="px-3 py-2 border-t border-slate-200/80 bg-white text-[10px] space-y-0.5">
                  {step.qualityControl && (
                    <div className="text-emerald-700 font-medium">Control: {step.qualityControl}</div>
                  )}
                  {step.responsible && <div className="text-slate-500">Resp.: {step.responsible}</div>}
                </div>
              )}
            </div>

            <div className="flex items-center justify-center text-slate-400 px-0.5">
              <ArrowRight className="h-4 w-4" />
            </div>
          </React.Fragment>
        );
      })}

      {/* END NODE */}
      <div className="w-36 shrink-0 rounded-lg border border-emerald-700 bg-emerald-50 p-3 flex flex-col justify-between">
        <div className="text-[10px] font-bold text-emerald-800 tracking-wide">ENTREGA / PASE</div>
        <div className="text-xs font-bold text-slate-900 mt-1">{itemName} listo</div>
        <div className="text-[10px] text-emerald-800 mt-2 font-mono font-semibold">
          {totalStepMinutes > 0 ? `Total: ${totalStepMinutes} min` : `${ordered.length} etapas`}
        </div>
      </div>
    </div>
  );
}

interface ProcessStepNode {
  id: string;
  stepNumber: number;
  lane: 'supply' | 'operations' | 'control';
  title: string;
  shortDesc: string;
  targetSection: NavSectionId;
  metricText: string;
  status: 'active' | 'attention' | 'pending';
  owner: string;
  inputs: string[];
  outputs: string[];
  controls: string[];
}

export function ProcessDiagramModule({
  db,
  operatingMode,
  recipeMetrics,
  supplierMetrics,
  inventoryItems,
  financials,
  alerts,
  onUpdateDb,
  onNavigate,
}: {
  db: GuayMimaiDatabase;
  operatingMode: OperatingMode;
  recipeMetrics: Record<string, ComputedRecipeMetrics>;
  supplierMetrics: ComputedSupplierMetrics[];
  inventoryItems: InventoryAnalysisItem[];
  financials: FinancialSummary;
  alerts: SmartAlert[];
  onUpdateDb: (updater: (prev: GuayMimaiDatabase) => GuayMimaiDatabase) => void;
  onNavigate: (section: NavSectionId) => void;
}) {
  const [activeTab, setActiveTab] = useState<'items' | 'general'>('items');
  const [categoryFilter, setCategoryFilter] = useState<'all' | MenuCategory>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [onlyWithProcess, setOnlyWithProcess] = useState(false);

  // Global Paragraph Composer state (persisted in db.masterProcessParagraph + db.savedProcessParagraphs)
  const fallbackParagraph = useMemo(() => {
    if (db.masterProcessParagraph && db.masterProcessParagraph.trim()) {
      return db.masterProcessParagraph;
    }
    const firstWithSteps = db.menuItems.find(
      (m) => (m.processParagraph && m.processParagraph.trim()) || (m.processSteps && m.processSteps.length > 0),
    );
    if (!firstWithSteps) return '';
    return firstWithSteps.processParagraph || stepsToParagraph(firstWithSteps.processSteps);
  }, [db.masterProcessParagraph, db.menuItems]);

  const [masterParagraph, setMasterParagraph] = useState<string>(fallbackParagraph);
  const [paragraphTitle, setParagraphTitle] = useState<string>('');
  const [targetSingleItemId, setTargetSingleItemId] = useState<string>(() => db.menuItems[0]?.id ?? '');
  const [appliedMessage, setAppliedMessage] = useState('');
  const [saveErrorMsg, setSaveErrorMsg] = useState('');
  const [savingToServer, setSavingToServer] = useState(false);

  // Keep masterParagraph synced if DB hydrates asynchronously from server
  useEffect(() => {
    if (db.masterProcessParagraph !== undefined && db.masterProcessParagraph !== masterParagraph) {
      if (!masterParagraph.trim() && db.masterProcessParagraph.trim()) {
        setMasterParagraph(db.masterProcessParagraph);
      }
    }
  }, [db.masterProcessParagraph]);

  // Keep targetSingleItemId valid if menuItems change
  useEffect(() => {
    if (db.menuItems.length > 0 && !db.menuItems.some((m) => m.id === targetSingleItemId)) {
      setTargetSingleItemId(db.menuItems[0].id);
    }
  }, [db.menuItems, targetSingleItemId]);

  // Per-item paragraph editor toggle & local draft text
  const [openEditors, setOpenEditors] = useState<Record<string, boolean>>({});
  const [itemParagraphDrafts, setItemParagraphDrafts] = useState<Record<string, string>>({});

  // General F&B workflow selection
  const [selectedStepId, setSelectedStepId] = useState<string>('step-1');

  const savedParagraphs = db.savedProcessParagraphs ?? [];

  const masterParsedSteps = useMemo(
    () => parseParagraphToProcessSteps(masterParagraph),
    [masterParagraph],
  );

  const filteredItems = useMemo(() => {
    return db.menuItems.filter((item) => {
      if (categoryFilter !== 'all' && item.category !== categoryFilter) return false;
      if (onlyWithProcess && (item.processSteps?.length ?? 0) === 0) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.trim().toLowerCase();
        if (!item.name.toLowerCase().includes(q) && !item.description.toLowerCase().includes(q)) {
          return false;
        }
      }
      return true;
    });
  }, [db.menuItems, categoryFilter, onlyWithProcess, searchQuery]);

  const stats = useMemo(() => {
    const chimis = db.menuItems.filter((m) => m.category === 'Chimis');
    const chimisDone = chimis.filter((m) => (m.processSteps?.length ?? 0) > 0).length;
    const totalDone = db.menuItems.filter((m) => (m.processSteps?.length ?? 0) > 0).length;
    return {
      totalItems: db.menuItems.length,
      chimisTotal: chimis.length,
      chimisDone,
      totalDone,
    };
  }, [db.menuItems]);

  const upsertSavedParagraphList = (
    existingList: SavedProcessParagraph[] | undefined,
    cleanText: string,
    stepsCount: number,
    title?: string,
    appliedScope?: string,
  ): SavedProcessParagraph[] => {
    const list = existingList ?? [];
    const norm = cleanText.replace(/\s+/g, ' ').trim().toLowerCase();
    const resolvedTitle =
      (title || '').trim() ||
      cleanText.slice(0, 52) + (cleanText.length > 52 ? '…' : '');
    const now = new Date().toISOString();

    const existingIdx = list.findIndex(
      (p) => p.text.replace(/\s+/g, ' ').trim().toLowerCase() === norm,
    );

    if (existingIdx >= 0) {
      const updated = [...list];
      updated[existingIdx] = {
        ...updated[existingIdx],
        title: (title || '').trim() ? resolvedTitle : updated[existingIdx].title,
        text: cleanText,
        stepsCount,
        appliedScope: appliedScope ?? updated[existingIdx].appliedScope,
        updatedAt: now,
      };
      return updated;
    }

    const entry: SavedProcessParagraph = {
      id: `ppar-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      title: resolvedTitle,
      text: cleanText,
      stepsCount,
      appliedScope,
      updatedAt: now,
    };
    return [entry, ...list];
  };

  const persistProcessDiagramsNow = async (payload: {
    masterProcessParagraph?: string;
    savedProcessParagraphs?: SavedProcessParagraph[];
    itemUpdates?: Array<{
      id: string;
      processParagraph?: string;
      processSteps?: MenuItemProcessStep[];
    }>;
  }) => {
    setSavingToServer(true);
    setSaveErrorMsg('');
    try {
      const res = await fetch('/api/process-diagrams/save', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        keepalive: true,
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || 'No se pudo guardar el diagrama en el servidor.');
      }
    } catch (err) {
      setSaveErrorMsg(err instanceof Error ? err.message : 'Error guardando en el servidor.');
    } finally {
      setSavingToServer(false);
    }
  };

  const handleMasterParagraphChange = (value: string) => {
    setMasterParagraph(value);
    setAppliedMessage('');
    setSaveErrorMsg('');
    onUpdateDb((prev) => ({
      ...prev,
      masterProcessParagraph: value,
    }));
  };

  const handleSaveParagraphOnly = (textToSave: string, customTitle?: string) => {
    const cleanText = textToSave.trim();
    if (!cleanText) return;
    const parsedSteps = parseParagraphToProcessSteps(cleanText);
    const stepCount = parsedSteps.length > 0 ? parsedSteps.length : 1;

    const nextSavedList = upsertSavedParagraphList(
      db.savedProcessParagraphs,
      cleanText,
      stepCount,
      customTitle || paragraphTitle,
      'Guardado en biblioteca',
    );

    onUpdateDb((prev) => ({
      ...prev,
      masterProcessParagraph: cleanText,
      savedProcessParagraphs: upsertSavedParagraphList(
        prev.savedProcessParagraphs,
        cleanText,
        stepCount,
        customTitle || paragraphTitle,
        'Guardado en biblioteca',
      ),
    }));

    void persistProcessDiagramsNow({
      masterProcessParagraph: cleanText,
      savedProcessParagraphs: nextSavedList,
    });

    setParagraphTitle('');
    setAppliedMessage(`Párrafo guardado (${stepCount} pasos) permanentemente en el servidor.`);
  };

  const handleDeleteSavedParagraph = (id: string) => {
    const nextSavedList = (db.savedProcessParagraphs ?? []).filter((p) => p.id !== id);
    onUpdateDb((prev) => ({
      ...prev,
      savedProcessParagraphs: (prev.savedProcessParagraphs ?? []).filter((p) => p.id !== id),
    }));
    void persistProcessDiagramsNow({
      savedProcessParagraphs: nextSavedList,
    });
  };

  const applyParagraphToItems = (
    paragraphText: string,
    scope: 'all_chimis' | 'all_items' | 'single',
    singleItemId?: string,
    customTitle?: string,
  ) => {
    const cleanText = paragraphText.trim();
    if (!cleanText) return;
    const parsedSteps = parseParagraphToProcessSteps(cleanText);
    if (parsedSteps.length === 0) return;

    const targetItemName =
      scope === 'single' ? db.menuItems.find((m) => m.id === singleItemId)?.name : undefined;
    const scopeLabel =
      scope === 'all_chimis'
        ? 'Todos los Chimis'
        : scope === 'all_items'
        ? 'Toda la Carta'
        : targetItemName || 'Artículo';
    const resolvedTitle =
      customTitle ||
      (scope === 'single' && targetItemName ? `Proceso · ${targetItemName}` : paragraphTitle);

    const nowTs = Date.now();
    const itemUpdates: Array<{
      id: string;
      processParagraph: string;
      processSteps: MenuItemProcessStep[];
    }> = [];

    db.menuItems.forEach((m) => {
      const shouldUpdate =
        scope === 'all_items' ||
        (scope === 'all_chimis' && m.category === 'Chimis') ||
        (scope === 'single' && m.id === singleItemId);
      if (shouldUpdate) {
        itemUpdates.push({
          id: m.id,
          processParagraph: cleanText,
          processSteps: parsedSteps.map((st, idx) => ({
            ...st,
            id: `pstep-${m.id}-${nowTs}-${idx}`,
          })),
        });
      }
    });

    const nextSavedList = upsertSavedParagraphList(
      db.savedProcessParagraphs,
      cleanText,
      parsedSteps.length,
      resolvedTitle,
      scopeLabel,
    );
    const nextMaster = scope !== 'single' ? cleanText : db.masterProcessParagraph;

    onUpdateDb((prev) => {
      const updateMap = new Map(itemUpdates.map((u) => [u.id, u]));
      return {
        ...prev,
        masterProcessParagraph: scope !== 'single' ? cleanText : prev.masterProcessParagraph,
        savedProcessParagraphs: upsertSavedParagraphList(
          prev.savedProcessParagraphs,
          cleanText,
          parsedSteps.length,
          resolvedTitle,
          scopeLabel,
        ),
        menuItems: prev.menuItems.map((m) => {
          const patch = updateMap.get(m.id);
          return patch ? { ...m, ...patch } : m;
        }),
      };
    });

    // Keep local item drafts synced so no stale draft masks saved paragraphs
    if (itemUpdates.length > 0) {
      setItemParagraphDrafts((prev) => {
        const next = { ...prev };
        itemUpdates.forEach((u) => {
          next[u.id] = cleanText;
        });
        return next;
      });
    }

    void persistProcessDiagramsNow({
      masterProcessParagraph: nextMaster,
      savedProcessParagraphs: nextSavedList,
      itemUpdates,
    });

    if (scope === 'all_chimis') {
      setAppliedMessage(
        `Párrafo guardado y diagrama de ${parsedSteps.length} pasos aplicado a todos los Chimis (${itemUpdates.length}).`,
      );
    } else if (scope === 'all_items') {
      setAppliedMessage(
        `Párrafo guardado y diagrama de ${parsedSteps.length} pasos aplicado a toda la carta (${itemUpdates.length} artículos).`,
      );
    } else if (targetItemName) {
      setAppliedMessage(
        `Párrafo guardado y diagrama de ${parsedSteps.length} pasos guardado para "${targetItemName}".`,
      );
    }
  };

  const toggleItemEditor = (item: MenuItem) => {
    const nextOpen = !openEditors[item.id];
    setOpenEditors((prev) => ({ ...prev, [item.id]: nextOpen }));
    if (nextOpen && itemParagraphDrafts[item.id] === undefined) {
      setItemParagraphDrafts((prev) => ({
        ...prev,
        [item.id]: item.processParagraph || stepsToParagraph(item.processSteps),
      }));
    }
  };

  const exportItemsPdf = (itemsToExport: MenuItem[], filename?: string) => {
    exportProcessDiagramsToPdf(
      itemsToExport.map((item) => {
        const rm = recipeMetrics[item.id];
        const ordered = [...(item.processSteps ?? [])].sort((a, b) => a.order - b.order);
        return {
          name: item.name,
          category: item.category,
          portionSize: item.portionSize,
          sellingPriceText: formatEUR(item.sellingPrice),
          recipeCostText: formatEUR(rm?.recipeCost),
          steps: ordered,
        };
      }),
      filename,
    );
  };

  // General 8-step restaurant process nodes (Tab 2)
  const generalSteps: ProcessStepNode[] = useMemo(() => {
    const dynamicRecipes = db.menuItems.filter((m) => m.ingredients.length > 0).length;
    const stockouts = inventoryItems.filter((i) => i.status === 'stockout' || i.status === 'low').length;
    const plannedMonthly = round2(supplierMetrics.reduce((s, m) => s + (m.plannedMonthlyCostNet ?? 0), 0));
    const plannedOrders = round2(supplierMetrics.reduce((s, m) => s + (m.plannedOrdersPerMonth ?? 0), 0));
    const pricedMenuCount = db.menuItems.filter((m) => m.sellingPrice !== null && m.sellingPrice > 0).length;

    return [
      {
        id: 'step-1',
        stepNumber: 1,
        lane: 'supply',
        title: 'Proveedores, Tarifas y Frecuencia',
        shortDesc: 'Alta de proveedores con precios unitarios, días de reparto y compras al mes.',
        targetSection: 'suppliers',
        metricText: `${db.suppliers.length} proveedores · ${formatEUR(plannedMonthly)}/mes`,
        status: db.suppliers.length > 0 ? 'active' : 'attention',
        owner: 'Dirección / Compras',
        inputs: ['Listado de precios y tarifas por proveedor', 'Días de reparto semanales y nº de pedidos/mes'],
        outputs: ['Ficha de Proveedor homologada', 'Presupuesto mensual estimado de compras', 'Calendario de entregas'],
        controls: ['Scoring ponderado (0-100)', 'Pedido mínimo y portes', 'Control dependencia máx. %'],
      },
      {
        id: 'step-2',
        stepNumber: 2,
        lane: 'supply',
        title: 'Artículos, Stock Base y Kraljic',
        shortDesc: 'Catálogo de materias primas, vinculación a proveedor y matriz estratégica Kraljic.',
        targetSection: 'kraljic',
        metricText: `${db.products.length} artículos · ${plannedOrders} pedidos/mes`,
        status: db.products.length > 0 ? 'active' : 'pending',
        owner: 'Responsable de Compras',
        inputs: ['Artículos y unidades base (kg/L/ud)', 'Precios de tarifa de proveedores', 'Impacto en coste vs riesgo suministro'],
        outputs: ['Matriz de Kraljic (Estratégicos/Apalancados/Cuello botella)', 'Órdenes de compra planificadas'],
        controls: ['Comparativa de precios entre proveedores', 'Punto de reorden y cobertura días'],
      },
      {
        id: 'step-3',
        stepNumber: 3,
        lane: 'supply',
        title: 'Calendario y Recepción de Mercancías (APPCC)',
        shortDesc: 'Agenda semanal según frecuencia de cada proveedor, control de temperatura y lotes.',
        targetSection: 'receiving',
        metricText: `${db.goodsReceipts.length} actas · ${plannedOrders} entregas/mes prog.`,
        status: db.goodsReceipts.length > 0 || plannedOrders > 0 ? 'active' : 'pending',
        owner: 'Encargado de Turno / Cocina',
        inputs: ['Calendario semanal de entregas por proveedor', 'Albarán y mercancía física en puerta'],
        outputs: ['Acta de recepción APPCC', 'Entrada automática a stock', 'Registro de incidencias por proveedor'],
        controls: ['Temperatura refrigerado/congelado (°C)', 'Caducidades y envases íntegros'],
      },
      {
        id: 'step-4',
        stepNumber: 4,
        lane: 'supply',
        title: 'Almacenamiento FIFO e Inventario',
        shortDesc: 'Cámaras, congelador y seco (50 m²) con rotación a 50 días y control de mermas.',
        targetSection: 'inventory',
        metricText: `${db.products.length} refs · ${stockouts} alertas stock`,
        status: stockouts > 0 ? 'attention' : db.products.length > 0 ? 'active' : 'pending',
        owner: 'Jefe de Cocina / Almacén',
        inputs: ['Entradas de recepción y stock inicial de apertura', 'Salidas de preparación y mermas'],
        outputs: ['Valoración de stock a coste', 'Cobertura en días', 'Pedidos sugeridos'],
        controls: ['Rotación FIFO', 'Alertas de caducidad (7 días)', 'Valoración económica de merma'],
      },
      {
        id: 'step-5',
        stepNumber: 5,
        lane: 'operations',
        title: 'Escandallos, Mise en Place y Plancha/Freidora',
        shortDesc: 'Gramajes de carne, pan de agua y queso; mermas de cocción y coste exacto por ración.',
        targetSection: 'escandallos',
        metricText: `${dynamicRecipes}/${db.menuItems.length} recetas desglosadas`,
        status: dynamicRecipes > 0 ? 'active' : 'attention',
        owner: 'Equipo de Plancha y Preparación (7 emp.)',
        inputs: ['Ingredientes y precios reales de proveedor', 'Rendimiento comestible (%) y merma'],
        outputs: ['Chimis, guarniciones y bebidas estandarizadas', 'Coste unitario por ración (€)'],
        controls: ['Recálculo automático al cambiar precio de ingrediente', 'Versionado de escandallos'],
      },
      {
        id: 'step-6',
        stepNumber: 6,
        lane: 'operations',
        title: 'Carta, PVP y Márgenes de Chimis',
        shortDesc: 'Definición de PVP, IVA comida/bebida, margen bruto (€ y %) y combos rentables.',
        targetSection: 'menu',
        metricText: `${pricedMenuCount}/${db.menuItems.length} productos con PVP`,
        status: pricedMenuCount === db.menuItems.length ? 'active' : 'attention',
        owner: 'Dirección / Operaciones',
        inputs: ['Coste de escandallo', 'PVP objetivo con IVA', 'Alérgenos y combos (Chimi + Guarnición/Bebida)'],
        outputs: ['Carta completa con Food Cost % y Margen Bruto €', 'Precios de combos'],
        controls: ['Alerta si Food Cost % supera umbral', 'Confirmación de PVP pendientes antes de abrir'],
      },
      {
        id: 'step-7',
        stepNumber: 7,
        lane: 'control',
        title: 'Gastos de Apertura, Costes Fijos y Simulador',
        shortDesc: 'Presupuesto completo de apertura (traspaso, obra, maquinaria, licencias) y escenarios 26d/mes.',
        targetSection: 'financials',
        metricText: `Apertura: ${formatEUR(financials.initialInvestmentTotal)}`,
        status: financials.missingCostFields.length > 0 ? 'attention' : 'active',
        owner: 'Dirección / Finanzas',
        inputs: ['Gastos de apertura (CAPEX)', 'Costes fijos mensuales (alquiler €950, 7 emp., luz)', 'Supuestos diarios (26d/mes)'],
        outputs: ['Inversión total consolidada', 'Punto de equilibrio mensual y clientes/día', 'Payback proyectado'],
        controls: ['Separación estricta entre gastos reales de apertura y demanda simulada'],
      },
      {
        id: 'step-8',
        stepNumber: 8,
        lane: 'control',
        title: 'Resumen Ejecutivo, Diario y Presentación',
        shortDesc: 'Consolidación diaria, informes ejecutivos descargables (Excel/PDF) y presentación 16:9.',
        targetSection: 'reports',
        metricText: `${alerts.length} alertas · Presentación lista`,
        status: 'active',
        owner: 'Dirección General',
        inputs: ['Todos los módulos sincronizados (Proveedores, Chimis, Apertura y Simulador)'],
        outputs: ['Resumen del Día', 'Informes PDF/Excel', 'Presentación Ejecutiva 16:9 descargable'],
        controls: ['Trazabilidad 100% de cada cifra a su fuente'],
      },
    ];
  }, [db, inventoryItems, financials, alerts, supplierMetrics]);

  const activeGeneralStep = generalSteps.find((s) => s.id === selectedStepId) ?? generalSteps[0];

  const lanes: { id: ProcessStepNode['lane']; title: string; subtitle: string }[] = [
    { id: 'supply', title: '1. Proveedores, Calendario y Stock (Upstream)', subtitle: 'Tarifas y frecuencias → Kraljic → Recepción APPCC → Inventario' },
    { id: 'operations', title: '2. Cocina, Escandallos y Carta PVP/Margen (Core)', subtitle: 'Escandallos por ingrediente en plancha/freidora → PVP y margen de chimis' },
    { id: 'control', title: '3. Gastos de Apertura, Simulador y Dirección (BI)', subtitle: 'Gastos completos de apertura + escenarios 26d/mes → Presentación ejecutiva' },
  ];

  return (
    <div className="space-y-6">
      {/* Header + Mode Switch */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900">Diagramas de Procesos — GUAY MIMAI</h2>
          <p className="text-sm text-slate-600">
            Escriba o pegue un párrafo entero enumerando los pasos del proceso (ej. 1. ... 2. ... 3. ...), aplíquelo a todos los chimis o al artículo que desee y vea el diagrama generado debajo.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1 text-xs">
            <button
              type="button"
              onClick={() => setActiveTab('items')}
              className={`px-3 py-1.5 rounded-md font-semibold transition-colors ${
                activeTab === 'items' ? 'bg-[#002D62] text-white shadow-sm' : 'text-slate-700 hover:text-slate-900'
              }`}
            >
              Diagramas por Chimi / Artículo ({db.menuItems.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('general')}
              className={`px-3 py-1.5 rounded-md font-semibold transition-colors ${
                activeTab === 'general' ? 'bg-[#002D62] text-white shadow-sm' : 'text-slate-700 hover:text-slate-900'
              }`}
            >
              Flujo General del Restaurante
            </button>
          </div>
          {activeTab === 'items' && (
            <button
              type="button"
              onClick={() => exportItemsPdf(filteredItems)}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <Download className="h-3.5 w-3.5 text-[#CE1126]" />
              Descargar PDF
            </button>
          )}
        </div>
      </div>

      {activeTab === 'items' ? (
        <>
          {/* KPI Summary Strip */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="rounded-lg border border-slate-200 bg-white p-4">
              <div className="text-xs text-slate-500">Artículos en Carta</div>
              <div className="mt-1 text-xl font-bold font-mono tabular-nums text-slate-900">
                {stats.totalItems}
              </div>
            </div>
            <div className="rounded-lg border border-slate-200 bg-white p-4">
              <div className="text-xs text-slate-500">Chimis con Diagrama</div>
              <div className="mt-1 text-xl font-bold font-mono tabular-nums text-[#CE1126]">
                {stats.chimisDone} / {stats.chimisTotal}
              </div>
            </div>
            <div className="rounded-lg border border-slate-200 bg-white p-4">
              <div className="text-xs text-slate-500">Total Artículos Configurados</div>
              <div className="mt-1 text-xl font-bold font-mono tabular-nums text-[#002D62]">
                {stats.totalDone} / {stats.totalItems}
              </div>
            </div>
          </div>

          {/* MASTER PARAGRAPH COMPOSER + LIVE DIAGRAM DIRECTLY BELOW IT */}
          <div className="rounded-lg border-2 border-[#002D62]/20 bg-white overflow-hidden shadow-xs">
            <div className="px-5 py-4 bg-blue-50/50 border-b border-slate-200 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold text-[#002D62] flex items-center gap-2">
                    <FileText className="h-4 w-4 text-[#CE1126]" />
                    Escribir Proceso Completo en un Párrafo (Igual para todos o por artículo)
                  </h3>
                  <p className="text-xs text-slate-600 mt-0.5">
                    Pegue o redacte todo el proceso enumerado (ej.: <em>1. Recibir comanda y preparar ingredientes 2. Tostar pan de agua en plancha 2 min 3. Sellar carne sazonada a 200°C 4. Montar queso, repollo y salsa rosa 5. Envolver y entregar</em>). El diagrama se crea automáticamente debajo.
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  {savingToServer && (
                    <span className="text-[11px] font-medium text-amber-700">Guardando...</span>
                  )}
                  <span className="text-xs font-mono font-semibold text-[#002D62]">
                    {masterParsedSteps.length} pasos detectados
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  value={paragraphTitle}
                  onChange={(e) => setParagraphTitle(e.target.value)}
                  placeholder="Nombre opcional para guardar este párrafo (ej. Proceso estándar Chimis)"
                  className="flex-1 min-w-[240px] rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900 focus:border-[#002D62] focus:outline-none"
                />
                <button
                  type="button"
                  disabled={!masterParagraph.trim() || savingToServer}
                  onClick={() => handleSaveParagraphOnly(masterParagraph, paragraphTitle)}
                  className="inline-flex items-center gap-1.5 rounded-md border border-emerald-700 bg-emerald-700 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-40"
                >
                  <Save className="h-3.5 w-3.5" />
                  {savingToServer ? 'Guardando...' : 'Guardar párrafo'}
                </button>
              </div>

              <textarea
                rows={4}
                value={masterParagraph}
                onChange={(e) => handleMasterParagraphChange(e.target.value)}
                placeholder="Escriba aquí el párrafo entero enumerando cada paso del proceso:&#10;1. Preparar mise en place y cortar vegetales... 2. Tostar el pan de agua con mantequilla en plancha... 3. Cocinar carne sazonada 3 min... 4. Montar con repollo y salsa rosa... 5. Empaquetar y entregar al cliente."
                className="w-full rounded-md border border-slate-300 bg-white p-3 text-sm text-slate-900 focus:border-[#002D62] focus:outline-none"
              />

              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={!masterParagraph.trim() || savingToServer}
                    onClick={() => applyParagraphToItems(masterParagraph, 'all_chimis')}
                    className="inline-flex items-center gap-1.5 rounded-md bg-[#CE1126] px-4 py-2 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-40"
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    Aplicar a TODOS los Chimis ({stats.chimisTotal})
                  </button>
                  <button
                    type="button"
                    disabled={!masterParagraph.trim() || savingToServer}
                    onClick={() => applyParagraphToItems(masterParagraph, 'all_items')}
                    className="inline-flex items-center gap-1.5 rounded-md bg-[#002D62] px-4 py-2 text-xs font-semibold text-white hover:bg-blue-900 disabled:opacity-40"
                  >
                    <Copy className="h-3.5 w-3.5" />
                    Aplicar a TODA la Carta ({stats.totalItems})
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs text-slate-600">O solo a un artículo:</span>
                  <select
                    value={targetSingleItemId}
                    onChange={(e) => setTargetSingleItemId(e.target.value)}
                    className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                  >
                    {db.menuItems.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name} ({m.category})
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    disabled={!masterParagraph.trim() || !targetSingleItemId || savingToServer}
                    onClick={() => applyParagraphToItems(masterParagraph, 'single', targetSingleItemId)}
                    className="rounded-md border border-[#002D62] bg-white px-3 py-1.5 text-xs font-semibold text-[#002D62] hover:bg-blue-50 disabled:opacity-40"
                  >
                    Aplicar a este
                  </button>
                </div>
              </div>

              {saveErrorMsg && (
                <div className="flex items-center gap-2 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">
                  <span>{saveErrorMsg}</span>
                </div>
              )}

              {appliedMessage && (
                <div className="flex items-center gap-2 rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800">
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                  <span>{appliedMessage}</span>
                </div>
              )}
            </div>

            {/* LIVE DIAGRAM GENERATED DIRECTLY BELOW THE PARAGRAPH */}
            <div className="p-5 bg-white">
              <div className="flex items-center justify-between mb-3">
                <div className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                  <GitMerge className="h-3.5 w-3.5 text-[#CE1126]" />
                  Vista previa del Diagrama de Procesos generado desde el párrafo
                </div>
                {masterParsedSteps.length > 0 && (
                  <span className="text-[11px] font-mono text-slate-500">
                    {masterParsedSteps.length} pasos generados automáticamente
                  </span>
                )}
              </div>

              {masterParsedSteps.length === 0 ? (
                <div className="rounded-lg border border-dashed border-slate-300 bg-slate-50/70 p-5 text-xs text-slate-500 text-center">
                  Escriba su párrafo enumerado arriba (ej.: <strong>1. Paso uno 2. Paso dos 3. Paso tres</strong>) y aquí debajo aparecerá automáticamente el diagrama de flujo visual listo para aplicar a todos los chimis.
                </div>
              ) : (
                <ProcessFlowchart
                  itemName="Proceso Estándar"
                  portionSize="1 ración"
                  steps={masterParsedSteps}
                />
              )}
            </div>

            {/* SAVED PARAGRAPHS LIBRARY */}
            {savedParagraphs.length > 0 && (
              <div className="px-5 py-4 border-t border-slate-200 bg-slate-50/60 space-y-2.5">
                <div className="flex items-center justify-between">
                  <div className="text-xs font-bold text-[#002D62] flex items-center gap-1.5">
                    <Bookmark className="h-3.5 w-3.5 text-[#CE1126]" />
                    Párrafos guardados ({savedParagraphs.length})
                  </div>
                  <span className="text-[11px] text-slate-500">
                    Todos los párrafos guardados o aplicados permanecen almacenados permanentemente
                  </span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                  {savedParagraphs.map((sp) => (
                    <div
                      key={sp.id}
                      className="rounded-md border border-slate-200 bg-white p-3 flex flex-col justify-between gap-2"
                    >
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold text-slate-900 truncate">{sp.title}</span>
                          <span className="text-[10px] font-mono text-slate-500 shrink-0">
                            {sp.stepsCount} pasos{sp.appliedScope ? ` · ${sp.appliedScope}` : ''}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-600 mt-1 line-clamp-2">{sp.text}</p>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-slate-100">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleMasterParagraphChange(sp.text)}
                            className="rounded border border-slate-200 px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                          >
                            Ver en diagrama
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              handleMasterParagraphChange(sp.text);
                              applyParagraphToItems(sp.text, 'all_chimis', undefined, sp.title);
                            }}
                            className="rounded bg-[#CE1126] px-2 py-1 text-[11px] font-semibold text-white hover:bg-red-700"
                          >
                            Aplicar a Chimis
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              handleMasterParagraphChange(sp.text);
                              applyParagraphToItems(sp.text, 'all_items', undefined, sp.title);
                            }}
                            className="rounded bg-[#002D62] px-2 py-1 text-[11px] font-semibold text-white hover:bg-blue-900"
                          >
                            Aplicar a Carta
                          </button>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleDeleteSavedParagraph(sp.id)}
                          className="p-1 text-slate-400 hover:text-red-700"
                          title="Eliminar párrafo guardado"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Filter & Search Bar */}
          <div className="rounded-lg border border-slate-200 bg-white p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              {([
                { id: 'all', label: 'Todos los artículos' },
                { id: 'Chimis', label: 'Solo Chimis' },
                { id: 'Sides', label: 'Guarniciones' },
                { id: 'Beverages', label: 'Bebidas' },
              ] as const).map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setCategoryFilter(cat.id)}
                  className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                    categoryFilter === cat.id
                      ? 'bg-[#002D62] text-white'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  {cat.label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={onlyWithProcess}
                  onChange={(e) => setOnlyWithProcess(e.target.checked)}
                  className="rounded border-slate-300"
                />
                Solo con diagrama creado
              </label>
              <div className="relative">
                <Search className="h-3.5 w-3.5 text-slate-400 absolute left-2.5 top-2.5" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Buscar chimi o artículo..."
                  className="rounded-md border border-slate-200 pl-8 pr-3 py-1.5 text-xs w-56"
                />
              </div>
            </div>
          </div>

          {/* Per-Item Process Diagrams: "Diagrama de procesos para: [Chimi]" + Diagram directly below */}
          <div className="space-y-6">
            {filteredItems.map((item, itemIdx) => {
              const steps = [...(item.processSteps ?? [])].sort((a, b) => a.order - b.order);
              const isEditorOpen = Boolean(openEditors[item.id]);
              const rm = recipeMetrics[item.id];
              const totalStepMinutes = round2(steps.reduce((s, st) => s + (st.durationMinutes || 0), 0));
              const draftText =
                itemParagraphDrafts[item.id] ?? (item.processParagraph || stepsToParagraph(steps));
              const liveDraftSteps = isEditorOpen ? parseParagraphToProcessSteps(draftText) : steps;

              return (
                <section
                  key={item.id}
                  className="rounded-lg border border-slate-200 bg-white overflow-hidden shadow-xs"
                >
                  {/* Item Heading Strip */}
                  <div className="px-5 py-4 border-b border-slate-200 bg-slate-50/70 flex flex-wrap items-center justify-between gap-4">
                    <div>
                      <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold tracking-wide">
                        <span className="text-[#CE1126]">
                          ARTÍCULO {String(itemIdx + 1).padStart(2, '0')} · {item.category.toUpperCase()}
                        </span>
                        <span className="text-slate-300">|</span>
                        <span className="text-slate-600">{item.portionSize}</span>
                      </div>
                      <h3 className="text-lg font-bold text-slate-900 mt-0.5">
                        Diagrama de procesos para: <span className="text-[#002D62]">{item.name}</span>
                      </h3>
                    </div>

                    <div className="flex flex-wrap items-center gap-3">
                      <div className="flex items-center gap-4 text-xs border-r border-slate-200 pr-4">
                        <div>
                          <div className="text-[11px] text-slate-500">PVP / Coste</div>
                          <div className="font-mono font-semibold text-slate-900 tabular-nums">
                            {formatEUR(item.sellingPrice)} / {formatEUR(rm?.recipeCost)}
                          </div>
                        </div>
                        <div>
                          <div className="text-[11px] text-slate-500">Tiempo</div>
                          <div className="font-mono font-semibold text-[#002D62] tabular-nums">
                            {totalStepMinutes > 0 ? `${totalStepMinutes} min` : `${item.prepTimeMinutes} min`}
                          </div>
                        </div>
                        <div>
                          <div className="text-[11px] text-slate-500">Pasos</div>
                          <div className="font-mono font-semibold text-[#CE1126] tabular-nums">
                            {steps.length}
                          </div>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => toggleItemEditor(item)}
                        className={`inline-flex items-center gap-1.5 rounded-md px-3.5 py-2 text-xs font-semibold transition-colors ${
                          isEditorOpen
                            ? 'bg-slate-200 text-slate-900 hover:bg-slate-300'
                            : 'bg-[#002D62] text-white hover:bg-blue-900'
                        }`}
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                        {isEditorOpen ? 'Cerrar editor' : 'Editar párrafo'}
                      </button>

                      {steps.length > 0 && (
                        <button
                          type="button"
                          onClick={() =>
                            exportItemsPdf(
                              [item],
                              `diagrama_proceso_${item.name.toLowerCase().replace(/[^a-z0-9]+/g, '_')}.pdf`,
                            )
                          }
                          className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100"
                          title="Descargar PDF de este producto"
                        >
                          <Download className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Optional Per-Item Single Paragraph Editor */}
                  {isEditorOpen && (
                    <div className="px-5 py-4 border-b border-slate-200 bg-blue-50/40 space-y-3">
                      <div className="text-xs font-bold text-[#002D62]">
                        Párrafo del proceso para {item.name} (enumere cada paso: 1. ... 2. ... 3. ...)
                      </div>
                      <textarea
                        rows={3}
                        value={draftText}
                        onChange={(e) =>
                          setItemParagraphDrafts((prev) => ({ ...prev, [item.id]: e.target.value }))
                        }
                        placeholder="1. Paso uno... 2. Paso dos... 3. Paso tres..."
                        className="w-full rounded-md border border-slate-300 bg-white p-2.5 text-xs text-slate-900"
                      />
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            applyParagraphToItems(draftText, 'single', item.id);
                            setOpenEditors((prev) => ({ ...prev, [item.id]: false }));
                          }}
                          className="rounded-md bg-[#002D62] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-blue-900"
                        >
                          Guardar párrafo y actualizar diagrama
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setMasterParagraph(draftText);
                            applyParagraphToItems(draftText, 'all_chimis');
                            setOpenEditors((prev) => ({ ...prev, [item.id]: false }));
                          }}
                          className="rounded-md bg-[#CE1126] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-red-700"
                        >
                          Aplicar este mismo párrafo a TODOS los Chimis
                        </button>
                      </div>
                    </div>
                  )}

                  {/* VISUAL PROCESS DIAGRAM DIRECTLY BELOW */}
                  <div className="p-5 bg-white space-y-3">
                    {item.processParagraph && (
                      <p className="text-xs text-slate-600 bg-slate-50 border border-slate-200/80 rounded px-3 py-2">
                        <strong className="text-slate-800">Proceso:</strong> {item.processParagraph}
                      </p>
                    )}

                    {liveDraftSteps.length === 0 ? (
                      <div className="rounded-lg border border-dashed border-slate-300 bg-slate-50/70 p-5 flex flex-wrap items-center justify-between gap-4">
                        <div className="text-xs text-slate-600">
                          Aún no hay proceso asignado para <strong>{item.name}</strong>. Use el cuadro de párrafo superior para aplicarlo a todos los chimis o pulse &ldquo;Editar párrafo&rdquo;.
                        </div>
                        {!isEditorOpen && (
                          <button
                            type="button"
                            onClick={() => toggleItemEditor(item)}
                            className="rounded-md bg-[#002D62] px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-900"
                          >
                            Colocar párrafo aquí
                          </button>
                        )}
                      </div>
                    ) : (
                      <ProcessFlowchart
                        itemName={item.name}
                        portionSize={item.portionSize}
                        steps={liveDraftSteps}
                      />
                    )}
                  </div>
                </section>
              );
            })}

            {filteredItems.length === 0 && (
              <div className="rounded-lg border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
                No hay artículos que coincidan con el filtro seleccionado.
              </div>
            )}
          </div>
        </>
      ) : (
        /* General Restaurant F&B End-to-End Flow */
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-4 py-3 text-xs">
            <span className="text-slate-600">
              Flujo completo del restaurante desde proveedores y escandallos hasta gastos de apertura y presentación.
            </span>
            <span className="font-medium text-slate-700">
              Estado actual:{' '}
              <strong className="text-[#002D62]">
                {operatingMode === 'pre_opening' ? 'Modo Preapertura' : 'Modo Operativo'}
              </strong>
            </span>
          </div>

          {lanes.map((lane) => {
            const laneSteps = generalSteps.filter((s) => s.lane === lane.id);
            return (
              <div key={lane.id} className="rounded-lg border border-slate-200 bg-white p-5 space-y-4">
                <div className="border-b border-slate-100 pb-2.5">
                  <h3 className="text-sm font-bold text-[#002D62] flex items-center gap-2">
                    <GitMerge className="h-4 w-4 text-[#CE1126]" />
                    {lane.title}
                  </h3>
                  <p className="text-xs text-slate-500">{lane.subtitle}</p>
                </div>

                <div className="flex flex-col lg:flex-row items-stretch gap-3">
                  {laneSteps.map((step, idx) => {
                    const isSelected = step.id === activeGeneralStep.id;
                    return (
                      <React.Fragment key={step.id}>
                        <button
                          type="button"
                          onClick={() => setSelectedStepId(step.id)}
                          className={`flex-1 text-left rounded-lg border p-4 transition-all flex flex-col justify-between ${
                            isSelected
                              ? 'border-[#002D62] bg-blue-50/70 ring-1 ring-[#002D62]'
                              : 'border-slate-200 bg-slate-50/50 hover:bg-white hover:border-slate-300'
                          }`}
                        >
                          <div>
                            <div className="flex items-center justify-between gap-2 text-[11px] font-semibold">
                              <span className="text-[#CE1126]">PASO 0{step.stepNumber}</span>
                              <span
                                className={
                                  step.status === 'active'
                                    ? 'text-emerald-700'
                                    : step.status === 'attention'
                                    ? 'text-amber-700'
                                    : 'text-slate-500'
                                }
                              >
                                {step.status === 'active'
                                  ? 'Activo'
                                  : step.status === 'attention'
                                  ? 'Por completar'
                                  : 'Pendiente'}
                              </span>
                            </div>
                            <div className="text-sm font-bold text-slate-900 mt-1">{step.title}</div>
                            <p className="text-xs text-slate-600 mt-1 leading-relaxed">{step.shortDesc}</p>
                          </div>
                          <div className="mt-3 pt-2 border-t border-slate-200/80 text-[11px] font-mono text-[#002D62] font-semibold">
                            {step.metricText}
                          </div>
                        </button>
                        {idx < laneSteps.length - 1 && (
                          <div className="hidden lg:flex items-center justify-center text-slate-400 shrink-0">
                            <ArrowRight className="h-5 w-5" />
                          </div>
                        )}
                      </React.Fragment>
                    );
                  })}
                </div>
              </div>
            );
          })}

          <div className="rounded-lg border border-slate-200 bg-white p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4">
              <div>
                <div className="text-xs font-semibold text-[#CE1126]">
                  FICHA DE PROCESO · PASO 0{activeGeneralStep.stepNumber} · Responsable: {activeGeneralStep.owner}
                </div>
                <h3 className="text-lg font-bold text-slate-900 mt-0.5">{activeGeneralStep.title}</h3>
              </div>
              <button
                type="button"
                onClick={() => onNavigate(activeGeneralStep.targetSection)}
                className="inline-flex items-center gap-1.5 rounded-md bg-[#002D62] px-4 py-2 text-xs font-semibold text-white hover:bg-blue-900"
              >
                Abrir módulo correspondiente <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-5 text-xs">
              <div className="rounded-md bg-slate-50 border border-slate-200 p-4 space-y-2">
                <div className="font-bold text-slate-900 flex items-center gap-1.5">
                  <Info className="h-3.5 w-3.5 text-[#002D62]" /> Entradas del Proceso
                </div>
                <ul className="space-y-1 text-slate-700 list-disc pl-4">
                  {activeGeneralStep.inputs.map((inp) => (
                    <li key={inp}>{inp}</li>
                  ))}
                </ul>
              </div>
              <div className="rounded-md bg-slate-50 border border-slate-200 p-4 space-y-2">
                <div className="font-bold text-slate-900 flex items-center gap-1.5">
                  <ArrowRight className="h-3.5 w-3.5 text-emerald-700" /> Salidas / Entregables
                </div>
                <ul className="space-y-1 text-slate-700 list-disc pl-4">
                  {activeGeneralStep.outputs.map((out) => (
                    <li key={out}>{out}</li>
                  ))}
                </ul>
              </div>
              <div className="rounded-md bg-slate-50 border border-slate-200 p-4 space-y-2">
                <div className="font-bold text-slate-900 flex items-center gap-1.5">
                  <CheckCircle2 className="h-3.5 w-3.5 text-[#CE1126]" /> Puntos de Control (KPIs)
                </div>
                <ul className="space-y-1 text-slate-700 list-disc pl-4">
                  {activeGeneralStep.controls.map((ctrl) => (
                    <li key={ctrl}>{ctrl}</li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
