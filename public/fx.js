// Background effects: snow, confetti, Diwali-style fireworks + fountains, boom sounds
const FX = (() => {
  const fw = document.getElementById('fireworks');
  const sn = document.getElementById('snow');
  const fctx = fw.getContext('2d');
  const sctx = sn.getContext('2d');
  let W = 0, H = 0, DPR = Math.min(window.devicePixelRatio || 1, 2);

  function resize() {
    W = innerWidth; H = innerHeight;
    for (const c of [fw, sn]) { c.width = W * DPR; c.height = H * DPR; }
    fctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    sctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  }
  addEventListener('resize', resize); resize();

  const rand = (a, b) => a + Math.random() * (b - a);
  const pick = (arr) => arr[(Math.random() * arr.length) | 0];
  const PALETTES = [
    ['#ffd54a', '#ffb300', '#fff3b0'], ['#ff4b6e', '#ff9aa9', '#ffffff'], ['#4bc0ff', '#a6e4ff', '#ffffff'],
    ['#7bff8a', '#d4ffb0', '#ffd54a'], ['#c77bff', '#ff7bd5', '#ffffff'], ['#ff7a1a', '#ffd54a', '#ff3b3b'],
  ];

  // ---------- sound ----------
  let audio = null, muted = false;
  function ac() { if (!audio) { try { audio = new (window.AudioContext || window.webkitAudioContext)(); } catch {} } return audio; }
  function boom(size = 1) {
    const a = ac(); if (!a || muted) return;
    const len = 1.6, buf = a.createBuffer(1, a.sampleRate * len, a.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / d.length, 3);
    const src = a.createBufferSource(); src.buffer = buf;
    const lp = a.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 700 + Math.random() * 500;
    const g = a.createGain(); g.gain.setValueAtTime(0.25 * size, a.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, a.currentTime + len);
    src.connect(lp).connect(g).connect(a.destination); src.start();
  }
  function crackle() {
    const a = ac(); if (!a || muted) return;
    for (let k = 0; k < 14; k++) {
      const t = a.currentTime + 0.25 + Math.random() * 0.9;
      const o = a.createBufferSource(), b = a.createBuffer(1, 600, a.sampleRate), dd = b.getChannelData(0);
      for (let i = 0; i < dd.length; i++) dd[i] = (Math.random() * 2 - 1) * (1 - i / dd.length);
      o.buffer = b; const g = a.createGain(); g.gain.value = 0.05;
      const hp = a.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 2500;
      o.connect(hp).connect(g).connect(a.destination); o.start(t);
    }
  }

  // ---------- fireworks ----------
  const rockets = [], sparks = [];
  function launch(x = rand(W * 0.1, W * 0.9), big = false) {
    rockets.push({ x, y: H + 10, vx: rand(-1, 1), vy: -rand(H / 70, H / 55) * (big ? 1.08 : 1),
      ty: rand(H * 0.12, H * 0.45), big, pal: pick(PALETTES), trail: [] });
  }
  function explode(x, y, pal, big) {
    const type = pick(big ? ['peony', 'ring', 'willow', 'double', 'crackle'] : ['peony', 'ring', 'willow', 'crackle']);
    const n = (big ? 170 : 110);
    const speed = big ? 7.5 : 5.5;
    const add = (vx, vy, extra = {}) => sparks.push({ x, y, vx, vy, life: 1, decay: rand(0.008, 0.016),
      color: pick(pal), size: rand(1.4, 2.8), grav: 0.06, drag: 0.985, ...extra });
    if (type === 'ring' || type === 'double') {
      for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2; add(Math.cos(a) * speed, Math.sin(a) * speed * 0.9); }
      if (type === 'double') { const p2 = pick(PALETTES); for (let i = 0; i < n / 2; i++) { const a = (i / (n / 2)) * Math.PI * 2; add(Math.cos(a) * speed * 0.5, Math.sin(a) * speed * 0.5, { color: pick(p2) }); } }
    } else if (type === 'willow') {
      for (let i = 0; i < n; i++) { const a = rand(0, Math.PI * 2), s = rand(1, speed); add(Math.cos(a) * s, Math.sin(a) * s, { color: '#ffcf5a', decay: rand(0.005, 0.009), grav: 0.05, drag: 0.975 }); }
    } else {
      for (let i = 0; i < n; i++) { const a = rand(0, Math.PI * 2), s = rand(0.5, speed); add(Math.cos(a) * s, Math.sin(a) * s, { flicker: type === 'crackle' }); }
      if (type === 'crackle') crackle();
    }
    // bright core flash
    sparks.push({ x, y, vx: 0, vy: 0, life: 1, decay: 0.08, color: '#fff', size: big ? 40 : 24, grav: 0, drag: 1, glow: true });
    boom(big ? 1.3 : 0.8);
    if (big) { document.body.classList.add('shake'); setTimeout(() => document.body.classList.remove('shake'), 380); }
  }

  // Diwali "anaar" fountains at the bottom corners
  const fountains = [];
  function fountain(x, ms = 6000) { fountains.push({ x, until: performance.now() + ms }); }

  // ---------- snow + confetti ----------
  const flakes = Array.from({ length: 160 }, () => ({ x: rand(0, W), y: rand(0, H), r: rand(1, 3.6), s: rand(0.4, 1.4), w: rand(0, 6.28) }));
  const confetti = [];
  function confettiBurst(n = 250, fromX = W / 2, fromY = H * 0.35) {
    const cols = ['#ff4b4b', '#ffd54a', '#4bc0ff', '#7bff8a', '#ff7bd5', '#ffffff', '#ff9a1a'];
    for (let i = 0; i < n; i++) {
      const a = rand(-Math.PI, 0), s = rand(4, 15);
      confetti.push({ x: fromX, y: fromY, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 2, rot: rand(0, 6.28), vr: rand(-0.3, 0.3),
        w: rand(6, 12), h: rand(3, 7), c: pick(cols), life: 1, shape: Math.random() < 0.25 ? 'circle' : 'rect' });
    }
  }
  function confettiRain(n = 200) {
    const cols = ['#ff4b4b', '#ffd54a', '#4bc0ff', '#7bff8a', '#ff7bd5', '#ffffff'];
    for (let i = 0; i < n; i++) confetti.push({ x: rand(0, W), y: rand(-H * 0.6, -10), vx: rand(-1, 1), vy: rand(1, 3), rot: rand(0, 6.28),
      vr: rand(-0.2, 0.2), w: rand(6, 12), h: rand(3, 7), c: pick(cols), life: 1, shape: 'rect' });
  }

  // ---------- loop ----------
  let intensity = 0.25; // rockets per second, roughly
  let last = performance.now(), acc = 0;
  function frame(now) {
    const dt = Math.min(50, now - last); last = now; const k = dt / 16.67;

    // auto launches
    acc += (dt / 1000) * intensity;
    while (acc > 1) { acc -= 1; launch(); }
    if (Math.random() < (dt / 1000) * intensity * 0.4) launch();

    // fireworks layer: fade previous frame for trails
    fctx.globalCompositeOperation = 'destination-out';
    fctx.fillStyle = 'rgba(0,0,0,0.22)';
    fctx.fillRect(0, 0, W, H);
    fctx.globalCompositeOperation = 'lighter';

    for (let i = rockets.length - 1; i >= 0; i--) {
      const r = rockets[i];
      r.x += r.vx * k; r.y += r.vy * k; r.vy += 0.12 * k;
      fctx.fillStyle = '#ffe9a8';
      fctx.beginPath(); fctx.arc(r.x, r.y, 2.4, 0, 7); fctx.fill();
      sparks.push({ x: r.x, y: r.y, vx: rand(-0.4, 0.4), vy: rand(0.5, 1.5), life: 0.6, decay: 0.04, color: '#ffb347', size: 1.4, grav: 0.02, drag: 0.98 });
      if (r.y <= r.ty || r.vy >= 0) { explode(r.x, r.y, r.pal, r.big); rockets.splice(i, 1); }
    }

    // fountains
    for (let i = fountains.length - 1; i >= 0; i--) {
      const f = fountains[i];
      if (now > f.until) { fountains.splice(i, 1); continue; }
      for (let j = 0; j < 9; j++) sparks.push({ x: f.x + rand(-6, 6), y: H - 4, vx: rand(-2.2, 2.2), vy: -rand(H / 110, H / 60),
        life: 1, decay: rand(0.012, 0.02), color: pick(['#ffd54a', '#fff3b0', '#ff9a1a', '#ffffff']), size: rand(1.2, 2.4), grav: 0.16, drag: 0.99 });
    }

    for (let i = sparks.length - 1; i >= 0; i--) {
      const p = sparks[i];
      p.vx *= p.drag; p.vy = p.vy * p.drag + p.grav * k; p.x += p.vx * k; p.y += p.vy * k;
      p.life -= p.decay * k;
      if (p.life <= 0) { sparks.splice(i, 1); continue; }
      let a = p.life; if (p.flicker && Math.random() < 0.4) a *= 0.2;
      fctx.globalAlpha = Math.max(0, a);
      if (p.glow) {
        const g = fctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.size * (2 - p.life));
        g.addColorStop(0, 'rgba(255,255,255,.9)'); g.addColorStop(1, 'rgba(255,255,255,0)');
        fctx.fillStyle = g; fctx.beginPath(); fctx.arc(p.x, p.y, p.size * (2 - p.life), 0, 7); fctx.fill();
      } else {
        fctx.fillStyle = p.color; fctx.beginPath(); fctx.arc(p.x, p.y, p.size, 0, 7); fctx.fill();
      }
    }
    fctx.globalAlpha = 1;

    // snow + confetti layer
    sctx.clearRect(0, 0, W, H);
    sctx.fillStyle = 'rgba(255,255,255,.85)';
    for (const f of flakes) {
      f.y += f.s * k; f.w += 0.02 * k; f.x += Math.sin(f.w) * 0.5 * k;
      if (f.y > H + 5) { f.y = -5; f.x = rand(0, W); }
      sctx.beginPath(); sctx.arc(f.x, f.y, f.r, 0, 7); sctx.fill();
    }
    for (let i = confetti.length - 1; i >= 0; i--) {
      const c = confetti[i];
      c.vx *= 0.985; c.vy = c.vy * 0.985 + 0.22 * k; if (c.vy > 4) c.vy = 4;
      c.x += (c.vx + Math.sin(c.rot) * 0.6) * k; c.y += c.vy * k; c.rot += c.vr * k;
      if (c.y > H + 20) { confetti.splice(i, 1); continue; }
      sctx.save(); sctx.translate(c.x, c.y); sctx.rotate(c.rot); sctx.scale(1, Math.cos(c.rot * 2));
      sctx.fillStyle = c.c;
      if (c.shape === 'circle') { sctx.beginPath(); sctx.arc(0, 0, c.h, 0, 7); sctx.fill(); }
      else sctx.fillRect(-c.w / 2, -c.h / 2, c.w, c.h);
      sctx.restore();
    }
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);

  // ---------- big celebration ----------
  function celebrate() {
    const flash = document.getElementById('flash');
    if (flash) { flash.classList.remove('on'); void flash.offsetWidth; flash.classList.add('on'); }
    confettiBurst(320, W * 0.3, H * 0.45);
    confettiBurst(320, W * 0.7, H * 0.45);
    setTimeout(() => confettiRain(260), 400);
    for (let i = 0; i < 8; i++) setTimeout(() => launch(rand(W * 0.1, W * 0.9), true), i * 280);
    fountain(W * 0.06, 9000); fountain(W * 0.94, 9000);
    intensity = 1.6;
    clearTimeout(celebrate._t); celebrate._t = setTimeout(() => (intensity = 0.6), 9000);
  }

  return {
    launch, celebrate, confettiBurst, confettiRain, fountain, boom,
    setIntensity: (v) => (intensity = v),
    unlockAudio: () => { const a = ac(); if (a && a.state === 'suspended') a.resume(); },
    toggleMute: () => (muted = !muted),
    size: () => ({ W, H }),
  };
})();
