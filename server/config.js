'use strict';

/**
 * The one place Sarvam is configured.
 *
 * Nothing else in the app reads process.env or knows a model name. Paste a key
 * into .env (SARVAM_API_KEY=...) and restart: every call switches from the stub
 * to the real models. Set SARVAM_MODE=stub to force the stub while a key is
 * present (useful for tests and demos without spending credits).
 */

const fs = require('fs');
const path = require('path');

function loadDotEnv() {
  const file = path.join(__dirname, '..', '.env');
  if (!fs.existsSync(file)) return;
  for (const raw of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq < 1) continue;
    const key = line.slice(0, eq).trim();
    let value = line.slice(eq + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (!(key in process.env)) process.env[key] = value;
  }
}

loadDotEnv();

const apiKey = (process.env.SARVAM_API_KEY || '').trim();
const forced = (process.env.SARVAM_MODE || '').trim().toLowerCase();

let mode = apiKey ? 'sarvam' : 'stub';
if (forced === 'stub' || forced === 'sarvam') mode = forced;
if (mode === 'sarvam' && !apiKey) {
  throw new Error('SARVAM_MODE=sarvam needs SARVAM_API_KEY in .env');
}

const config = {
  port: Number(process.env.PORT || 3000),
  mode,
  apiKey,
  baseUrl: (process.env.SARVAM_BASE_URL || 'https://api.sarvam.ai').replace(/\/$/, ''),

  // Speech to text: POST /speech-to-text. saaras:v4 is the current model per
  // https://docs.sarvam.ai/api-reference/speech-to-text/transcribe
  sttModel: process.env.SARVAM_STT_MODEL || 'saaras:v4',

  // Sentence -> structured entry: POST /v2/chat/completions, JSON schema output.
  chatModel: process.env.SARVAM_CHAT_MODEL || 'sarvam-105b',

  // Summary voice: POST /text-to-speech. bulbul:v4-flash is the docs'
  // recommendation for new integrations; bulbul:v3 with speaker "shubh" is the
  // drop-in fallback if the v4 persona names give a 400.
  ttsModel: process.env.SARVAM_TTS_MODEL || 'bulbul:v4-flash',
  ttsSpeaker: process.env.SARVAM_TTS_SPEAKER || 'shubh_enhi_ads',

  languages: {
    kn: 'kn-IN',
    hi: 'hi-IN',
    en: 'en-IN',
  },
  defaultLanguage: 'kn-IN',

  maxAudioBytes: 12 * 1024 * 1024,
  timeoutMs: Number(process.env.SARVAM_TIMEOUT_MS || 30000),
};

module.exports = config;
