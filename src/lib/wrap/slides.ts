/**
 * Turns WrapStats into the story's slides. One model feeds both the animated
 * viewer and the canvas renderer (share image and PDF), so what people watch
 * and what they download always say the same thing.
 */
import { getCurrency } from '@/lib/currency';
import { MONTHS, WEEKDAYS, type WrapStats } from './stats';

export interface WrapTheme {
  /** Gradient stops, top-left to bottom-right. */
  from: string;
  to: string;
  /** Text colour. */
  ink: string;
  /** Highlight colour for the big number. */
  accent: string;
}

export interface WrapListItem {
  emoji?: string;
  label: string;
  value: string;
  /** Optional photo for people lists. */
  photo?: string;
  color?: string;
}

export interface WrapSlide {
  id: string;
  kind: 'intro' | 'stat' | 'list' | 'persona' | 'summary';
  theme: WrapTheme;
  /** Emoji that float around the slide. */
  emojis: string[];
  kicker: string;
  title: string;
  /** The headline value, already formatted. */
  big?: string;
  /** When set, the viewer counts up to this number and formats it with countFormat. */
  countTo?: number;
  countFormat?: (n: number) => string;
  sub?: string;
  list?: WrapListItem[];
  /** Twelve values for a tiny bar chart (busiest month). */
  bars?: number[];
  highlightBar?: number;
}

const BLUE = '#0052FF';
const LIME = '#C6FF3D';
const INK_DARK = '#0B1020';

/** Whole units, no decimals: "₹12,480". Headline numbers read better round. */
export function wrapMoney(minor: number, code: string): string {
  const meta = getCurrency(code);
  const value = minor / 10 ** meta.decimalDigits;
  try {
    return new Intl.NumberFormat(meta.locale, {
      style: 'currency',
      currency: meta.code,
      maximumFractionDigits: 0,
      minimumFractionDigits: 0,
    }).format(Math.round(value));
  } catch {
    return `${meta.symbol}${Math.round(value).toLocaleString()}`;
  }
}

const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString()} ${n === 1 ? one : many}`;

function tenureLine(days: number): string {
  if (days >= 730) return `That's over ${Math.floor(days / 365)} years of fair splits.`;
  if (days >= 365) return 'Over a year of keeping things fair. Happy anniversary!';
  if (days >= 60) return `About ${Math.round(days / 30)} months of keeping things fair.`;
  return 'Fresh on the scene, and already splitting like a pro.';
}

export function buildWrapSlides(s: WrapStats): WrapSlide[] {
  const money = (minor: number) => wrapMoney(minor, s.currency);
  const slides: WrapSlide[] = [];
  const joined = s.joinedAt ? new Date(s.joinedAt) : null;

  slides.push({
    id: 'intro',
    kind: 'intro',
    theme: { from: BLUE, to: '#001A66', ink: '#FFFFFF', accent: LIME },
    emojis: ['🎉', '💙', '✨', '🪙', '🥳', '💸'],
    kicker: `Hey ${s.firstName}`,
    title: 'Your year in splits',
    big: `${s.year}`,
    sub: 'Every bill, every IOU, every "I\'ll get the next one". Tap to see your Wrap.',
  });

  slides.push({
    id: 'tenure',
    kind: 'stat',
    theme: { from: '#FF5C8A', to: '#7A1FFF', ink: '#FFFFFF', accent: '#FFE14D' },
    emojis: ['📅', '⏳', '💜', '🎂', '🌟'],
    kicker: joined ? `Splitting since ${MONTHS[joined.getMonth()]} ${joined.getFullYear()}` : 'You and JustSplit',
    title: "You've been with JustSplit for",
    big: plural(s.daysWithApp, 'day'),
    countTo: s.daysWithApp,
    countFormat: (n) => plural(n, 'day'),
    sub: `${tenureLine(s.daysWithApp)} You're in ${plural(s.groupCount, 'group')}${
      s.newGroupsThisYear ? `, ${s.newGroupsThisYear} started this year` : ''
    }.`,
  });

  if (s.expenseCount === 0) {
    slides.push({
      id: 'quiet',
      kind: 'stat',
      theme: { from: '#00C2A8', to: BLUE, ink: '#FFFFFF', accent: LIME },
      emojis: ['🌱', '😌', '🍃', '☁️'],
      kicker: `${s.year} in numbers`,
      title: 'A calm year on the ledger',
      big: '0 splits',
      sub: 'No shared expenses this year. Add your next dinner or trip and your next Wrap will be packed.',
    });
  } else {
    slides.push({
      id: 'count',
      kind: 'stat',
      theme: { from: '#00C2A8', to: BLUE, ink: '#FFFFFF', accent: LIME },
      emojis: ['🧾', '✍️', '📈', '🔥', '💯'],
      kicker: `${s.year} in numbers`,
      title: 'You were part of',
      big: plural(s.expenseCount, 'expense'),
      countTo: s.expenseCount,
      countFormat: (n) => plural(n, 'expense'),
      sub: `Spread over ${plural(s.activeDays, 'day')}. You logged ${s.addedByYou.toLocaleString()} of them yourself${
        s.addedByYou > s.expenseCount / 2 ? ', the group\'s official bookkeeper' : ''
      }.`,
    });

    const fronted = s.youPaid - s.yourShare;
    slides.push({
      id: 'money',
      kind: 'stat',
      theme: { from: INK_DARK, to: BLUE, ink: '#FFFFFF', accent: LIME },
      emojis: ['💰', '💳', '🤑', '🪙', '💵'],
      kicker: 'Your share of the fun',
      title: 'All together, your part came to',
      big: money(s.yourShare),
      countTo: s.yourShare,
      countFormat: (n) => money(n),
      sub:
        s.timesYouPaid > 0
          ? `You picked up the bill ${plural(s.timesYouPaid, 'time')}, paying ${money(s.youPaid)} in total${
              fronted > 0 ? ` (${money(fronted)} of it for friends)` : ''
            }.${s.otherCurrencies.length ? ` Plus spending in ${s.otherCurrencies.join(', ')}.` : ''}`
          : `Your friends got the bills this year. Lucky you!${
              s.otherCurrencies.length ? ` Plus spending in ${s.otherCurrencies.join(', ')}.` : ''
            }`,
    });

    if (s.topCategories.length > 0) {
      const top = s.topCategories[0];
      slides.push({
        id: 'categories',
        kind: 'list',
        theme: { from: '#FF8A00', to: '#FF3D6E', ink: '#FFFFFF', accent: '#FFF4B8' },
        emojis: [top.emoji, top.emoji, '😋', '⭐', top.emoji],
        kicker: 'Your top category',
        title: `${top.emoji} ${top.label}`,
        big: money(top.amount),
        sub: `${plural(top.count, 'split')} went to ${top.label.toLowerCase()}. Here's where the rest went:`,
        list: s.topCategories.map((c, i) => ({
          emoji: c.emoji,
          label: `${i + 1}. ${c.label}`,
          value: money(c.amount),
        })),
      });
    }

    if (s.busiestMonth !== null) {
      const weekday = s.favoriteWeekday === null ? null : WEEKDAYS[s.favoriteWeekday];
      slides.push({
        id: 'month',
        kind: 'stat',
        theme: { from: '#7A1FFF', to: BLUE, ink: '#FFFFFF', accent: '#7CF5FF' },
        emojis: ['🗓️', '⚡', '🕺', '🌙', '☀️'],
        kicker: 'Your busiest month',
        title: 'Things really took off in',
        big: MONTHS[s.busiestMonth],
        sub: `${plural(s.busiestMonthCount, 'expense')} that month.${
          weekday ? ` And ${weekday} was your favourite day to split.` : ''
        }`,
        bars: s.monthlyCounts,
        highlightBar: s.busiestMonth,
      });
    }

    if (s.buddies.length > 0) {
      const top = s.buddies[0];
      slides.push({
        id: 'buddies',
        kind: 'list',
        theme: { from: LIME, to: '#00C2A8', ink: INK_DARK, accent: INK_DARK },
        emojis: ['👯', '🤝', '💚', '🫶', '😎'],
        kicker: 'Your split squad',
        title: 'Your number one split buddy',
        big: top.name.split(/\s+/)[0],
        sub: `You two shared ${plural(top.count, 'expense')} this year. That's friendship.`,
        list: s.buddies.map((b) => ({
          label: b.name,
          value: plural(b.count, 'split'),
          photo: b.avatarPhoto,
          color: b.avatarColor,
        })),
      });
    }

    if (s.biggestExpense) {
      const b = s.biggestExpense;
      const small = s.smallestExpense;
      slides.push({
        id: 'biggest',
        kind: 'stat',
        theme: { from: '#FF3D6E', to: '#FFB800', ink: '#FFFFFF', accent: '#FFFFFF' },
        emojis: ['🤯', '💥', '😱', '🏆', '💎'],
        kicker: 'Biggest split of the year',
        title: `"${b.description}"`,
        big: money(b.amount),
        countTo: b.amount,
        countFormat: (n) => money(n),
        sub: `In ${b.groupName}.${
          small && small.amount < b.amount
            ? ` Your smallest? ${money(small.amount)} for "${small.description}". Every ${
                s.currency === 'INR' ? 'rupee' : 'cent'
              } counts.`
            : ''
        }`,
      });
    }

    if (s.topGroup) {
      slides.push({
        id: 'group',
        kind: 'stat',
        theme: { from: BLUE, to: '#00C2FF', ink: '#FFFFFF', accent: LIME },
        emojis: ['🏠', '🏖️', '👥', '🎈', '🍻'],
        kicker: 'Your home base',
        title: 'Your most active group was',
        big: s.topGroup.name,
        sub: `${plural(s.topGroup.count, 'expense')} together. ${
          s.settlementCount > 0 ? `You settled up ${plural(s.settlementCount, 'time')} this year.` : 'Time to settle up?'
        }`,
      });
    }
  }

  slides.push({
    id: 'persona',
    kind: 'persona',
    theme: { from: '#111827', to: '#7A1FFF', ink: '#FFFFFF', accent: LIME },
    emojis: [s.persona.emoji, '✨', '👑', s.persona.emoji, '🌟'],
    kicker: `Your ${s.year} split personality`,
    title: s.persona.title,
    big: s.persona.emoji,
    sub: s.persona.blurb,
  });

  slides.push({
    id: 'summary',
    kind: 'summary',
    theme: { from: BLUE, to: '#001A66', ink: '#FFFFFF', accent: LIME },
    emojis: ['🎉', '💙', '🥳', '✨', '🪙', '🎊'],
    kicker: `${s.firstName}'s ${s.year} Wrap`,
    title: s.persona.title,
    big: s.persona.emoji,
    sub: 'Thanks for splitting with us. Here is your year at a glance.',
    list: summaryItems(s),
  });

  return slides;
}

/** The at-a-glance grid on the last slide and on the share image. */
export function summaryItems(s: WrapStats): WrapListItem[] {
  const items: WrapListItem[] = [
    { emoji: '🧾', label: 'Expenses', value: s.expenseCount.toLocaleString() },
    { emoji: '💰', label: 'Your share', value: wrapMoney(s.yourShare, s.currency) },
    { emoji: '📅', label: 'Days with us', value: s.daysWithApp.toLocaleString() },
    { emoji: '👥', label: 'Groups', value: s.groupCount.toLocaleString() },
  ];
  if (s.topCategories[0]) {
    items.push({ emoji: s.topCategories[0].emoji, label: 'Top category', value: s.topCategories[0].label });
  }
  if (s.buddies[0]) items.push({ emoji: '👯', label: 'Split buddy', value: s.buddies[0].name.split(/\s+/)[0] });
  return items.slice(0, 6);
}
