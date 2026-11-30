export type DateOrderPreference = 'AUTO' | 'MDY' | 'DMY';
export type TargetCsvFormat = 'qbo_3col' | 'qbo_4col' | 'xero';
export type OfxExportFormat = 'excel_csv' | TargetCsvFormat;

export interface ParsedCsvRowWithLine {
  lineNumber: number;
  cells: string[];
}

export interface CsvIssue {
  rowNumber: number;
  severity: 'error' | 'warning' | 'fixed';
  code:
    | 'SUMMARY_SKIPPED'
    | 'DATE_NORMALIZED'
    | 'AMOUNT_NORMALIZED'
    | 'WHITESPACE_CLEANED'
    | 'SIGN_FLIPPED'
    | 'MISSING_DATE'
    | 'INVALID_DATE'
    | 'INVALID_AMOUNT'
    | 'MISSING_DESCRIPTION';
  message: string;
}

export interface CleanedCsvTransaction {
  rowNumber: number;
  date: string;
  description: string;
  payee: string;
  reference: string;
  amountCents: number;
  creditCents: number;
  debitCents: number;
}

export interface CsvCheckResult {
  headersDetected: {
    dateCol: number;
    descriptionCol: number;
    payeeCol: number;
    referenceCol: number;
    amountCol: number;
    creditCol: number;
    debitCol: number;
  };
  summary: {
    totalDataRows: number;
    validTransactionCount: number;
    fixedCount: number;
    warningCount: number;
    errorCount: number;
    skippedSummaryCount: number;
    totalCreditsCents: number;
    totalDebitsCents: number;
    netCents: number;
  };
  issues: CsvIssue[];
  rows: CleanedCsvTransaction[];
  fixedCsv: string;
}

export interface OfxTransaction {
  date: string;
  type: string;
  amountCents: number;
  name: string;
  memo: string;
  fitId: string;
  checkNum: string;
}

export interface ParsedOfxStatement {
  institution: string;
  accountType: string;
  accountIdMasked: string;
  currency: string;
  startDate: string;
  endDate: string;
  ledgerBalanceCents: number | null;
  availableBalanceCents: number | null;
  totalCreditsCents: number;
  totalDebitsCents: number;
  netCents: number;
  transactions: OfxTransaction[];
}

export interface ReconcileRow {
  rowNumber: number;
  date: string;
  description: string;
  amountCents: number;
  balanceCents: number | null;
}

export interface RunningBalanceBreak {
  rowNumber: number;
  date: string;
  description: string;
  expectedCents: number;
  actualCents: number;
  deltaCents: number;
}

export interface DuplicateGroup {
  date: string;
  amountCents: number;
  description: string;
  rowNumbers: number[];
  excessCents: number;
  resolvesDiscrepancy: boolean;
}

export interface ReconcileSuspect {
  rowNumber: number;
  date: string;
  description: string;
  amountCents: number;
  kind: 'sign_flip' | 'exact_difference';
  reason: string;
}

export interface ReconcileResult {
  openingCents: number;
  closingCents: number;
  calculatedClosingCents: number;
  discrepancyCents: number;
  isBalanced: boolean;
  totalCreditsCents: number;
  totalDebitsCents: number;
  transactionCount: number;
  hasBalanceColumn: boolean;
  runningBalanceBreaks: RunningBalanceBreak[];
  duplicateGroups: DuplicateGroup[];
  suspects: ReconcileSuspect[];
  rows: ReconcileRow[];
  parseErrors: string[];
}

const MONTH_MAP: Record<string, number> = {
  jan: 1,
  january: 1,
  feb: 2,
  february: 2,
  mar: 3,
  march: 3,
  apr: 4,
  april: 4,
  may: 5,
  jun: 6,
  june: 6,
  jul: 7,
  july: 7,
  aug: 8,
  august: 8,
  sep: 9,
  sept: 9,
  september: 9,
  oct: 10,
  october: 10,
  nov: 11,
  november: 11,
  dec: 12,
  december: 12,
};

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function isValidCalendarDate(year: number, month: number, day: number): boolean {
  if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) return false;
  if (year < 1900 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) return false;
  const d = new Date(Date.UTC(year, month - 1, day));
  return (
    d.getUTCFullYear() === year &&
    d.getUTCMonth() === month - 1 &&
    d.getUTCDate() === day
  );
}

function expandTwoDigitYear(yy: number): number {
  return yy >= 70 ? 1900 + yy : 2000 + yy;
}

function formatCalendarDate(
  year: number,
  month: number,
  day: number,
  outputFormat: 'MM/DD/YYYY' | 'DD/MM/YYYY' | 'YYYY-MM-DD'
): string {
  if (outputFormat === 'YYYY-MM-DD') {
    return `${year}-${pad2(month)}-${pad2(day)}`;
  }
  if (outputFormat === 'DD/MM/YYYY') {
    return `${pad2(day)}/${pad2(month)}/${year}`;
  }
  return `${pad2(month)}/${pad2(day)}/${year}`;
}

export function normalizeDateString(
  raw: string,
  preferredOrder: DateOrderPreference = 'AUTO',
  outputFormat: 'MM/DD/YYYY' | 'DD/MM/YYYY' | 'YYYY-MM-DD' = 'MM/DD/YYYY'
): { normalized: string | null; changed: boolean } {
  const trimmed = raw.trim().replace(/\s+/g, ' ');
  if (!trimmed) return { normalized: null, changed: false };

  // Strip trailing time like "2025-11-04T00:00:00Z" or "11/04/2025 14:22"
  const datePart = trimmed.replace(/[T\s]+\d{1,2}:\d{2}(?::\d{2})?(?:\.\d+)?(?:Z|[+-]\d{2}:?\d{2})?$/i, '').trim();

  // Compact YYYYMMDD
  const yyyymmdd = /^(\d{4})(\d{2})(\d{2})$/.exec(datePart);
  if (yyyymmdd) {
    const y = Number(yyyymmdd[1]);
    const m = Number(yyyymmdd[2]);
    const d = Number(yyyymmdd[3]);
    if (isValidCalendarDate(y, m, d)) {
      const normalized = formatCalendarDate(y, m, d, outputFormat);
      return { normalized, changed: normalized !== raw.trim() };
    }
  }

  // ISO YYYY-MM-DD or YYYY/MM/DD
  const iso = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/.exec(datePart);
  if (iso) {
    const y = Number(iso[1]);
    const m = Number(iso[2]);
    const d = Number(iso[3]);
    if (isValidCalendarDate(y, m, d)) {
      const normalized = formatCalendarDate(y, m, d, outputFormat);
      return { normalized, changed: normalized !== raw.trim() };
    }
    return { normalized: null, changed: false };
  }

  // DD Mon YYYY or DD-Mon-YYYY
  const dmyText = /^(\d{1,2})[\s,-]+([A-Za-z]{3,9})[\s,-]+(\d{2,4})$/.exec(datePart);
  if (dmyText) {
    const d = Number(dmyText[1]);
    const m = MONTH_MAP[dmyText[2].toLowerCase()];
    const rawY = Number(dmyText[3]);
    const y = dmyText[3].length === 2 ? expandTwoDigitYear(rawY) : rawY;
    if (m && isValidCalendarDate(y, m, d)) {
      const normalized = formatCalendarDate(y, m, d, outputFormat);
      return { normalized, changed: normalized !== raw.trim() };
    }
  }

  // Mon DD, YYYY
  const mdyText = /^([A-Za-z]{3,9})[\s,-]+(\d{1,2})(?:st|nd|rd|th)?[\s,-]+(\d{2,4})$/.exec(datePart);
  if (mdyText) {
    const m = MONTH_MAP[mdyText[1].toLowerCase()];
    const d = Number(mdyText[2]);
    const rawY = Number(mdyText[3]);
    const y = mdyText[3].length === 2 ? expandTwoDigitYear(rawY) : rawY;
    if (m && isValidCalendarDate(y, m, d)) {
      const normalized = formatCalendarDate(y, m, d, outputFormat);
      return { normalized, changed: normalized !== raw.trim() };
    }
  }

  // Numeric A/B/Y or A-B-Y or A.B.Y
  const numeric = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})$/.exec(datePart);
  if (numeric) {
    const a = Number(numeric[1]);
    const b = Number(numeric[2]);
    const rawY = Number(numeric[3]);
    const y = numeric[3].length === 2 ? expandTwoDigitYear(rawY) : rawY;

    let month: number;
    let day: number;
    if (a > 12 && b <= 12) {
      day = a;
      month = b;
    } else if (b > 12 && a <= 12) {
      month = a;
      day = b;
    } else if (preferredOrder === 'DMY') {
      day = a;
      month = b;
    } else {
      month = a;
      day = b;
    }

    if (isValidCalendarDate(y, month, day)) {
      const normalized = formatCalendarDate(y, month, day, outputFormat);
      return { normalized, changed: normalized !== raw.trim() };
    }
  }

  return { normalized: null, changed: false };
}

export function inferDateOrderPreference(samples: string[]): DateOrderPreference {
  for (const s of samples) {
    const numeric = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})$/.exec(s.trim());
    if (!numeric) continue;
    const a = Number(numeric[1]);
    const b = Number(numeric[2]);
    if (a > 12 && b <= 12) return 'DMY';
    if (b > 12 && a <= 12) return 'MDY';
  }
  return 'MDY';
}

export function parseAmountToCents(raw: string): number | null {
  let str = raw.trim();
  if (!str) return null;

  let sign = 1;

  // Parentheses indicate negative accounting values, e.g. ($1,234.50)
  if (/^\(.*\)$/.test(str)) {
    sign = -1;
    str = str.slice(1, -1).trim();
  }

  // Trailing DR / CR indicators
  if (/\bDR\.?$/i.test(str)) {
    sign = -1;
    str = str.replace(/\bDR\.?$/i, '').trim();
  } else if (/\bCR\.?$/i.test(str)) {
    str = str.replace(/\bCR\.?$/i, '').trim();
  }

  // Trailing minus sign (e.g. "45.20-")
  if (str.endsWith('-')) {
    sign = -1;
    str = str.slice(0, -1).trim();
  }

  // Leading sign
  if (str.startsWith('-')) {
    sign = -1;
    str = str.slice(1).trim();
  } else if (str.startsWith('+')) {
    str = str.slice(1).trim();
  }

  // Strip currency symbols and whitespace
  str = str.replace(/[$£€¥₹AUDUSDEURGBPCAD\s]/gi, '');
  if (!str) return null;

  // Normalize European vs US decimal/thousands separators
  const hasComma = str.includes(',');
  const hasDot = str.includes('.');
  if (hasComma && hasDot) {
    if (str.lastIndexOf(',') > str.lastIndexOf('.')) {
      // European: 1.234,56
      str = str.replace(/\./g, '').replace(',', '.');
    } else {
      // US/UK: 1,234.56
      str = str.replace(/,/g, '');
    }
  } else if (hasComma && !hasDot) {
    const parts = str.split(',');
    const last = parts[parts.length - 1] ?? '';
    if (parts.length === 2 && last.length <= 2) {
      str = `${parts[0]}.${last}`;
    } else {
      str = str.replace(/,/g, '');
    }
  }

  if (!/^\d+(?:\.\d+)?$/.test(str)) {
    return null;
  }

  const num = Number(str);
  if (!Number.isFinite(num)) return null;
  const cents = Math.round(num * 100) * sign;
  return Object.is(cents, -0) ? 0 : cents;
}

export function formatCents(cents: number): string {
  const abs = Math.abs(cents);
  const dollars = Math.floor(abs / 100);
  const rem = String(abs % 100).padStart(2, '0');
  return `${cents < 0 ? '-' : ''}${dollars}.${rem}`;
}

export function parseCsvRowsWithLines(text: string): ParsedCsvRowWithLine[] {
  const clean = text.replace(/^\uFEFF/, '');
  const rows: ParsedCsvRowWithLine[] = [];
  let currentRow: string[] = [];
  let currentField = '';
  let inQuotes = false;
  let lineNumber = 1;
  let rowStartLine = 1;

  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    if (inQuotes) {
      if (ch === '"') {
        if (clean[i + 1] === '"') {
          currentField += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        if (ch === '\n') lineNumber++;
        currentField += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      currentRow.push(currentField);
      currentField = '';
    } else if (ch === '\r' || ch === '\n') {
      if (ch === '\r' && clean[i + 1] === '\n') {
        i++;
      }
      currentRow.push(currentField);
      if (currentRow.some((cell) => cell.trim() !== '')) {
        rows.push({ lineNumber: rowStartLine, cells: currentRow });
      }
      currentRow = [];
      currentField = '';
      lineNumber++;
      rowStartLine = lineNumber;
    } else {
      currentField += ch;
    }
  }

  if (currentField.length > 0 || currentRow.length > 0) {
    currentRow.push(currentField);
    if (currentRow.some((cell) => cell.trim() !== '')) {
      rows.push({ lineNumber: rowStartLine, cells: currentRow });
    }
  }

  return rows;
}

export function parseCsvRows(text: string): string[][] {
  return parseCsvRowsWithLines(text).map((r) => r.cells);
}

function escapeCsvCell(value: string): string {
  const isNumeric = /^-?\d+(?:\.\d+)?$/.test(value);
  const safe = !isNumeric && /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  if (/[",\n\r]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export function serializeCsv(
  headers: string[],
  rows: string[][],
  withBom = true
): string {
  const lines = [
    headers.map(escapeCsvCell).join(','),
    ...rows.map((row) => row.map(escapeCsvCell).join(',')),
  ];
  return `${withBom ? '\uFEFF' : ''}${lines.join('\r\n')}`;
}

function findColumnIndex(headers: string[], patterns: RegExp[]): number {
  for (const pattern of patterns) {
    const idx = headers.findIndex((h) => pattern.test(h));
    if (idx !== -1) return idx;
  }
  return -1;
}

function detectCsvColumns(headers: string[]) {
  const normalizedHeaders = headers.map((h) => h.trim().toLowerCase());
  return {
    dateCol: findColumnIndex(normalizedHeaders, [
      /^date$/,
      /post(ed|ing)?\s*date/,
      /trans(action)?\s*date/,
      /date/,
    ]),
    descriptionCol: findColumnIndex(normalizedHeaders, [
      /^description$/,
      /desc/,
      /memo/,
      /narrative/,
      /details/,
      /merchant/,
      /name/,
    ]),
    payeeCol: findColumnIndex(normalizedHeaders, [/^payee$/, /merchant/, /vendor/, /name/]),
    referenceCol: findColumnIndex(normalizedHeaders, [
      /^reference$/,
      /^ref/,
      /check/,
      /fitid/,
      /trans(action)?\s*id/,
    ]),
    amountCol: findColumnIndex(normalizedHeaders, [/^amount$/, /net\s*amount/, /amt/, /value/]),
    creditCol: findColumnIndex(normalizedHeaders, [
      /^credit$/,
      /credits/,
      /deposit/,
      /money\s*in/,
      /paid\s*in/,
    ]),
    debitCol: findColumnIndex(normalizedHeaders, [
      /^debit$/,
      /debits/,
      /withdrawal/,
      /spent/,
      /money\s*out/,
      /paid\s*out/,
    ]),
    balanceCol: findColumnIndex(normalizedHeaders, [/running\s*balance/, /^balance$/, /ending\s*bal/]),
  };
}

function isSummaryLikeText(text: string): boolean {
  const s = text.trim().toLowerCase();
  if (!s) return false;
  return /^(opening|beginning|starting|ending|closing)\s+balance\b|^(subtotal|total\s+(debits|credits|deposits|withdrawals)|balance\s+forward|brought\s+forward)\b/.test(
    s
  );
}

function cleanTextField(value: string): { cleaned: string; changed: boolean } {
  const cleaned = value.replace(/[\r\n]+/g, ' ').replace(/\s{2,}/g, ' ').trim();
  return { cleaned, changed: cleaned !== value.trim() || /[\r\n]/.test(value) };
}

export function exportTransactionsToCsv(
  rows: Array<{
    date: string;
    description: string;
    payee?: string;
    reference?: string;
    amountCents: number;
    creditCents?: number;
    debitCents?: number;
  }>,
  format: OfxExportFormat
): string {
  if (format === 'qbo_3col') {
    return serializeCsv(
      ['Date', 'Description', 'Amount'],
      rows.map((r) => [r.date, r.description, formatCents(r.amountCents)])
    );
  }
  if (format === 'qbo_4col') {
    return serializeCsv(
      ['Date', 'Description', 'Credit', 'Debit'],
      rows.map((r) => {
        const credit = r.creditCents ?? (r.amountCents > 0 ? r.amountCents : 0);
        const debit = r.debitCents ?? (r.amountCents < 0 ? Math.abs(r.amountCents) : 0);
        return [
          r.date,
          r.description,
          credit > 0 ? formatCents(credit) : '',
          debit > 0 ? formatCents(debit) : '',
        ];
      })
    );
  }
  if (format === 'xero') {
    return serializeCsv(
      ['Date', 'Amount', 'Payee', 'Description', 'Reference'],
      rows.map((r) => [
        r.date,
        formatCents(r.amountCents),
        r.payee || r.description,
        r.description,
        r.reference || '',
      ])
    );
  }
  return serializeCsv(
    ['Date', 'Payee', 'Description', 'Reference', 'Amount', 'Credit', 'Debit'],
    rows.map((r) => {
      const credit = r.creditCents ?? (r.amountCents > 0 ? r.amountCents : 0);
      const debit = r.debitCents ?? (r.amountCents < 0 ? Math.abs(r.amountCents) : 0);
      return [
        r.date,
        r.payee || r.description,
        r.description,
        r.reference || '',
        formatCents(r.amountCents),
        credit > 0 ? formatCents(credit) : '',
        debit > 0 ? formatCents(debit) : '',
      ];
    })
  );
}

export function inspectAndFixAccountingCsv(
  csvText: string,
  options: {
    targetFormat: TargetCsvFormat;
    inputDateOrder?: DateOrderPreference;
    flipSigns?: boolean;
  }
): CsvCheckResult {
  const parsed = parseCsvRowsWithLines(csvText);
  if (parsed.length < 2) {
    return {
      headersDetected: {
        dateCol: -1,
        descriptionCol: -1,
        payeeCol: -1,
        referenceCol: -1,
        amountCol: -1,
        creditCol: -1,
        debitCol: -1,
      },
      summary: {
        totalDataRows: 0,
        validTransactionCount: 0,
        fixedCount: 0,
        warningCount: 0,
        errorCount: parsed.length === 0 ? 0 : 1,
        skippedSummaryCount: 0,
        totalCreditsCents: 0,
        totalDebitsCents: 0,
        netCents: 0,
      },
      issues:
        parsed.length === 0
          ? []
          : [
              {
                rowNumber: 1,
                severity: 'error',
                code: 'INVALID_AMOUNT',
                message: 'CSV needs a header row plus at least one transaction row.',
              },
            ],
      rows: [],
      fixedCsv: '',
    };
  }

  const headerRow = parsed[0].cells;
  const cols = detectCsvColumns(headerRow);
  const dataRows = parsed.slice(1);
  const rawDateSamples =
    cols.dateCol >= 0 ? dataRows.map((r) => r.cells[cols.dateCol] || '') : [];
  const effectiveOrder =
    options.inputDateOrder && options.inputDateOrder !== 'AUTO'
      ? options.inputDateOrder
      : inferDateOrderPreference(rawDateSamples);
  const outputDateFormat = options.targetFormat === 'xero' ? 'DD/MM/YYYY' : 'MM/DD/YYYY';

  const issues: CsvIssue[] = [];
  const cleanedRows: CleanedCsvTransaction[] = [];
  let fixedCount = 0;
  let warningCount = 0;
  let errorCount = 0;
  let skippedSummaryCount = 0;

  for (const row of dataRows) {
    const rawDate = cols.dateCol >= 0 ? (row.cells[cols.dateCol] ?? '') : '';
    const rawDesc =
      cols.descriptionCol >= 0
        ? (row.cells[cols.descriptionCol] ?? '')
        : cols.payeeCol >= 0
          ? (row.cells[cols.payeeCol] ?? '')
          : '';
    const rawPayee = cols.payeeCol >= 0 ? (row.cells[cols.payeeCol] ?? '') : '';
    const rawRef = cols.referenceCol >= 0 ? (row.cells[cols.referenceCol] ?? '') : '';

    if (isSummaryLikeText(rawDesc) || isSummaryLikeText(rawDate)) {
      skippedSummaryCount++;
      warningCount++;
      issues.push({
        rowNumber: row.lineNumber,
        severity: 'warning',
        code: 'SUMMARY_SKIPPED',
        message: `Removed non-transaction summary line ("${(rawDesc || rawDate).trim()}").`,
      });
      continue;
    }

    if (!rawDate.trim()) {
      errorCount++;
      issues.push({
        rowNumber: row.lineNumber,
        severity: 'error',
        code: 'MISSING_DATE',
        message: 'Row is missing a transaction date.',
      });
      continue;
    }

    const { normalized: normalizedDate, changed: dateChanged } = normalizeDateString(
      rawDate,
      effectiveOrder,
      outputDateFormat
    );
    if (!normalizedDate) {
      errorCount++;
      issues.push({
        rowNumber: row.lineNumber,
        severity: 'error',
        code: 'INVALID_DATE',
        message: `Unrecognized date "${rawDate.trim()}".`,
      });
      continue;
    }
    if (dateChanged) {
      fixedCount++;
      issues.push({
        rowNumber: row.lineNumber,
        severity: 'fixed',
        code: 'DATE_NORMALIZED',
        message: `Converted date "${rawDate.trim()}" to ${normalizedDate}.`,
      });
    }

    let amountCents: number | null = null;
    let rawAmountPreview = '';
    if (cols.amountCol >= 0 && (row.cells[cols.amountCol] ?? '').trim() !== '') {
      rawAmountPreview = row.cells[cols.amountCol];
      amountCents = parseAmountToCents(rawAmountPreview);
    } else if (cols.creditCol >= 0 || cols.debitCol >= 0) {
      const creditRaw = cols.creditCol >= 0 ? (row.cells[cols.creditCol] ?? '') : '';
      const debitRaw = cols.debitCol >= 0 ? (row.cells[cols.debitCol] ?? '') : '';
      rawAmountPreview = creditRaw || debitRaw;
      const creditVal = creditRaw.trim() ? parseAmountToCents(creditRaw) : 0;
      const debitVal = debitRaw.trim() ? parseAmountToCents(debitRaw) : 0;
      if (creditVal !== null && debitVal !== null && (creditRaw.trim() || debitRaw.trim())) {
        amountCents = Math.abs(creditVal) - Math.abs(debitVal);
      }
    }

    if (amountCents === null) {
      errorCount++;
      issues.push({
        rowNumber: row.lineNumber,
        severity: 'error',
        code: 'INVALID_AMOUNT',
        message: rawAmountPreview.trim()
          ? `Could not parse amount "${rawAmountPreview.trim()}".`
          : 'Row has no valid Amount, Credit, or Debit value.',
      });
      continue;
    }

    if (/[$£€¥(),]/.test(rawAmountPreview) || /-$|\b(DR|CR)\b/i.test(rawAmountPreview)) {
      fixedCount++;
      issues.push({
        rowNumber: row.lineNumber,
        severity: 'fixed',
        code: 'AMOUNT_NORMALIZED',
        message: `Normalized amount "${rawAmountPreview.trim()}" to ${formatCents(amountCents)}.`,
      });
    }

    if (options.flipSigns) {
      amountCents = -amountCents;
      fixedCount++;
      issues.push({
        rowNumber: row.lineNumber,
        severity: 'fixed',
        code: 'SIGN_FLIPPED',
        message: `Inverted sign to ${formatCents(amountCents)}.`,
      });
    }

    const { cleaned: descCleaned, changed: descChanged } = cleanTextField(rawDesc);
    const { cleaned: payeeCleaned } = cleanTextField(rawPayee);
    const { cleaned: refCleaned } = cleanTextField(rawRef);

    if (!descCleaned) {
      warningCount++;
      issues.push({
        rowNumber: row.lineNumber,
        severity: 'warning',
        code: 'MISSING_DESCRIPTION',
        message: 'Description was empty; filled with "Bank Transaction".',
      });
    } else if (descChanged) {
      fixedCount++;
      issues.push({
        rowNumber: row.lineNumber,
        severity: 'fixed',
        code: 'WHITESPACE_CLEANED',
        message: 'Flattened embedded line breaks / extra whitespace in description.',
      });
    }

    const finalDesc = descCleaned || payeeCleaned || 'Bank Transaction';
    const creditCents = amountCents > 0 ? amountCents : 0;
    const debitCents = amountCents < 0 ? Math.abs(amountCents) : 0;

    cleanedRows.push({
      rowNumber: row.lineNumber,
      date: normalizedDate,
      description: finalDesc,
      payee: payeeCleaned || finalDesc,
      reference: refCleaned,
      amountCents,
      creditCents,
      debitCents,
    });
  }

  let totalCreditsCents = 0;
  let totalDebitsCents = 0;
  for (const r of cleanedRows) {
    totalCreditsCents += r.creditCents;
    totalDebitsCents += r.debitCents;
  }

  return {
    headersDetected: {
      dateCol: cols.dateCol,
      descriptionCol: cols.descriptionCol,
      payeeCol: cols.payeeCol,
      referenceCol: cols.referenceCol,
      amountCol: cols.amountCol,
      creditCol: cols.creditCol,
      debitCol: cols.debitCol,
    },
    summary: {
      totalDataRows: dataRows.length,
      validTransactionCount: cleanedRows.length,
      fixedCount,
      warningCount,
      errorCount,
      skippedSummaryCount,
      totalCreditsCents,
      totalDebitsCents,
      netCents: totalCreditsCents - totalDebitsCents,
    },
    issues,
    rows: cleanedRows,
    fixedCsv: exportTransactionsToCsv(cleanedRows, options.targetFormat),
  };
}

function readOfxTag(block: string, tagName: string): string {
  const xmlRe = new RegExp(`<${tagName}>([\\s\\S]*?)</${tagName}>`, 'i');
  const xmlMatch = xmlRe.exec(block);
  if (xmlMatch) {
    return decodeXmlEntities(xmlMatch[1].trim());
  }
  const sgmlRe = new RegExp(`<${tagName}>([^<\\r\\n]+)`, 'i');
  const sgmlMatch = sgmlRe.exec(block);
  return sgmlMatch ? decodeXmlEntities(sgmlMatch[1].trim()) : '';
}

function decodeXmlEntities(value: string): string {
  return value
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'");
}

function parseOfxDate(raw: string): string {
  const clean = raw.trim().slice(0, 8);
  const m = /^(\d{4})(\d{2})(\d{2})$/.exec(clean);
  if (!m) return raw.trim();
  return `${m[1]}-${m[2]}-${m[3]}`;
}

export function parseOfxContent(rawText: string): ParsedOfxStatement {
  const clean = rawText.replace(/^\uFEFF/, '');
  const institution =
    readOfxTag(clean, 'ORG') ||
    readOfxTag(clean, 'BANKID') ||
    'Financial Institution';
  const accountType = readOfxTag(clean, 'ACCTTYPE') || 'CHECKING';
  const rawAcctId = readOfxTag(clean, 'ACCTID');
  const accountIdMasked = rawAcctId
    ? `••••${rawAcctId.slice(-4)}`
    : 'Not specified';
  const currency = readOfxTag(clean, 'CURDEF') || 'USD';
  const startDate = parseOfxDate(readOfxTag(clean, 'DTSTART'));
  const endDate = parseOfxDate(readOfxTag(clean, 'DTEND'));

  const ledgerBlockMatch = /<LEDGERBAL>([\s\S]*?)(?:<\/LEDGERBAL>|<AVAILBAL>|<\/BANKTRANLIST>|<\/STMTRS>)/i.exec(
    clean
  );
  const availBlockMatch = /<AVAILBAL>([\s\S]*?)(?:<\/AVAILBAL>|<\/STMTRS>)/i.exec(clean);
  const ledgerAmtRaw = readOfxTag(ledgerBlockMatch ? ledgerBlockMatch[1] : '', 'BALAMT');
  const availAmtRaw = readOfxTag(availBlockMatch ? availBlockMatch[1] : '', 'BALAMT');
  const ledgerBalanceCents = ledgerAmtRaw ? parseAmountToCents(ledgerAmtRaw) : null;
  const availableBalanceCents = availAmtRaw ? parseAmountToCents(availAmtRaw) : null;

  // Match closed XML </STMTTRN> or SGML next <STMTTRN> / </BANKTRANLIST>
  const trnRegex = /<STMTTRN>([\s\S]*?)(?:<\/STMTTRN>|(?=<STMTTRN>|<\/BANKTRANLIST>|<LEDGERBAL>))/gi;
  const transactions: OfxTransaction[] = [];
  let totalCreditsCents = 0;
  let totalDebitsCents = 0;

  let match: RegExpExecArray | null;
  while ((match = trnRegex.exec(clean)) !== null) {
    const block = match[1];
    const amtRaw = readOfxTag(block, 'TRNAMT');
    const amountCents = amtRaw ? parseAmountToCents(amtRaw) : null;
    if (amountCents === null) continue;

    const date = parseOfxDate(readOfxTag(block, 'DTPOSTED'));
    const type = readOfxTag(block, 'TRNTYPE') || (amountCents >= 0 ? 'CREDIT' : 'DEBIT');
    const name = readOfxTag(block, 'NAME');
    const memo = readOfxTag(block, 'MEMO');
    const fitId = readOfxTag(block, 'FITID');
    const checkNum = readOfxTag(block, 'CHECKNUM');

    if (amountCents > 0) totalCreditsCents += amountCents;
    if (amountCents < 0) totalDebitsCents += Math.abs(amountCents);

    transactions.push({
      date,
      type,
      amountCents,
      name: name || memo || 'Bank Transaction',
      memo,
      fitId,
      checkNum,
    });
  }

  return {
    institution,
    accountType,
    accountIdMasked,
    currency,
    startDate,
    endDate,
    ledgerBalanceCents,
    availableBalanceCents,
    totalCreditsCents,
    totalDebitsCents,
    netCents: totalCreditsCents - totalDebitsCents,
    transactions,
  };
}

export function exportOfxTransactionsCsv(
  parsed: ParsedOfxStatement,
  format: OfxExportFormat
): string {
  return exportTransactionsToCsv(
    parsed.transactions.map((t) => ({
      date: format === 'xero'
        ? normalizeDateString(t.date, 'AUTO', 'DD/MM/YYYY').normalized || t.date
        : format === 'excel_csv'
          ? t.date
          : normalizeDateString(t.date, 'AUTO', 'MM/DD/YYYY').normalized || t.date,
      description: t.memo && t.memo !== t.name ? `${t.name} - ${t.memo}` : t.name,
      payee: t.name,
      reference: t.checkNum || t.fitId,
      amountCents: t.amountCents,
    })),
    format
  );
}

export function reconcileCsvTransactions(
  csvText: string,
  options: {
    openingBalance: string;
    closingBalance: string;
    inputDateOrder?: DateOrderPreference;
  }
): ReconcileResult {
  const parseErrors: string[] = [];
  const openingCents = options.openingBalance.trim()
    ? parseAmountToCents(options.openingBalance)
    : 0;
  const closingCents = options.closingBalance.trim()
    ? parseAmountToCents(options.closingBalance)
    : 0;

  if (openingCents === null) {
    parseErrors.push('Opening balance could not be parsed as a currency number.');
  }
  if (closingCents === null) {
    parseErrors.push('Closing balance could not be parsed as a currency number.');
  }

  const parsed = parseCsvRowsWithLines(csvText);
  if (parsed.length < 2) {
    return {
      openingCents: openingCents ?? 0,
      closingCents: closingCents ?? 0,
      calculatedClosingCents: openingCents ?? 0,
      discrepancyCents: (closingCents ?? 0) - (openingCents ?? 0),
      isBalanced: false,
      totalCreditsCents: 0,
      totalDebitsCents: 0,
      transactionCount: 0,
      hasBalanceColumn: false,
      runningBalanceBreaks: [],
      duplicateGroups: [],
      suspects: [],
      rows: [],
      parseErrors:
        parseErrors.length > 0
          ? parseErrors
          : ['Provide a CSV header row plus transaction rows to reconcile.'],
    };
  }

  const cols = detectCsvColumns(parsed[0].cells);
  const dataRows = parsed.slice(1);
  const effectiveOrder =
    options.inputDateOrder && options.inputDateOrder !== 'AUTO'
      ? options.inputDateOrder
      : inferDateOrderPreference(
          cols.dateCol >= 0 ? dataRows.map((r) => r.cells[cols.dateCol] || '') : []
        );

  const rows: ReconcileRow[] = [];
  let totalCreditsCents = 0;
  let totalDebitsCents = 0;

  for (const row of dataRows) {
    const rawDesc =
      cols.descriptionCol >= 0
        ? (row.cells[cols.descriptionCol] ?? '').trim()
        : cols.payeeCol >= 0
          ? (row.cells[cols.payeeCol] ?? '').trim()
          : '';
    const rawDate = cols.dateCol >= 0 ? (row.cells[cols.dateCol] ?? '').trim() : '';
    if (isSummaryLikeText(rawDesc) || isSummaryLikeText(rawDate)) {
      continue;
    }

    let amountCents: number | null = null;
    if (cols.amountCol >= 0 && (row.cells[cols.amountCol] ?? '').trim() !== '') {
      amountCents = parseAmountToCents(row.cells[cols.amountCol]);
    } else if (cols.creditCol >= 0 || cols.debitCol >= 0) {
      const creditRaw = cols.creditCol >= 0 ? (row.cells[cols.creditCol] ?? '') : '';
      const debitRaw = cols.debitCol >= 0 ? (row.cells[cols.debitCol] ?? '') : '';
      const creditVal = creditRaw.trim() ? parseAmountToCents(creditRaw) : 0;
      const debitVal = debitRaw.trim() ? parseAmountToCents(debitRaw) : 0;
      if (creditVal !== null && debitVal !== null && (creditRaw.trim() || debitRaw.trim())) {
        amountCents = Math.abs(creditVal) - Math.abs(debitVal);
      }
    }

    if (amountCents === null) {
      parseErrors.push(`Row ${row.lineNumber}: skipped due to unparseable amount.`);
      continue;
    }

    const normDate = rawDate
      ? normalizeDateString(rawDate, effectiveOrder, 'YYYY-MM-DD').normalized || rawDate
      : '';
    const balanceCents =
      cols.balanceCol >= 0 && (row.cells[cols.balanceCol] ?? '').trim() !== ''
        ? parseAmountToCents(row.cells[cols.balanceCol])
        : null;

    if (amountCents > 0) totalCreditsCents += amountCents;
    if (amountCents < 0) totalDebitsCents += Math.abs(amountCents);

    rows.push({
      rowNumber: row.lineNumber,
      date: normDate,
      description: cleanTextField(rawDesc).cleaned || `Row ${row.lineNumber}`,
      amountCents,
      balanceCents,
    });
  }

  const safeOpen = openingCents ?? 0;
  const safeClose = closingCents ?? 0;
  const calculatedClosingCents = safeOpen + totalCreditsCents - totalDebitsCents;
  const discrepancyCents = safeClose - calculatedClosingCents;

  // Running balance check when balance column exists
  const hasBalanceColumn = rows.some((r) => r.balanceCents !== null);
  const runningBalanceBreaks: RunningBalanceBreak[] = [];
  if (hasBalanceColumn) {
    let running = safeOpen;
    for (const r of rows) {
      running += r.amountCents;
      if (r.balanceCents !== null && running !== r.balanceCents) {
        runningBalanceBreaks.push({
          rowNumber: r.rowNumber,
          date: r.date,
          description: r.description,
          expectedCents: running,
          actualCents: r.balanceCents,
          deltaCents: r.balanceCents - running,
        });
        // Re-anchor running balance to printed balance to isolate subsequent jumps
        running = r.balanceCents;
      }
    }
  }

  // Duplicate transaction detection: same date + exact amountCents + normalized description
  const groupMap = new Map<string, ReconcileRow[]>();
  for (const r of rows) {
    const key = `${r.date}::${r.amountCents}::${r.description.toLowerCase()}`;
    const list = groupMap.get(key) ?? [];
    list.push(r);
    groupMap.set(key, list);
  }

  const duplicateGroups: DuplicateGroup[] = [];
  for (const group of groupMap.values()) {
    if (group.length > 1) {
      const first = group[0];
      const excessCents = first.amountCents * (group.length - 1);
      // Removing the extra copy changes calculatedClosing by -excessCents
      const resolvesDiscrepancy =
        discrepancyCents !== 0 && calculatedClosingCents - excessCents === safeClose;
      duplicateGroups.push({
        date: first.date,
        amountCents: first.amountCents,
        description: first.description,
        rowNumbers: group.map((g) => g.rowNumber),
        excessCents,
        resolvesDiscrepancy,
      });
    }
  }

  // Suspect analysis when ledger is out of balance
  const suspects: ReconcileSuspect[] = [];
  if (discrepancyCents !== 0) {
    for (const r of rows) {
      if (calculatedClosingCents - 2 * r.amountCents === safeClose) {
        suspects.push({
          rowNumber: r.rowNumber,
          date: r.date,
          description: r.description,
          amountCents: r.amountCents,
          kind: 'sign_flip',
          reason: `Inverting ${formatCents(r.amountCents)} to ${formatCents(-r.amountCents)} reconciles the statement to $0.00.`,
        });
      } else if (Math.abs(r.amountCents) === Math.abs(discrepancyCents)) {
        suspects.push({
          rowNumber: r.rowNumber,
          date: r.date,
          description: r.description,
          amountCents: r.amountCents,
          kind: 'exact_difference',
          reason: `Transaction magnitude ($${formatCents(Math.abs(r.amountCents))}) matches the $${formatCents(Math.abs(discrepancyCents))} discrepancy.`,
        });
      }
    }
  }

  return {
    openingCents: safeOpen,
    closingCents: safeClose,
    calculatedClosingCents,
    discrepancyCents,
    isBalanced: discrepancyCents === 0 && parseErrors.length === 0 && rows.length > 0,
    totalCreditsCents,
    totalDebitsCents,
    transactionCount: rows.length,
    hasBalanceColumn,
    runningBalanceBreaks,
    duplicateGroups,
    suspects,
    rows,
    parseErrors,
  };
}

export const SAMPLE_BROKEN_QBO_CSV = [
  'Date,Description,Amount,Reference',
  '2025-11-01,"STRIPE PAYOUT #8491",+$4200.00,ACH8491',
  '11/03/25,"ADOBE CREATIVE',
  'CLOUD BILLING",($59.99),CARD1227',
  '2025/11/05,"AWS CLOUD   SERVICES",218.45-,INV991',
  '11/08/2025,"Beginning Balance",0.00,',
  '11/12/2025,"STARBUCKS STORE 402","14.85 DR",POS402',
  '11/15/2025,"Ending Balance",3906.71,',
].join('\n');

export const SAMPLE_OFX_STATEMENT = `OFXHEADER:100
DATA:OFXSGML
VERSION:102
ENCODING:UTF-8

<OFX>
<SIGNONMSGSRSV1>
<SONRS>
<FI>
<ORG>Chase Business Checking
</FI>
</SONRS>
</SIGNONMSGSRSV1>
<BANKMSGSRSV1>
<STMTTRNRS>
<STMTRS>
<CURDEF>USD
<BANKACCTFROM>
<BANKID>021000021
<ACCTID>000099884122
<ACCTTYPE>CHECKING
</BANKACCTFROM>
<BANKTRANLIST>
<DTSTART>20251101000000
<DTEND>20251130000000
<STMTTRN>
<TRNTYPE>CREDIT
<DTPOSTED>20251102000000
<TRNAMT>4200.00
<FITID>2025110201
<NAME>STRIPE TRANSFER
<MEMO>PAYOUT BATCH 8491
</STMTTRN>
<STMTTRN>
<TRNTYPE>DEBIT
<DTPOSTED>20251105000000
<TRNAMT>-218.45
<FITID>2025110502
<NAME>AMAZON WEB SERVICES
<MEMO>CLOUD INFRASTRUCTURE
</STMTTRN>
<STMTTRN>
<TRNTYPE>CHECK
<DTPOSTED>20251112000000
<TRNAMT>-850.00
<FITID>2025111203
<CHECKNUM>1042
<NAME>OFFICE LEASE CO
<MEMO>NOV RENT
</STMTTRN>
</BANKTRANLIST>
<LEDGERBAL>
<BALAMT>3131.55
<DTASOF>20251130000000
</LEDGERBAL>
</STMTRS>
</STMTTRNRS>
</BANKMSGSRSV1>
</OFX>`;

export const SAMPLE_RECONCILE_OPENING = '5000.00';
export const SAMPLE_RECONCILE_CLOSING = '8921.56';
export const SAMPLE_RECONCILE_CSV = [
  'Date,Description,Amount,Balance',
  '2025-11-02,STRIPE PAYOUT 8491,4200.00,9200.00',
  '2025-11-05,AWS CLOUD BILLING,-218.45,8981.55',
  '2025-11-09,ADOBE CREATIVE CLOUD,-59.99,8921.56',
  '2025-11-09,ADOBE CREATIVE CLOUD,-59.99,8861.57',
].join('\n');
