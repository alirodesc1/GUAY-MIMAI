import React, { useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  Eye,
  FileText,
  FileUp,
  History,
  Image as ImageIcon,
  Plus,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { GuayMimaiDatabase, RecipeDocument, RecipeIngredientLine } from '../types/fb';
import { ComputedRecipeMetrics, ProductPriceMetrics, formatEUR, formatPct, round2 } from '../engine/calculations';
import { exportRowsToExcel } from '../utils/exporters';

export function EscandallosModule({
  db,
  selectedMenuItemId,
  onSelectMenuItem,
  recipeMetrics,
  priceMetrics,
  onUpdateDb,
}: {
  db: GuayMimaiDatabase;
  selectedMenuItemId: string;
  onSelectMenuItem: (id: string) => void;
  recipeMetrics: Record<string, ComputedRecipeMetrics>;
  priceMetrics: Record<string, ProductPriceMetrics>;
  onUpdateDb: (updater: (prev: GuayMimaiDatabase) => GuayMimaiDatabase) => void;
}) {
  const activeItem =
    db.menuItems.find((m) => m.id === selectedMenuItemId) ?? db.menuItems[0];
  const activeMetrics = activeItem ? recipeMetrics[activeItem.id] : undefined;

  const [ingForm, setIngForm] = useState({
    productId: '',
    ingredientName: '',
    supplierName: '',
    purchaseUnit: 'kg',
    purchasePrice: '',
    edibleYieldPct: '100',
    recipeQuantity: '',
    unitConversionFactor: '1',
  });

  const [versionLabel, setVersionLabel] = useState('');
  const [docNote, setDocNote] = useState('');
  const [docDragging, setDocDragging] = useState(false);
  const [docUploading, setDocUploading] = useState(false);
  const [docError, setDocError] = useState('');
  const [docStatus, setDocStatus] = useState('');
  const [extractingDocId, setExtractingDocId] = useState<string | null>(null);
  const [viewerDocId, setViewerDocId] = useState<string | null>(null);
  const [lightboxImage, setLightboxImage] = useState<{ url: string; title: string } | null>(null);
  const [extractedRecipePreview, setExtractedRecipePreview] = useState<{
    docId: string;
    menuItemId: string;
    filename: string;
    sellingPrice?: number | null;
    totalRecipeCost?: number | null;
    ingredients: Array<{
      ingredientName: string;
      recipeQuantity: number;
      purchaseUnit?: string;
      purchasePrice?: number | null;
      edibleYieldPct?: number | null;
    }>;
  } | null>(null);

  const readFileAsBase64 = (file: File): Promise<string> =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const res = String(reader.result || '');
        const idx = res.indexOf(',');
        resolve(idx >= 0 ? res.slice(idx + 1) : res);
      };
      reader.onerror = () => reject(new Error('No se pudo leer el archivo.'));
      reader.readAsDataURL(file);
    });

  const handleUploadDishFiles = async (files: FileList | File[]) => {
    if (!activeItem) return;
    const list = Array.from(files);
    if (list.length === 0) return;

    setDocError('');
    setDocStatus('');
    setDocUploading(true);

    try {
      const uploadedDocs: RecipeDocument[] = [];
      for (const file of list) {
        const lower = file.name.toLowerCase();
        const isAllowed =
          file.type === 'application/pdf' ||
          file.type.startsWith('image/') ||
          /\.(pdf|png|jpg|jpeg|webp)$/i.test(lower);
        if (!isAllowed) {
          throw new Error(`Formato no compatible en "${file.name}". Use PDF o imagen (PNG, JPG, WEBP).`);
        }
        const base64 = await readFileAsBase64(file);
        const res = await fetch('/api/recipe-docs', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            filename: file.name,
            mimeType: file.type || (lower.endsWith('.pdf') ? 'application/pdf' : 'image/png'),
            base64,
          }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(data.error || `No se pudo subir "${file.name}".`);
        }
        uploadedDocs.push({
          id: data.id,
          menuItemId: activeItem.id,
          filename: file.name,
          storedFilename: data.storedFilename,
          mimeType: data.mimeType,
          sizeBytes: data.sizeBytes,
          uploadedAt: data.uploadedAt,
          notes: docNote.trim() || undefined,
        });
      }

      const targetItemId = activeItem.id;
      onUpdateDb((prev) => ({
        ...prev,
        menuItems: prev.menuItems.map((m) =>
          m.id === targetItemId
            ? { ...m, documents: [...uploadedDocs, ...(m.documents ?? [])] }
            : m,
        ),
      }));
      setDocNote('');
      setDocStatus(
        uploadedDocs.length === 1
          ? `Archivo "${uploadedDocs[0].filename}" guardado para ${activeItem.name}.`
          : `Se guardaron ${uploadedDocs.length} archivos para ${activeItem.name}.`,
      );
    } catch (err) {
      setDocError(err instanceof Error ? err.message : 'Error subiendo archivo al escandallo.');
    } finally {
      setDocUploading(false);
    }
  };

  const handleExtractDishDoc = async (doc: RecipeDocument) => {
    if (!activeItem) return;
    setDocError('');
    setDocStatus('');
    setExtractingDocId(doc.id);
    try {
      const res = await fetch('/api/recipe-docs/extract', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          storedFilename: doc.storedFilename,
          mimeType: doc.mimeType,
          dishName: activeItem.name,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || 'No se pudo analizar el documento.');
      }
      const ings = Array.isArray(data.ingredients) ? data.ingredients : [];
      if (ings.length === 0 && typeof data.totalRecipeCost !== 'number') {
        setDocError(`No se detectaron ingredientes ni costes legibles en "${doc.filename}".`);
        return;
      }
      setExtractedRecipePreview({
        docId: doc.id,
        menuItemId: activeItem.id,
        filename: doc.filename,
        sellingPrice: typeof data.sellingPrice === 'number' ? data.sellingPrice : null,
        totalRecipeCost: typeof data.totalRecipeCost === 'number' ? data.totalRecipeCost : null,
        ingredients: ings,
      });
    } catch (err) {
      setDocError(err instanceof Error ? err.message : 'Error leyendo el documento.');
    } finally {
      setExtractingDocId(null);
    }
  };

  const handleApplyExtractedRecipe = () => {
    if (!extractedRecipePreview) return;
    const { menuItemId, ingredients, totalRecipeCost, sellingPrice, filename } = extractedRecipePreview;

    onUpdateDb((prev) => ({
      ...prev,
      menuItems: prev.menuItems.map((m) => {
        if (m.id !== menuItemId) return m;
        const mappedLines: RecipeIngredientLine[] = ingredients
          .filter((ig) => ig.ingredientName?.trim() && ig.recipeQuantity > 0)
          .map((ig, idx) => {
            const matchedProd = prev.products.find(
              (p) => p.name.toLowerCase().trim() === ig.ingredientName.toLowerCase().trim(),
            );
            const rawUnit = (ig.purchaseUnit || matchedProd?.baseUnit || 'kg').toLowerCase();
            const unit =
              rawUnit === 'g' || rawUnit === 'gr'
                ? 'g'
                : rawUnit === 'l'
                ? 'L'
                : rawUnit === 'ml'
                ? 'ml'
                : rawUnit === 'ud' || rawUnit === 'uds'
                ? 'ud'
                : 'kg';
            const yieldPct = Math.max(
              1,
              Math.min(100, typeof ig.edibleYieldPct === 'number' ? ig.edibleYieldPct : 100),
            );
            const price =
              typeof ig.purchasePrice === 'number' && Number.isFinite(ig.purchasePrice)
                ? round2(ig.purchasePrice)
                : matchedProd?.manualReferencePrice ?? null;
            return {
              id: `ing-doc-${Date.now()}-${idx}`,
              productId: matchedProd?.id,
              ingredientName: matchedProd ? matchedProd.name : ig.ingredientName.trim(),
              purchaseUnit: matchedProd ? matchedProd.baseUnit : unit,
              purchasePrice: price,
              priceSource: price !== null ? 'manual_estimate' : 'missing',
              purchaseQuantity: 1,
              edibleYieldPct: yieldPct,
              wastePct: round2(100 - yieldPct),
              recipeQuantity: ig.recipeQuantity,
              unitConversionFactor:
                matchedProd?.baseUnit === 'kg' && unit === 'g'
                  ? 1000
                  : matchedProd?.baseUnit === 'L' && unit === 'ml'
                  ? 1000
                  : 1,
            };
          });

        return {
          ...m,
          sellingPrice:
            sellingPrice !== null && sellingPrice !== undefined ? round2(sellingPrice) : m.sellingPrice,
          preliminaryRecipeCost:
            totalRecipeCost !== null && totalRecipeCost !== undefined
              ? round2(totalRecipeCost)
              : m.preliminaryRecipeCost,
          useDynamicIngredients: mappedLines.length > 0 ? true : m.useDynamicIngredients,
          ingredients: mappedLines.length > 0 ? mappedLines : m.ingredients,
          notes: `Escandallo actualizado desde "${filename}"`,
        };
      }),
    }));

    setDocStatus(`Escandallo actualizado desde "${filename}".`);
    setExtractedRecipePreview(null);
  };

  const handleDeleteDishDoc = async (menuItemId: string, doc: RecipeDocument) => {
    try {
      await fetch(`/api/recipe-docs/${encodeURIComponent(doc.storedFilename)}`, {
        method: 'DELETE',
      });
    } catch {
      // Ignore if file already missing
    }
    onUpdateDb((prev) => ({
      ...prev,
      menuItems: prev.menuItems.map((m) =>
        m.id === menuItemId
          ? { ...m, documents: (m.documents ?? []).filter((d) => d.id !== doc.id) }
          : m,
      ),
    }));
    if (viewerDocId === doc.id) setViewerDocId(null);
    if (extractedRecipePreview?.docId === doc.id) setExtractedRecipePreview(null);
  };

  const handleAddIngredient = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeItem) return;
    const prod = ingForm.productId
      ? db.products.find((p) => p.id === ingForm.productId)
      : undefined;
    const name = prod ? prod.name : ingForm.ingredientName.trim();
    const qty = Number(ingForm.recipeQuantity);
    if (!name || !(qty > 0)) return;

    const yieldPct = Math.max(1, Math.min(100, Number(ingForm.edibleYieldPct) || 100));
    const conv = Math.max(0.0001, Number(ingForm.unitConversionFactor) || 1);
    const manualPrice = ingForm.purchasePrice !== '' ? Number(ingForm.purchasePrice) : null;
    const pm = prod ? priceMetrics[prod.id] : undefined;

    const newLine: RecipeIngredientLine = {
      id: `ing-${Date.now()}`,
      productId: prod?.id,
      ingredientName: name,
      supplierName: ingForm.supplierName.trim() || undefined,
      purchaseUnit: prod ? prod.baseUnit : ingForm.purchaseUnit,
      purchasePrice: manualPrice,
      priceSource:
        pm?.weightedAvgNetPrice !== null && pm?.weightedAvgNetPrice !== undefined
          ? 'weighted_avg_purchase'
          : manualPrice !== null
          ? 'manual_estimate'
          : 'missing',
      purchaseQuantity: 1,
      edibleYieldPct: yieldPct,
      wastePct: 100 - yieldPct,
      recipeQuantity: qty,
      unitConversionFactor: conv,
    };

    onUpdateDb((prev) => ({
      ...prev,
      menuItems: prev.menuItems.map((m) =>
        m.id === activeItem.id
          ? {
              ...m,
              useDynamicIngredients: true,
              ingredients: [...m.ingredients, newLine],
            }
          : m,
      ),
    }));

    setIngForm({
      productId: '',
      ingredientName: '',
      supplierName: '',
      purchaseUnit: 'kg',
      purchasePrice: '',
      edibleYieldPct: '100',
      recipeQuantity: '',
      unitConversionFactor: '1',
    });
  };

  const handleSaveSnapshot = () => {
    if (!activeItem || !activeMetrics || activeMetrics.recipeCost === null) return;
    const label = versionLabel.trim() || `Revisión ${new Date().toISOString().slice(0, 10)}`;
    onUpdateDb((prev) => ({
      ...prev,
      menuItems: prev.menuItems.map((m) =>
        m.id === activeItem.id
          ? {
              ...m,
              versionHistory: [
                {
                  id: `ver-${Date.now()}`,
                  versionLabel: label,
                  savedAt: new Date().toISOString(),
                  totalCost: activeMetrics.recipeCost!,
                  sellingPrice: activeMetrics.sellingPrice,
                  foodCostPct: activeMetrics.foodCostPct,
                  notes:
                    activeMetrics.costSource === 'preliminary_reference'
                      ? 'Cifra preliminar de referencia'
                      : 'Escandallo dinámico por ingredientes',
                  ingredientsSnapshot: activeItem.ingredients,
                },
                ...m.versionHistory,
              ],
            }
          : m,
      ),
    }));
    setVersionLabel('');
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900">Escandallos y Costes de Receta</h2>
          <p className="text-sm text-slate-600">
            Ajuste de rendimiento comestible, mermas de preparación y actualización automática ante cambios de precio de compra.
          </p>
        </div>
        <button
          type="button"
          onClick={() =>
            exportRowsToExcel(
              [
                {
                  sheetName: 'Resumen_Escandallos',
                  rows: db.menuItems.map((m) => {
                    const rm = recipeMetrics[m.id];
                    return {
                      Producto: m.name,
                      Categoria: m.category,
                      PVP_EUR: m.sellingPrice ?? 'Por configurar',
                      Coste_Receta_EUR: rm?.recipeCost ?? 'Sin escandallo',
                      Origen_Coste:
                        rm?.costSource === 'dynamic_ingredients'
                          ? 'Ingredientes dinámicos'
                          : rm?.costSource === 'preliminary_reference'
                          ? 'Referencia preliminar'
                          : 'Sin configurar',
                      Food_Cost_Pct: rm?.foodCostPct ?? 'N/D',
                      Margen_Bruto_EUR: rm?.grossProfit ?? 'N/D',
                      Margen_Pct: rm?.grossMarginPct ?? 'N/D',
                    };
                  }),
                },
              ],
              'guay_mimai_escandallos.xlsx',
            )
          }
          className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700"
        >
          <Download className="h-4 w-4" />
          Exportar Escandallos
        </button>
      </div>

      {/* Overview table of all menu items */}
      <div className="rounded-lg border border-slate-200 bg-white overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="bg-slate-50 text-xs text-slate-600 border-b border-slate-200">
            <tr>
              <th className="px-4 py-2.5 font-medium">Producto</th>
              <th className="px-4 py-2.5 font-medium">Categoría</th>
              <th className="px-4 py-2.5 font-medium text-right">PVP</th>
              <th className="px-4 py-2.5 font-medium text-right">Coste Receta</th>
              <th className="px-4 py-2.5 font-medium">Origen coste</th>
              <th className="px-4 py-2.5 font-medium text-right">Food Cost %</th>
              <th className="px-4 py-2.5 font-medium text-right">Margen Bruto</th>
              <th className="px-4 py-2.5 font-medium text-right">PDF / Img</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {db.menuItems.map((m) => {
              const rm = recipeMetrics[m.id];
              const isSelected = activeItem?.id === m.id;
              const docsCount = m.documents?.length ?? 0;
              return (
                <tr
                  key={m.id}
                  onClick={() => {
                    onSelectMenuItem(m.id);
                    setViewerDocId(null);
                    setDocError('');
                    setDocStatus('');
                  }}
                  className={`cursor-pointer transition-colors ${
                    isSelected ? 'bg-blue-50/70' : 'hover:bg-slate-50'
                  }`}
                >
                  <td className="px-4 py-2.5 font-semibold text-slate-900">{m.name}</td>
                  <td className="px-4 py-2.5 text-xs text-slate-600">{m.category}</td>
                  <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                    {m.sellingPrice !== null ? formatEUR(m.sellingPrice) : '—'}
                    {m.priceStatus === 'to_confirm' && (
                      <div className="text-[11px] font-sans text-amber-700">Por confirmar</div>
                    )}
                    {m.priceStatus === 'to_configure' && (
                      <div className="text-[11px] font-sans text-slate-400">Por configurar</div>
                    )}
                  </td>
                  <td className="px-4 py-2.5 text-right font-mono tabular-nums font-semibold">
                    {formatEUR(rm?.recipeCost)}
                  </td>
                  <td className="px-4 py-2.5 text-xs">
                    {rm?.costSource === 'dynamic_ingredients' ? (
                      <span className="text-emerald-700 font-medium">Dinámico ({m.ingredients.length} ing.)</span>
                    ) : rm?.costSource === 'preliminary_reference' ? (
                      <span className="text-amber-700 font-medium">Preliminar editable</span>
                    ) : (
                      <span className="text-slate-400">Sin escandallo</span>
                    )}
                  </td>
                  <td
                    className={`px-4 py-2.5 text-right font-mono tabular-nums font-semibold ${
                      rm?.foodCostPct && rm.foodCostPct > db.businessConfig.alertThresholds.maxFoodCostPct
                        ? 'text-[#CE1126]'
                        : 'text-slate-900'
                    }`}
                  >
                    {formatPct(rm?.foodCostPct)}
                  </td>
                  <td className="px-4 py-2.5 text-right font-mono tabular-nums font-semibold text-[#002D62]">
                    {formatEUR(rm?.grossProfit)}
                  </td>
                  <td className="px-4 py-2.5 text-right text-xs font-mono">
                    {docsCount > 0 ? (
                      <span className="rounded bg-blue-50 border border-blue-200 px-1.5 py-0.5 text-[#002D62] font-semibold">
                        {docsCount}
                      </span>
                    ) : (
                      <span className="text-slate-400">0</span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Selected Recipe Technical Sheet */}
      {activeItem && activeMetrics && (
        <div className="rounded-lg border border-slate-200 bg-white p-6 space-y-6">
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-4">
            <div>
              <div className="text-xs text-slate-500">
                Ficha técnica de escandallo · {activeItem.category} · Ración: {activeItem.portionSize}
              </div>
              <h3 className="text-lg font-bold text-slate-900 mt-0.5">{activeItem.name}</h3>
              {activeItem.notes && <p className="text-xs text-slate-600 mt-1">{activeItem.notes}</p>}
            </div>

            <div className="flex flex-wrap items-center gap-4">
              {activeItem.preliminaryRecipeCost !== null && (
                <div className="text-xs">
                  <label className="block text-slate-500 mb-1">Modo de cálculo</label>
                  <select
                    value={activeItem.useDynamicIngredients ? 'dynamic' : 'preliminary'}
                    onChange={(e) =>
                      onUpdateDb((prev) => ({
                        ...prev,
                        menuItems: prev.menuItems.map((m) =>
                          m.id === activeItem.id
                            ? { ...m, useDynamicIngredients: e.target.value === 'dynamic' }
                            : m,
                        ),
                      }))
                    }
                    className="rounded-md border border-slate-200 px-2.5 py-1.5 text-xs"
                  >
                    <option value="preliminary">
                      Referencia preliminar ({formatEUR(activeItem.preliminaryRecipeCost)})
                    </option>
                    <option value="dynamic">Suma dinámica de ingredientes</option>
                  </select>
                </div>
              )}
              <div>
                <label className="block text-xs text-slate-500 mb-1">PVP (€)</label>
                <input
                  type="number"
                  step="0.01"
                  value={activeItem.sellingPrice ?? ''}
                  placeholder="Sin definir"
                  onChange={(e) => {
                    const val = e.target.value === '' ? null : Number(e.target.value);
                    onUpdateDb((prev) => ({
                      ...prev,
                      menuItems: prev.menuItems.map((m) =>
                        m.id === activeItem.id
                          ? {
                              ...m,
                              sellingPrice: val,
                              priceStatus: val !== null ? 'confirmed' : 'to_configure',
                            }
                          : m,
                      ),
                    }));
                  }}
                  className="w-24 rounded-md border border-slate-200 px-2.5 py-1.5 text-sm font-mono text-right"
                />
              </div>
              {activeItem.preliminaryRecipeCost !== null && !activeItem.useDynamicIngredients && (
                <div>
                  <label className="block text-xs text-slate-500 mb-1">Coste preliminar (€)</label>
                  <input
                    type="number"
                    step="0.01"
                    value={activeItem.preliminaryRecipeCost}
                    onChange={(e) => {
                      const val = e.target.value === '' ? null : Number(e.target.value);
                      onUpdateDb((prev) => ({
                        ...prev,
                        menuItems: prev.menuItems.map((m) =>
                          m.id === activeItem.id ? { ...m, preliminaryRecipeCost: val } : m,
                        ),
                      }));
                    }}
                    className="w-24 rounded-md border border-slate-200 px-2.5 py-1.5 text-sm font-mono text-right"
                  />
                </div>
              )}
            </div>
          </div>

          {/* Recipe KPI Summary */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="rounded-md border border-slate-200 p-3.5">
              <div className="text-xs text-slate-500">Coste por ración</div>
              <div className="mt-1 text-xl font-bold font-mono tabular-nums text-slate-900">
                {formatEUR(activeMetrics.recipeCost)}
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5">
                {activeMetrics.costSource === 'preliminary_reference'
                  ? 'Dato preliminar editable'
                  : activeMetrics.costSource === 'dynamic_ingredients'
                  ? 'Calculado desde ingredientes'
                  : 'Pendiente de ingredientes'}
              </div>
            </div>
            <div className="rounded-md border border-slate-200 p-3.5">
              <div className="text-xs text-slate-500">Food Cost %</div>
              <div
                className={`mt-1 text-xl font-bold font-mono tabular-nums ${
                  activeMetrics.foodCostPct && activeMetrics.foodCostPct > db.businessConfig.alertThresholds.maxFoodCostPct
                    ? 'text-[#CE1126]'
                    : 'text-emerald-700'
                }`}
              >
                {formatPct(activeMetrics.foodCostPct)}
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5">
                Objetivo máx: {db.businessConfig.alertThresholds.maxFoodCostPct}%
              </div>
            </div>
            <div className="rounded-md border border-slate-200 p-3.5">
              <div className="text-xs text-slate-500">Margen bruto / ración</div>
              <div className="mt-1 text-xl font-bold font-mono tabular-nums text-[#002D62]">
                {formatEUR(activeMetrics.grossProfit)}
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5">PVP - Coste de receta</div>
            </div>
            <div className="rounded-md border border-slate-200 p-3.5">
              <div className="text-xs text-slate-500">Margen bruto %</div>
              <div className="mt-1 text-xl font-bold font-mono tabular-nums text-slate-900">
                {formatPct(activeMetrics.grossMarginPct)}
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5">Contribución sobre venta</div>
            </div>
          </div>

          {/* Add ingredient form */}
          <form onSubmit={handleAddIngredient} className="rounded-md bg-slate-50 border border-slate-200 p-4 space-y-3">
            <div className="text-xs font-semibold text-slate-800">
              Añadir ingrediente al escandallo (con ajuste de rendimiento y merma)
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5">
              <select
                value={ingForm.productId}
                onChange={(e) => {
                  const p = db.products.find((pr) => pr.id === e.target.value);
                  setIngForm({
                    ...ingForm,
                    productId: e.target.value,
                    ingredientName: p ? p.name : ingForm.ingredientName,
                    purchaseUnit: p ? p.baseUnit : ingForm.purchaseUnit,
                  });
                }}
                className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
              >
                <option value="">-- Vincular artículo del catálogo --</option>
                {db.products.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.baseUnit})
                  </option>
                ))}
              </select>
              <input
                placeholder="O nombre manual ingrediente"
                value={ingForm.ingredientName}
                disabled={Boolean(ingForm.productId)}
                onChange={(e) => setIngForm({ ...ingForm, ingredientName: e.target.value })}
                className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs disabled:bg-slate-100"
              />
              <input
                type="number"
                step="0.001"
                min="0.001"
                required
                placeholder="Cant. neta receta"
                value={ingForm.recipeQuantity}
                onChange={(e) => setIngForm({ ...ingForm, recipeQuantity: e.target.value })}
                className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-mono"
              />
              <input
                type="number"
                min="1"
                max="100"
                placeholder="Rendimiento %"
                title="Porcentaje comestible aprovechable (ej. 85%)"
                value={ingForm.edibleYieldPct}
                onChange={(e) => setIngForm({ ...ingForm, edibleYieldPct: e.target.value })}
                className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-mono"
              />
              <input
                type="number"
                step="0.0001"
                placeholder="Factor conv. (1 ó 1000 si g)"
                title="Ej. si compra en kg y receta en g, factor 1000"
                value={ingForm.unitConversionFactor}
                onChange={(e) => setIngForm({ ...ingForm, unitConversionFactor: e.target.value })}
                className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-mono"
              />
              <input
                type="number"
                step="0.01"
                placeholder="Precio ref. (€) si sin factura"
                value={ingForm.purchasePrice}
                onChange={(e) => setIngForm({ ...ingForm, purchasePrice: e.target.value })}
                className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-mono"
              />
            </div>
            <div className="flex justify-end">
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 rounded-md bg-[#002D62] px-3.5 py-1.5 text-xs font-medium text-white"
              >
                <Plus className="h-3.5 w-3.5" />
                Agregar línea
              </button>
            </div>
          </form>

          {/* Ingredients Breakdown Table */}
          <div className="overflow-x-auto border border-slate-200 rounded-md">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                <tr>
                  <th className="px-3 py-2 font-medium">Ingrediente</th>
                  <th className="px-3 py-2 font-medium text-right">Precio Compra</th>
                  <th className="px-3 py-2 font-medium">Origen Precio</th>
                  <th className="px-3 py-2 font-medium text-right">Rend. / Merma</th>
                  <th className="px-3 py-2 font-medium text-right">Cant. Neta</th>
                  <th className="px-3 py-2 font-medium text-right">Cant. Bruta Req.</th>
                  <th className="px-3 py-2 font-medium text-right">Coste Línea</th>
                  <th className="px-3 py-2 font-medium text-right">Quitar</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {activeMetrics.resolvedIngredients.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="px-4 py-6 text-center text-slate-500">
                      Este producto aún no tiene líneas de ingredientes desglosadas. Agregue ingredientes arriba para activar el coste dinámico ligado a compras.
                    </td>
                  </tr>
                ) : (
                  activeMetrics.resolvedIngredients.map((line) => (
                    <tr key={line.id}>
                      <td className="px-3 py-2 font-medium text-slate-900">{line.ingredientName}</td>
                      <td className="px-3 py-2 text-right font-mono tabular-nums">
                        {line.purchasePrice !== null
                          ? `${formatEUR(line.purchasePrice)}/${line.purchaseUnit}`
                          : 'Sin precio'}
                      </td>
                      <td className="px-3 py-2">
                        {line.priceSource === 'weighted_avg_purchase'
                          ? 'PMP Facturas'
                          : line.priceSource === 'manual_estimate'
                          ? 'Estimado manual'
                          : 'Falta precio'}
                      </td>
                      <td className="px-3 py-2 text-right font-mono tabular-nums">
                        {line.edibleYieldPct}% / {line.wastePct}%
                      </td>
                      <td className="px-3 py-2 text-right font-mono tabular-nums">{line.recipeQuantity}</td>
                      <td className="px-3 py-2 text-right font-mono tabular-nums">{line.grossQuantityRequired}</td>
                      <td className="px-3 py-2 text-right font-mono tabular-nums font-semibold">
                        {formatEUR(line.lineCost)}
                      </td>
                      <td className="px-3 py-2 text-right">
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateDb((prev) => ({
                              ...prev,
                              menuItems: prev.menuItems.map((m) =>
                                m.id === activeItem.id
                                  ? {
                                      ...m,
                                      ingredients: m.ingredients.filter((x) => x.id !== line.id),
                                    }
                                  : m,
                              ),
                            }))
                          }
                          className="text-slate-400 hover:text-red-700"
                        >
                          <Trash2 className="h-3.5 w-3.5 inline" />
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {/* Per-Dish PDF & Image Attachments */}
          <div className="border-t border-slate-200 pt-5 space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h4 className="text-sm font-bold text-[#002D62] flex items-center gap-1.5">
                  <FileUp className="h-4 w-4 text-[#CE1126]" />
                  PDF e Imágenes del Plato — {activeItem.name}
                </h4>
                <p className="text-xs text-slate-600">
                  Suba fichas técnicas en PDF, fotos de emplatado o capturas de escandallo exclusivas para{' '}
                  <strong>{activeItem.name}</strong>.
                </p>
              </div>
              <span className="text-xs font-mono text-slate-500">
                {(activeItem.documents ?? []).length}{' '}
                {(activeItem.documents ?? []).length === 1 ? 'archivo adjunto' : 'archivos adjuntos'}
              </span>
            </div>

            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDocDragging(true);
              }}
              onDragLeave={() => setDocDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDocDragging(false);
                if (e.dataTransfer.files?.length) {
                  void handleUploadDishFiles(e.dataTransfer.files);
                }
              }}
              className={`rounded-lg border-2 border-dashed p-3.5 transition-colors flex flex-wrap items-center justify-between gap-3 ${
                docDragging ? 'border-[#CE1126] bg-red-50/40' : 'border-slate-300 bg-slate-50/50'
              }`}
            >
              <div className="flex flex-wrap items-center gap-2.5 flex-1 min-w-[240px]">
                <input
                  type="text"
                  value={docNote}
                  onChange={(e) => setDocNote(e.target.value)}
                  placeholder={`Nota para ${activeItem.name} (ej: Foto emplatado / Ficha cocina)`}
                  className="flex-1 min-w-[200px] rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs"
                />
                <label className="inline-flex items-center gap-1.5 cursor-pointer rounded-md bg-[#002D62] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-blue-900 shrink-0">
                  <FileUp className="h-3.5 w-3.5" />
                  <span>{docUploading ? 'Subiendo...' : 'Subir PDF o Imagen'}</span>
                  <input
                    type="file"
                    multiple
                    disabled={docUploading}
                    accept=".pdf,.png,.jpg,.jpeg,.webp,application/pdf,image/png,image/jpeg,image/webp"
                    onChange={(e) => {
                      if (e.target.files?.length) {
                        void handleUploadDishFiles(e.target.files);
                        e.target.value = '';
                      }
                    }}
                    className="hidden"
                  />
                </label>
              </div>
              <span className="text-[11px] text-slate-500">
                Arrastre archivos .PDF, .PNG, .JPG o .WEBP para {activeItem.name}
              </span>
            </div>

            {docError && (
              <div className="flex items-center gap-2 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>{docError}</span>
              </div>
            )}
            {docStatus && (
              <div className="flex items-center gap-2 rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <span>{docStatus}</span>
              </div>
            )}

            {extractedRecipePreview && extractedRecipePreview.menuItemId === activeItem.id && (
              <div className="rounded-md border border-blue-200 bg-blue-50/40 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs font-bold text-[#002D62] flex items-center gap-1.5">
                    <Sparkles className="h-4 w-4 text-[#CE1126]" />
                    Escandallo detectado en &ldquo;{extractedRecipePreview.filename}&rdquo; (
                    {extractedRecipePreview.ingredients.length} ingredientes)
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handleApplyExtractedRecipe}
                      className="rounded bg-[#CE1126] px-3 py-1 text-xs font-semibold text-white hover:bg-red-700"
                    >
                      Aplicar al escandallo de {activeItem.name}
                    </button>
                    <button
                      type="button"
                      onClick={() => setExtractedRecipePreview(null)}
                      className="text-xs text-slate-500 hover:text-slate-800"
                    >
                      Cerrar
                    </button>
                  </div>
                </div>
                {extractedRecipePreview.ingredients.length > 0 && (
                  <div className="overflow-x-auto rounded border border-slate-200 bg-white">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                        <tr>
                          <th className="px-3 py-1.5">Ingrediente</th>
                          <th className="px-3 py-1.5 text-right">Cantidad</th>
                          <th className="px-3 py-1.5">Unidad</th>
                          <th className="px-3 py-1.5 text-right">Precio ref.</th>
                          <th className="px-3 py-1.5 text-right">Rend. %</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {extractedRecipePreview.ingredients.map((ig, i) => (
                          <tr key={`${ig.ingredientName}-${i}`}>
                            <td className="px-3 py-1.5 font-medium text-slate-900">{ig.ingredientName}</td>
                            <td className="px-3 py-1.5 text-right font-mono">{ig.recipeQuantity}</td>
                            <td className="px-3 py-1.5 text-slate-600">{ig.purchaseUnit || 'kg'}</td>
                            <td className="px-3 py-1.5 text-right font-mono">
                              {formatEUR(ig.purchasePrice ?? null)}
                            </td>
                            <td className="px-3 py-1.5 text-right font-mono">
                              {ig.edibleYieldPct ?? 100}%
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}

            {(activeItem.documents ?? []).length === 0 ? (
              <p className="text-xs text-slate-500">
                Aún no hay PDFs ni imágenes subidos para {activeItem.name}.
              </p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {(activeItem.documents ?? []).map((doc) => {
                  const isPdf =
                    doc.mimeType === 'application/pdf' || doc.filename.toLowerCase().endsWith('.pdf');
                  const inlineUrl = `/api/recipe-docs/${encodeURIComponent(doc.storedFilename)}?inline=1`;
                  const isPdfOpen = viewerDocId === doc.id;

                  return (
                    <div
                      key={doc.id}
                      className="rounded-md border border-slate-200 bg-white p-3 space-y-2.5"
                    >
                      <div className="flex items-start justify-between gap-2 text-xs">
                        <div className="flex items-start gap-2.5 min-w-0">
                          {isPdf ? (
                            <FileText className="h-4 w-4 text-[#CE1126] shrink-0 mt-0.5" />
                          ) : (
                            <ImageIcon className="h-4 w-4 text-[#002D62] shrink-0 mt-0.5" />
                          )}
                          <div className="min-w-0">
                            <div className="font-semibold text-slate-900 truncate">{doc.filename}</div>
                            <div className="text-[11px] text-slate-500">
                              {doc.uploadedAt.slice(0, 10)} · {(doc.sizeBytes / 1024).toFixed(1)} KB
                              {doc.notes ? ` · ${doc.notes}` : ''}
                            </div>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => void handleDeleteDishDoc(activeItem.id, doc)}
                          className="p-1 text-slate-400 hover:text-red-700"
                          title="Eliminar archivo"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>

                      {!isPdf && (
                        <button
                          type="button"
                          onClick={() => setLightboxImage({ url: inlineUrl, title: `${activeItem.name} — ${doc.filename}` })}
                          className="block w-full overflow-hidden rounded border border-slate-200 bg-slate-50 group"
                        >
                          <img
                            src={inlineUrl}
                            alt={doc.filename}
                            className="w-full h-40 object-cover group-hover:opacity-95 transition-opacity"
                          />
                        </button>
                      )}

                      <div className="flex flex-wrap items-center gap-2 text-[11px]">
                        <button
                          type="button"
                          disabled={extractingDocId === doc.id}
                          onClick={() => void handleExtractDishDoc(doc)}
                          className="inline-flex items-center gap-1 rounded bg-[#CE1126] px-2.5 py-1 font-semibold text-white hover:bg-red-700 disabled:opacity-50"
                        >
                          <Sparkles className="h-3 w-3" />
                          {extractingDocId === doc.id ? 'Leyendo...' : 'Extraer escandallo'}
                        </button>
                        {isPdf ? (
                          <button
                            type="button"
                            onClick={() => setViewerDocId(isPdfOpen ? null : doc.id)}
                            className="inline-flex items-center gap-1 rounded border border-slate-200 px-2.5 py-1 font-medium text-slate-700 hover:bg-slate-50"
                          >
                            <Eye className="h-3 w-3" />
                            {isPdfOpen ? 'Ocultar PDF' : 'Ver PDF'}
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() =>
                              setLightboxImage({ url: inlineUrl, title: `${activeItem.name} — ${doc.filename}` })
                            }
                            className="inline-flex items-center gap-1 rounded border border-slate-200 px-2.5 py-1 font-medium text-slate-700 hover:bg-slate-50"
                          >
                            <Eye className="h-3 w-3" />
                            Ampliar imagen
                          </button>
                        )}
                        <a
                          href={`/api/recipe-docs/${encodeURIComponent(doc.storedFilename)}`}
                          download={doc.filename}
                          className="inline-flex items-center gap-1 rounded border border-slate-200 px-2.5 py-1 font-medium text-[#002D62] hover:bg-blue-50"
                        >
                          <Download className="h-3 w-3" />
                          Descargar
                        </a>
                      </div>

                      {isPdf && isPdfOpen && (
                        <div className="rounded border border-slate-200 overflow-hidden bg-slate-100">
                          <iframe src={inlineUrl} title={doc.filename} className="w-full h-72 bg-white" />
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Version History */}
          <div className="border-t border-slate-200 pt-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                <History className="h-4 w-4 text-[#002D62]" />
                Versiones históricas del escandallo
              </div>
              <div className="flex items-center gap-2">
                <input
                  placeholder="Etiqueta versión (ej. Q1 2026)"
                  value={versionLabel}
                  onChange={(e) => setVersionLabel(e.target.value)}
                  className="rounded-md border border-slate-200 px-3 py-1 text-xs"
                />
                <button
                  type="button"
                  onClick={handleSaveSnapshot}
                  className="rounded-md border border-slate-200 bg-white px-3 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  Guardar instantánea
                </button>
              </div>
            </div>
            {activeItem.versionHistory.length === 0 ? (
              <p className="text-xs text-slate-500">
                Sin versiones archivadas aún. Guarde una instantánea antes de renegociar tarifas o ajustar precios para comparar períodos.
              </p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {activeItem.versionHistory.map((v) => (
                  <div key={v.id} className="rounded-md border border-slate-200 p-3 text-xs">
                    <div className="font-semibold text-slate-900">{v.versionLabel}</div>
                    <div className="text-slate-500">{v.savedAt.slice(0, 10)} · {v.notes}</div>
                    <div className="mt-2 font-mono tabular-nums text-slate-800">
                      Coste: {formatEUR(v.totalCost)} · PVP: {formatEUR(v.sellingPrice)} · FC:{' '}
                      {formatPct(v.foodCostPct)}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {lightboxImage && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/75 flex items-center justify-center p-4"
          onClick={() => setLightboxImage(null)}
        >
          <div
            className="bg-white rounded-lg max-w-4xl w-full max-h-[90vh] flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
              <span className="text-sm font-bold text-[#002D62] truncate">{lightboxImage.title}</span>
              <button
                type="button"
                onClick={() => setLightboxImage(null)}
                className="p-1 rounded text-slate-500 hover:text-slate-900"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="p-4 overflow-auto flex items-center justify-center bg-slate-50">
              <img
                src={lightboxImage.url}
                alt={lightboxImage.title}
                className="max-h-[75vh] w-auto object-contain rounded"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
