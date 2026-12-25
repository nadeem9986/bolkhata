'use strict';

/**
 * The real Sarvam calls. Three endpoints, one per product:
 *
 *   Saaras  POST /speech-to-text          audio  -> transcript
 *   chat    POST /v2/chat/completions     text   -> structured entry (JSON schema)
 *   Bulbul  POST /text-to-speech          text   -> WAV, base64 in `audios`
 *
 * Endpoints, field names and model ids follow
 * https://docs.sarvam.ai/api-reference/speech-to-text/transcribe,
 * https://docs.sarvam.ai/api-reference/chat/chat-completions-v2 and
 * https://docs.sarvam.ai/api-reference/text-to-speech/convert
 * (read 2026-12-25). Auth is the `api-subscription-key` header on all three.
 */

const config = require('./config');

class SarvamError extends Error {
  constructor(message, status, body) {
    super(message);
    this.name = 'SarvamError';
    this.status = status;
    this.body = body;
  }
}

function authHeaders() {
  return { 'api-subscription-key': config.apiKey };
}

async function call(url, options) {
  let response;
  try {
    response = await fetch(url, { ...options, signal: AbortSignal.timeout(config.timeoutMs) });
  } catch (error) {
    throw new SarvamError(`Could not reach Sarvam (${error.message})`, 0, null);
  }
  const text = await response.text();
  let body = null;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = { raw: text };
  }
  if (!response.ok) {
    const detail =
      (body && body.error && (body.error.message || body.error.code)) ||
      (body && body.detail) ||
      text.slice(0, 200);
    // 403 is a bad or missing key on the speech, text and chat APIs; 402 is no
    // credits left, which retrying will not fix.
    const hint =
      response.status === 403
        ? ' Check SARVAM_API_KEY in .env.'
        : response.status === 402
          ? ' The Sarvam account has no credits left.'
          : '';
    throw new SarvamError(`Sarvam returned ${response.status}: ${detail}.${hint}`, response.status, body);
  }
  return body;
}

/**
 * @param {Buffer} audio
 * @param {{mimeType?:string, languageCode?:string, filename?:string}} options
 */
async function transcribe(audio, options = {}) {
  const form = new FormData();
  const blob = new Blob([audio], { type: options.mimeType || 'audio/webm' });
  form.append('file', blob, options.filename || 'clip.webm');
  form.append('model', config.sttModel);
  form.append('language_code', options.languageCode || 'unknown');
  form.append('mode', 'transcribe');

  const body = await call(`${config.baseUrl}/speech-to-text`, {
    method: 'POST',
    headers: authHeaders(),
    body: form,
  });

  return {
    transcript: (body && body.transcript) || '',
    languageCode: (body && body.language_code) || options.languageCode || 'unknown',
    provider: 'sarvam',
    model: config.sttModel,
    requestId: body && body.request_id,
    notes: [],
  };
}

const ENTRY_SCHEMA = {
  type: 'object',
  properties: {
    amount: { type: 'number', description: 'Amount in rupees. 0 if no amount was said.' },
    direction: { type: 'string', enum: ['spent', 'in'] },
    category: {
      type: 'string',
      enum: ['food', 'transport', 'groceries', 'bills', 'health', 'rent', 'fun', 'shopping', 'other'],
    },
    note: { type: 'string', description: 'Short English note, at most 8 words.' },
    currency: { type: 'string' },
    confidence: { type: 'number' },
  },
  required: ['amount', 'direction', 'category', 'note', 'currency', 'confidence'],
  additionalProperties: false,
};

const SYSTEM_PROMPT = [
  'You turn one spoken expense line from India into a single ledger entry.',
  'The speaker may use Kannada, Hindi, English, or a mix, written in any script.',
  'Numbers may be spoken as words: "do sau" is 200, "dedh hazaar" is 1500,',
  '"dhai sau" is 250, "innooru" is 200. Rupees are the currency.',
  'direction is "spent" when money went out and "in" when money was received.',
  'category must be one of: food, transport, groceries, bills, health, rent, fun, shopping, other.',
  'Write the note in English, short and plain, naming what was bought.',
  'If no amount was said, return amount 0 and a confidence below 0.3.',
].join(' ');

async function parse(transcript, language = 'en-IN') {
  const body = await call(`${config.baseUrl}/v2/chat/completions`, {
    method: 'POST',
    headers: { ...authHeaders(), 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: config.chatModel,
      temperature: 0.1,
      max_tokens: 400,
      messages: [
        { role: 'system', content: SYSTEM_PROMPT },
        { role: 'user', content: `Language hint: ${language}\nSentence: ${transcript}` },
      ],
      response_format: {
        type: 'json_schema',
        json_schema: { name: 'expense_entry', strict: true, schema: ENTRY_SCHEMA },
      },
    }),
  });

  const content =
    body && body.choices && body.choices[0] && body.choices[0].message
      ? body.choices[0].message.content
      : '';
  let entry;
  try {
    entry = JSON.parse(content);
  } catch {
    throw new SarvamError('The chat model did not return JSON for this sentence.', 0, content);
  }

  return {
    amount: Number(entry.amount) || 0,
    direction: entry.direction === 'in' ? 'in' : 'spent',
    category: entry.category || 'other',
    note: String(entry.note || '').slice(0, 120),
    currency: entry.currency || 'INR',
    confidence: Number(entry.confidence) || 0,
    provider: 'sarvam',
    model: config.chatModel,
    notes: [],
  };
}

async function speak(text, language = 'kn-IN') {
  const body = await call(`${config.baseUrl}/text-to-speech`, {
    method: 'POST',
    headers: { ...authHeaders(), 'Content-Type': 'application/json' },
    body: JSON.stringify({
      text: text.slice(0, 2500),
      language_code: language,
      speaker: config.ttsSpeaker,
      model: config.ttsModel,
      speech_sample_rate: 22050,
    }),
  });

  const audioBase64 = body && Array.isArray(body.audios) ? body.audios[0] : null;
  if (!audioBase64) throw new SarvamError('Sarvam returned no audio for the summary.', 0, body);

  const buffer = Buffer.from(audioBase64, 'base64');
  return {
    audioBase64,
    mimeType: 'audio/wav',
    durationSec: null,
    bytes: buffer.length,
    provider: 'sarvam',
    model: config.ttsModel,
    requestId: body.request_id,
    notes: [],
  };
}

module.exports = { transcribe, parse, speak, SarvamError };
