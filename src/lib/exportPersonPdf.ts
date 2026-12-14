/**
 * Draws the branded "expenses for one person" PDF. This module pulls in
 * jsPDF (~350KB), so the app only loads it when someone taps Export.
 */
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import type { PersonReportRow, PersonReportSummary } from './personReport';
import { pdfMoney, pdfSafe, reportDate } from './personReport';

const BRAND: [number, number, number] = [0, 82, 255]; // #0052FF
const BRAND_SOFT: [number, number, number] = [235, 241, 255];
const INK: [number, number, number] = [17, 24, 39];
const MUTED: [number, number, number] = [107, 114, 128];
const POSITIVE: [number, number, number] = [4, 120, 87];
const NEGATIVE: [number, number, number] = [185, 28, 28];

export interface PersonPdfInput {
  personName: string;
  groupName: string;
  currency: string;
  rows: PersonReportRow[];
  summary: PersonReportSummary;
  /** Other filters in effect, already worded, e.g. "Category: Food". */
  filterNotes: string[];
}

export async function exportPersonPdf(input: PersonPdfInput): Promise<void> {
  const { doc, fileName } = await buildPersonPdf(input);
  doc.save(fileName);
}

export async function buildPersonPdf(input: PersonPdfInput): Promise<{ doc: jsPDF; fileName: string }> {
  const { personName, groupName, currency, rows, summary, filterNotes } = input;
  const money = (minor: number) => pdfMoney(minor, currency);
  const person = pdfSafe(personName) || 'Member';
  const group = pdfSafe(groupName) || 'Group';

  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const M = 40;
  const logo = drawLogoMark();

  // Header band, repeated on every page by drawHeader().
  const drawHeader = () => {
    doc.setFillColor(...BRAND);
    doc.rect(0, 0, pageW, 64, 'F');
    if (logo) {
      doc.addImage(logo, 'PNG', M, 16, 32, 32);
    }
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(18);
    doc.text('JustSplit', M + (logo ? 42 : 0), 38);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    doc.text('Expense report', pageW - M, 38, { align: 'right' });
  };

  drawHeader();

  // Title block
  let y = 100;
  doc.setTextColor(...INK);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(20);
  doc.text(`${person}'s expenses`, M, y);
  y += 18;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(...MUTED);
  const generated = new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
  doc.text(`Group: ${group}   ·   Currency: ${currency}   ·   Generated ${generated}`, M, y);
  if (rows.length > 0) {
    y += 14;
    doc.text(`Period: ${reportDate(rows[0].date)} to ${reportDate(rows[rows.length - 1].date)}`, M, y);
  }
  if (filterNotes.length > 0) {
    y += 14;
    doc.text(pdfSafe(`Filters: ${filterNotes.join(', ')}`), M, y, { maxWidth: pageW - 2 * M });
  }

  // Summary cards
  y += 22;
  const cards: { label: string; value: string; color?: [number, number, number] }[] = [
    { label: `Paid by ${person}`, value: money(summary.paid) },
    { label: `${person}'s share`, value: money(summary.share) },
    {
      label: summary.net === 0 ? 'Net: all square' : summary.net > 0 ? `Net: owed to ${person}` : `Net: ${person} owes`,
      value: money(Math.abs(summary.net)),
      color: summary.net > 0 ? POSITIVE : summary.net < 0 ? NEGATIVE : INK,
    },
  ];
  const gap = 10;
  const cardW = (pageW - 2 * M - gap * (cards.length - 1)) / cards.length;
  const cardH = 56;
  cards.forEach((card, i) => {
    const x = M + i * (cardW + gap);
    doc.setFillColor(...BRAND_SOFT);
    doc.roundedRect(x, y, cardW, cardH, 6, 6, 'F');
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(...MUTED);
    doc.text(card.label, x + 12, y + 20, { maxWidth: cardW - 24 });
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(15);
    doc.setTextColor(...(card.color ?? INK));
    doc.text(card.value, x + 12, y + 42, { maxWidth: cardW - 24 });
  });
  y += cardH + 10;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(...MUTED);
  const counts = [
    `${summary.expenseCount} ${summary.expenseCount === 1 ? 'expense' : 'expenses'}`,
    `${summary.paymentCount} ${summary.paymentCount === 1 ? 'payment' : 'payments'}`,
  ];
  if (summary.sent) counts.push(`sent ${money(summary.sent)}`);
  if (summary.received) counts.push(`received ${money(summary.received)}`);
  doc.text(counts.join('   ·   '), M, y + 4);
  y += 18;

  autoTable(doc, {
    startY: y,
    margin: { left: M, right: M, top: 84, bottom: 50 },
    head: [['Date', 'Description', 'Category', 'Paid by', 'Total', `${person}'s share`]],
    body: rows.map((r) => [
      reportDate(r.date),
      pdfSafe(r.description) || '(no description)',
      pdfSafe(r.category),
      pdfSafe(r.paidBy),
      money(r.total),
      r.kind === 'payment' ? '-' : money(r.share),
    ]),
    foot: [['', 'Total', '', '', '', money(summary.share)]],
    showFoot: 'lastPage',
    theme: 'plain',
    styles: { font: 'helvetica', fontSize: 9, cellPadding: 6, textColor: INK, overflow: 'linebreak' },
    headStyles: { fillColor: BRAND, textColor: [255, 255, 255], fontStyle: 'bold' },
    footStyles: { fillColor: BRAND_SOFT, textColor: INK, fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    columnStyles: {
      0: { cellWidth: 70 },
      4: { halign: 'right', cellWidth: 75 },
      5: { halign: 'right', cellWidth: 85 },
    },
    didParseCell: (data) => {
      if (data.section === 'body' && rows[data.row.index]?.kind === 'payment') {
        data.cell.styles.fontStyle = 'italic';
        data.cell.styles.textColor = MUTED;
      }
      if ((data.section === 'head' || data.section === 'foot') && data.column.index >= 4) {
        data.cell.styles.halign = 'right';
      }
    },
    willDrawPage: (data) => {
      if (data.pageNumber > 1) drawHeader();
    },
  });

  // Footer on every page, once the page count is known.
  const pages = doc.getNumberOfPages();
  for (let i = 1; i <= pages; i += 1) {
    doc.setPage(i);
    doc.setDrawColor(...BRAND);
    doc.setLineWidth(1.5);
    doc.line(M, pageH - 34, pageW - M, pageH - 34);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(...MUTED);
    doc.text(`Made with JustSplit  ·  ${siteAddress()}`, M, pageH - 20);
    doc.text(`Page ${i} of ${pages}`, pageW - M, pageH - 20, { align: 'right' });
  }

  const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'export';
  return { doc, fileName: `justsplit-${slug(person)}-${slug(group)}.pdf` };
}

/**
 * The JustSplit coin (same shape as LogoMark): a white tile with the two
 * halves in brand blue, so it stands out on the blue header. Drawn on a
 * canvas at 4x for a crisp print; null where canvas is unavailable.
 */
function drawLogoMark(): string | null {
  try {
    const px = 128;
    const canvas = document.createElement('canvas');
    canvas.width = px;
    canvas.height = px;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    const k = px / 24;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.roundRect(0, 0, px, px, 6 * k);
    ctx.fill();
    // Inset the coin like the app icon does.
    ctx.translate(px * 0.225, px * 0.225);
    ctx.scale(0.55, 0.55);
    const r = 9 * k;
    const cy = 12 * k;
    const half = (x: number, from: number, to: number, anticlockwise: boolean, alpha: number) => {
      ctx.globalAlpha = alpha;
      ctx.fillStyle = 'rgb(0, 82, 255)';
      ctx.beginPath();
      ctx.moveTo(x, cy - Math.sqrt(r * r - (x - 12 * k) ** 2));
      ctx.arc(12 * k, cy, r, from, to, anticlockwise);
      ctx.closePath();
      ctx.fill();
    };
    const off = Math.asin(1 / 9);
    half(11 * k, -Math.PI / 2 - off, Math.PI / 2 + off, true, 1);
    half(13 * k, -Math.PI / 2 + off, Math.PI / 2 - off, false, 0.45);
    return canvas.toDataURL('image/png');
  } catch {
    return null;
  }
}

/** Where the app lives, e.g. "example.com/justsplit", for the footer. */
function siteAddress(): string {
  return `${window.location.host}${import.meta.env.BASE_URL}`.replace(/\/$/, '');
}
