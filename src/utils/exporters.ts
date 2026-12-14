import * as XLSX from 'xlsx';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';

export function exportRowsToExcel(
  sheets: { sheetName: string; rows: Record<string, unknown>[] }[],
  filename: string,
) {
  const wb = XLSX.utils.book_new();
  for (const s of sheets) {
    const safeRows = s.rows.length > 0 ? s.rows : [{ Aviso: 'Sin registros disponibles' }];
    const ws = XLSX.utils.json_to_sheet(safeRows);
    XLSX.utils.book_append_sheet(wb, ws, s.sheetName.slice(0, 31));
  }
  XLSX.writeFile(wb, filename.endsWith('.xlsx') ? filename : `${filename}.xlsx`);
}

export function exportRowsToCsv(rows: Record<string, unknown>[], filename: string) {
  const safeRows = rows.length > 0 ? rows : [{ Aviso: 'Sin registros disponibles' }];
  const ws = XLSX.utils.json_to_sheet(safeRows);
  const csv = XLSX.utils.sheet_to_csv(ws);
  const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename.endsWith('.csv') ? filename : `${filename}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export interface ExecutiveReportPayload {
  title: string;
  reportType: string;
  periodLabel: string;
  generatedAt: string;
  dataSources: string[];
  executiveSummary: string;
  kpis: { label: string; value: string; note: string }[];
  findings: string[];
  problems: string[];
  financialImplications: string[];
  recommendations: string[];
  actionPriorities: { priority: string; action: string; owner: string; impact: string }[];
  detailTable?: {
    title: string;
    headers: string[];
    rows: (string | number)[][];
  };
}

export function exportExecutiveReportToPdf(report: ExecutiveReportPayload, filename: string) {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });

  // Header band - Dominican Navy
  doc.setFillColor(0, 45, 98);
  doc.rect(0, 0, 210, 26, 'F');
  // Subtle crimson bottom stripe
  doc.setFillColor(206, 17, 38);
  doc.rect(0, 26, 210, 1.5, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFontSize(16);
  doc.setFont('helvetica', 'bold');
  doc.text('GUAY MIMAI · Dirección de Operaciones F&B', 14, 11);

  doc.setFontSize(10);
  doc.setFont('helvetica', 'normal');
  doc.text(`${report.title} | Período: ${report.periodLabel}`, 14, 18);
  doc.text(`Generado: ${report.generatedAt} · Calle General Margallo, Madrid`, 14, 23);

  let y = 35;

  const addSectionTitle = (title: string) => {
    if (y > 265) {
      doc.addPage();
      y = 18;
    }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(0, 45, 98);
    doc.text(title, 14, y);
    y += 5;
  };

  const addParagraph = (text: string) => {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    doc.setTextColor(30, 41, 59);
    const lines = doc.splitTextToSize(text, 182);
    if (y + lines.length * 4.5 > 275) {
      doc.addPage();
      y = 18;
    }
    doc.text(lines, 14, y);
    y += lines.length * 4.5 + 3;
  };

  const addBulletList = (items: string[]) => {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    doc.setTextColor(30, 41, 59);
    for (const item of items) {
      const lines = doc.splitTextToSize(`• ${item}`, 180);
      if (y + lines.length * 4.5 > 275) {
        doc.addPage();
        y = 18;
      }
      doc.text(lines, 16, y);
      y += lines.length * 4.5 + 1.5;
    }
    y += 2;
  };

  addSectionTitle('1. Resumen Ejecutivo');
  addParagraph(report.executiveSummary);

  addSectionTitle('2. Indicadores Clave de Desempeño (KPIs)');
  autoTable(doc, {
    startY: y,
    head: [['Indicador', 'Valor', 'Referencia / Trazabilidad']],
    body: report.kpis.map((k) => [k.label, k.value, k.note]),
    styles: { fontSize: 8.5, cellPadding: 2.5 },
    headStyles: { fillColor: [0, 45, 98], textColor: 255 },
    margin: { left: 14, right: 14 },
  });
  y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 7;

  if (report.detailTable && report.detailTable.rows.length > 0) {
    addSectionTitle(`3. ${report.detailTable.title}`);
    autoTable(doc, {
      startY: y,
      head: [report.detailTable.headers],
      body: report.detailTable.rows,
      styles: { fontSize: 8, cellPadding: 2 },
      headStyles: { fillColor: [30, 41, 59], textColor: 255 },
      margin: { left: 14, right: 14 },
    });
    y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 7;
  }

  addSectionTitle('4. Hallazgos Principales');
  addBulletList(report.findings);

  addSectionTitle('5. Problemas Identificados');
  addBulletList(report.problems);

  addSectionTitle('6. Implicaciones Financieras');
  addBulletList(report.financialImplications);

  addSectionTitle('7. Recomendaciones Estratégicas');
  addBulletList(report.recommendations);

  addSectionTitle('8. Prioridades de Acción');
  autoTable(doc, {
    startY: y,
    head: [['Prioridad', 'Acción Correctiva', 'Área', 'Impacto Esperado']],
    body: report.actionPriorities.map((a) => [a.priority, a.action, a.owner, a.impact]),
    styles: { fontSize: 8.5, cellPadding: 2.5 },
    headStyles: { fillColor: [206, 17, 38], textColor: 255 },
    margin: { left: 14, right: 14 },
  });
  y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 6;

  addSectionTitle('Fuentes de Datos Verificadas');
  addParagraph(report.dataSources.join(' · '));

  doc.save(filename.endsWith('.pdf') ? filename : `${filename}.pdf`);
}

export function exportExecutiveReportToExcel(report: ExecutiveReportPayload, filename: string) {
  const sheets: { sheetName: string; rows: Record<string, unknown>[] }[] = [
    {
      sheetName: 'Resumen_Ejecutivo',
      rows: [
        { Campo: 'Informe', Detalle: report.title },
        { Campo: 'Período', Detalle: report.periodLabel },
        { Campo: 'Fecha de generación', Detalle: report.generatedAt },
        { Campo: 'Resumen Ejecutivo', Detalle: report.executiveSummary },
        { Campo: 'Fuentes de datos', Detalle: report.dataSources.join(' | ') },
      ],
    },
    {
      sheetName: 'KPIs',
      rows: report.kpis.map((k) => ({
        Indicador: k.label,
        Valor: k.value,
        Nota: k.note,
      })),
    },
    {
      sheetName: 'Prioridades_Accion',
      rows: report.actionPriorities.map((a) => ({
        Prioridad: a.priority,
        Accion: a.action,
        Area: a.owner,
        Impacto: a.impact,
      })),
    },
  ];

  if (report.detailTable && report.detailTable.rows.length > 0) {
    sheets.push({
      sheetName: 'Detalle_Operativo',
      rows: report.detailTable.rows.map((r) => {
        const obj: Record<string, unknown> = {};
        report.detailTable!.headers.forEach((h, i) => {
          obj[h] = r[i] ?? '';
        });
        return obj;
      }),
    });
  }

  exportRowsToExcel(sheets, filename);
}

export function downloadImportTemplate(type: 'purchasing' | 'suppliers' | 'inventory' | 'sales' | 'expenses') {
  const templates: Record<string, Record<string, unknown>[]> = {
    purchasing: [
      {
        invoiceNumber: 'FAC-2026-001',
        purchaseDate: '2026-12-01',
        deliveryDate: '2026-12-02',
        supplierName: '',
        articleCode: 'CAR-001',
        articleName: 'Carne picada ternera 80/20',
        family: 'Carnes',
        subfamily: 'Vacuno fresco',
        category: 'Proteínas',
        orderedQuantity: 25,
        receivedQuantity: 25,
        unit: 'kg',
        conversionToBase: 1,
        grossUnitPrice: 0,
        discountPct: 0,
        vatRate: 10,
      },
    ],
    suppliers: [
      {
        name: '',
        cifNif: '',
        contactPerson: '',
        phone: '',
        email: '',
        address: '',
        categories: 'Carnes, Embutidos',
        paymentTerms: '30 días',
        deliveryFrequency: '2 veces/semana',
        minimumOrder: 150,
        deliveryCost: 0,
        discountRate: 0,
      },
    ],
    inventory: [
      {
        code: 'CAR-001',
        name: 'Carne picada ternera',
        family: 'Carnes',
        subfamily: 'Vacuno',
        category: 'Proteínas',
        baseUnit: 'kg',
        currentStock: 0,
        minStock: 10,
        maxStock: 40,
        safetyStock: 5,
        leadTimeDays: 2,
        deliveriesPerWeek: 2,
        storageLocation: 'Cámara 1',
        expirationDate: '',
      },
    ],
    sales: [
      {
        date: '2026-12-01',
        itemName: 'El Guay',
        category: 'Chimis',
        quantity: 0,
        unitSellingPrice: 15,
        vatRate: 10,
      },
    ],
    expenses: [
      {
        date: '2026-12-01',
        category: 'personnel',
        costType: 'fixed',
        description: 'Nóminas y Seguridad Social equipo',
        amount: 0,
        vatIncluded: false,
        vatRate: 0,
      },
    ],
  };

  exportRowsToExcel(
    [{ sheetName: `Plantilla_${type}`, rows: templates[type] }],
    `guay_mimai_plantilla_${type}.xlsx`,
  );
}

export interface PresentationSlide {
  id: string;
  title: string;
  subtitle: string;
  badge?: string;
  kpis?: { label: string; value: string; note?: string }[];
  bullets?: string[];
  table?: {
    headers: string[];
    rows: (string | number)[][];
  };
  callout?: string;
}

export function exportExecutivePresentationPdf(
  slides: PresentationSlide[],
  meta: {
    brandName: string;
    modeLabel: string;
    periodLabel: string;
    location: string;
    generatedAt: string;
  },
  filename: string,
) {
  // 16:9 widescreen slide format (297mm x 167mm)
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: [297, 167] });

  slides.forEach((slide, index) => {
    if (index > 0) doc.addPage([297, 167], 'landscape');

    // Slide header band (Dominican Navy + Crimson accent bar)
    doc.setFillColor(0, 45, 98);
    doc.rect(0, 0, 297, 24, 'F');
    doc.setFillColor(206, 17, 38);
    doc.rect(0, 24, 297, 1.5, 'F');

    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(14);
    doc.text(slide.title, 14, 11);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.text(slide.subtitle, 14, 18.5);

    doc.setFontSize(8.5);
    doc.text(`${meta.brandName} · ${meta.modeLabel}`, 283, 11, { align: 'right' });
    doc.text(`Diapositiva ${index + 1} / ${slides.length}`, 283, 18.5, { align: 'right' });

    let y = 34;

    // Optional KPI Grid row (up to 4 cards across)
    if (slide.kpis && slide.kpis.length > 0) {
      const count = Math.min(4, slide.kpis.length);
      const gap = 5;
      const cardW = (269 - gap * (count - 1)) / count;
      slide.kpis.slice(0, 4).forEach((k, idx) => {
        const x = 14 + idx * (cardW + gap);
        doc.setFillColor(248, 250, 252);
        doc.setDrawColor(203, 213, 225);
        doc.roundedRect(x, y, cardW, 24, 2, 2, 'FD');

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(8);
        doc.setTextColor(100, 116, 139);
        doc.text(doc.splitTextToSize(k.label, cardW - 6)[0] || k.label, x + 3.5, y + 6.5);

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(13);
        doc.setTextColor(0, 45, 98);
        doc.text(String(k.value), x + 3.5, y + 14.5);

        if (k.note) {
          doc.setFont('helvetica', 'normal');
          doc.setFontSize(7);
          doc.setTextColor(71, 85, 105);
          doc.text(doc.splitTextToSize(k.note, cardW - 6)[0] || '', x + 3.5, y + 20.5);
        }
      });
      y += 30;
    }

    // Optional Table
    if (slide.table && slide.table.rows.length > 0) {
      autoTable(doc, {
        startY: y,
        head: [slide.table.headers],
        body: slide.table.rows.slice(0, 10),
        styles: { fontSize: 8, cellPadding: 2.2 },
        headStyles: { fillColor: [0, 45, 98], textColor: 255 },
        margin: { left: 14, right: 14 },
        theme: 'grid',
      });
      y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 6;
    }

    // Optional Bullets
    if (slide.bullets && slide.bullets.length > 0) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9.5);
      doc.setTextColor(30, 41, 59);
      for (const b of slide.bullets) {
        const lines = doc.splitTextToSize(`• ${b}`, 265);
        if (y + lines.length * 4.8 > 148) break;
        doc.text(lines, 14, y);
        y += lines.length * 4.8 + 1.8;
      }
    }

    // Optional Callout footer box
    if (slide.callout && y < 146) {
      const boxY = Math.min(138, Math.max(y + 2, 134));
      doc.setFillColor(239, 246, 255);
      doc.setDrawColor(147, 197, 253);
      doc.roundedRect(14, boxY, 269, 13, 1.5, 1.5, 'FD');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.5);
      doc.setTextColor(0, 45, 98);
      const cLines = doc.splitTextToSize(slide.callout, 260);
      doc.text(cLines.slice(0, 2), 18, boxY + 5.5);
    }

    // Slide footer
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(148, 163, 184);
    doc.text(`${meta.location} · Período ${meta.periodLabel} · Generado: ${meta.generatedAt}`, 14, 161);
  });

  doc.save(filename.endsWith('.pdf') ? filename : `${filename}.pdf`);
}

export function exportExecutivePresentationHtml(
  slides: PresentationSlide[],
  meta: {
    brandName: string;
    modeLabel: string;
    periodLabel: string;
    location: string;
    generatedAt: string;
  },
  filename: string,
) {
  const esc = (v: unknown) =>
    String(v ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');

  const slidesHtml = slides
    .map(
      (s, i) => `
      <section class="slide ${i === 0 ? 'active' : ''}" data-index="${i}">
        <header class="slide-header">
          <div>
            <h1>${esc(s.title)}</h1>
            <p>${esc(s.subtitle)}</p>
          </div>
          <div class="meta-right">
            <div>${esc(meta.brandName)} · ${esc(meta.modeLabel)}</div>
            <div>${i + 1} / ${slides.length}</div>
          </div>
        </header>
        <div class="slide-body">
          ${
            s.kpis && s.kpis.length > 0
              ? `<div class="kpi-grid">${s.kpis
                  .map(
                    (k) => `<div class="kpi-card">
                      <div class="kpi-label">${esc(k.label)}</div>
                      <div class="kpi-value">${esc(k.value)}</div>
                      ${k.note ? `<div class="kpi-note">${esc(k.note)}</div>` : ''}
                    </div>`,
                  )
                  .join('')}</div>`
              : ''
          }
          ${
            s.table && s.table.rows.length > 0
              ? `<table>
                  <thead><tr>${s.table.headers.map((h) => `<th>${esc(h)}</th>`).join('')}</tr></thead>
                  <tbody>${s.table.rows
                    .map((r) => `<tr>${r.map((c) => `<td>${esc(c)}</td>`).join('')}</tr>`)
                    .join('')}</tbody>
                </table>`
              : ''
          }
          ${
            s.bullets && s.bullets.length > 0
              ? `<ul class="bullets">${s.bullets.map((b) => `<li>${esc(b)}</li>`).join('')}</ul>`
              : ''
          }
          ${s.callout ? `<div class="callout">${esc(s.callout)}</div>` : ''}
        </div>
        <footer class="slide-footer">
          <span>${esc(meta.location)} · Período ${esc(meta.periodLabel)}</span>
          <span>Generado: ${esc(meta.generatedAt)}</span>
        </footer>
      </section>`,
    )
    .join('\n');

  const html = `<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>Presentación Ejecutiva — ${esc(meta.brandName)}</title>
<style>
  *{box-sizing:border-box;font-family:system-ui,-apple-system,sans-serif;}
  body{margin:0;background:#0f172a;color:#0f172a;display:flex;flex-direction:column;align-items:center;justify-content:center;min-height:100vh;padding:24px;}
  .deck{width:min(1120px,96vw);aspect-ratio:16/9;background:#fff;border-radius:10px;overflow:hidden;box-shadow:0 25px 50px rgba(0,0,0,.45);display:flex;flex-direction:column;}
  .slide{display:none;flex-direction:column;height:100%;width:100%;}
  .slide.active{display:flex;}
  .slide-header{background:#002D62;color:#fff;padding:18px 28px;border-bottom:4px solid #CE1126;display:flex;justify-content:space-between;align-items:center;}
  .slide-header h1{margin:0;font-size:22px;}
  .slide-header p{margin:4px 0 0;font-size:13px;color:#bfdbfe;}
  .meta-right{text-align:right;font-size:12px;color:#dbeafe;}
  .slide-body{flex:1;padding:24px 28px;overflow:auto;display:flex;flex-direction:column;gap:16px;}
  .kpi-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:12px;}
  .kpi-card{background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;padding:12px;}
  .kpi-label{font-size:11px;color:#64748b;}
  .kpi-value{font-size:20px;font-weight:700;color:#002D62;margin-top:4px;font-variant-numeric:tabular-nums;}
  .kpi-note{font-size:11px;color:#475569;margin-top:3px;}
  table{width:100%;border-collapse:collapse;font-size:12px;}
  th{background:#002D62;color:#fff;text-align:left;padding:7px 10px;}
  td{border-bottom:1px solid #e2e8f0;padding:6px 10px;}
  .bullets{margin:0;padding-left:20px;font-size:14px;line-height:1.55;color:#1e293b;}
  .bullets li{margin-bottom:6px;}
  .callout{margin-top:auto;background:#eff6ff;border:1px solid #93c5fd;border-radius:6px;padding:10px 14px;font-size:12.5px;color:#002D62;font-weight:600;}
  .slide-footer{padding:8px 28px;border-top:1px solid #e2e8f0;font-size:11px;color:#64748b;display:flex;justify-content:space-between;}
  .controls{margin-top:14px;display:flex;gap:12px;align-items:center;color:#fff;font-size:13px;}
  .controls button{background:#002D62;color:#fff;border:1px solid rgba(255,255,255,.25);padding:8px 16px;border-radius:6px;cursor:pointer;font-weight:600;}
  .controls button:hover{background:#1e40af;}
  @media print{body{background:#fff;padding:0;}.controls{display:none;}.deck{box-shadow:none;width:100%;height:auto;}.slide{display:flex !important;page-break-after:always;height:100vh;}}
</style>
</head>
<body>
  <div class="deck">${slidesHtml}</div>
  <div class="controls">
    <button onclick="go(-1)">← Anterior</button>
    <span id="counter">1 / ${slides.length}</span>
    <button onclick="go(1)">Siguiente →</button>
    <button onclick="window.print()">Imprimir / Guardar PDF</button>
  </div>
<script>
  let idx = 0;
  const slides = Array.from(document.querySelectorAll('.slide'));
  const counter = document.getElementById('counter');
  function show(n){
    idx = (n + slides.length) % slides.length;
    slides.forEach((s,i)=>s.classList.toggle('active', i===idx));
    counter.textContent = (idx+1) + ' / ' + slides.length;
  }
  function go(d){ show(idx + d); }
  document.addEventListener('keydown', e => {
    if(e.key==='ArrowRight'||e.key===' ') go(1);
    if(e.key==='ArrowLeft') go(-1);
  });
</script>
</body>
</html>`;

  const blob = new Blob([html], { type: 'text/html;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename.endsWith('.html') ? filename : `${filename}.html`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function exportSupplierSheetPdf(payload: {
  supplierName: string;
  subtitle: string;
  fields: [string, string][];
  catalogRows: (string | number)[][];
  incidentsRows: (string | number)[][];
}) {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  doc.setFillColor(0, 45, 98);
  doc.rect(0, 0, 210, 24, 'F');
  doc.setFillColor(206, 17, 38);
  doc.rect(0, 24, 210, 1.5, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.text(`FICHA DE PROVEEDOR — ${payload.supplierName}`, 14, 11);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.text(payload.subtitle, 14, 18.5);

  let y = 32;
  autoTable(doc, {
    startY: y,
    head: [['Campo', 'Información Registrada']],
    body: payload.fields,
    styles: { fontSize: 8.5, cellPadding: 2.2 },
    headStyles: { fillColor: [0, 45, 98], textColor: 255 },
    margin: { left: 14, right: 14 },
  });
  y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 7;

  if (payload.catalogRows.length > 0) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.setTextColor(0, 45, 98);
    doc.text('Tarifario de Artículos y Frecuencia', 14, y);
    y += 4;
    autoTable(doc, {
      startY: y,
      head: [['Artículo', 'Unidad', 'Coste Neto (€)', 'IVA %', 'Cant./Pedido', 'Coste Mensual Est.']],
      body: payload.catalogRows,
      styles: { fontSize: 8, cellPadding: 2 },
      headStyles: { fillColor: [30, 41, 59], textColor: 255 },
      margin: { left: 14, right: 14 },
    });
    y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 7;
  }

  if (payload.incidentsRows.length > 0) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.setTextColor(206, 17, 38);
    doc.text('Historial de Incidencias', 14, y);
    y += 4;
    autoTable(doc, {
      startY: y,
      head: [['Fecha', 'Tipo', 'Descripción', 'Impacto (€)']],
      body: payload.incidentsRows,
      styles: { fontSize: 8, cellPadding: 2 },
      headStyles: { fillColor: [206, 17, 38], textColor: 255 },
      margin: { left: 14, right: 14 },
    });
  }

  doc.save(`ficha_proveedor_${payload.supplierName.toLowerCase().replace(/[^a-z0-9]+/g, '_')}.pdf`);
}

export function exportProductSheetPdf(payload: {
  productName: string;
  subtitle: string;
  fields: [string, string][];
  recipeRows: (string | number)[][];
  priceHistoryRows: (string | number)[][];
}) {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  doc.setFillColor(0, 45, 98);
  doc.rect(0, 0, 210, 24, 'F');
  doc.setFillColor(206, 17, 38);
  doc.rect(0, 24, 210, 1.5, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.text(`FICHA TÉCNICA DE ARTÍCULO — ${payload.productName}`, 14, 11);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.text(payload.subtitle, 14, 18.5);

  let y = 32;
  autoTable(doc, {
    startY: y,
    head: [['Parámetro', 'Detalle']],
    body: payload.fields,
    styles: { fontSize: 8.5, cellPadding: 2.2 },
    headStyles: { fillColor: [0, 45, 98], textColor: 255 },
    margin: { left: 14, right: 14 },
  });
  y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 7;

  if (payload.recipeRows.length > 0) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.setTextColor(0, 45, 98);
    doc.text('Escandallos donde participa', 14, y);
    y += 4;
    autoTable(doc, {
      startY: y,
      head: [['Plato en Carta', 'Cant. Neta', 'Rendimiento %', 'Coste Línea (€)']],
      body: payload.recipeRows,
      styles: { fontSize: 8, cellPadding: 2 },
      headStyles: { fillColor: [30, 41, 59], textColor: 255 },
      margin: { left: 14, right: 14 },
    });
    y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 7;
  }

  if (payload.priceHistoryRows.length > 0) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.setTextColor(0, 45, 98);
    doc.text('Histórico de Precios de Compra', 14, y);
    y += 4;
    autoTable(doc, {
      startY: y,
      head: [['Fecha', 'Proveedor', 'Factura', 'Cantidad', 'Precio Neto (€)']],
      body: payload.priceHistoryRows,
      styles: { fontSize: 8, cellPadding: 2 },
      headStyles: { fillColor: [0, 45, 98], textColor: 255 },
      margin: { left: 14, right: 14 },
    });
  }

  doc.save(`ficha_articulo_${payload.productName.toLowerCase().replace(/[^a-z0-9]+/g, '_')}.pdf`);
}

export interface ProcessDiagramPdfItem {
  name: string;
  category: string;
  portionSize: string;
  sellingPriceText: string;
  recipeCostText: string;
  steps: {
    order: number;
    title: string;
    station: string;
    durationMinutes: number | null;
    responsible: string;
    instructions: string;
    qualityControl: string;
  }[];
}

export function exportProcessDiagramsToPdf(
  items: ProcessDiagramPdfItem[],
  filename = 'guay_mimai_diagramas_procesos.pdf',
) {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });

  doc.setFillColor(0, 45, 98);
  doc.rect(0, 0, 210, 24, 'F');
  doc.setFillColor(206, 17, 38);
  doc.rect(0, 24, 210, 1.5, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFontSize(14);
  doc.setFont('helvetica', 'bold');
  doc.text('GUAY MIMAI · Manual de Procesos de Elaboración (SOP)', 14, 11);
  doc.setFontSize(9);
  doc.setFont('helvetica', 'normal');
  doc.text(`Generado: ${new Date().toISOString().slice(0, 10)} · ${items.length} artículos incluidos`, 14, 18);

  let y = 33;

  items.forEach((item, idx) => {
    if (y > 240 && idx > 0) {
      doc.addPage();
      y = 18;
    }

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(0, 45, 98);
    doc.text(`Diagrama de procesos para: ${item.name} (${item.category})`, 14, y);
    y += 4.5;

    const totalMin = item.steps.reduce((s, st) => s + (st.durationMinutes || 0), 0);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(71, 85, 105);
    doc.text(
      `Ración: ${item.portionSize || '1 ud'} · PVP: ${item.sellingPriceText} · Coste: ${item.recipeCostText} · ${item.steps.length} pasos · Tiempo total: ${totalMin} min`,
      14,
      y,
    );
    y += 4;

    if (item.steps.length === 0) {
      doc.setFont('helvetica', 'italic');
      doc.setFontSize(8.5);
      doc.setTextColor(148, 163, 184);
      doc.text('Sin pasos de elaboración registrados todavía.', 14, y + 2);
      y += 9;
    } else {
      autoTable(doc, {
        startY: y,
        head: [['Paso', 'Estación', 'Acción / Proceso', 'Min', 'Responsable', 'Control / Detalle']],
        body: item.steps.map((st) => [
          `Paso ${String(st.order).padStart(2, '0')}`,
          st.station || '—',
          st.title,
          st.durationMinutes !== null ? `${st.durationMinutes} m` : '—',
          st.responsible || '—',
          [st.instructions, st.qualityControl ? `Control: ${st.qualityControl}` : '']
            .filter(Boolean)
            .join(' | ') || '—',
        ]),
        styles: { fontSize: 8, cellPadding: 2 },
        headStyles: { fillColor: [0, 45, 98], textColor: 255 },
        margin: { left: 14, right: 14 },
      });
      y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 8;
    }
  });

  doc.save(filename);
}


