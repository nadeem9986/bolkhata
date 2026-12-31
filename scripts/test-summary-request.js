'use strict';

/**
 * The summary over HTTP, with a book bigger than the server keeps.
 *
 * The page sends the book oldest first, and the server used to take the first 5000 entries.
 * Once someone had logged more than that, every later expense fell off the end: the weekly
 * summary read "no spending logged this week" while they had just logged one. No server, no
 * network beyond localhost.
 */

const assert = require('assert');
const { server } = require('../server/index.js');

function day(offset) {
  const d = new Date();
  d.setDate(d.getDate() - offset);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

(async () => {
  let passed = 0;
  const total = 2;
  await new Promise((resolve) => server.listen(0, resolve));
  const base = `http://127.0.0.1:${server.address().port}`;

  try {
    // 5000 old entries, then today's. Oldest first, the way the page sends them.
    const entries = [];
    for (let i = 0; i < 5000; i += 1) {
      entries.push({ date: day(400), type: 'spent', amount: 10, category: 'food', note: 'old' });
    }
    entries.push({ date: day(0), type: 'spent', amount: 250, category: 'transport', note: 'auto' });

    const res = await fetch(`${base}/api/summary`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ entries, language: 'en' }),
    });
    const body = await res.json();

    try {
      assert.strictEqual(res.status, 200, 'the summary answers');
      assert.ok(body.stats.count >= 1, 'the newest entry is counted');
      assert.strictEqual(body.stats.total, 250, 'and the week is the 250 that was just logged');
      assert.ok(/250/.test(body.text), 'the sentence names it');
      passed += 1;
      console.log('ok   an expense logged after the 5000th entry still reaches the week');
    } catch (error) {
      console.log(`FAIL newest entry: ${error.message} (count ${body.stats && body.stats.count}, total ${body.stats && body.stats.total})`);
    }

    try {
      assert.strictEqual(body.truncated, true, 'and the answer says the book was longer than it read');
      assert.ok((body.notes || []).some((n) => /most recent/i.test(n)), 'with a note saying so');
      passed += 1;
      console.log('ok   the answer says when it only read the most recent entries');
    } catch (error) {
      console.log(`FAIL truncation note: ${error.message}`);
    }
  } finally {
    server.close();
  }

  console.log(`\n${passed}/${total} summary-request checks passed`);
  process.exit(passed === total ? 0 : 1);
})();
