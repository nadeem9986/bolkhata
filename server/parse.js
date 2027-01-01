'use strict';

/**
 * Rule-based reader for one spoken expense line.
 *
 * Two jobs:
 *   1. the stub's stand-in for the Sarvam chat model, so the app works with no key
 *   2. the fallback when a Sarvam call fails or returns something unusable
 *
 * It understands English, Hindi and Kannada number words (in Latin letters and
 * in their own script), "dedh / dhai / sawa" style quantities, rupee words, and
 * a keyword table for categories. It is deliberately plain: the chat model is
 * the better reader, this is the one that cannot be down.
 */

const DIGITS = {
  '०': '0', '१': '1', '२': '2', '३': '3', '४': '4',
  '५': '5', '६': '6', '७': '7', '८': '8', '९': '9',
  '೦': '0', '೧': '1', '೨': '2', '೩': '3', '೪': '4',
  '೫': '5', '೬': '6', '೭': '7', '೮': '8', '೯': '9',
};

const NUMBER_WORDS = {
  // English
  zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7,
  eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13,
  fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18,
  nineteen: 19, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60,
  seventy: 70, eighty: 80, ninety: 90,
  hundred: 100, thousand: 1000, lakh: 100000, k: 1000,

  // Hindi, written in Latin letters
  ek: 1, do: 2, teen: 3, char: 4, chaar: 4, panch: 5, paanch: 5, che: 6,
  chhah: 6, chhe: 6, saat: 7, aath: 8, nau: 9, das: 10, gyarah: 11,
  barah: 12, terah: 13, chaudah: 14, pandrah: 15, solah: 16, satrah: 17,
  atharah: 18, unnis: 19, bees: 20, tees: 30, chalis: 40, pachaas: 50,
  pachas: 50, saath: 60, sattar: 70, assi: 80, nabbe: 90, sau: 100,
  hazaar: 1000, hazar: 1000, dedh: 1.5, dhed: 1.5, dhai: 2.5, sawa: 1.25,
  // "sava" is the same word typed the other way, and it is the commoner spelling.
  // Without it the word was not a number at all, so "sava sau" logged 100 and
  // "sava lakh" logged 100000 - a quarter of the amount missing from the book.
  sava: 1.25,
  // "paune" is the other half of the same idiom: a quarter less than the round number,
  // so "paune do sau" is 175 and "paune do hazaar" is 1750. It carries the minus sign
  // because it is taken off, not multiplied in.
  paune: -0.25,
  adha: 0.5,

  // Kannada, written in Latin letters
  ondu: 1, eradu: 2, mooru: 3, muru: 3, nalku: 4, aidu: 5, aaru: 6, elu: 7,
  entu: 8, ombattu: 9, hattu: 10, ippattu: 20, muvvattu: 30, nalavattu: 40,
  aivattu: 50, aravattu: 60, epattu: 70, embattu: 80, tombattu: 90,
  nooru: 100, savira: 1000, innooru: 200, munnooru: 300, nannooru: 400,
  ainooru: 500, arunooru: 600, elunooru: 700, entunooru: 800,
  ombainooru: 900,

  // Hindi in Devanagari
  'एक': 1, 'दो': 2, 'तीन': 3, 'चार': 4, 'पांच': 5, 'पाँच': 5, 'छह': 6,
  'सात': 7, 'आठ': 8, 'नौ': 9, 'दस': 10, 'बीस': 20, 'तीस': 30, 'चालीस': 40,
  'पचास': 50, 'साठ': 60, 'सत्तर': 70, 'अस्सी': 80, 'नब्बे': 90, 'सौ': 100,
  'हज़ार': 1000, 'हजार': 1000, 'डेढ़': 1.5, 'ढाई': 2.5, 'सवा': 1.25,
  'आधा': 0.5,

  // Kannada in Kannada script
  'ಒಂದು': 1, 'ಎರಡು': 2, 'ಮೂರು': 3, 'ನಾಲ್ಕು': 4, 'ಐದು': 5, 'ಆರು': 6,
  'ಏಳು': 7, 'ಎಂಟು': 8, 'ಒಂಬತ್ತು': 9, 'ಹತ್ತು': 10, 'ಇಪ್ಪತ್ತು': 20,
  'ಮೂವತ್ತು': 30, 'ನಲವತ್ತು': 40, 'ಐವತ್ತು': 50, 'ಅರವತ್ತು': 60, 'ಎಪ್ಪತ್ತು': 70,
  'ಎಂಬತ್ತು': 80, 'ತೊಂಬತ್ತು': 90, 'ನೂರು': 100, 'ಸಾವಿರ': 1000,
  'ಇನ್ನೂರು': 200, 'ಮುನ್ನೂರು': 300, 'ನಾನೂರು': 400, 'ಐನೂರು': 500,
  'ಆರುನೂರು': 600, 'ಏಳುನೂರು': 700, 'ಎಂಟುನೂರು': 800, 'ಒಂಬೈನೂರು': 900,
};

const CURRENCY_WORDS = new Set([
  'rupee', 'rupees', 'rupaye', 'rupay', 'rupai', 'rs', 'inr', '₹',
  'रुपये', 'रुपया', 'रु', 'ರೂಪಾಯಿ', 'ರೂ', 'ರೂಪಾಯಿಗೆ', 'ರೂಪಾಯಿ.',
]);

const CATEGORIES = {
  food: [
    'chai', 'tea', 'coffee', 'idli', 'dosa', 'vada', 'samosa', 'biryani',
    'lunch', 'dinner', 'breakfast', 'tiffin', 'tindi', 'oota', 'hotel',
    'restaurant', 'cafe', 'snack', 'meal', 'pav', 'bhaji', 'pizza', 'burger',
    'खाना', 'चाय', 'कॉफ़ी', 'नाश्ता', 'डोसा', 'इडली', 'बिरयानी', 'भोजन',
    'ಊಟ', 'ತಿಂಡಿ', 'ಟಿಫಿನ್', 'ಕಾಫಿ', 'ಚಹಾ', 'ಡೋಸೆ', 'ಇಡ್ಲಿ', 'ಬಿರಿಯಾನಿ', 'ಹೋಟೆಲ್',
  ],
  transport: [
    'auto', 'rickshaw', 'cab', 'taxi', 'uber', 'ola', 'rapido', 'bus',
    'train', 'metro', 'petrol', 'diesel', 'fuel', 'parking', 'toll', 'bike',
    'ऑटो', 'रिक्शा', 'बस', 'ट्रेन', 'मेट्रो', 'पेट्रोल', 'टैक्सी', 'किराया',
    'ಆಟೋ', 'ಬಸ್', 'ರೈಲು', 'ಮೆಟ್ರೋ', 'ಪೆಟ್ರೋಲ್', 'ಟ್ಯಾಕ್ಸಿ', 'ರಿಕ್ಷಾ',
  ],
  groceries: [
    'kirana', 'grocery', 'groceries', 'vegetable', 'vegetables', 'sabzi',
    'milk', 'curd', 'bread', 'egg', 'eggs', 'rice', 'atta', 'dal', 'oil',
    'supermarket', 'dmart', 'bigbasket', 'blinkit', 'zepto',
    'किराना', 'सब्ज़ी', 'दूध', 'चावल', 'आटा', 'अंडे', 'तेल',
    'ತರಕಾರಿ', 'ಹಾಲು', 'ಅಕ್ಕಿ', 'ಮೊಟ್ಟೆ', 'ಸಾಮಾನು', 'ದಿನಸಿ', 'ಕಿರಾಣಾ',
  ],
  bills: [
    'bill', 'electricity', 'current', 'water', 'gas', 'recharge', 'mobile',
    'internet', 'wifi', 'broadband', 'emi', 'insurance', 'postpaid',
    'बिल', 'बिजली', 'पानी', 'गैस', 'रिचार्ज', 'इंटरनेट',
    'ಬಿಲ್', 'ವಿದ್ಯುತ್', 'ನೀರು', 'ಗ್ಯಾಸ್', 'ರೀಚಾರ್ಜ್', 'ಇಂಟರ್ನೆಟ್',
  ],
  health: [
    'medicine', 'tablet', 'pharmacy', 'doctor', 'hospital', 'clinic', 'lab',
    'scan', 'dava', 'dawai', 'davai',
    'दवा', 'दवाई', 'डॉक्टर', 'अस्पताल',
    'ಔಷಧಿ', 'ಮಾತ್ರೆ', 'ಡಾಕ್ಟರ್', 'ಆಸ್ಪತ್ರೆ', 'ಫಾರ್ಮಸಿ',
  ],
  rent: ['rent', 'kiraya', 'bhaada', 'किराया', 'बाढ़ा', 'ಬಾಡಿಗೆ'],
  fun: [
    'movie', 'cinema', 'game', 'party', 'beer', 'popcorn', 'concert',
    'सिनेमा', 'मूवी', 'पार्टी', 'ಸಿನಿಮಾ', 'ಮೂವಿ', 'ಪಾರ್ಟಿ',
  ],
  shopping: [
    'shirt', 'dress', 'shoes', 'clothes', 'amazon', 'flipkart', 'myntra',
    'gift', 'shopping', 'कपड़े', 'जूते', 'गिफ्ट', 'ಬಟ್ಟೆ', 'ಶರ್ಟ್', 'ಚಪ್ಪಲಿ',
    // The verbs people actually say. "bought 1.5k worth of books" was landing in
    // "other", so a week of shopping never showed up as shopping. Only the buying
    // words go here: "book" would catch "booked a cab", which is travel.
    'bought', 'buy', 'purchase', 'खरीद', 'ಖರೀದಿ',
  ],
};

const INCOME_WORDS = new Set([
  'received', 'receive', 'got', 'get', 'credit', 'credited', 'deposit',
  'salary', 'tankha', 'vetan', 'sambal', 'सैलरी', 'तनख्वाह', 'वेतन', 'ಸಂಬಳ', 'ಸ್ಯಾಲರಿ',
  'mila', 'mile', 'aaya', 'aaye', 'jama', 'banditu', 'sikkitu',
  'मिला', 'आया', 'जमा', 'ಬಂತು', 'ಬಂದಿತು', 'ಸಿಕ್ಕಿತು', 'ಜಮಾ',
]);

// Words that say money left the hand. They outrank a noun like "deposit", which is
// what someone pays *into* something: "paid 1 lakh for deposit" is still a spend.
const SPEND_WORDS = new Set([
  'paid', 'pay', 'gave', 'give', 'spent', 'spend', 'bought', 'buy', 'bought',
  'kharch', 'kharcha', 'diye', 'diya', 'kharid', 'kharida',
  'खर्च', 'दिए', 'दिया', 'खरीदा', 'ಕೊಟ್ಟೆ', 'ಕೊಟ್ಟು', 'ಖರ್ಚು', 'ಖರೀದಿ',
]);

const CURRENCY_AFTER = 2; // how many tokens ahead to look for a rupee word

function normalize(text) {
  let s = String(text || '')
    .replace(/[०-९೦-೯]/g, (ch) => DIGITS[ch] || ch)
    .replace(/[₹]/g, ' ₹ ');
  // "1,200" and "15,000" are one amount, not two numbers, so the thousands
  // separators go before punctuation is stripped.
  while (/\d,\d{3}/.test(s)) s = s.replace(/(\d),(\d{3})/g, '$1$2');
  // A decimal point inside a number is part of the amount: 99.99 is not 99 and 99.
  s = s.replace(/(\d)\.(?=\d)/g, '$1\u0000');
  return s
    .replace(/[.,!?;:"'()\[\]{}]/g, ' ')
    .replace(/\u0000/g, '.')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

function tokenValue(token) {
  if (/^\d+(\.\d+)?$/.test(token)) return Number(token);
  // "1.5k", "2k", "10K" are how people say amounts out loud.
  const thousands = /^(\d+(?:\.\d+)?)k$/.exec(token);
  if (thousands) return Number(thousands[1]) * 1000;
  if (token in NUMBER_WORDS) return NUMBER_WORDS[token];
  return null;
}

/**
 * Fold a run of number words into one amount.
 * "do sau" -> 200, "ek hazaar do sau" -> 1200, "dedh hazaar" -> 1500.
 */
// "dedh", "dhai" and "adha" multiply the number they come before, and that number can be
// more than one word: "dedh hazaar do sau" is 1.5 x 1000 plus 200.
const FRACTIONS = new Set([0.5, 1.5, 2.5]);
const QUARTER_MORE = 1.25;
const QUARTER_LESS = -0.25;

// "sawa" adds and "paune" takes off a quarter of the unit the number is said in: a
// quarter of a hundred in "sawa do sau" (225) and "paune do sau" (175), a quarter of a
// thousand in "sawa do hazaar" (2250), and a quarter of one when there is no round word,
// so "paune das" is 9.75. Multiplying by 1.25 gave 250 for "sawa do sau", and dividing
// the round number under it gave 7.5 for "paune das": both are a quarter of the wrong
// thing, which in a ledger is a wrong amount of money.
function quarterOf(values) {
  for (let i = values.length - 1; i >= 0; i -= 1) {
    if (values[i] >= 100) return values[i] / 4;
  }
  return 0.25;
}

function foldGroup(values) {
  if (values.length > 1 && (values[0] === QUARTER_LESS || values[0] === QUARTER_MORE)) {
    let cut = 1;
    while (cut < values.length && values[cut] < 100) cut += 1;
    if (cut < values.length) cut += 1;
    const named = values.slice(1, cut);
    const part = foldGroup(named);
    const rest = foldGroup(values.slice(cut));
    if (part === null) return rest;
    const quarter = quarterOf(named);
    const sized = values[0] === QUARTER_LESS ? part - quarter : part + quarter;
    return sized + (rest === null ? 0 : rest);
  }
  if (values.length > 1 && FRACTIONS.has(values[0])) {
    // take the number up to and including the next round word (hundred, thousand, lakh)
    let cut = 1;
    while (cut < values.length && values[cut] < 100) cut += 1;
    if (cut < values.length) cut += 1;
    const part = foldGroup(values.slice(1, cut));
    const rest = foldGroup(values.slice(cut));
    if (part === null) return rest;
    return values[0] * part + (rest === null ? 0 : rest);
  }
  let total = 0;
  let current = 0;
  let seen = false;
  for (const value of values) {
    if (value >= 1000) {
      current = (current || 1) * value;
      total += current;
      current = 0;
    } else if (value >= 100) {
      current = (current || 1) * value;
    } else {
      current += value;
    }
    seen = true;
  }
  return seen ? total + current : null;
}

function findAmounts(tokens) {
  const groups = [];
  let run = [];
  let start = -1;
  tokens.forEach((token, index) => {
    const value = tokenValue(token);
    if (value === null) {
      if (run.length) groups.push({ values: run, start, end: index });
      run = [];
      start = -1;
      return;
    }
    // Two numbers written as digits are two amounts ("250 two tickets"), not one
    // number folded together. Number words still fold: "do sau" is 200.
    const previous = index > 0 ? tokens[index - 1] : '';
    const digitThenSmall = /^\d+$/.test(previous) && Number(previous) >= 100 && value < 100;
    if (run.length && ((/^\d+$/.test(token) && /^\d+$/.test(previous)) || digitThenSmall)) {
      groups.push({ values: run, start, end: index });
      run = [];
      start = -1;
    }
    if (!run.length) start = index;
    run.push(value);
  });
  if (run.length) groups.push({ values: run, start, end: tokens.length });

  return groups
    .map((group) => {
      const amount = foldGroup(group.values);
      let hasCurrency = false;
      for (let i = group.end; i < Math.min(tokens.length, group.end + CURRENCY_AFTER); i += 1) {
        if (CURRENCY_WORDS.has(tokens[i])) hasCurrency = true;
      }
      return { amount, start: group.start, end: group.end, hasCurrency };
    })
    .filter((group) => group.amount !== null && group.amount > 0);
}

function pickAmount(groups) {
  if (!groups.length) return null;
  const withCurrency = groups.filter((group) => group.hasCurrency);
  const pool = withCurrency.length ? withCurrency : groups;
  // The amount being logged is the big number: "500 for 2 tickets", not the 2.
  return pool.reduce((best, group) => (group.amount > best.amount ? group : best));
}

function isIndicScript(word) {
  return /[^\u0000-\u024F]/.test(word);
}

/**
 * Kannada and Hindi glue suffixes onto nouns (ಆಟೋಗೆ, ಕಿರಾಣಾ ಅಂಗಡಿಗೆ), so a
 * script word matches inside a token. Latin words match whole or with a short
 * plural-ish ending, which keeps "bus" out of "business".
 */
function tokenMatches(token, word) {
  if (isIndicScript(word)) return token.includes(word);
  if (token === word) return true;
  return token.startsWith(word) && token.length - word.length <= 3;
}

function findCategory(tokens) {
  let best = null;
  for (const [category, words] of Object.entries(CATEGORIES)) {
    for (const word of words) {
      if (tokens.some((token) => tokenMatches(token, word))) {
        if (!best || word.length > best.word.length) best = { category, word };
      }
    }
  }
  return best ? best.category : 'other';
}

function findDirection(tokens) {
  if (tokens.some((token) => SPEND_WORDS.has(token))) return 'spent';
  return tokens.some((token) => INCOME_WORDS.has(token)) ? 'in' : 'spent';
}

function makeNote(tokens, amountGroup, original) {
  const kept = tokens.filter((token, index) => {
    if (amountGroup && index >= amountGroup.start && index < amountGroup.end) return false;
    return !CURRENCY_WORDS.has(token);
  });
  const note = kept.join(' ').replace(/\s+/g, ' ').trim();
  // "500" alone leaves no note: falling back to the whole line would put the
  // amount in the ledger twice, once as the amount and once as the note.
  const source = note || (amountGroup ? '' : normalize(original));
  if (!source) return '';
  return source.length > 90 ? source.slice(0, 90).replace(/\s+\S*$/, '') : source;
}

/**
 * @param {string} transcript what was said
 * @returns {{amount:number|null, direction:string, category:string, note:string,
 *            currency:string, confidence:number}}
 */
function parseEntry(transcript) {
  const text = normalize(transcript);
  const tokens = text.split(' ').filter(Boolean);
  const group = pickAmount(findAmounts(tokens));
  const amount = group ? group.amount : null;
  const category = findCategory(tokens);
  const direction = findDirection(tokens);

  let confidence = amount === null ? 0.2 : 0.7;
  if (category !== 'other') confidence += 0.1;
  if (amount !== null && Number.isInteger(amount)) confidence += 0.05;

  return {
    amount,
    direction,
    category,
    note: makeNote(tokens, group, transcript),
    currency: 'INR',
    confidence: Number(Math.min(0.95, confidence).toFixed(2)),
  };
}

module.exports = { parseEntry, normalize, foldGroup, NUMBER_WORDS, CATEGORIES };
