import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  Eye,
  FileSpreadsheet,
  FileText,
  FileUp,
  Sparkles,
  Trash2,
} from 'lucide-react';
import {
  GuayMimaiDatabase,
  Product,
  Supplier,
  SupplierCatalogItem,
  SupplierDocument,
} from '../types/fb';
import { formatEUR, round2 } from '../engine/calculations';
import { autoMapHeaders, parseNumeric, parseUploadedFile } from '../utils/importers';

import {
  groupRowsByUniqueSupplier,
  mergeClassifiedSuppliersIntoDb,
  RawMultiSupplierRow,
} from '../utils/supplierClassifier';

const SUPPLIER_EXCEL_FIELDS = [
  {
    key: 'supplierName',
    label: 'Proveedor',
    aliases: ['proveedor', 'supplier', 'empresa', 'distribuidor'],
  },
  {
    key: 'category',
    label: 'Categoría',
    aliases: ['categoria', 'category', 'familia', 'grupo'],
  },
  {
    key: 'itemName',
    label: 'Artículo / Producto',
    aliases: ['articulo', 'producto', 'item', 'nombre', 'descripcion', 'referencia', 'name'],
    required: true,
  },
  {
    key: 'purchaseFormat',
    label: 'Formato de compra',
    aliases: ['formatodecompra', 'formato', 'presentacion', 'envase', 'pack'],
  },
  {
    key: 'unitCostNet',
    label: 'Precio formato / Coste (€)',
    aliases: ['preciodeformato', 'coste', 'costo', 'precio', 'preciounitario', 'tarifa', 'importe', 'neto', 'unitcost', 'price'],
    required: true,
  },
  {
    key: 'qtyPerOrder',
    label: 'Cant. para pedir',
    aliases: ['cantidadparapedir', 'cantidad', 'cant', 'pedido', 'qty', 'unidades'],
  },
  {
    key: 'deliveryFrequency',
    label: 'Frecuencia entrega',
    aliases: ['frecuenciaentrega', 'frecuencia', 'entrega', 'cadencia', 'periodicidad'],
  },
  {
    key: 'unit',
    label: 'Unidad (opcional)',
    aliases: ['unidad', 'ud', 'um', 'unit', 'medida'],
  },
  {
    key: 'vatRate',
    label: 'IVA %',
    aliases: ['iva', 'vat', 'impuesto', 'tax'],
  },
];

interface ExtractedSupplierPayload {
  supplierName?: string;
  cifNif?: string;
  phone?: string;
  email?: string;
  paymentTerms?: string;
  deliveryFrequency?: string;
  ordersPerMonth?: number | null;
  deliveryCost?: number | null;
  minimumOrder?: number | null;
  items: {
    itemName: string;
    unit?: string;
    unitCostNet: number;
    vatRate?: number | null;
    qtyPerOrder?: number | null;
  }[];
}

interface ParsedExcelPreview {
  docId: string;
  filename: string;
  headers: string[];
  rows: Record<string, string>[];
  columnMap: Record<string, string>;
  targetSupplierId: string;
  multiSupplierMode: boolean;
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

function normalizeUnit(u?: string): SupplierCatalogItem['unit'] {
  const s = (u || '').toLowerCase().trim();
  if (s === 'g' || s === 'gr' || s === 'gramo' || s === 'gramos') return 'g';
  if (s === 'l' || s === 'lt' || s === 'litro' || s === 'litros') return 'L';
  if (s === 'ml') return 'ml';
  if (s === 'ud' || s === 'uds' || s === 'unidad' || s === 'unidades' || s === 'caja' || s === 'paq') return 'ud';
  return 'kg';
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

export function SupplierPdfUploadPanel({
  db,
  onUpdateDb,
}: {
  db: GuayMimaiDatabase;
  onUpdateDb: (updater: (prev: GuayMimaiDatabase) => GuayMimaiDatabase) => void;
}) {
  const [selectedSupplierId, setSelectedSupplierId] = useState<string>('');
  const [docNote, setDocNote] = useState('');
  const [isDragging, setIsDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [extractingId, setExtractingId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState('');
  const [statusMsg, setStatusMsg] = useState('');
  const [expandedTextDocId, setExpandedTextDocId] = useState<string | null>(null);
  const [viewerDocId, setViewerDocId] = useState<string | null>(null);
  const [excelPreview, setExcelPreview] = useState<ParsedExcelPreview | null>(null);
  const [extractedPreview, setExtractedPreview] = useState<{
    docId: string;
    filename: string;
    targetSupplierId: string;
    payload: ExtractedSupplierPayload;
  } | null>(null);

  const docs = db.supplierDocuments ?? [];
  const docsRef = useRef(docs);
  docsRef.current = docs;
  const syncedDiskRef = useRef(false);

  useEffect(() => {
    if (syncedDiskRef.current) return;
    let active = true;
    const timer = window.setTimeout(() => {
      fetch('/api/supplier-docs/list')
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
              const toAdd: SupplierDocument[] = missing.map((f) => ({
                id: `sdoc-disk-${f.storedFilename.slice(0, 18)}`,
                filename: f.filename,
                storedFilename: f.storedFilename,
                mimeType: f.mimeType,
                sizeBytes: f.sizeBytes,
                uploadedAt: f.uploadedAt,
              }));
              onUpdateDb((prev) => {
                const existing = prev.supplierDocuments ?? [];
                const uniqueNew = toAdd.filter(
                  (a) => !existing.some((d) => d.storedFilename === a.storedFilename),
                );
                if (uniqueNew.length === 0) return prev;
                return { ...prev, supplierDocuments: [...uniqueNew, ...existing] };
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

  const processDocumentFile = async (file: File) => {
    setErrorMsg('');
    setStatusMsg('');
    const isPdf = isPdfDoc(file.name, file.type);
    const isSheet = isSpreadsheetDoc(file.name, file.type);

    if (!isPdf && !isSheet) {
      setErrorMsg('Formato no compatible. Suba un documento PDF (.pdf) o Excel / CSV (.xlsx, .xls, .csv).');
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

      const uploadRes = await fetch('/api/supplier-docs', {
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
        throw new Error(err.error || 'No se pudo guardar el documento del proveedor.');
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
          // Optional text preview
        }
      } else if (isSheet) {
        try {
          const parsed = await parseUploadedFile(file);
          if (parsed.rows.length > 0) {
            const previewLines = [
              parsed.headers.join(' | '),
              ...parsed.rows.slice(0, 40).map((r) => parsed.headers.map((h) => r[h] || '').join(' | ')),
            ];
            extractedTextPreview = previewLines.join('\n');

            const colMap = autoMapHeaders(parsed.headers, SUPPLIER_EXCEL_FIELDS);
            setExcelPreview({
              docId: uploadedMeta.id,
              filename: file.name,
              headers: parsed.headers,
              rows: parsed.rows,
              columnMap: colMap,
              targetSupplierId: selectedSupplierId || db.suppliers[0]?.id || '__new__',
              multiSupplierMode: Boolean(colMap.supplierName),
            });
            setExtractedPreview(null);
          }
        } catch {
          // Keep Excel stored even if layout is custom
        }
      }

      const linkedSupplier = db.suppliers.find((s) => s.id === selectedSupplierId);
      const newDoc: SupplierDocument = {
        id: uploadedMeta.id,
        filename: file.name,
        storedFilename: uploadedMeta.storedFilename,
        mimeType: uploadedMeta.mimeType,
        sizeBytes: uploadedMeta.sizeBytes,
        uploadedAt: uploadedMeta.uploadedAt,
        supplierId: linkedSupplier?.id,
        supplierName: linkedSupplier?.name,
        notes: docNote.trim() || undefined,
        extractedTextPreview,
      };

      onUpdateDb((prev) => ({
        ...prev,
        supplierDocuments: [newDoc, ...(prev.supplierDocuments ?? [])],
      }));

      setDocNote('');
      setStatusMsg(
        isSheet
          ? `Excel "${file.name}" guardado${linkedSupplier ? ` para ${linkedSupplier.name}` : ''}. Revise la vista previa debajo para aplicar sus artículos y costes al proveedor.`
          : `PDF "${file.name}" subido y guardado${linkedSupplier ? ` para ${linkedSupplier.name}` : ''}. Puede previsualizarlo o pulsar "Extraer tarifas" si contiene precios.`,
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Error subiendo el documento.');
    } finally {
      setUploading(false);
    }
  };

  const handleOpenSavedExcel = async (doc: SupplierDocument) => {
    setErrorMsg('');
    setStatusMsg('');
    setExtractingId(doc.id);
    try {
      const res = await fetch(`/api/supplier-docs/${encodeURIComponent(doc.storedFilename)}`);
      if (!res.ok) throw new Error('No se pudo descargar el Excel desde el servidor.');
      const blob = await res.blob();
      const file = new File([blob], doc.filename, { type: doc.mimeType });
      const parsed = await parseUploadedFile(file);
      if (parsed.rows.length === 0) {
        setErrorMsg(`El archivo "${doc.filename}" no contiene filas de datos.`);
        return;
      }
      const colMap = autoMapHeaders(parsed.headers, SUPPLIER_EXCEL_FIELDS);
      setExcelPreview({
        docId: doc.id,
        filename: doc.filename,
        headers: parsed.headers,
        rows: parsed.rows,
        columnMap: colMap,
        targetSupplierId: doc.supplierId || db.suppliers[0]?.id || '__new__',
        multiSupplierMode: Boolean(colMap.supplierName),
      });
      setExtractedPreview(null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Error leyendo el archivo Excel.');
    } finally {
      setExtractingId(null);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      void processDocumentFile(file);
      e.target.value = '';
    }
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      void processDocumentFile(file);
    }
  };

  const handleExtractSupplierPdf = async (doc: SupplierDocument) => {
    setErrorMsg('');
    setStatusMsg('');
    setExtractingId(doc.id);
    try {
      const res = await fetch('/api/supplier-docs/extract', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          storedFilename: doc.storedFilename,
          mimeType: doc.mimeType,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || 'No se pudo analizar el PDF con IA.');
      }

      const payload: ExtractedSupplierPayload = {
        supplierName: typeof data.supplierName === 'string' ? data.supplierName : undefined,
        cifNif: typeof data.cifNif === 'string' ? data.cifNif : undefined,
        phone: typeof data.phone === 'string' ? data.phone : undefined,
        email: typeof data.email === 'string' ? data.email : undefined,
        paymentTerms: typeof data.paymentTerms === 'string' ? data.paymentTerms : undefined,
        deliveryFrequency: typeof data.deliveryFrequency === 'string' ? data.deliveryFrequency : undefined,
        ordersPerMonth:
          typeof data.ordersPerMonth === 'number' && Number.isFinite(data.ordersPerMonth)
            ? data.ordersPerMonth
            : null,
        deliveryCost:
          typeof data.deliveryCost === 'number' && Number.isFinite(data.deliveryCost)
            ? data.deliveryCost
            : null,
        minimumOrder:
          typeof data.minimumOrder === 'number' && Number.isFinite(data.minimumOrder)
            ? data.minimumOrder
            : null,
        items: Array.isArray(data.items) ? data.items : [],
      };

      const matchedSup =
        db.suppliers.find((s) => s.id === doc.supplierId) ||
        (payload.supplierName
          ? db.suppliers.find(
              (s) => s.name.toLowerCase().trim() === payload.supplierName!.toLowerCase().trim(),
            )
          : undefined);

      setExcelPreview(null);
      setExtractedPreview({
        docId: doc.id,
        filename: doc.filename,
        targetSupplierId: matchedSup?.id ?? '__new__',
        payload,
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Error extrayendo datos del PDF.');
    } finally {
      setExtractingId(null);
    }
  };

  const applyCatalogItemsToSupplier = (
    payload: ExtractedSupplierPayload,
    targetSupplierId: string,
    docId: string,
    filename: string,
  ) => {
    const validItems = payload.items.filter(
      (it) => it.itemName?.trim() && typeof it.unitCostNet === 'number' && Number.isFinite(it.unitCostNet),
    );
    if (validItems.length === 0) {
      setErrorMsg(`No se encontraron líneas válidas con nombre y coste neto en "${filename}".`);
      return;
    }

    let appliedSupplierName =
      payload.supplierName?.trim() || `Proveedor (${filename.replace(/\.[^.]+$/, '')})`;

    onUpdateDb((prev) => {
      let nextSuppliers = [...prev.suppliers];
      let nextProducts = [...prev.products];
      let targetSupId = targetSupplierId;

      if (targetSupId === '__new__') {
        targetSupId = `sup-doc-${Date.now()}`;
        const newSup: Supplier = {
          id: targetSupId,
          name: appliedSupplierName,
          cifNif: payload.cifNif?.trim() || '',
          contactPerson: '',
          phone: payload.phone?.trim() || '',
          email: payload.email?.trim() || '',
          address: '',
          categories: ['General'],
          productsSupplied: validItems.map((i) => i.itemName.trim()),
          paymentTerms: payload.paymentTerms?.trim() || '30 días',
          deliveryFrequency: payload.deliveryFrequency?.trim() || 'Según tarifa',
          deliveryDaysOfWeek: [],
          ordersPerMonth: payload.ordersPerMonth ?? null,
          estimatedOrderSubtotal: null,
          leadTimeDays: 2,
          minimumOrder: payload.minimumOrder ?? 0,
          deliveryCost: payload.deliveryCost ?? 0,
          discountRate: 0,
          contractConditions: `Importado desde ${filename}`,
          notes: `Tarifa cargada desde ${filename}`,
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
        nextSuppliers = [newSup, ...nextSuppliers];
      } else {
        const existingSup = nextSuppliers.find((s) => s.id === targetSupId);
        if (existingSup) appliedSupplierName = existingSup.name;
      }

      nextSuppliers = nextSuppliers.map((sup) => {
        if (sup.id !== targetSupId) return sup;

        const existingCatalog = [...(sup.catalogItems ?? [])];
        validItems.forEach((row, idx) => {
          const itemName = row.itemName.trim();
          const unit = normalizeUnit(row.unit);
          const cost = round2(row.unitCostNet);
          const vatRate =
            typeof row.vatRate === 'number' && Number.isFinite(row.vatRate) ? row.vatRate : 10;
          const qtyPerOrder =
            typeof row.qtyPerOrder === 'number' && Number.isFinite(row.qtyPerOrder)
              ? row.qtyPerOrder
              : null;

          const existingProdIdx = nextProducts.findIndex(
            (p) => p.name.toLowerCase() === itemName.toLowerCase(),
          );
          let linkedProdId: string;
          if (existingProdIdx >= 0) {
            linkedProdId = nextProducts[existingProdIdx].id;
            nextProducts[existingProdIdx] = {
              ...nextProducts[existingProdIdx],
              primarySupplierId: sup.id,
              manualReferencePrice: cost,
              manualPriceNote: `Tarifa ${sup.name}`,
            };
          } else {
            linkedProdId = `prod-doc-${Date.now()}-${idx}`;
            const newProd: Product = {
              id: linkedProdId,
              code: `DOC-${nextProducts.length + 1}`,
              name: itemName,
              family: sup.categories[0] || 'Materia Prima',
              subfamily: sup.name,
              category: sup.categories[0] || 'Proveedor',
              baseUnit: unit,
              currentStock: 0,
              minStock: qtyPerOrder ? round2(qtyPerOrder) : 5,
              maxStock: qtyPerOrder ? round2(qtyPerOrder * 3) : 30,
              safetyStock: qtyPerOrder ? round2(qtyPerOrder * 0.5) : 2,
              leadTimeDays: sup.leadTimeDays ?? 2,
              deliveriesPerWeek: sup.ordersPerMonth ? round2(sup.ordersPerMonth / 4.33) : 2,
              storageLocation: 'Almacén',
              primarySupplierId: sup.id,
              manualReferencePrice: cost,
              manualPriceNote: `Tarifa ${sup.name}`,
              createdAt: new Date().toISOString(),
            };
            nextProducts = [newProd, ...nextProducts];
          }

          const catIdx = existingCatalog.findIndex(
            (c) => c.itemName.toLowerCase() === itemName.toLowerCase(),
          );
          if (catIdx >= 0) {
            existingCatalog[catIdx] = {
              ...existingCatalog[catIdx],
              productId: linkedProdId,
              unit,
              unitCostNet: cost,
              vatRate,
              qtyPerOrder: qtyPerOrder ?? existingCatalog[catIdx].qtyPerOrder,
            };
          } else {
            existingCatalog.push({
              id: `cat-doc-${Date.now()}-${idx}`,
              productId: linkedProdId,
              itemName,
              unit,
              unitCostNet: cost,
              vatRate,
              qtyPerOrder,
              notes: `Desde ${filename}`,
            });
          }
        });

        return {
          ...sup,
          cifNif: sup.cifNif || payload.cifNif || '',
          phone: sup.phone || payload.phone || '',
          email: sup.email || payload.email || '',
          ordersPerMonth: sup.ordersPerMonth ?? payload.ordersPerMonth ?? null,
          deliveryFrequency:
            sup.deliveryFrequency || payload.deliveryFrequency || sup.deliveryFrequency,
          deliveryCost: sup.deliveryCost || (payload.deliveryCost ?? 0),
          minimumOrder: sup.minimumOrder || (payload.minimumOrder ?? 0),
          productsSupplied: Array.from(
            new Set([...sup.productsSupplied, ...validItems.map((v) => v.itemName.trim())]),
          ),
          catalogItems: existingCatalog,
        };
      });

      return {
        ...prev,
        suppliers: nextSuppliers,
        products: nextProducts,
        supplierDocuments: (prev.supplierDocuments ?? []).map((d) =>
          d.id === docId
            ? {
                ...d,
                supplierId: targetSupId,
                supplierName: appliedSupplierName,
                appliedItemsCount: validItems.length,
              }
            : d,
        ),
      };
    });

    setStatusMsg(
      `Se aplicaron ${validItems.length} artículos/tarifas de "${filename}" al proveedor "${appliedSupplierName}".`,
    );
  };

  const handleApplyExtractedSupplier = () => {
    if (!extractedPreview) return;
    applyCatalogItemsToSupplier(
      extractedPreview.payload,
      extractedPreview.targetSupplierId,
      extractedPreview.docId,
      extractedPreview.filename,
    );
    setExtractedPreview(null);
  };

  const buildClassifiedGroupsFromPreview = (preview: ParsedExcelPreview) => {
    const { columnMap, rows } = preview;
    if (!columnMap.supplierName || !columnMap.itemName || !columnMap.unitCostNet) return [];
    const rawRows: RawMultiSupplierRow[] = [];
    for (const row of rows) {
      const sup = (row[columnMap.supplierName] || '').trim();
      const item = (row[columnMap.itemName] || '').trim();
      const price = parseNumeric(row[columnMap.unitCostNet]);
      if (!sup || !item || price === null || price < 0) continue;
      rawRows.push({
        supplierName: sup,
        category: columnMap.category ? row[columnMap.category] : undefined,
        itemName: item,
        purchaseFormat: columnMap.purchaseFormat ? row[columnMap.purchaseFormat] : undefined,
        formatPrice: price,
        qtyRaw: columnMap.qtyPerOrder ? row[columnMap.qtyPerOrder] : undefined,
        unitRaw: columnMap.unit ? row[columnMap.unit] : undefined,
        vatRate: columnMap.vatRate ? parseNumeric(row[columnMap.vatRate]) : null,
        deliveryFrequency: columnMap.deliveryFrequency
          ? row[columnMap.deliveryFrequency]
          : undefined,
      });
    }
    return groupRowsByUniqueSupplier(rawRows);
  };

  const handleApplyAllClassifiedSuppliers = () => {
    if (!excelPreview) return;
    const groups = buildClassifiedGroupsFromPreview(excelPreview);
    if (groups.length === 0) {
      setErrorMsg(
        'No se pudieron agrupar proveedores. Verifique las columnas "Proveedor", "Artículo" y "Precio".',
      );
      return;
    }

    let summary = { created: 0, updated: 0, items: 0 };
    onUpdateDb((prev) => {
      const merged = mergeClassifiedSuppliersIntoDb(
        prev,
        groups,
        excelPreview.filename,
        excelPreview.docId,
      );
      summary = {
        created: merged.suppliersCreated,
        updated: merged.suppliersUpdated,
        items: merged.totalItemsApplied,
      };
      return merged.nextDb;
    });

    setStatusMsg(
      `Clasificados ${groups.length} proveedores únicos sin duplicados (${summary.items} artículos en total) desde "${excelPreview.filename}".`,
    );
    setExcelPreview(null);
  };

  const handleApplyExcelToSupplier = () => {
    if (!excelPreview) return;
    if (excelPreview.multiSupplierMode && excelPreview.columnMap.supplierName) {
      handleApplyAllClassifiedSuppliers();
      return;
    }

    const { columnMap, rows, targetSupplierId, docId, filename } = excelPreview;
    if (!columnMap.itemName || !columnMap.unitCostNet) {
      setErrorMsg('Seleccione al menos las columnas de "Artículo / Producto" y "Precio formato / Coste (€)".');
      return;
    }

    const items: ExtractedSupplierPayload['items'] = [];
    let detectedSupplierName = '';

    rows.forEach((row) => {
      const name = (row[columnMap.itemName] || '').trim();
      const cost = parseNumeric(row[columnMap.unitCostNet]);
      if (!name || cost === null || cost < 0) return;
      if (!detectedSupplierName && columnMap.supplierName) {
        detectedSupplierName = (row[columnMap.supplierName] || '').trim();
      }
      const vat = columnMap.vatRate ? parseNumeric(row[columnMap.vatRate]) : null;
      const qty = columnMap.qtyPerOrder ? parseNumeric(row[columnMap.qtyPerOrder]) : null;
      items.push({
        itemName: name,
        unit: columnMap.unit ? row[columnMap.unit] : 'kg',
        unitCostNet: cost,
        vatRate: vat,
        qtyPerOrder: qty,
      });
    });

    applyCatalogItemsToSupplier(
      {
        supplierName: detectedSupplierName || undefined,
        items,
      },
      targetSupplierId,
      docId,
      filename,
    );
    setExcelPreview(null);
  };

  const handleDeleteDoc = async (doc: SupplierDocument) => {
    try {
      await fetch(`/api/supplier-docs/${encodeURIComponent(doc.storedFilename)}`, {
        method: 'DELETE',
      });
    } catch {
      // Ignore if already deleted
    }
    onUpdateDb((prev) => ({
      ...prev,
      supplierDocuments: (prev.supplierDocuments ?? []).filter((d) => d.id !== doc.id),
    }));
    if (viewerDocId === doc.id) setViewerDocId(null);
    if (expandedTextDocId === doc.id) setExpandedTextDocId(null);
    if (extractedPreview?.docId === doc.id) setExtractedPreview(null);
    if (excelPreview?.docId === doc.id) setExcelPreview(null);
  };

  return (
    <div className="rounded-lg border border-slate-200 bg-white p-5 space-y-3.5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-bold text-[#002D62] flex items-center gap-1.5">
            <FileUp className="h-4 w-4 text-[#CE1126]" />
            Documentos PDF y Excel de Proveedores, Tarifas y Frecuencia de Compras
          </h3>
          <p className="text-xs text-slate-600 mt-0.5">
            Suba catálogos, presupuestos, tarifas de costes o acuerdos de frecuencia de entrega en PDF o Excel (.xlsx, .xls, .csv) para guardarlos junto a sus proveedores o cargar sus precios al tarifario.
          </p>
        </div>
        <span className="text-xs font-mono text-slate-500">
          {docs.length} {docs.length === 1 ? 'documento guardado' : 'documentos guardados'}
        </span>
      </div>

      {/* Drag & Drop + Supplier selector + Note */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={handleDrop}
        className={`rounded-lg border-2 border-dashed p-3.5 transition-colors flex flex-wrap items-center justify-between gap-3 ${
          isDragging ? 'border-[#CE1126] bg-red-50/40' : 'border-slate-300 bg-slate-50/50'
        }`}
      >
        <div className="flex flex-wrap items-center gap-2.5 flex-1 min-w-[260px]">
          <select
            value={selectedSupplierId}
            onChange={(e) => setSelectedSupplierId(e.target.value)}
            className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-800"
          >
            <option value="">Documento general / Nuevo proveedor</option>
            {db.suppliers.map((s) => (
              <option key={s.id} value={s.id}>
                Vincular a: {s.name}
              </option>
            ))}
          </select>

          <input
            type="text"
            value={docNote}
            onChange={(e) => setDocNote(e.target.value)}
            placeholder="Nota opcional (ej: Tarifa carnes mayo, frecuencia 2/semana)"
            className="flex-1 min-w-[200px] rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs"
          />

          <label className="inline-flex items-center gap-1.5 cursor-pointer rounded-md bg-[#002D62] px-4 py-1.5 text-xs font-semibold text-white hover:bg-blue-900 shrink-0">
            <FileUp className="h-3.5 w-3.5" />
            <span>{uploading ? 'Subiendo...' : 'Subir PDF / Excel'}</span>
            <input
              type="file"
              disabled={uploading}
              accept=".pdf,.xlsx,.xls,.csv,application/pdf,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel,text/csv"
              onChange={handleFileChange}
              className="hidden"
            />
          </label>
        </div>

        <span className="text-[11px] text-slate-500">Arrastre aquí archivo .PDF o .XLSX/.XLS/.CSV</span>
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

      {/* Excel / CSV Column Mapping & Multi-Supplier Classifier Preview */}
      {excelPreview && (() => {
        const groupedPreview = buildClassifiedGroupsFromPreview(excelPreview);
        const hasSupplierColumn = Boolean(excelPreview.columnMap.supplierName);
        return (
          <div className="rounded-md border border-emerald-200 bg-emerald-50/40 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-bold text-[#002D62] flex items-center gap-1.5">
                <FileSpreadsheet className="h-4 w-4 text-emerald-700" />
                Clasificar Excel &ldquo;{excelPreview.filename}&rdquo; ({excelPreview.rows.length} líneas
                {groupedPreview.length > 0 ? ` · ${groupedPreview.length} proveedores únicos sin repetir` : ''})
              </div>
              <button
                type="button"
                onClick={() => setExcelPreview(null)}
                className="text-xs text-slate-500 hover:text-slate-800"
              >
                Cerrar vista previa
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-5 gap-2">
              {SUPPLIER_EXCEL_FIELDS.map((f) => (
                <div key={f.key} className="bg-white rounded border border-slate-200 p-2 text-xs">
                  <div className="font-medium text-slate-700 mb-1">
                    {f.label}
                    {f.required ? ' *' : ''}
                  </div>
                  <select
                    value={excelPreview.columnMap[f.key] || ''}
                    onChange={(e) =>
                      setExcelPreview((prev) =>
                        prev
                          ? { ...prev, columnMap: { ...prev.columnMap, [f.key]: e.target.value } }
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

            {hasSupplierColumn && (
              <div className="flex flex-wrap items-center justify-between gap-2 bg-white rounded border border-slate-200 p-2.5 text-xs">
                <div className="flex items-center gap-3">
                  <label className="inline-flex items-center gap-1.5 font-semibold text-[#002D62] cursor-pointer">
                    <input
                      type="radio"
                      checked={excelPreview.multiSupplierMode}
                      onChange={() =>
                        setExcelPreview((prev) => (prev ? { ...prev, multiSupplierMode: true } : null))
                      }
                    />
                    Clasificar TODOS los proveedores sin repetir ({groupedPreview.length} únicos)
                  </label>
                  <label className="inline-flex items-center gap-1.5 text-slate-600 cursor-pointer">
                    <input
                      type="radio"
                      checked={!excelPreview.multiSupplierMode}
                      onChange={() =>
                        setExcelPreview((prev) => (prev ? { ...prev, multiSupplierMode: false } : null))
                      }
                    />
                    Aplicar todo a un único proveedor
                  </label>
                </div>
              </div>
            )}

            {excelPreview.multiSupplierMode && groupedPreview.length > 0 ? (
              <div className="space-y-2.5">
                <div className="overflow-x-auto rounded border border-slate-200 bg-white max-h-64 overflow-y-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 text-slate-600 border-b border-slate-200 sticky top-0">
                      <tr>
                        <th className="px-3 py-1.5 font-medium">Proveedor (único)</th>
                        <th className="px-3 py-1.5 font-medium">Categorías</th>
                        <th className="px-3 py-1.5 font-medium text-right">Artículos</th>
                        <th className="px-3 py-1.5 font-medium">Frecuencia</th>
                        <th className="px-3 py-1.5 font-medium text-right">Est. Mensual</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {groupedPreview.map((g) => (
                        <tr key={g.key}>
                          <td className="px-3 py-1.5 font-semibold text-slate-900">{g.supplierName}</td>
                          <td className="px-3 py-1.5 text-slate-600">{g.categories.join(', ') || 'General'}</td>
                          <td className="px-3 py-1.5 text-right font-mono">{g.items.length}</td>
                          <td className="px-3 py-1.5 text-slate-600">{g.deliveryFrequency}</td>
                          <td className="px-3 py-1.5 text-right font-mono font-semibold text-[#002D62]">
                            {formatEUR(g.estimatedMonthlyTotal)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={handleApplyAllClassifiedSuppliers}
                    className="rounded bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800"
                  >
                    Clasificar y guardar {groupedPreview.length} proveedores sin duplicar
                  </button>
                </div>
              </div>
            ) : (
              <div className="flex flex-wrap items-center justify-between gap-2 bg-white rounded border border-slate-200 p-2.5 text-xs">
                <div className="flex items-center gap-2">
                  <span className="text-slate-600 font-medium">Aplicar al proveedor:</span>
                  <select
                    value={excelPreview.targetSupplierId}
                    onChange={(e) =>
                      setExcelPreview((prev) =>
                        prev ? { ...prev, targetSupplierId: e.target.value } : null,
                      )
                    }
                    className="rounded border border-slate-300 px-2 py-1 text-xs"
                  >
                    <option value="__new__">+ Crear nuevo proveedor desde este Excel</option>
                    {db.suppliers.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </div>
                <button
                  type="button"
                  onClick={handleApplyExcelToSupplier}
                  className="rounded bg-emerald-700 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800"
                >
                  Aplicar tarifas Excel a Proveedor
                </button>
              </div>
            )}
          </div>
        );
      })()}

      {/* AI Extraction Preview from PDF */}
      {extractedPreview && (
        <div className="rounded-md border border-blue-200 bg-blue-50/40 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs font-bold text-[#002D62] flex items-center gap-1.5">
              <Sparkles className="h-4 w-4 text-[#CE1126]" />
              Datos detectados en &ldquo;{extractedPreview.filename}&rdquo; ({extractedPreview.payload.items.length} artículos)
            </div>
            <button
              type="button"
              onClick={() => setExtractedPreview(null)}
              className="text-xs text-slate-500 hover:text-slate-800"
            >
              Cerrar vista previa
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-3 text-xs bg-white rounded border border-slate-200 p-2.5">
            <span>
              <strong>Proveedor detectado:</strong> {extractedPreview.payload.supplierName || 'No especificado'}
            </span>
            {extractedPreview.payload.ordersPerMonth && (
              <span>
                · <strong>Frecuencia:</strong> {extractedPreview.payload.ordersPerMonth} pedidos/mes
              </span>
            )}
            {extractedPreview.payload.deliveryFrequency && (
              <span>· ({extractedPreview.payload.deliveryFrequency})</span>
            )}
            <div className="ml-auto flex items-center gap-2">
              <span className="text-slate-600">Guardar en:</span>
              <select
                value={extractedPreview.targetSupplierId}
                onChange={(e) =>
                  setExtractedPreview((prev) =>
                    prev ? { ...prev, targetSupplierId: e.target.value } : null,
                  )
                }
                className="rounded border border-slate-300 px-2 py-1 text-xs"
              >
                <option value="__new__">
                  + Crear proveedor ({extractedPreview.payload.supplierName || 'Nuevo desde PDF'})
                </option>
                {db.suppliers.map((s) => (
                  <option key={s.id} value={s.id}>
                    Actualizar: {s.name}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={handleApplyExtractedSupplier}
                className="rounded bg-[#CE1126] px-3 py-1 text-xs font-semibold text-white hover:bg-red-700"
              >
                Aplicar a Proveedores y Tarifas
              </button>
            </div>
          </div>

          {extractedPreview.payload.items.length > 0 && (
            <div className="overflow-x-auto rounded border border-slate-200 bg-white max-h-60 overflow-y-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-600 border-b border-slate-200 sticky top-0">
                  <tr>
                    <th className="px-3 py-1.5">Artículo</th>
                    <th className="px-3 py-1.5">Unidad</th>
                    <th className="px-3 py-1.5 text-right">Coste Neto (€)</th>
                    <th className="px-3 py-1.5 text-right">IVA %</th>
                    <th className="px-3 py-1.5 text-right">Cant./Pedido</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {extractedPreview.payload.items.map((it, idx) => (
                    <tr key={`${it.itemName}-${idx}`}>
                      <td className="px-3 py-1.5 font-medium text-slate-900">{it.itemName}</td>
                      <td className="px-3 py-1.5 text-slate-600">{normalizeUnit(it.unit)}</td>
                      <td className="px-3 py-1.5 text-right font-mono font-semibold text-[#002D62]">
                        {formatEUR(it.unitCostNet)}
                      </td>
                      <td className="px-3 py-1.5 text-right font-mono">{it.vatRate ?? 10}%</td>
                      <td className="px-3 py-1.5 text-right font-mono">{it.qtyPerOrder ?? '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Uploaded Documents List */}
      {docs.length > 0 && (
        <div className="rounded-md border border-slate-200 divide-y divide-slate-100">
          {docs.map((doc) => {
            const isTextOpen = expandedTextDocId === doc.id;
            const isPdfOpen = viewerDocId === doc.id;
            const pdfFile = isPdfDoc(doc.filename, doc.mimeType);
            const sheetFile = isSpreadsheetDoc(doc.filename, doc.mimeType);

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
                      <div className="font-semibold text-slate-900 truncate flex items-center gap-2">
                        <span>{doc.filename}</span>
                        {doc.supplierName && (
                          <span className="rounded bg-blue-50 border border-blue-200 px-1.5 py-0.5 text-[10px] font-semibold text-[#002D62]">
                            {doc.supplierName}
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-slate-500 flex flex-wrap items-center gap-2">
                        <span className="font-mono">{doc.uploadedAt.slice(0, 16).replace('T', ' ')}</span>
                        <span>· {formatBytes(doc.sizeBytes)}</span>
                        {doc.notes && <span>· {doc.notes}</span>}
                        {doc.appliedItemsCount !== undefined && doc.appliedItemsCount > 0 && (
                          <span className="text-emerald-700 font-medium">
                            · {doc.appliedItemsCount} artículos aplicados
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
                          onClick={() => void handleExtractSupplierPdf(doc)}
                          className="inline-flex items-center gap-1 rounded bg-[#CE1126] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-red-700 disabled:opacity-50"
                        >
                          <Sparkles className="h-3.5 w-3.5" />
                          {extractingId === doc.id ? 'Leyendo PDF...' : 'Extraer tarifas'}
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
                        {extractingId === doc.id ? 'Leyendo Excel...' : 'Cargar tarifas Excel'}
                      </button>
                    )}

                    {doc.extractedTextPreview && (
                      <button
                        type="button"
                        onClick={() => setExpandedTextDocId(isTextOpen ? null : doc.id)}
                        className="rounded border border-slate-200 px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                      >
                        {isTextOpen ? 'Ocultar vista' : 'Ver contenido'}
                      </button>
                    )}
                    <a
                      href={`/api/supplier-docs/${encodeURIComponent(doc.storedFilename)}`}
                      download={doc.filename}
                      className="inline-flex items-center gap-1 rounded border border-slate-200 px-2.5 py-1 text-[11px] font-medium text-[#002D62] hover:bg-blue-50"
                    >
                      <Download className="h-3.5 w-3.5" />
                      Descargar
                    </a>
                    <button
                      type="button"
                      onClick={() => void handleDeleteDoc(doc)}
                      className="p-1 text-slate-400 hover:text-red-700"
                      title="Eliminar documento"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                {isPdfOpen && pdfFile && (
                  <div className="rounded border border-slate-200 overflow-hidden bg-slate-100">
                    <iframe
                      src={`/api/supplier-docs/${encodeURIComponent(doc.storedFilename)}?inline=1`}
                      title={doc.filename}
                      className="w-full h-96 bg-white"
                    />
                  </div>
                )}

                {isTextOpen && doc.extractedTextPreview && (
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
