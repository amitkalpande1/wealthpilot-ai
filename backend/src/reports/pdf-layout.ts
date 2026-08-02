/**
 * Shared pdfkit layout helpers for WealthPilot AI reports:
 * header band, section headings, key-value rows and a plain table renderer.
 */

export const PAGE_MARGIN = 40;

const COLORS = {
  band: '#0f2a4a',
  bandText: '#ffffff',
  bandMuted: '#c7d4e4',
  heading: '#1d4ed8',
  text: '#1f2937',
  muted: '#6b7280',
  hairline: '#d1d5db',
  headerRule: '#9ca3af',
};

export function formatMoney(value: number): string {
  const sign = value < 0 ? '-' : '';
  return `${sign}Rs ${Math.abs(Math.round(value)).toLocaleString('en-IN')}`;
}

export function formatPct(value: number, digits = 1): string {
  return `${(Number.isFinite(value) ? value : 0).toFixed(digits)}%`;
}

export function formatDate(d?: Date | null): string {
  if (!d) return '-';
  return new Date(d).toISOString().slice(0, 10);
}

export interface TableColumn {
  label: string;
  x: number;
  width: number;
  align?: 'left' | 'right' | 'center';
}

export class PdfLayout {
  constructor(private doc: PDFKit.PDFDocument) {}

  private get rightEdge(): number {
    return this.doc.page.width - PAGE_MARGIN;
  }

  private get bottomEdge(): number {
    return this.doc.page.height - PAGE_MARGIN - 10;
  }

  /** Adds a page when fewer than `height` points remain. */
  ensureSpace(height: number) {
    if (this.doc.y + height > this.bottomEdge) {
      this.doc.addPage();
      this.doc.y = PAGE_MARGIN + 10;
    }
  }

  /** Top header band: brand, report title, generated date and owner. */
  header(reportTitle: string, ownerName: string) {
    const doc = this.doc;
    doc.rect(0, 0, doc.page.width, 92).fill(COLORS.band);
    doc.fillColor(COLORS.bandText).font('Helvetica-Bold').fontSize(20).text('WealthPilot AI', PAGE_MARGIN, 20);
    doc.font('Helvetica').fontSize(13).fillColor(COLORS.bandText).text(reportTitle, PAGE_MARGIN, 46);
    doc
      .fontSize(9)
      .fillColor(COLORS.bandMuted)
      .text(`Generated on ${new Date().toISOString().slice(0, 10)}   |   ${ownerName}`, PAGE_MARGIN, 68);
    doc.fillColor(COLORS.text).font('Helvetica').fontSize(10);
    doc.x = PAGE_MARGIN;
    doc.y = 112;
  }

  sectionHeading(text: string) {
    this.ensureSpace(48);
    this.doc.moveDown(0.6);
    this.doc.font('Helvetica-Bold').fontSize(12).fillColor(COLORS.heading).text(text, PAGE_MARGIN);
    const y = this.doc.y + 2;
    this.doc.lineWidth(0.5).strokeColor(COLORS.hairline).moveTo(PAGE_MARGIN, y).lineTo(this.rightEdge, y).stroke();
    this.doc.y = y + 8;
    this.doc.font('Helvetica').fontSize(10).fillColor(COLORS.text);
  }

  /** Simple two-column key-value rows. */
  keyValue(rows: Array<[string, string]>) {
    for (const [key, value] of rows) {
      this.ensureSpace(18);
      const y = this.doc.y;
      this.doc.font('Helvetica').fontSize(10).fillColor(COLORS.muted).text(key, PAGE_MARGIN, y, { width: 230 });
      this.doc.font('Helvetica-Bold').fontSize(10).fillColor(COLORS.text).text(value, 280, y, { width: 275 });
      this.doc.y = y + 16;
    }
    this.doc.moveDown(0.2);
  }

  /** Plain table: fixed column x-positions, bold header row, hairline row separators. */
  table(columns: TableColumn[], rows: string[][]) {
    if (rows.length === 0) {
      this.noRecords();
      return;
    }
    this.ensureSpace(40);

    const renderHeaderRow = () => {
      const y = this.doc.y;
      this.doc.font('Helvetica-Bold').fontSize(9).fillColor(COLORS.text);
      for (const col of columns) {
        this.doc.text(col.label, col.x, y, { width: col.width, align: col.align ?? 'left', lineBreak: false });
      }
      const ruleY = y + 13;
      this.doc.lineWidth(0.8).strokeColor(COLORS.headerRule).moveTo(PAGE_MARGIN, ruleY).lineTo(this.rightEdge, ruleY).stroke();
      this.doc.y = ruleY + 5;
      this.doc.font('Helvetica').fontSize(9).fillColor(COLORS.text);
    };

    renderHeaderRow();
    for (const row of rows) {
      if (this.doc.y + 18 > this.bottomEdge) {
        this.doc.addPage();
        this.doc.y = PAGE_MARGIN + 10;
        renderHeaderRow();
      }
      const y = this.doc.y;
      row.forEach((cell, i) => {
        const col = columns[i];
        if (!col) return;
        this.doc.text(cell ?? '-', col.x, y, { width: col.width, align: col.align ?? 'left', lineBreak: false });
      });
      const ruleY = y + 13;
      this.doc.lineWidth(0.4).strokeColor(COLORS.hairline).moveTo(PAGE_MARGIN, ruleY).lineTo(this.rightEdge, ruleY).stroke();
      this.doc.y = ruleY + 5;
    }
    this.doc.moveDown(0.4);
    this.doc.font('Helvetica').fontSize(10);
  }

  noRecords() {
    this.ensureSpace(20);
    this.doc.font('Helvetica-Oblique').fontSize(10).fillColor(COLORS.muted).text('No records', PAGE_MARGIN);
    this.doc.font('Helvetica').fontSize(10).fillColor(COLORS.text);
    this.doc.moveDown(0.4);
  }

  note(text: string) {
    this.ensureSpace(20);
    this.doc.font('Helvetica').fontSize(9).fillColor(COLORS.muted).text(text, PAGE_MARGIN, this.doc.y, {
      width: this.rightEdge - PAGE_MARGIN,
    });
    this.doc.font('Helvetica').fontSize(10).fillColor(COLORS.text);
    this.doc.moveDown(0.3);
  }
}
