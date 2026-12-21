// Party sounds, all made live in the browser (no audio files needed):
// Jingle Bells background music (public-domain tune) that ducks while Santa talks,
// applause + cheering, drumroll + cymbal crash, wheel ticks, countdown beeps, time's-up horn, rimshot.
const Sound = (() => {
  let ctx = null, master = null, musicBus = null, muted = false;
  function ac() {
    if (!ctx) {
      try {
        ctx = new (window.AudioContext || window.webkitAudioContext)();
        master = ctx.createGain(); master.gain.value = 1; master.connect(ctx.destination);
        musicBus = ctx.createGain(); musicBus.gain.value = 0; musicBus.connect(master);
      } catch { return null; }
    }
    return ctx;
  }
  function unlock() { const a = ac(); if (a && a.state === 'suspended') a.resume(); }
  function setMuted(m) {
    muted = m;
    if (master) master.gain.setTargetAtTime(m ? 0 : 1, ctx.currentTime, 0.05);
    if (bgAudio) bgAudio.muted = !!m;
  }

  const noiseBuf = (sec) => {
    const a = ac(), b = a.createBuffer(1, Math.ceil(a.sampleRate * sec), a.sampleRate), d = b.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return b;
  };
  function playBuf(buf, { gain = 1, when = 0, filter } = {}) {
    const a = ac(); if (!a) return;
    const s = a.createBufferSource(); s.buffer = buf;
    const g = a.createGain(); g.gain.value = gain;
    let node = s;
    if (filter) { const f = a.createBiquadFilter(); Object.assign(f, { type: filter.type }); f.frequency.value = filter.f; if (filter.q) f.Q.value = filter.q; node.connect(f); node = f; }
    node.connect(g).connect(master); s.start(a.currentTime + when);
    return s;
  }
  function tone(freq, dur, { type = 'sine', gain = 0.2, when = 0, slideTo, bus } = {}) {
    const a = ac(); if (!a) return;
    const t = a.currentTime + when;
    const o = a.createOscillator(); o.type = type; o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    const g = a.createGain(); g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(bus || master); o.start(t); o.stop(t + dur + 0.05);
  }

  // ---------- applause + cheering ----------
  function applause(sec = 5) {
    const a = ac(); if (!a) return;
    const sr = a.sampleRate, b = a.createBuffer(2, Math.ceil(sr * sec), sr);
    for (let ch = 0; ch < 2; ch++) {
      const d = b.getChannelData(ch);
      for (let c = 0; c < 26; c++) { // 26 people clapping at their own speed
        let t = Math.random() * 0.3; const rate = 3.5 + Math.random() * 3, loud = 0.4 + Math.random() * 0.6;
        while (t < sec) {
          const env = Math.min(1, t / 0.4) * Math.min(1, (sec - t) / 1.6);
          const start = Math.floor(t * sr), len = Math.floor(sr * (0.006 + Math.random() * 0.01));
          for (let i = 0; i < len && start + i < d.length; i++) d[start + i] += (Math.random() * 2 - 1) * Math.exp(-i / (len / 3)) * loud * env * 0.18;
          t += 1 / rate + (Math.random() - 0.5) * 0.06;
        }
      }
    }
    playBuf(b, { gain: 0.9, filter: { type: 'bandpass', f: 1800, q: 0.6 } });
    // crowd roar + a few whistles and "whoo"s
    crowd(sec);
    for (let i = 0; i < 4; i++) tone(1400 + Math.random() * 600, 0.5, { gain: 0.04, when: 0.3 + Math.random() * 2, slideTo: 2400 + Math.random() * 600 });
    for (let i = 0; i < 5; i++) tone(260 + Math.random() * 120, 0.7, { type: 'sawtooth', gain: 0.015, when: 0.2 + Math.random() * 2.2, slideTo: 520 + Math.random() * 200 });
  }
  function crowd(sec) {
    const a = ac(); if (!a) return;
    const s = a.createBufferSource(); s.buffer = noiseBuf(sec);
    const f = a.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 650; f.Q.value = 0.7;
    const g = a.createGain(), t = a.currentTime;
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.12, t + 0.6);
    g.gain.setValueAtTime(0.12, t + sec * 0.5); g.gain.exponentialRampToValueAtTime(0.0001, t + sec);
    s.connect(f).connect(g).connect(master); s.start();
  }

  // ---------- drumroll + crash ----------
  function drumroll(sec = 4) {
    const a = ac(); if (!a) return () => {};
    const sr = a.sampleRate, b = a.createBuffer(1, Math.ceil(sr * sec), sr), d = b.getChannelData(0);
    for (let t = 0, k = 0; t < sec; t += 0.034, k++) {
      const amp = 0.25 + 0.75 * Math.pow(t / sec, 1.6), start = Math.floor(t * sr), len = Math.floor(sr * 0.05);
      for (let i = 0; i < len && start + i < d.length; i++) {
        const e = Math.exp(-i / (sr * 0.012));
        d[start + i] += ((Math.random() * 2 - 1) * 0.8 + Math.sin(2 * Math.PI * 190 * i / sr) * 0.4) * e * amp * (k % 2 ? 0.85 : 1);
      }
    }
    const src = playBuf(b, { gain: 0.5 });
    return () => { try { src && src.stop(); } catch {} };
  }
  function crash() {
    const a = ac(); if (!a) return;
    const b = noiseBuf(2.5), d = b.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] *= Math.exp(-i / (a.sampleRate * 0.5));
    playBuf(b, { gain: 0.35, filter: { type: 'highpass', f: 4000 } });
    tone(70, 0.6, { gain: 0.5, slideTo: 40 });
  }

  // ---------- small effects ----------
  const tick = () => tone(2200, 0.03, { type: 'square', gain: 0.05 });
  const beep = (hi) => tone(hi ? 1320 : 880, hi ? 0.5 : 0.15, { gain: 0.25 });
  function horn() {
    [220, 277, 330].forEach((f) => tone(f, 1.3, { type: 'sawtooth', gain: 0.09 }));
    [220, 277, 330].forEach((f) => tone(f * 1.005, 1.3, { type: 'square', gain: 0.03 }));
  }
  function rimshot() {
    tone(160, 0.18, { gain: 0.5, slideTo: 90 });
    tone(110, 0.25, { gain: 0.5, slideTo: 60, when: 0.16 });
    const a = ac(); if (!a) return;
    const b = noiseBuf(1.2), d = b.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] *= Math.exp(-i / (a.sampleRate * 0.25));
    playBuf(b, { gain: 0.3, when: 0.42, filter: { type: 'highpass', f: 5000 } });
  }
  function whoosh() {
    const a = ac(); if (!a) return;
    const s = a.createBufferSource(); s.buffer = noiseBuf(0.8);
    const f = a.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 2; const t = a.currentTime;
    f.frequency.setValueAtTime(300, t); f.frequency.exponentialRampToValueAtTime(4000, t + 0.7);
    const g = a.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.3, t + 0.3); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.8);
    s.connect(f).connect(g).connect(master); s.start();
  }
  const pop = () => tone(500 + Math.random() * 400, 0.08, { gain: 0.06, slideTo: 1200 });

  // ---------- Jingle Bells background MP3 ----------
  let playing = false, duck = false, level = 0.35, bgAudio = null, bgFade = null;
  function ensureBg() {
    if (!bgAudio) {
      bgAudio = new Audio('jingle-bells.mp3');
      bgAudio.loop = true;
      bgAudio.preload = 'auto';
      bgAudio.volume = 0;
      bgAudio.muted = muted;
    }
    return bgAudio;
  }
  function musicLevel() { return playing ? (duck ? level * 0.22 : level) : 0; }
  function applyLevel() {
    const el = bgAudio; if (!el) return;
    el.muted = muted;
    const target = musicLevel();
    clearInterval(bgFade);
    bgFade = setInterval(() => {
      const diff = target - el.volume;
      if (Math.abs(diff) <= 0.02) {
        el.volume = target;
        clearInterval(bgFade);
        if (!playing && target === 0) el.pause();
      } else {
        el.volume = Math.max(0, Math.min(1, el.volume + diff * 0.25));
      }
    }, 35);
  }
  function music(on, opts = {}) {
    if (opts.level) level = opts.level;
    const el = ensureBg();
    if (on && !playing) {
      playing = true;
      el.play().catch(() => {});
    } else if (!on && playing) {
      playing = false;
    }
    applyLevel();
  }
  // lower the music whenever Santa is speaking
  setInterval(() => { const d = document.body.classList.contains('talking'); if (d !== duck) { duck = d; applyLevel(); } }, 150);

  return { unlock, setMuted, get muted() { return muted; }, applause, drumroll, crash, tick, beep, horn, rimshot, whoosh, pop,
    music, get musicOn() { return playing; } };
})();
