'use strict';

/**
 * A small WAV writer, used by the stub voice.
 *
 * With no Sarvam key there is no Bulbul to speak the summary, but the pipeline
 * still has to hand back real, playable audio so the round trip is honest. This
 * makes a quiet four-note pattern, one note per syllable-ish chunk of the text,
 * so the clip's length tracks the sentence. It is a placeholder and says so.
 */

const SAMPLE_RATE = 16000;
const NOTES = [392, 440, 494, 523]; // G4 A4 B4 C5

function header(dataBytes, sampleRate) {
  const buf = Buffer.alloc(44);
  buf.write('RIFF', 0, 'ascii');
  buf.writeUInt32LE(36 + dataBytes, 4);
  buf.write('WAVE', 8, 'ascii');
  buf.write('fmt ', 12, 'ascii');
  buf.writeUInt32LE(16, 16); // PCM chunk size
  buf.writeUInt16LE(1, 20); // PCM
  buf.writeUInt16LE(1, 22); // mono
  buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(sampleRate * 2, 28); // byte rate
  buf.writeUInt16LE(2, 32); // block align
  buf.writeUInt16LE(16, 34); // bits per sample
  buf.write('data', 36, 'ascii');
  buf.writeUInt32LE(dataBytes, 40);
  return buf;
}

function toneWav(text) {
  const clean = String(text || '').trim();
  const seconds = Math.max(1.2, Math.min(20, clean.length * 0.06));
  const frames = Math.round(SAMPLE_RATE * seconds);
  const pcm = Buffer.alloc(frames * 2);
  const noteLength = 0.18;

  for (let i = 0; i < frames; i += 1) {
    const t = i / SAMPLE_RATE;
    const step = Math.floor(t / noteLength);
    const freq = NOTES[step % NOTES.length];
    const local = t - step * noteLength;
    // soft attack and decay so the notes do not click
    const attack = Math.min(1, local / 0.02);
    const decay = Math.max(0, 1 - local / noteLength);
    const envelope = attack * decay;
    const sample = Math.sin(2 * Math.PI * freq * t) * 0.18 * envelope;
    pcm.writeInt16LE(Math.round(sample * 32767), i * 2);
  }

  return {
    buffer: Buffer.concat([header(pcm.length, SAMPLE_RATE), pcm]),
    mimeType: 'audio/wav',
    sampleRate: SAMPLE_RATE,
    durationSec: Number(seconds.toFixed(2)),
  };
}

module.exports = { toneWav, SAMPLE_RATE };
