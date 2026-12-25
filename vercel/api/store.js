// Shared storage for the online (Vercel) version, backed by a private Vercel Blob store.
// The browser's hosted-mode.js calls this instead of keeping data in one browser.
//   GET  /api/store?op=people              -> people.json (seeded from /people.json on first use)
//   POST /api/store?op=save|delete|settings  JSON body, same fields as the local server
//   POST /api/store?op=audio&id=p01&ext=mp3  raw audio body (max ~4 MB on Vercel)
//   GET  /api/store?op=file&p=santa/audio/... streams a stored recording
import { get, put, del } from '@vercel/blob';

const DATA = 'santa/people.json';
const BACKUP = 'santa/people.backup.json';
const AUDIO_EXT = ['mp3', 'm4a', 'wav', 'ogg', 'aac', 'webm'];
const MAX_AUDIO = 4 * 1024 * 1024;
const TYPES = { mp3: 'audio/mpeg', m4a: 'audio/mp4', wav: 'audio/wav', ogg: 'audio/ogg', aac: 'audio/aac', webm: 'audio/webm' };

const json = (obj, status = 200) => new Response(JSON.stringify(obj), {
  status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
});
const clean = (v, max) => String(v == null ? '' : v).trim().slice(0, max);

async function load(request) {
  const r = await get(DATA, { access: 'private', useCache: false });
  if (r && r.statusCode === 200) return JSON.parse(await new Response(r.stream).text());
  const seed = await fetch(new URL('/people.json', request.url), { cache: 'no-store' });
  return seed.json();
}
async function save(data, old) {
  if (old) await put(BACKUP, JSON.stringify(old, null, 2), { access: 'private', allowOverwrite: true, addRandomSuffix: false, contentType: 'application/json' }).catch(() => {});
  await put(DATA, JSON.stringify(data, null, 2), { access: 'private', allowOverwrite: true, addRandomSuffix: false, contentType: 'application/json' });
}
const audioPath = (url) => { try { return new URL(url, 'http://x').searchParams.get('p'); } catch { return null; } };

export async function GET(request) {
  const url = new URL(request.url);
  const op = url.searchParams.get('op');
  try {
    if (op === 'people') return json(await load(request));
    if (op === 'file') {
      const p = url.searchParams.get('p') || '';
      if (!/^santa\/audio\/[\w.-]+$/.test(p)) return json({ error: 'Not found' }, 404);
      const r = await get(p, { access: 'private' });
      if (!r || r.statusCode !== 200) return json({ error: 'Not found' }, 404);
      return new Response(r.stream, { headers: { 'Content-Type': r.blob.contentType, 'Cache-Control': 'private, max-age=86400' } });
    }
    return json({ error: 'Not found' }, 404);
  } catch (e) { return json({ error: 'Storage error: ' + e.message }, 500); }
}

export async function POST(request) {
  const url = new URL(request.url);
  const op = url.searchParams.get('op');
  try {
    if (op === 'audio') {
      const id = url.searchParams.get('id') || '';
      const ext = (url.searchParams.get('ext') || '').toLowerCase();
      if (!AUDIO_EXT.includes(ext)) return json({ error: 'Use an mp3, m4a, wav, ogg or aac file' }, 400);
      const buf = await request.arrayBuffer();
      if (buf.byteLength > MAX_AUDIO) return json({ error: 'Recording is too big for the online version (max 4 MB). Try an mp3 under 4 MB.' }, 413);
      const data = await load(request);
      const person = data.people.find((x) => x.id === id);
      if (!person) return json({ error: 'Save the person first, then add audio' }, 404);
      const path = `santa/audio/${id.replace(/[^a-z0-9_-]/gi, '')}-${Date.now()}.${ext}`;
      await put(path, buf, { access: 'private', addRandomSuffix: false, contentType: TYPES[ext] });
      const old = person.audio && audioPath(person.audio);
      person.audio = '/api/store?op=file&p=' + encodeURIComponent(path);
      await save(data);
      if (old) await del(old).catch(() => {});
      return json({ ok: true, audio: person.audio });
    }

    let b = {};
    try { b = await request.json(); } catch {}
    const data = await load(request);
    const before = JSON.parse(JSON.stringify(data));

    if (op === 'import') {
      const rows = Array.isArray(b.people) ? b.people : [];
      const imported = rows
        .map((x) => {
          const name = clean(x && x.name, 80);
          const riddle = clean(x && (x.riddle != null ? x.riddle : x.script), 3000);
          const team = clean(x && x.team, 60);
          if (!name || !riddle) return null;
          return { name, team, riddle, script: riddle };
        })
        .filter(Boolean)
        .slice(0, 500);
      if (!imported.length) return json({ error: 'No valid rows found (each row needs a clue/riddle and employee name)' }, 400);
      data.people = imported.map((p, i) => ({ id: 'p' + String(i + 1).padStart(2, '0'), ...p }));
      await save(data, before);
      return json({ ok: true, count: data.people.length });
    }
    if (op === 'save') {
      const name = clean(b.name, 80);
      const riddle = clean(b.riddle != null ? b.riddle : b.script, 3000);
      if (!name || !riddle) return json({ error: 'Name and riddle are required' }, 400);
      let person = b.id && data.people.find((x) => x.id === b.id);
      if (!person) {
        let n = data.people.length + 1, id;
        do { id = 'p' + String(n++).padStart(2, '0'); } while (data.people.some((x) => x.id === id));
        person = { id }; data.people.push(person);
      }
      person.name = name; person.team = clean(b.team, 60); person.riddle = riddle; person.script = riddle;
      const ttsName = clean(b.ttsName, 120);
      if (ttsName) person.ttsName = ttsName; else delete person.ttsName;
      let oldAudio = null;
      if (b.removeAudio && person.audio) { oldAudio = audioPath(person.audio); delete person.audio; }
      await save(data, before);
      if (oldAudio) await del(oldAudio).catch(() => {});
      return json({ ok: true, person });
    }
    if (op === 'delete') {
      const person = data.people.find((x) => x.id === b.id);
      if (!person) return json({ error: 'Person not found' }, 404);
      data.people = data.people.filter((x) => x.id !== b.id);
      await save(data, before);
      if (person.audio && audioPath(person.audio)) await del(audioPath(person.audio)).catch(() => {});
      return json({ ok: true });
    }
    if (op === 'settings') {
      if ('intro' in b) data.intro = clean(b.intro, 1000);
      if ('outro' in b) data.outro = clean(b.outro, 1000);
      if (b.lines && typeof b.lines === 'object') { // Santa's editable lines: { key: [text, ...] }
        const out = {};
        for (const [k, v] of Object.entries(b.lines).slice(0, 50)) {
          if (/^[a-zA-Z0-9]{1,30}$/.test(k) && Array.isArray(v)) out[k] = v.map((x) => clean(x, 600)).filter(Boolean).slice(0, 100);
        }
        data.lines = out;
      }
      await save(data, before);
      return json({ ok: true });
    }
    return json({ error: 'Not found' }, 404);
  } catch (e) { return json({ error: 'Storage error: ' + e.message }, 500); }
}
