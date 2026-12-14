import type { Category, Person, Transaction } from '@/types';
import { findCategory } from './categories';
import { formatMediumDate } from './date';
import { formatCurrency, getCurrency } from './currency';

export interface PersonReportRow {
  date: string;
  description: string;
  category: string;
  paidBy: string;
  /** Whole expense or payment, minor units. */
  total: number;
  /** This person's part: their share of an expense, or the payment amount. */
  share: number;
  kind: 'expense' | 'payment';
}

export interface PersonReportSummary {
  expenseCount: number;
  paymentCount: number;
  /** What they paid for expenses in the list. */
  paid: number;
  /** Their share of expenses in the list. */
  share: number;
  sent: number;
  received: number;
  /** paid - share + sent - received: positive means they are owed. */
  net: number;
}

/**
 * Everything the PDF shows about one person, worked out from the transactions
 * already on screen (the filtered Expenses list), oldest first.
 */
export function buildPersonReport(
  transactions: Transaction[],
  personId: string,
  people: Person[],
  categories: Category[],
): { rows: PersonReportRow[]; summary: PersonReportSummary } {
  const name = (id: string) => people.find((p) => p.id === id)?.name ?? 'Someone';
  const summary: PersonReportSummary = {
    expenseCount: 0,
    paymentCount: 0,
    paid: 0,
    share: 0,
    sent: 0,
    received: 0,
    net: 0,
  };
  const rows: PersonReportRow[] = [];

  const oldestFirst = [...transactions].sort((a, b) =>
    a.date === b.date ? a.createdAt.localeCompare(b.createdAt) : a.date < b.date ? -1 : 1,
  );

  for (const t of oldestFirst) {
    if (t.type === 'expense') {
      const share = t.participants.find((p) => p.personId === personId)?.amountOwed ?? 0;
      const paid = t.paidBy === personId ? t.amount : 0;
      if (!share && !paid) continue;
      summary.expenseCount += 1;
      summary.paid += paid;
      summary.share += share;
      rows.push({
        date: t.date,
        description: t.description,
        category: findCategory(categories, t.category).label,
        paidBy: name(t.paidBy),
        total: t.amount,
        share,
        kind: 'expense',
      });
    } else {
      if (t.from !== personId && t.to !== personId) continue;
      summary.paymentCount += 1;
      if (t.from === personId) summary.sent += t.amount;
      else summary.received += t.amount;
      rows.push({
        date: t.date,
        description: `Payment: ${name(t.from)} to ${name(t.to)}`,
        category: 'Payment',
        paidBy: name(t.from),
        total: t.amount,
        share: t.amount,
        kind: 'payment',
      });
    }
  }

  summary.net = summary.paid - summary.share + summary.sent - summary.received;
  return { rows, summary };
}

/**
 * The PDF's built-in font only covers Latin-1 (plus €), so ₹ and the like
 * would print as junk. Use the symbol where it is safe, the code otherwise.
 */
export function pdfMoney(minor: number, code: string): string {
  const text = formatCurrency(minor, code).replace(/[  ]/g, ' ');
  if (pdfSafe(text) === text) return text;
  const meta = getCurrency(code);
  try {
    return new Intl.NumberFormat(meta.locale, {
      style: 'currency',
      currency: meta.code,
      currencyDisplay: 'code',
      minimumFractionDigits: meta.decimalDigits,
      maximumFractionDigits: meta.decimalDigits,
    })
      .format(minor / 10 ** meta.decimalDigits)
      .replace(/[  ]/g, ' ');
  } catch {
    return `${code} ${(minor / 10 ** meta.decimalDigits).toFixed(meta.decimalDigits)}`;
  }
}

/** Drop characters the PDF font cannot draw (emoji, non-Latin scripts). */
export function pdfSafe(text: string): string {
  return text.replace(/[^\u0000-ÿ€]/gu, '').replace(/\s{2,}/g, ' ').trim();
}

export function reportDate(date: string): string {
  return formatMediumDate(date);
}
