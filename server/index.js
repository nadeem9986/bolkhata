'use strict';

/**
 * BolKhata server. No dependencies: `node server/index.js` is the whole install.
 *
 *   GET  /api/health    which provider is running, which models
 *   POST /api/voice     audio (or typed text) -> transcript -> ledger entry
 *   POST /api/summary   entries -> week summary text -> spoken audio
 *   GET  /*             the app in public/
 */

const http = require('http');
const fs = require('fs');
const path = require('path');

const config = require('./config');
const provider = require('./provider');
const { summarize } = require('./summary');

const PUBLIC_DIR = path.join(__dirname, '..', 'public');
const CONTENT_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
  '.wav': 'audio/wav',
  '.ico': 'image/x-icon',
};

function sendJson(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > limit) {
        reject(Object.assign(new Error('Request body is too large'), { status: 413 }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (!chunks.length) return resolve({});
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      } catch {
        reject(Object.assign(new Error('Request body must be JSON'), { status: 400 }));
      }
    });
    req.on('error', reject);
  });
}

async function handleVoice(req, res) {
  const body = await readBody(req, Math.ceil((config.maxAudioBytes * 4) / 3) + 65536);
  const typedText = typeof body.typedText === 'string' ? body.typedText.trim() : '';
  const audioBase64 = typeof body.audioBase64 === 'string' ? body.audioBase64 : '';

  if (!typedText && !audioBase64) {
    return sendJson(res, 400, { error: { message: 'Send audio or typedText.' } });
  }
  if (audioBase64 && audioBase64.length > (config.maxAudioBytes * 4) / 3) {
    return sendJson(res, 413, { error: { message: 'That clip is over the 12 MB limit.' } });
  }
  // One spoken expense is a sentence. A page that sends a whole document is either
  // broken or is about to spend real money on a model call, so it is refused here.
  if (typedText.length > 500) {
    return sendJson(res, 413, { error: { message: 'That is too long for one expense. Say it in a sentence.' } });
  }

  const language = typeof body.language === 'string' ? body.language : 'auto';
  const heard = await provider.transcribe({
    typedText,
    audioBase64,
    mimeType: body.mimeType || 'audio/webm',
    language,
  });

  const languageCode =
    heard.languageCode && heard.languageCode !== 'unknown' ? heard.languageCode : 'en-IN';

  if (!heard.transcript.trim()) {
    return sendJson(res, 200, {
      transcript: '',
      languageCode,
      entry: null,
      provider: heard.provider,
      notes: ['Nothing was heard in that clip. Try again, closer to the mic.'].concat(heard.notes || []),
    });
  }

  const entry = await provider.parse(heard.transcript, languageCode);

  return sendJson(res, 200, {
    transcript: heard.transcript,
    languageCode,
    provider: heard.provider,
    entryProvider: entry.provider,
    entry: {
      amount: entry.amount,
      direction: entry.direction,
      category: entry.category,
      note: entry.note,
      currency: entry.currency,
      confidence: entry.confidence,
    },
    models: { stt: heard.model || null, chat: entry.model || null },
    notes: (heard.notes || []).concat(entry.notes || []),
  });
}

async function handleSummary(req, res) {
  const body = await readBody(req, 2 * 1024 * 1024);
  // The page sends the book oldest first, so the newest entries are at the end. Keeping the
  // first 5000 dropped everything logged after that: once someone had a book that long, the
  // week read "no spending logged this week" while they had just logged an expense. The most
  // recent entries are the ones the week is about, so those are the ones that are kept, and
  // the answer says when the book was longer than what was read.
  const all = Array.isArray(body.entries) ? body.entries : [];
  const entries = all.length > 5000 ? all.slice(-5000) : all;
  const truncated = entries.length < all.length;
  const language = config.languages[body.language] || body.language || config.defaultLanguage;

  const summary = summarize(entries, body.language || 'en');
  const payload = {
    text: summary.text,
    stats: summary.stats,
    language,
    provider: config.mode,
    audio: null,
    audioError: null,
    truncated,
    notes: truncated ? ['Only the most recent 5000 entries were counted.'] : [],
  };

  try {
    const spoken = await provider.speak(summary.text, language);
    payload.audio = {
      base64: spoken.audioBase64,
      mimeType: spoken.mimeType,
      durationSec: spoken.durationSec,
    };
    payload.notes = payload.notes.concat(spoken.notes || []);
  } catch (error) {
    // The words are still useful without the voice; say why the voice is missing.
    payload.audioError = error.message;
  }

  return sendJson(res, 200, payload);
}

function serveStatic(req, res) {
  const url = new URL(req.url, 'http://localhost');
  const requested = url.pathname === '/' ? '/index.html' : url.pathname;
  const filePath = path.join(PUBLIC_DIR, path.normalize(requested).replace(/^(\.\.[/\\])+/, ''));

  if (!filePath.startsWith(PUBLIC_DIR)) {
    res.writeHead(403).end('Forbidden');
    return;
  }

  fs.readFile(filePath, (error, data) => {
    if (error) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not found');
      return;
    }
    res.writeHead(200, {
      'Content-Type': CONTENT_TYPES[path.extname(filePath)] || 'application/octet-stream',
      'Content-Length': data.length,
      'Cache-Control': 'no-cache',
    });
    res.end(data);
  });
}

const server = http.createServer(async (req, res) => {
  const started = Date.now();
  const url = new URL(req.url, 'http://localhost');
  let status = 200;

  try {
    if (req.method === 'GET' && url.pathname === '/api/health') {
      return sendJson(res, 200, { ok: true, ...provider.info() });
    }
    if (req.method === 'POST' && url.pathname === '/api/voice') {
      return await handleVoice(req, res);
    }
    if (req.method === 'POST' && url.pathname === '/api/summary') {
      return await handleSummary(req, res);
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      status = 405;
      return sendJson(res, 405, { error: { message: `${req.method} is not allowed here.` } });
    }
    return serveStatic(req, res);
  } catch (error) {
    status = error.status || 500;
    const message =
      status === 500 ? `Something broke: ${error.message}` : error.message;
    console.error(`${req.method} ${url.pathname} -> ${status}: ${error.message}`);
    return sendJson(res, status, { error: { message } });
  } finally {
    if (url.pathname.startsWith('/api/')) {
      console.log(`${req.method} ${url.pathname} ${status} ${Date.now() - started}ms`);
    }
  }
});

if (require.main === module) {
  server.listen(config.port, () => {
    const state = config.mode === 'sarvam' ? 'live Sarvam calls' : 'stub (no SARVAM_API_KEY)';
    console.log(`BolKhata on http://localhost:${config.port} - ${state}`);
    if (config.mode === 'stub') {
      console.log('Paste a key from https://indus.sarvam.ai into .env as SARVAM_API_KEY and restart to use the real models.');
    }
  });
}

module.exports = { server };
