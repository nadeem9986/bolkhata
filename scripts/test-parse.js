'use strict';

/**
 * Checks on the offline reader: the one that runs when there is no key, and
 * when a Sarvam call fails. No server, no network.
 */

const assert = require('assert');
const { parseEntry } = require('../server/parse');

const cases = [
  // text, amount, category, direction
  ['auto pe do sau diye', 200, 'transport', 'spent'],
  ['chai twenty rupees', 20, 'food', 'spent'],
  ['ಟಿಫಿನ್ ಬಾಕ್ಸ್‌ಗೆ ನೂರು ರೂಪಾಯಿ', 100, 'food', 'spent'],
  ['ಆಟೋಗೆ ಇನ್ನೂರು ರೂಪಾಯಿ', 200, 'transport', 'spent'],
  ['bijli bill ek hazaar do sau', 1200, 'bills', 'spent'],
  ['दूध और ब्रेड के पचास रुपये', 50, 'groceries', 'spent'],
  ['doodh aur bread ke pachaas rupaye', 50, 'groceries', 'spent'],
  ['dawai ke dhai sau', 250, 'health', 'spent'],
  ['auto ke liye dedh sau diye', 150, 'transport', 'spent'],
  // "sawa" adds a quarter of the unit the number is said in: "sawa do sau" is two hundred
  // and a quarter of a hundred (225), and "sawa do hazaar" is 2250. Multiplying by 1.25
  // gave 250, which is the price of two hundred and fifty.
  ['sawa do sau ka auto', 225, 'transport', 'spent'],
  ['sawa do hazaar ka rent', 2250, 'rent', 'spent'],
  ['sawa do lakh ka deposit', 225000, 'other', 'in'],
  // the same word spelled "sava": it was not in the word list, so the amount lost its quarter
  ['sava sau chai', 125, 'food', 'spent'],
  ['sava lakh deposit', 125000, 'other', 'in'],
  // "paune" is the other half of the same idiom: a quarter short of the round number,
  // not three quarters of it
  ['paune do sau ka chai', 175, 'food', 'spent'],
  ['paune do hazaar ka rent', 1750, 'rent', 'spent'],
  ['paune sau ka auto', 75, 'transport', 'spent'],
  // the quarter comes off the unit, so a number with no round word in it loses a quarter
  // of one: "paune das" is 9.75, not 7.5, and "paune barah sau" is 1175, not 950.
  ['paune das rupaye ki chai', 9.75, 'food', 'spent'],
  ['paune barah sau ka rent', 1175, 'rent', 'spent'],
  ['dhai do hazaar ka rent', 5000, 'rent', 'spent'],
  ['dedh hazaar do sau ka petrol', 1700, 'transport', 'spent'],
  ['movie ticket do sau pachaas', 250, 'fun', 'spent'],
  ['ಕಿರಾಣಾ ಅಂಗಡಿಗೆ ಮುನ್ನೂರು', 300, 'groceries', 'spent'],
  ['mobile recharge ₹१९९', 199, 'bills', 'spent'],
  ['salary mila pandrah hazaar', 15000, 'other', 'in'],
  ['Ravi se paanch sau mile', 500, 'other', 'in'],
  ['bike petrol ek sau bees', 120, 'transport', 'spent'],
  ['shoes for 2 thousand', 2000, 'shopping', 'spent'],
  // amounts written the way people type them: thousands separators, decimals, a k suffix
  ['auto 1,200', 1200, 'transport', 'spent'],
  ['rent 15,000 paid by upi', 15000, 'rent', 'spent'],
  ['bescom bill 1234.50', 1234.5, 'bills', 'spent'],
  ['snacks 99.99', 99.99, 'food', 'spent'],
  ['paid 1.5k for petrol', 1500, 'transport', 'spent'],
  ['petrol 2k', 2000, 'transport', 'spent'],
  ['movie 250 two tickets', 250, 'fun', 'spent'],
  ['500 for 2 movie tickets', 500, 'fun', 'spent'],
  ['chai 10 and biscuit 20', 20, 'food', 'spent'],
  ['paid 1 lakh for deposit', 100000, 'other', 'spent'],
  ['salary 50k', 50000, 'other', 'in'],
  ['received deposit 5000', 5000, 'other', 'in'],
  // the buying verbs, in all three languages: a week of shopping said "bought" and the
  // category came back as "other", so the summary never named shopping
  ['bought 1.5k worth of books', 1500, 'shopping', 'spent'],
  ['buy 300 shoes', 300, 'shopping', 'spent'],
  ['खरीद 500', 500, 'shopping', 'spent'],
  ['ಖರೀದಿ 400', 400, 'shopping', 'spent'],
  // and the word that must not be caught by them
  ['booked 250 cab', 250, 'transport', 'spent'],
];

let passed = 0;
for (const [text, amount, category, direction] of cases) {
  const entry = parseEntry(text);
  try {
    assert.strictEqual(entry.amount, amount, `amount for "${text}"`);
    assert.strictEqual(entry.category, category, `category for "${text}"`);
    assert.strictEqual(entry.direction, direction, `direction for "${text}"`);
    assert.ok(entry.note.length > 0, `note for "${text}"`);
    passed += 1;
    console.log(`ok   ${text} -> ₹${entry.amount} · ${entry.category} · ${entry.direction}`);
  } catch (error) {
    console.log(`FAIL ${text}: ${error.message} (got ₹${entry.amount} · ${entry.category} · ${entry.direction})`);
  }
}

// A sentence with no amount must not invent one.
const empty = parseEntry('went to the shop');
try {
  assert.strictEqual(empty.amount, null);
  assert.ok(empty.confidence <= 0.3);
  passed += 1;
  console.log('ok   no amount said -> amount null, low confidence');
} catch (error) {
  console.log(`FAIL no-amount case: ${error.message}`);
}

console.log(`\n${passed}/${cases.length + 1} parser checks passed`);
process.exit(passed === cases.length + 1 ? 0 : 1);
