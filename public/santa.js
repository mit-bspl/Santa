// Santa puppet: cursor-following head & eyes, blinking, talking mouth, waving, speech
const Santa = (() => {
  const svg = document.getElementById('santa');
  const headFollow = document.getElementById('headFollow');
  const pupils = [...svg.querySelectorAll('.pupil')];
  const lids = [...svg.querySelectorAll('.lid')];
  const mouthOpen = document.getElementById('mouthOpen');
  const tongue = document.getElementById('tongue');
  const stache = document.getElementById('stache');
  const armR = document.getElementById('armR');
  const body = document.getElementById('santaBody');
  const hat = document.getElementById('hat');
  const bubble = document.getElementById('bubble');
  const bubbleText = document.getElementById('bubbleText');

  // ---------- look at cursor ----------
  let mouse = { x: innerWidth / 2, y: innerHeight / 2 }, lastMove = performance.now();
  let look = { x: 0, y: 0 }, lookTarget = { x: 0, y: 0 };
  addEventListener('mousemove', (e) => { mouse = { x: e.clientX, y: e.clientY }; lastMove = performance.now(); });
  addEventListener('touchmove', (e) => { const t = e.touches[0]; mouse = { x: t.clientX, y: t.clientY }; lastMove = performance.now(); }, { passive: true });

  function headScreenPos() {
    const r = svg.getBoundingClientRect();
    return { x: r.left + (210 / 420) * r.width, y: r.top + (178 / 520) * r.height, s: r.width };
  }

  let wanderAt = 0;
  function updateLookTarget(now) {
    if (now - lastMove > 5000) {
      // nobody moving the mouse: Santa looks around the room by himself
      if (now > wanderAt) { lookTarget = { x: (Math.random() * 2 - 1) * 0.9, y: (Math.random() * 2 - 1) * 0.5 }; wanderAt = now + 1200 + Math.random() * 2000; }
      return;
    }
    const h = headScreenPos();
    const dx = mouse.x - h.x, dy = mouse.y - h.y;
    const reach = Math.max(innerWidth, innerHeight) * 0.45;
    lookTarget = { x: Math.max(-1, Math.min(1, dx / reach)), y: Math.max(-1, Math.min(1, dy / reach)) };
  }

  // ---------- blinking ----------
  let blinkT = -1, nextBlink = performance.now() + 2000;
  function lidHeight(now) {
    if (now > nextBlink && blinkT < 0) { blinkT = now; }
    if (blinkT < 0) return 0;
    const p = (now - blinkT) / 180;
    if (p >= 1) { blinkT = -1; nextBlink = now + 1800 + Math.random() * 3500; if (Math.random() < 0.2) nextBlink = now + 200; return 0; }
    return Math.sin(p * Math.PI) * 32;
  }

  // ---------- mouth ----------
  let dancing = false;
  let talking = false, mouthVal = 0, mouthTarget = 0, mouthNext = 0, pulse = 0;
  let analyser = null, abuf = null;
  function updateMouth(now) {
    if (talking && analyser) {
      analyser.getByteTimeDomainData(abuf);
      let sum = 0; for (let i = 0; i < abuf.length; i++) { const v = (abuf[i] - 128) / 128; sum += v * v; }
      mouthTarget = Math.min(1, Math.sqrt(sum / abuf.length) * 5.5);
    } else if (talking) {
      if (now > mouthNext) { mouthTarget = Math.random() < 0.18 ? 0.05 : 0.3 + Math.random() * 0.7; mouthNext = now + 70 + Math.random() * 90; }
    } else mouthTarget = 0;
    const t = Math.max(mouthTarget, pulse);
    pulse *= 0.85;
    mouthVal += (t - mouthVal) * 0.35;
    mouthOpen.setAttribute('ry', (3 + mouthVal * 15).toFixed(2));
    mouthOpen.setAttribute('cy', (234 + mouthVal * 6).toFixed(2));
    tongue.setAttribute('ry', (mouthVal * 6).toFixed(2));
    tongue.setAttribute('cy', (238 + mouthVal * 12).toFixed(2));
    stache.setAttribute('transform', `translate(0 ${(-mouthVal * 3).toFixed(2)})`);
  }

  function tick(now) {
    updateLookTarget(now);
    look.x += (lookTarget.x - look.x) * 0.12;
    look.y += (lookTarget.y - look.y) * 0.12;
    const bob = dancing ? Math.abs(Math.sin(now / 179)) * -10 : talking ? Math.sin(now / 130) * 2 : 0;
    const tilt = dancing ? Math.sin(now / 357) * 12 : 0;
    headFollow.setAttribute('transform',
      `translate(${(look.x * 16).toFixed(2)} ${(look.y * 9 + bob).toFixed(2)}) rotate(${(look.x * 9 + tilt).toFixed(2)} 210 240)`);
    pupils.forEach((p) => p.setAttribute('transform', `translate(${(look.x * 5.5).toFixed(2)} ${(look.y * 6).toFixed(2)})`));
    hat.setAttribute('transform', `rotate(${(-look.x * 4).toFixed(2)} 210 130)`);
    const lh = lidHeight(now);
    lids.forEach((l) => l.setAttribute('height', lh.toFixed(1)));
    updateMouth(now);
    requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);

  // ---------- actions ----------
  function wave(ms = 2500) {
    armR.classList.add('wave');
    clearTimeout(wave._t); wave._t = setTimeout(() => armR.classList.remove('wave'), ms);
  }
  function jump() {
    body.classList.remove('jump'); void body.getBoundingClientRect(); body.classList.add('jump');
    clearTimeout(jump._t); jump._t = setTimeout(() => body.classList.remove('jump'), 1900);
  }

  // ---------- speech ----------
  let voice = null, runId = 0, pitch = 0.75, rate = 1.05;
  const synth = window.speechSynthesis;
  function voices() { return synth ? synth.getVoices() : []; }
  function pickDefaultVoice() {
    const vs = voices().filter((v) => /^en/i.test(v.lang));
    const prefs = [/Daniel/i, /Google UK English Male/i, /Microsoft (Guy|Ryan|David|Mark)/i, /Alex/i, /Fred/i, /Arthur/i, /Male/i, /Rishi/i];
    for (const re of prefs) { const v = vs.find((x) => re.test(x.name)); if (v) return v; }
    return vs[0] || voices()[0] || null;
  }
  function setVoice(name) { voice = voices().find((v) => v.name === name) || pickDefaultVoice(); }
  function setTuning(p, r) { if (p > 0) pitch = Math.min(2, p); if (r > 0) rate = Math.min(2, r); }

  function esc(s) { return s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }

  // Splits text into sentences; each has words with char offsets so we can highlight as Santa speaks
  function build(text, highlightName) {
    const sentences = text.match(/[^.!?]+[.!?]*\s*/g) || [text];
    const nameParts = (highlightName || '').toLowerCase().split(/\s+/).filter(Boolean);
    const out = []; let html = ''; let gi = 0;
    sentences.forEach((s) => {
      const words = []; const re = /\S+/g; let m;
      while ((m = re.exec(s))) {
        const clean = m[0].toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
        const isName = nameParts.includes(clean);
        words.push({ start: m.index, idx: gi });
        html += `<span class="w todo${isName ? ' nm' : ''}" data-i="${gi}">${esc(m[0])}</span> `;
        gi++;
      }
      const t = s.trim();
      out.push({ text: t, words, hoho: /\bho\s*ho/i.test(t), excited: /!\s*$/.test(t),
        hasName: nameParts.some((n) => t.toLowerCase().includes(n)) });
    });
    bubbleText.innerHTML = html;
    return { sentences: out, total: gi };
  }
  function mark(i) {
    bubbleText.querySelectorAll('.w').forEach((el) => {
      const n = +el.dataset.i;
      el.classList.toggle('said', n < i); el.classList.toggle('now', n === i); el.classList.toggle('todo', n > i);
    });
    pulse = 1;
  }

  function speakSentence(s, id) {
    return new Promise((resolve) => {
      let idx = 0, gotBoundary = false, timer = null, done = false;
      const finish = () => { if (done) return; done = true; clearInterval(timer); resolve(); };
      const fallbackStep = () => { if (idx < s.words.length) { mark(s.words[idx].idx); idx++; } };
      const useFake = !synth || !voices().length;
      if (useFake) {
        // no speech engine: animate on a timer so the show still works
        fallbackStep();
        timer = setInterval(() => { if (id !== runId) return finish(); if (idx >= s.words.length) return finish(); fallbackStep(); }, 330);
        return;
      }
      const u = new SpeechSynthesisUtterance(s.text);
      if (voice) u.voice = voice;
      // vary pitch and speed per sentence so Santa sounds excited, not flat
      let pm = 1 + (Math.random() * 0.12 - 0.06), rm = 1 + (Math.random() * 0.06 - 0.03);
      if (s.excited) { pm += 0.15; rm += 0.06; }
      if (s.hasName) { pm += 0.2; rm -= 0.04; }
      if (s.hoho) { pm += 0.35; rm += 0.12; }
      u.pitch = Math.min(2, pitch * pm); u.rate = Math.min(2, rate * rm); u.volume = 1;
      u.onstart = () => {
        fallbackStep();
        // some voices don't fire word boundaries: estimate timing instead
        setTimeout(() => { if (!gotBoundary && !done) timer = setInterval(fallbackStep, 360); }, 700);
      };
      u.onboundary = (e) => {
        if (e.name && e.name !== 'word') return;
        gotBoundary = true;
        let w = 0; for (let j = 0; j < s.words.length; j++) if (s.words[j].start <= e.charIndex) w = j;
        idx = w + 1; mark(s.words[w].idx);
      };
      u.onend = finish; u.onerror = finish;
      synth.speak(u);
      // safety net in case onend never fires
      setTimeout(finish, 2500 + s.text.length * 140);
    });
  }

  async function say(text, { name = '', onDone } = {}) {
    const id = ++runId;
    if (synth) synth.cancel();
    const plan = build(text, name);
    bubble.classList.remove('hidden');
    document.body.classList.add('talking');
    talking = true;
    wave(2200);
    for (const s of plan.sentences) {
      if (id !== runId) return;
      await speakSentence(s, id);
      if (id !== runId) return;
      await new Promise((r) => setTimeout(r, s.excited ? 120 : 60));
    }
    if (id !== runId) return;
    mark(plan.total);
    talking = false;
    document.body.classList.remove('talking');
    wave(1800);
    if (onDone) onDone();
  }

  // Play a recorded voice file (e.g. made with ElevenLabs) with the mouth following the sound
  let actx = null, curAudio = null;
  function playAudio(url, text, { name = '', onDone } = {}) {
    const id = ++runId;
    if (synth) synth.cancel();
    if (curAudio) { curAudio.pause(); curAudio = null; }
    const plan = build(text, name);
    const audio = new Audio(url); curAudio = audio;
    try {
      actx = actx || new (window.AudioContext || window.webkitAudioContext)();
      if (actx.state === 'suspended') actx.resume();
      const src = actx.createMediaElementSource(audio);
      analyser = actx.createAnalyser(); analyser.fftSize = 1024; abuf = new Uint8Array(analyser.fftSize);
      src.connect(analyser); analyser.connect(actx.destination);
    } catch { analyser = null; }
    // word highlight: spread words across the audio by their length
    const weights = []; let totalW = 0;
    bubbleText.querySelectorAll('.w').forEach((el) => { const w = el.textContent.length + 2; weights.push(w); totalW += w; });
    let hl = null;
    const end = () => {
      if (id !== runId) return;
      clearInterval(hl); mark(plan.total); talking = false; analyser = null;
      document.body.classList.remove('talking'); wave(1800); if (onDone) onDone();
    };
    audio.onplay = () => {
      bubble.classList.remove('hidden'); document.body.classList.add('talking'); talking = true; wave(2200);
      hl = setInterval(() => {
        if (id !== runId) return clearInterval(hl);
        const d = audio.duration || 1, pos = (audio.currentTime / d) * totalW;
        let acc = 0, i = 0; while (i < weights.length && acc + weights[i] < pos) acc += weights[i++];
        mark(i);
      }, 80);
    };
    audio.onended = end;
    audio.onerror = () => { if (id !== runId) return; console.warn('Audio failed, using browser voice:', url); say(text, { name, onDone }); };
    audio.play().catch(() => audio.onerror());
  }

  function stop() {
    runId++;
    if (curAudio) { curAudio.pause(); curAudio = null; }
    analyser = null;
    if (synth) synth.cancel();
    talking = false;
    document.body.classList.remove('talking');
    bubble.classList.add('hidden');
  }
  function hideBubble() { bubble.classList.add('hidden'); }

  function setDancing(on) { dancing = !!on; }
  return { say, playAudio, stop, wave, jump, hideBubble, setDancing, voices, setVoice, setTuning, pickDefaultVoice,
    get voice() { return voice; }, get tuning() { return { pitch, rate }; } };
})();
