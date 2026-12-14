import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  CalendarDays,
  CheckCircle2,
  ClipboardCheck,
  Download,
  Eye,
  FileSpreadsheet,
  FileText,
  FileUp,
  Sparkles,
  Trash2,
} from 'lucide-react';
import {
  GoodsReceiptLine,
  GoodsReceiptRecord,
  GuayMimaiDatabase,
  ReceivingDocument,
  StockMovement,
  Supplier,
} from '../types/fb';
import { formatEUR, round2 } from '../engine/calculations';
import { autoMapHeaders, parseNumeric, parseUploadedFile } from '../utils/importers';

const WEEKDAY_LABELS: { dow: number; short: string; full: string }[] = [
  { dow: 1, short: 'L', full: 'Lunes' },
  { dow: 2, short: 'M', full: 'Martes' },
  { dow: 3, short: 'X', full: 'Miércoles' },
  { dow: 4, short: 'J', full: 'Jueves' },
  { dow: 5, short: 'V', full: 'Viernes' },
  { dow: 6, short: 'S', full: 'Sábado' },
  { dow: 0, short: 'D', full: 'Domingo' },
];

const RECEIPT_EXCEL_FIELDS = [
  { key: 'supplierName', label: 'Proveedor', aliases: ['proveedor', 'supplier', 'empresa', 'distribuidor'] },
  {
    key: 'deliveryNoteNumber',
    label: 'Nº Albarán',
    aliases: ['albaran', 'numeroalbaran', 'nroalbaran', 'nalbaran', 'deliverynote', 'documento', 'factura'],
  },
  { key: 'receivedDate', label: 'Fecha recepción', aliases: ['fecharecepcion', 'fecha', 'date', 'dia'] },
  {
    key: 'articleName',
    label: 'Artículo / Producto',
    aliases: ['articulo', 'producto', 'descripcion', 'item', 'nombre', 'referencia', 'name'],
    required: true,
  },
  { key: 'unit', label: 'Unidad', aliases: ['unidad', 'ud', 'um', 'unit', 'medida'] },
  { key: 'orderedQty', label: 'Cant. pedida', aliases: ['cantidadpedida', 'pedida', 'pedido', 'ordered'] },
  {
    key: 'receivedQty',
    label: 'Cant. recibida',
    aliases: ['cantidadrecibida', 'recibida', 'cantidad', 'cant', 'qty', 'received'],
    required: true,
  },
  {
    key: 'unitCostNet',
    label: 'Coste neto (€)',
    aliases: ['costeneto', 'coste', 'costo', 'precio', 'preciounitario', 'importe', 'unitcost', 'price'],
  },
  { key: 'lotNumber', label: 'Lote', aliases: ['lote', 'lot', 'trazabilidad'] },
  { key: 'expirationDate', label: 'Caducidad', aliases: ['caducidad', 'fechacaducidad', 'vencimiento', 'expiration'] },
  { key: 'temperatureC', label: 'Temp. °C', aliases: ['temperatura', 'temp', 'tempc', 'grados'] },
];

const CALENDAR_EXCEL_FIELDS = [
  {
    key: 'supplierName',
    label: 'Proveedor',
    aliases: ['proveedor', 'supplier', 'empresa', 'distribuidor', 'nombre'],
    required: true,
  },
  {
    key: 'deliveryDays',
    label: 'Días de entrega (L-D)',
    aliases: ['diasdeentrega', 'diasentrega', 'diasreparto', 'dias', 'reparto', 'calendario', 'deliverydays'],
  },
  {
    key: 'deliveryFrequency',
    label: 'Frecuencia',
    aliases: ['frecuenciaentrega', 'frecuencia', 'periodicidad', 'cadencia'],
  },
  {
    key: 'ordersPerMonth',
    label: 'Pedidos / mes',
    aliases: ['pedidosmes', 'pedidosalmes', 'orderspermonth'],
  },
];

interface ExtractedReceiptLine {
  articleName: string;
  unit?: string;
  orderedQty?: number | null;
  receivedQty: number;
  unitCostNet?: number | null;
  lotNumber?: string;
  expirationDate?: string;
  temperatureC?: number | null;
}

interface ExtractedScheduleEntry {
  supplierName: string;
  deliveryDaysOfWeek: number[];
  deliveryFrequency?: string;
  ordersPerMonth?: number | null;
}

interface ExtractedReceivingPayload {
  docKind: 'receipt' | 'calendar' | 'both';
  supplierName?: string;
  deliveryNoteNumber?: string;
  receivedDate?: string;
  receivedTime?: string;
  overallTempC?: number | null;
  notes?: string;
  receiptLines: ExtractedReceiptLine[];
  scheduleEntries: ExtractedScheduleEntry[];
}

interface ParsedReceivingExcelPreview {
  docId: string;
  filename: string;
  mode: 'recepcion' | 'calendario';
  headers: string[];
  rows: Record<string, string>[];
  receiptColMap: Record<string, string>;
  calendarColMap: Record<string, string>;
  fallbackSupplierId: string;
  updateInventory: boolean;
  createMissingSuppliers: boolean;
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

function normKey(s: string): string {
  return s
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ');
}

function isPdfDoc(filename: string, mimeType?: string): boolean {
  return mimeType === 'application/pdf' || filename.toLowerCase().endsWith('.pdf');
}

function isSpreadsheetDoc(filename: string, mimeType?: string): boolean {
  const lower = filename.toLowerCase();
  return (
    lower.endsWith('.xlsx') ||
    lower.endsWith('.xls') ||
    lower.endsWith('.csv') ||
    (mimeType?.includes('spreadsheet') ?? false) ||
    (mimeType?.includes('excel') ?? false) ||
    (mimeType?.includes('csv') ?? false)
  );
}

function normalizeIsoDate(raw?: string): string {
  const today = new Date().toISOString().slice(0, 10);
  if (!raw) return today;
  const s = raw.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const dmy = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
  if (dmy) {
    return `${dmy[3]}-${dmy[2].padStart(2, '0')}-${dmy[1].padStart(2, '0')}`;
  }
  return today;
}

function parseDeliveryDaysFromText(raw: string): number[] {
  const clean = normKey(raw);
  if (!clean) return [];
  if (clean.includes('diario') || clean.includes('todos los dias')) {
    return [1, 2, 3, 4, 5, 6, 0];
  }
  if (clean.includes('lunes a viernes') || clean === 'l-v') {
    return [1, 2, 3, 4, 5];
  }
  if (clean.includes('lunes a sabado') || clean === 'l-s') {
    return [1, 2, 3, 4, 5, 6];
  }

  const found = new Set<number>();
  const tokens = clean.split(/[\s,;\/\-+|]+/).filter(Boolean);
  for (const tok of tokens) {
    if (tok === 'l' || tok.startsWith('lun') || tok === '1' || tok === 'mon') found.add(1);
    else if (tok === 'm' || tok === 'ma' || tok.startsWith('mar') || tok === '2' || tok === 'tue') found.add(2);
    else if (tok === 'x' || tok === 'mi' || tok.startsWith('mie') || tok === '3' || tok === 'wed') found.add(3);
    else if (tok === 'j' || tok.startsWith('jue') || tok === '4' || tok === 'thu') found.add(4);
    else if (tok === 'v' || tok.startsWith('vie') || tok === '5' || tok === 'fri') found.add(5);
    else if (tok === 's' || tok.startsWith('sab') || tok === '6' || tok === 'sat') found.add(6);
    else if (tok === 'd' || tok.startsWith('dom') || tok === '0' || tok === '7' || tok === 'sun') found.add(0);
  }
  return Array.from(found);
}

function detectWeekdayColumns(headers: string[]): Partial<Record<number, string>> {
  const result: Partial<Record<number, string>> = {};
  const patterns: { dow: number; exact: string[]; starts: string[] }[] = [
    { dow: 1, exact: ['l', 'lun'], starts: ['lunes'] },
    { dow: 2, exact: ['m', 'mar'], starts: ['martes'] },
    { dow: 3, exact: ['x', 'mi', 'mie'], starts: ['miercoles'] },
    { dow: 4, exact: ['j', 'jue'], starts: ['jueves'] },
    { dow: 5, exact: ['v', 'vie'], starts: ['viernes'] },
    { dow: 6, exact: ['s', 'sab'], starts: ['sabado'] },
    { dow: 0, exact: ['d', 'dom'], starts: ['domingo'] },
  ];
  for (const h of headers) {
    const n = normKey(h).replace(/[^a-z0-9]/g, '');
    for (const p of patterns) {
      if (p.exact.includes(n) || p.starts.some((st) => n === st)) {
        result[p.dow] = h;
      }
    }
  }
  return result;
}

function isTruthyCell(val?: string): boolean {
  if (!val) return false;
  const n = normKey(val);
  return ['x', 'si', 's', '1', 'true', 'ok', 'yes', '✓', '✔'].includes(n);
}

export function ReceivingDocsUploadPanel({
  db,
  onUpdateDb,
  activeTab,
  onReceiptApplied,
}: {
  db: GuayMimaiDatabase;
  onUpdateDb: (updater: (prev: GuayMimaiDatabase) => GuayMimaiDatabase) => void;
  activeTab: 'recepcion' | 'calendario';
  onReceiptApplied?: (receiptId: string) => void;
}) {
  const [uploadScope, setUploadScope] = useState<'recepcion' | 'calendario'>(activeTab);
  const [selectedSupplierId, setSelectedSupplierId] = useState<string>('');
  const [docNote, setDocNote] = useState('');
  const [filterScope, setFilterScope] = useState<'all' | 'recepcion' | 'calendario'>('all');
  const [isDragging, setIsDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [extractingId, setExtractingId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState('');
  const [statusMsg, setStatusMsg] = useState('');
  const [viewerDocId, setViewerDocId] = useState<string | null>(null);
  const [expandedTextDocId, setExpandedTextDocId] = useState<string | null>(null);

  const [excelPreview, setExcelPreview] = useState<ParsedReceivingExcelPreview | null>(null);
  const [extractedPreview, setExtractedPreview] = useState<{
    docId: string;
    filename: string;
    targetSupplierId: string;
    updateInventory: boolean;
    createMissingSuppliers: boolean;
    payload: ExtractedReceivingPayload;
  } | null>(null);

  useEffect(() => {
    setUploadScope(activeTab);
  }, [activeTab]);

  const docs = db.receivingDocuments ?? [];
  const docsRef = useRef(docs);
  docsRef.current = docs;
  const syncedDiskRef = useRef(false);

  useEffect(() => {
    if (syncedDiskRef.current) return;
    let active = true;
    const timer = window.setTimeout(() => {
      fetch('/api/receiving-docs/list')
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
              const toAdd: ReceivingDocument[] = missing.map((f) => ({
                id: `rdocv-disk-${f.storedFilename.slice(0, 18)}`,
                filename: f.filename,
                storedFilename: f.storedFilename,
                mimeType: f.mimeType,
                sizeBytes: f.sizeBytes,
                uploadedAt: f.uploadedAt,
                scope: 'general',
              }));
              onUpdateDb((prev) => {
                const existing = prev.receivingDocuments ?? [];
                const uniqueNew = toAdd.filter(
                  (a) => !existing.some((d) => d.storedFilename === a.storedFilename),
                );
                if (uniqueNew.length === 0) return prev;
                return { ...prev, receivingDocuments: [...uniqueNew, ...existing] };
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

  const buildExcelPreview = (
    docId: string,
    filename: string,
    headers: string[],
    rows: Record<string, string>[],
    preferredScope: 'recepcion' | 'calendario',
    linkedSupId?: string,
  ): ParsedReceivingExcelPreview => {
    const receiptColMap = autoMapHeaders(headers, RECEIPT_EXCEL_FIELDS);
    const calendarColMap = autoMapHeaders(headers, CALENDAR_EXCEL_FIELDS);
    const weekdayCols = detectWeekdayColumns(headers);
    const hasWeekdayCols = Object.keys(weekdayCols).length >= 2;
    const hasReceiptCols = Boolean(receiptColMap.articleName && receiptColMap.receivedQty);
    const hasCalendarCols = Boolean(calendarColMap.supplierName && (calendarColMap.deliveryDays || hasWeekdayCols));

    const mode: 'recepcion' | 'calendario' =
      preferredScope === 'calendario' && hasCalendarCols
        ? 'calendario'
        : hasCalendarCols && !hasReceiptCols
        ? 'calendario'
        : 'recepcion';

    return {
      docId,
      filename,
      mode,
      headers,
      rows,
      receiptColMap,
      calendarColMap,
      fallbackSupplierId: linkedSupId || '',
      updateInventory: true,
      createMissingSuppliers: false,
    };
  };

  const processFile = async (file: File) => {
    setErrorMsg('');
    setStatusMsg('');
    const isPdf = isPdfDoc(file.name, file.type);
    const isSheet = isSpreadsheetDoc(file.name, file.type);

    if (!isPdf && !isSheet) {
      setErrorMsg('Formato no compatible. Suba un archivo PDF (.pdf) o Excel / CSV (.xlsx, .xls, .csv).');
      return;
    }

    setUploading(true);
    try {
      const base64 = await readFileAsBase64(file);
      const fallbackMime = isPdf
        ? 'application/pdf'
        : file.name.toLowerCase().endsWith('.csv')
        ? 'text/csv'
        : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

      const uploadRes = await fetch('/api/receiving-docs', {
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
        throw new Error(err.error || 'No se pudo guardar el documento.');
      }

      const uploadedMeta = (await uploadRes.json()) as {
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
          // Optional preview
        }
      } else if (isSheet) {
        try {
          const parsed = await parseUploadedFile(file);
          if (parsed.rows.length > 0) {
            extractedTextPreview = [
              parsed.headers.join(' | '),
              ...parsed.rows.slice(0, 40).map((r) => parsed.headers.map((h) => r[h] || '').join(' | ')),
            ].join('\n');

            setExcelPreview(
              buildExcelPreview(
                uploadedMeta.id,
                file.name,
                parsed.headers,
                parsed.rows,
                uploadScope,
                selectedSupplierId,
              ),
            );
            setExtractedPreview(null);
          }
        } catch {
          // Keep stored even if layout is custom
        }
      }

      const linkedSupplier = db.suppliers.find((s) => s.id === selectedSupplierId);
      const newDoc: ReceivingDocument = {
        id: uploadedMeta.id,
        filename: file.name,
        storedFilename: uploadedMeta.storedFilename,
        mimeType: uploadedMeta.mimeType,
        sizeBytes: uploadedMeta.sizeBytes,
        uploadedAt: uploadedMeta.uploadedAt,
        scope: uploadScope,
        supplierId: linkedSupplier?.id,
        supplierName: linkedSupplier?.name,
        notes: docNote.trim() || undefined,
        extractedTextPreview,
      };

      onUpdateDb((prev) => ({
        ...prev,
        receivingDocuments: [newDoc, ...(prev.receivingDocuments ?? [])],
      }));

      setDocNote('');
      setStatusMsg(
        isSheet
          ? `Excel "${file.name}" guardado. Revise la vista previa debajo para importarlo a Recepción o Calendario de Entregas.`
          : `PDF "${file.name}" guardado. Puede abrirlo o pulsar "Extraer albarán / calendario" para leer sus datos automáticamente.`,
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Error subiendo el documento.');
    } finally {
      setUploading(false);
    }
  };

  const handleOpenSavedExcel = async (doc: ReceivingDocument) => {
    setErrorMsg('');
    setStatusMsg('');
    setExtractingId(doc.id);
    try {
      const res = await fetch(`/api/receiving-docs/${encodeURIComponent(doc.storedFilename)}`);
      if (!res.ok) throw new Error('No se pudo leer el Excel desde el servidor.');
      const blob = await res.blob();
      const file = new File([blob], doc.filename, { type: doc.mimeType });
      const parsed = await parseUploadedFile(file);
      if (parsed.rows.length === 0) {
        setErrorMsg(`El archivo "${doc.filename}" no contiene filas de datos.`);
        return;
      }
      const prefScope =
        doc.scope === 'calendario' || doc.scope === 'recepcion' ? doc.scope : activeTab;
      setExcelPreview(
        buildExcelPreview(doc.id, doc.filename, parsed.headers, parsed.rows, prefScope, doc.supplierId),
      );
      setExtractedPreview(null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Error abriendo el Excel.');
    } finally {
      setExtractingId(null);
    }
  };

  const handleExtractPdf = async (doc: ReceivingDocument) => {
    setErrorMsg('');
    setStatusMsg('');
    setExtractingId(doc.id);
    try {
      const res = await fetch('/api/receiving-docs/extract', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          storedFilename: doc.storedFilename,
          mimeType: doc.mimeType,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || 'No se pudo analizar el PDF.');
      }

      const payload: ExtractedReceivingPayload = {
        docKind:
          data.docKind === 'calendar' || data.docKind === 'both' ? data.docKind : 'receipt',
        supplierName: typeof data.supplierName === 'string' ? data.supplierName : undefined,
        deliveryNoteNumber:
          typeof data.deliveryNoteNumber === 'string' ? data.deliveryNoteNumber : undefined,
        receivedDate: typeof data.receivedDate === 'string' ? data.receivedDate : undefined,
        receivedTime: typeof data.receivedTime === 'string' ? data.receivedTime : undefined,
        overallTempC:
          typeof data.overallTempC === 'number' && Number.isFinite(data.overallTempC)
            ? data.overallTempC
            : null,
        notes: typeof data.notes === 'string' ? data.notes : undefined,
        receiptLines: Array.isArray(data.receiptLines) ? data.receiptLines : [],
        scheduleEntries: Array.isArray(data.scheduleEntries) ? data.scheduleEntries : [],
      };

      const matchedSup =
        db.suppliers.find((s) => s.id === doc.supplierId) ||
        (payload.supplierName
          ? db.suppliers.find((s) => normKey(s.name) === normKey(payload.supplierName!))
          : undefined);

      setExcelPreview(null);
      setExtractedPreview({
        docId: doc.id,
        filename: doc.filename,
        targetSupplierId: matchedSup?.id ?? '',
        updateInventory: true,
        createMissingSuppliers: false,
        payload,
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Error analizando el PDF.');
    } finally {
      setExtractingId(null);
    }
  };

  const applyReceiptRecords = (
    groups: Array<{
      supplierName: string;
      deliveryNoteNumber: string;
      receivedDate: string;
      receivedTime: string;
      overallTempC: number | null;
      notes: string;
      lines: GoodsReceiptLine[];
    }>,
    updateInventory: boolean,
    docId: string,
    filename: string,
  ) => {
    const validGroups = groups.filter((g) => g.lines.length > 0);
    if (validGroups.length === 0) {
      setErrorMsg(`No hay líneas válidas de mercancía recibida para registrar desde "${filename}".`);
      return;
    }

    let firstCreatedId = '';
    let totalLinesCount = 0;

    onUpdateDb((prev) => {
      let nextProducts = [...prev.products];
      const newReceipts: GoodsReceiptRecord[] = [];
      const newMovements: StockMovement[] = [];
      const existingCount = prev.goodsReceipts.length;

      validGroups.forEach((g, idx) => {
        const supMatch =
          prev.suppliers.find((s) => normKey(s.name) === normKey(g.supplierName)) ||
          prev.suppliers.find((s) => normKey(s.name).includes(normKey(g.supplierName)));

        const resolvedLines: GoodsReceiptLine[] = g.lines.map((ln, lIdx) => {
          const prodMatch = nextProducts.find(
            (p) => normKey(p.name) === normKey(ln.articleName),
          );
          totalLinesCount += 1;
          return {
            ...ln,
            id: `grl-doc-${Date.now()}-${idx}-${lIdx}`,
            productId: prodMatch?.id,
          };
        });

        const hasRejected = resolvedLines.some((l) => !l.accepted);
        const allRejected = resolvedLines.every((l) => !l.accepted);
        const hasDiscrepancy = resolvedLines.some(
          (l) => l.orderedQty > 0 && l.receivedQty < l.orderedQty,
        );
        const status: GoodsReceiptRecord['status'] = allRejected
          ? 'rejected'
          : hasRejected || hasDiscrepancy
          ? 'partial_incident'
          : 'accepted';

        const seq = String(existingCount + idx + 1).padStart(4, '0');
        const receiptNum = `REC-${seq}`;
        const recId = `rec-doc-${Date.now()}-${idx}`;
        if (!firstCreatedId) firstCreatedId = recId;

        const record: GoodsReceiptRecord = {
          id: recId,
          receiptNumber: receiptNum,
          scheduledDate: g.receivedDate,
          receivedDate: g.receivedDate,
          receivedTime: g.receivedTime || '09:00',
          supplierId: supMatch?.id,
          supplierName: supMatch?.name || g.supplierName || 'Proveedor documento',
          deliveryNoteNumber: g.deliveryNoteNumber || `DOC-${seq}`,
          receiverName: 'Importado desde documento',
          status,
          overallTempC: g.overallTempC,
          hygieneCheckPassed: true,
          documentationOk: true,
          lines: resolvedLines,
          notes: g.notes || `Importado desde ${filename}`,
          stockUpdated: updateInventory,
        };
        newReceipts.push(record);

        if (updateInventory) {
          for (const ln of resolvedLines) {
            if (!ln.accepted || ln.receivedQty <= 0 || !ln.productId) continue;
            const pIdx = nextProducts.findIndex((p) => p.id === ln.productId);
            if (pIdx >= 0) {
              nextProducts[pIdx] = {
                ...nextProducts[pIdx],
                currentStock: round2(nextProducts[pIdx].currentStock + ln.receivedQty),
                expirationDate: ln.expirationDate || nextProducts[pIdx].expirationDate,
              };
              newMovements.push({
                id: `mov-rec-${Date.now()}-${idx}-${ln.id}`,
                date: record.receivedDate,
                productId: nextProducts[pIdx].id,
                productName: nextProducts[pIdx].name,
                type: 'in',
                quantity: ln.receivedQty,
                unitCost: ln.unitCostNet > 0 ? ln.unitCostNet : null,
                reference: `Recepción ${receiptNum} · Alb. ${record.deliveryNoteNumber}`,
                notes: ln.lotNumber ? `Lote: ${ln.lotNumber}` : `Doc: ${filename}`,
              });
            }
          }
        }
      });

      return {
        ...prev,
        goodsReceipts: [...newReceipts, ...prev.goodsReceipts],
        products: nextProducts,
        stockMovements: [...newMovements, ...prev.stockMovements],
        receivingDocuments: (prev.receivingDocuments ?? []).map((d) =>
          d.id === docId
            ? { ...d, scope: 'recepcion', appliedCount: (d.appliedCount ?? 0) + totalLinesCount }
            : d,
        ),
      };
    });

    setStatusMsg(
      `Se registraron ${validGroups.length} ${validGroups.length === 1 ? 'recepción' : 'recepciones'} (${totalLinesCount} líneas) desde "${filename}"${
        updateInventory ? ' con actualización de inventario' : ''
      }.`,
    );
    if (firstCreatedId && onReceiptApplied) {
      onReceiptApplied(firstCreatedId);
    }
  };

  const applyCalendarSchedules = (
    entries: ExtractedScheduleEntry[],
    createMissingSuppliers: boolean,
    docId: string,
    filename: string,
  ) => {
    const valid = entries.filter(
      (e) => e.supplierName.trim() && e.deliveryDaysOfWeek.length > 0,
    );
    if (valid.length === 0) {
      setErrorMsg(
        `No se encontraron proveedores con días de reparto válidos (L-D) en "${filename}".`,
      );
      return;
    }

    let updatedCount = 0;
    let createdCount = 0;

    onUpdateDb((prev) => {
      const nextSuppliers = [...prev.suppliers];
      for (const entry of valid) {
        const key = normKey(entry.supplierName);
        const existingIdx = nextSuppliers.findIndex(
          (s) => normKey(s.name) === key || normKey(s.name).includes(key) || key.includes(normKey(s.name)),
        );
        const uniqueDays = Array.from(
          new Set(entry.deliveryDaysOfWeek.filter((d) => d >= 0 && d <= 6)),
        );
        if (existingIdx >= 0) {
          const cur = nextSuppliers[existingIdx];
          nextSuppliers[existingIdx] = {
            ...cur,
            deliveryDaysOfWeek: uniqueDays,
            deliveryFrequency: entry.deliveryFrequency?.trim() || cur.deliveryFrequency,
            ordersPerMonth:
              typeof entry.ordersPerMonth === 'number' && Number.isFinite(entry.ordersPerMonth)
                ? entry.ordersPerMonth
                : cur.ordersPerMonth,
          };
          updatedCount += 1;
        } else if (createMissingSuppliers) {
          const newSup: Supplier = {
            id: `sup-cal-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            name: entry.supplierName.trim(),
            cifNif: '',
            contactPerson: '',
            phone: '',
            email: '',
            address: '',
            categories: ['General'],
            productsSupplied: [],
            paymentTerms: '30 días',
            deliveryFrequency: entry.deliveryFrequency?.trim() || `${uniqueDays.length} días/semana`,
            deliveryDaysOfWeek: uniqueDays,
            ordersPerMonth:
              typeof entry.ordersPerMonth === 'number' && Number.isFinite(entry.ordersPerMonth)
                ? entry.ordersPerMonth
                : uniqueDays.length * 4,
            estimatedOrderSubtotal: null,
            leadTimeDays: 2,
            minimumOrder: 0,
            deliveryCost: 0,
            discountRate: 0,
            contractConditions: `Calendario importado desde ${filename}`,
            notes: `Calendario cargado desde ${filename}`,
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
          nextSuppliers.push(newSup);
          createdCount += 1;
        }
      }

      return {
        ...prev,
        suppliers: nextSuppliers,
        receivingDocuments: (prev.receivingDocuments ?? []).map((d) =>
          d.id === docId
            ? {
                ...d,
                scope: 'calendario',
                appliedCount: (d.appliedCount ?? 0) + updatedCount + createdCount,
              }
            : d,
        ),
      };
    });

    if (updatedCount === 0 && createdCount === 0) {
      setErrorMsg(
        'Los proveedores del documento no coincidieron con los existentes. Activa "Crear proveedores que no existan" si deseas darlos de alta.',
      );
      return;
    }

    setStatusMsg(
      `Calendario actualizado desde "${filename}": ${updatedCount} proveedor(es) actualizado(s)${
        createdCount > 0 ? ` y ${createdCount} nuevo(s) creado(s)` : ''
      }.`,
    );
  };

  const parsedExcelCalendarPreview = useMemo<ExtractedScheduleEntry[]>(() => {
    if (!excelPreview || excelPreview.mode !== 'calendario') return [];
    const { rows, headers, calendarColMap } = excelPreview;
    const weekdayCols = detectWeekdayColumns(headers);
    const hasWeekdayCols = Object.keys(weekdayCols).length > 0;
    if (!calendarColMap.supplierName) return [];

    const bySup = new Map<string, ExtractedScheduleEntry>();
    for (const row of rows) {
      const supName = (row[calendarColMap.supplierName] || '').trim();
      if (!supName) continue;
      const daysSet = new Set<number>();

      if (calendarColMap.deliveryDays && row[calendarColMap.deliveryDays]) {
        parseDeliveryDaysFromText(row[calendarColMap.deliveryDays]).forEach((d) => daysSet.add(d));
      }
      if (hasWeekdayCols) {
        for (const [dowStr, headerName] of Object.entries(weekdayCols)) {
          if (headerName && isTruthyCell(row[headerName])) {
            daysSet.add(Number(dowStr));
          }
        }
      }
      const freqText = calendarColMap.deliveryFrequency ? (row[calendarColMap.deliveryFrequency] || '').trim() : '';
      if (daysSet.size === 0 && freqText) {
        parseDeliveryDaysFromText(freqText).forEach((d) => daysSet.add(d));
      }
      const ordersNum = calendarColMap.ordersPerMonth ? parseNumeric(row[calendarColMap.ordersPerMonth]) : null;
      const k = normKey(supName);
      const prev = bySup.get(k);
      if (prev) {
        daysSet.forEach((d) => {
          if (!prev.deliveryDaysOfWeek.includes(d)) prev.deliveryDaysOfWeek.push(d);
        });
      } else {
        bySup.set(k, {
          supplierName: supName,
          deliveryDaysOfWeek: Array.from(daysSet),
          deliveryFrequency: freqText || undefined,
          ordersPerMonth: ordersNum,
        });
      }
    }
    return Array.from(bySup.values());
  }, [excelPreview]);

  const handleApplyExcel = () => {
    if (!excelPreview) return;

    if (excelPreview.mode === 'calendario') {
      if (!excelPreview.calendarColMap.supplierName) {
        setErrorMsg('Seleccione la columna de "Proveedor" para importar el calendario.');
        return;
      }
      applyCalendarSchedules(
        parsedExcelCalendarPreview,
        excelPreview.createMissingSuppliers,
        excelPreview.docId,
        excelPreview.filename,
      );
      setExcelPreview(null);
      return;
    }

    const { receiptColMap, rows, fallbackSupplierId, updateInventory, docId, filename } = excelPreview;
    if (!receiptColMap.articleName || !receiptColMap.receivedQty) {
      setErrorMsg('Seleccione al menos las columnas "Artículo / Producto" y "Cant. recibida".');
      return;
    }

    const fallbackSup = db.suppliers.find((s) => s.id === fallbackSupplierId);
    const today = new Date().toISOString().slice(0, 10);
    const grouped = new Map<
      string,
      {
        supplierName: string;
        deliveryNoteNumber: string;
        receivedDate: string;
        receivedTime: string;
        overallTempC: number | null;
        notes: string;
        lines: GoodsReceiptLine[];
      }
    >();

    for (const row of rows) {
      const articleName = (row[receiptColMap.articleName] || '').trim();
      const receivedQty = parseNumeric(row[receiptColMap.receivedQty]);
      if (!articleName || receivedQty === null || receivedQty < 0) continue;

      const supName =
        (receiptColMap.supplierName ? (row[receiptColMap.supplierName] || '').trim() : '') ||
        fallbackSup?.name ||
        'Proveedor Excel';
      const noteNum =
        (receiptColMap.deliveryNoteNumber
          ? (row[receiptColMap.deliveryNoteNumber] || '').trim()
          : '') || `XLS-${filename.replace(/\.[^.]+$/, '').slice(0, 16)}`;
      const recDate = normalizeIsoDate(
        receiptColMap.receivedDate ? row[receiptColMap.receivedDate] : today,
      );
      const orderedQty = receiptColMap.orderedQty
        ? parseNumeric(row[receiptColMap.orderedQty]) ?? receivedQty
        : receivedQty;
      const unitCostNet = receiptColMap.unitCostNet
        ? parseNumeric(row[receiptColMap.unitCostNet]) ?? 0
        : 0;
      const tempC = receiptColMap.temperatureC
        ? parseNumeric(row[receiptColMap.temperatureC])
        : null;

      const groupKey = `${normKey(supName)}__${normKey(noteNum)}__${recDate}`;
      if (!grouped.has(groupKey)) {
        grouped.set(groupKey, {
          supplierName: supName,
          deliveryNoteNumber: noteNum,
          receivedDate: recDate,
          receivedTime: new Date().toTimeString().slice(0, 5),
          overallTempC: tempC,
          notes: `Importado desde Excel ${filename}`,
          lines: [],
        });
      }

      grouped.get(groupKey)!.lines.push({
        id: `tmp-${Math.random().toString(36).slice(2, 7)}`,
        articleName,
        unit: (receiptColMap.unit ? row[receiptColMap.unit] : 'kg') || 'kg',
        orderedQty,
        receivedQty,
        unitCostNet,
        lotNumber: receiptColMap.lotNumber ? (row[receiptColMap.lotNumber] || '').trim() : '',
        expirationDate: receiptColMap.expirationDate
          ? normalizeIsoDate(row[receiptColMap.expirationDate])
          : '',
        temperatureC: tempC,
        packagingOk: true,
        accepted: receivedQty > 0,
        notes: '',
      });
    }

    applyReceiptRecords(Array.from(grouped.values()), updateInventory, docId, filename);
    setExcelPreview(null);
  };

  const handleApplyExtractedPdf = (mode: 'receipt' | 'calendar' | 'both') => {
    if (!extractedPreview) return;
    const { payload, targetSupplierId, updateInventory, createMissingSuppliers, docId, filename } =
      extractedPreview;
    const linkedSup = db.suppliers.find((s) => s.id === targetSupplierId);

    if ((mode === 'receipt' || mode === 'both') && payload.receiptLines.length > 0) {
      const today = new Date().toISOString().slice(0, 10);
      const lines: GoodsReceiptLine[] = payload.receiptLines
        .filter((l) => l.articleName?.trim() && typeof l.receivedQty === 'number')
        .map((l, idx) => ({
          id: `tmp-pdf-${idx}`,
          articleName: l.articleName.trim(),
          unit: l.unit?.trim() || 'kg',
          orderedQty:
            typeof l.orderedQty === 'number' && Number.isFinite(l.orderedQty)
              ? l.orderedQty
              : l.receivedQty,
          receivedQty: l.receivedQty,
          unitCostNet:
            typeof l.unitCostNet === 'number' && Number.isFinite(l.unitCostNet)
              ? l.unitCostNet
              : 0,
          lotNumber: l.lotNumber?.trim() || '',
          expirationDate: l.expirationDate?.trim() || '',
          temperatureC:
            typeof l.temperatureC === 'number' && Number.isFinite(l.temperatureC)
              ? l.temperatureC
              : null,
          packagingOk: true,
          accepted: l.receivedQty > 0,
          notes: '',
        }));

      applyReceiptRecords(
        [
          {
            supplierName: linkedSup?.name || payload.supplierName || 'Proveedor PDF',
            deliveryNoteNumber: payload.deliveryNoteNumber || filename.replace(/\.pdf$/i, ''),
            receivedDate: normalizeIsoDate(payload.receivedDate || today),
            receivedTime: payload.receivedTime || '09:00',
            overallTempC: payload.overallTempC ?? null,
            notes: payload.notes || `Extraído desde PDF ${filename}`,
            lines,
          },
        ],
        updateInventory,
        docId,
        filename,
      );
    }

    if ((mode === 'calendar' || mode === 'both') && payload.scheduleEntries.length > 0) {
      applyCalendarSchedules(payload.scheduleEntries, createMissingSuppliers, docId, filename);
    }

    setExtractedPreview(null);
  };

  const handleDeleteDoc = async (doc: ReceivingDocument) => {
    try {
      await fetch(`/api/receiving-docs/${encodeURIComponent(doc.storedFilename)}`, {
        method: 'DELETE',
      });
    } catch {
      // Ignore
    }
    onUpdateDb((prev) => ({
      ...prev,
      receivingDocuments: (prev.receivingDocuments ?? []).filter((d) => d.id !== doc.id),
    }));
    if (viewerDocId === doc.id) setViewerDocId(null);
    if (expandedTextDocId === doc.id) setExpandedTextDocId(null);
    if (excelPreview?.docId === doc.id) setExcelPreview(null);
    if (extractedPreview?.docId === doc.id) setExtractedPreview(null);
  };

  const filteredDocs = useMemo(() => {
    if (filterScope === 'all') return docs;
    return docs.filter((d) => d.scope === filterScope || d.scope === 'general' || !d.scope);
  }, [docs, filterScope]);

  return (
    <div className="rounded-lg border border-slate-200 bg-white p-5 space-y-3.5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-bold text-[#002D62] flex items-center gap-1.5">
            <FileUp className="h-4 w-4 text-[#CE1126]" />
            Documentos Excel y PDF de Recepción de Mercancías y Calendarios de Entrega
          </h3>
          <p className="text-xs text-slate-600 mt-0.5">
            Suba albaranes, hojas de control APPCC o calendarios semanales de reparto en PDF o Excel (.xlsx, .xls, .csv) para guardarlos y cargar recepciones o días de entrega automáticamente.
          </p>
        </div>
        <span className="text-xs font-mono text-slate-500">
          {docs.length} {docs.length === 1 ? 'documento guardado' : 'documentos guardados'}
        </span>
      </div>

      {/* Dropzone + Controls */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setIsDragging(false);
          const f = e.dataTransfer.files?.[0];
          if (f) void processFile(f);
        }}
        className={`rounded-lg border-2 border-dashed p-3.5 transition-colors flex flex-wrap items-center justify-between gap-3 ${
          isDragging ? 'border-[#CE1126] bg-red-50/40' : 'border-slate-300 bg-slate-50/50'
        }`}
      >
        <div className="flex flex-wrap items-center gap-2.5 flex-1 min-w-[260px]">
          <select
            value={uploadScope}
            onChange={(e) => setUploadScope(e.target.value as 'recepcion' | 'calendario')}
            className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-[#002D62]"
          >
            <option value="recepcion">Tipo: Recepción / Albarán</option>
            <option value="calendario">Tipo: Calendario de Entregas</option>
          </select>

          <select
            value={selectedSupplierId}
            onChange={(e) => setSelectedSupplierId(e.target.value)}
            className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-800"
          >
            <option value="">Varios proveedores / Detectar</option>
            {db.suppliers.map((s) => (
              <option key={s.id} value={s.id}>
                Proveedor: {s.name}
              </option>
            ))}
          </select>

          <input
            type="text"
            value={docNote}
            onChange={(e) => setDocNote(e.target.value)}
            placeholder="Nota opcional (ej: Albarán semanal, ruta verano)"
            className="flex-1 min-w-[180px] rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs"
          />

          <label className="inline-flex items-center gap-1.5 cursor-pointer rounded-md bg-[#002D62] px-4 py-1.5 text-xs font-semibold text-white hover:bg-blue-900 shrink-0">
            <FileUp className="h-3.5 w-3.5" />
            <span>{uploading ? 'Subiendo...' : 'Subir Excel / PDF'}</span>
            <input
              type="file"
              disabled={uploading}
              accept=".pdf,.xlsx,.xls,.csv,application/pdf,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel,text/csv"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) {
                  void processFile(f);
                  e.target.value = '';
                }
              }}
              className="hidden"
            />
          </label>
        </div>

        <span className="text-[11px] text-slate-500">Arrastre aquí .PDF, .XLSX, .XLS o .CSV</span>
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

      {/* Excel Preview Card */}
      {excelPreview && (
        <div className="rounded-md border border-emerald-200 bg-emerald-50/40 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs font-bold text-[#002D62] flex items-center gap-1.5">
              <FileSpreadsheet className="h-4 w-4 text-emerald-700" />
              Importar Excel &ldquo;{excelPreview.filename}&rdquo; ({excelPreview.rows.length} filas)
            </div>
            <div className="flex items-center gap-3">
              <div className="inline-flex rounded border border-slate-300 bg-white p-0.5 text-xs">
                <button
                  type="button"
                  onClick={() =>
                    setExcelPreview((prev) => (prev ? { ...prev, mode: 'recepcion' } : null))
                  }
                  className={`px-2.5 py-1 rounded font-medium ${
                    excelPreview.mode === 'recepcion'
                      ? 'bg-[#002D62] text-white'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Recepción / Albarán
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setExcelPreview((prev) => (prev ? { ...prev, mode: 'calendario' } : null))
                  }
                  className={`px-2.5 py-1 rounded font-medium ${
                    excelPreview.mode === 'calendario'
                      ? 'bg-[#002D62] text-white'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Calendario de Entregas
                </button>
              </div>
              <button
                type="button"
                onClick={() => setExcelPreview(null)}
                className="text-xs text-slate-500 hover:text-slate-800"
              >
                Cerrar
              </button>
            </div>
          </div>

          {excelPreview.mode === 'recepcion' ? (
            <>
              <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-2">
                {RECEIPT_EXCEL_FIELDS.map((f) => (
                  <div key={f.key} className="bg-white rounded border border-slate-200 p-2 text-xs">
                    <div className="font-medium text-slate-700 mb-1">
                      {f.label}
                      {f.required ? ' *' : ''}
                    </div>
                    <select
                      value={excelPreview.receiptColMap[f.key] || ''}
                      onChange={(e) =>
                        setExcelPreview((prev) =>
                          prev
                            ? {
                                ...prev,
                                receiptColMap: { ...prev.receiptColMap, [f.key]: e.target.value },
                              }
                            : null,
                        )
                      }
                      className="w-full rounded border border-slate-300 px-1.5 py-1 text-xs"
                    >
                      <option value="">-- Omitir --</option>
                      {excelPreview.headers.map((h) => (
                        <option key={h} value={h}>
                          {h}
                        </option>
                      ))}
                    </select>
                  </div>
                ))}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 bg-white rounded border border-slate-200 p-2.5 text-xs">
                <div className="flex flex-wrap items-center gap-4">
                  <div className="flex items-center gap-1.5">
                    <span className="text-slate-600">Proveedor por defecto:</span>
                    <select
                      value={excelPreview.fallbackSupplierId}
                      onChange={(e) =>
                        setExcelPreview((prev) =>
                          prev ? { ...prev, fallbackSupplierId: e.target.value } : null,
                        )
                      }
                      className="rounded border border-slate-300 px-2 py-1 text-xs"
                    >
                      <option value="">Usar columna del Excel</option>
                      {db.suppliers.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <label className="inline-flex items-center gap-1.5 font-medium text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={excelPreview.updateInventory}
                      onChange={(e) =>
                        setExcelPreview((prev) =>
                          prev ? { ...prev, updateInventory: e.target.checked } : null,
                        )
                      }
                    />
                    Sumar al stock / inventario automáticamente
                  </label>
                </div>

                <button
                  type="button"
                  onClick={handleApplyExcel}
                  className="rounded bg-emerald-700 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800"
                >
                  Registrar Recepción desde Excel
                </button>
              </div>
            </>
          ) : (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
                {CALENDAR_EXCEL_FIELDS.map((f) => (
                  <div key={f.key} className="bg-white rounded border border-slate-200 p-2 text-xs">
                    <div className="font-medium text-slate-700 mb-1">
                      {f.label}
                      {f.required ? ' *' : ''}
                    </div>
                    <select
                      value={excelPreview.calendarColMap[f.key] || ''}
                      onChange={(e) =>
                        setExcelPreview((prev) =>
                          prev
                            ? {
                                ...prev,
                                calendarColMap: { ...prev.calendarColMap, [f.key]: e.target.value },
                              }
                            : null,
                        )
                      }
                      className="w-full rounded border border-slate-300 px-2 py-1 text-xs"
                    >
                      <option value="">-- Omitir --</option>
                      {excelPreview.headers.map((h) => (
                        <option key={h} value={h}>
                          {h}
                        </option>
                      ))}
                    </select>
                  </div>
                ))}
              </div>

              {parsedExcelCalendarPreview.length > 0 && (
                <div className="overflow-x-auto rounded border border-slate-200 bg-white max-h-56 overflow-y-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 text-slate-600 border-b border-slate-200 sticky top-0">
                      <tr>
                        <th className="px-3 py-1.5">Proveedor</th>
                        <th className="px-3 py-1.5">Días detectados (L-D)</th>
                        <th className="px-3 py-1.5">Frecuencia</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {parsedExcelCalendarPreview.map((entry, i) => (
                        <tr key={`${entry.supplierName}-${i}`}>
                          <td className="px-3 py-1.5 font-semibold text-slate-900">
                            {entry.supplierName}
                          </td>
                          <td className="px-3 py-1.5">
                            <div className="flex flex-wrap gap-1">
                              {WEEKDAY_LABELS.map((w) => {
                                const on = entry.deliveryDaysOfWeek.includes(w.dow);
                                return (
                                  <span
                                    key={w.dow}
                                    className={`w-6 h-5 inline-flex items-center justify-center rounded text-[10px] font-bold border ${
                                      on
                                        ? 'bg-[#002D62] text-white border-[#002D62]'
                                        : 'bg-slate-50 text-slate-400 border-slate-200'
                                    }`}
                                  >
                                    {w.short}
                                  </span>
                                );
                              })}
                            </div>
                          </td>
                          <td className="px-3 py-1.5 text-slate-600">
                            {entry.deliveryFrequency ||
                              (entry.ordersPerMonth ? `${entry.ordersPerMonth} pedidos/mes` : '—')}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3 bg-white rounded border border-slate-200 p-2.5 text-xs">
                <label className="inline-flex items-center gap-1.5 font-medium text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={excelPreview.createMissingSuppliers}
                    onChange={(e) =>
                      setExcelPreview((prev) =>
                        prev ? { ...prev, createMissingSuppliers: e.target.checked } : null,
                      )
                    }
                  />
                  Crear proveedores nuevos si no existen en la ficha
                </label>

                <button
                  type="button"
                  onClick={handleApplyExcel}
                  className="rounded bg-[#002D62] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-blue-900"
                >
                  Aplicar Días al Calendario ({parsedExcelCalendarPreview.length} proveedores)
                </button>
              </div>
            </>
          )}
        </div>
      )}

      {/* PDF AI Extracted Preview */}
      {extractedPreview && (
        <div className="rounded-md border border-blue-200 bg-blue-50/40 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs font-bold text-[#002D62] flex items-center gap-1.5">
              <Sparkles className="h-4 w-4 text-[#CE1126]" />
              Datos extraídos de &ldquo;{extractedPreview.filename}&rdquo;
              {extractedPreview.payload.receiptLines.length > 0 &&
                ` · ${extractedPreview.payload.receiptLines.length} líneas de albarán`}
              {extractedPreview.payload.scheduleEntries.length > 0 &&
                ` · ${extractedPreview.payload.scheduleEntries.length} entregas semanales`}
            </div>
            <button
              type="button"
              onClick={() => setExtractedPreview(null)}
              className="text-xs text-slate-500 hover:text-slate-800"
            >
              Cerrar vista previa
            </button>
          </div>

          {extractedPreview.payload.receiptLines.length > 0 && (
            <div className="space-y-2 bg-white rounded border border-slate-200 p-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex flex-wrap items-center gap-3">
                  <span>
                    <strong>Proveedor:</strong>{' '}
                    {extractedPreview.payload.supplierName || 'No especificado'}
                  </span>
                  {extractedPreview.payload.deliveryNoteNumber && (
                    <span>
                      · <strong>Albarán:</strong> {extractedPreview.payload.deliveryNoteNumber}
                    </span>
                  )}
                  {extractedPreview.payload.receivedDate && (
                    <span>
                      · <strong>Fecha:</strong> {extractedPreview.payload.receivedDate}
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={extractedPreview.targetSupplierId}
                    onChange={(e) =>
                      setExtractedPreview((prev) =>
                        prev ? { ...prev, targetSupplierId: e.target.value } : null,
                      )
                    }
                    className="rounded border border-slate-300 px-2 py-1 text-xs"
                  >
                    <option value="">Proveedor detectado</option>
                    {db.suppliers.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                  <label className="inline-flex items-center gap-1 text-xs text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={extractedPreview.updateInventory}
                      onChange={(e) =>
                        setExtractedPreview((prev) =>
                          prev ? { ...prev, updateInventory: e.target.checked } : null,
                        )
                      }
                    />
                    Actualizar stock
                  </label>
                  <button
                    type="button"
                    onClick={() => handleApplyExtractedPdf('receipt')}
                    className="rounded bg-[#002D62] px-3 py-1 text-xs font-semibold text-white hover:bg-blue-900"
                  >
                    Registrar Recepción
                  </button>
                </div>
              </div>

              <div className="overflow-x-auto max-h-52 overflow-y-auto border border-slate-100 rounded">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-slate-600 border-b border-slate-200 sticky top-0">
                    <tr>
                      <th className="px-2.5 py-1.5">Artículo</th>
                      <th className="px-2.5 py-1.5 text-right">Pedido</th>
                      <th className="px-2.5 py-1.5 text-right">Recibido</th>
                      <th className="px-2.5 py-1.5 text-right">Coste (€)</th>
                      <th className="px-2.5 py-1.5">Lote</th>
                      <th className="px-2.5 py-1.5">Caducidad</th>
                      <th className="px-2.5 py-1.5 text-right">Temp °C</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {extractedPreview.payload.receiptLines.map((ln, idx) => (
                      <tr key={`${ln.articleName}-${idx}`}>
                        <td className="px-2.5 py-1.5 font-medium text-slate-900">{ln.articleName}</td>
                        <td className="px-2.5 py-1.5 text-right font-mono">
                          {ln.orderedQty ?? ln.receivedQty} {ln.unit || 'kg'}
                        </td>
                        <td className="px-2.5 py-1.5 text-right font-mono font-semibold text-[#002D62]">
                          {ln.receivedQty} {ln.unit || 'kg'}
                        </td>
                        <td className="px-2.5 py-1.5 text-right font-mono">
                          {ln.unitCostNet !== undefined && ln.unitCostNet !== null
                            ? formatEUR(ln.unitCostNet)
                            : '—'}
                        </td>
                        <td className="px-2.5 py-1.5 font-mono">{ln.lotNumber || '—'}</td>
                        <td className="px-2.5 py-1.5 font-mono">{ln.expirationDate || '—'}</td>
                        <td className="px-2.5 py-1.5 text-right font-mono">
                          {ln.temperatureC !== undefined && ln.temperatureC !== null
                            ? `${ln.temperatureC}°C`
                            : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {extractedPreview.payload.scheduleEntries.length > 0 && (
            <div className="space-y-2 bg-white rounded border border-slate-200 p-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-bold text-[#002D62]">
                  Días de Reparto Semanales Detectados
                </span>
                <div className="flex items-center gap-3">
                  <label className="inline-flex items-center gap-1 text-xs text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={extractedPreview.createMissingSuppliers}
                      onChange={(e) =>
                        setExtractedPreview((prev) =>
                          prev ? { ...prev, createMissingSuppliers: e.target.checked } : null,
                        )
                      }
                    />
                    Crear proveedores si no existen
                  </label>
                  <button
                    type="button"
                    onClick={() => handleApplyExtractedPdf('calendar')}
                    className="rounded bg-[#CE1126] px-3 py-1 text-xs font-semibold text-white hover:bg-red-700"
                  >
                    Aplicar al Calendario
                  </button>
                </div>
              </div>

              <div className="overflow-x-auto max-h-48 overflow-y-auto border border-slate-100 rounded">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-slate-600 border-b border-slate-200 sticky top-0">
                    <tr>
                      <th className="px-2.5 py-1.5">Proveedor</th>
                      <th className="px-2.5 py-1.5">Días (L - D)</th>
                      <th className="px-2.5 py-1.5">Frecuencia</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {extractedPreview.payload.scheduleEntries.map((sc, idx) => (
                      <tr key={`${sc.supplierName}-${idx}`}>
                        <td className="px-2.5 py-1.5 font-semibold text-slate-900">{sc.supplierName}</td>
                        <td className="px-2.5 py-1.5">
                          <div className="flex flex-wrap gap-1">
                            {WEEKDAY_LABELS.map((w) => {
                              const on = sc.deliveryDaysOfWeek.includes(w.dow);
                              return (
                                <span
                                  key={w.dow}
                                  className={`w-6 h-5 inline-flex items-center justify-center rounded text-[10px] font-bold border ${
                                    on
                                      ? 'bg-[#002D62] text-white border-[#002D62]'
                                      : 'bg-slate-50 text-slate-400 border-slate-200'
                                  }`}
                                >
                                  {w.short}
                                </span>
                              );
                            })}
                          </div>
                        </td>
                        <td className="px-2.5 py-1.5 text-slate-600">
                          {sc.deliveryFrequency ||
                            (sc.ordersPerMonth ? `${sc.ordersPerMonth} pedidos/mes` : '—')}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {extractedPreview.payload.receiptLines.length === 0 &&
            extractedPreview.payload.scheduleEntries.length === 0 && (
              <div className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded p-2.5">
                No se detectaron líneas de albarán ni horarios semanales en este PDF. Puede revisarlo visualmente con &ldquo;Ver PDF&rdquo;.
              </div>
            )}
        </div>
      )}

      {/* Filter & Uploaded Files List */}
      {docs.length > 0 && (
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-slate-700">Archivos guardados ({filteredDocs.length})</span>
            <div className="inline-flex rounded border border-slate-200 bg-slate-50 p-0.5">
              {(
                [
                  { id: 'all', label: 'Todos' },
                  { id: 'recepcion', label: 'Recepción' },
                  { id: 'calendario', label: 'Calendario' },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setFilterScope(f.id)}
                  className={`px-2.5 py-1 rounded text-[11px] font-medium ${
                    filterScope === f.id
                      ? 'bg-white text-[#002D62] shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          <div className="rounded-md border border-slate-200 divide-y divide-slate-100">
            {filteredDocs.map((doc) => {
              const pdfFile = isPdfDoc(doc.filename, doc.mimeType);
              const sheetFile = isSpreadsheetDoc(doc.filename, doc.mimeType);
              const isPdfOpen = viewerDocId === doc.id;
              const isTextOpen = expandedTextDocId === doc.id;

              return (
                <div key={doc.id} className="p-3 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
                    <div className="flex items-center gap-2.5 min-w-0">
                      {sheetFile ? (
                        <FileSpreadsheet className="h-4 w-4 text-emerald-700 shrink-0" />
                      ) : (
                        <FileText className="h-4 w-4 text-[#CE1126] shrink-0" />
                      )}
                      <div className="min-w-0">
                        <div className="font-semibold text-slate-900 truncate flex flex-wrap items-center gap-2">
                          <span>{doc.filename}</span>
                          {doc.scope === 'calendario' ? (
                            <span className="inline-flex items-center gap-1 rounded bg-blue-50 border border-blue-200 px-1.5 py-0.5 text-[10px] font-semibold text-[#002D62]">
                              <CalendarDays className="h-3 w-3" />
                              Calendario
                            </span>
                          ) : doc.scope === 'recepcion' ? (
                            <span className="inline-flex items-center gap-1 rounded bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-800">
                              <ClipboardCheck className="h-3 w-3" />
                              Recepción / Albarán
                            </span>
                          ) : null}
                          {doc.supplierName && (
                            <span className="rounded bg-slate-100 border border-slate-200 px-1.5 py-0.5 text-[10px] font-medium text-slate-700">
                              {doc.supplierName}
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-500 flex flex-wrap items-center gap-2">
                          <span className="font-mono">
                            {doc.uploadedAt.slice(0, 16).replace('T', ' ')}
                          </span>
                          <span>· {formatBytes(doc.sizeBytes)}</span>
                          {doc.notes && <span>· {doc.notes}</span>}
                          {doc.appliedCount !== undefined && doc.appliedCount > 0 && (
                            <span className="text-emerald-700 font-medium">
                              · {doc.appliedCount} registros aplicados
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {pdfFile && (
                        <>
                          <button
                            type="button"
                            disabled={extractingId === doc.id}
                            onClick={() => void handleExtractPdf(doc)}
                            className="inline-flex items-center gap-1 rounded bg-[#CE1126] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-red-700 disabled:opacity-50"
                          >
                            <Sparkles className="h-3.5 w-3.5" />
                            {extractingId === doc.id ? 'Leyendo PDF...' : 'Extraer albarán / calendario'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setViewerDocId(isPdfOpen ? null : doc.id)}
                            className="inline-flex items-center gap-1 rounded border border-slate-200 px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                          >
                            <Eye className="h-3.5 w-3.5" />
                            {isPdfOpen ? 'Cerrar PDF' : 'Ver PDF'}
                          </button>
                        </>
                      )}

                      {sheetFile && (
                        <button
                          type="button"
                          disabled={extractingId === doc.id}
                          onClick={() => void handleOpenSavedExcel(doc)}
                          className="inline-flex items-center gap-1 rounded bg-emerald-700 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-emerald-800 disabled:opacity-50"
                        >
                          <FileSpreadsheet className="h-3.5 w-3.5" />
                          {extractingId === doc.id ? 'Abriendo...' : 'Importar a Recepción / Calendario'}
                        </button>
                      )}

                      {doc.extractedTextPreview && (
                        <button
                          type="button"
                          onClick={() => setExpandedTextDocId(isTextOpen ? null : doc.id)}
                          className="rounded border border-slate-200 px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                        >
                          {isTextOpen ? 'Ocultar vista' : 'Vista previa'}
                        </button>
                      )}

                      <a
                        href={`/api/receiving-docs/${encodeURIComponent(doc.storedFilename)}`}
                        download={doc.filename}
                        className="inline-flex items-center gap-1 rounded border border-slate-200 px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                      >
                        <Download className="h-3.5 w-3.5" />
                        Descargar
                      </a>

                      <button
                        type="button"
                        onClick={() => void handleDeleteDoc(doc)}
                        className="rounded border border-red-200 p-1 text-[#CE1126] hover:bg-red-50"
                        title="Eliminar documento"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  {isPdfOpen && pdfFile && (
                    <div className="rounded border border-slate-200 overflow-hidden bg-slate-100">
                      <iframe
                        src={`/api/receiving-docs/${encodeURIComponent(doc.storedFilename)}?inline=1`}
                        title={doc.filename}
                        className="w-full h-[460px] bg-white"
                      />
                    </div>
                  )}

                  {isTextOpen && doc.extractedTextPreview && (
                    <pre className="rounded bg-slate-50 border border-slate-200 p-3 text-[11px] font-mono text-slate-700 whitespace-pre-wrap max-h-52 overflow-y-auto">
                      {doc.extractedTextPreview}
                    </pre>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
