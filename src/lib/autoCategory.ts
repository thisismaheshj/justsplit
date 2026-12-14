/**
 * Guesses an expense's category from its description and note. Runs on the
 * device with no network and no AI service: descriptions here are short and
 * often Hinglish ("chai", "auto to ghat", "stockkk 🍻"), so a word list tuned
 * to how people actually write them gets most of them right instantly.
 *
 * Rules are checked in order and the first match wins, so a phrase like
 * "auto to the bar" counts as transport before "bar" can make it a night out.
 */
import type { Category, CategoryId } from '@/types';

type Rule = [CategoryId, string[]];

/**
 * Keywords match the start of a word, after normalising. A trailing space
 * means the whole word only: "bar " must not catch "barbeque".
 */
const RULES: Rule[] = [
  // Getting somewhere, even when the destination is a bar or a restaurant.
  [
    'transport',
    [
      'auto', 'rickshaw', 'taxi', 'cab ', 'uber', 'ola ', 'rapido', 'bike', 'activa', 'splendor', 'scooty',
      'tkt', 'flight', 'bus ', 'metro', 'local train', 'train ticket', 'petrol', 'diesel', 'fuel', 'ev charg',
      'parking', 'toll', 'fastag', 'driver', 'car from', 'car to', 'pick up', 'ticket fine',
    ],
  ],
  [
    'entertainment',
    [
      'movie', 'cinema', 'pvr', 'inox', 'popcorn', 'boat', 'massage', 'spa ', 'bar ', 'pub ', 'drink', 'beer',
      'whisky', 'vodka', 'rum ', 'wine', 'daru', 'stock', '🍻', '🍺', '🍷', '🥃', 'bhang', 'firecracker',
      'game', 'bowling', 'concert', 'show', 'party', 'photo', 'dslr', 'netflix', 'spotify',
    ],
  ],
  ['hotel', ['hotel', 'room', 'stay', 'oyo', 'airbnb', 'hostel', 'resort', 'lodge', 'dharamshala']],
  ['rent', ['rent', 'deposit', 'brokerage', 'maintenance']],
  [
    'bills',
    [
      'cc ', 'credit card', 'bill', 'electricity', 'light bill', 'wifi', 'broadband', 'recharge', 'mobile',
      'emi ', 'insurance', 'gas cylinder', 'water bill',
    ],
  ],
  [
    'groceries',
    [
      'blinkit', 'zepto', 'instamart', 'bigbasket', 'big basket', 'dmart', 'grocer', 'kirana', 'veggies',
      'vegetable', 'sabzi', 'sabji', 'fruit', 'annanas', 'ananas', 'peru', 'banana', 'kela', 'apple', 'mango',
      'masale', 'atta', 'handwash', 'sanitizer', 'soap', 'detergent', 'kaju', 'badam', 'dry fruit',
    ],
  ],
  [
    'food',
    [
      'food', 'lunch', 'dinner', 'breakfast', 'brunch', 'nasta', 'nashta', 'nast', 'snack', 'chakna', 'chakhna',
      'starter', 'meal', 'thali', 'restaurant', 'dhaba', 'cafe', 'canteen', 'mess', 'tiffin', 'zomato', 'swiggy',
      'treat', 'chai ', 'tea ', 'coffee', 'nescafe', 'pani', 'water', 'paani', 'पानी', 'चाय', 'nimbu', 'nimmbu',
      'lassi', 'doodh', 'milk', 'juice', 'cooler', 'soda', 'coke', 'pepsi', 'sprite', 'thums', 'thumbs', 'thumps',
      'limca', 'frooti', 'samosa', 'kachori', 'poha', 'upma', 'maggi', 'maggie', 'noodle', 'momo', 'chinese',
      'biryani', 'biriyani', 'pulao', 'chicken', 'chk', 'mutton', 'fish', 'egg', 'anda', 'omlet', 'omelet',
      'paneer', 'dosa', 'idli', 'vada', 'wada', 'pav', 'misal', 'dhokla', 'chaat', 'chat', 'puri', 'bhel',
      'bhatur', 'bhantur', 'chole', 'chana', 'paratha', 'roti', 'rice', 'dal', 'burger', 'pizza', 'sandwich',
      'shawarma', 'swarma', 'roll', 'waffle', 'waffel', 'cake', 'pastry', 'icecream', 'ice cream', 'kulfi',
      'sweet', 'mithai', 'malai', 'jalebi', 'chocolate', 'biscuit', 'kurkure', 'chips', 'bbq', 'barbeque',
      'barbecue', 'salad', 'protein', 'protien', 'udipi', 'udupi',
    ],
  ],
  ['transport', ['train', 'ticket', 'fine', 'car ', 'gaadi', 'repair', 'service']],
  ['shopping', ['amazon', 'flipkart', 'myntra', 'meesho', 'clothes', 'shirt', 'shoes', 'gift', 'rose']],
];

/** Lowercase, keep letters/digits/emoji, squash "stockkkk" and "paaani". */
function normalise(text: string): string {
  return ` ${text
    .toLowerCase()
    .normalize('NFKC')
    .replace(/[^\p{L}\p{N}\p{M}\p{Extended_Pictographic}]+/gu, ' ')
    .replace(/(\p{L})\1+/gu, '$1')
    .trim()} `;
}

const COMPILED: [CategoryId, string[]][] = RULES.map(([id, words]) => [
  id,
  // Keywords get the same squashing as the text, then must start a word.
  words.map((w) => {
    const emoji = /\p{Extended_Pictographic}/u.test(w);
    return emoji ? w : ` ${normalise(w).trim()}${w.endsWith(' ') ? ' ' : ''}`;
  }),
]);

/**
 * The best-guess category id, or null when nothing matched. A custom category
 * whose name appears in the text wins over every built-in rule.
 */
export function guessCategory(
  description: string,
  note?: string,
  categories: Pick<Category, 'id' | 'label' | 'isCustom'>[] = [],
): CategoryId | null {
  const text = normalise(`${description} ${note ?? ''}`);
  if (text.trim() === '') return null;

  for (const c of categories) {
    if (!c.isCustom) continue;
    const label = normalise(c.label).trim();
    if (label && text.includes(` ${label}`)) return c.id;
  }

  const available = new Set(categories.map((c) => c.id));
  for (const [id, words] of COMPILED) {
    if (categories.length > 0 && !available.has(id)) continue;
    if (words.some((w) => text.includes(w))) return id;
  }
  return null;
}

/**
 * The category to count an expense under: what the person picked, or a guess
 * when they left it on "Other".
 */
export function effectiveCategory(
  expense: { category: CategoryId; description: string; note?: string },
  categories?: Pick<Category, 'id' | 'label' | 'isCustom'>[],
): CategoryId {
  if (expense.category !== 'other') return expense.category;
  return guessCategory(expense.description, expense.note, categories) ?? 'other';
}
