// Live control for the online (Vercel) version, so the admin page and the Santa screen can be on different devices.
// Backed by Upstash Redis (Vercel Marketplace), reached over its REST API; no package needed.
//   POST /api/live?op=cmd            JSON command from the admin page (same shape as the local server's /api/command)
//   GET  /api/live?op=poll&after=N&id=..&role=stage|admin&p=1
//        -> { seq, cmds: [{ seq, cmd }], state: { announced, voiceSettings, voices }, stages, admins }
// Returns 503 when Redis isn't connected; hosted-mode.js then falls back to same-browser tabs.
const URL_ = process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL;
const TOKEN = process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN;
const K = { seq: 'santa:seq', cmds: 'santa:cmds', announced: 'santa:announced', voice: 'santa:voiceSettings', voices: 'santa:voices', peers: 'santa:peers' };
const KEEP = 60;        // recent commands kept for late pollers
const PEER_TTL = 10000; // a screen counts as open if it polled in the last 10 s

const json = (obj, status = 200) => new Response(JSON.stringify(obj), {
  status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
});

async function redis(cmds) {
  const r = await fetch(URL_.replace(/\/$/, '') + '/pipeline', {
    method: 'POST', headers: { Authorization: `Bearer ${TOKEN}`, 'Content-Type': 'application/json' }, body: JSON.stringify(cmds),
  });
  if (!r.ok) throw new Error(`Redis HTTP ${r.status}`);
  const out = await r.json();
  return out.map((x) => { if (x.error) throw new Error(x.error); return x.result; });
}
const parse = (s, d) => { try { return s == null ? d : JSON.parse(s); } catch { return d; } };

export async function POST(request) {
  if (!URL_ || !TOKEN) return json({ error: 'Live control is not set up (connect Upstash Redis)' }, 503);
  const url = new URL(request.url);
  if (url.searchParams.get('op') !== 'cmd') return json({ error: 'Not found' }, 404);
  let cmd = {};
  try { cmd = await request.json(); } catch {}
  if (!cmd || typeof cmd.type !== 'string') return json({ error: 'Bad command' }, 400);
  const raw = JSON.stringify(cmd);
  if (raw.length > 60000) return json({ error: 'Command too big' }, 413);

  const pre = [];
  let forward = true;
  if (cmd.type === 'voices') { pre.push(['SET', K.voices, JSON.stringify((cmd.list || []).slice(0, 300))]); forward = false; }
  if (cmd.type === 'unannounce') { pre.push(['SREM', K.announced, String(cmd.id || '')]); forward = false; }
  if (cmd.type === 'announce' && cmd.person && cmd.person.id) pre.push(['SADD', K.announced, String(cmd.person.id)]);
  if (cmd.type === 'reset') pre.push(['DEL', K.announced]);
  if (cmd.type === 'voice') pre.push(['SET', K.voice, JSON.stringify({ name: cmd.name, pitch: +cmd.pitch, rate: +cmd.rate })]);

  try {
    const [seq] = await redis([['INCR', K.seq]]);
    const steps = [...pre];
    if (forward) steps.push(['RPUSH', K.cmds, JSON.stringify({ seq, cmd })], ['LTRIM', K.cmds, -KEEP, -1]);
    if (steps.length) await redis(steps);
    return json({ ok: true, seq });
  } catch (e) { return json({ error: 'Live control error: ' + e.message }, 500); }
}

export async function GET(request) {
  if (!URL_ || !TOKEN) return json({ error: 'Live control is not set up (connect Upstash Redis)' }, 503);
  const url = new URL(request.url);
  if (url.searchParams.get('op') !== 'poll') return json({ error: 'Not found' }, 404);
  const after = parseInt(url.searchParams.get('after') || '-1', 10);
  const id = (url.searchParams.get('id') || '').slice(0, 40);
  const role = url.searchParams.get('role') === 'stage' ? 'stage' : 'admin';
  const withPeers = url.searchParams.get('p') === '1';
  const now = Date.now();
  try {
    const first = [['GET', K.seq]];
    if (withPeers && id) first.push(['HSET', K.peers, id, JSON.stringify({ role, ts: now })], ['HGETALL', K.peers]);
    const res = await redis(first);
    const seq = parseInt(res[0] || '0', 10);
    const out = { seq };

    if (withPeers && id) {
      const flat = res[2] || [];
      let stages = 0, admins = 0; const stale = [];
      for (let i = 0; i < flat.length; i += 2) {
        const p = parse(flat[i + 1], {});
        if (now - (p.ts || 0) > PEER_TTL) { stale.push(flat[i]); continue; }
        p.role === 'stage' ? stages++ : admins++;
      }
      if (stale.length) redis([['HDEL', K.peers, ...stale]]).catch(() => {});
      Object.assign(out, { stages, admins });
    }

    if (after < 0 || seq > after) {
      const [list, announced, voice, voices] = await redis([['LRANGE', K.cmds, 0, -1], ['SMEMBERS', K.announced], ['GET', K.voice], ['GET', K.voices]]);
      out.cmds = after < 0 ? [] : (list || []).map((s) => parse(s, null)).filter((c) => c && c.seq > after);
      out.state = { announced: announced || [], voiceSettings: parse(voice, null), voices: parse(voices, []) };
    }
    return json(out);
  } catch (e) { return json({ error: 'Live control error: ' + e.message }, 500); }
}
