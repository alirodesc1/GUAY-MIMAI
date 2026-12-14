import React, { useState } from 'react';
import { AlertCircle, CheckCircle2, Download, FileUp, RotateCcw } from 'lucide-react';
import {
  ExpenseRecord,
  GuayMimaiDatabase,
  ImportBatch,
  Product,
  PurchaseRecord,
  SalesRecord,
  Supplier,
} from '../types/fb';
import { round2 } from '../engine/calculations';
import { downloadImportTemplate, exportRowsToExcel } from '../utils/exporters';
import {
  ParsedTabularFile,
  autoMapHeaders,
  normalizeUnitAndFactor,
  parseNumeric,
  parseUploadedFile,
} from '../utils/importers';
import { ConfirmDialog } from '../components/ConfirmDialog';

type DatasetType = ImportBatch['datasetType'];

const TARGET_FIELDS: Record<DatasetType, { key: string; label: string; aliases: string[]; required?: boolean }[]> = {
  purchasing: [
    { key: 'invoiceNumber', label: 'Nº Factura', aliases: ['invoicenumber', 'factura', 'nfactura', 'albaran', 'invoice'] },
    { key: 'purchaseDate', label: 'Fecha compra', aliases: ['purchasedate', 'fecha', 'fechacompra', 'date'] },
    { key: 'supplierName', label: 'Proveedor', aliases: ['suppliername', 'supplier', 'proveedor'], required: true },
    { key: 'articleCode', label: 'Código artículo', aliases: ['articlecode', 'codigo', 'sku', 'code'] },
    { key: 'articleName', label: 'Nombre artículo', aliases: ['articlename', 'articulo', 'producto', 'descripcion', 'name'], required: true },
    { key: 'family', label: 'Familia', aliases: ['family', 'familia'] },
    { key: 'subfamily', label: 'Subfamilia', aliases: ['subfamily', 'subfamilia'] },
    { key: 'category', label: 'Categoría', aliases: ['category', 'categoria'] },
    { key: 'orderedQuantity', label: 'Cant. pedida', aliases: ['orderedquantity', 'cantpedida', 'pedido'] },
    { key: 'receivedQuantity', label: 'Cant. recibida', aliases: ['receivedquantity', 'cantidad', 'qty', 'cantrecibida'], required: true },
    { key: 'unit', label: 'Unidad', aliases: ['unit', 'unidad', 'udm', 'uom'] },
    { key: 'grossUnitPrice', label: 'Precio unitario', aliases: ['grossunitprice', 'preciounitario', 'precio', 'unitprice', 'netunitprice'], required: true },
    { key: 'discountPct', label: 'Descuento %', aliases: ['discountpct', 'descuento', 'dto'] },
    { key: 'vatRate', label: 'IVA %', aliases: ['vatrate', 'iva', 'tax'] },
    { key: 'totalNetAmount', label: 'Total Neto', aliases: ['totalnetamount', 'totalneto', 'importe', 'total'] },
  ],
  invoices: [], // shares purchasing mapping
  suppliers: [
    { key: 'name', label: 'Nombre Proveedor', aliases: ['name', 'nombre', 'proveedor', 'razonsocial'], required: true },
    { key: 'cifNif', label: 'CIF/NIF', aliases: ['cifnif', 'cif', 'nif'] },
    { key: 'contactPerson', label: 'Contacto', aliases: ['contactperson', 'contacto'] },
    { key: 'phone', label: 'Teléfono', aliases: ['phone', 'telefono', 'tel'] },
    { key: 'email', label: 'Email', aliases: ['email', 'correo'] },
    { key: 'address', label: 'Dirección', aliases: ['address', 'direccion'] },
    { key: 'categories', label: 'Categorías', aliases: ['categories', 'categorias'] },
    { key: 'paymentTerms', label: 'Pago', aliases: ['paymentterms', 'pago', 'condicionespago'] },
    { key: 'deliveryFrequency', label: 'Frecuencia', aliases: ['deliveryfrequency', 'frecuencia'] },
    { key: 'minimumOrder', label: 'Pedido Mínimo', aliases: ['minimumorder', 'pedidominimo'] },
    { key: 'deliveryCost', label: 'Portes', aliases: ['deliverycost', 'portes', 'envio'] },
    { key: 'discountRate', label: 'Descuento %', aliases: ['discountrate', 'descuento'] },
  ],
  inventory: [
    { key: 'code', label: 'Código', aliases: ['code', 'codigo', 'sku'] },
    { key: 'name', label: 'Producto', aliases: ['name', 'nombre', 'producto', 'articulo'], required: true },
    { key: 'family', label: 'Familia', aliases: ['family', 'familia'] },
    { key: 'subfamily', label: 'Subfamilia', aliases: ['subfamily', 'subfamilia'] },
    { key: 'category', label: 'Categoría', aliases: ['category', 'categoria'] },
    { key: 'baseUnit', label: 'Unidad base', aliases: ['baseunit', 'unidad', 'unit'] },
    { key: 'currentStock', label: 'Stock actual', aliases: ['currentstock', 'stock', 'stockactual'], required: true },
    { key: 'minStock', label: 'Stock mínimo', aliases: ['minstock', 'stockminimo', 'minimo'] },
    { key: 'maxStock', label: 'Stock máximo', aliases: ['maxstock', 'stockmaximo', 'maximo'] },
    { key: 'safetyStock', label: 'Stock seguridad', aliases: ['safetystock', 'seguridad'] },
    { key: 'leadTimeDays', label: 'Lead Time (días)', aliases: ['leadtimedays', 'leadtime', 'plazo'] },
    { key: 'storageLocation', label: 'Ubicación', aliases: ['storagelocation', 'ubicacion'] },
    { key: 'expirationDate', label: 'Caducidad', aliases: ['expirationdate', 'caducidad'] },
  ],
  sales: [
    { key: 'date', label: 'Fecha', aliases: ['date', 'fecha'] },
    { key: 'itemName', label: 'Producto Carta', aliases: ['itemname', 'producto', 'plato', 'articulo'], required: true },
    { key: 'category', label: 'Categoría', aliases: ['category', 'categoria'] },
    { key: 'quantity', label: 'Unidades', aliases: ['quantity', 'cantidad', 'unidades', 'qty'], required: true },
    { key: 'unitSellingPrice', label: 'PVP Unitario', aliases: ['unitsellingprice', 'pvp', 'precio', 'price'], required: true },
    { key: 'vatRate', label: 'IVA %', aliases: ['vatrate', 'iva'] },
  ],
  expenses: [
    { key: 'date', label: 'Fecha', aliases: ['date', 'fecha'] },
    { key: 'category', label: 'Categoría', aliases: ['category', 'categoria'] },
    { key: 'costType', label: 'Tipo (fixed/variable)', aliases: ['costtype', 'tipo'] },
    { key: 'description', label: 'Descripción', aliases: ['description', 'descripcion', 'concepto'], required: true },
    { key: 'amount', label: 'Importe', aliases: ['amount', 'importe', 'total'], required: true },
    { key: 'vatRate', label: 'IVA %', aliases: ['vatrate', 'iva'] },
  ],
  recipes: [],
  menu: [],
};

export function DataHubModule({
  db,
  onUpdateDb,
  onResetSeed,
}: {
  db: GuayMimaiDatabase;
  onUpdateDb: (updater: (prev: GuayMimaiDatabase) => GuayMimaiDatabase) => void;
  onResetSeed: () => Promise<void>;
}) {
  const [datasetType, setDatasetType] = useState<DatasetType>('suppliers');
  const [parsedFile, setParsedFile] = useState<ParsedTabularFile | null>(null);
  const [columnMap, setColumnMap] = useState<Record<string, string>>({});
  const [parsingError, setParsingError] = useState('');
  const [importMessage, setImportMessage] = useState('');
  const [confirmReset, setConfirmReset] = useState(false);

  const fields =
    datasetType === 'invoices' ? TARGET_FIELDS.purchasing : TARGET_FIELDS[datasetType];

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setParsingError('');
    setImportMessage('');
    try {
      const parsed = await parseUploadedFile(file);
      setParsedFile(parsed);
      const effectiveFields =
        datasetType === 'invoices' ? TARGET_FIELDS.purchasing : TARGET_FIELDS[datasetType];
      setColumnMap(autoMapHeaders(parsed.headers, effectiveFields));
    } catch (err) {
      setParsingError(err instanceof Error ? err.message : 'Error leyendo el archivo.');
    }
  };

  const handleCommitImport = () => {
    if (!parsedFile) return;
    const batchId = `batch-${Date.now()}`;
    const errors: string[] = [];
    const warnings: string[] = [...parsedFile.warnings];
    let importedCount = 0;

    onUpdateDb((prev) => {
      const next = { ...prev };

      if (datasetType === 'purchasing' || datasetType === 'invoices') {
        const nextPurchases = [...prev.purchases];
        const nextProducts = [...prev.products];
        const nextSuppliers = [...prev.suppliers];
        const nextMoves = [...prev.stockMovements];

        parsedFile.rows.forEach((row, idx) => {
          const supName = (row[columnMap.supplierName] || '').trim();
          const artName = (row[columnMap.articleName] || '').trim();
          const qty = parseNumeric(row[columnMap.receivedQuantity]);
          const unitPrice = parseNumeric(row[columnMap.grossUnitPrice]);

          if (!supName || !artName || qty === null || qty <= 0) {
            errors.push(`Fila ${idx + 2}: faltan proveedor, artículo o cantidad válida.`);
            return;
          }

          const invNum = (row[columnMap.invoiceNumber] || '').trim() || `IMP-${batchId.slice(-4)}-${idx + 1}`;
          const pDate = (row[columnMap.purchaseDate] || '').trim() || new Date().toISOString().slice(0, 10);
          const rawUnit = (row[columnMap.unit] || 'ud').trim();
          const { baseUnit, conversionToBase } = normalizeUnitAndFactor(rawUnit);
          const disc = parseNumeric(row[columnMap.discountPct]) ?? 0;
          const vat = parseNumeric(row[columnMap.vatRate]) ?? prev.businessConfig.foodVatRate;
          const totalFromRow = parseNumeric(row[columnMap.totalNetAmount]);

          const grossP = unitPrice ?? (totalFromRow && qty > 0 ? totalFromRow / qty : 0);
          if (unitPrice === null && totalFromRow === null) {
            warnings.push(`Fila ${idx + 2} (${artName}): sin precio unitario ni importe total; registrado con €0.`);
          }

          const netUnit = round2(grossP * (1 - disc / 100));
          const totalNet = totalFromRow !== null ? round2(totalFromRow) : round2(qty * netUnit);
          const totalGross = round2(totalNet * (1 + vat / 100));
          const baseQty = round2(qty * conversionToBase);

          const isDup = nextPurchases.some(
            (p) =>
              p.invoiceNumber.toLowerCase() === invNum.toLowerCase() &&
              p.supplierName.toLowerCase() === supName.toLowerCase() &&
              p.articleName.toLowerCase() === artName.toLowerCase(),
          );
          if (isDup) warnings.push(`Fila ${idx + 2}: posible duplicado (${invNum} · ${artName}).`);

          let sup = nextSuppliers.find((s) => s.name.toLowerCase() === supName.toLowerCase());
          if (!sup) {
            sup = {
              id: `sup-${Date.now()}-${idx}`,
              name: supName,
              cifNif: '',
              contactPerson: '',
              phone: '',
              email: '',
              address: '',
              categories: [(row[columnMap.category] || 'General').trim()],
              productsSupplied: [artName],
              paymentTerms: 'Por definir',
              deliveryFrequency: 'Por definir',
              minimumOrder: 0,
              deliveryCost: 0,
              discountRate: disc,
              contractConditions: '',
              notes: `Creado en importación ${parsedFile.filename}`,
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
            nextSuppliers.push(sup);
          }

          const artCode = (row[columnMap.articleCode] || '').trim();
          let prod = nextProducts.find(
            (pr) =>
              (artCode && pr.code.toLowerCase() === artCode.toLowerCase()) ||
              pr.name.toLowerCase() === artName.toLowerCase(),
          );
          if (!prod) {
            prod = {
              id: `prod-${Date.now()}-${idx}`,
              code: artCode || `ART-${nextProducts.length + 1}`,
              name: artName,
              family: (row[columnMap.family] || 'General').trim(),
              subfamily: (row[columnMap.subfamily] || 'General').trim(),
              category: (row[columnMap.category] || 'Materia Prima').trim(),
              baseUnit,
              currentStock: baseQty,
              minStock: 0,
              maxStock: 0,
              safetyStock: 0,
              leadTimeDays: 2,
              deliveriesPerWeek: 2,
              storageLocation: 'Almacén',
              primarySupplierId: sup.id,
              createdAt: new Date().toISOString(),
            };
            nextProducts.push(prod);
          } else {
            prod.currentStock = round2(prod.currentStock + baseQty);
          }

          const rec: PurchaseRecord = {
            id: `pur-${Date.now()}-${idx}`,
            invoiceNumber: invNum,
            purchaseDate: pDate,
            supplierId: sup.id,
            supplierName: supName,
            productId: prod.id,
            articleCode: prod.code,
            articleName: artName,
            family: prod.family,
            subfamily: prod.subfamily,
            category: prod.category,
            orderedQuantity: parseNumeric(row[columnMap.orderedQuantity]) ?? undefined,
            receivedQuantity: qty,
            unit: rawUnit,
            conversionToBase,
            baseQuantity: baseQty,
            grossUnitPrice: grossP,
            discountPct: disc,
            netUnitPrice: netUnit,
            vatRate: vat,
            totalNetAmount: totalNet,
            totalGrossAmount: totalGross,
            priceMode: 'net',
            isDuplicate: isDup,
            warnings: isDup ? ['Posible duplicado'] : [],
            importBatchId: batchId,
          };
          nextPurchases.unshift(rec);
          nextMoves.unshift({
            id: `mov-${Date.now()}-${idx}`,
            date: pDate,
            productId: prod.id,
            productName: prod.name,
            type: 'in',
            quantity: baseQty,
            unitCost: baseQty > 0 ? round2(totalNet / baseQty) : 0,
            reference: invNum,
            notes: `Importado de ${parsedFile.filename}`,
          });
          importedCount++;
        });

        next.purchases = nextPurchases;
        next.products = nextProducts;
        next.suppliers = nextSuppliers;
        next.stockMovements = nextMoves;
      } else if (datasetType === 'suppliers') {
        const nextSuppliers = [...prev.suppliers];
        parsedFile.rows.forEach((row, idx) => {
          const name = (row[columnMap.name] || '').trim();
          if (!name) {
            errors.push(`Fila ${idx + 2}: nombre de proveedor vacío.`);
            return;
          }
          if (nextSuppliers.some((s) => s.name.toLowerCase() === name.toLowerCase())) {
            warnings.push(`Fila ${idx + 2}: proveedor "${name}" ya existe (omitido).`);
            return;
          }
          nextSuppliers.push({
            id: `sup-${Date.now()}-${idx}`,
            name,
            cifNif: (row[columnMap.cifNif] || '').trim(),
            contactPerson: (row[columnMap.contactPerson] || '').trim(),
            phone: (row[columnMap.phone] || '').trim(),
            email: (row[columnMap.email] || '').trim(),
            address: (row[columnMap.address] || '').trim(),
            categories: (row[columnMap.categories] || '').split(',').map((x) => x.trim()).filter(Boolean),
            productsSupplied: [],
            paymentTerms: (row[columnMap.paymentTerms] || '30 días').trim(),
            deliveryFrequency: (row[columnMap.deliveryFrequency] || 'Semanal').trim(),
            minimumOrder: parseNumeric(row[columnMap.minimumOrder]) ?? 0,
            deliveryCost: parseNumeric(row[columnMap.deliveryCost]) ?? 0,
            discountRate: parseNumeric(row[columnMap.discountRate]) ?? 0,
            contractConditions: '',
            notes: `Importado de ${parsedFile.filename}`,
            manualScores: {
              priceCompetitiveness: null,
              deliveryReliability: null,
              productQuality: null,
              service: null,
              paymentConditions: null,
            },
            incidents: [],
            createdAt: new Date().toISOString(),
          });
          importedCount++;
        });
        next.suppliers = nextSuppliers;
      } else if (datasetType === 'inventory') {
        const nextProducts = [...prev.products];
        parsedFile.rows.forEach((row, idx) => {
          const name = (row[columnMap.name] || '').trim();
          const stock = parseNumeric(row[columnMap.currentStock]);
          if (!name || stock === null) {
            errors.push(`Fila ${idx + 2}: falta nombre o stock válido.`);
            return;
          }
          const code = (row[columnMap.code] || '').trim() || `ART-${nextProducts.length + 1}`;
          const { baseUnit } = normalizeUnitAndFactor(row[columnMap.baseUnit] || 'ud');
          const existing = nextProducts.find(
            (p) => p.code.toLowerCase() === code.toLowerCase() || p.name.toLowerCase() === name.toLowerCase(),
          );
          if (existing) {
            existing.currentStock = stock;
            existing.minStock = parseNumeric(row[columnMap.minStock]) ?? existing.minStock;
            existing.maxStock = parseNumeric(row[columnMap.maxStock]) ?? existing.maxStock;
          } else {
            nextProducts.push({
              id: `prod-${Date.now()}-${idx}`,
              code,
              name,
              family: (row[columnMap.family] || 'General').trim(),
              subfamily: (row[columnMap.subfamily] || 'General').trim(),
              category: (row[columnMap.category] || 'Materia Prima').trim(),
              baseUnit,
              currentStock: stock,
              minStock: parseNumeric(row[columnMap.minStock]) ?? 0,
              maxStock: parseNumeric(row[columnMap.maxStock]) ?? 0,
              safetyStock: parseNumeric(row[columnMap.safetyStock]) ?? 0,
              leadTimeDays: parseNumeric(row[columnMap.leadTimeDays]) ?? 2,
              deliveriesPerWeek: 2,
              storageLocation: (row[columnMap.storageLocation] || 'Almacén').trim(),
              expirationDate: (row[columnMap.expirationDate] || '').trim() || undefined,
              createdAt: new Date().toISOString(),
            });
          }
          importedCount++;
        });
        next.products = nextProducts;
      } else if (datasetType === 'sales') {
        const nextSales = [...prev.salesRecords];
        parsedFile.rows.forEach((row, idx) => {
          const itemName = (row[columnMap.itemName] || '').trim();
          const qty = parseNumeric(row[columnMap.quantity]);
          const price = parseNumeric(row[columnMap.unitSellingPrice]);
          if (!itemName || qty === null || qty <= 0 || price === null) {
            errors.push(`Fila ${idx + 2}: faltan producto, cantidad o PVP.`);
            return;
          }
          const mi = prev.menuItems.find((m) => m.name.toLowerCase() === itemName.toLowerCase());
          const vat = parseNumeric(row[columnMap.vatRate]) ?? prev.businessConfig.foodVatRate;
          const gross = round2(qty * price);
          const net =
            prev.businessConfig.taxTreatment === 'vat_inclusive'
              ? round2(gross / (1 + vat / 100))
              : gross;
          nextSales.unshift({
            id: `sale-${Date.now()}-${idx}`,
            date: (row[columnMap.date] || '').trim() || new Date().toISOString().slice(0, 10),
            menuItemId: mi?.id,
            itemName: mi ? mi.name : itemName,
            category: mi ? mi.category : (row[columnMap.category] || 'Otros').trim(),
            quantity: qty,
            unitSellingPrice: price,
            grossRevenue: gross,
            vatRate: vat,
            netRevenue: net,
            source: 'import',
            importBatchId: batchId,
          });
          importedCount++;
        });
        next.salesRecords = nextSales;
      } else if (datasetType === 'expenses') {
        const nextExp = [...prev.expenses];
        parsedFile.rows.forEach((row, idx) => {
          const desc = (row[columnMap.description] || '').trim();
          const amt = parseNumeric(row[columnMap.amount]);
          if (!desc || amt === null) {
            errors.push(`Fila ${idx + 2}: falta descripción o importe.`);
            return;
          }
          nextExp.unshift({
            id: `exp-${Date.now()}-${idx}`,
            date: (row[columnMap.date] || '').trim() || new Date().toISOString().slice(0, 10),
            category: 'other_operating',
            costType: (() => {
              const rawCt = (row[columnMap.costType] || '').toLowerCase();
              if (rawCt.includes('apert') || rawCt.includes('start') || rawCt.includes('capex')) return 'startup';
              if (rawCt.includes('var')) return 'variable';
              return 'fixed';
            })(),
            description: desc,
            amount: amt,
            vatIncluded: false,
            vatRate: parseNumeric(row[columnMap.vatRate]) ?? 21,
            recurringMonthly: false,
          });
          importedCount++;
        });
        next.expenses = nextExp;
      }

      const batch: ImportBatch = {
        id: batchId,
        filename: parsedFile.filename,
        datasetType,
        uploadedAt: new Date().toISOString(),
        recordCount: importedCount,
        status: importedCount === 0 ? 'failed' : errors.length > 0 ? 'partial' : 'success',
        errors,
        warnings,
        dataSource: parsedFile.filename.endsWith('.pdf') ? 'PDF Invoice' : 'Spreadsheet',
        rawHeaders: parsedFile.headers,
      };
      next.importHistory = [batch, ...prev.importHistory];
      return next;
    });

    setImportMessage(
      `Importación procesada: ${importedCount} registros incorporados${errors.length > 0 ? ` (${errors.length} errores de fila)` : ''}.`,
    );
    setParsedFile(null);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900">Configuración del Local y Respaldo</h2>
          <p className="text-sm text-slate-600">
            Parámetros generales de GUAY MIMAI (Madrid), copia de seguridad en Excel y carga masiva opcional de proveedores o gastos.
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
                    rows: db.suppliers as unknown as Record<string, unknown>[],
                  },
                  {
                    sheetName: 'Productos',
                    rows: db.products as unknown as Record<string, unknown>[],
                  },
                  {
                    sheetName: 'Gastos',
                    rows: db.expenses as unknown as Record<string, unknown>[],
                  },
                  {
                    sheetName: 'Compras',
                    rows: db.purchases as unknown as Record<string, unknown>[],
                  },
                ],
                'guay_mimai_backup_completo.xlsx',
              )
            }
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700"
          >
            <Download className="h-4 w-4" />
            Exportar Respaldo (.xlsx)
          </button>
          <button
            type="button"
            onClick={() => setConfirmReset(true)}
            className="inline-flex items-center gap-1.5 rounded-md border border-red-200 bg-white px-3.5 py-2 text-sm font-medium text-[#CE1126] hover:bg-red-50"
          >
            <RotateCcw className="h-4 w-4" />
            Restablecer base inicial
          </button>
        </div>
      </div>

      {/* Business Configuration FIRST */}
      <div className="rounded-lg border border-slate-200 bg-white p-5 space-y-4">
        <h3 className="text-sm font-semibold text-slate-900 border-b border-slate-100 pb-2">
          Perfil y Configuración Editable del Negocio — GUAY MIMAI
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
          <div>
            <label className="block text-slate-600 mb-1">Ubicación</label>
            <input
              value={db.businessConfig.location}
              onChange={(e) =>
                onUpdateDb((prev) => ({
                  ...prev,
                  businessConfig: { ...prev.businessConfig, location: e.target.value },
                }))
              }
              className="w-full rounded border border-slate-300 px-2.5 py-1.5 text-sm"
            />
          </div>
          <div>
            <label className="block text-slate-600 mb-1">Superficie local (m²)</label>
            <input
              type="number"
              value={db.businessConfig.premisesSqm}
              onChange={(e) =>
                onUpdateDb((prev) => ({
                  ...prev,
                  businessConfig: { ...prev.businessConfig, premisesSqm: Number(e.target.value) || 50 },
                }))
              }
              className="w-full rounded border border-slate-300 px-2.5 py-1.5 text-sm font-mono"
            />
          </div>
          <div>
            <label className="block text-slate-600 mb-1">Alquiler mensual (€)</label>
            <input
              type="number"
              value={db.businessConfig.monthlyRent}
              onChange={(e) => {
                const v = Number(e.target.value) || 0;
                onUpdateDb((prev) => ({
                  ...prev,
                  businessConfig: { ...prev.businessConfig, monthlyRent: v },
                  financialConfig: {
                    ...prev.financialConfig,
                    monthlyBudgetFixed: { ...prev.financialConfig.monthlyBudgetFixed, rent: v },
                  },
                }));
              }}
              className="w-full rounded border border-slate-300 px-2.5 py-1.5 text-sm font-mono"
            />
          </div>
          <div>
            <label className="block text-slate-600 mb-1">Traspaso (€)</label>
            <input
              type="number"
              value={db.businessConfig.businessTransfer}
              onChange={(e) =>
                onUpdateDb((prev) => ({
                  ...prev,
                  businessConfig: { ...prev.businessConfig, businessTransfer: Number(e.target.value) || 0 },
                }))
              }
              className="w-full rounded border border-slate-300 px-2.5 py-1.5 text-sm font-mono"
            />
          </div>
          <div>
            <label className="block text-slate-600 mb-1">Inversión inicial estimada (€)</label>
            <input
              type="number"
              step="0.01"
              value={db.businessConfig.estimatedInitialInvestment}
              onChange={(e) =>
                onUpdateDb((prev) => ({
                  ...prev,
                  businessConfig: {
                    ...prev.businessConfig,
                    estimatedInitialInvestment: Number(e.target.value) || 0,
                  },
                }))
              }
              className="w-full rounded border border-slate-300 px-2.5 py-1.5 text-sm font-mono"
            />
          </div>
          <div>
            <label className="block text-slate-600 mb-1">Días operativos / mes</label>
            <input
              type="number"
              value={db.businessConfig.operatingDaysPerMonth}
              onChange={(e) =>
                onUpdateDb((prev) => ({
                  ...prev,
                  businessConfig: {
                    ...prev.businessConfig,
                    operatingDaysPerMonth: Number(e.target.value) || 26,
                  },
                }))
              }
              className="w-full rounded border border-slate-300 px-2.5 py-1.5 text-sm font-mono"
            />
          </div>
          <div>
            <label className="block text-slate-600 mb-1">Plantilla inicial (empleados)</label>
            <input
              type="number"
              value={db.businessConfig.workforceCount}
              onChange={(e) =>
                onUpdateDb((prev) => ({
                  ...prev,
                  businessConfig: {
                    ...prev.businessConfig,
                    workforceCount: Number(e.target.value) || 7,
                  },
                }))
              }
              className="w-full rounded border border-slate-300 px-2.5 py-1.5 text-sm font-mono"
            />
          </div>
          <div>
            <label className="block text-slate-600 mb-1">Modelo de servicio</label>
            <input
              value={db.businessConfig.serviceModel}
              onChange={(e) =>
                onUpdateDb((prev) => ({
                  ...prev,
                  businessConfig: { ...prev.businessConfig, serviceModel: e.target.value },
                }))
              }
              className="w-full rounded border border-slate-300 px-2.5 py-1.5 text-sm"
            />
          </div>
        </div>
        <div className="text-xs text-slate-600">
          <strong>Equipamiento principal:</strong> {db.businessConfig.equipmentList.join(' · ')}
        </div>
      </div>

      {/* Optional Spreadsheet Import (Suppliers / Inventory / Expenses only — no sales/invoices) */}
      <div className="rounded-lg border border-slate-200 bg-white p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">Importación masiva opcional desde Excel / CSV</h3>
            <p className="text-xs text-slate-500">
              Si ya tienes listas de proveedores, artículos o gastos en Excel/CSV, puedes subirlas aquí en lugar de introducirlas uno a uno.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {(['suppliers', 'inventory', 'expenses'] as const).map((tpl) => (
              <button
                key={tpl}
                type="button"
                onClick={() => downloadImportTemplate(tpl)}
                className="text-xs text-[#002D62] hover:underline font-medium"
              >
                Plantilla {tpl === 'suppliers' ? 'proveedores' : tpl === 'inventory' ? 'artículos' : 'gastos'}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <select
            value={datasetType}
            onChange={(e) => {
              setDatasetType(e.target.value as DatasetType);
              setParsedFile(null);
            }}
            className="rounded-md border border-slate-300 px-3 py-2 text-sm"
          >
            <option value="suppliers">Directorio de Proveedores</option>
            <option value="inventory">Artículos / Stock inicial</option>
            <option value="expenses">Gastos de apertura y operativos</option>
          </select>

          <label className="inline-flex items-center gap-2 cursor-pointer rounded-md bg-[#002D62] px-4 py-2 text-sm font-medium text-white hover:bg-blue-900">
            <FileUp className="h-4 w-4" />
            <span>Seleccionar Excel / CSV</span>
            <input
              type="file"
              accept=".xlsx,.xls,.csv"
              onChange={handleFileChange}
              className="hidden"
            />
          </label>
        </div>

        {parsingError && (
          <div className="flex items-center gap-2 rounded-md border border-red-200 bg-red-50 p-3 text-xs text-red-800">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{parsingError}</span>
          </div>
        )}

        {importMessage && (
          <div className="flex items-center gap-2 rounded-md border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{importMessage}</span>
          </div>
        )}

        {parsedFile && (
          <div className="rounded-md border border-slate-200 bg-slate-50 p-4 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-sm font-semibold text-slate-900">
                Mapeo de columnas para {parsedFile.filename} ({parsedFile.rows.length} filas detectadas)
              </div>
              <button
                type="button"
                onClick={() => setParsedFile(null)}
                className="text-xs text-slate-500 hover:text-slate-800"
              >
                Descartar
              </button>
            </div>

            {parsedFile.warnings.length > 0 && (
              <div className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded p-2.5">
                {parsedFile.warnings.join(' · ')}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {fields.map((f) => (
                <div key={f.key} className="flex items-center justify-between gap-2 bg-white p-2 rounded border border-slate-200">
                  <span className="text-xs font-medium text-slate-700">
                    {f.label}
                    {f.required ? ' *' : ''}
                  </span>
                  <select
                    value={columnMap[f.key] || ''}
                    onChange={(e) => setColumnMap({ ...columnMap, [f.key]: e.target.value })}
                    className="rounded border border-slate-300 px-2 py-1 text-xs max-w-[160px]"
                  >
                    <option value="">-- Sin asignar --</option>
                    {parsedFile.headers.map((h) => (
                      <option key={h} value={h}>{h}</option>
                    ))}
                  </select>
                </div>
              ))}
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                onClick={handleCommitImport}
                disabled={parsedFile.rows.length === 0}
                className="rounded-md bg-[#002D62] px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
              >
                Confirmar e importar {parsedFile.rows.length} filas
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Import History */}
      <div className="rounded-lg border border-slate-200 bg-white overflow-x-auto">
        <div className="px-5 py-3.5 border-b border-slate-200">
          <h3 className="text-sm font-semibold text-slate-900">
            Historial de importaciones y trazabilidad ({db.importHistory.length})
          </h3>
        </div>
        <table className="w-full text-left text-xs">
          <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
            <tr>
              <th className="px-4 py-2 font-medium">Fecha</th>
              <th className="px-4 py-2 font-medium">Archivo</th>
              <th className="px-4 py-2 font-medium">Dataset</th>
              <th className="px-4 py-2 font-medium text-right">Registros</th>
              <th className="px-4 py-2 font-medium">Estado</th>
              <th className="px-4 py-2 font-medium">Errores / Advertencias</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {db.importHistory.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-4 py-6 text-center text-slate-500">
                  No se han importado archivos todavía.
                </td>
              </tr>
            ) : (
              db.importHistory.map((h) => (
                <tr key={h.id}>
                  <td className="px-4 py-2 font-mono text-slate-600">{h.uploadedAt.slice(0, 16).replace('T', ' ')}</td>
                  <td className="px-4 py-2 font-medium text-slate-900">{h.filename}</td>
                  <td className="px-4 py-2 text-slate-600">{h.datasetType}</td>
                  <td className="px-4 py-2 text-right font-mono">{h.recordCount}</td>
                  <td className="px-4 py-2 font-medium">{h.status}</td>
                  <td className="px-4 py-2 text-slate-500">
                    {h.errors.length} err · {h.warnings.length} adv
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <ConfirmDialog
        open={confirmReset}
        title="Restablecer a datos iniciales de GUAY MIMAI"
        message="Se borrarán todas las compras, proveedores, inventario y ventas importadas o manuales, conservando únicamente el perfil del local y la carta/escandallos iniciales del proyecto."
        confirmLabel="Sí, restablecer"
        onCancel={() => setConfirmReset(false)}
        onConfirm={async () => {
          await onResetSeed();
          setConfirmReset(false);
        }}
      />
    </div>
  );
}
