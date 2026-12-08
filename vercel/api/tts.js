// Gemini text-to-speech for the online (Vercel) version, same as /api/tts in the local server.js.
//   POST /api/tts  { text, voice }  -> audio/wav
// Needs the GEMINI_API_KEY environment variable on the Vercel project.
// Finished clips are cached in the private Blob store (santa/tts/<hash>.wav), so repeats are instant.
import { get, put } from '@vercel/blob';
import { createHash } from 'node:crypto';

const MODELS = ['gemini-3.8-flash-tts', 'gemini-3.8-flash-lite-tts', 'gemini-2.5-flash-preview-tts'];
const GEMINI_25_VOICE = 'Fenrir';
const DEFAULT_VOICE = 'en-in-podcaster-1';
const CACHE_VERSION = 'v2-en-in';

const json = (obj, status = 200) => new Response(JSON.stringify(obj), {
  status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
});
const clean = (v, max) => String(v == null ? '' : v).trim().slice(0, max);

function pcmToWav(pcm, sampleRate = 24000, channels = 1, bits = 16) {
  const header = Buffer.alloc(44);
  header.write('RIFF', 0);
  header.writeUInt32LE(36 + pcm.length, 4);
  header.write('WAVE', 8);
  header.write('fmt ', 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(channels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE((sampleRate * channels * bits) / 8, 28);
  header.writeUInt16LE((channels * bits) / 8, 32);
  header.writeUInt16LE(bits, 34);
  header.write('data', 36);
  header.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([header, pcm]);
}

function voiceLanguage(v) {
  if (/^en-in-/i.test(v)) return 'en-IN';
  if (/^en-gb-/i.test(v)) return 'en-GB';
  if (/^en-ca-/i.test(v)) return 'en-CA';
  return 'en-US';
}

function santaStyle(text, v) {
  if (/^en-in-/i.test(v)) {
    if (/\bho\s*ho/i.test(text)) return 'Natural, warm, jolly 60-year-old Indian man playing Santa Claus, chuckling warmly and speaking in an authentic, conversational Indian English accent with genuine festive cheer and accurate pronunciation of Indian names.';
    if (/!/.test(text)) return 'Natural, warm, enthusiastic 60-year-old Indian man playing Santa Claus, speaking in an authentic, conversational Indian English accent with genuine celebratory warmth and accurate Indian pronunciation of names and words.';
    return 'Natural, warm, friendly 60-year-old Indian man playing Santa Claus, speaking in an authentic, unhurried Indian English accent with festive warmth and accurate Indian pronunciation of names and words.';
  }
  if (/\bho\s*ho/i.test(text)) return 'Jolly, booming Santa Claus laughing warmly with festive holiday cheer and joyful excitement.';
  if (/!/.test(text)) return 'Jolly, warm, booming Santa Claus speaking with festive holiday cheer, warmth, and cheerful enthusiasm.';
  return 'Warm, friendly, deep Santa Claus voice speaking with festive holiday spirit and natural storytelling warmth.';
}

// optional { pronunciations: { term: spoken } } map saved with the people list
async function applyPronunciations(text) {
  try {
    const r = await get('santa/people.json', { access: 'private' });
    if (!r || r.statusCode !== 200) return text;
    const map = JSON.parse(await new Response(r.stream).text()).pronunciations;
    if (!map || typeof map !== 'object') return text;
    let out = text;
    for (const [term, spoken] of Object.entries(map)) {
      const t = clean(term, 80), s = clean(spoken, 120);
      if (!t || !s) continue;
      out = out.replace(new RegExp(`\\b${t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'gi'), s);
    }
    return out;
  } catch { return text; }
}

async function callGemini(model, text, voiceId, key) {
  const is25 = model.startsWith('gemini-2.5');
  const voice = is25 && voiceId.includes('-') ? GEMINI_25_VOICE : voiceId;
  const part = is25 ? { text } : { text, speechMetadata: { style: santaStyle(text, voice) } };
  const speechConfig = { voiceConfig: { prebuiltVoiceConfig: { voiceName: voice } } };
  if (!is25) speechConfig.languageCode = voiceLanguage(voice);
  const resp = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
    body: JSON.stringify({ contents: [{ parts: [part] }], generationConfig: { responseModalities: ['AUDIO'], speechConfig } }),
    signal: AbortSignal.timeout(20000),
  });
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok) throw new Error((data.error && data.error.message) || `Gemini HTTP ${resp.status}`);
  const parts = (data.candidates && data.candidates[0] && data.candidates[0].content && data.candidates[0].content.parts) || [];
  const audio = parts.find((x) => x.inlineData && x.inlineData.data);
  if (!audio) throw new Error('No audio returned by Gemini');
  const raw = Buffer.from(audio.inlineData.data, 'base64');
  const mime = audio.inlineData.mimeType || '';
  if (/^audio\/wav/i.test(mime) || raw.slice(0, 4).toString() === 'RIFF') return raw;
  const rate = /rate=(\d+)/i.exec(mime);
  return pcmToWav(raw, rate ? +rate[1] : 24000);
}

// stream the bytes so long announcements aren't cut by the response size limit
const wavResponse = (buf, model) => new Response(new ReadableStream({
  start(c) { for (let i = 0; i < buf.length; i += 256 * 1024) c.enqueue(buf.subarray(i, i + 256 * 1024)); c.close(); },
}), { headers: { 'Content-Type': 'audio/wav', 'Cache-Control': 'no-store', 'X-TTS-Model': model } });

export async function POST(request) {
  const key = process.env.GEMINI_API_KEY;
  if (!key) return json({ error: 'GEMINI_API_KEY is not configured' }, 503);
  let b = {};
  try { b = await request.json(); } catch {}
  const text = clean(b.text, 3000);
  if (!text) return json({ error: 'Text is required' }, 400);
  const rawVoice = clean(b.voice || DEFAULT_VOICE, 80).replace(/^gemini:/, '');
  const voiceId = /^[a-z0-9-]+$/i.test(rawVoice) ? rawVoice : DEFAULT_VOICE;

  const spoken = await applyPronunciations(text);
  const hash = createHash('sha256').update(`${CACHE_VERSION}\n${voiceId}\n${spoken}`).digest('hex');
  const cachePath = `santa/tts/${hash}.wav`;
  try {
    const c = await get(cachePath, { access: 'private' });
    if (c && c.statusCode === 200) return wavResponse(Buffer.from(await new Response(c.stream).arrayBuffer()), 'cache');
  } catch {}

  let lastErr = null;
  for (const model of MODELS) {
    try {
      const wav = await callGemini(model, spoken, voiceId, key);
      await put(cachePath, wav, { access: 'private', allowOverwrite: true, addRandomSuffix: false, contentType: 'audio/wav' }).catch(() => {});
      return wavResponse(wav, model);
    } catch (e) { lastErr = e; }
  }
  return json({ error: (lastErr && lastErr.message) || 'TTS generation failed' }, 502);
}
