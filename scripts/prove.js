'use strict';

/**
 * End-to-end proof of the pipeline with the stub: audio in, transcript,
 * parsed entry, ledger entries, spoken summary out.
 *
 *   node scripts/prove.js
 *
 * It starts its own server on a spare port with SARVAM_MODE=stub, so it never
 * touches a real key or a real ledger. Exit code 0 means every check passed.
 */

const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const { makeClip } = require('./make-clip');

const PORT = Number(process.env.PROOF_PORT || 3199);
const BASE = `http://127.0.0.1:${PORT}`;
const OUT = path.join(__dirname, '..', 'proof-output');

const results = [];
function check(name, condition, detail) {
  results.push({ name, pass: Boolean(condition), detail });
  const mark = condition ? 'PASS' : 'FAIL';
  console.log(`${mark}  ${name}${detail ? '  — ' + detail : ''}`);
}

function dayKey(daysAgo) {
  const d = new Date();
  d.setDate(d.getDate() - daysAgo);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

async function post(route, body) {
  const response = await fetch(BASE + route, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = await response.json();
  return { status: response.status, data };
}

async function waitForServer(timeoutMs = 8000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(BASE + '/api/health');
      if (response.ok) return await response.json();
    } catch {
      /* not up yet */
    }
    await new Promise((resolve) => setTimeout(resolve, 120));
  }
  throw new Error('The server did not come up.');
}

async function main() {
  fs.mkdirSync(OUT, { recursive: true });

  const server = spawn(process.execPath, [path.join(__dirname, '..', 'server', 'index.js')], {
    env: { ...process.env, PORT: String(PORT), SARVAM_MODE: 'stub' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  server.stdout.on('data', (chunk) => process.stdout.write(`  server | ${chunk}`));
  server.stderr.on('data', (chunk) => process.stderr.write(`  server! ${chunk}`));

  let exitCode = 1;
  try {
    const health = await waitForServer();
    check('server is up', health.ok === true, `mode=${health.mode}`);

    /* 1. audio really travels: a WAV goes up, a transcript comes back */
    const clip = makeClip(2.4);
    fs.writeFileSync(path.join(OUT, 'test-clip.wav'), clip);
    const audio = await post('/api/voice', {
      audioBase64: clip.toString('base64'),
      mimeType: 'audio/wav',
      language: 'auto',
    });
    check(
      'audio uploaded and answered',
      audio.status === 200 && typeof audio.data.transcript === 'string' && audio.data.transcript.length > 0,
      `${clip.length} bytes up, transcript "${audio.data.transcript}"`
    );
    check(
      'the stub says it did not decode the audio',
      (audio.data.notes || []).some((note) => /nothing decoded it|not what was said/i.test(note)),
      (audio.data.notes || [])[0] || ''
    );

    /* 2. the three languages, through the same endpoint */
    const cases = [
      { text: 'auto pe do sau diye', amount: 200, category: 'transport', direction: 'spent', label: 'English/Hindi mix' },
      { text: 'chai twenty rupees', amount: 20, category: 'food', direction: 'spent', label: 'English' },
      { text: 'ಟಿಫಿನ್ ಬಾಕ್ಸ್‌ಗೆ ನೂರು ರೂಪಾಯಿ', amount: 100, category: 'food', direction: 'spent', label: 'Kannada' },
      { text: 'bijli bill ek hazaar do sau', amount: 1200, category: 'bills', direction: 'spent', label: 'Hindi' },
      { text: 'doodh aur bread ke pachaas rupaye', amount: 50, category: 'groceries', direction: 'spent', label: 'Hindi' },
      { text: 'salary mila pandrah hazaar', amount: 15000, category: 'other', direction: 'in', label: 'money in' },
      { text: 'auto ke liye dedh sau diye', amount: 150, category: 'transport', direction: 'spent', label: 'spoken fraction' },
    ];

    for (const item of cases) {
      const response = await post('/api/voice', { typedText: item.text, language: 'auto' });
      const entry = response.data.entry || {};
      check(
        `parsed ${item.label}: "${item.text}"`,
        entry.amount === item.amount && entry.category === item.category && entry.direction === item.direction,
        `got ₹${entry.amount} · ${entry.category} · ${entry.direction} · note "${entry.note}"`
      );
    }

    /* 3. the week summary, spoken */
    const entries = [
      { amount: 200, type: 'spent', category: 'transport', note: 'auto ride', date: dayKey(0) },
      { amount: 100, type: 'spent', category: 'food', note: 'tiffin box', date: dayKey(1) },
      { amount: 1200, type: 'spent', category: 'bills', note: 'electricity bill', date: dayKey(2) },
      { amount: 50, type: 'spent', category: 'groceries', note: 'milk and bread', date: dayKey(3) },
      { amount: 300, type: 'spent', category: 'health', note: 'tablets', date: dayKey(5) },
      { amount: 1000, type: 'spent', category: 'rent', note: 'last week', date: dayKey(10) },
    ];

    const english = await post('/api/summary', { entries, language: 'en' });
    const englishText = english.data.text || '';
    check(
      'summary adds up the week: ₹1,850 over 5 entries',
      englishText.includes('1,850') && englishText.includes('5 entries'),
      englishText
    );
    check(
      'summary names the biggest and the top category',
      englishText.includes('1,200') && /Bills took the most/.test(englishText),
      ''
    );
    check(
      'summary compares with last week (₹1,000 -> ₹850 more)',
      /850 more than last week/.test(englishText),
      ''
    );

    const audioOut = english.data.audio;
    check('summary came back as audio', Boolean(audioOut && audioOut.base64), audioOut ? `${Math.round((audioOut.base64.length * 3) / 4)} bytes` : 'none');
    if (audioOut && audioOut.base64) {
      const bytes = Buffer.from(audioOut.base64, 'base64');
      const wavPath = path.join(OUT, 'summary-en.wav');
      fs.writeFileSync(wavPath, bytes);
      check(
        'that audio is a real WAV file',
        bytes.slice(0, 4).toString('ascii') === 'RIFF' && bytes.slice(8, 12).toString('ascii') === 'WAVE',
        `${bytes.length} bytes at ${wavPath}`
      );
      check(
        'clip length follows the sentence',
        bytes.length > 20000,
        `${(bytes.length / 32000).toFixed(1)}s for ${englishText.length} characters`
      );
    }

    const kannada = await post('/api/summary', { entries, language: 'kn' });
    check(
      'summary in Kannada',
      /[\u0C80-\u0CFF]/.test(kannada.data.text || '') && Boolean(kannada.data.audio),
      (kannada.data.text || '').slice(0, 80)
    );
    if (kannada.data.audio) {
      fs.writeFileSync(
        path.join(OUT, 'summary-kn.wav'),
        Buffer.from(kannada.data.audio.base64, 'base64')
      );
    }

    const hindi = await post('/api/summary', { entries, language: 'hi' });
    check(
      'summary in Hindi',
      /[\u0900-\u097F]/.test(hindi.data.text || '') && Boolean(hindi.data.audio),
      (hindi.data.text || '').slice(0, 80)
    );
    if (hindi.data.audio) {
      fs.writeFileSync(
        path.join(OUT, 'summary-hi.wav'),
        Buffer.from(hindi.data.audio.base64, 'base64')
      );
    }

    /* 4. the edges */
    const empty = await post('/api/summary', { entries: [], language: 'en' });
    check(
      'an empty week says so instead of reading zero',
      /No spending logged this week/.test(empty.data.text || ''),
      empty.data.text
    );

    const nothing = await post('/api/voice', {});
    check('an empty request is refused, not crashed', nothing.status === 400, `status ${nothing.status}`);

    const garbage = await post('/api/voice', { typedText: 'hmm' });
    check(
      'a sentence with no amount comes back with amount 0 and low confidence',
      garbage.data.entry && garbage.data.entry.amount === 0 && garbage.data.entry.confidence <= 0.3,
      `amount ${garbage.data.entry && garbage.data.entry.amount}, confidence ${garbage.data.entry && garbage.data.entry.confidence}`
    );

    const passed = results.filter((result) => result.pass).length;
    console.log(`\n${passed}/${results.length} checks passed`);
    console.log(`Artifacts in ${OUT}`);
    exitCode = passed === results.length ? 0 : 1;

    fs.writeFileSync(
      path.join(OUT, 'prove.json'),
      JSON.stringify({ at: new Date().toISOString(), mode: 'stub', passed, total: results.length, results }, null, 2)
    );
  } catch (error) {
    console.error('PROOF FAILED:', error.message);
    exitCode = 1;
  } finally {
    server.kill();
  }

  process.exit(exitCode);
}

main();
