/**
 * Year-in-review numbers for one account, worked out from every group the
 * account is in. Pure and synchronous so it can be tested without Supabase;
 * loadWrap.ts does the fetching.
 */
import { findCategory } from '@/lib/categories';
import { effectiveCategory } from '@/lib/autoCategory';
import type { Category, Expense, Group, Person, Settlement } from '@/types';

export interface WrapGroupInput {
  group: Group;
  people: Person[];
  expenses: Expense[];
  settlements: Settlement[];
  categories: Category[];
}

export interface WrapCategoryStat {
  id: string;
  label: string;
  emoji: string;
  /** Your share, primary currency, minor units. */
  amount: number;
  count: number;
}

export interface WrapBuddy {
  key: string;
  name: string;
  avatarPhoto?: string;
  avatarColor: string;
  count: number;
}

export interface WrapExpenseRef {
  description: string;
  amount: number;
  groupName: string;
  date: string;
}

export interface WrapPersona {
  title: string;
  emoji: string;
  blurb: string;
}

export interface WrapStats {
  year: number;
  firstName: string;
  /** ISO datetime the account was created, if known. */
  joinedAt: string | null;
  daysWithApp: number;
  groupCount: number;
  activeGroupCount: number;
  newGroupsThisYear: number;

  expenseCount: number;
  addedByYou: number;
  activeDays: number;

  /** Currency most of the year's expenses were in; amounts below use it. */
  currency: string;
  otherCurrencies: string[];
  /** Your share of everything, in `currency`. */
  yourShare: number;
  /** What you paid out of pocket, in `currency`. */
  youPaid: number;
  /** How many expenses you paid for. */
  timesYouPaid: number;

  topCategories: WrapCategoryStat[];
  /** 0-11, or null with no expenses. */
  busiestMonth: number | null;
  busiestMonthCount: number;
  monthlyCounts: number[];
  /** 0 = Sunday, or null with no expenses. */
  favoriteWeekday: number | null;
  biggestExpense: WrapExpenseRef | null;
  smallestExpense: WrapExpenseRef | null;
  firstExpense: WrapExpenseRef | null;
  buddies: WrapBuddy[];
  topGroup: { name: string; count: number } | null;

  settlementCount: number;
  persona: WrapPersona;
}

export const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];
export const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

const CATEGORY_EMOJI: Record<string, string> = {
  food: '🍕',
  groceries: '🛒',
  transport: '🚕',
  rent: '🏠',
  hotel: '🏨',
  entertainment: '🎬',
  shopping: '🛍️',
  bills: '🧾',
  health: '💊',
  transfers: '🤝',
  other: '✨',
};

export function categoryEmoji(id: string): string {
  return CATEGORY_EMOJI[id] ?? '🏷️';
}

/**
 * Which year's Wrap to show. In January the year just finished is still the
 * interesting one; from February on, it is the current year.
 */
export function wrapYear(now = new Date()): number {
  return now.getMonth() === 0 ? now.getFullYear() - 1 : now.getFullYear();
}

function weekdayOf(date: string): number {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(y, m - 1, d).getDay();
}

function argMax(values: number[]): number | null {
  let best = -1;
  let bestValue = 0;
  values.forEach((v, i) => {
    if (v > bestValue) {
      best = i;
      bestValue = v;
    }
  });
  return best === -1 ? null : best;
}

export function computeWrapStats(input: {
  groups: WrapGroupInput[];
  userId: string;
  name: string;
  joinedAt: string | null;
  year: number;
  now?: Date;
}): WrapStats {
  const { groups, userId, year } = input;
  const now = input.now ?? new Date();
  const prefix = `${year}-`;

  interface Involved {
    expense: Expense;
    me: string;
    group: WrapGroupInput;
  }

  const involved: Involved[] = [];
  const settlementsMine: Settlement[] = [];
  let groupCount = 0;
  let newGroupsThisYear = 0;
  let earliestSeat: string | null = null;

  for (const g of groups) {
    const me = g.people.find((p) => p.userId === userId);
    if (!me) continue;
    groupCount += 1;
    if (g.group.createdAt.startsWith(prefix)) newGroupsThisYear += 1;
    if (!earliestSeat || me.createdAt < earliestSeat) earliestSeat = me.createdAt;

    for (const expense of g.expenses) {
      if (!expense.date.startsWith(prefix)) continue;
      const inIt = expense.paidBy === me.id || expense.participants.some((p) => p.personId === me.id);
      if (inIt) involved.push({ expense, me: me.id, group: g });
    }
    for (const s of g.settlements) {
      if (s.date.startsWith(prefix) && (s.from === me.id || s.to === me.id)) settlementsMine.push(s);
    }
  }

  const joinedAt = input.joinedAt ?? earliestSeat;
  const daysWithApp = joinedAt
    ? Math.max(1, Math.floor((now.getTime() - new Date(joinedAt).getTime()) / 86_400_000) + 1)
    : 1;

  // The headline currency is whichever the year mostly happened in. Amounts
  // in other currencies are counted but never added in: there is no honest
  // exchange rate to use.
  const currencyCounts = new Map<string, number>();
  for (const { group } of involved) {
    currencyCounts.set(group.group.currency, (currencyCounts.get(group.group.currency) ?? 0) + 1);
  }
  const byUse = [...currencyCounts.entries()].sort((a, b) => b[1] - a[1]);
  const fallbackCurrency = groups.find((g) => g.people.some((p) => p.userId === userId))?.group.currency ?? 'USD';
  const currency = byUse[0]?.[0] ?? fallbackCurrency;
  const otherCurrencies = byUse.slice(1).map(([c]) => c);

  let yourShare = 0;
  let youPaid = 0;
  let timesYouPaid = 0;
  const categories = new Map<string, WrapCategoryStat>();
  const monthlyCounts = new Array(12).fill(0) as number[];
  const weekdayCounts = new Array(7).fill(0) as number[];
  const days = new Set<string>();
  const buddies = new Map<string, WrapBuddy>();
  const groupCounts = new Map<string, { name: string; count: number }>();
  let addedByYou = 0;
  let biggest: WrapExpenseRef | null = null;
  let smallest: WrapExpenseRef | null = null;
  let first: WrapExpenseRef | null = null;

  for (const { expense, me, group } of involved) {
    const ref: WrapExpenseRef = {
      description: expense.description || 'Untitled expense',
      amount: expense.amount,
      groupName: group.group.name,
      date: expense.date,
    };
    const month = Number(expense.date.slice(5, 7)) - 1;
    monthlyCounts[month] += 1;
    weekdayCounts[weekdayOf(expense.date)] += 1;
    days.add(expense.date);
    if (expense.createdBy === userId) addedByYou += 1;
    if (!first || expense.date < first.date) first = ref;

    const gc = groupCounts.get(group.group.id) ?? { name: group.group.name, count: 0 };
    gc.count += 1;
    groupCounts.set(group.group.id, gc);

    for (const p of expense.participants) {
      if (p.personId === me) continue;
      const person = group.people.find((x) => x.id === p.personId);
      if (!person) continue;
      // The same friend in two groups is one buddy when they have an account.
      const key = person.userId ?? `${group.group.id}:${person.id}`;
      const b = buddies.get(key) ?? {
        key,
        name: person.name,
        avatarPhoto: person.avatarPhoto,
        avatarColor: person.avatarColor,
        count: 0,
      };
      b.count += 1;
      buddies.set(key, b);
    }

    if (group.group.currency !== currency) continue;

    const share = expense.participants.find((p) => p.personId === me)?.amountOwed ?? 0;
    yourShare += share;
    if (expense.paidBy === me) {
      youPaid += expense.amount;
      timesYouPaid += 1;
    }
    if (!biggest || expense.amount > biggest.amount) biggest = ref;
    if (expense.amount > 0 && (!smallest || expense.amount < smallest.amount)) smallest = ref;

    // Expenses left on "Other" are counted under what their description says.
    const cat = findCategory(group.categories, effectiveCategory(expense, group.categories));
    const c = categories.get(cat.label) ?? {
      id: String(cat.id),
      label: cat.label,
      emoji: categoryEmoji(String(cat.id)),
      amount: 0,
      count: 0,
    };
    c.amount += share;
    c.count += 1;
    categories.set(cat.label, c);
  }

  // "Other" says nothing about a year, and Transfers is money handed over
  // rather than spent, so neither competes for top category.
  const topCategories = [...categories.values()]
    .filter((c) => c.count > 0 && c.id !== 'other' && c.id !== 'transfers')
    .sort((a, b) => b.amount - a.amount || b.count - a.count)
    .slice(0, 5);
  const busiestMonth = argMax(monthlyCounts);
  const topGroup = [...groupCounts.values()].sort((a, b) => b.count - a.count)[0] ?? null;
  const firstName = input.name.trim().split(/\s+/)[0] || 'You';

  const stats: Omit<WrapStats, 'persona'> = {
    year,
    firstName,
    joinedAt,
    daysWithApp,
    groupCount,
    activeGroupCount: groupCounts.size,
    newGroupsThisYear,
    expenseCount: involved.length,
    addedByYou,
    activeDays: days.size,
    currency,
    otherCurrencies,
    yourShare,
    youPaid,
    timesYouPaid,
    topCategories,
    busiestMonth,
    busiestMonthCount: busiestMonth === null ? 0 : monthlyCounts[busiestMonth],
    monthlyCounts,
    favoriteWeekday: argMax(weekdayCounts),
    biggestExpense: biggest,
    smallestExpense: smallest,
    firstExpense: first,
    buddies: [...buddies.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name)).slice(0, 3),
    topGroup,
    settlementCount: settlementsMine.length,
  };

  return { ...stats, persona: pickPersona(stats) };
}

export function pickPersona(s: Omit<WrapStats, 'persona'>): WrapPersona {
  if (s.expenseCount === 0) {
    return { title: 'The Fresh Start', emoji: '🌱', blurb: 'A quiet year on the books. Next year is all yours.' };
  }
  if (s.yourShare > 0 && s.youPaid >= s.yourShare * 1.5 && s.timesYouPaid >= 3) {
    return {
      title: 'The Generous Fronter',
      emoji: '💸',
      blurb: 'You reached for the bill first, again and again. Your friends owe you a thank-you (and maybe more).',
    };
  }
  if (s.settlementCount >= 5) {
    return { title: 'The Square Dealer', emoji: '🤝', blurb: 'You settle up like it is a sport. Clean slates, happy friends.' };
  }
  const top = s.topCategories[0]?.id;
  switch (top) {
    case 'food':
      return { title: 'The Foodie', emoji: '🍜', blurb: 'Every great memory this year came with a side of something delicious.' };
    case 'groceries':
      return { title: 'The Pantry Captain', emoji: '🛒', blurb: 'You kept the fridge full and the house running.' };
    case 'transport':
    case 'hotel':
      return { title: 'The Globetrotter', emoji: '✈️', blurb: 'Bags packed, bills split. You were always on the move.' };
    case 'rent':
    case 'bills':
      return { title: 'The Responsible One', emoji: '🏡', blurb: 'Rent, bills, utilities: you kept the lights on for everyone.' };
    case 'entertainment':
      return { title: 'The Fun Planner', emoji: '🎉', blurb: 'Movies, games, nights out. You made the plans happen.' };
    case 'shopping':
      return { title: 'The Treasure Hunter', emoji: '🛍️', blurb: 'If it was worth buying, it was worth splitting.' };
    default:
      return { title: 'The Split Master', emoji: '⚖️', blurb: 'Fair shares, zero drama. You have splitting down to an art.' };
  }
}
