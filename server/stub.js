'use strict';

/**
 * The stub provider: everything the app needs, without a Sarvam key.
 *
 * It is not a fake Sarvam. It is a clearly-labelled stand-in so the whole
 * pipeline (audio in, transcript, parsed entry, spoken summary out) can be
 * built, tested and demoed before a key exists. Every response it produces
 * carries provider "stub" and a note saying what it did not do, and the UI
 * shows that to the person using it.
 */

const { parseEntry } = require('./parse');
const { toneWav } = require('./wav');

const SAMPLES = [
  'auto pe do sau diye',
  'chai twenty rupees',
  'ಟಿಫಿನ್ ಬಾಕ್ಸ್‌ಗೆ ನೂರು ರೂಪಾಯಿ',
  'bijli bill ek hazaar do sau',
  'doodh aur bread ke pachaas rupaye',
];

function detectLanguage(text) {
  if (/[\u0C80-\u0CFF]/.test(text)) return 'kn-IN';
  if (/[\u0900-\u097F]/.test(text)) return 'hi-IN';
  return 'en-IN';
}

function hash(text) {
  let value = 0;
  for (let i = 0; i < text.length; i += 1) {
    value = (value * 31 + text.charCodeAt(i)) % 100000;
  }
  return value;
}

function transcribe({ typedText, audioBase64, language }) {
  const typed = (typedText || '').trim();

  if (typed) {
    return {
      transcript: typed,
      languageCode: language && language !== 'unknown' ? language : detectLanguage(typed),
      provider: 'stub',
      model: null,
      notes: ['Stub: no speech model is running, so the text typed next to the mic was used as the transcript.'],
    };
  }

  const audioLength = audioBase64 ? audioBase64.length : 0;
  const sample = SAMPLES[hash(String(audioLength)) % SAMPLES.length];
  return {
    transcript: sample,
    languageCode: language && language !== 'unknown' ? language : detectLanguage(sample),
    provider: 'stub',
    model: null,
    notes: [
      'Stub: the audio was received (' + Math.round((audioLength * 3) / 4 / 1024) + ' KB) but nothing decoded it.',
      'The transcript below is a sample phrase, not what was said.',
    ],
  };
}

function parse(transcript) {
  const entry = parseEntry(transcript);
  return {
    ...entry,
    // the API reports "no amount heard" as 0 everywhere, so the app has one
    // shape to handle whether the reader was the stub, the rules or the model
    amount: entry.amount === null ? 0 : entry.amount,
    provider: 'stub',
    model: null,
    notes: ['Stub: the sentence was read by the offline rules parser, not the Sarvam chat model.'],
  };
}

function speak(text) {
  const audio = toneWav(text);
  return {
    audioBase64: audio.buffer.toString('base64'),
    mimeType: audio.mimeType,
    durationSec: audio.durationSec,
    provider: 'stub',
    model: null,
    notes: ['Stub: placeholder tones timed to the sentence, not Bulbul speaking it.'],
  };
}

module.exports = { transcribe, parse, speak, detectLanguage, SAMPLES };
