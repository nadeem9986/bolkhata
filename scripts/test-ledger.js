'use strict';

/**
 * Checks on the ledger carried over from nadeem9986/expense-tracker: balances,
 * the statement CSV (rounding and the formula guard), and reading a Money
 * Ledger backup file.
 */

const assert = require('assert');
const fs = require('fs');
const path = require('path');

const source = fs.readFileSync(path.join(__dirname, '..', 'public', 'ledger.js'), 'utf8');
const store = {};
const windowShim = {
  localStorage: {
    getItem: (key) => (key in store ? store[key] : null),
    setItem: (key, value) => {
      store[key] = String(value);
    },
  },
};
new Function('window', source)(windowShim);
const Ledger = windowShim.Ledger;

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

function sample() {
  return {
    members: ['Me', 'Amma'],
    txns: [
      { id: 'a', m: 0, type: 'in', amount: 1000, note: 'opening', date: '2026-12-20', ts: 1 },
      { id: 'b', m: 0, type: 'spent', amount: 0.1, note: 'tea', date: '2026-12-21', ts: 2, category: 'food' },
      { id: 'c', m: 0, type: 'spent', amount: 0.2, note: 'biscuit', date: '2026-12-21', ts: 3, category: 'food' },
      { id: 'd', m: 1, type: 'in', amount: 500, note: 'from Amma', date: '2026-12-22', ts: 4 },
    ],
  };
}

check('balance adds money in and takes spends out', () => {
  const state = sample();
  assert.strictEqual(Math.round(Ledger.balance(state, 0) * 100) / 100, 999.7);
  assert.strictEqual(Ledger.balance(state, 1), 500);
});

check('statement has the Money Ledger columns plus category', () => {
  const csv = Ledger.statementCsv(sample(), 0);
  const header = csv.split('\n')[0];
  assert.strictEqual(header, 'date,type,note,amount,balance,has_screenshot,category');
});

check('statement rounding does not leak float noise', () => {
  const csv = Ledger.statementCsv(sample(), 0);
  assert.ok(!/0\.30000000000000004/.test(csv), 'found float noise');
  assert.ok(csv.includes('999.7'), 'running balance wrong: ' + csv);
});

check('a note that would run as a formula is defused', () => {
  const state = sample();
  state.txns.push({ id: 'e', m: 0, type: 'spent', amount: 10, note: '=SUM(A1:A9)', date: '2026-12-23', ts: 5 });
  const csv = Ledger.statementCsv(state, 0);
  assert.ok(csv.includes(`"'=SUM(A1:A9)"`), csv);
});

check('a Money Ledger backup imports its people and entries', () => {
  const state = { members: ['Me'], txns: [] };
  const result = Ledger.importBackup(state, {
    app: 'money-ledger',
    version: 1,
    members: ['Me', 'Ravi'],
    txns: [
      { id: 'x', m: 1, type: 'spent', amount: 250, note: 'auto', date: '2026-12-19', ts: 9 },
      { id: 'y', m: 0, type: 'in', amount: 2000, note: 'deposit', date: '2026-12-18', ts: 8 },
    ],
    images: { x: 'data:image/jpeg;base64,AAAA' },
  });
  assert.strictEqual(result.added, 2);
  assert.deepStrictEqual(state.members, ['Me', 'Ravi']);
  assert.strictEqual(state.txns.length, 2);
  const ravi = state.txns.find((txn) => txn.id === 'x');
  assert.strictEqual(ravi.m, 1, 'Ravi entry landed on the wrong person');
  assert.strictEqual(ravi.category, 'other', 'old entries get the other category');
});

check('an entry with no matching person is dropped, not charged to the first person', () => {
  const state = { members: ['Me'], txns: [] };
  const result = Ledger.importBackup(state, {
    app: 'money-ledger',
    members: ['Me', 'Ravi'],
    txns: [
      { id: 'ok', m: 1, type: 'spent', amount: 250, note: 'auto', date: '2026-12-19', ts: 9 },
      { id: 'ghost', m: 9, type: 'spent', amount: 500, note: 'no such person', date: '2026-12-19', ts: 10 },
      { id: 'null', m: null, type: 'spent', amount: 300, note: 'missing index', date: '2026-12-19', ts: 11 },
    ],
  });
  assert.strictEqual(result.added, 1);
  assert.strictEqual(result.skippedPeople, 2);
  assert.strictEqual(state.txns.length, 1);
  assert.strictEqual(state.txns[0].m, 1);
});

check('a blank name in a backup does not become an empty person', () => {
  const state = { members: ['Me'], txns: [] };
  Ledger.importBackup(state, {
    app: 'money-ledger',
    members: ['Me', '   ', ''],
    txns: [{ id: 'p', m: 0, type: 'spent', amount: 5, note: 'x', date: '2026-12-19', ts: 1 }],
  });
  assert.deepStrictEqual(state.members, ['Me']);
});

check('importing the same backup twice adds nothing', () => {
  const state = { members: ['Me'], txns: [] };
  const payload = {
    app: 'money-ledger',
    members: ['Me'],
    txns: [{ id: 'z', m: 0, type: 'spent', amount: 5, note: 'x', date: '2026-12-19', ts: 1 }],
  };
  Ledger.importBackup(state, payload);
  const again = Ledger.importBackup(state, payload);
  assert.strictEqual(again.added, 0);
  assert.strictEqual(state.txns.length, 1);
});

check('a file that is not a backup is refused', () => {
  assert.throws(() => Ledger.importBackup({ members: [], txns: [] }, { app: 'other' }));
});

check('state survives a save and load round trip', () => {
  const state = sample();
  Ledger.save(state);
  const back = Ledger.load();
  assert.deepStrictEqual(back.members, state.members);
  assert.strictEqual(back.txns.length, state.txns.length);
});

check('the demo rows fill the screen and stay out of the saved book', () => {
  const state = Ledger.defaults();
  Ledger.seedDemo(state);
  assert.strictEqual(state.txns.length, 5, 'the seed should put five rows on screen');
  Ledger.save(state);
  const saved = JSON.parse(store[Ledger.STORAGE_KEY]);
  assert.strictEqual(saved.txns.length, 0, 'no sample row may reach the book');
  state.txns.push({ id: 'real', m: 0, type: 'spent', amount: 250, note: 'chai', category: 'food', date: '2026-12-27', ts: Date.now() });
  Ledger.save(state);
  const after = JSON.parse(store[Ledger.STORAGE_KEY]);
  assert.strictEqual(after.txns.length, 1, 'the real entry is saved');
  assert.strictEqual(after.txns[0].note, 'chai');
});

check('a backup cannot import a negative amount or a zero entry', () => {
  const state = Ledger.defaults();
  const result = Ledger.importBackup(state, {
    app: 'money-ledger',
    members: ['Me'],
    txns: [
      { m: 0, type: 'spent', amount: -500, note: 'refund', date: '2026-12-26', ts: 1 },
      { m: 0, type: 'spent', amount: 'abc', note: 'junk', date: '2026-12-26', ts: 2 },
      { m: 0, type: 'spent', amount: 250, note: 'ok', date: '2026-12-26', ts: 3 },
    ],
  });
  assert.strictEqual(result.added, 2, 'the junk row is skipped');
  assert.deepStrictEqual(state.txns.map((t) => t.amount), [500, 250]);
});

// The total is counted, not written down: a fixed "/10" went on saying 10 after more
// checks were added, and a failing check still exited 0 because only passes were counted.
console.log(`\n${passed}/${passed + failed} ledger checks passed`);
process.exit(failed ? 1 : 0);
