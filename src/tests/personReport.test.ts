import { describe, expect, it } from 'vitest';
import { buildPersonReport, pdfMoney, pdfSafe } from '@/lib/personReport';
import { DEFAULT_CATEGORIES } from '@/lib/categories';
import { makeExpense, makePerson } from './test-utils';
import type { Settlement } from '@/types';

const people = [makePerson('m', 'Mahesh'), makePerson('a', 'Asha'), makePerson('r', 'Rahul')];

const payment = (id: string, from: string, to: string, amount: number, date: string): Settlement => ({
  id,
  type: 'settlement',
  from,
  to,
  amount,
  date,
  createdAt: `${date}T00:00:00.000Z`,
  updatedAt: `${date}T00:00:00.000Z`,
});

describe('buildPersonReport', () => {
  it('totals what the person paid, their share, and payments, oldest first', () => {
    const tx = [
      makeExpense('e2', 900, 'a', ['m', 'a', 'r'], { date: '2026-02-01' }),
      makeExpense('e1', 600, 'm', ['m', 'a'], { date: '2026-01-01' }),
      makeExpense('e3', 500, 'a', ['a', 'r'], { date: '2026-01-15' }),
      payment('s1', 'm', 'a', 100, '2026-03-01'),
      payment('s2', 'r', 'a', 100, '2026-03-02'),
    ];
    const { rows, summary } = buildPersonReport(tx, 'm', people, DEFAULT_CATEGORIES);

    expect(rows.map((r) => r.date)).toEqual(['2026-01-01', '2026-02-01', '2026-03-01']);
    expect(summary).toMatchObject({ expenseCount: 2, paymentCount: 1, paid: 600, share: 600, sent: 100, received: 0 });
    expect(summary.net).toBe(100);
    expect(rows[2].description).toBe('Payment: Mahesh to Asha');
  });
});

describe('pdf text', () => {
  it('uses the currency code where the symbol cannot be drawn', () => {
    expect(pdfMoney(123456, 'INR')).toMatch(/^INR\s?1,234\.56$/);
    expect(pdfMoney(1000, 'USD')).toBe('$10.00');
  });

  it('drops characters the PDF font lacks', () => {
    expect(pdfSafe('Café ☕ Goa')).toBe('Café Goa');
  });
});
