#!/usr/bin/env node
import fs from 'node:fs';
import {
  exportOfxTransactionsCsv,
  formatCents,
  inspectAndFixAccountingCsv,
  parseOfxContent,
  reconcileCsvTransactions,
  type DateOrderPreference,
  type OfxExportFormat,
  type TargetCsvFormat,
} from './index.js';

function getFlagValue(args: string[], flag: string): string | undefined {
  const idx = args.indexOf(flag);
  if (idx === -1 || idx + 1 >= args.length) return undefined;
  return args[idx + 1];
}

function printUsage(): void {
  console.log(`bank-ledger — Zero-dependency accounting CSV/OFX & integer-cent reconciliation CLI

Usage:
  bank-ledger fix-csv <input.csv> [--format qbo_3col|qbo_4col|xero] [--date-order AUTO|MDY|DMY] [--flip-signs] [--out output.csv]
  bank-ledger ofx-to-csv <input.ofx|qbo|qfx> [--format excel_csv|qbo_3col|qbo_4col|xero] [--out output.csv]
  bank-ledger reconcile <input.csv> --opening <amount> --closing <amount> [--date-order AUTO|MDY|DMY]
`);
}

function main(): void {
  const args = process.argv.slice(2);
  const cmd = args[0];

  if (!cmd || cmd === '--help' || cmd === '-h') {
    printUsage();
    return;
  }

  const inputFile = args[1];
  if (!inputFile || inputFile.startsWith('--')) {
    console.error('Error: missing input file path.');
    printUsage();
    process.exitCode = 1;
    return;
  }

  const raw = fs.readFileSync(inputFile, 'utf8');
  const outFile = getFlagValue(args, '--out');

  if (cmd === 'fix-csv') {
    const format = (getFlagValue(args, '--format') || 'qbo_3col') as TargetCsvFormat;
    const dateOrder = (getFlagValue(args, '--date-order') || 'AUTO') as DateOrderPreference;
    const flipSigns = args.includes('--flip-signs');

    const res = inspectAndFixAccountingCsv(raw, {
      targetFormat: format,
      inputDateOrder: dateOrder,
      flipSigns,
    });

    if (outFile) {
      fs.writeFileSync(outFile, res.fixedCsv, 'utf8');
      console.error(
        `Wrote ${res.summary.validTransactionCount} cleaned rows to ${outFile} (auto-fixed: ${res.summary.fixedCount}, skipped summaries: ${res.summary.skippedSummaryCount}, errors: ${res.summary.errorCount}).`
      );
    } else {
      process.stdout.write(res.fixedCsv);
    }
    if (res.summary.errorCount > 0) {
      process.exitCode = 2;
    }
    return;
  }

  if (cmd === 'ofx-to-csv') {
    const format = (getFlagValue(args, '--format') || 'excel_csv') as OfxExportFormat;
    const parsed = parseOfxContent(raw);
    const csv = exportOfxTransactionsCsv(parsed, format);

    if (outFile) {
      fs.writeFileSync(outFile, csv, 'utf8');
      console.error(
        `Converted ${parsed.transactions.length} transactions (${parsed.institution}, ${parsed.currency}) to ${outFile}.`
      );
    } else {
      process.stdout.write(csv);
    }
    return;
  }

  if (cmd === 'reconcile') {
    const openingBalance = getFlagValue(args, '--opening') ?? '0.00';
    const closingBalance = getFlagValue(args, '--closing') ?? '0.00';
    const dateOrder = (getFlagValue(args, '--date-order') || 'AUTO') as DateOrderPreference;

    const audit = reconcileCsvTransactions(raw, {
      openingBalance,
      closingBalance,
      inputDateOrder: dateOrder,
    });

    console.log(
      JSON.stringify(
        {
          isBalanced: audit.isBalanced,
          discrepancy: formatCents(audit.discrepancyCents),
          opening: formatCents(audit.openingCents),
          calculatedClosing: formatCents(audit.calculatedClosingCents),
          expectedClosing: formatCents(audit.closingCents),
          transactionCount: audit.transactionCount,
          duplicateGroups: audit.duplicateGroups,
          suspects: audit.suspects,
          runningBalanceBreaks: audit.runningBalanceBreaks,
          parseErrors: audit.parseErrors,
        },
        null,
        2
      )
    );

    if (!audit.isBalanced) {
      process.exitCode = 1;
    }
    return;
  }

  console.error(`Unknown command: ${cmd}`);
  printUsage();
  process.exitCode = 1;
}

main();
