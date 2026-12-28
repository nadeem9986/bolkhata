'use strict';

/**
 * Checks on the week summary: the figure it speaks has to be the figure in the ledger.
 * The ledger keeps rupees and paise (nadeem9986/expense-tracker shows them), so a
 * summary that rounds to whole rupees says a number the person never logged.
 */

const assert = require('assert');
const path = require('path');
const { statsFor, buildText } = require(path.join(__dirname, '..', 'server', 'summary.js'));

let passed = 0;
let failed = 0;
function check(name, fn) {
  try {
    fn();
    passed += 1;
    console.log(`ok   ${name}`);
  } catch (error) {
    failed += 1;
    console.log(`FAIL ${name}: ${error.message}`);
  }
}

const NOW = new Date('2026-12-28T10:00:00+05:30');
const entry = (date, amount, category, note) => ({ date, amount, type: 'spent', category, note });

check('a week of paise adds up to the ledger total, not a rounded one', () => {
  const entries = [
    entry('2026-12-27', 10.5, 'food', 'tea'),
    entry('2026-12-27', 10.5, 'food', 'tea'),
    entry('2026-12-26', 0.75, 'other', 'parking'),
  ];
  const stats = statsFor(entries, NOW);
  assert.strictEqual(stats.total, 21.75, 'total is ' + stats.total);
  assert.ok(buildText(stats, 'en').includes('₹21.75'), buildText(stats, 'en'));
});

check('the biggest spend keeps its paise in the sentence', () => {
  const stats = statsFor([entry('2026-12-27', 40.4, 'food', 'lunch'), entry('2026-12-27', 0.6, 'other', 'auto')], NOW);
  assert.strictEqual(stats.biggest.amount, 40.4);
  assert.ok(buildText(stats, 'en').includes('₹40.40'), buildText(stats, 'en'));
});

check('the top category keeps its paise too', () => {
  const stats = statsFor([entry('2026-12-27', 10.25, 'food', 'tea'), entry('2026-12-27', 10.25, 'food', 'tea'), entry('2026-12-27', 1, 'other', 'auto')], NOW);
  assert.strictEqual(stats.topCategory.total, 20.5);
  assert.ok(/Food took the most: ₹20\.50/.test(buildText(stats, 'en')), buildText(stats, 'en'));
});

check('the change from last week is spoken in paise', () => {
  const entries = [entry('2026-12-20', 100.25, 'food', 'last week'), entry('2026-12-27', 100.5, 'food', 'this week')];
  const stats = statsFor(entries, NOW);
  assert.strictEqual(stats.delta, 0.25);
  assert.ok(buildText(stats, 'en').includes('₹0.25 more'), buildText(stats, 'en'));
});

check('money coming in is not spending, and a broken row does not break the answer', () => {
  const entries = [entry('2026-12-27', 50, 'food', 'tea'), { date: '2026-12-27', amount: 900, type: 'in', note: 'salary' }, null, { date: '2026-12-27', amount: 'abc', type: 'spent' }];
  const stats = statsFor(entries, NOW);
  assert.strictEqual(stats.total, 50);
  assert.strictEqual(stats.count, 1);
});

check('an empty week says so instead of reading out zero', () => {
  const stats = statsFor([], NOW);
  assert.strictEqual(stats.count, 0);
  assert.ok(/No spending logged/.test(buildText(stats, 'en')), buildText(stats, 'en'));
});

console.log(`\n${passed}/${passed + failed} summary checks passed`);
process.exit(failed ? 1 : 0);
