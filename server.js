// Santa Celebration App - zero-dependency local server
// Run:  node server.js   then open http://localhost:3000 (stage) and http://localhost:3000/admin (admin)
const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');

const PORT = process.env.PORT || 3000;
const PUBLIC = path.join(__dirname, 'public');
const DATA = path.join(__dirname, 'data', 'people.json');

function loadEnv() {
  try {
    const raw = fs.readFileSync(path.join(__dirname, '.env'), 'utf8');
    for (const line of raw.split(/\r?\n/)) {
      const m = /^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/.exec(line);
      if (!m || m[1] in process.env) continue;
      process.env[m[1]] = m[2].replace(/^(['"])(.*)\1$/, '$2');
    }
  } catch {}
}
loadEnv();

const GEMINI_API_KEY = process.env.GEMINI_API_KEY || '';
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'BeyonData@123';
const AUTH_SECRET = process.env.AUTH_SECRET || ADMIN_PASSWORD + '-santa-session';
const AUTH_COOKIE = 'santa_admin';
const AUTH_TTL_MS = 12 * 60 * 60 * 1000;
const sha = (s) => crypto.createHash('sha256').update(String(s || '')).digest();
const signAuth = (exp) => crypto.createHmac('sha256', AUTH_SECRET).update(String(exp)).digest('hex');
function isValidAdminCookie(req) {
  const m = new RegExp(`(?:^|;\\s*)${AUTH_COOKIE}=([^;]+)`).exec(req.headers.cookie || '');
  const token = m ? decodeURIComponent(m[1]) : '';
  const [expStr, sig] = token.split('.');
  const exp = Number(expStr);
  if (!exp || !sig || Date.now() > exp) return false;
  const a = Buffer.from(sig), b = Buffer.from(signAuth(exp));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
const GEMINI_MODELS = ['gemini-3.8-flash-tts', 'gemini-3.8-flash-lite-tts', 'gemini-2.5-flash-preview-tts'];
const GEMINI_25_VOICE = 'Fenrir';
const GEMINI_VOICES = [
  { id: 'gemini:en-in-podcaster-1', label: '✨ Gemini Santa — Deep & Jolly Indian (Primary)' },
  { id: 'gemini:en-in-tutor-8', label: '✨ Gemini Santa — Warm Indian Mentor' },
  { id: 'gemini:en-in-storyteller-7', label: '✨ Gemini Santa — Indian Storyteller' },
  { id: 'gemini:en-in-tutor-10', label: '✨ Gemini Santa — Cheerful Indian Host' },
  { id: 'gemini:en-in-training-12', label: '✨ Gemini Santa — Gentle Elder Indian' },
  { id: 'gemini:en-us-podcaster-1', label: '✨ Gemini Santa — Deep & Jolly (US)' },
  { id: 'gemini:Fenrir', label: '✨ Gemini Santa — High Energy (US)' },
];
const DEFAULT_GEMINI_VOICE = GEMINI_VOICES[0].id;
const TTS_CACHE_VERSION = 'v2-en-in';
const TTS_CACHE_DIR = path.join(PUBLIC, 'audio', 'tts-cache');
const ttsMemCache = new Map();
const ttsInflight = new Map();

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.ico': 'image/x-icon',
};

let announced = new Set();
let voices = [];          // voice names reported by the stage browser
let voiceSettings = { name: DEFAULT_GEMINI_VOICE, pitch: 1, rate: 1 }; // Gemini Santa primary by default
const clients = new Set(); // { res, role }
const REACTIONS = ['🎉', '❤️', '👏', '😂', '🎄', '🎅', '🔥', '😍'];
const reactHits = new Map(); // ip -> recent timestamps (simple rate limit)
setInterval(() => reactHits.clear(), 60000);
const lanIps = () => Object.values(os.networkInterfaces()).flat().filter((i) => i && i.family === 'IPv4' && !i.internal).map((i) => i.address);

function loadPeople() {
  return JSON.parse(fs.readFileSync(DATA, 'utf8')); // re-read each time so edits apply without restart
}

function savePeople(data) {
  // keep a backup of the previous version, then write atomically
  try { fs.copyFileSync(DATA, DATA.replace(/\.json$/, '.backup.json')); } catch {}
  const tmp = DATA + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2) + '\n');
  fs.renameSync(tmp, DATA);
  broadcast({ type: 'people-updated' });
}
const clean = (v, max) => String(v == null ? '' : v).trim().slice(0, max);
const AUDIO_DIR = path.join(PUBLIC, 'audio');
const AUDIO_EXT = ['mp3', 'm4a', 'wav', 'ogg', 'aac', 'webm'];

function readRaw(req, limit) {
  return new Promise((resolve, reject) => {
    const chunks = []; let size = 0;
    req.on('data', (d) => { size += d.length; if (size > limit) { reject(new Error('File too large (max 25 MB)')); req.destroy(); } else chunks.push(d); });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

function broadcast(event) {
  const msg = `data: ${JSON.stringify(event)}\n\n`;
  for (const c of clients) c.res.write(msg);
}

function allVoices() {
  const seen = new Set(GEMINI_VOICES.map((v) => v.id));
  const browser = voices
    .filter((n) => typeof n === 'string' && !seen.has(n))
    .map((n) => ({ id: n, label: `Browser: ${n}` }));
  return [...GEMINI_VOICES, ...browser];
}

function status() {
  let stages = 0, admins = 0;
  for (const c of clients) c.role === 'stage' ? stages++ : admins++;
  return { type: 'status', stages, admins, announced: [...announced], voices: allVoices(), voiceSettings };
}

function pcmToWav(pcm, sampleRate = 24000, channels = 1, bits = 16) {
  const header = Buffer.alloc(44);
  const byteRate = (sampleRate * channels * bits) / 8;
  const blockAlign = (channels * bits) / 8;
  header.write('RIFF', 0);
  header.writeUInt32LE(36 + pcm.length, 4);
  header.write('WAVE', 8);
  header.write('fmt ', 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(channels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(blockAlign, 32);
  header.writeUInt16LE(bits, 34);
  header.write('data', 36);
  header.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([header, pcm]);
}

function voiceLanguage(voiceId) {
  if (/^en-in-/i.test(voiceId)) return 'en-IN';
  if (/^en-gb-/i.test(voiceId)) return 'en-GB';
  if (/^en-ca-/i.test(voiceId)) return 'en-CA';
  return 'en-US';
}

function santaStyle(text, voiceId) {
  const isIndian = /^en-in-/i.test(voiceId);
  if (isIndian) {
    if (/\bho\s*ho/i.test(text)) {
      return 'Natural, warm, jolly 60-year-old Indian man playing Santa Claus, chuckling warmly and speaking in an authentic, conversational Indian English accent with genuine festive cheer and accurate pronunciation of Indian names.';
    }
    if (/!/.test(text)) {
      return 'Natural, warm, enthusiastic 60-year-old Indian man playing Santa Claus, speaking in an authentic, conversational Indian English accent with genuine celebratory warmth and accurate Indian pronunciation of names and words.';
    }
    return 'Natural, warm, friendly 60-year-old Indian man playing Santa Claus, speaking in an authentic, unhurried Indian English accent with festive warmth and accurate Indian pronunciation of names and words.';
  }
  if (/\bho\s*ho/i.test(text)) {
    return 'Jolly, booming Santa Claus laughing warmly with festive holiday cheer and joyful excitement.';
  }
  if (/!/.test(text)) {
    return 'Jolly, warm, booming Santa Claus speaking with festive holiday cheer, warmth, and cheerful enthusiasm.';
  }
  return 'Warm, friendly, deep Santa Claus voice speaking with festive holiday spirit and natural storytelling warmth.';
}

function applyPronunciations(text) {
  let out = String(text || '');
  try {
    const data = loadPeople();
    const map = data && data.pronunciations;
    if (map && typeof map === 'object') {
      for (const [term, spoken] of Object.entries(map)) {
        const t = clean(term, 80), s = clean(spoken, 120);
        if (!t || !s) continue;
        const escRe = t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        out = out.replace(new RegExp(`\\b${escRe}\\b`, 'gi'), s);
      }
    }
  } catch {}
  return out;
}

async function callGeminiTts(model, text, voiceId) {
  const is25 = model.startsWith('gemini-2.5');
  const chosenVoice = is25 && voiceId.includes('-') ? GEMINI_25_VOICE : voiceId;
  const part = is25 ? { text } : { text, speechMetadata: { style: santaStyle(text, chosenVoice) } };
  const speechConfig = { voiceConfig: { prebuiltVoiceConfig: { voiceName: chosenVoice } } };
  if (!is25) speechConfig.languageCode = voiceLanguage(chosenVoice);

  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), 15000);
  try {
    const resp = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(GEMINI_API_KEY)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts: [part] }],
        generationConfig: { responseModalities: ['AUDIO'], speechConfig },
      }),
      signal: ac.signal,
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) throw new Error(data.error?.message || `Gemini HTTP ${resp.status}`);
    const parts = data.candidates?.[0]?.content?.parts || [];
    const audioPart = parts.find((x) => x.inlineData?.data);
    if (!audioPart) throw new Error('No audio returned by Gemini');
    const raw = Buffer.from(audioPart.inlineData.data, 'base64');
    const mime = audioPart.inlineData.mimeType || '';
    if (/^audio\/wav/i.test(mime) || raw.slice(0, 4).toString() === 'RIFF') return raw;
    const rateMatch = /rate=(\d+)/i.exec(mime);
    return pcmToWav(raw, rateMatch ? +rateMatch[1] : 24000);
  } finally {
    clearTimeout(timer);
  }
}

async function synthesizeGemini(text, voiceId) {
  const spokenText = applyPronunciations(text);
  const key = crypto.createHash('sha256').update(`${TTS_CACHE_VERSION}\n${voiceId}\n${spokenText}`).digest('hex');
  if (ttsMemCache.has(key)) return { wav: ttsMemCache.get(key), model: 'cache' };
  const cacheFile = path.join(TTS_CACHE_DIR, `${key}.wav`);
  try {
    if (fs.existsSync(cacheFile)) {
      const wav = fs.readFileSync(cacheFile);
      if (ttsMemCache.size >= 80) ttsMemCache.delete(ttsMemCache.keys().next().value);
      ttsMemCache.set(key, wav);
      return { wav, model: 'disk-cache' };
    }
  } catch {}
  if (ttsInflight.has(key)) return ttsInflight.get(key);

  const job = (async () => {
    let lastErr = null;
    for (const model of GEMINI_MODELS) {
      try {
        const wav = await callGeminiTts(model, spokenText, voiceId);
        if (ttsMemCache.size >= 80) ttsMemCache.delete(ttsMemCache.keys().next().value);
        ttsMemCache.set(key, wav);
        try { fs.mkdirSync(TTS_CACHE_DIR, { recursive: true }); fs.writeFileSync(cacheFile, wav); } catch {}
        return { wav, model };
      } catch (e) {
        lastErr = e;
      }
    }
    throw lastErr || new Error('Gemini TTS failed');
  })();

  ttsInflight.set(key, job);
  try { return await job; } finally { ttsInflight.delete(key); }
}

function readBody(req) {
  return new Promise((resolve) => {
    let b = '';
    req.on('data', (d) => (b += d));
    req.on('end', () => { try { resolve(JSON.parse(b || '{}')); } catch { resolve({}); } });
  });
}

function json(res, code, obj) {
  res.writeHead(code, { 'Content-Type': MIME['.json'], 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(obj));
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  const p = url.pathname;

  if (p === '/events') {
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive' });
    res.write('retry: 1500\n\n');
    const client = { res, role: url.searchParams.get('role') || 'stage' };
    clients.add(client);
    broadcast(status());
    const ping = setInterval(() => res.write(': ping\n\n'), 20000);
    req.on('close', () => { clearInterval(ping); clients.delete(client); broadcast(status()); });
    return;
  }

  // phone reactions: anyone on the office wifi can send emojis to the Santa screen
  if (p === '/api/react' && req.method === 'POST') {
    const ip = req.socket.remoteAddress || '';
    const now = Date.now(), hits = (reactHits.get(ip) || []).filter((t) => now - t < 1000);
    if (hits.length >= 6) return json(res, 429, { error: 'Slow down, elf!' });
    hits.push(now); reactHits.set(ip, hits);
    const b = await readBody(req);
    if (!REACTIONS.includes(b.e)) return json(res, 400, { error: 'Unknown reaction' });
    const msg = `data: ${JSON.stringify({ type: 'react', e: b.e })}\n\n`;
    for (const c of clients) if (c.role === 'stage') c.res.write(msg);
    return json(res, 200, { ok: true });
  }
  if (p === '/api/info') {
    const ip = lanIps()[0];
    return json(res, 200, { reactUrl: ip ? `http://${ip}:${PORT}/react` : `http://localhost:${PORT}/react` });
  }

  if (p === '/api/people') {
    try { return json(res, 200, loadPeople()); }
    catch (e) { return json(res, 500, { error: 'Could not read data/people.json: ' + e.message }); }
  }

  // ---- people editor (used by the admin page) ----
  if (p === '/api/people/import' && req.method === 'POST') {
    const b = await readBody(req);
    const rows = Array.isArray(b.people) ? b.people : [];
    const imported = rows
      .map((x, idx) => {
        const name = clean(x && x.name, 80);
        const riddle = clean(x && (x.riddle != null ? x.riddle : x.script), 3000);
        const team = clean(x && x.team, 60);
        if (!name || !riddle) return null;
        return { id: 'p' + String(idx + 1).padStart(2, '0'), name, team, riddle, script: riddle };
      })
      .filter(Boolean)
      .slice(0, 500);
    if (!imported.length) return json(res, 400, { error: 'No valid rows found (each row needs a clue/riddle and employee name)' });
    // re-index cleanly so IDs are always sequential p01, p02, ...
    imported.forEach((p, i) => { p.id = 'p' + String(i + 1).padStart(2, '0'); });
    const data = loadPeople();
    data.people = imported;
    savePeople(data);
    announced = new Set();
    broadcast({ type: 'reset', at: Date.now() });
    broadcast(status());
    return json(res, 200, { ok: true, count: imported.length });
  }
  if (p === '/api/people/save' && req.method === 'POST') {
    const b = await readBody(req);
    const name = clean(b.name, 80);
    const riddle = clean(b.riddle != null ? b.riddle : b.script, 3000);
    if (!name || !riddle) return json(res, 400, { error: 'Name and riddle are required' });
    const data = loadPeople();
    let person = b.id && data.people.find((x) => x.id === b.id);
    if (!person) {
      let n = data.people.length + 1, id;
      do { id = 'p' + String(n++).padStart(2, '0'); } while (data.people.some((x) => x.id === id));
      person = { id }; data.people.push(person);
    }
    person.name = name; person.team = clean(b.team, 60); person.riddle = riddle; person.script = riddle;
    const ttsName = clean(b.ttsName, 120);
    if (ttsName) person.ttsName = ttsName; else delete person.ttsName;
    if (b.removeAudio) delete person.audio;
    savePeople(data);
    return json(res, 200, { ok: true, person });
  }
  if (p === '/api/people/delete' && req.method === 'POST') {
    const b = await readBody(req);
    const data = loadPeople();
    const before = data.people.length;
    data.people = data.people.filter((x) => x.id !== b.id);
    if (data.people.length === before) return json(res, 404, { error: 'Person not found' });
    savePeople(data); announced.delete(b.id);
    return json(res, 200, { ok: true });
  }
  if (p === '/api/settings' && req.method === 'POST') {
    const b = await readBody(req);
    const data = loadPeople();
    if ('intro' in b) data.intro = clean(b.intro, 1000);
    if ('outro' in b) data.outro = clean(b.outro, 1000);
    if (b.pronunciations && typeof b.pronunciations === 'object') {
      const pMap = {};
      for (const [k, v] of Object.entries(b.pronunciations).slice(0, 100)) {
        const tk = clean(k, 80), tv = clean(v, 120);
        if (tk && tv) pMap[tk] = tv;
      }
      if (Object.keys(pMap).length) data.pronunciations = pMap;
      else delete data.pronunciations;
    }
    if (b.lines && typeof b.lines === 'object') { // Santa's editable lines: { key: [text, ...] }
      const out = {};
      for (const [k, v] of Object.entries(b.lines).slice(0, 50)) {
        if (/^[a-zA-Z0-9]{1,30}$/.test(k) && Array.isArray(v)) out[k] = v.map((x) => clean(x, 600)).filter(Boolean).slice(0, 100);
      }
      data.lines = out;
    }
    savePeople(data);
    return json(res, 200, { ok: true });
  }
  if (p === '/api/audio' && req.method === 'POST') {
    const id = url.searchParams.get('id') || '';
    const ext = (url.searchParams.get('ext') || '').toLowerCase();
    if (!AUDIO_EXT.includes(ext)) return json(res, 400, { error: 'Use an mp3, m4a, wav, ogg or aac file' });
    const data = loadPeople();
    const person = data.people.find((x) => x.id === id);
    if (!person) return json(res, 404, { error: 'Save the person first, then add audio' });
    try {
      const buf = await readRaw(req, 25 * 1024 * 1024);
      fs.mkdirSync(AUDIO_DIR, { recursive: true });
      const safeId = id.replace(/[^a-z0-9_-]/gi, '');
      const file = `${safeId}-${Date.now()}.${ext}`;
      fs.writeFileSync(path.join(AUDIO_DIR, file), buf);
      person.audio = '/audio/' + file;
      savePeople(data);
      return json(res, 200, { ok: true, audio: person.audio });
    } catch (e) { return json(res, 413, { error: e.message }); }
  }

  if (p === '/api/auth') {
    if (req.method === 'GET') return json(res, 200, { ok: isValidAdminCookie(req) });
    if (req.method === 'POST') {
      const b = await readBody(req);
      const pass = String(b.password || '');
      if (!pass || !crypto.timingSafeEqual(sha(pass), sha(ADMIN_PASSWORD))) {
        return json(res, 401, { ok: false, error: 'Incorrect password' });
      }
      const exp = Date.now() + AUTH_TTL_MS;
      const token = `${exp}.${signAuth(exp)}`;
      res.writeHead(200, {
        'Content-Type': MIME['.json'],
        'Cache-Control': 'no-store',
        'Set-Cookie': `${AUTH_COOKIE}=${encodeURIComponent(token)}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${Math.floor(AUTH_TTL_MS / 1000)}`,
      });
      return res.end(JSON.stringify({ ok: true }));
    }
    if (req.method === 'DELETE') {
      res.writeHead(200, {
        'Content-Type': MIME['.json'],
        'Cache-Control': 'no-store',
        'Set-Cookie': `${AUTH_COOKIE}=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0`,
      });
      return res.end(JSON.stringify({ ok: true }));
    }
  }

  if (p === '/api/tts' && req.method === 'POST') {
    if (!GEMINI_API_KEY) return json(res, 503, { error: 'GEMINI_API_KEY is not configured' });
    const b = await readBody(req);
    const text = clean(b.text, 3000);
    if (!text) return json(res, 400, { error: 'Text is required' });
    const rawVoice = clean(b.voice || DEFAULT_GEMINI_VOICE, 80).replace(/^gemini:/, '');
    const voiceId = /^[a-z0-9-]+$/i.test(rawVoice) ? rawVoice : DEFAULT_GEMINI_VOICE.replace(/^gemini:/, '');
    try {
      const { wav, model } = await synthesizeGemini(text, voiceId);
      res.writeHead(200, { 'Content-Type': 'audio/wav', 'Content-Length': wav.length, 'Cache-Control': 'no-store', 'X-TTS-Model': model });
      return res.end(wav);
    } catch (e) {
      return json(res, 502, { error: e.message || 'TTS generation failed' });
    }
  }

  if (p === '/api/command' && req.method === 'POST') {
    const body = await readBody(req);
    const cmd = { ...body, at: Date.now() };
    if (cmd.type === 'riddle') {
      const data = loadPeople();
      const person = data.people.find((x) => x.id === cmd.id);
      if (!person) return json(res, 404, { error: 'Person not found' });
      cmd.person = person;
    }
    if (cmd.type === 'announce') {
      const data = loadPeople();
      const person = data.people.find((x) => x.id === cmd.id);
      if (!person) return json(res, 404, { error: 'Person not found' });
      cmd.person = person;
      cmd.intro = data.intro;
      cmd.names = data.people.map((x) => x.name);
      cmd.outro = data.outro;
      announced.add(person.id);
    }
    if (cmd.type === 'reset') announced = new Set();
    if (cmd.type === 'voices') { // stage reports what voices its browser has
      voices = Array.isArray(cmd.list) ? cmd.list.slice(0, 300) : [];
      if (!voiceSettings && cmd.current) voiceSettings = cmd.current;
      broadcast(status());
      return json(res, 200, { ok: true });
    }
    if (cmd.type === 'voice') voiceSettings = { name: cmd.name, pitch: +cmd.pitch, rate: +cmd.rate };
    broadcast(cmd);
    broadcast(status());
    return json(res, 200, { ok: true });
  }

  // static files
  let file = p === '/' ? '/index.html' : p === '/admin' ? '/admin.html' : p === '/react' ? '/react.html' : p;
  file = path.normalize(path.join(PUBLIC, file));
  if (!file.startsWith(PUBLIC)) { res.writeHead(403); return res.end(); }
  fs.readFile(file, (err, buf) => {
    if (err) { res.writeHead(404); return res.end('Not found'); }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    res.end(buf);
  });
});

server.listen(PORT, () => {
  const ips = lanIps();
  console.log('\n  🎅  Santa is ready!\n');
  console.log(`  Stage (projector):  http://localhost:${PORT}/`);
  console.log(`  Admin (pick winner): http://localhost:${PORT}/admin`);
  ips.forEach((ip) => console.log(`  On another device:  http://${ip}:${PORT}/admin`));
  ips.slice(0, 1).forEach((ip) => console.log(`  Phone reactions:    http://${ip}:${PORT}/react  (QR code is on the Santa screen)`));
  console.log('\n  Press Ctrl+C to stop.\n');
});
