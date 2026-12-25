// Stage controller: decorations, start screen, live commands from the admin page
(() => {
  // flash layer
  const flash = document.createElement('div'); flash.id = 'flash'; document.body.appendChild(flash);

  // twinkling stars
  const stars = document.getElementById('stars');
  for (let i = 0; i < 140; i++) {
    const s = document.createElement('i');
    s.style.left = Math.random() * 100 + '%'; s.style.top = Math.random() * 65 + '%';
    s.style.setProperty('--d', 1.5 + Math.random() * 3 + 's'); s.style.setProperty('--dl', -Math.random() * 4 + 's');
    if (Math.random() < 0.15) { s.style.width = s.style.height = '3px'; }
    stars.appendChild(s);
  }

  // Christmas lights
  const lights = document.getElementById('lights');
  const cols = ['#ff3b3b', '#ffd54a', '#3bff7a', '#3bb8ff', '#ff6bd5'];
  const n = Math.round(innerWidth / 55);
  for (let i = 0; i < n; i++) {
    const b = document.createElement('b');
    const t = i / (n - 1);
    b.style.setProperty('--c', cols[i % cols.length]);
    b.style.setProperty('--dl', (i % 3) * 0.4 + 's');
    b.style.setProperty('--sag', Math.sin(t * Math.PI) * 14 + 'px');
    lights.appendChild(b);
  }

  // sleigh flies by every so often
  const sleigh = document.getElementById('sleigh');
  function flySleigh() { sleigh.classList.remove('fly'); void sleigh.offsetWidth; sleigh.classList.add('fly'); }
  setInterval(flySleigh, 25000); setTimeout(flySleigh, 4000);

  // ---------- title ----------
  const title = document.getElementById('title');
  const subtitle = document.getElementById('subtitle');
  function setIdleTitle() {
    title.className = 'title'; title.style.fontSize = ''; title.textContent = 'Merry Christmas!';
    subtitle.textContent = '🎄 Santa is watching!....Let\'s see who cracks the clue first! 🎄';
  }
  function revealName(name, team) {
    title.className = 'title winner';
    title.innerHTML = '';
    const len = name.length + 4; title.style.fontSize = len > 16 ? Math.max(4, (11 * 15) / len) + 'vh' : '';
    [...('🎉 ' + name + ' 🎉')].forEach((ch, i) => {
      const s = document.createElement('span');
      s.className = 'ch' + (ch === ' ' ? ' sp' : '');
      s.textContent = ch === ' ' ? '\u00a0' : ch;
      s.style.setProperty('--i', i * 0.06 + 's');
      title.appendChild(s);
    });
    setTimeout(() => title.querySelectorAll('.ch').forEach((c) => c.classList.add('done')), 1200 + name.length * 60);
    subtitle.textContent = team ? `⭐ ${team} ⭐ is one of The Gifted Ones 🎁!` : '⭐ is one of The Gifted Ones 🎁! ⭐';
  }

  // ---------- commands ----------
  const fill = (s, name) => (s || '').replace(/\{name\}/g, name);
  let idleTimer = null, announceTimer = null;
  function backToIdle(ms = 9000) {
    clearTimeout(idleTimer);
    idleTimer = setTimeout(() => { Santa.hideBubble(); setIdleTitle(); FX.setIntensity(0.25); }, ms);
  }

  async function announce(cmd) {
    clearTimeout(idleTimer);
    clearTimeout(announceTimer);
    const p = cmd.person; const first = p.name.split(' ')[0];
    Party.clearShow(); Party.stopTimer(); Party.dance(false);
    Santa.stop();
    // General reveal line spoken for every employee after the drumroll
    const text = SantaLines.pick('revealLine');
    if (cmd.reveal) { // drumroll + slot machine first; pre-warm TTS while spinning
      if (!p.audio) Santa.prefetch(text);
      const landed = await Party.reveal(p.name, cmd.names);
      if (!landed) return;
    }
    revealName(p.name, p.team);
    FX.celebrate();
    Sound.applause(6);
    Santa.jump();
    Party.niceAdd(p.name, p.team);
    const opts = { name: p.name, onDone: () => { FX.celebrate(); backToIdle(12000); } };
    // if this person has a recorded voice file, play that; otherwise use the Gemini/browser voice
    const myShow = Party.bump();
    announceTimer = setTimeout(() => { if (Party.bump() - 1 !== myShow) return; p.audio ? Santa.playAudio(p.audio, text, opts) : Santa.say(text, opts); }, cmd.reveal ? 250 : 600);
  }

  function handle(cmd) {
    switch (cmd.type) {
      case 'riddle':
        clearTimeout(idleTimer); clearTimeout(announceTimer);
        Party.clearShow(); Party.stopTimer(); Party.dance(false); Santa.stop();
        Party.showRiddle((cmd.person && (cmd.person.riddle || cmd.person.script)) || cmd.text || '');
        break;
      case 'announce': announce(cmd); break;
      case 'hoho':
        clearTimeout(idleTimer); Santa.jump(); FX.confettiRain(150);
        Santa.say(SantaLines.pick('greeting'), { onDone: () => backToIdle(6000) });
        break;
      case 'say': {
        const msg = String(cmd.text || '').trim();
        if (!msg) break;
        clearTimeout(idleTimer); clearTimeout(announceTimer);
        Party.clearShow(); Party.dance(false); Santa.stop();
        Santa.jump();
        Santa.say(msg, { onDone: () => backToIdle(8000) });
        break;
      }
      case 'fireworks':
        FX.celebrate(); Santa.wave(3000); backToIdle(10000); break;
      case 'voice':
        applyVoice(cmd);
        if (cmd.test) { clearTimeout(idleTimer); Santa.say(SantaLines.pick('voiceTest'), { onDone: () => backToIdle(5000) }); }
        break;
      case 'stop-speech':
        clearTimeout(announceTimer); Santa.stop(); break;
      case 'stop':
        clearTimeout(announceTimer); Party.clearShow(); Party.stopTimer(); Party.dance(false); Santa.stop(); setIdleTitle(); FX.setIntensity(0.25); break;
      case 'reset': Party.niceClear(); break;
      case 'gift':
        clearTimeout(idleTimer); Party.clearShow(); Party.dance(false);
        Party.openGift(String(cmd.prize || 'mystery gift').slice(0, 60), cmd.name || '').then((ok) => ok && backToIdle(9000));
        break;
      case 'wheel':
        clearTimeout(idleTimer); Party.clearShow(); Party.dance(false);
        Party.spinWheel(cmd.names || [], cmd.target).then(() => backToIdle(10000));
        break;
      case 'timer': Party.startTimer(+cmd.seconds, cmd.label || ''); break;
      case 'timer-stop': Party.stopTimer(); break;
      case 'music': Sound.music(!!cmd.on, { tempo: 150, level: 0.35 }); break;
      case 'cheer': Sound.applause(6); FX.confettiRain(180); Santa.jump(); break;
      case 'dance': Party.clearShow(); Party.dance(!!cmd.on); if (!cmd.on) backToIdle(4000); break;
      case 'joke': clearTimeout(idleTimer); Party.clearShow(); Party.dance(false); Party.joke().then(() => backToIdle(5000)); break;
      case 'qr': Party.setQR(cmd.mode); break;
      case 'react': Party.react(cmd.e); break;
      case 'lines': cmd.lines ? SantaLines.set(cmd.lines) : loadLines(); break; // new words come with the command (online storage can lag a few seconds)
    }
  }

  // Santa's editable lines (saved from the admin page with the people list)
  async function loadLines() {
    try { const d = await (await fetch('/api/people', { cache: 'no-store' })).json(); SantaLines.set(d.lines); } catch {}
  }
  loadLines();

  // live connection to the server (Server-Sent Events)
  const conn = document.getElementById('conn');
  let started = false; const queue = [];
  function connect() {
    const es = new EventSource('/events?role=stage');
    es.onopen = () => { conn.textContent = '● live'; conn.className = 'conn ok'; reportVoices(); };
    es.onerror = () => { conn.textContent = '● reconnecting… (is the server running?)'; conn.className = 'conn bad'; };
    es.onmessage = (e) => {
      const cmd = JSON.parse(e.data);
      if (cmd.type === 'status') {
        const v = cmd.voiceSettings, cur = currentVoice();
        if (v && (v.name !== cur.name || v.pitch !== cur.pitch || v.rate !== cur.rate)) applyVoice(v);
        return;
      }
      started ? handle(cmd) : queue.push(cmd);
    };
  }
  connect();

  // ---------- start overlay & voice ----------
  const DEFAULT_GEMINI_VOICE = 'gemini:en-in-podcaster-1';
  const sel = document.createElement('select'); // voice is chosen from the admin page
  function loadSaved() {
    try { const v = JSON.parse(localStorage.getItem('santaVoiceSettings5') || 'null'); if (v && v.name) return v; } catch {}
    return null;
  }
  function currentVoice() {
    const t = Santa.tuning;
    return { name: Santa.voiceName || DEFAULT_GEMINI_VOICE, pitch: t.pitch, rate: t.rate };
  }
  function applyVoice(v) {
    if (!v) return;
    if (v.name) Santa.setVoice(v.name);
    Santa.setTuning(+v.pitch, +v.rate);
    const cur = currentVoice();
    try { localStorage.setItem('santaVoiceSettings5', JSON.stringify(cur)); } catch {}
    if (cur.name && [...sel.options].some((o) => o.value === cur.name)) sel.value = cur.name;
  }
  // tell the server which voices this browser has, so the admin can pick one
  function reportVoices() {
    const list = Santa.voices().map((v) => v.name);
    fetch('/api/command', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ type: 'voices', list, current: currentVoice() }) }).catch(() => {});
  }
  function fillVoices() {
    const vs = Santa.voices();
    const def = Santa.pickDefaultVoice();
    const savedV = loadSaved();
    const target = (savedV && savedV.name) || DEFAULT_GEMINI_VOICE;
    sel.innerHTML = `<option value="${DEFAULT_GEMINI_VOICE}">Gemini Santa</option>` +
      vs.filter((v) => /^en/i.test(v.lang)).concat(vs.filter((v) => !/^en/i.test(v.lang)))
        .map((v) => `<option value="${v.name}">${v.name}</option>`).join('');
    applyVoice({ pitch: 1, rate: 1, ...(savedV || {}), name: target });
    reportVoices();
  }
  fillVoices();
  if (window.speechSynthesis) speechSynthesis.onvoiceschanged = fillVoices;

  document.getElementById('startBtn').onclick = () => {
    applyVoice(currentVoice());
    reportVoices();
    FX.unlockAudio(); Sound.unlock(); Santa.unlock(); Party.setupQR();
    document.getElementById('start').classList.add('gone');
    started = true;
    Santa.jump(); Santa.wave(3000); FX.launch(undefined, true);
    queue.splice(0).forEach(handle);
  };

  // keyboard helpers
  let demoPeople = null;
  addEventListener('keydown', async (e) => {
    if (e.key === 'f' || e.key === 'F') { document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen(); }
    if (e.key === 'm' || e.key === 'M') { const m = FX.toggleMute(); Sound.setMuted(m); }
    if (e.key === 'j' || e.key === 'J') handle({ type: 'joke' });
    if (e.key === 'd' || e.key === 'D') handle({ type: 'dance', on: !Party.dancing });
    if (e.key === 'g' || e.key === 'G') handle({ type: 'music', on: !Sound.musicOn });
    if (e.key === 'c' || e.key === 'C') handle({ type: 'cheer' });
    if (e.key === 't' || e.key === 'T') {
      demoPeople = demoPeople || (await (await fetch('/api/people')).json());
      const p = demoPeople.people[(Math.random() * demoPeople.people.length) | 0];
      handle({ type: 'announce', reveal: true, names: demoPeople.people.map((x) => x.name), person: p, intro: demoPeople.intro, outro: demoPeople.outro });
    }
    if (e.key === 'h' || e.key === 'H') handle({ type: 'hoho' });
    if (e.key === ' ') { FX.launch(undefined, true); }
  });
  addEventListener('click', (e) => { if (started && e.target.closest('#start, #nice') == null) FX.launch(e.clientX, true); });
})();
