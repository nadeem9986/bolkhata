'use strict';

/**
 * Makes a short WAV clip to feed the pipeline in tests and demos, so the proof
 * does not depend on anyone's microphone. It is a tone, not speech: with a real
 * key Saaras would hear nothing in it, which is why the stub proof sends typed
 * text alongside and says so.
 */

const fs = require('fs');
const path = require('path');
const { toneWav } = require('../server/wav');

function makeClip(seconds = 2.4) {
  const characters = Math.round((seconds / 0.06) | 0);
  return toneWav('x'.repeat(characters)).buffer;
}

if (require.main === module) {
  const outDir = path.join(__dirname, '..', 'proof-output');
  fs.mkdirSync(outDir, { recursive: true });
  const target = path.join(outDir, 'test-clip.wav');
  fs.writeFileSync(target, makeClip());
  console.log(`Wrote ${target} (${fs.statSync(target).size} bytes)`);
}

module.exports = { makeClip };
