export type PdfPaperSize = 'A4' | '80mm';

/**
 * Minimal dependency-free PDF 1.4 writer supporting A4 and 80mm thermal roll pages,
 * Helvetica & Courier built-in fonts, multi-page wrapping, and safe Rupee fallback.
 */
export class MinimalPdfWriter {
  private readonly pageWidthPt: number;
  private readonly pageHeightPt: number;
  private readonly pages: string[][] = [[]];
  private cursorY: number;
  private readonly marginPt: number;

  constructor(paperSize: PdfPaperSize = 'A4', customHeightPt?: number) {
    if (paperSize === '80mm') {
      // 80mm = ~226.77pt
      this.pageWidthPt = 227;
      this.pageHeightPt = customHeightPt ?? 600;
      this.marginPt = 10;
    } else {
      this.pageWidthPt = 595;
      this.pageHeightPt = 842;
      this.marginPt = 40;
    }
    this.cursorY = this.pageHeightPt - this.marginPt;
  }

  private sanitizePdfText(text: string): string {
    // Type1 Helvetica/Courier cannot encode U+20B9 (₹); fall back to "Rs."
    const normalized = text.replace(/\u20B9/g, 'Rs.').replace(/[^\x20-\x7E]/g, '?');
    return normalized.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
  }

  private ensureSpace(neededPt: number): void {
    if (this.cursorY - neededPt < this.marginPt) {
      this.pages.push([]);
      this.cursorY = this.pageHeightPt - this.marginPt;
    }
  }

  public addHeading(text: string, size: number = 14): void {
    this.ensureSpace(size + 8);
    const safe = this.sanitizePdfText(text);
    this.pages[this.pages.length - 1].push(
      `BT /F1 ${size} Tf ${this.marginPt} ${this.cursorY} Td (${safe}) Tj ET`,
    );
    this.cursorY -= size + 6;
  }

  public addText(text: string, size: number = 10, mono: boolean = false): void {
    const font = mono ? '/F2' : '/F1';
    const maxChars = Math.max(20, Math.floor((this.pageWidthPt - this.marginPt * 2) / (size * 0.52)));
    const words = text.split(/\s+/);
    let line = '';
    for (const w of words) {
      if ((line + ' ' + w).trim().length > maxChars) {
        this.emitLine(line.trim(), size, font);
        line = w;
      } else {
        line = (line + ' ' + w).trim();
      }
    }
    if (line) {
      this.emitLine(line, size, font);
    }
  }

  private emitLine(line: string, size: number, font: string): void {
    this.ensureSpace(size + 4);
    const safe = this.sanitizePdfText(line);
    this.pages[this.pages.length - 1].push(
      `BT ${font} ${size} Tf ${this.marginPt} ${this.cursorY} Td (${safe}) Tj ET`,
    );
    this.cursorY -= size + 4;
  }

  public addHorizontalRule(): void {
    this.ensureSpace(10);
    const y = this.cursorY;
    this.pages[this.pages.length - 1].push(
      `0.5 w ${this.marginPt} ${y} m ${this.pageWidthPt - this.marginPt} ${y} l S`,
    );
    this.cursorY -= 8;
  }

  public addTable(headers: string[], rows: string[][]): void {
    this.addText(headers.join(' | '), 9, true);
    this.addHorizontalRule();
    for (const row of rows) {
      this.addText(row.join(' | '), 9, true);
    }
  }

  public build(): Buffer {
    const objects: string[] = [];
    const addObj = (body: string): number => {
      objects.push(body);
      return objects.length;
    };

    const font1Id = addObj('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
    const font2Id = addObj('<< /Type /Font /Subtype /Type1 /BaseFont /Courier >>');

    const pageIds: number[] = [];
    const totalPages = this.pages.length;

    for (let i = 0; i < totalPages; i += 1) {
      const footer = `BT /F1 8 Tf ${this.marginPt} 18 Td (Page ${i + 1} of ${totalPages}) Tj ET`;
      const stream = [...this.pages[i], footer].join('\n');
      const contentId = addObj(`<< /Length ${Buffer.byteLength(stream, 'utf8')} >>\nstream\n${stream}\nendstream`);
      const pageId = addObj(
        `<< /Type /Page /Parent PAGES_REF /MediaBox [0 0 ${this.pageWidthPt} ${this.pageHeightPt}] /Resources << /Font << /F1 ${font1Id} 0 R /F2 ${font2Id} 0 R >> >> /Contents ${contentId} 0 R >>`,
      );
      pageIds.push(pageId);
    }

    const pagesId = addObj(
      `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pageIds.length} >>`,
    );
    const catalogId = addObj(`<< /Type /Catalog /Pages ${pagesId} 0 R >>`);

    const resolvedObjects = objects.map((o) => o.replace('PAGES_REF', `${pagesId} 0 R`));
    let pdf = '%PDF-1.4\n';
    const offsets: number[] = [0];

    for (let i = 0; i < resolvedObjects.length; i += 1) {
      offsets.push(Buffer.byteLength(pdf, 'utf8'));
      pdf += `${i + 1} 0 obj\n${resolvedObjects[i]}\nendobj\n`;
    }

    const xrefOffset = Buffer.byteLength(pdf, 'utf8');
    pdf += `xref\n0 ${resolvedObjects.length + 1}\n0000000000 65535 f \n`;
    for (let i = 1; i < offsets.length; i += 1) {
      pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
    }
    pdf += `trailer\n<< /Size ${resolvedObjects.length + 1} /Root ${catalogId} 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;

    return Buffer.from(pdf, 'utf8');
  }
}

