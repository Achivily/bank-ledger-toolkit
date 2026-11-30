import { describe, expect, it } from 'vitest';
import {
  exportOfxTransactionsCsv,
  inspectAndFixAccountingCsv,
  parseAmountToCents,
  parseCsvRows,
  parseOfxContent,
  reconcileCsvTransactions,
  SAMPLE_BROKEN_QBO_CSV,
  SAMPLE_OFX_STATEMENT,
  SAMPLE_RECONCILE_CLOSING,
  SAMPLE_RECONCILE_CSV,
  SAMPLE_RECONCILE_OPENING,
} from '../src/index.js';

describe('bank-ledger-toolkit', () => {
  it('parses accounting currencies and CSV rows cleanly', () => {
    expect(parseAmountToCents('$1,234.56')).toBe(123456);
    expect(parseAmountToCents('($59.99)')).toBe(-5999);
    expect(parseAmountToCents('218.45-')).toBe(-21845);
    expect(parseAmountToCents('1.234,56')).toBe(123456);
    expect(parseCsvRows('Date,Description,Amount\n11/01/2025,"ACME, INC.",42.00')).toHaveLength(2);
  });

  it('repairs broken bank CSV exports into QuickBooks 3/4-col and Xero CSV', () => {
    const res = inspectAndFixAccountingCsv(SAMPLE_BROKEN_QBO_CSV, {
      targetFormat: 'qbo_3col',
    });
    expect(res.summary.validTransactionCount).toBe(4);
    expect(res.summary.skippedSummaryCount).toBe(2);
    expect(res.summary.errorCount).toBe(0);
    expect(res.fixedCsv).toContain('11/03/2025,ADOBE CREATIVE CLOUD BILLING,-59.99');

    const xero = inspectAndFixAccountingCsv(SAMPLE_BROKEN_QBO_CSV, {
      targetFormat: 'xero',
    });
    expect(xero.fixedCsv).toContain('03/11/2025,-59.99');
  });

  it('parses SGML OFX 1.x and XML OFX 2.x into normalized ledger summaries', () => {
    const parsed = parseOfxContent(SAMPLE_OFX_STATEMENT);
    expect(parsed.transactions).toHaveLength(3);
    expect(parsed.accountIdMasked).toBe('••••4122');
    expect(parsed.netCents).toBe(313155);
    expect(exportOfxTransactionsCsv(parsed, 'qbo_4col')).toContain('Date,Description,Credit,Debit');
  });

  it('audits opening-to-closing reconciliation in integer cents and spots duplicates', () => {
    const audit = reconcileCsvTransactions(SAMPLE_RECONCILE_CSV, {
      openingBalance: SAMPLE_RECONCILE_OPENING,
      closingBalance: SAMPLE_RECONCILE_CLOSING,
    });
    expect(audit.isBalanced).toBe(false);
    expect(audit.discrepancyCents).toBe(5999);
    expect(audit.duplicateGroups).toHaveLength(1);
    expect(audit.duplicateGroups[0].resolvesDiscrepancy).toBe(true);
  });
});
