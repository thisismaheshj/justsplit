import { describe, expect, it } from 'vitest';
import { effectiveCategory, guessCategory } from '@/lib/autoCategory';
import { DEFAULT_CATEGORIES } from '@/lib/categories';
import type { Category } from '@/types';

const guess = (text: string) => guessCategory(text, '', DEFAULT_CATEGORIES);

describe('guessCategory', () => {
  it.each([
    ['chai in train', 'food'],
    ['पानी', 'food'],
    ['bhaaannntureee', 'food'],
    ['Chk rice', 'food'],
    ['dhokla and pani at palanpur station', 'food'],
    ['auto home to akshit bar', 'transport'],
    ['taxi to barbeque nation', 'transport'],
    ['train tkt kanpur to ayodhya', 'transport'],
    ['ayodhya ticket fine  200 + water bottles 40', 'transport'],
    ['ev charging manor', 'transport'],
    ['stockkkkkkk🍻', 'entertainment'],
    ['akshit drinks bar', 'entertainment'],
    ['movie ticket', 'entertainment'],
    ['hotel khatu shyam', 'hotel'],
    ['ayodhya hotel rent & water', 'hotel'],
    ['Sbi CC', 'bills'],
    ['blinkit', 'groceries'],
    ['annanas', 'groceries'],
    // Hindi in Devanagari
    ['दोपहर का खाना', 'food'],
    ['स्टेशन से ऑटो', 'transport'],
    ['होटल का कमरा', 'hotel'],
    ['बिजली का बिल', 'bills'],
    ['सब्ज़ी और फल', 'groceries'],
    ['पापा को दिए', 'transfers'],
    ['दवाई', 'health'],
    // Hinglish
    ['ghar ka kiraya', 'rent'],
    ['sabzi mandi', 'groceries'],
    ['daaru party', 'entertainment'],
    ['Papa by scanner', 'transfers'],
    ['BC', 'transfers'],
    ['Pending', 'transfers'],
    ['Karan medicine', 'health'],
    ['nimbu pani cash', 'food'],
    ['Protien bar and lassi', 'food'],
  ])('%s → %s', (text, expected) => {
    expect(guess(text)).toBe(expected);
  });

  it('leaves things it cannot place alone', () => {
    expect(guess('Shivam')).toBeNull();
    expect(guess('gauri kedareshwar mandir')).toBeNull();
    expect(guess('')).toBeNull();
  });

  it('does not mistake longer words for family or money words', () => {
    expect(guess('papaya')).toBeNull();
    expect(guess('cashew')).toBeNull();
    expect(guess('dadar')).toBeNull();
    expect(guess('lentils')).toBeNull();
  });

  it('does not match a short word inside a longer one', () => {
    // "cc" and "bar" are whole words only.
    expect(guess('accent chair')).toBeNull();
    expect(guess('barbeque')).toBe('food');
  });

  it('reads the note too', () => {
    expect(guessCategory('Saturday', 'pizza at the station', DEFAULT_CATEGORIES)).toBe('food');
  });

  it('prefers a custom category named in the text', () => {
    const custom: Category[] = [...DEFAULT_CATEGORIES, { id: 'gym', label: 'Gym', icon: 'Dumbbell', isCustom: true }];
    expect(guessCategory('gym protein shake', '', custom)).toBe('gym');
  });
});

describe('effectiveCategory', () => {
  it('keeps a category someone picked and guesses only for Other', () => {
    expect(effectiveCategory({ category: 'rent', description: 'chai' })).toBe('rent');
    expect(effectiveCategory({ category: 'other', description: 'chai' })).toBe('food');
    expect(effectiveCategory({ category: 'other', description: 'Shivam' })).toBe('other');
  });
});
