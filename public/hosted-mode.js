// Hosted (no-server) mode, used when the app is deployed as static files (e.g. on Vercel).
// It imitates the local server's /api/* and /events inside the browser:
//   - admin and Santa screen talk through BroadcastChannel (same browser, different tabs/windows)
//   - people, intro/outro and recordings are stored online in Vercel Blob (via /api/store), shared by everyone
//   - live commands, "already announced" and voice settings stay in this browser
// When running `node server.js` locally, config.js sets SANTA_HOSTED = false and this file does nothing.
(() => {
  if (!window.SANTA_HOSTED) return;

  const KEY = 'santa.hosted.';
  const chan = new BroadcastChannel('santa-app');
  const myId = Math.random().toString(36).slice(2);
  const sources = new Set(); // fake EventSources in this tab
  const peers = new Map();   // id -> { role, seen }
  let myRole = null;

  const load = (k, d) => { try { const v = localStorage.getItem(KEY + k); return v ? JSON.parse(v) : d; } catch { return d; } };
  const save = (k, v) => { try { localStorage.setItem(KEY + k, JSON.stringify(v)); } catch {} };

  // Gemini voices are made by the /api/tts function (needs GEMINI_API_KEY on Vercel); browser voices are the fallback
  const GEMINI_VOICES = [
    { id: 'gemini:en-in-podcaster-1', label: '✨ Gemini Santa — Deep & Jolly Indian (Primary)' },
    { id: 'gemini:en-in-tutor-8', label: '✨ Gemini Santa — Warm Indian Mentor' },
    { id: 'gemini:en-in-storyteller-7', label: '✨ Gemini Santa — Indian Storyteller' },
    { id: 'gemini:en-in-tutor-10', label: '✨ Gemini Santa — Cheerful Indian Host' },
    { id: 'gemini:en-in-training-12', label: '✨ Gemini Santa — Gentle Elder Indian' },
    { id: 'gemini:en-us-podcaster-1', label: '✨ Gemini Santa — Deep & Jolly (US)' },
    { id: 'gemini:Fenrir', label: '✨ Gemini Santa — High Energy (US)' },
  ];
  const DEFAULT_VOICE = { name: GEMINI_VOICES[0].id, pitch: 1, rate: 1 };

  const realFetch = window.fetch.bind(window);
  async function getPeople() {
    const r = await realFetch('/api/store?op=people', { cache: 'no-store' });
    if (!r.ok) throw new Error('Could not load people from online storage');
    return r.json();
  }
  // forward an edit to the shared online storage, then tell the other tabs
  async function store(op, init, extra = '') {
    const r = await realFetch('/api/store?op=' + op + extra, { method: 'POST', headers: init && init.headers, body: init && init.body });
    if (r.ok) broadcast({ type: 'people-updated' });
    return r;
  }

  function status() {
    let stages = 0, admins = 0;
    const now = Date.now();
    for (const [id, p] of peers) if (now - p.seen > 6000) peers.delete(id);
    const all = [...peers.values()];
    if (myRole) all.push({ role: myRole });
    for (const p of all) p.role === 'stage' ? stages++ : admins++;
    const browser = load('voices', []).filter((n) => typeof n === 'string').map((n) => ({ id: n, label: 'Browser: ' + n }));
    return { type: 'status', stages, admins, announced: load('announced', []), voices: [...GEMINI_VOICES, ...browser], voiceSettings: load('voiceSettings2', DEFAULT_VOICE) };
  }
  function emitLocal(ev) { const data = JSON.stringify(ev); sources.forEach((s) => s.onmessage && s.onmessage({ data })); }
  function broadcast(ev) { chan.postMessage({ ev }); emitLocal(ev); }
  function stateChanged() { chan.postMessage({ state: 1 }); emitLocal(status()); }

  chan.onmessage = (m) => {
    const d = m.data || {};
    if (d.presence) { const had = peers.has(d.presence.id); peers.set(d.presence.id, { role: d.presence.role, seen: Date.now() }); if (!had) emitLocal(status()); return; }
    if (d.ev) emitLocal(d.ev);
    if (d.state) emitLocal(status());
  };
  setInterval(() => {
    if (myRole) chan.postMessage({ presence: { id: myId, role: myRole } });
    const before = peers.size; status(); if (peers.size !== before) emitLocal(status());
  }, 2000);

  // ---- fake EventSource for /events ----
  const RealES = window.EventSource;
  window.EventSource = function (url) {
    if (!String(url).startsWith('/events')) return new RealES(url);
    const role = new URL(url, location.href).searchParams.get('role') || 'stage';
    myRole = myRole === 'stage' ? 'stage' : role;
    const es = { onopen: null, onmessage: null, onerror: null, close() { sources.delete(es); } };
    sources.add(es);
    setTimeout(() => { es.onopen && es.onopen(); chan.postMessage({ presence: { id: myId, role: myRole } }); emitLocal(status()); }, 50);
    return es;
  };

  // ---- fake API ----
  const ok = (obj, code = 200) => new Response(JSON.stringify(obj), { status: code, headers: { 'Content-Type': 'application/json' } });
  const clean = (v, max) => String(v == null ? '' : v).trim().slice(0, max);
  const body = (init) => { try { return JSON.parse(init && init.body || '{}'); } catch { return {}; } };

  window.fetch = async (input, init) => {
    const url = new URL(typeof input === 'string' ? input : input.url, location.href);
    if (url.origin !== location.origin || !url.pathname.startsWith('/api/')) return realFetch(input, init);
    const p = url.pathname;

    if (p === '/api/tts') return realFetch(input, init); // real Vercel function
    if (p === '/api/people') {
      try { return ok(await getPeople()); } catch (e) { return ok({ error: e.message }, 500); }
    }
    if (p === '/api/people/save') return store('save', init);
    if (p === '/api/people/delete') {
      const r = await store('delete', init);
      if (r.ok) { save('announced', load('announced', []).filter((x) => x !== body(init).id)); stateChanged(); }
      return r;
    }
    if (p === '/api/settings') return store('settings', init);
    if (p === '/api/audio') return store('audio', init, '&id=' + encodeURIComponent(url.searchParams.get('id') || '') + '&ext=' + encodeURIComponent(url.searchParams.get('ext') || ''));
    if (p === '/api/command') {
      const cmd = { ...body(init), at: Date.now() };
      if (cmd.type === 'voices') {
        save('voices', (cmd.list || []).slice(0, 300));
        stateChanged(); return ok({ ok: true });
      }
      if (cmd.type === 'announce') {
        const data = await getPeople();
        const person = data.people.find((x) => x.id === cmd.id);
        if (!person) return ok({ error: 'Person not found' }, 404);
        Object.assign(cmd, { person, intro: data.intro, outro: data.outro, names: data.people.map((x) => x.name) });
        const a = new Set(load('announced', [])); a.add(person.id); save('announced', [...a]);
      }
      if (cmd.type === 'reset') save('announced', []);
      if (cmd.type === 'voice') save('voiceSettings2', { name: cmd.name, pitch: +cmd.pitch, rate: +cmd.rate });
      broadcast(cmd); stateChanged();
      return ok({ ok: true });
    }
    return ok({ error: 'Not found' }, 404);
  };

  // explain test mode on the admin page
  if (/^\/admin/.test(location.pathname)) document.addEventListener('DOMContentLoaded', () => {
    const bar = document.createElement('div');
    bar.style.cssText = 'background:#ffd54a;color:#2a1408;padding:10px 16px;font-size:14px;text-align:center;font-weight:600';
    bar.innerHTML = 'Online test version: open the <a href="/" target="_blank" style="color:#8e0f16">Santa screen</a> in another tab or window of <u>this same browser</u>. People, scripts and recordings you save are shared online with everyone who opens this admin page.';
    document.body.prepend(bar);
  });

  // "Download people.json" link on the admin page
  document.addEventListener('click', async (e) => {
    const a = e.target.closest && e.target.closest('a[href="/api/people"]');
    if (!a) return;
    e.preventDefault();
    const blob = new Blob([JSON.stringify(await getPeople(), null, 2)], { type: 'application/json' });
    const link = document.createElement('a'); link.href = URL.createObjectURL(blob); link.download = 'people.json'; link.click();
  }, true);
})();
