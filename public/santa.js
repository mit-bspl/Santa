// Santa puppet: cursor-following head & eyes, blinking, talking mouth, waving, speech
const Santa = (() => {
  const svg = document.getElementById('santa');
  const headFollow = document.getElementById('headFollow');
  const pupils = [...svg.querySelectorAll('.pupil')];
  const lids = [...svg.querySelectorAll('.lid')];
  const mouthOpen = document.getElementById('mouthOpen');
  const mouthClip = document.getElementById('mouthClipShape');
  const tongue = document.getElementById('tongue');
  const stache = document.getElementById('stache');
  const armL = document.getElementById('armL');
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
    let target = 0;
    if (talking && analyser) {
      analyser.getByteTimeDomainData(abuf);
      let sum = 0;
      for (let i = 0; i < abuf.length; i++) {
        const v = (abuf[i] - 128) / 128;
        sum += v * v;
      }
      const rms = Math.sqrt(sum / abuf.length);
      // Silence gate snaps pauses between words/sentences cleanly closed
      const gated = Math.max(0, rms - 0.022);
      target = Math.min(1, Math.pow(gated * 7.2, 0.8));
    } else if (talking) {
      // Fallback open/close syllable rhythm when AnalyserNode isn't available
      if (now > mouthNext) {
        const isOpen = mouthTarget > 0.25;
        mouthTarget = isOpen ? 0.02 : 0.45 + Math.random() * 0.55;
        mouthNext = now + (isOpen ? 65 + Math.random() * 55 : 85 + Math.random() * 75);
      }
      target = Math.max(mouthTarget, pulse);
    }
    pulse *= 0.78;
    const speed = target > mouthVal ? 0.52 : 0.34;
    mouthVal += (target - mouthVal) * speed;
    if (!talking && mouthVal < 0.01) mouthVal = 0;

    const rx = (18 - mouthVal * 2.5).toFixed(2);
    const ry = (2.2 + mouthVal * 13.8).toFixed(2);
    const cy = (233 + mouthVal * 7).toFixed(2);
    mouthOpen.setAttribute('rx', rx);
    mouthOpen.setAttribute('ry', ry);
    mouthOpen.setAttribute('cy', cy);
    mouthClip.setAttribute('rx', rx);
    mouthClip.setAttribute('ry', ry);
    mouthClip.setAttribute('cy', cy);
    tongue.setAttribute('cy', (243 + mouthVal * 7).toFixed(2));
    stache.setAttribute('transform', `translate(0 ${(-mouthVal * 3.5).toFixed(2)})`);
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
    armL.classList.add('wave');
    clearTimeout(wave._t);
    wave._t = setTimeout(() => {
      armR.classList.remove('wave');
      armL.classList.remove('wave');
    }, ms);
  }
  function jump() {
    body.classList.remove('jump'); void body.getBoundingClientRect(); body.classList.add('jump');
    clearTimeout(jump._t); jump._t = setTimeout(() => body.classList.remove('jump'), 1900);
  }

  // ---------- speech ----------
  const DEFAULT_GEMINI = 'gemini:en-in-podcaster-1';
  let voice = null, geminiVoice = 'en-in-podcaster-1', voiceName = DEFAULT_GEMINI, runId = 0, pitch = 1, rate = 1;
  let ttsAbort = null, curBlobUrl = null;
  const synth = window.speechSynthesis;
  function voices() { return synth ? synth.getVoices() : []; }
  function pickDefaultVoice() {
    const vs = voices().filter((v) => /^en/i.test(v.lang));
    const prefs = [/en-IN/i, /Rishi/i, /Prabhat/i, /Neerja/i, /Daniel/i, /Google UK English Male/i, /Microsoft (Guy|Ryan|David|Mark)/i, /Alex/i, /Fred/i, /Arthur/i, /Male/i];
    for (const re of prefs) { const v = vs.find((x) => re.test(x.name) || re.test(x.lang)); if (v) return v; }
    return vs[0] || voices()[0] || null;
  }
  function setVoice(name) {
    if (typeof name === 'string' && name.startsWith('gemini:')) {
      geminiVoice = name.slice(7) || 'en-in-podcaster-1';
      voiceName = 'gemini:' + geminiVoice;
      voice = null;
      return;
    }
    if (name) {
      geminiVoice = null;
      voice = voices().find((v) => v.name === name) || pickDefaultVoice();
      voiceName = voice ? voice.name : name;
    }
  }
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
    if (!analyser) pulse = 1;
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

  const activeAudios = new Set();
  let curSource = null;
  function killAudio(audio, src) {
    if (audio) {
      try { audio.muted = true; audio.volume = 0; audio.pause(); audio.removeAttribute('src'); audio.load(); } catch {}
      activeAudios.delete(audio);
    }
    if (src) { try { src.disconnect(); } catch {} }
  }

  function cancelSpeech() {
    if (ttsAbort) { ttsAbort.abort(); ttsAbort = null; }
    for (const a of [...activeAudios]) killAudio(a);
    curAudio = null;
    if (curSource) { try { curSource.disconnect(); } catch {} curSource = null; }
    if (analyser) { try { analyser.disconnect(); } catch {} analyser = null; }
    if (curBlobUrl) { URL.revokeObjectURL(curBlobUrl); curBlobUrl = null; }
    if (synth) { try { synth.pause(); } catch {} synth.cancel(); }
  }

  async function sayBrowser(text, { name = '', onDone } = {}, id) {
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

  function prefetch(text) {
    const spoken = String(text || '').trim();
    if (!spoken || !geminiVoice) return;
    fetch('/api/tts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: spoken, voice: geminiVoice }),
    }).catch(() => {});
  }

  async function say(text, { name = '', ttsText = '', onDone } = {}) {
    const id = ++runId;
    cancelSpeech();
    if (!text || !String(text).trim()) { if (onDone) onDone(); return; }
    const spoken = String(ttsText || text).trim();
    if (geminiVoice) {
      const ac = new AbortController();
      ttsAbort = ac;
      const timer = setTimeout(() => ac.abort(), 16000);
      try {
        const r = await fetch('/api/tts', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ text: spoken, voice: geminiVoice }),
          signal: ac.signal,
        });
        clearTimeout(timer);
        if (id !== runId) return;
        if (r.ok) {
          const blob = await r.blob();
          if (id !== runId) return;
          const blobUrl = URL.createObjectURL(blob);
          playAudio(blobUrl, text, {
            name,
            onDone,
            playbackRate: rate,
            revokeUrl: true,
            onError: () => { if (id === runId) sayBrowser(text, { name, onDone }, id); },
          }, id);
          return;
        }
      } catch (err) {
        clearTimeout(timer);
        if (id !== runId) return;
        console.warn('Gemini TTS failed, falling back to browser voice:', err);
      }
      if (id !== runId) return;
    }
    return sayBrowser(text, { name, onDone }, id);
  }

  // Play a recorded voice file (e.g. Gemini TTS or ElevenLabs mp3) with the mouth following the sound
  let actx = null, curAudio = null;
  function unlock() {
    try {
      actx = actx || new (window.AudioContext || window.webkitAudioContext)();
      if (actx.state === 'suspended') actx.resume();
    } catch {}
  }
  function playAudio(url, text, { name = '', onDone, onError, playbackRate = 1, revokeUrl = false } = {}, existingId) {
    const id = existingId != null ? existingId : ++runId;
    if (existingId == null) cancelSpeech();
    if (id !== runId) { if (revokeUrl) URL.revokeObjectURL(url); return; }
    if (revokeUrl) curBlobUrl = url;
    const plan = build(text, name);
    const audio = new Audio(url); curAudio = audio; activeAudios.add(audio);
    audio.playbackRate = Math.max(0.7, Math.min(1.4, playbackRate || 1));
    if ('preservesPitch' in audio) audio.preservesPitch = true;
    let src = null;
    try {
      actx = actx || new (window.AudioContext || window.webkitAudioContext)();
      if (actx.state === 'suspended') actx.resume();
      src = actx.createMediaElementSource(audio); curSource = src;
      analyser = actx.createAnalyser(); analyser.fftSize = 1024; abuf = new Uint8Array(analyser.fftSize);
      src.connect(analyser); analyser.connect(actx.destination);
    } catch { analyser = null; }
    // word highlight: spread words across the audio by their length
    const weights = []; let totalW = 0;
    bubbleText.querySelectorAll('.w').forEach((el) => { const w = el.textContent.length + 2; weights.push(w); totalW += w; });
    let hl = null;
    const release = () => { if (revokeUrl && curBlobUrl === url) { URL.revokeObjectURL(url); curBlobUrl = null; } };
    const cleanup = () => {
      clearInterval(hl);
      killAudio(audio, src);
      if (curAudio === audio) curAudio = null;
      if (curSource === src) curSource = null;
      analyser = null;
      release();
    };
    const end = () => {
      if (id !== runId) return cleanup();
      mark(plan.total); talking = false; cleanup();
      document.body.classList.remove('talking'); wave(1800); if (onDone) onDone();
    };
    audio.onplay = () => {
      if (id !== runId) return cleanup();
      bubble.classList.remove('hidden'); document.body.classList.add('talking'); talking = true; wave(2200);
      hl = setInterval(() => {
        if (id !== runId) return clearInterval(hl);
        const d = audio.duration || 1, pos = (audio.currentTime / d) * totalW;
        let acc = 0, i = 0; while (i < weights.length && acc + weights[i] < pos) acc += weights[i++];
        mark(i);
      }, 80);
    };
    audio.onended = end;
    audio.onerror = () => {
      if (id !== runId) return cleanup();
      talking = false; cleanup();
      if (onError) return onError();
      console.warn('Audio failed, using browser voice:', url);
      sayBrowser(text, { name, onDone }, id);
    };
    audio.play().catch(() => { if (id !== runId) return cleanup(); audio.onerror(); });
  }

  function stop() {
    runId++;
    cancelSpeech();
    talking = false;
    document.body.classList.remove('talking');
    bubble.classList.add('hidden');
  }
  function hideBubble() { bubble.classList.add('hidden'); }

  function setDancing(on) { dancing = !!on; }
  return { say, playAudio, prefetch, stop, wave, jump, unlock, hideBubble, setDancing, voices, setVoice, setTuning, pickDefaultVoice,
    get voice() { return voice; }, get voiceName() { return voiceName; }, get tuning() { return { pitch, rate }; } };
})();
