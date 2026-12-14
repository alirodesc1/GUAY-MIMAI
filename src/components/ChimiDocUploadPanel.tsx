import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  Eye,
  FileSpreadsheet,
  FileText,
  FileUp,
  Image as ImageIcon,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { ChimiProfitabilityDocument, GuayMimaiDatabase, MenuCategory, MenuItem } from '../types/fb';
import { autoMapHeaders, parseNumeric, parseUploadedFile } from '../utils/importers';
import { formatEUR, formatPct, round2 } from '../engine/calculations';

const CHIMI_IMPORT_FIELDS = [
  { key: 'name', label: 'Nombre del Chimi / Producto', aliases: ['chimi', 'nombre', 'producto', 'plato', 'item', 'articulo', 'menu', 'name'], required: true },
  { key: 'sellingPrice', label: 'PVP Carta (€)', aliases: ['pvp', 'precio', 'precioventa', 'sellingprice', 'pvpcarta', 'price'] },
  { key: 'recipeCost', label: 'Coste Receta (€)', aliases: ['coste', 'costo', 'costereceta', 'escandallo', 'recipecost', 'cost', 'foodcosteur'] },
  { key: 'portionSize', label: 'Ración / Gramaje', aliases: ['racion', 'gramaje', 'porcion', 'portionsize', 'peso'] },
  { key: 'notes', label: 'Notas / Observaciones', aliases: ['notas', 'notes', 'observaciones', 'detalle'] },
];

interface ParsedChimiPreview {
  docId: string;
  filename: string;
  headers: string[];
  rows: Record<string, string>[];
  columnMap: Record<string, string>;
}

interface ExtractedRow {
  name: string;
  category?: string;
  recipeCost?: number | null;
  sellingPrice?: number | null;
  netPrice?: number | null;
  foodCostPct?: number | null;
  marginEur?: number | null;
  marginPct?: number | null;
}

function normalizeName(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function findMatchingMenuItemIndex(menuItems: MenuItem[], rawName: string): number {
  const norm = normalizeName(rawName);
  if (!norm) return -1;

  // 1. Exact normalized match
  const exact = menuItems.findIndex((m) => normalizeName(m.name) === norm);
  if (exact >= 0) return exact;

  // 2. Prefix/contains match (e.g. "arepita" <-> "arepitas de yuca", "papas" <-> "papas fritas", "chinola" <-> "jugo natural de chinola")
  const partial = menuItems.findIndex((m) => {
    const mn = normalizeName(m.name);
    return mn.includes(norm) || norm.includes(mn);
  });
  if (partial >= 0) return partial;

  // 3. Token overlap for multi-word items
  const tokens = norm.split(' ').filter((t) => t.length >= 4);
  if (tokens.length > 0) {
    const tokMatch = menuItems.findIndex((m) => {
      const mn = normalizeName(m.name);
      return tokens.some((t) => mn.includes(t));
    });
    if (tokMatch >= 0) return tokMatch;
  }

  return -1;
}

function normalizeCategory(rawCat?: string, itemName?: string): MenuCategory {
  const c = normalizeName(rawCat || '');
  const n = normalizeName(itemName || '');
  if (c.includes('chimi') || n.includes('guay') || n.includes('tiguere') || n.includes('malcriado') || n.includes('platanu') || n.includes('pierna')) {
    return 'Chimis';
  }
  if (c.includes('side') || c.includes('guarn') || n.includes('papa') || n.includes('yuca') || n.includes('toston') || n.includes('arepita')) {
    return 'Sides';
  }
  if (c.includes('bev') || c.includes('bebida') || n.includes('morir') || n.includes('chinola') || n.includes('limonada') || n.includes('agua') || n.includes('cerveza')) {
    return 'Beverages';
  }
  return 'Other';
}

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

function isImageOrPdf(filename: string, mimeType?: string): boolean {
  const lower = filename.toLowerCase();
  return (
    (mimeType?.startsWith('image/') ?? false) ||
    lower.endsWith('.png') ||
    lower.endsWith('.jpg') ||
    lower.endsWith('.jpeg') ||
    lower.endsWith('.webp') ||
    lower.endsWith('.pdf')
  );
}

export function ChimiDocUploadPanel({
  db,
  onUpdateDb,
  compact = false,
}: {
  db: GuayMimaiDatabase;
  onUpdateDb: (updater: (prev: GuayMimaiDatabase) => GuayMimaiDatabase) => void;
  compact?: boolean;
}) {
  const [docNote, setDocNote] = useState('');
  const [isDragging, setIsDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [extractingId, setExtractingId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState('');
  const [statusMsg, setStatusMsg] = useState('');
  const [previewData, setPreviewData] = useState<ParsedChimiPreview | null>(null);
  const [extractedPreview, setExtractedPreview] = useState<{
    docId: string;
    filename: string;
    rows: ExtractedRow[];
  } | null>(null);
  const [expandedTextDocId, setExpandedTextDocId] = useState<string | null>(null);

  const docs = db.chimiDocuments ?? [];
  const docsRef = useRef(docs);
  docsRef.current = docs;
  const autoSyncedDiskRef = useRef(false);

  // Discover any uploaded chimi-docs already saved on server disk if missing from db.chimiDocuments
  useEffect(() => {
    if (autoSyncedDiskRef.current) return;
    let active = true;
    const timer = window.setTimeout(() => {
      fetch('/api/chimi-docs/list')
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
            autoSyncedDiskRef.current = true;
            const currentDocs = docsRef.current;
            const missing = data.files.filter(
              (f) => !currentDocs.some((d) => d.storedFilename === f.storedFilename),
            );
            if (missing.length > 0) {
              const toAdd: ChimiProfitabilityDocument[] = missing.map((f) => ({
                id: `cdoc-disk-${f.storedFilename.slice(0, 18)}`,
                filename: f.filename,
                storedFilename: f.storedFilename,
                mimeType: f.mimeType,
                sizeBytes: f.sizeBytes,
                uploadedAt: f.uploadedAt,
              }));
              onUpdateDb((prev) => {
                const existing = prev.chimiDocuments ?? [];
                const uniqueNew = toAdd.filter(
                  (a) => !existing.some((d) => d.storedFilename === a.storedFilename),
                );
                if (uniqueNew.length === 0) return prev;
                return { ...prev, chimiDocuments: [...uniqueNew, ...existing] };
              });

              const firstUnappliedImage = toAdd.find((d) => isImageOrPdf(d.filename, d.mimeType));
              if (firstUnappliedImage) {
                void extractAndApplyFromServerDoc(firstUnappliedImage, true);
              }
            }
          },
        )
        .catch(() => {
          // Ignore if offline
        });
    }, 300);

    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, []);

  const applyExtractedRowsToMenu = (rows: ExtractedRow[], sourceFilename: string, docId: string) => {
    if (!rows || rows.length === 0) return 0;
    let updatedCount = 0;

    onUpdateDb((prev) => {
      const nextMenu = [...prev.menuItems];

      rows.forEach((row, idx) => {
        const rawName = (row.name || '').trim();
        if (!rawName) return;

        const pvp = typeof row.sellingPrice === 'number' && Number.isFinite(row.sellingPrice) ? round2(row.sellingPrice) : null;
        const cost = typeof row.recipeCost === 'number' && Number.isFinite(row.recipeCost) ? round2(row.recipeCost) : null;
        if (pvp === null && cost === null) return;

        const existingIdx = findMatchingMenuItemIndex(nextMenu, rawName);
        if (existingIdx >= 0) {
          const existing = nextMenu[existingIdx];
          nextMenu[existingIdx] = {
            ...existing,
            sellingPrice: pvp !== null ? pvp : existing.sellingPrice,
            priceStatus: pvp !== null ? 'confirmed' : existing.priceStatus,
            preliminaryRecipeCost: cost !== null ? cost : existing.preliminaryRecipeCost,
            useDynamicIngredients: existing.ingredients.length > 0 ? existing.useDynamicIngredients : false,
            notes: `Actualizado desde "${sourceFilename}" (${new Date().toISOString().slice(0, 10)})`,
          };
          updatedCount++;
        } else {
          const newItem: MenuItem = {
            id: `menu-img-${Date.now()}-${idx}`,
            name: rawName,
            description: `Importado automáticamente desde ${sourceFilename}`,
            category: normalizeCategory(row.category, rawName),
            sellingPrice: pvp,
            priceStatus: pvp !== null ? 'confirmed' : 'to_configure',
            portionSize: '1 unidad',
            prepTimeMinutes: 7,
            allergens: [],
            available: true,
            preliminaryRecipeCost: cost,
            useDynamicIngredients: false,
            ingredients: [],
            versionHistory: [],
            notes: `Extraído desde ${sourceFilename}`,
          };
          nextMenu.push(newItem);
          updatedCount++;
        }
      });

      return {
        ...prev,
        menuItems: nextMenu,
        chimiDocuments: (prev.chimiDocuments ?? []).map((d) =>
          d.id === docId ? { ...d, appliedItemsCount: updatedCount } : d,
        ),
      };
    });

    return updatedCount;
  };

  const extractAndApplyFromServerDoc = async (
    doc: Pick<ChimiProfitabilityDocument, 'id' | 'filename' | 'storedFilename' | 'mimeType'>,
    autoApply = true,
  ) => {
    setErrorMsg('');
    setStatusMsg('');
    setExtractingId(doc.id);

    try {
      const res = await fetch('/api/chimi-docs/extract', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          storedFilename: doc.storedFilename,
          mimeType: doc.mimeType,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || 'No se pudo leer la tabla del documento.');
      }

      const rows = (Array.isArray(data.rows) ? data.rows : []) as ExtractedRow[];
      if (rows.length === 0) {
        setErrorMsg(`No se detectaron filas de precios/costes en "${doc.filename}".`);
        return;
      }

      setExtractedPreview({
        docId: doc.id,
        filename: doc.filename,
        rows,
      });

      if (autoApply) {
        const count = applyExtractedRowsToMenu(rows, doc.filename, doc.id);
        setStatusMsg(
          `Tabla superior actualizada automáticamente con ${count} productos leídos de "${doc.filename}".`,
        );
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Error analizando la imagen/documento.');
    } finally {
      setExtractingId(null);
    }
  };

  const processFile = async (file: File) => {
    setErrorMsg('');
    setStatusMsg('');
    setUploading(true);

    try {
      const base64 = await readFileAsBase64(file);
      const uploadRes = await fetch('/api/chimi-docs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          filename: file.name,
          mimeType: file.type || 'application/octet-stream',
          base64,
        }),
      });

      if (!uploadRes.ok) {
        const err = await uploadRes.json().catch(() => ({}));
        throw new Error(err.error || 'Error subiendo el documento al servidor.');
      }

      const uploadedMeta = (await uploadRes.json()) as {
        id: string;
        storedFilename: string;
        mimeType: string;
        sizeBytes: number;
        uploadedAt: string;
      };

      const lower = file.name.toLowerCase();
      let extractedTextPreview: string | undefined;

      if (lower.endsWith('.xlsx') || lower.endsWith('.xls') || lower.endsWith('.csv')) {
        try {
          const parsed = await parseUploadedFile(file);
          if (parsed.rows.length > 0) {
            setPreviewData({
              docId: uploadedMeta.id,
              filename: file.name,
              headers: parsed.headers,
              rows: parsed.rows,
              columnMap: autoMapHeaders(parsed.headers, CHIMI_IMPORT_FIELDS),
            });
          }
        } catch {
          // Keep stored even if layout is custom
        }
      } else if (lower.endsWith('.pdf')) {
        try {
          const pdfRes = await fetch('/api/parse-pdf', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ base64 }),
          });
          if (pdfRes.ok) {
            const pdfData = (await pdfRes.json()) as { text: string; lines: string[] };
            if (pdfData.text?.trim()) {
              extractedTextPreview = pdfData.text.slice(0, 4000);
            }
          }
        } catch {
          // Optional text extraction
        }
      } else if (lower.endsWith('.txt')) {
        extractedTextPreview = (await file.text()).slice(0, 4000);
      }

      const newDoc: ChimiProfitabilityDocument = {
        id: uploadedMeta.id,
        filename: file.name,
        storedFilename: uploadedMeta.storedFilename,
        mimeType: uploadedMeta.mimeType,
        sizeBytes: uploadedMeta.sizeBytes,
        uploadedAt: uploadedMeta.uploadedAt,
        notes: docNote.trim() || undefined,
        extractedTextPreview,
      };

      onUpdateDb((prev) => ({
        ...prev,
        chimiDocuments: [newDoc, ...(prev.chimiDocuments ?? [])],
      }));

      setDocNote('');

      // If image or PDF, automatically read table with Gemini and update the profitability table above!
      if (isImageOrPdf(file.name, file.type)) {
        setUploading(false);
        await extractAndApplyFromServerDoc(newDoc, true);
        return;
      }

      setStatusMsg(
        lower.endsWith('.xlsx') || lower.endsWith('.xls') || lower.endsWith('.csv')
          ? `Documento "${file.name}" guardado. Revise abajo la vista previa para aplicar los PVP y costes a la tabla.`
          : `Documento "${file.name}" subido y guardado correctamente.`,
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'No se pudo subir el documento.');
    } finally {
      setUploading(false);
    }
  };

  const handleFileInput = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      void processFile(file);
      e.target.value = '';
    }
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      void processFile(file);
    }
  };

  const handleApplyParsedChimis = () => {
    if (!previewData) return;
    const { columnMap, rows, docId } = previewData;
    const nameCol = columnMap.name;
    if (!nameCol) {
      setErrorMsg('Seleccione la columna que contiene el nombre del Chimi o producto.');
      return;
    }

    let updatedOrCreated = 0;

    onUpdateDb((prev) => {
      const nextMenu = [...prev.menuItems];

      rows.forEach((row, idx) => {
        const rawName = (row[nameCol] || '').trim();
        if (!rawName) return;

        const pvp = columnMap.sellingPrice ? parseNumeric(row[columnMap.sellingPrice]) : null;
        const cost = columnMap.recipeCost ? parseNumeric(row[columnMap.recipeCost]) : null;
        const portion = columnMap.portionSize ? (row[columnMap.portionSize] || '').trim() : '';
        const notes = columnMap.notes ? (row[columnMap.notes] || '').trim() : '';

        if (pvp === null && cost === null && !portion && !notes) return;

        const existingIdx = findMatchingMenuItemIndex(nextMenu, rawName);

        if (existingIdx >= 0) {
          const existing = nextMenu[existingIdx];
          nextMenu[existingIdx] = {
            ...existing,
            sellingPrice: pvp !== null ? round2(pvp) : existing.sellingPrice,
            priceStatus: pvp !== null ? 'confirmed' : existing.priceStatus,
            preliminaryRecipeCost: cost !== null ? round2(cost) : existing.preliminaryRecipeCost,
            portionSize: portion || existing.portionSize,
            notes: notes || existing.notes,
          };
          updatedOrCreated++;
        } else {
          const newItem: MenuItem = {
            id: `menu-doc-${Date.now()}-${idx}`,
            name: rawName,
            description: notes || `Importado desde documento ${previewData.filename}`,
            category: normalizeCategory(undefined, rawName),
            sellingPrice: pvp !== null ? round2(pvp) : null,
            priceStatus: pvp !== null ? 'confirmed' : 'to_configure',
            portionSize: portion || '1 unidad',
            prepTimeMinutes: 8,
            allergens: [],
            available: true,
            preliminaryRecipeCost: cost !== null ? round2(cost) : null,
            useDynamicIngredients: false,
            ingredients: [],
            versionHistory: [],
            notes: notes || undefined,
          };
          nextMenu.push(newItem);
          updatedOrCreated++;
        }
      });

      return {
        ...prev,
        menuItems: nextMenu,
        chimiDocuments: (prev.chimiDocuments ?? []).map((d) =>
          d.id === docId ? { ...d, appliedItemsCount: updatedOrCreated } : d,
        ),
      };
    });

    setStatusMsg(`Se actualizaron/registraron ${updatedOrCreated} productos desde "${previewData.filename}".`);
    setPreviewData(null);
  };

  const handleDeleteDoc = async (doc: ChimiProfitabilityDocument) => {
    try {
      await fetch(`/api/chimi-docs/${encodeURIComponent(doc.storedFilename)}`, {
        method: 'DELETE',
      });
    } catch {
      // Ignore if file already removed
    }
    onUpdateDb((prev) => ({
      ...prev,
      chimiDocuments: (prev.chimiDocuments ?? []).filter((d) => d.id !== doc.id),
    }));
    if (previewData?.docId === doc.id) setPreviewData(null);
    if (extractedPreview?.docId === doc.id) setExtractedPreview(null);
  };

  return (
    <div className={`${compact ? 'px-5 py-4 bg-slate-50/70 border-t border-slate-200' : 'rounded-lg border border-slate-200 bg-white p-5'} space-y-3`}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h4 className="text-xs font-bold text-[#002D62] uppercase tracking-wide flex items-center gap-1.5">
            <FileUp className="h-3.5 w-3.5 text-[#CE1126]" />
            Documento de Rentabilidad Unitaria y Escandallos de Chimis
          </h4>
          <p className="text-xs text-slate-600 mt-0.5">
            Suba una imagen/captura de su tabla, Excel, CSV o PDF. Al subir una imagen o archivo tabular, los costes, PVP y márgenes actualizan automáticamente la tabla superior.
          </p>
        </div>
        <span className="text-xs font-mono text-slate-500">
          {docs.length} {docs.length === 1 ? 'documento guardado' : 'documentos guardados'}
        </span>
      </div>

      {/* Drag & Drop + Note Input Bar */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={handleDrop}
        className={`rounded-lg border-2 border-dashed p-3.5 transition-colors flex flex-wrap items-center justify-between gap-3 ${
          isDragging ? 'border-[#CE1126] bg-red-50/40' : 'border-slate-300 bg-white'
        }`}
      >
        <div className="flex flex-wrap items-center gap-2.5 flex-1 min-w-[240px]">
          <input
            type="text"
            value={docNote}
            onChange={(e) => setDocNote(e.target.value)}
            placeholder="Nota opcional (ej: Tabla costes y PVP chimis actualizada)"
            className="flex-1 min-w-[200px] rounded-md border border-slate-300 px-3 py-1.5 text-xs"
          />
          <label className="inline-flex items-center gap-1.5 cursor-pointer rounded-md bg-[#002D62] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-blue-900 shrink-0">
            <FileUp className="h-3.5 w-3.5" />
            <span>{uploading ? 'Subiendo...' : extractingId ? 'Leyendo tabla...' : 'Subir documento / imagen'}</span>
            <input
              type="file"
              disabled={uploading || Boolean(extractingId)}
              accept=".xlsx,.xls,.csv,.pdf,.doc,.docx,.txt,.png,.jpg,.jpeg,.webp"
              onChange={handleFileInput}
              className="hidden"
            />
          </label>
        </div>
        <span className="text-[11px] text-slate-500">
          Arrastre aquí imagen (PNG/JPG), PDF, Excel o CSV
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

      {/* Extracted rows preview from Image / PDF */}
      {extractedPreview && (
        <div className="rounded-md border border-blue-200 bg-blue-50/40 p-3.5 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs font-bold text-[#002D62] flex items-center gap-1.5">
              <Sparkles className="h-3.5 w-3.5 text-[#CE1126]" />
              Datos detectados en &ldquo;{extractedPreview.filename}&rdquo; ({extractedPreview.rows.length} productos)
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  const cnt = applyExtractedRowsToMenu(
                    extractedPreview.rows,
                    extractedPreview.filename,
                    extractedPreview.docId,
                  );
                  setStatusMsg(`Tabla actualizada con ${cnt} productos de "${extractedPreview.filename}".`);
                }}
                className="rounded bg-[#CE1126] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-red-700"
              >
                Re-aplicar a tabla
              </button>
              <button
                type="button"
                onClick={() => setExtractedPreview(null)}
                className="text-[11px] text-slate-500 hover:text-slate-800"
              >
                Cerrar
              </button>
            </div>
          </div>
          <div className="overflow-x-auto rounded border border-slate-200 bg-white">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                <tr>
                  <th className="px-3 py-1.5 font-medium">Producto</th>
                  <th className="px-3 py-1.5 font-medium">Categoría</th>
                  <th className="px-3 py-1.5 font-medium text-right">Coste</th>
                  <th className="px-3 py-1.5 font-medium text-right">PVP</th>
                  <th className="px-3 py-1.5 font-medium text-right">s/IVA</th>
                  <th className="px-3 py-1.5 font-medium text-right">Food Cost %</th>
                  <th className="px-3 py-1.5 font-medium text-right">Margen</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {extractedPreview.rows.map((r, i) => (
                  <tr key={`${r.name}-${i}`}>
                    <td className="px-3 py-1.5 font-semibold text-slate-900">{r.name}</td>
                    <td className="px-3 py-1.5 text-slate-600">{normalizeCategory(r.category, r.name)}</td>
                    <td className="px-3 py-1.5 text-right font-mono">{formatEUR(r.recipeCost ?? null)}</td>
                    <td className="px-3 py-1.5 text-right font-mono">{formatEUR(r.sellingPrice ?? null)}</td>
                    <td className="px-3 py-1.5 text-right font-mono">{formatEUR(r.netPrice ?? null)}</td>
                    <td className="px-3 py-1.5 text-right font-mono">{formatPct(r.foodCostPct ?? null)}</td>
                    <td className="px-3 py-1.5 text-right font-mono text-[#002D62] font-semibold">
                      {formatEUR(r.marginEur ?? null)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Spreadsheet Column Mapping Preview when Excel/CSV is uploaded */}
      {previewData && (
        <div className="rounded-md border border-blue-200 bg-blue-50/50 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs font-bold text-[#002D62] flex items-center gap-1.5">
              <FileSpreadsheet className="h-4 w-4 text-emerald-700" />
              Aplicar datos de {previewData.filename} ({previewData.rows.length} filas detectadas)
            </div>
            <button
              type="button"
              onClick={() => setPreviewData(null)}
              className="text-xs text-slate-500 hover:text-slate-800"
            >
              Cerrar vista previa
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-5 gap-2">
            {CHIMI_IMPORT_FIELDS.map((f) => (
              <div key={f.key} className="bg-white rounded border border-slate-200 p-2 text-xs">
                <div className="font-medium text-slate-700 mb-1">
                  {f.label}
                  {f.required ? ' *' : ''}
                </div>
                <select
                  value={previewData.columnMap[f.key] || ''}
                  onChange={(e) =>
                    setPreviewData((prev) =>
                      prev
                        ? { ...prev, columnMap: { ...prev.columnMap, [f.key]: e.target.value } }
                        : null,
                    )
                  }
                  className="w-full rounded border border-slate-300 px-2 py-1 text-xs"
                >
                  <option value="">-- Omitir --</option>
                  {previewData.headers.map((h) => (
                    <option key={h} value={h}>
                      {h}
                    </option>
                  ))}
                </select>
              </div>
            ))}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] text-slate-600">
              Vista previa fila 1:{' '}
              {previewData.columnMap.name ? previewData.rows[0]?.[previewData.columnMap.name] : '—'} · PVP:{' '}
              {previewData.columnMap.sellingPrice
                ? formatEUR(parseNumeric(previewData.rows[0]?.[previewData.columnMap.sellingPrice]))
                : '—'}{' '}
              · Coste:{' '}
              {previewData.columnMap.recipeCost
                ? formatEUR(parseNumeric(previewData.rows[0]?.[previewData.columnMap.recipeCost]))
                : '—'}
            </span>
            <button
              type="button"
              onClick={handleApplyParsedChimis}
              className="rounded-md bg-[#CE1126] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-red-700"
            >
              Aplicar PVP y Costes a la tabla de Chimis
            </button>
          </div>
        </div>
      )}

      {/* Uploaded Documents List */}
      {docs.length > 0 && (
        <div className="rounded-md border border-slate-200 bg-white divide-y divide-slate-100">
          {docs.map((doc) => {
            const isExpanded = expandedTextDocId === doc.id;
            const canExtractAi = isImageOrPdf(doc.filename, doc.mimeType);
            const isImage =
              (doc.mimeType?.startsWith('image/') ?? false) ||
              /\.(png|jpg|jpeg|webp)$/i.test(doc.filename);

            return (
              <div key={doc.id} className="p-3 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
                  <div className="flex items-center gap-2.5 min-w-0">
                    {isImage ? (
                      <ImageIcon className="h-4 w-4 text-[#CE1126] shrink-0" />
                    ) : (
                      <FileText className="h-4 w-4 text-[#002D62] shrink-0" />
                    )}
                    <div className="min-w-0">
                      <div className="font-semibold text-slate-900 truncate">{doc.filename}</div>
                      <div className="text-[11px] text-slate-500 flex flex-wrap items-center gap-2">
                        <span className="font-mono">{doc.uploadedAt.slice(0, 16).replace('T', ' ')}</span>
                        <span>· {formatBytes(doc.sizeBytes)}</span>
                        {doc.notes && <span>· {doc.notes}</span>}
                        {doc.appliedItemsCount !== undefined && doc.appliedItemsCount > 0 && (
                          <span className="text-emerald-700 font-medium">
                            · {doc.appliedItemsCount} productos aplicados a tabla
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {canExtractAi && (
                      <button
                        type="button"
                        disabled={extractingId === doc.id}
                        onClick={() => void extractAndApplyFromServerDoc(doc, true)}
                        className="inline-flex items-center gap-1 rounded bg-[#CE1126] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-red-700 disabled:opacity-50"
                      >
                        <Sparkles className="h-3.5 w-3.5" />
                        {extractingId === doc.id ? 'Leyendo...' : 'Actualizar tabla desde documento'}
                      </button>
                    )}
                    {doc.extractedTextPreview && (
                      <button
                        type="button"
                        onClick={() => setExpandedTextDocId(isExpanded ? null : doc.id)}
                        className="inline-flex items-center gap-1 rounded border border-slate-200 px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                      >
                        <Eye className="h-3.5 w-3.5" />
                        {isExpanded ? 'Ocultar texto' : 'Ver texto'}
                      </button>
                    )}
                    <a
                      href={`/api/chimi-docs/${encodeURIComponent(doc.storedFilename)}`}
                      download={doc.filename}
                      className="inline-flex items-center gap-1 rounded border border-slate-200 px-2.5 py-1 text-[11px] font-medium text-[#002D62] hover:bg-blue-50"
                    >
                      <Download className="h-3.5 w-3.5" />
                      Descargar
                    </a>
                    <button
                      type="button"
                      onClick={() => handleDeleteDoc(doc)}
                      className="p-1 text-slate-400 hover:text-red-700"
                      title="Eliminar documento"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                {isExpanded && doc.extractedTextPreview && (
                  <pre className="rounded bg-slate-50 border border-slate-200 p-2.5 text-[11px] text-slate-700 whitespace-pre-wrap max-h-48 overflow-y-auto font-mono">
                    {doc.extractedTextPreview}
                  </pre>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
