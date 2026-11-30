# bank-ledger-toolkit

Zero-dependency TypeScript library & CLI for three everyday bookkeeping headaches:

1. **QuickBooks & Xero CSV Import Fixer**: normalizes mixed `MM/DD` / `DD/MM` / `YYYY-MM-DD` dates, currency symbols, parentheses negatives `($59.99)`, trailing minus signs `218.45-`, embedded line breaks, and non-transaction `Beginning/Ending Balance` summary rows.
2. **OFX / QBO / QFX → CSV Converter**: parses both legacy **OFX 1.x SGML** (unclosed tags like `<TRNAMT>-142.30`) and **OFX 2.x XML** into Excel-ready UTF-8 CSV, QuickBooks Online 3/4-column CSV, or Xero Bank CSV.
3. **Integer-Cent Bank Statement Reconciler**: audits `Opening + Credits − Debits === Closing` strictly in integer cents (zero floating-point drift), flags duplicate transactions that explain the discrepancy, spots `diff / 2` sign-flip candidates, and pinpoints running balance breaks.

> Prefer a zero-install browser UI? Run these exact client-side tools with zero file uploads at **[nexoledgerbox.com/tools](https://nexoledgerbox.com/tools)**.
> Need to extract **digital or scanned PDF bank statements & receipt photos** into `$0.00` math-verified QuickBooks, Xero, or Excel files? Try **[Nexo Ledgerbox](https://nexoledgerbox.com)** (strict RAM-only zero retention, test 1 PDF anonymously).

---

## Install & Use

```bash
npm install
npm run build
```

### Programmatic TypeScript / ESM Usage

```ts
import {
  inspectAndFixAccountingCsv,
  parseOfxContent,
  exportOfxTransactionsCsv,
  reconcileCsvTransactions,
} from 'bank-ledger-toolkit';

// 1. Clean a broken bank CSV for QuickBooks Online 3-column import
const cleaned = inspectAndFixAccountingCsv(rawCsv, {
  targetFormat: 'qbo_3col',
  inputDateOrder: 'AUTO',
});
console.log(cleaned.summary); // validTransactionCount, fixedCount, errorCount
// Write cleaned.fixedCsv

// 2. Convert legacy SGML or XML .OFX / .QBO / .QFX to Xero CSV
const statement = parseOfxContent(rawOfx);
const xeroCsv = exportOfxTransactionsCsv(statement, 'xero');

// 3. Reconcile statement math in exact integer cents
const audit = reconcileCsvTransactions(rawCsv, {
  openingBalance: '5000.00',
  closingBalance: '8921.56',
});
console.log({
  isBalanced: audit.isBalanced,
  discrepancyCents: audit.discrepancyCents,
  duplicateGroups: audit.duplicateGroups,
  suspects: audit.suspects,
});
```

### CLI Usage

```bash
# Fix a broken CSV into QuickBooks 3-col, QuickBooks 4-col, or Xero CSV
node dist/cli.js fix-csv statement.csv --format qbo_3col --out qbo-ready.csv

# Convert .OFX / .QBO / .QFX to Excel-ready CSV
node dist/cli.js ofx-to-csv chase.qbo --format excel_csv --out chase.csv

# Reconcile a CSV against opening & closing statement balances
node dist/cli.js reconcile ledger.csv --opening 5000.00 --closing 8921.56
```

---

## Why Integer Cents?

Accounting checks like `5000.00 + 4200.00 - 218.45 - 59.99` regularly introduce tiny binary representation drift in IEEE-754 floating point. `bank-ledger-toolkit` parses every monetary value directly into integer cents (`500000`, `-5999`) before running line-by-line running-balance checks and duplicate/sign-flip diagnostics.

## License

MIT — see [LICENSE](./LICENSE).
