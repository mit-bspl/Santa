// Santa Celebration App - zero-dependency local server
// Run:  node server.js   then open http://localhost:3000 (stage) and http://localhost:3000/admin (admin)
const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');

const PORT = process.env.PORT || 3000;
const PUBLIC = path.join(__dirname, 'public');
const DATA = path.join(__dirname, 'data', 'people.json');

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.mp3': 'audio/mpeg', '.ico': 'image/x-icon',
};

let announced = new Set();
let voices = [];          // voice names reported by the stage browser
let voiceSettings = null; // { name, pitch, rate } chosen in admin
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

function status() {
  let stages = 0, admins = 0;
  for (const c of clients) c.role === 'stage' ? stages++ : admins++;
  return { type: 'status', stages, admins, announced: [...announced], voices, voiceSettings };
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
  if (p === '/api/people/save' && req.method === 'POST') {
    const b = await readBody(req);
    const name = clean(b.name, 80), script = clean(b.script, 3000);
    if (!name || !script) return json(res, 400, { error: 'Name and script are required' });
    const data = loadPeople();
    let person = b.id && data.people.find((x) => x.id === b.id);
    if (!person) {
      let n = data.people.length + 1, id;
      do { id = 'p' + String(n++).padStart(2, '0'); } while (data.people.some((x) => x.id === id));
      person = { id }; data.people.push(person);
    }
    person.name = name; person.team = clean(b.team, 60); person.script = script;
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

  if (p === '/api/command' && req.method === 'POST') {
    const body = await readBody(req);
    const cmd = { ...body, at: Date.now() };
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
