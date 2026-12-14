import express from 'express';
import fs from 'fs';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import { createInitialDatabase } from './src/data/initialSeed';

const PORT = 3000;
const DATA_DIR = path.resolve(process.cwd(), 'data');
const DB_FILE = path.join(DATA_DIR, 'guay-mimai-db.json');

function ensureDataDir() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

function readDb() {
  ensureDataDir();
  if (!fs.existsSync(DB_FILE)) {
    const initial = createInitialDatabase();
    fs.writeFileSync(DB_FILE, JSON.stringify(initial, null, 2), 'utf-8');
    return initial;
  }
  try {
    const raw = fs.readFileSync(DB_FILE, 'utf-8');
    return JSON.parse(raw);
  } catch (err) {
    console.error('Failed to read DB file, reinitializing:', err);
    const initial = createInitialDatabase();
    fs.writeFileSync(DB_FILE, JSON.stringify(initial, null, 2), 'utf-8');
    return initial;
  }
}

function writeDb(payload: unknown) {
  ensureDataDir();
  const tmpFile = `${DB_FILE}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(payload, null, 2), 'utf-8');
  fs.renameSync(tmpFile, DB_FILE);
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '25mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, storage: 'local-json-store' });
  });

  app.get('/api/db', (_req, res) => {
    try {
      const db = readDb();
      res.json(db);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Database read failed' });
    }
  });

  const handleSaveFullDb = (req: express.Request, res: express.Response) => {
    try {
      const payload = req.body;
      if (!payload || typeof payload !== 'object' || !payload.businessConfig) {
        return res.status(400).json({ error: 'Invalid database payload' });
      }
      payload.lastUpdatedAt = new Date().toISOString();
      writeDb(payload);
      res.json({ ok: true, lastUpdatedAt: payload.lastUpdatedAt });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Database write failed' });
    }
  };

  app.put('/api/db', handleSaveFullDb);
  app.post('/api/db', handleSaveFullDb);

  app.post('/api/process-diagrams/save', (req, res) => {
    try {
      const { masterProcessParagraph, savedProcessParagraphs, itemUpdates } = req.body as {
        masterProcessParagraph?: string;
        savedProcessParagraphs?: unknown[];
        itemUpdates?: Array<{
          id: string;
          processParagraph?: string;
          processSteps?: unknown[];
        }>;
      };

      const currentDb = readDb() as Record<string, unknown>;
      if (typeof masterProcessParagraph === 'string') {
        currentDb.masterProcessParagraph = masterProcessParagraph;
      }
      if (Array.isArray(savedProcessParagraphs)) {
        currentDb.savedProcessParagraphs = savedProcessParagraphs;
      }
      if (Array.isArray(itemUpdates) && Array.isArray(currentDb.menuItems)) {
        const updateMap = new Map(itemUpdates.map((u) => [u.id, u]));
        currentDb.menuItems = (currentDb.menuItems as Array<Record<string, unknown>>).map((m) => {
          const patch = updateMap.get(String(m.id));
          if (!patch) return m;
          return {
            ...m,
            processParagraph:
              patch.processParagraph !== undefined ? patch.processParagraph : m.processParagraph,
            processSteps:
              Array.isArray(patch.processSteps) ? patch.processSteps : m.processSteps,
          };
        });
      }

      const now = new Date().toISOString();
      currentDb.lastUpdatedAt = now;
      writeDb(currentDb);
      res.json({
        ok: true,
        lastUpdatedAt: now,
        savedParagraphsCount: Array.isArray(currentDb.savedProcessParagraphs)
          ? currentDb.savedProcessParagraphs.length
          : 0,
      });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'No se pudo guardar el párrafo del diagrama',
      });
    }
  });

  app.post('/api/reset-seed', (_req, res) => {
    try {
      const fresh = createInitialDatabase();
      writeDb(fresh);
      res.json(fresh);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Reset failed' });
    }
  });

  app.post('/api/parse-pdf', async (req, res) => {
    try {
      const { base64 } = req.body as { base64?: string };
      if (!base64) {
        return res.status(400).json({ error: 'Missing PDF base64 payload' });
      }
      const buffer = Buffer.from(base64, 'base64');
      const { extractText } = await import('unpdf');
      const result = await extractText(new Uint8Array(buffer));
      const text = Array.isArray(result.text) ? result.text.join('\n') : String(result.text || '');
      const lines = text
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter(Boolean);
      res.json({ text, lines, totalPages: result.totalPages ?? 1 });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'PDF extraction failed',
      });
    }
  });

  const DOCS_DIR = path.join(DATA_DIR, 'chimi-docs');
  const ensureDocsDir = () => {
    ensureDataDir();
    if (!fs.existsSync(DOCS_DIR)) {
      fs.mkdirSync(DOCS_DIR, { recursive: true });
    }
  };
  const resolveSafeDocPath = (storedName: string) => {
    const clean = path.basename(storedName).replace(/[^a-zA-Z0-9._-]/g, '_');
    const resolved = path.resolve(DOCS_DIR, clean);
    if (!resolved.startsWith(DOCS_DIR + path.sep)) {
      return null;
    }
    return { clean, resolved };
  };

  app.post('/api/chimi-docs', (req, res) => {
    try {
      const { filename, mimeType, base64 } = req.body as {
        filename?: string;
        mimeType?: string;
        base64?: string;
      };
      if (!filename || !base64) {
        return res.status(400).json({ error: 'Missing filename or base64 content' });
      }
      ensureDocsDir();
      const id = `cdoc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const safeOrig = path.basename(filename).replace(/[^a-zA-Z0-9._-]/g, '_');
      const storedFilename = `${id}_${safeOrig}`;
      const buffer = Buffer.from(base64, 'base64');
      const target = resolveSafeDocPath(storedFilename);
      if (!target) {
        return res.status(400).json({ error: 'Invalid filename' });
      }
      fs.writeFileSync(target.resolved, buffer);
      res.json({
        id,
        storedFilename: target.clean,
        mimeType: mimeType || 'application/octet-stream',
        sizeBytes: buffer.byteLength,
        uploadedAt: new Date().toISOString(),
      });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Document upload failed',
      });
    }
  });

  app.get('/api/chimi-docs/list', (_req, res) => {
    try {
      ensureDocsDir();
      const files = fs.readdirSync(DOCS_DIR);
      const list = files
        .map((f) => {
          const full = path.join(DOCS_DIR, f);
          const stat = fs.statSync(full);
          if (!stat.isFile()) return null;
          const originalName = f.replace(/^cdoc-[^_]+_/, '');
          const lower = f.toLowerCase();
          const mimeType = lower.endsWith('.png')
            ? 'image/png'
            : lower.endsWith('.jpg') || lower.endsWith('.jpeg')
            ? 'image/jpeg'
            : lower.endsWith('.webp')
            ? 'image/webp'
            : lower.endsWith('.pdf')
            ? 'application/pdf'
            : 'application/octet-stream';
          return {
            storedFilename: f,
            filename: originalName,
            mimeType,
            sizeBytes: stat.size,
            uploadedAt: stat.mtime.toISOString(),
          };
        })
        .filter(Boolean);
      res.json({ files: list });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to list documents',
      });
    }
  });

  app.get('/api/chimi-docs/:storedFilename', (req, res) => {
    try {
      ensureDocsDir();
      const target = resolveSafeDocPath(req.params.storedFilename);
      if (!target || !fs.existsSync(target.resolved)) {
        return res.status(404).json({ error: 'Document not found' });
      }
      const inline = req.query.inline === '1';
      res.setHeader(
        'Content-Disposition',
        `${inline ? 'inline' : 'attachment'}; filename="${target.clean}"`,
      );
      res.sendFile(target.resolved);
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Document read failed',
      });
    }
  });

  app.delete('/api/chimi-docs/:storedFilename', (req, res) => {
    try {
      ensureDocsDir();
      const target = resolveSafeDocPath(req.params.storedFilename);
      if (target && fs.existsSync(target.resolved)) {
        fs.unlinkSync(target.resolved);
      }
      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Document delete failed',
      });
    }
  });

  app.post('/api/chimi-docs/extract', async (req, res) => {
    try {
      const apiKey = process.env.GEMINI_API_KEY;
      if (!apiKey) {
        return res.status(500).json({
          error: 'Falta GEMINI_API_KEY en el servidor para leer tablas desde imágenes o PDF.',
        });
      }

      const { base64: bodyBase64, mimeType: bodyMime, storedFilename } = req.body as {
        base64?: string;
        mimeType?: string;
        storedFilename?: string;
      };

      let finalBase64 = bodyBase64 || '';
      let finalMime = bodyMime || 'image/png';

      if (!finalBase64 && storedFilename) {
        ensureDocsDir();
        const target = resolveSafeDocPath(storedFilename);
        if (!target || !fs.existsSync(target.resolved)) {
          return res.status(404).json({ error: 'Documento no encontrado en el servidor.' });
        }
        finalBase64 = fs.readFileSync(target.resolved).toString('base64');
        const lower = target.clean.toLowerCase();
        if (lower.endsWith('.png')) finalMime = 'image/png';
        else if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) finalMime = 'image/jpeg';
        else if (lower.endsWith('.webp')) finalMime = 'image/webp';
        else if (lower.endsWith('.pdf')) finalMime = 'application/pdf';
      }

      if (!finalBase64) {
        return res.status(400).json({ error: 'Debe enviar base64 o storedFilename del documento.' });
      }

      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: {
          headers: {
            'User-Agent': 'aistudio-build',
          },
        },
      });

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: [
          {
            role: 'user',
            parts: [
              {
                inlineData: {
                  mimeType: finalMime,
                  data: finalBase64,
                },
              },
              {
                text: [
                  'Eres un sistema OCR contable de precisión.',
                  'Lee la tabla completa de rentabilidad de menú en esta imagen o PDF y transcribe TODAS Y CADA UNA de las filas de artículos desde la primera hasta la última, sin omitir, resumir ni detenerte antes de llegar al final.',
                  'Si hay 12 o más filas (por ejemplo chimis, papas, yuca, tostones, arepita, bebidas), incluye absolutamente todas las filas en el arreglo "rows".',
                  'Convierte decimales europeos con coma (por ejemplo "7,44 €" o "54,55%") a números JSON estándar (7.44, 54.55).',
                  'Para category usa exactamente uno de: "Chimis", "Sides", "Beverages", "Other" (El Guay, El Tiguere, El Malcriado, El Platanú, La Pierna -> "Chimis"; Papas, Yuca Frita, Tostones, Arepita -> "Sides"; Morir Soñando, Chinola, Limonada -> "Beverages").',
                ].join(' '),
              },
            ],
          },
        ],
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              rows: {
                type: Type.ARRAY,
                description: 'Lista completa de absolutamente todas las filas visibles en la tabla',
                items: {
                  type: Type.OBJECT,
                  properties: {
                    name: { type: Type.STRING, description: 'Nombre exacto del plato o producto' },
                    category: { type: Type.STRING, description: 'Chimis, Sides, Beverages o Other' },
                    recipeCost: { type: Type.NUMBER, description: 'Columna COSTE (€)' },
                    sellingPrice: { type: Type.NUMBER, description: 'Columna PVP con IVA (€)' },
                    netPrice: { type: Type.NUMBER, description: 'Columna PRECIO S IVA (€)' },
                    foodCostPct: { type: Type.NUMBER, description: 'Columna Food cost (%)' },
                    marginEur: { type: Type.NUMBER, description: 'Columna Margen (€)' },
                    marginPct: { type: Type.NUMBER, description: 'Columna Margen %' },
                  },
                  required: ['name', 'recipeCost', 'sellingPrice'],
                },
              },
            },
            required: ['rows'],
          },
        },
      });

      const rawJson = (response.text ?? '{"rows":[]}').trim();
      const parsed = JSON.parse(rawJson) as { rows?: unknown[] } | unknown[];
      const rows = Array.isArray(parsed)
        ? parsed
        : Array.isArray(parsed?.rows)
        ? parsed.rows
        : [];
      res.json({ rows });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Error extrayendo datos del documento con IA',
      });
    }
  });

  // --- Supplier PDF Documents Storage & Extraction ---
  const SUPPLIER_DOCS_DIR = path.join(DATA_DIR, 'supplier-docs');
  const ensureSupplierDocsDir = () => {
    ensureDataDir();
    if (!fs.existsSync(SUPPLIER_DOCS_DIR)) {
      fs.mkdirSync(SUPPLIER_DOCS_DIR, { recursive: true });
    }
  };
  const resolveSafeSupplierDocPath = (storedName: string) => {
    const clean = path.basename(storedName).replace(/[^a-zA-Z0-9._-]/g, '_');
    const resolved = path.resolve(SUPPLIER_DOCS_DIR, clean);
    if (!resolved.startsWith(SUPPLIER_DOCS_DIR + path.sep)) {
      return null;
    }
    return { clean, resolved };
  };

  app.post('/api/supplier-docs', (req, res) => {
    try {
      const { filename, mimeType, base64 } = req.body as {
        filename?: string;
        mimeType?: string;
        base64?: string;
      };
      if (!filename || !base64) {
        return res.status(400).json({ error: 'Falta el nombre o contenido del PDF' });
      }
      ensureSupplierDocsDir();
      const id = `sdoc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const safeOrig = path.basename(filename).replace(/[^a-zA-Z0-9._-]/g, '_');
      const storedFilename = `${id}_${safeOrig}`;
      const buffer = Buffer.from(base64, 'base64');
      const target = resolveSafeSupplierDocPath(storedFilename);
      if (!target) {
        return res.status(400).json({ error: 'Nombre de archivo no válido' });
      }
      fs.writeFileSync(target.resolved, buffer);
      res.json({
        id,
        storedFilename: target.clean,
        mimeType: mimeType || 'application/pdf',
        sizeBytes: buffer.byteLength,
        uploadedAt: new Date().toISOString(),
      });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Error guardando PDF de proveedor',
      });
    }
  });

  const getSupplierDocMime = (filename: string) => {
    const lower = filename.toLowerCase();
    if (lower.endsWith('.pdf')) return 'application/pdf';
    if (lower.endsWith('.xlsx')) return 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
    if (lower.endsWith('.xls')) return 'application/vnd.ms-excel';
    if (lower.endsWith('.csv')) return 'text/csv; charset=utf-8';
    return 'application/octet-stream';
  };

  app.get('/api/supplier-docs/list', (_req, res) => {
    try {
      ensureSupplierDocsDir();
      const files = fs.readdirSync(SUPPLIER_DOCS_DIR);
      const list = files
        .map((f) => {
          const full = path.join(SUPPLIER_DOCS_DIR, f);
          const stat = fs.statSync(full);
          if (!stat.isFile()) return null;
          const originalName = f.replace(/^sdoc-[^_]+_/, '');
          return {
            storedFilename: f,
            filename: originalName,
            mimeType: getSupplierDocMime(f),
            sizeBytes: stat.size,
            uploadedAt: stat.mtime.toISOString(),
          };
        })
        .filter(Boolean);
      res.json({ files: list });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Error listando documentos de proveedores',
      });
    }
  });

  app.get('/api/supplier-docs/:storedFilename', (req, res) => {
    try {
      ensureSupplierDocsDir();
      const target = resolveSafeSupplierDocPath(req.params.storedFilename);
      if (!target || !fs.existsSync(target.resolved)) {
        return res.status(404).json({ error: 'Documento de proveedor no encontrado' });
      }
      const inline = req.query.inline === '1';
      res.setHeader(
        'Content-Disposition',
        `${inline ? 'inline' : 'attachment'}; filename="${target.clean}"`,
      );
      res.setHeader('Content-Type', getSupplierDocMime(target.clean));
      res.sendFile(target.resolved);
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Error leyendo documento de proveedor',
      });
    }
  });

  app.delete('/api/supplier-docs/:storedFilename', (req, res) => {
    try {
      ensureSupplierDocsDir();
      const target = resolveSafeSupplierDocPath(req.params.storedFilename);
      if (target && fs.existsSync(target.resolved)) {
        fs.unlinkSync(target.resolved);
      }
      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Error eliminando PDF de proveedor',
      });
    }
  });

  app.post('/api/supplier-docs/extract', async (req, res) => {
    try {
      const apiKey = process.env.GEMINI_API_KEY;
      if (!apiKey) {
        return res.status(500).json({
          error: 'Falta GEMINI_API_KEY en el servidor para extraer tarifas del PDF.',
        });
      }

      const { storedFilename, mimeType } = req.body as {
        storedFilename?: string;
        mimeType?: string;
      };
      if (!storedFilename) {
        return res.status(400).json({ error: 'Debe indicar storedFilename del PDF.' });
      }

      ensureSupplierDocsDir();
      const target = resolveSafeSupplierDocPath(storedFilename);
      if (!target || !fs.existsSync(target.resolved)) {
        return res.status(404).json({ error: 'PDF de proveedor no encontrado en el servidor.' });
      }
      const finalBase64 = fs.readFileSync(target.resolved).toString('base64');
      const finalMime = mimeType || 'application/pdf';

      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: {
          headers: {
            'User-Agent': 'aistudio-build',
          },
        },
      });

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: [
          {
            role: 'user',
            parts: [
              {
                inlineData: {
                  mimeType: finalMime,
                  data: finalBase64,
                },
              },
              {
                text: [
                  'Eres un asistente contable de compras y aprovisionamiento de restauración.',
                  'Lee este PDF de proveedor (tarifa, catálogo, presupuesto, factura o condiciones de compra) y extrae el nombre del proveedor, teléfono/email/CIF si aparecen, frecuencia o pedidos al mes si constan, costes de envío/pedido mínimo si aparecen, y TODAS las líneas de productos con su precio unitario neto (€) y unidad (kg, g, L, ml, ud).',
                  'No inventes ningún dato: deja sin rellenar lo que no aparezca en el documento.',
                ].join(' '),
              },
            ],
          },
        ],
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              supplierName: { type: Type.STRING },
              cifNif: { type: Type.STRING },
              phone: { type: Type.STRING },
              email: { type: Type.STRING },
              paymentTerms: { type: Type.STRING },
              deliveryFrequency: { type: Type.STRING },
              ordersPerMonth: { type: Type.NUMBER },
              deliveryCost: { type: Type.NUMBER },
              minimumOrder: { type: Type.NUMBER },
              items: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    itemName: { type: Type.STRING },
                    unit: { type: Type.STRING, description: 'kg, g, L, ml o ud' },
                    unitCostNet: { type: Type.NUMBER },
                    vatRate: { type: Type.NUMBER },
                    qtyPerOrder: { type: Type.NUMBER },
                  },
                  required: ['itemName', 'unitCostNet'],
                },
              },
            },
            required: ['items'],
          },
        },
      });

      const rawJson = (response.text ?? '{"items":[]}').trim();
      const parsed = JSON.parse(rawJson) as Record<string, unknown>;
      res.json(parsed);
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Error leyendo el PDF de proveedor',
      });
    }
  });

  // --- Recipe Documents per Dish (Escandallos: PDF & Images) ---
  const RECIPE_DOCS_DIR = path.join(DATA_DIR, 'recipe-docs');
  const ensureRecipeDocsDir = () => {
    ensureDataDir();
    if (!fs.existsSync(RECIPE_DOCS_DIR)) {
      fs.mkdirSync(RECIPE_DOCS_DIR, { recursive: true });
    }
  };
  const resolveSafeRecipeDocPath = (storedName: string) => {
    const clean = path.basename(storedName).replace(/[^a-zA-Z0-9._-]/g, '_');
    const resolved = path.resolve(RECIPE_DOCS_DIR, clean);
    if (!resolved.startsWith(RECIPE_DOCS_DIR + path.sep)) {
      return null;
    }
    return { clean, resolved };
  };
  const getMediaMimeFromName = (filename: string) => {
    const lower = filename.toLowerCase();
    if (lower.endsWith('.pdf')) return 'application/pdf';
    if (lower.endsWith('.png')) return 'image/png';
    if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
    if (lower.endsWith('.webp')) return 'image/webp';
    return 'application/octet-stream';
  };

  app.post('/api/recipe-docs', (req, res) => {
    try {
      const { filename, mimeType, base64 } = req.body as {
        filename?: string;
        mimeType?: string;
        base64?: string;
      };
      if (!filename || !base64) {
        return res.status(400).json({ error: 'Falta el nombre o contenido del archivo.' });
      }
      ensureRecipeDocsDir();
      const id = `rdoc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const safeOrig = path.basename(filename).replace(/[^a-zA-Z0-9._-]/g, '_');
      const storedFilename = `${id}_${safeOrig}`;
      const buffer = Buffer.from(base64, 'base64');
      const target = resolveSafeRecipeDocPath(storedFilename);
      if (!target) {
        return res.status(400).json({ error: 'Nombre de archivo no válido.' });
      }
      fs.writeFileSync(target.resolved, buffer);
      res.json({
        id,
        storedFilename: target.clean,
        mimeType: mimeType || getMediaMimeFromName(filename),
        sizeBytes: buffer.byteLength,
        uploadedAt: new Date().toISOString(),
      });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Error guardando documento de escandallo',
      });
    }
  });

  app.get('/api/recipe-docs/:storedFilename', (req, res) => {
    try {
      ensureRecipeDocsDir();
      const target = resolveSafeRecipeDocPath(req.params.storedFilename);
      if (!target || !fs.existsSync(target.resolved)) {
        return res.status(404).json({ error: 'Archivo de escandallo no encontrado.' });
      }
      const inline = req.query.inline === '1';
      res.setHeader(
        'Content-Disposition',
        `${inline ? 'inline' : 'attachment'}; filename="${target.clean}"`,
      );
      res.setHeader('Content-Type', getMediaMimeFromName(target.clean));
      res.sendFile(target.resolved);
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Error leyendo archivo de escandallo',
      });
    }
  });

  app.delete('/api/recipe-docs/:storedFilename', (req, res) => {
    try {
      ensureRecipeDocsDir();
      const target = resolveSafeRecipeDocPath(req.params.storedFilename);
      if (target && fs.existsSync(target.resolved)) {
        fs.unlinkSync(target.resolved);
      }
      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Error eliminando archivo de escandallo',
      });
    }
  });

  app.post('/api/recipe-docs/extract', async (req, res) => {
    try {
      const apiKey = process.env.GEMINI_API_KEY;
      if (!apiKey) {
        return res.status(500).json({
          error: 'Falta GEMINI_API_KEY en el servidor para extraer escandallos desde PDF o imagen.',
        });
      }
      const { storedFilename, mimeType, dishName } = req.body as {
        storedFilename?: string;
        mimeType?: string;
        dishName?: string;
      };
      if (!storedFilename) {
        return res.status(400).json({ error: 'Debe indicar storedFilename.' });
      }
      ensureRecipeDocsDir();
      const target = resolveSafeRecipeDocPath(storedFilename);
      if (!target || !fs.existsSync(target.resolved)) {
        return res.status(404).json({ error: 'Archivo no encontrado en el servidor.' });
      }
      const finalBase64 = fs.readFileSync(target.resolved).toString('base64');
      const finalMime = mimeType || getMediaMimeFromName(target.clean);

      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: {
          headers: {
            'User-Agent': 'aistudio-build',
          },
        },
      });

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: [
          {
            role: 'user',
            parts: [
              {
                inlineData: {
                  mimeType: finalMime,
                  data: finalBase64,
                },
              },
              {
                text: [
                  `Eres un chef ejecutivo y analista de costes F&B para el plato "${dishName || 'Plato'}".`,
                  'Lee este documento (PDF o imagen de ficha técnica / escandallo) y extrae TODOS los ingredientes con su cantidad neta en receta, unidad de compra (kg, g, L, ml, ud), rendimiento % (si aparece, sino 100), precio unitario de compra (€) si aparece, PVP (€) si aparece y coste total de receta (€) si aparece.',
                  'Convierte decimales con coma europea a punto decimal JSON. No inventes datos que no estén en el documento.',
                ].join(' '),
              },
            ],
          },
        ],
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              dishName: { type: Type.STRING },
              portionSize: { type: Type.STRING },
              sellingPrice: { type: Type.NUMBER },
              totalRecipeCost: { type: Type.NUMBER },
              ingredients: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    ingredientName: { type: Type.STRING },
                    recipeQuantity: { type: Type.NUMBER },
                    purchaseUnit: { type: Type.STRING, description: 'kg, g, L, ml o ud' },
                    purchasePrice: { type: Type.NUMBER },
                    edibleYieldPct: { type: Type.NUMBER },
                  },
                  required: ['ingredientName', 'recipeQuantity'],
                },
              },
            },
            required: ['ingredients'],
          },
        },
      });

      const rawJson = (response.text ?? '{"ingredients":[]}').trim();
      res.json(JSON.parse(rawJson));
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Error leyendo escandallo con IA',
      });
    }
  });

  // --- Opening & Fixed Pre-Opening Expenses PDF Storage & Extraction ---
  const OPENING_DOCS_DIR = path.join(DATA_DIR, 'opening-docs');
  const ensureOpeningDocsDir = () => {
    ensureDataDir();
    if (!fs.existsSync(OPENING_DOCS_DIR)) {
      fs.mkdirSync(OPENING_DOCS_DIR, { recursive: true });
    }
  };
  const resolveSafeOpeningDocPath = (storedName: string) => {
    const clean = path.basename(storedName).replace(/[^a-zA-Z0-9._-]/g, '_');
    const resolved = path.resolve(OPENING_DOCS_DIR, clean);
    if (!resolved.startsWith(OPENING_DOCS_DIR + path.sep)) {
      return null;
    }
    return { clean, resolved };
  };

  app.post('/api/opening-docs', (req, res) => {
    try {
      const { filename, mimeType, base64 } = req.body as {
        filename?: string;
        mimeType?: string;
        base64?: string;
      };
      if (!filename || !base64) {
        return res.status(400).json({ error: 'Falta el nombre o contenido del PDF.' });
      }
      ensureOpeningDocsDir();
      const id = `odoc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const safeOrig = path.basename(filename).replace(/[^a-zA-Z0-9._-]/g, '_');
      const storedFilename = `${id}_${safeOrig}`;
      const buffer = Buffer.from(base64, 'base64');
      const target = resolveSafeOpeningDocPath(storedFilename);
      if (!target) {
        return res.status(400).json({ error: 'Nombre de archivo no válido.' });
      }
      fs.writeFileSync(target.resolved, buffer);
      res.json({
        id,
        storedFilename: target.clean,
        mimeType: mimeType || getMediaMimeFromName(filename),
        sizeBytes: buffer.byteLength,
        uploadedAt: new Date().toISOString(),
      });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Error guardando PDF de gastos de apertura',
      });
    }
  });

  app.get('/api/opening-docs/list', (_req, res) => {
    try {
      ensureOpeningDocsDir();
      const files = fs.readdirSync(OPENING_DOCS_DIR);
      const list = files
        .map((f) => {
          const full = path.join(OPENING_DOCS_DIR, f);
          const stat = fs.statSync(full);
          if (!stat.isFile()) return null;
          const originalName = f.replace(/^odoc-[^_]+_/, '');
          return {
            storedFilename: f,
            filename: originalName,
            mimeType: getMediaMimeFromName(f),
            sizeBytes: stat.size,
            uploadedAt: stat.mtime.toISOString(),
          };
        })
        .filter(Boolean);
      res.json({ files: list });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Error listando documentos de gastos de apertura',
      });
    }
  });

  app.get('/api/opening-docs/:storedFilename', (req, res) => {
    try {
      ensureOpeningDocsDir();
      const target = resolveSafeOpeningDocPath(req.params.storedFilename);
      if (!target || !fs.existsSync(target.resolved)) {
        return res.status(404).json({ error: 'Documento de gastos no encontrado.' });
      }
      const inline = req.query.inline === '1';
      res.setHeader(
        'Content-Disposition',
        `${inline ? 'inline' : 'attachment'}; filename="${target.clean}"`,
      );
      res.setHeader('Content-Type', getMediaMimeFromName(target.clean));
      res.sendFile(target.resolved);
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Error leyendo documento de gastos',
      });
    }
  });

  app.delete('/api/opening-docs/:storedFilename', (req, res) => {
    try {
      ensureOpeningDocsDir();
      const target = resolveSafeOpeningDocPath(req.params.storedFilename);
      if (target && fs.existsSync(target.resolved)) {
        fs.unlinkSync(target.resolved);
      }
      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Error eliminando documento de gastos',
      });
    }
  });

  app.post('/api/opening-docs/extract', async (req, res) => {
    try {
      const apiKey = process.env.GEMINI_API_KEY;
      if (!apiKey) {
        return res.status(500).json({
          error: 'Falta GEMINI_API_KEY en el servidor para extraer gastos del PDF.',
        });
      }
      const { storedFilename, mimeType } = req.body as {
        storedFilename?: string;
        mimeType?: string;
      };
      if (!storedFilename) {
        return res.status(400).json({ error: 'Debe indicar storedFilename del PDF.' });
      }
      ensureOpeningDocsDir();
      const target = resolveSafeOpeningDocPath(storedFilename);
      if (!target || !fs.existsSync(target.resolved)) {
        return res.status(404).json({ error: 'PDF no encontrado en el servidor.' });
      }
      const finalBase64 = fs.readFileSync(target.resolved).toString('base64');
      const finalMime = mimeType || getMediaMimeFromName(target.clean);

      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: {
          headers: {
            'User-Agent': 'aistudio-build',
          },
        },
      });

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: [
          {
            role: 'user',
            parts: [
              {
                inlineData: {
                  mimeType: finalMime,
                  data: finalBase64,
                },
              },
              {
                text: [
                  'Eres un director financiero (CFO) de hostelería en España.',
                  'Lee este PDF de gastos fijos antes de abrir / presupuesto de apertura y extrae TODAS las líneas de gasto sin omitir ninguna.',
                  'Para cada partida indica:',
                  '- costType: "fixed" si es un coste fijo mensual recurrente (alquiler, personal/nóminas/SS, suministros, seguros, software/TPV mensual, mantenimiento, otros fijos), "variable" si es packaging/takeaway recurrente (bolsas, envases, vasos, servilletas, papel aluminio, stickers, tapas/sorbetes), O "startup" si es un gasto único de apertura / inversión inicial antes de abrir (traspaso, obra/reforma, maquinaria/equipamiento, tecnología/TPV hardware/web/cámara, mobiliario/mostrador/cartelería, licencias/cambio de actividad, constitución de sociedad, formación, publicidad lanzamiento, uniformes, limpieza inicial, botiquín/extintor).',
                  '- category: usa exactamente uno de: "rent", "personnel", "utilities", "insurance", "software", "marketing", "maintenance", "other_operating", "packaging", "other_variable", "business_transfer", "equipment", "renovation", "furniture", "licenses", "initial_inventory", "deposit_legal", "other_startup".',
                  '- amount: importe en euros (número JSON estándar, convierte coma europea a punto). Si una línea aparece en "-" o 0 sin importe, omítela. No inventes importes que no aparezcan en el documento.',
                ].join(' '),
              },
            ],
          },
        ],
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              summaryNotes: { type: Type.STRING },
              expenses: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    description: { type: Type.STRING },
                    amount: { type: Type.NUMBER },
                    costType: { type: Type.STRING, description: 'fixed, variable o startup' },
                    category: { type: Type.STRING },
                    vatIncluded: { type: Type.BOOLEAN },
                    vatRate: { type: Type.NUMBER },
                  },
                  required: ['description', 'amount', 'costType', 'category'],
                },
              },
            },
            required: ['expenses'],
          },
        },
      });

      const rawJson = (response.text ?? '{"expenses":[]}').trim();
      res.json(JSON.parse(rawJson));
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Error analizando el PDF de gastos',
      });
    }
  });

  // --- Receiving & Delivery Calendar Documents (PDF & Excel/CSV) ---
  const RECEIVING_DOCS_DIR = path.join(DATA_DIR, 'receiving-docs');
  const ensureReceivingDocsDir = () => {
    ensureDataDir();
    if (!fs.existsSync(RECEIVING_DOCS_DIR)) {
      fs.mkdirSync(RECEIVING_DOCS_DIR, { recursive: true });
    }
  };
  const resolveSafeReceivingDocPath = (storedName: string) => {
    const clean = path.basename(storedName).replace(/[^a-zA-Z0-9._-]/g, '_');
    const resolved = path.resolve(RECEIVING_DOCS_DIR, clean);
    if (!resolved.startsWith(RECEIVING_DOCS_DIR + path.sep)) {
      return null;
    }
    return { clean, resolved };
  };
  const getReceivingDocMime = (filename: string) => {
    const lower = filename.toLowerCase();
    if (lower.endsWith('.pdf')) return 'application/pdf';
    if (lower.endsWith('.xlsx')) {
      return 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
    }
    if (lower.endsWith('.xls')) return 'application/vnd.ms-excel';
    if (lower.endsWith('.csv')) return 'text/csv; charset=utf-8';
    return 'application/octet-stream';
  };

  app.post('/api/receiving-docs', (req, res) => {
    try {
      const { filename, mimeType, base64 } = req.body as {
        filename?: string;
        mimeType?: string;
        base64?: string;
      };
      if (!filename || !base64) {
        return res.status(400).json({ error: 'Falta el nombre o contenido del archivo.' });
      }
      ensureReceivingDocsDir();
      const id = `rdocv-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const safeOrig = path.basename(filename).replace(/[^a-zA-Z0-9._-]/g, '_');
      const storedFilename = `${id}_${safeOrig}`;
      const buffer = Buffer.from(base64, 'base64');
      const target = resolveSafeReceivingDocPath(storedFilename);
      if (!target) {
        return res.status(400).json({ error: 'Nombre de archivo no válido.' });
      }
      fs.writeFileSync(target.resolved, buffer);
      res.json({
        id,
        storedFilename: target.clean,
        mimeType: mimeType || getReceivingDocMime(filename),
        sizeBytes: buffer.byteLength,
        uploadedAt: new Date().toISOString(),
      });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Error guardando documento de recepción/calendario',
      });
    }
  });

  app.get('/api/receiving-docs/list', (_req, res) => {
    try {
      ensureReceivingDocsDir();
      const files = fs.readdirSync(RECEIVING_DOCS_DIR);
      const list = files
        .map((f) => {
          const full = path.join(RECEIVING_DOCS_DIR, f);
          const stat = fs.statSync(full);
          if (!stat.isFile()) return null;
          const originalName = f.replace(/^rdocv-[^_]+_/, '');
          return {
            storedFilename: f,
            filename: originalName,
            mimeType: getReceivingDocMime(f),
            sizeBytes: stat.size,
            uploadedAt: stat.mtime.toISOString(),
          };
        })
        .filter(Boolean);
      res.json({ files: list });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Error listando documentos de recepción',
      });
    }
  });

  app.get('/api/receiving-docs/:storedFilename', (req, res) => {
    try {
      ensureReceivingDocsDir();
      const target = resolveSafeReceivingDocPath(req.params.storedFilename);
      if (!target || !fs.existsSync(target.resolved)) {
        return res.status(404).json({ error: 'Documento de recepción no encontrado.' });
      }
      const inline = req.query.inline === '1';
      res.setHeader(
        'Content-Disposition',
        `${inline ? 'inline' : 'attachment'}; filename="${target.clean}"`,
      );
      res.setHeader('Content-Type', getReceivingDocMime(target.clean));
      res.sendFile(target.resolved);
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Error leyendo documento de recepción',
      });
    }
  });

  app.delete('/api/receiving-docs/:storedFilename', (req, res) => {
    try {
      ensureReceivingDocsDir();
      const target = resolveSafeReceivingDocPath(req.params.storedFilename);
      if (target && fs.existsSync(target.resolved)) {
        fs.unlinkSync(target.resolved);
      }
      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Error eliminando documento de recepción',
      });
    }
  });

  app.post('/api/receiving-docs/extract', async (req, res) => {
    try {
      const apiKey = process.env.GEMINI_API_KEY;
      if (!apiKey) {
        return res.status(500).json({
          error: 'Falta GEMINI_API_KEY en el servidor para analizar el PDF de recepción o calendario.',
        });
      }
      const { storedFilename, mimeType } = req.body as {
        storedFilename?: string;
        mimeType?: string;
      };
      if (!storedFilename) {
        return res.status(400).json({ error: 'Debe indicar storedFilename del PDF.' });
      }
      ensureReceivingDocsDir();
      const target = resolveSafeReceivingDocPath(storedFilename);
      if (!target || !fs.existsSync(target.resolved)) {
        return res.status(404).json({ error: 'Documento no encontrado en el servidor.' });
      }
      const finalBase64 = fs.readFileSync(target.resolved).toString('base64');
      const finalMime = mimeType || getReceivingDocMime(target.clean);

      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: {
          headers: {
            'User-Agent': 'aistudio-build',
          },
        },
      });

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: [
          {
            role: 'user',
            parts: [
              {
                inlineData: {
                  mimeType: finalMime,
                  data: finalBase64,
                },
              },
              {
                text: [
                  'Eres un responsable de compras, recepción APPCC y logística de hostelería.',
                  'Analiza este documento PDF que puede ser un albarán de entrega, hoja de control APPCC de recepción de mercancía, o un calendario/ruta semanal de entregas de proveedores.',
                  '1) Si contiene un albarán o recepción de mercancía: extrae supplierName, deliveryNoteNumber, receivedDate (formato YYYY-MM-DD), receivedTime (HH:MM si consta), overallTempC si aparece, notes, y TODAS las líneas en receiptLines (articleName, unit en kg/g/L/ml/ud, orderedQty, receivedQty, unitCostNet en €, lotNumber, expirationDate YYYY-MM-DD, temperatureC).',
                  '2) Si contiene un calendario de entregas o días de reparto semanal: extrae scheduleEntries con cada proveedor (supplierName), sus días semanales de reparto como enteros en deliveryDaysOfWeek usando exactamente la convención: 1=Lunes, 2=Martes, 3=Miércoles, 4=Jueves, 5=Viernes, 6=Sábado, 0=Domingo, deliveryFrequency (texto) y ordersPerMonth si consta.',
                  '3) Indica docKind como "receipt", "calendar" o "both". No inventes datos que no estén visibles en el documento.',
                ].join(' '),
              },
            ],
          },
        ],
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              docKind: { type: Type.STRING, description: 'receipt, calendar o both' },
              supplierName: { type: Type.STRING },
              deliveryNoteNumber: { type: Type.STRING },
              receivedDate: { type: Type.STRING },
              receivedTime: { type: Type.STRING },
              overallTempC: { type: Type.NUMBER },
              notes: { type: Type.STRING },
              receiptLines: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    articleName: { type: Type.STRING },
                    unit: { type: Type.STRING },
                    orderedQty: { type: Type.NUMBER },
                    receivedQty: { type: Type.NUMBER },
                    unitCostNet: { type: Type.NUMBER },
                    lotNumber: { type: Type.STRING },
                    expirationDate: { type: Type.STRING },
                    temperatureC: { type: Type.NUMBER },
                  },
                  required: ['articleName', 'receivedQty'],
                },
              },
              scheduleEntries: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    supplierName: { type: Type.STRING },
                    deliveryDaysOfWeek: {
                      type: Type.ARRAY,
                      items: { type: Type.INTEGER },
                      description: '0=Domingo, 1=Lunes, 2=Martes, 3=Miércoles, 4=Jueves, 5=Viernes, 6=Sábado',
                    },
                    deliveryFrequency: { type: Type.STRING },
                    ordersPerMonth: { type: Type.NUMBER },
                  },
                  required: ['supplierName', 'deliveryDaysOfWeek'],
                },
              },
            },
            required: ['docKind', 'receiptLines', 'scheduleEntries'],
          },
        },
      });

      const rawJson = (response.text ?? '{"docKind":"receipt","receiptLines":[],"scheduleEntries":[]}').trim();
      res.json(JSON.parse(rawJson));
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Error analizando el documento de recepción/calendario',
      });
    }
  });

  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`GUAY MIMAI F&B server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
