import { describe, expect, it } from 'vitest';
import { computeWrapStats, wrapYear, type WrapGroupInput } from '@/lib/wrap/stats';
import { buildWrapSlides, wrapMoney } from '@/lib/wrap/slides';
import { DEFAULT_CATEGORIES } from '@/lib/categories';
import { makeExpense, makePerson } from './test-utils';

const ME = 'user-me';

function group(
  id: string,
  currency: string,
  people: ReturnType<typeof makePerson>[],
  expenses: ReturnType<typeof makeExpense>[],
): WrapGroupInput {
  return {
    group: { id, name: `Group ${id}`, currency, createdAt: '2026-02-01T00:00:00.000Z' },
    people,
    expenses,
    settlements: [],
    categories: DEFAULT_CATEGORIES,
  };
}

const flat = group(
  'flat',
  'INR',
  [makePerson('m', 'Mahesh', { userId: ME }), makePerson('a', 'Asha', { userId: 'user-asha' }), makePerson('r', 'Rahul')],
  [
    makeExpense('e1', 90000, 'm', ['m', 'a', 'r'], { date: '2026-03-07', category: 'food', createdBy: ME }),
    makeExpense('e2', 60000, 'a', ['m', 'a'], { date: '2026-03-20', category: 'rent' }),
    makeExpense('e3', 3000, 'm', ['m', 'a'], { date: '2026-07-04', category: 'food', createdBy: ME }),
    // Last year and someone else's expense: both ignored.
    makeExpense('old', 50000, 'm', ['m', 'a'], { date: '2025-12-31' }),
    makeExpense('notme', 40000, 'a', ['a', 'r'], { date: '2026-03-08' }),
  ],
);

const trip = group(
  'trip',
  'USD',
  [makePerson('me2', 'Mahesh', { userId: ME }), makePerson('a2', 'Asha', { userId: 'user-asha' })],
  [makeExpense('t1', 10000, 'a2', ['me2', 'a2'], { date: '2026-08-01', category: 'hotel' })],
);

const stranger = group('x', 'INR', [makePerson('z', 'Zed', { userId: 'someone' })], [
  makeExpense('z1', 100, 'z', ['z'], { date: '2026-01-01' }),
]);

describe('computeWrapStats', () => {
  const stats = computeWrapStats({
    groups: [flat, trip, stranger],
    userId: ME,
    name: 'Mahesh Jadhav',
    joinedAt: '2025-12-14T00:00:00.000Z',
    year: 2026,
    now: new Date('2026-12-14T12:00:00.000Z'),
  });

  it('counts only this year and only expenses you are in', () => {
    expect(stats.expenseCount).toBe(4);
    expect(stats.groupCount).toBe(2);
    expect(stats.addedByYou).toBe(2);
    expect(stats.firstName).toBe('Mahesh');
    expect(stats.daysWithApp).toBe(366);
  });

  it('keeps money in the main currency and lists the others', () => {
    expect(stats.currency).toBe('INR');
    expect(stats.otherCurrencies).toEqual(['USD']);
    // 300 + 300 + 15 rupees of share, in paise.
    expect(stats.yourShare).toBe(30000 + 30000 + 1500);
    expect(stats.youPaid).toBe(93000);
    expect(stats.timesYouPaid).toBe(2);
    expect(stats.biggestExpense?.amount).toBe(90000);
    expect(stats.smallestExpense?.amount).toBe(3000);
  });

  it('finds the busiest month, top category and split buddy across groups', () => {
    expect(stats.busiestMonth).toBe(2); // March
    expect(stats.busiestMonthCount).toBe(2);
    expect(stats.topCategories[0].label).toBe('Food');
    expect(stats.topCategories[0].amount).toBe(31500);
    // Asha has an account, so her two groups count as one buddy.
    expect(stats.buddies[0]).toMatchObject({ name: 'Asha', count: 4 });
    expect(stats.topGroup).toEqual({ name: 'Group flat', count: 3 });
  });

  it('leaves Other and Transfers out of the top categories', () => {
    const g = group('solo', 'INR', [makePerson('m', 'Mahesh', { userId: ME })], [
      makeExpense('t', 5000000, 'm', ['m'], { date: '2026-04-01', category: 'transfers' }),
      makeExpense('o', 4000000, 'm', ['m'], { date: '2026-04-02', category: 'other', description: 'Shivam' }),
      makeExpense('f', 1000, 'm', ['m'], { date: '2026-04-03', category: 'food' }),
    ]);
    const s = computeWrapStats({ groups: [g], userId: ME, name: 'M', joinedAt: null, year: 2026 });
    expect(s.topCategories.map((c) => c.id)).toEqual(['food']);
  });

  it('builds a story that ends on the shareable summary', () => {
    const slides = buildWrapSlides(stats);
    expect(slides[0].id).toBe('intro');
    expect(slides[slides.length - 1].kind).toBe('summary');
    expect(slides.map((s) => s.id)).toContain('buddies');
  });
});

describe('an empty year', () => {
  it('still has a story to tell', () => {
    const stats = computeWrapStats({ groups: [], userId: ME, name: '', joinedAt: null, year: 2026 });
    expect(stats.expenseCount).toBe(0);
    expect(stats.persona.title).toBe('The Fresh Start');
    const slides = buildWrapSlides(stats);
    expect(slides.map((s) => s.id)).toEqual(['intro', 'tenure', 'quiet', 'persona', 'summary']);
  });
});

describe('helpers', () => {
  it('shows last year all through January', () => {
    expect(wrapYear(new Date(2027, 0, 20))).toBe(2026);
    expect(wrapYear(new Date(2026, 11, 14))).toBe(2026);
  });

  it('rounds headline money to whole units', () => {
    expect(wrapMoney(1234567, 'INR')).toBe('₹12,346');
  });
});
