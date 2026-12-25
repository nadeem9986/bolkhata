'use strict';

/**
 * Picks who does the work: the stub or the real Sarvam calls.
 *
 * One rule that matters: speech to text never falls back. If the key is set and
 * Saaras fails, the person sees the error instead of a made-up transcript. The
 * parse step may fall back to the offline rules parser, and it says so in the
 * response so the UI can label the entry.
 */

const config = require('./config');
const stub = require('./stub');
const sarvam = require('./sarvam');

function info() {
  return {
    mode: config.mode,
    live: config.mode === 'sarvam',
    models:
      config.mode === 'sarvam'
        ? { stt: config.sttModel, chat: config.chatModel, tts: config.ttsModel }
        : { stt: null, chat: null, tts: null },
    languages: config.languages,
    defaultLanguage: config.defaultLanguage,
  };
}

async function transcribe(input) {
  if (config.mode === 'stub') return stub.transcribe(input);

  const audio = Buffer.from(input.audioBase64 || '', 'base64');
  if (!audio.length) {
    throw new sarvam.SarvamError(
      'No audio was sent. Record a clip, or type the sentence and use the text path.',
      400,
      null
    );
  }
  return sarvam.transcribe(audio, {
    mimeType: input.mimeType,
    languageCode: input.language && input.language !== 'auto' ? input.language : 'unknown',
  });
}

async function parse(transcript, language) {
  if (config.mode === 'stub') return stub.parse(transcript);
  try {
    return await sarvam.parse(transcript, language);
  } catch (error) {
    const fallback = stub.parse(transcript);
    return {
      ...fallback,
      provider: 'rules',
      notes: [
        `The Sarvam chat call failed (${error.message}), so the offline rules parser read this sentence instead.`,
        'Check the entry before saving.',
      ],
    };
  }
}

async function speak(text, language) {
  if (config.mode === 'stub') return stub.speak(text);
  return sarvam.speak(text, language);
}

module.exports = { info, transcribe, parse, speak };
