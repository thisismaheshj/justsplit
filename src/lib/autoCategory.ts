/**
 * Guesses an expense's category from its description and note. Runs on the
 * device with no network and no AI service: descriptions here are short and
 * often Hinglish or Hindi ("chai", "auto to ghat", "पानी", "stockkk 🍻"), so a word list tuned
 * to how people actually write them gets most of them right instantly.
 *
 * Rules are checked in order and the first match wins, so a phrase like
 * "auto to the bar" counts as transport before "bar" can make it a night out.
 */
import type { Category, CategoryId } from '@/types';

type Rule = [CategoryId, string[]];

/**
 * Keywords match the start of a word, after normalising. A trailing space
 * means the whole word only: "bar " must not catch "barbeque". Each list has
 * English, Hinglish (Hindi in English letters) and Hindi in Devanagari, since
 * people write all three, often in one description.
 */
const RULES: Rule[] = [
  // A snack bar is food, not a night out.
  ['food', ['protein bar', 'protien bar', 'chocolate bar', 'granola bar', 'energy bar', 'candy bar', 'snack bar']],
  // Getting somewhere, even when the destination is a bar or a restaurant.
  [
    'transport',
    [
      'auto', 'rickshaw', 'taxi', 'cab ', 'uber', 'ola ', 'rapido', 'bike', 'activa', 'splendor', 'scooty',
      'tkt', 'flight', 'bus ', 'metro', 'local train', 'train ticket', 'petrol', 'diesel', 'fuel', 'ev charg',
      'parking', 'toll', 'fastag', 'driver', 'car from', 'car to', 'pick up', 'ticket fine', 'bhada', 'bhade',
      'ऑटो', 'आटो', 'टैक्सी', 'टेक्सी', 'रिक्शा', 'पेट्रोल', 'डीजल', 'डीज़ल', 'पार्किंग', 'मेट्रो', 'फ्लाइट',
      'बस ', 'भाड़ा', 'भाडा', 'टोल',
    ],
  ],
  [
    'entertainment',
    [
      'movie', 'cinema', 'pvr', 'inox', 'popcorn', 'boat', 'massage', 'spa ', 'bar ', 'pub ', 'drink', 'beer',
      'whisky', 'vodka', 'rum ', 'wine', 'daru', 'daaru', 'sharab', 'stock', '🍻', '🍺', '🍷', '🥃', 'bhang',
      'firecracker', 'patakhe', 'patake', 'game', 'bowling', 'concert', 'show', 'party', 'photo', 'dslr',
      'netflix', 'spotify', 'picture', 'film', 'mela', 'fair ',
      'फिल्म', 'मूवी', 'पिक्चर', 'सिनेमा', 'दारू', 'शराब', 'बियर', 'पार्टी', 'नाव', 'पटाखे', 'मेला',
    ],
  ],
  [
    'hotel',
    [
      'hotel', 'room', 'stay', 'oyo', 'airbnb', 'hostel', 'resort', 'lodge', 'dharamshala',
      'होटल', 'कमरा', 'कमरे', 'रूम', 'धर्मशाला', 'लॉज',
    ],
  ],
  ['rent', ['rent', 'deposit', 'brokerage', 'maintenance', 'kiraya', 'kiraye', 'किराया', 'किराये', 'मकान']],
  [
    'bills',
    [
      'cc ', 'credit card', 'bill', 'electricity', 'light bill', 'bijli', 'wifi', 'broadband', 'recharge',
      'mobile', 'emi ', 'insurance', 'gas cylinder', 'water bill',
      'बिजली', 'बिल', 'रिचार्ज', 'वाईफाई', 'गैस', 'ईएमआई', 'बीमा',
    ],
  ],
  [
    'health',
    [
      'medicine', 'medical', 'dawai', 'dawa', 'davai', 'tablet', 'pharmacy', 'chemist', 'doctor', 'dr ',
      'hospital', 'clinic', 'checkup', 'check up', 'blood test', 'lab test', 'dentist', 'injection', 'apollo',
      'pharmeasy', 'netmeds',
      'दवा', 'दवाई', 'डॉक्टर', 'डाक्टर', 'अस्पताल', 'हॉस्पिटल', 'मेडिकल', 'इलाज', 'जांच',
    ],
  ],
  [
    'groceries',
    [
      'blinkit', 'zepto', 'instamart', 'bigbasket', 'big basket', 'dmart', 'grocer', 'kirana', 'ration', 'veggies',
      'vegetable', 'sabzi', 'sabji', 'fruit', 'annanas', 'ananas', 'peru', 'banana', 'kela', 'apple', 'mango',
      'masale', 'atta', 'aata', 'tel ', 'oil', 'cheeni', 'sugar', 'handwash', 'sanitizer', 'soap', 'detergent',
      'kaju', 'badam', 'dry fruit',
      'सब्जी', 'सब्ज़ी', 'सब्जियां', 'फल ', 'राशन', 'किराना', 'आटा', 'तेल ', 'मसाला', 'मसाले', 'चीनी', 'साबुन',
    ],
  ],
  [
    'food',
    [
      'food', 'lunch', 'dinner', 'breakfast', 'brunch', 'nasta', 'nashta', 'nast', 'snack', 'chakna', 'chakhna',
      'starter', 'meal', 'thali', 'restaurant', 'dhaba', 'cafe', 'canteen', 'mess', 'tiffin', 'zomato', 'swiggy',
      'treat', 'khana', 'khane', 'bhojan', 'chai ', 'tea ', 'coffee', 'nescafe', 'pani', 'water', 'paani',
      'nimbu', 'nimmbu', 'shikanji', 'chaas', 'lassi', 'doodh', 'milk', 'juice', 'cooler', 'soda', 'coke',
      'pepsi', 'sprite', 'thums', 'thumbs', 'thumps', 'limca', 'frooti', 'thanda', 'cold drink', 'colddrink',
      'samosa', 'kachori', 'poha', 'upma', 'maggi', 'maggie', 'noodle', 'momo', 'chinese', 'biryani', 'biriyani',
      'pulao', 'chicken', 'chk', 'mutton', 'fish', 'egg', 'anda', 'ande', 'omlet', 'omelet', 'paneer', 'dosa',
      'idli', 'vada', 'wada', 'pav', 'misal', 'usal', 'dhokla', 'thepla', 'khakhra', 'fafda', 'chaat', 'chat',
      'puri', 'golgappe', 'gol gappe', 'bhel', 'bhatur', 'bhantur', 'chole', 'chhole', 'chana', 'rajma', 'kadhi',
      'khichdi', 'sabudana', 'paratha', 'roti', 'rice', 'chawal', 'dal', 'burger', 'pizza', 'sandwich',
      'shawarma', 'swarma', 'roll', 'waffle', 'waffel', 'cake', 'pastry', 'icecream', 'ice cream', 'kulfi', 'gola',
      'sweet', 'mithai', 'malai', 'rabdi', 'kheer', 'halwa', 'ladoo', 'laddu', 'peda', 'jalebi', 'pakoda',
      'pakora', 'bhajiya', 'bhaji', 'namkeen', 'farsan', 'chocolate', 'biscuit', 'kurkure', 'chips', 'bbq',
      'barbeque', 'barbecue', 'salad', 'protein', 'protien', 'udipi', 'udupi',
      'खाना', 'खाने', 'भोजन', 'नाश्ता', 'नास्ता', 'चाय', 'कॉफी', 'कॉफ़ी', 'पानी', 'दूध', 'लस्सी', 'छाछ', 'जूस',
      'कोल्ड ड्रिंक', 'नींबू', 'निंबू', 'शिकंजी', 'समोसा', 'समोसे', 'कचौरी', 'पोहा', 'मैगी', 'बिरयानी', 'चिकन',
      'मटन', 'अंडा', 'अंडे', 'पनीर', 'थाली', 'रोटी', 'चावल', 'दाल ', 'मिठाई', 'नमकीन', 'लंच', 'डिनर', 'ढाबा',
      'पकोड़ा', 'पकौड़ा', 'पकोड़े', 'भजिया', 'जलेबी', 'गोलगप्पे', 'चाट', 'वड़ा', 'वडा', 'पाव', 'डोसा', 'इडली',
      'लड्डू', 'खीर', 'हलवा', 'बिस्कुट',
    ],
  ],
  ['transport', ['train', 'ticket', 'fine', 'car ', 'gaadi', 'gadi', 'repair', 'service', 'ट्रेन', 'टिकट', 'रेल', 'गाड़ी', 'गाडी']],
  [
    'shopping',
    [
      'amazon', 'flipkart', 'myntra', 'meesho', 'ajio', 'clothes', 'kapde', 'kapda', 'shirt', 'tshirt', 'jeans',
      'shoes', 'joote', 'chappal', 'gift', 'rose',
      'कपड़े', 'कपडे', 'जूते', 'चप्पल', 'तोहफा', 'गिफ्ट',
    ],
  ],
  // Money handed to a person rather than spent: family, loans, committee
  // ("BC"/bhishi) payments, cash and UPI transfers. Last, so "chai cash" is food.
  [
    'transfers',
    [
      'papa ', 'mummy', 'mumma', 'mom ', 'dad ', 'maa ', 'nana ', 'nani ', 'dada ', 'dadi ', 'bhai ', 'bhaiya',
      'didi ', 'chacha', 'chachi', 'mama ', 'mami ', 'mausi', 'bua ', 'bhabhi', 'jiju',
      'bc ', 'bhishi', 'bisi ', 'committee', 'commitee', 'kitty', 'chit ', 'loan', 'udhar', 'udhaar', 'lent ',
      'borrow', 'pending', 'balance', 'baki ', 'baaki ', 'cash ', 'given ', 'gave ', 'scanner', 'upi ', 'gpay',
      'paytm', 'phonepe', 'transfer', 'salary', 'pocket money', 'wapis', 'return',
      'पापा', 'मम्मी', 'माँ ', 'मां ', 'भाई', 'भैया', 'दीदी', 'नाना', 'नानी', 'दादा', 'दादी', 'चाचा', 'मामा',
      'उधार', 'बाकी', 'बकाया', 'कैश', 'नकद', 'लोन', 'कमेटी', 'बीसी ',
    ],
  ],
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
