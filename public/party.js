// Party features on the Santa screen: drumroll slot reveal, gift box, spin the wheel, game timer,
// dance mode, jokes, phone reactions + QR code, and the Nice List winner wall.
const Party = (() => {
  const $ = (h) => { const t = document.createElement('template'); t.innerHTML = h.trim(); return t.content.firstChild; };
  const banner = document.getElementById('banner');
  const title = document.getElementById('title');
  const subtitle = document.getElementById('subtitle');
  const pick = (a) => a[(Math.random() * a.length) | 0];
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  let showId = 0; // bumps whenever a new show starts, so older animations stop
  // big animated title (same look as a winner's name); shrinks for long text
  function bigTitle(text, sub) {
    title.className = 'title winner'; title.innerHTML = '';
    const len = [...text].length; title.style.fontSize = len > 16 ? Math.max(4, (11 * 15) / len) + 'vh' : '';
    [...text].forEach((ch, i) => { const s = document.createElement('span'); s.className = 'ch' + (ch === ' ' ? ' sp' : ''); s.textContent = ch === ' ' ? '\u00a0' : ch; s.style.setProperty('--i', i * 0.05 + 's'); title.appendChild(s); });
    setTimeout(() => title.querySelectorAll('.ch').forEach((c) => c.classList.add('done')), 1200 + len * 50);
    if (sub != null) subtitle.textContent = sub;
  }
  const sayP = (text, opts = {}) => new Promise((r) => Santa.say(text, { ...opts, onDone: r }));

  // ================= 1. Drumroll slot-machine reveal =================
  const slot = document.body.appendChild($(`<div id="slot" class="hidden"><div class="slot-lights"></div>
    <div class="slot-label">🥁 And the answer is… 🥁</div><div class="slot-window"><div class="slot-strip"></div></div></div>`));
  const strip = slot.querySelector('.slot-strip');
  const slotLights = slot.querySelector('.slot-lights');
  for (let i = 0; i < 26; i++) slotLights.appendChild(document.createElement('b'));
  async function reveal(name, names) {
    const id = ++showId;
    const pool = (names && names.length ? names : [name]).filter((n) => n !== name);
    const list = []; for (let i = 0; i < 20; i++) list.push(pool.length ? pick(pool) : name);
    list.push(name);
    strip.innerHTML = list.map((n) => `<div>${esc(n)}</div>`).join('');
    strip.style.transform = 'translateY(0)';
    banner.classList.add('away'); slot.classList.remove('hidden', 'landed');
    Santa.stop(); Santa.say(SantaLines.pick('drumroll'), {});
    const stopRoll = Sound.drumroll(2.1);
    // Measure layout offsets instead of getBoundingClientRect(), because #slot's slotIn animation starts at scale(0.3).
    const total = strip.lastElementChild.offsetTop - strip.firstElementChild.offsetTop;
    const rowH = total / (list.length - 1), dur = 2100, t0 = performance.now();
    let lastRow = -1;
    await new Promise((resolve) => {
      function step(now) {
        if (id !== showId) { stopRoll(); return resolve(); }
        const p = Math.min(1, (now - t0) / dur);
        const e = 1 - Math.pow(1 - p, 3.2); // fast, then slowing down
        const y = e * total; strip.style.transform = `translateY(${-y}px)`;
        const row = rowH > 0 ? Math.floor(y / rowH) : 0; if (row !== lastRow) { lastRow = row; Sound.tick(); }
        p < 1 ? requestAnimationFrame(step) : resolve();
      }
      requestAnimationFrame(step);
    });
    if (id !== showId) return false;
    Sound.crash(); slot.classList.add('landed'); document.body.classList.add('shake');
    setTimeout(() => document.body.classList.remove('shake'), 400);
    await wait(450);
    if (id !== showId) return false;
    slot.classList.add('hidden'); banner.classList.remove('away');
    return true;
  }

  // ================= 1b. Riddle card =================
  const riddleEl = document.body.appendChild($(`<div id="riddle" class="hidden"><div class="riddle-lights"></div>
    <div class="riddle-label">🧩 Guess the Employee! 🧩</div><div class="riddle-text"></div></div>`));
  const riddleLights = riddleEl.querySelector('.riddle-lights');
  for (let i = 0; i < 24; i++) riddleLights.appendChild(document.createElement('b'));
  const riddleTextEl = riddleEl.querySelector('.riddle-text');
  function showRiddle(text) {
    const id = ++showId;
    const cleanText = String(text || '').trim();
    const lines = cleanText.split(/\r?\n/).length;
    const len = cleanText.length;
    riddleTextEl.style.fontSize = (len > 220 || lines >= 6) ? '3.1vh' : (len > 140 || lines >= 4) ? '3.6vh' : '4.2vh';
    riddleTextEl.textContent = cleanText;
    banner.classList.add('away');
    document.body.classList.add('showing');
    riddleEl.classList.remove('hidden');
    Sound.whoosh();
    Santa.stop();
    Santa.wave(2400);
    if (cleanText) {
      Santa.say(cleanText, {
        onDone: () => {
          if (id !== showId) return;
          Santa.wave(1400);
          startTimer(45, 'Guess time');
        },
      });
    } else {
      startTimer(45, 'Guess time');
    }
  }

  // ================= 3. Gift box =================
  const gift = document.body.appendChild($(`<div id="gift" class="hidden"><div class="rays"></div>
    <div class="box"><div class="lid"><i class="bow"></i></div><div class="base"></div></div>
    <div class="prize"></div></div>`));
  async function openGift(prize, forName) {
    const id = ++showId; Santa.stop();
    gift.querySelector('.prize').textContent = prize;
    gift.className = 'in'; document.body.classList.add('showing', 'gifting');
    bigTitle("🎁 What's inside? 🎁", forName ? `A present for ${forName}…` : 'A present from Santa…');
    Sound.drumroll(3);
    await wait(500); if (id !== showId) return;
    gift.classList.add('shake'); Santa.wave(2400);
    Santa.say(SantaLines.pick('giftAsk', { name: forName ? forName.split(' ')[0] : '', fullname: forName }), {});
    await wait(2700); if (id !== showId) return;
    gift.classList.add('open'); Sound.crash(); Sound.whoosh(); Santa.jump(); Santa.wave(3000);
    FX.confettiBurst(380, innerWidth * 0.66, innerHeight * 0.45);
    for (let i = 0; i < 4; i++) setTimeout(() => FX.launch(undefined, true), i * 300);
    bigTitle('🎁 ' + prize + ' 🎁', forName ? `🎅 Santa's gift for ${forName} 🎅` : '🎅 A gift from Santa 🎅');
    if (forName) niceAdd(forName, '🎁 ' + prize);
    Sound.applause(4);
    await wait(2600); if (id !== showId) return;
    gift.className = 'hidden'; document.body.classList.remove('showing', 'gifting');
    await sayP(SantaLines.pick('giftReveal', { prize, name: forName ? forName.split(' ')[0] : '', fullname: forName }));
    return id === showId;
  }

  // ================= 4. Spin the wheel =================
  const wheel = document.body.appendChild($(`<div id="wheel" class="hidden"><div class="pointer">▼</div><canvas></canvas><div class="hub">🎅</div></div>`));
  const wc = wheel.querySelector('canvas'), wx = wc.getContext('2d');
  const WCOL = ['#e2262f', '#1f8a43', '#ffd54a', '#2b6cd6', '#ff7a1a', '#9b3bd6', '#ff4b9e', '#18a7a0'];
  function drawWheel(names, rot) {
    const S = wc.width, r = S / 2 - 8, n = names.length, seg = (Math.PI * 2) / n;
    wx.clearRect(0, 0, S, S); wx.save(); wx.translate(S / 2, S / 2); wx.rotate(rot);
    names.forEach((nm, i) => {
      wx.beginPath(); wx.moveTo(0, 0); wx.arc(0, 0, r, i * seg, (i + 1) * seg); wx.closePath();
      const col = WCOL[(i + (n % WCOL.length === 1 && i === n - 1 ? 3 : 0)) % WCOL.length];
      wx.fillStyle = col;
      wx.fill(); wx.strokeStyle = '#fff'; wx.lineWidth = 3; wx.stroke();
      wx.save(); wx.rotate(i * seg + seg / 2); wx.textAlign = 'right'; wx.textBaseline = 'middle';
      wx.fillStyle = col === '#ffd54a' ? '#3a1d00' : '#fff';
      const fs = Math.max(12, Math.min(S / 18, (seg * r) * 0.55)); wx.font = `bold ${fs}px Trebuchet MS, sans-serif`;
      const label = nm.length > 18 ? nm.slice(0, 17) + '…' : nm;
      wx.fillText(label, r - 18, 0); wx.restore();
    });
    wx.restore();
    wx.beginPath(); wx.arc(S / 2, S / 2, r + 2, 0, Math.PI * 2); wx.lineWidth = 10; wx.strokeStyle = '#ffd54a'; wx.stroke();
    // bulbs around the rim
    for (let i = 0; i < 24; i++) { const a = (i / 24) * Math.PI * 2; wx.beginPath(); wx.arc(S / 2 + Math.cos(a) * (r + 2), S / 2 + Math.sin(a) * (r + 2), 5, 0, Math.PI * 2); wx.fillStyle = (i + Math.floor(performance.now() / 200)) % 2 ? '#fff6c0' : '#ff5a5a'; wx.fill(); }
  }
  async function spinWheel(names, target) {
    const id = ++showId; Santa.stop();
    if (!names || !names.length) return;
    if (!(target >= 0 && target < names.length)) target = (Math.random() * names.length) | 0;
    const S = Math.round(Math.min(innerHeight * 0.62, innerWidth * 0.42) * Math.min(devicePixelRatio || 1, 2));
    wc.width = wc.height = S; wheel.className = 'in'; document.body.classList.add('showing');
    const n = names.length, seg = (Math.PI * 2) / n;
    // pointer is at the top (-90°); land target segment's middle under it, with a little random offset
    const final = -Math.PI / 2 - (target * seg + seg / 2) + (Math.random() - 0.5) * seg * 0.6;
    const spins = 6 + Math.floor(Math.random() * 3);
    const endRot = final - spins * Math.PI * 2;
    const startRot = 0, dur = 7000, t0 = performance.now();
    drawWheel(names, startRot);
    bigTitle('🎡 Spin the wheel! 🎡', `${n} names… who will it be?`);
    Santa.say(SantaLines.pick('wheelSpin'), {});
    let lastSeg = null;
    await new Promise((resolve) => {
      function step(now) {
        if (id !== showId) return resolve();
        const p = Math.min(1, (now - t0) / dur), e = 1 - Math.pow(1 - p, 4);
        const rot = startRot + (endRot - startRot) * e; drawWheel(names, rot);
        const under = Math.floor((((-Math.PI / 2 - rot) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2) / seg);
        if (under !== lastSeg) { lastSeg = under; Sound.tick(); }
        p < 1 ? requestAnimationFrame(step) : resolve();
      }
      requestAnimationFrame(step);
    });
    if (id !== showId) return;
    const name = names[target];
    Sound.crash(); FX.celebrate(); Sound.applause(5);
    wheel.classList.add('won');
    bigTitle('🎡 ' + name + ' 🎡', '⭐ The wheel has spoken! ⭐');
    niceAdd(name, '🎡 Lucky draw');
    await wait(1800); if (id !== showId) return;
    wheel.className = 'hidden'; document.body.classList.remove('showing');
    await sayP(SantaLines.pick('wheelWin', { fullname: name, name: name.split(' ')[0] }), { name });
  }

  // ================= 5. Game timer with commentary =================
  const timerEl = document.body.appendChild($(`<div id="timer" class="hidden"><div class="t-label"></div><div class="t-num"></div><div class="t-bar"><i></i></div></div>`));
  const tLabel = timerEl.querySelector('.t-label'), tNum = timerEl.querySelector('.t-num'), tBar = timerEl.querySelector('.t-bar i');
  let tInt = null;
  const TK = { half: 'timerHalf', 60: 'timer60', 30: 'timer30', 10: 'timer10' };
  const quick = (t) => { if (!document.body.classList.contains('talking')) Santa.say(t, {}); };
  function startTimer(seconds, label) {
    stopTimer(true);
    seconds = Math.max(5, Math.min(3600, Math.round(seconds || 60)));
    const end = Date.now() + seconds * 1000; let last = null; const said = new Set();
    tLabel.textContent = label ? '⏱️ ' + label : '⏱️ Game time';
    timerEl.className = 'in'; banner.classList.add('away');
    quick(SantaLines.pick('timerStart')); Sound.beep(true);
    const tickFn = () => {
      const left = Math.max(0, Math.ceil((end - Date.now()) / 1000));
      tBar.style.width = ((left / seconds) * 100) + '%';
      if (left !== last) {
        last = left;
        tNum.textContent = left >= 60 ? `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}` : String(left);
        timerEl.classList.toggle('hurry', left <= 10 && left > 0);
        if (left <= 5 && left > 0) { tNum.classList.remove('pop'); void tNum.offsetWidth; tNum.classList.add('pop'); Sound.beep(false); }
        const say = (k) => { if (!said.has(k)) { said.add(k); quick(SantaLines.pick(TK[k])); } };
        if (seconds >= 90 && left === Math.round(seconds / 2) && left > 60) say('half');
        if (seconds > 75 && left === 60) say(60);
        if (seconds > 40 && left === 30) say(30);
        if (seconds > 15 && left === 10) say(10);
        if (left === 0) {
          clearInterval(tInt); tInt = null; Sound.horn(); timerEl.classList.add('done'); tNum.textContent = "TIME'S UP!";
          Santa.stop(); Santa.jump(); Santa.say(SantaLines.pick('timerEnd'), {}); FX.confettiRain(160);
          setTimeout(() => {
            if (!tInt) {
              timerEl.className = 'hidden';
              if (riddleEl.classList.contains('hidden') && slot.classList.contains('hidden')) banner.classList.remove('away');
            }
          }, 6000);
        }
      }
    };
    tickFn(); tInt = setInterval(tickFn, 100);
  }
  function stopTimer(silent) {
    if (tInt) { clearInterval(tInt); tInt = null; }
    if (!silent) {
      timerEl.className = 'hidden';
      if (riddleEl.classList.contains('hidden') && slot.classList.contains('hidden')) banner.classList.remove('away');
    }
  }

  // ================= 7. Dance mode =================
  const dancers = document.body.appendChild($(`<div id="dancers"><span>🦌</span><span>🦌</span><span>⛄</span><span>🦌</span><span>🦌</span></div>`));
  const disco = document.body.appendChild($(`<div id="disco"><div class="ball">🪩</div><i></i><i></i><i></i><i></i></div>`));
  let musicBefore = false, dancing = false;
  function dance(on) {
    if (on === dancing) return; dancing = on;
    document.body.classList.toggle('dancing', on);
    Santa.setDancing(on);
    if (on) {
      ++showId; Santa.stop(); musicBefore = Sound.musicOn;
      Sound.music(false); setTimeout(() => Sound.music(true, { tempo: 168, level: 0.5 }), 150);
      Santa.say(SantaLines.pick('dance'), {});
    } else {
      Sound.music(false);
      if (musicBefore) setTimeout(() => Sound.music(true, { tempo: 150, level: 0.35 }), 300);
      else setTimeout(() => Sound.music(false, { tempo: 150, level: 0.35 }), 300);
    }
  }

  // ================= 8. Jokes =================
  // each joke line is "question | punchline"
  const jokeList = () => SantaLines.get('jokes').map((l) => { const i = l.indexOf('|'); return i < 0 ? [l.trim(), ''] : [l.slice(0, i).trim(), l.slice(i + 1).trim()]; });
  let jokeBag = [], jokeKey = '';
  async function joke() {
    const id = ++showId; Santa.stop();
    const all = jokeList(), key = JSON.stringify(all);
    if (!jokeBag.length || key !== jokeKey) { jokeKey = key; jokeBag = all.slice().sort(() => Math.random() - 0.5); }
    const [q, a] = jokeBag.pop();
    const prev = { cls: title.className, html: title.innerHTML, sub: subtitle.textContent };
    title.className = 'title'; title.style.fontSize = ''; title.textContent = 'Santa\'s Joke Time'; subtitle.textContent = '😂 Get ready to groan… 😂';
    await sayP(q); if (id !== showId) return;
    if (a) { await wait(1300); if (id !== showId) return; await sayP(a); if (id !== showId) return; }
    Sound.rimshot(); Santa.jump(); FX.confettiBurst(120, innerWidth * 0.5, innerHeight * 0.4);
    await wait(700); if (id !== showId) return;
    await sayP(SantaLines.pick('jokeEnd'));
    if (id === showId) { title.className = 'title'; title.textContent = 'Merry Christmas!'; subtitle.textContent = '🎄 Santa is watching!....Let\'s see who cracks the clue first! 🎄'; }
  }

  // ================= 2. Phone reactions + QR =================
  const qrBox = document.body.appendChild($(`<div id="qr" class="hidden"><div class="qr-img"></div><div class="qr-txt">📱 Scan to send<br>🎉 ❤️ 👏 😂</div><div class="qr-url"></div></div>`));
  const floatLayer = document.body.appendChild($('<div id="reactions"></div>'));
  let qrMode = 'small';
  async function setupQR() {
    if (window.SANTA_HOSTED) { qrBox.classList.add('hidden'); return; }
    if (typeof qrcode !== 'function') await new Promise((r) => { const sc = document.createElement('script'); sc.src = 'vendor/qrcode.js'; sc.onload = sc.onerror = r; document.head.appendChild(sc); });
    if (typeof qrcode !== 'function') return;
    let url = location.origin + '/react';
    try { const i = await (await fetch('/api/info')).json(); if (i.reactUrl) url = i.reactUrl; } catch {}
    const q = qrcode(0, 'M'); q.addData(url); q.make();
    qrBox.querySelector('.qr-img').innerHTML = q.createSvgTag({ cellSize: 6, margin: 2, scalable: true });
    qrBox.querySelector('.qr-url').textContent = url.replace(/^https?:\/\//, '');
    setQR(qrMode);
  }
  function setQR(mode) {
    qrMode = mode || 'small';
    if (window.SANTA_HOSTED) return;
    qrBox.className = qrMode === 'off' ? 'hidden' : qrMode;
  }
  const recent = []; let lastHype = 0;
  function react(e) {
    const ok = ['🎉', '❤️', '👏', '😂', '🎄', '🎅', '🔥', '😍'];
    if (!ok.includes(e)) return;
    if (floatLayer.childElementCount > 140) floatLayer.firstChild.remove();
    const el = document.createElement('span'); el.textContent = e;
    el.style.left = (4 + Math.random() * 92) + 'vw';
    el.style.fontSize = (5 + Math.random() * 5) + 'vh';
    el.style.setProperty('--dx', (Math.random() * 16 - 8) + 'vw');
    el.style.setProperty('--dur', (3.5 + Math.random() * 2.5) + 's');
    el.addEventListener('animationend', () => el.remove());
    floatLayer.appendChild(el);
    const now = Date.now(); recent.push(now); while (recent.length && now - recent[0] > 4000) recent.shift();
    if (recent.length >= 15 && now - lastHype > 25000 && !document.body.classList.contains('talking') && !dancing) {
      lastHype = now; Santa.jump(); Santa.wave(3000); FX.confettiBurst(160, innerWidth / 2, innerHeight * 0.5);
      Santa.say(SantaLines.pick('hype'), { onDone: () => setTimeout(() => Santa.hideBubble(), 1500) });
    }
  }

  // ================= 9. Nice List winner wall =================
  const nice = document.body.appendChild($(`<div id="nice" class="hidden"><div class="roll top"></div><h3>The Gifted Ones 🎁</h3><ol></ol><div class="roll bot"></div></div>`));
  const niceOl = nice.querySelector('ol');
  let niceList = [];
  try { niceList = JSON.parse(localStorage.getItem('santaNiceList') || '[]'); } catch {}
  function renderNice(newest) {
    niceOl.innerHTML = niceList.map((p, i) => `<li class="${i === niceList.length - 1 && newest ? 'new' : ''}"><b>${esc(p.name)}</b>${p.extra ? `<small>${esc(p.extra)}</small>` : ''}</li>`).join('');
    nice.classList.toggle('hidden', !niceList.length);
    niceOl.scrollTop = niceOl.scrollHeight;
  }
  function niceAdd(name, extra) {
    const old = niceList.find((p) => p.name === name);
    niceList = niceList.filter((p) => p.name !== name);
    const parts = [...new Set([...(old && old.extra ? old.extra.split(' · ') : []), ...(extra ? [extra] : [])])];
    niceList.push({ name, extra: parts.join(' · ') });
    try { localStorage.setItem('santaNiceList', JSON.stringify(niceList)); } catch {}
    setTimeout(() => renderNice(true), 1800);
  }
  function niceClear() { niceList = []; try { localStorage.removeItem('santaNiceList'); } catch {} renderNice(); }
  renderNice();

  function clearShow() {
    ++showId; slot.classList.add('hidden'); riddleEl.classList.add('hidden'); gift.className = 'hidden'; wheel.className = 'hidden'; document.body.classList.remove('showing', 'gifting'); banner.classList.toggle('away', !timerEl.classList.contains('hidden'));
  }

  return { reveal, showRiddle, openGift, spinWheel, startTimer, stopTimer, dance, joke, react, setupQR, setQR, niceAdd, niceClear, clearShow,
    get dancing() { return dancing; }, bump: () => ++showId };
})();
