import * as XLSX from 'xlsx';

export interface ParsedTabularFile {
  filename: string;
  headers: string[];
  rows: Record<string, string>[];
  warnings: string[];
  rawTextLines?: string[];
}

export async function parseUploadedFile(file: File): Promise<ParsedTabularFile> {
  const lower = file.name.toLowerCase();

  if (lower.endsWith('.pdf')) {
    const buffer = await file.arrayBuffer();
    const bytes = new Uint8Array(buffer);
    let binary = '';
    for (let i = 0; i < bytes.byteLength; i++) {
      binary += String.fromCharCode(bytes[i]);
    }
    const base64 = btoa(binary);

    const res = await fetch('/api/parse-pdf', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ base64 }),
    });

    if (!res.ok) {
      const errData = await res.json().catch(() => ({}));
      throw new Error(errData.error || 'No se pudo extraer texto del PDF.');
    }

    const { lines } = (await res.json()) as { text: string; lines: string[] };
    const extractedRows = parsePdfLinesToCandidateRows(lines, file.name);

    return {
      filename: file.name,
      headers: [
        'invoiceNumber',
        'purchaseDate',
        'supplierName',
        'articleName',
        'receivedQuantity',
        'unit',
        'grossUnitPrice',
        'totalNetAmount',
      ],
      rows: extractedRows,
      warnings:
        extractedRows.length === 0
          ? ['PDF sin líneas tabulares detectables automáticamente. Añada los campos manualmente o use plantilla Excel/CSV.']
          : ['PDF procesado por extracción textual: verifique unidades, importes e impuestos antes de confirmar la importación.'],
      rawTextLines: lines,
    };
  }

  // Excel (.xlsx, .xls) or CSV (.csv)
  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: 'array', cellDates: true });
  const firstSheetName = workbook.SheetNames[0];
  if (!firstSheetName) {
    throw new Error('El archivo no contiene hojas de cálculo.');
  }

  const sheet = workbook.Sheets[firstSheetName];
  const rawMatrix = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, defval: '' });
  if (rawMatrix.length < 2) {
    throw new Error('El archivo debe contener al menos una fila de encabezados y una fila de datos.');
  }

  const headerRow = rawMatrix[0].map((h, idx) => {
    const text = String(h ?? '').trim();
    return text || `Columna_${idx + 1}`;
  });

  const rows: Record<string, string>[] = [];
  for (let i = 1; i < rawMatrix.length; i++) {
    const rowArr = rawMatrix[i];
    if (!rowArr || rowArr.every((cell) => String(cell ?? '').trim() === '')) continue;
    const obj: Record<string, string> = {};
    headerRow.forEach((h, idx) => {
      const val = rowArr[idx];
      if (val instanceof Date) {
        obj[h] = val.toISOString().slice(0, 10);
      } else {
        obj[h] = String(val ?? '').trim();
      }
    });
    rows.push(obj);
  }

  return {
    filename: file.name,
    headers: headerRow,
    rows,
    warnings: [],
  };
}

function parsePdfLinesToCandidateRows(lines: string[], filename: string): Record<string, string>[] {
  const rows: Record<string, string>[] = [];
  const invoiceMatch = lines.join(' ').match(/(?:FAC|FACTURA|INV|ALB)[A-Z0-9\-\/]{2,20}/i);
  const dateMatch = lines.join(' ').match(/\b(20\d{2}[-\/]\d{2}[-\/]\d{2}|\d{2}[-\/]\d{2}[-\/]20\d{2})\b/);

  const invoiceNumber = invoiceMatch ? invoiceMatch[0] : filename.replace(/\.pdf$/i, '');
  let purchaseDate = new Date().toISOString().slice(0, 10);
  if (dateMatch) {
    const raw = dateMatch[0].replace(/\//g, '-');
    if (/^\d{2}-\d{2}-\d{4}$/.test(raw)) {
      const [dd, mm, yyyy] = raw.split('-');
      purchaseDate = `${yyyy}-${mm}-${dd}`;
    } else {
      purchaseDate = raw;
    }
  }

  // Heuristic: look for lines containing numbers resembling qty + unit + price
  for (const line of lines) {
    const match = line.match(
      /^(.{3,50}?)\s+(\d+(?:[.,]\d+)?)\s*(kg|g|l|ml|ud|uds|caja|bolsa|unidad)?\s+(\d+(?:[.,]\d+)?)\s*€?(?:\s+(\d+(?:[.,]\d+)?)\s*€?)?$/i,
    );
    if (match) {
      const qty = match[2].replace(',', '.');
      const unit = (match[3] || 'ud').toLowerCase();
      const price = match[4].replace(',', '.');
      const total = match[5]
        ? match[5].replace(',', '.')
        : (parseFloat(qty) * parseFloat(price)).toFixed(2);
      rows.push({
        invoiceNumber,
        purchaseDate,
        supplierName: '',
        articleName: match[1].trim(),
        receivedQuantity: qty,
        unit,
        grossUnitPrice: price,
        totalNetAmount: total,
      });
    }
  }

  return rows;
}

export function autoMapHeaders(
  headers: string[],
  targetFields: { key: string; aliases: string[] }[],
): Record<string, string> {
  const mapping: Record<string, string> = {};
  const normalizedHeaders = headers.map((h) => ({
    original: h,
    norm: h
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]/g, ''),
  }));

  for (const tf of targetFields) {
    const found = normalizedHeaders.find((nh) =>
      tf.aliases.some((alias) => nh.norm === alias || nh.norm.includes(alias)),
    );
    if (found) {
      mapping[tf.key] = found.original;
    }
  }
  return mapping;
}

export function parseNumeric(val: unknown): number | null {
  if (val === null || val === undefined || val === '') return null;
  if (typeof val === 'number') return Number.isFinite(val) ? val : null;
  const cleaned = String(val)
    .replace(/[€$\s]/g, '')
    .replace(/\.(?=\d{3}(?:,|$))/g, '')
    .replace(',', '.');
  const num = Number(cleaned);
  return Number.isFinite(num) ? num : null;
}

export function normalizeUnitAndFactor(rawUnit: string): {
  baseUnit: 'kg' | 'g' | 'L' | 'ml' | 'ud';
  conversionToBase: number;
} {
  const u = (rawUnit || '').trim().toLowerCase();
  if (u === 'kg' || u === 'kilo' || u === 'kilos') return { baseUnit: 'kg', conversionToBase: 1 };
  if (u === 'g' || u === 'gr' || u === 'gramos') return { baseUnit: 'kg', conversionToBase: 0.001 };
  if (u === 'l' || u === 'lt' || u === 'litro' || u === 'litros') return { baseUnit: 'L', conversionToBase: 1 };
  if (u === 'ml' || u === 'cl') {
    return { baseUnit: 'L', conversionToBase: u === 'cl' ? 0.01 : 0.001 };
  }
  return { baseUnit: 'ud', conversionToBase: 1 };
}
