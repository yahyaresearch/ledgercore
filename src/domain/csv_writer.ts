import { sanitizeCsvCell } from '../adapters/validation.ts';

/**
 * Builds an RFC-4180 CSV string with formula-injection protection and optional UTF-8 BOM for Excel.
 */
export function buildCsvDocument(
  headers: string[],
  rows: unknown[][],
  options: { includeBom?: boolean } = {},
): string {
  const lines = [headers.map(sanitizeCsvCell).join(',')];
  for (const row of rows) {
    lines.push(row.map(sanitizeCsvCell).join(','));
  }
  const csv = lines.join('\r\n');
  return options.includeBom ? `\uFEFF${csv}` : csv;
}

