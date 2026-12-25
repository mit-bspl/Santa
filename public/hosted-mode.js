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

  // ---- live control across devices (via /api/live + Upstash Redis); null until we know it's available ----
  let live = null; // { seq, state, stages, admins }
  let liveKey = '';
  async function liveSend(cmd) {
    const r = await realFetch('/api/live?op=cmd', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(cmd) });
    if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || 'Could not reach Santa');
  }
  let pollN = 0, liveReadyDone, liveError = '';
  const liveReady = new Promise((r) => { liveReadyDone = r; });
  const whenLiveKnown = () => Promise.race([liveReady, new Promise((r) => setTimeout(r, 4000))]);
  async function livePoll() {
    try {
      const withPeers = pollN++ % 4 === 0 || !live; // screen counts every ~4 s (server keeps them 10 s)
      const q = `/api/live?op=poll&after=${live ? live.seq : -1}&id=${myId}&role=${myRole || 'admin'}${withPeers ? '&p=1' : ''}`;
      const r = await realFetch(q, { cache: 'no-store' });
      if (r.status === 503) { live = null; return false; } // Redis not connected: same-browser mode
      if (!r.ok) { liveError = (await r.json().catch(() => ({}))).error || 'HTTP ' + r.status; return true; }
      liveError = '';
      const d = await r.json();
      const first = !live;
      live = live || { seq: d.seq, state: {}, stages: 0, admins: 0 };
      if (d.state) live.state = d.state;
      if (d.stages != null) { live.stages = d.stages; live.admins = d.admins; }
      for (const c of d.cmds || []) if (c.seq > live.seq || first) emitLocal(c.cmd);
      live.seq = Math.max(live.seq, d.seq);
      const st = status(), key = JSON.stringify(st);
      if (key !== liveKey) { liveKey = key; emitLocal(st); }
      return true;
    } catch { return true; }
  }
  setTimeout(async function loop() { // short delay so this page has said whether it's the stage or the admin
    const on = await livePoll();
    liveReadyDone();
    if (on === false) return; // stay in BroadcastChannel mode
    // Every poll is a paid/limited Redis request, so poll once a second and not at all while the tab is hidden
    // (a forgotten background tab used to burn the free Upstash quota).
    const wait = () => (document.hidden ? setTimeout(wait, 1000) : loop());
    setTimeout(wait, 1000);
  }, 300);

  function status() {
    if (live) {
      const s = live.state || {};
      const browser = (s.voices || []).filter((n) => typeof n === 'string').map((n) => ({ id: n, label: 'Browser: ' + n }));
      return { type: 'status', stages: live.stages, admins: live.admins, announced: s.announced || [], voices: [...GEMINI_VOICES, ...browser], voiceSettings: s.voiceSettings || DEFAULT_VOICE, online: true };
    }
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
  function broadcast(ev) {
    if (live) return liveSend(ev).then(() => { if (ev.type === 'people-updated') emitLocal(ev); }).catch(() => {});
    chan.postMessage({ ev }); emitLocal(ev);
  }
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

    if (p === '/api/tts' || p === '/api/auth') return realFetch(input, init); // real Vercel functions
    if (p === '/api/people') {
      try { return ok(await getPeople()); } catch (e) { return ok({ error: e.message }, 500); }
    }
    if (p === '/api/people/import') {
      await whenLiveKnown();
      const r = await store('import', init);
      if (r.ok) {
        save('announced', []);
        if (live) liveSend({ type: 'reset', at: Date.now() }).catch(() => {});
        else broadcast({ type: 'reset', at: Date.now() });
        stateChanged();
      }
      return r;
    }
    if (p === '/api/people/save') return store('save', init);
    if (p === '/api/command' || p === '/api/people/delete') await whenLiveKnown();
    if (p === '/api/people/delete') {
      const r = await store('delete', init);
      if (r.ok && live) liveSend({ type: 'unannounce', id: body(init).id }).catch(() => {});
      if (r.ok) { save('announced', load('announced', []).filter((x) => x !== body(init).id)); stateChanged(); }
      return r;
    }
    if (p === '/api/settings') return store('settings', init);
    if (p === '/api/audio') return store('audio', init, '&id=' + encodeURIComponent(url.searchParams.get('id') || '') + '&ext=' + encodeURIComponent(url.searchParams.get('ext') || ''));
    if (p === '/api/command') {
      const cmd = { ...body(init), at: Date.now() };
      if (cmd.type === 'voices') {
        if (live) { liveSend({ type: 'voices', list: cmd.list || [] }).catch(() => {}); return ok({ ok: true }); }
        save('voices', (cmd.list || []).slice(0, 300));
        stateChanged(); return ok({ ok: true });
      }
      if (cmd.type === 'riddle') {
        const data = await getPeople();
        const person = data.people.find((x) => x.id === cmd.id);
        if (!person) return ok({ error: 'Person not found' }, 404);
        cmd.person = person;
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
      if (live) {
        try { await liveSend(cmd); } catch (e) { return ok({ error: e.message }, 502); }
        return ok({ ok: true });
      }
      broadcast(cmd); stateChanged();
      return ok({ ok: true });
    }
    return ok({ error: 'Not found' }, 404);
  };

  // explain test mode on the admin page
  if (/^\/admin/.test(location.pathname)) document.addEventListener('DOMContentLoaded', () => {
    const bar = document.createElement('div');
    bar.style.cssText = 'background:#ffd54a;color:#2a1408;padding:10px 16px;font-size:14px;text-align:center;font-weight:600';
    const same = 'Online version: open the <a href="/" target="_blank" style="color:#8e0f16">Santa screen</a> in another tab or window of <u>this same browser</u>. People, scripts and recordings you save are shared online with everyone who opens this admin page.';
    const any = 'Online version: open the <a href="/" target="_blank" style="color:#8e0f16">Santa screen</a> on any computer (for example the projector laptop) and control it from here. Everyone who opens this admin page shares the same people, scripts and controls.';
    bar.innerHTML = same;
    document.body.prepend(bar);
    const t = setInterval(() => {
      if (live) { bar.innerHTML = any; clearInterval(t); return; }
      if (liveError) bar.innerHTML = '⚠️ Live control between computers is down (' + liveError.replace(/[<>&]/g, '') + '). Right now the Santa screen must be open in this same browser.';
    }, 1000);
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
