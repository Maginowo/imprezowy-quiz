'use strict';

/* =========================================================
   Imprezowy Quiz – host (komputer/TV) i gracze (telefony)
   Komunikacja: WebRTC przez PeerJS (przeglądarka hosta = serwer gry)
   ========================================================= */

const PREFIX = 'impreza-quiz-7f3k-';          // prefiks ID pokoju na publicznym serwerze PeerJS
const SHAPES = ['▲', '◆', '●', '■'];
const COOLDOWN_MS = 1500;                      // blokada przycisków prowadzącego po każdej zmianie ekranu
const FINAL_COOLDOWN_MS = 3000;                // dłuższa blokada na ekranie końcowym
const VOTE_POINTS = 200;                       // punkty za każdy głos w pytaniu otwartym
const PEER_OPTS = {
  debug: 1,
  config: {
    iceServers: [
      { urls: 'stun:stun.l.google.com:19302' },
      { urls: 'stun:stun1.l.google.com:19302' },
    ],
  },
};

const TYPES = {
  quiz:   { label: 'Quiz',            time: 20, scored: true },
  tf:     { label: 'Prawda / Fałsz',  time: 15, scored: true },
  type:   { label: 'Wpisz odpowiedź', time: 30, scored: true },
  slider: { label: 'Suwak',           time: 25, scored: true },
  order:  { label: 'Układanka',       time: 40, scored: true },
  cloud:  { label: 'Chmura słów',     time: 40, scored: false },
  open:   { label: 'Pytanie otwarte', time: 60, scored: true },
};

let TURN_ACTIVE = false;

// Pobiera serwery TURN (config.js). Przy błędzie gra działa dalej na samym STUN.
async function loadIceServers() {
  const cfg = window.TURN_CONFIG || {};
  // Wariant 1: gotowa lista serwerów wklejona z panelu Metered
  if (Array.isArray(cfg.iceServers) && cfg.iceServers.length) {
    PEER_OPTS.config.iceServers = PEER_OPTS.config.iceServers.concat(cfg.iceServers);
    TURN_ACTIVE = cfg.iceServers.some((s) => /^turns?:/.test(String(s.urls)));
    return;
  }
  // Wariant 2: pobranie serwerów przez API Metered (nazwa aplikacji + API Key)
  const app = String(cfg.meteredApp || '').trim().replace(/\.metered\.live.*$/, '').replace(/^https?:\/\//, '');
  const key = String(cfg.apiKey || '').trim();
  if (!app || !key) return;
  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 6000);
    const res = await fetch(`https://${app}.metered.live/api/v1/turn/credentials?apiKey=${encodeURIComponent(key)}`, { signal: ctrl.signal });
    clearTimeout(t);
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const servers = await res.json();
    if (Array.isArray(servers) && servers.length) {
      PEER_OPTS.config.iceServers = PEER_OPTS.config.iceServers.concat(servers);
      TURN_ACTIVE = true;
    }
  } catch (e) {
    console.warn('Nie udało się pobrać serwerów TURN – gra działa bez przekaźnika.', e);
  }
}

/* ---------- pomocnicze ---------- */
const $ = (s) => document.querySelector(s);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
function show(id) { document.querySelectorAll('.screen').forEach((el) => { el.hidden = el.id !== id; }); }
function banner(text) { const b = $('#banner'); b.textContent = text || ''; b.hidden = !text; }
function answerClass(type, i) { return type === 'tf' ? (i === 0 ? 'c3' : 'c0') : 'c' + i; }
function answerIcon(type, i) { return type === 'tf' ? (i === 0 ? '✔' : '✘') : SHAPES[i]; }
function shuffleArr(a) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
function cleanText(s, max) { return String(s == null ? '' : s).replace(/\s+/g, ' ').trim().slice(0, max); }
// porównywanie tekstu: bez wielkości liter, polskich znaków, interpunkcji i nadmiarowych spacji
function norm(s) {
  return String(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/ł/g, 'l')
    .replace(/[^\p{L}\p{N} ]/gu, ' ').replace(/\s+/g, ' ').trim();
}
function speedPts(elapsed, time) { return Math.round(500 + 500 * Math.max(0, 1 - elapsed / time)); }
function fmt(n) { return Number(n).toLocaleString('pl-PL', { maximumFractionDigits: 2 }); }
function plural(n, one, few, many) {
  if (n === 1) return one;
  const d = n % 10, h = n % 100;
  return d >= 2 && d <= 4 && (h < 12 || h > 14) ? few : many;
}
function hint(icon, text) { return `<div class="hint"><div class="hint-icon">${icon}</div><div>${esc(text)}</div></div>`; }

/* =========================================================
   HOST
   ========================================================= */
const H = {
  peer: null, code: '', players: new Map(), qs: [], qi: -1, phase: 'lobby',
  qStart: 0, timerId: null, wakeLock: null, readyAt: 0, armTimer: null,
  cloud: new Map(), entries: [],
};
const cur = () => H.qs[H.qi];

function bad(raw, why) { console.warn('Pominięto pytanie (' + why + '):', raw); return null; }

function normalizeQuestion(raw) {
  const t = raw.type || 'quiz';
  const def = TYPES[t];
  if (!def) return bad(raw, 'nieznany typ');
  const times = QUIZ.times || {};
  const legacy = t === 'quiz' ? QUIZ.quizTime : t === 'tf' ? QUIZ.tfTime : undefined;
  const q = { type: t, q: String(raw.q || ''), time: Number(raw.time || times[t] || legacy || def.time) };
  switch (t) {
    case 'tf':
      q.answers = ['Prawda', 'Fałsz'];
      q.correct = raw.correct ? 0 : 1;
      break;
    case 'quiz':
      if (!Array.isArray(raw.answers) || raw.answers.length < 2) return bad(raw, 'brak odpowiedzi');
      q.answers = raw.answers.slice(0, 4).map(String);
      q.correct = Number(raw.correct);
      if (!(q.correct >= 0 && q.correct < q.answers.length)) return bad(raw, 'zły numer poprawnej');
      break;
    case 'type': {
      const acc = [].concat(raw.accept != null ? raw.accept : (raw.answer != null ? raw.answer : [])).map(String).filter(Boolean);
      if (!acc.length) return bad(raw, 'brak "accept"');
      q.accept = acc;
      q.acceptNorm = acc.map(norm);
      break;
    }
    case 'slider': {
      const min = Number(raw.min != null ? raw.min : 0), max = Number(raw.max != null ? raw.max : 100), c = Number(raw.correct);
      if (!(max > min) || !Number.isFinite(c)) return bad(raw, 'zły zakres suwaka');
      q.min = min; q.max = max; q.correct = c;
      q.step = Number(raw.step) > 0 ? Number(raw.step) : 1;
      q.margin = raw.margin != null ? Math.max(0, Number(raw.margin)) : Math.round((max - min) * 0.05 * 100) / 100;
      q.unit = raw.unit ? String(raw.unit) : '';
      break;
    }
    case 'order': {
      if (!Array.isArray(raw.items) || raw.items.length < 2) return bad(raw, 'za mało elementów');
      q.items = raw.items.slice(0, 6).map(String);
      let perm;
      do { perm = shuffleArr([...q.items.keys()]); } while (perm.every((v, i) => v === i));
      q.perm = perm; // kolejność wyświetlania (pomieszana)
      break;
    }
    case 'cloud':
      q.max = Math.max(1, Math.min(5, Number(raw.max) || 1));
      break;
    case 'open':
      q.voteTime = Number(raw.voteTime || times.vote || 30);
      break;
  }
  return q;
}

function buildQuestions(types, shuffle) {
  const qs = ((window.QUIZ && QUIZ.questions) || [])
    .filter((r) => types.has(r.type || 'quiz'))
    .map(normalizeQuestion).filter(Boolean);
  return shuffle ? shuffleArr(qs) : qs;
}

function selectedTypes() { return new Set([...document.querySelectorAll('#type-filters input:checked')].map((i) => i.value)); }

function renderTypeFilters() {
  const counts = {};
  ((window.QUIZ && QUIZ.questions) || []).forEach((r) => { const t = r.type || 'quiz'; if (TYPES[t]) counts[t] = (counts[t] || 0) + 1; });
  $('#type-filters').innerHTML = Object.keys(TYPES).filter((t) => counts[t]).map((t) =>
    `<label class="check"><input type="checkbox" value="${t}" checked> ${TYPES[t].label} <span class="muted">(${counts[t]})</span></label>`).join('');
  $('#type-filters').onchange = updateQCount;
}

/* ---- blokada przed przypadkowym podwójnym kliknięciem ---- */
function arm(ms) {
  ms = ms || COOLDOWN_MS;
  H.readyAt = performance.now() + ms;
  const btns = document.querySelectorAll('[data-host-action]');
  btns.forEach((b) => { b.disabled = true; b.classList.add('cooling'); b.style.setProperty('--cd', ms + 'ms'); });
  clearTimeout(H.armTimer);
  H.armTimer = setTimeout(() => btns.forEach((b) => { b.disabled = false; b.classList.remove('cooling'); }), ms);
}
function ready() { return performance.now() >= H.readyAt; }
function setPhase(ph, ms) { H.phase = ph; arm(ms); }

function hostInit() {
  $('#quiz-title').textContent = (window.QUIZ && QUIZ.title) || 'Quiz';
  document.title = $('#quiz-title').textContent;
  show('h-lobby');
  hostCreatePeer();

  renderTypeFilters();
  updateQCount();
  $('#start-btn').onclick = startGame;
  $('#skip-btn').onclick = advance;
  $('#next-btn').onclick = advance;
  $('#again-btn').onclick = () => { if (ready()) backToLobby(); };

  // Spacja / Enter = "dalej" (z tą samą blokadą co przyciski)
  document.addEventListener('keydown', (e) => {
    if ((e.key !== ' ' && e.key !== 'Enter') || /INPUT|SELECT|BUTTON|TEXTAREA/.test(e.target.tagName)) return;
    e.preventDefault();
    if (H.phase === 'lobby') { if (!$('#start-btn').disabled) startGame(); } else advance();
  });
  window.addEventListener('beforeunload', (e) => { if (H.players.size) { e.preventDefault(); e.returnValue = ''; } });
}

function updateQCount() {
  const n = buildQuestions(selectedTypes(), false).length;
  $('#q-count').textContent = n + ' ' + plural(n, 'pytanie', 'pytania', 'pytań');
  renderPlayers();
}

function setHostStatus(t) { $('#host-status').textContent = t || ''; }

function hostCreatePeer() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  H.code = Array.from({ length: 4 }, () => chars[Math.floor(Math.random() * chars.length)]).join('');
  setHostStatus('Łączenie z serwerem…');
  const peer = new Peer(PREFIX + H.code, PEER_OPTS);

  peer.on('open', () => { H.peer = peer; setHostStatus(''); renderJoinInfo(); });
  peer.on('connection', (conn) => {
    conn.on('data', (d) => hostOnData(conn, d));
    conn.on('close', () => hostOnClose(conn));
    conn.on('error', () => hostOnClose(conn));
  });
  peer.on('disconnected', () => {
    setHostStatus('Utracono połączenie z serwerem – ponawiam… (połączeni gracze grają dalej)');
    setTimeout(() => { if (!peer.destroyed) peer.reconnect(); }, 1500);
  });
  peer.on('error', (err) => {
    console.warn('Peer error', err.type, err);
    if (err.type === 'unavailable-id' && !H.peer) { peer.destroy(); hostCreatePeer(); return; }
    if (err.type === 'peer-unavailable') return;
    setHostStatus('Problem z połączeniem (' + err.type + '). Jeśli gracze nie mogą dołączyć – odśwież stronę.');
  });
}

function joinUrl() { return location.origin + location.pathname + '?room=' + H.code; }

function renderJoinInfo() {
  const url = joinUrl();
  $('#room-code').textContent = H.code;
  $('#join-url').textContent = url.replace(/^https?:\/\//, '');
  const qr = qrcode(0, 'M');
  qr.addData(url);
  qr.make();
  $('#qr').innerHTML = qr.createSvgTag({ cellSize: 8, margin: 2, scalable: true });

  const host = location.hostname;
  const warn = $('#local-warn');
  if (location.protocol === 'file:' || host === 'localhost' || host === '127.0.0.1' || host === '') {
    warn.hidden = false;
    warn.textContent = 'Uwaga: strona jest otwarta lokalnie (' + (host || 'plik') + '), więc telefony nie wejdą pod ten adres. '
      + 'Otwórz grę z GitHub Pages albo pod adresem IP komputera w sieci Wi-Fi.';
  } else warn.hidden = true;
}

function online(p) { return !!(p.conn && p.conn.open); }
function sendTo(p, msg) { if (online(p)) { try { p.conn.send(msg); } catch (e) { console.warn(e); } } }
function broadcast(fn) { H.players.forEach((p) => sendTo(p, typeof fn === 'function' ? fn(p) : fn)); }

function hostOnData(conn, d) {
  if (!d || typeof d !== 'object') return;

  if (d.t === 'join') {
    const id = String(d.id || '').slice(0, 64);
    const name = String(d.name || '').trim().slice(0, 16);
    if (!id || !name) return;
    let p = H.players.get(id);
    if (!p) {
      const taken = [...H.players.values()].some((x) => x.name.toLowerCase() === name.toLowerCase());
      if (taken) { conn.send({ t: 'nameTaken' }); return; }
      p = { id, name, score: 0, answers: {}, votes: {}, conn };
      H.players.set(id, p);
    } else {
      if (p.conn && p.conn !== conn) { try { p.conn.close(); } catch (e) { /* ignore */ } }
      p.conn = conn;
    }
    conn.playerId = id;
    conn.send({ t: 'welcome', name: p.name });
    syncPlayer(p);
    renderPlayers();
    if (H.phase === 'question' || H.phase === 'vote') updateAnswerCount();
    return;
  }

  const p = H.players.get(conn.playerId);
  if (!p) return;

  if (d.t === 'answer') {
    if (H.phase !== 'question' || d.qi !== H.qi) return;
    const prev = p.answers[H.qi];
    if (prev && prev.done) return;
    const elapsed = (performance.now() - H.qStart) / 1000;
    const res = evaluate(cur(), d, elapsed, prev);
    if (!res) return;
    p.answers[H.qi] = res;
    p.score += res.pts || 0;
    sendTo(p, { t: 'answered', done: res.done, n: res.words ? res.words.length : 0 });
    if (cur().type === 'cloud') renderCloud();
    updateAnswerCount();
    return;
  }

  if (d.t === 'vote') {
    if (H.phase !== 'vote' || d.qi !== H.qi || p.votes[H.qi] !== undefined) return;
    const i = Number(d.i);
    const e = H.entries[i];
    if (!e || e.pid === p.id) return;
    p.votes[H.qi] = i;
    e.votes++;
    sendTo(p, { t: 'voted' });
    updateAnswerCount();
  }
}

// Ocena odpowiedzi – zwraca { done, correct, pts, ... } albo null, gdy odpowiedź jest niepoprawna technicznie
function evaluate(q, d, elapsed, prev) {
  const sp = speedPts(elapsed, q.time);
  switch (q.type) {
    case 'quiz':
    case 'tf': {
      const a = Number(d.a);
      if (!Number.isInteger(a) || a < 0 || a >= q.answers.length) return null;
      const ok = a === q.correct;
      return { done: true, a, correct: ok, pts: ok ? sp : 0 };
    }
    case 'type': {
      const text = cleanText(d.text, 40);
      if (!text) return null;
      const ok = q.acceptNorm.includes(norm(text));
      return { done: true, text, correct: ok, pts: ok ? sp : 0 };
    }
    case 'slider': {
      const v = Number(d.value);
      if (!Number.isFinite(v)) return null;
      const value = Math.min(q.max, Math.max(q.min, v));
      const diff = Math.abs(value - q.correct);
      const ok = diff <= q.margin;
      // im bliżej, tym więcej: trafienie w punkt = 100%, na granicy tolerancji = 50%
      const pts = !ok ? 0 : (q.margin > 0 ? Math.round(sp * (1 - 0.5 * diff / q.margin)) : sp);
      return { done: true, value, diff, correct: ok, pts };
    }
    case 'order': {
      const o = d.order, n = q.items.length;
      if (!Array.isArray(o) || o.length !== n || new Set(o).size !== n || o.some((x) => !Number.isInteger(x) || x < 0 || x >= n)) return null;
      const ok = o.every((x, i) => x === i);
      return { done: true, order: o, correct: ok, pts: ok ? sp : 0 };
    }
    case 'cloud': {
      const text = cleanText(d.text, 30).toLowerCase();
      const key = norm(text);
      if (!key) return null;
      const words = prev ? prev.words.slice() : [];
      if (words.length >= q.max) return null;
      words.push(text);
      const w = H.cloud.get(key);
      if (w) w.count++; else H.cloud.set(key, { text, count: 1, hidden: false });
      return { done: words.length >= q.max, words, correct: false, pts: 0 };
    }
    case 'open': {
      const text = cleanText(d.text, 80);
      if (!text) return null;
      return { done: true, text, correct: false, pts: 0 };
    }
  }
  return null;
}

function hostOnClose(conn) {
  const p = H.players.get(conn.playerId);
  if (p && p.conn === conn) p.conn = null;
  renderPlayers();
  if (H.phase === 'question' || H.phase === 'vote') updateAnswerCount();
}

function renderPlayers() {
  const list = $('#player-list');
  const ps = [...H.players.values()];
  $('#player-count').textContent = ps.length;
  list.innerHTML = ps.length
    ? ps.map((p) => `<li class="${online(p) ? '' : 'offline'}">${esc(p.name)}</li>`).join('')
    : '<li class="empty">Czekamy na graczy…</li>';
  $('#start-btn').disabled = !ps.length || !buildQuestions(selectedTypes(), false).length;
}

function syncPlayer(p) {
  if (H.phase === 'lobby') sendTo(p, { t: 'lobby' });
  else if (H.phase === 'question') {
    const a = p.answers[H.qi];
    sendTo(p, a && a.done ? { t: 'answered', done: true } : questionMsg(p));
  } else if (H.phase === 'vote') sendTo(p, voteMsg(p));
  else if (H.phase === 'reveal' || H.phase === 'board') sendTo(p, resultMsg(p));
  else if (H.phase === 'end') sendTo(p, endMsg(p));
}

async function requestWakeLock() {
  try { if ('wakeLock' in navigator && !H.wakeLock) H.wakeLock = await navigator.wakeLock.request('screen'); } catch (e) { /* ignore */ }
}

function startGame() {
  if (H.phase !== 'lobby' || !ready()) return;
  H.qs = buildQuestions(selectedTypes(), $('#shuffle').checked);
  if (!H.qs.length || !H.players.size) return;
  H.players.forEach((p) => { p.score = 0; p.answers = {}; p.votes = {}; });
  H.qi = -1;
  requestWakeLock();
  nextQuestion();
}

// "Dalej" – jeden przycisk / spacja przechodzi przez kolejne etapy
function advance() {
  if (!ready()) return;
  const q = cur();
  if (H.phase === 'question') { if (q.type === 'open') startVote(); else endQuestion(); }
  else if (H.phase === 'vote') endQuestion();
  else if (H.phase === 'reveal') { if (TYPES[q.type].scored) showBoard(); else nextQuestion(); }
  else if (H.phase === 'board') nextQuestion();
}

/* ---- timer ---- */
function startTimer(sec, onEnd) {
  stopTimer();
  const start = performance.now();
  $('#timer-row').hidden = false;
  const tick = () => {
    const left = Math.max(0, sec - (performance.now() - start) / 1000);
    $('#timer').textContent = Math.ceil(left);
    $('#timebar-fill').style.width = (100 * left / sec) + '%';
    $('#timer').classList.toggle('hurry', left <= 5);
    if (left <= 0) { stopTimer(); onEnd(); }
  };
  H.timerId = setInterval(tick, 100);
  tick();
}
function stopTimer() { clearInterval(H.timerId); H.timerId = null; }

/* ---- pytanie ---- */
function questionMsg(p) {
  const q = cur();
  const m = { t: 'question', qi: H.qi, num: H.qi + 1, total: H.qs.length, type: q.type, q: q.q };
  if (q.type === 'quiz' || q.type === 'tf') m.answers = q.answers;
  if (q.type === 'slider') Object.assign(m, { min: q.min, max: q.max, step: q.step, unit: q.unit });
  if (q.type === 'order') m.items = q.perm.map((id) => ({ id, text: q.items[id] }));
  if (q.type === 'cloud') {
    const a = p && p.answers[H.qi];
    m.max = q.max;
    m.sent = a && a.words ? a.words.length : 0;
  }
  return m;
}

function choiceGrid(q, reveal, counts) {
  return `<div class="answers${q.type === 'tf' ? ' tf' : ''}${reveal ? ' reveal' : ''}">` + q.answers.map((txt, i) => `
    <div class="ans ${answerClass(q.type, i)} ${reveal ? (i === q.correct ? 'correct' : 'wrong') : ''}">
      <span class="shape">${answerIcon(q.type, i)}</span>
      <span class="txt">${esc(txt)}</span>
      ${reveal ? `<span class="count">${counts[i]}</span>` : ''}
    </div>`).join('') + '</div>';
}

function renderHostQuestion(q) {
  const body = $('#q-body');
  switch (q.type) {
    case 'quiz':
    case 'tf':
      body.innerHTML = choiceGrid(q, false);
      break;
    case 'type':
      body.innerHTML = hint('✍️', 'Wpisz odpowiedź na telefonie');
      break;
    case 'slider':
      body.innerHTML = hint('🎚️', `Ustaw suwak na telefonie: od ${fmt(q.min)} do ${fmt(q.max)} ${q.unit}`.trim());
      break;
    case 'order':
      body.innerHTML = `<div class="order-list">${q.perm.map((id, k) =>
        `<div class="order-item c${k % 4}"><span class="badge">${String.fromCharCode(65 + k)}</span>${esc(q.items[id])}</div>`).join('')}</div>`
        + '<div class="sub-hint">Ułóż w dobrej kolejności na telefonie</div>';
      break;
    case 'cloud':
      body.innerHTML = '<div id="cloud" class="cloud"></div><div class="sub-hint">Kliknij słowo, żeby je ukryć</div>';
      renderCloud();
      break;
    case 'open':
      body.innerHTML = hint('💡', 'Wpisz swoją odpowiedź na telefonie – potem wszyscy głosują na najlepszą!');
      break;
  }
}

function nextQuestion() {
  if (H.phase !== 'lobby' && H.phase !== 'board' && H.phase !== 'reveal') return;
  H.qi++;
  if (H.qi >= H.qs.length) { showFinal(); return; }
  const q = cur();
  H.cloud = new Map();
  H.entries = [];
  setPhase('question');
  $('#q-num').textContent = `Pytanie ${H.qi + 1} / ${H.qs.length}`;
  $('#q-type').textContent = TYPES[q.type].label;
  $('#q-text').textContent = q.q;
  renderHostQuestion(q);
  $('#skip-btn').textContent = q.type === 'open' ? 'Przejdź do głosowania ▶' : 'Pokaż odpowiedź ▶';
  show('h-question');

  H.qStart = performance.now();
  broadcast((p) => questionMsg(p));
  updateAnswerCount();
  startTimer(q.time, () => (q.type === 'open' ? startVote() : endQuestion()));
}

/* ---- chmura słów ---- */
function renderCloud() {
  const el = $('#cloud');
  if (!el) return;
  const words = [...H.cloud.entries()].filter(([, w]) => !w.hidden).sort((a, b) => b[1].count - a[1].count);
  const empty = el.querySelector('.cloud-empty');
  if (!words.length) { if (!empty) el.innerHTML = '<div class="cloud-empty">Czekamy na słowa…</div>'; return; }
  if (empty) empty.remove();
  const keep = new Set(words.map(([k]) => k));
  el.querySelectorAll('.cw').forEach((s) => { if (!keep.has(s.dataset.k)) s.remove(); });
  words.forEach(([key, w], rank) => {
    let span = [...el.children].find((s) => s.dataset.k === key);
    if (!span) {
      span = document.createElement('span');
      span.className = 'cw cwc' + ([...key].reduce((h, c) => h + c.charCodeAt(0), 0) % 6);
      span.dataset.k = key;
      span.title = 'Kliknij, aby ukryć';
      span.onclick = () => { w.hidden = true; renderCloud(); };
      el.appendChild(span);
    }
    span.innerHTML = esc(w.text) + (w.count > 1 ? `<sup>${w.count}</sup>` : '');
    span.style.fontSize = Math.min(96, 22 + (w.count - 1) * 14) + 'px';
    // największe słowa na środku, mniejsze na zmianę po bokach
    span.style.order = 1000 + (rank % 2 === 0 ? -rank : rank);
  });
}

/* ---- pytanie otwarte: głosowanie ---- */
function canVote(p) { return H.entries.some((e) => e.pid !== p.id); }

function voteMsg(p) {
  if (!canVote(p)) return { t: 'wait', title: 'Głosowanie trwa 🗳️', text: 'Patrz na duży ekran 👀' };
  if (p.votes[H.qi] !== undefined) return { t: 'voted' };
  return {
    t: 'vote', qi: H.qi, q: cur().q,
    entries: H.entries.map((e, i) => ({ i, text: e.text, own: e.pid === p.id })).filter((e) => !e.own).map(({ i, text }) => ({ i, text })),
  };
}

function startVote() {
  if (H.phase !== 'question') return;
  stopTimer();
  const entries = [];
  H.players.forEach((p) => { const a = p.answers[H.qi]; if (a && a.text) entries.push({ pid: p.id, name: p.name, text: a.text, votes: 0 }); });
  H.entries = shuffleArr(entries);
  if (H.entries.length < 2) { endQuestion(); return; }
  setPhase('vote');
  $('#q-type').textContent = 'Głosowanie 🗳️';
  $('#q-body').innerHTML = `<div class="vote-list">${H.entries.map((e, i) =>
    `<div class="vote-item"><span class="badge">${i + 1}</span>${esc(e.text)}</div>`).join('')}</div>`
    + '<div class="sub-hint">Głosujcie na telefonach na najlepszą odpowiedź (nie można na swoją)</div>';
  $('#skip-btn').textContent = 'Pokaż wyniki ▶';
  broadcast(voteMsg);
  updateAnswerCount();
  startTimer(cur().voteTime, endQuestion);
}

function isDone(p) {
  if (H.phase === 'vote') return !canVote(p) || p.votes[H.qi] !== undefined;
  const a = p.answers[H.qi];
  return !!(a && a.done);
}

function updateAnswerCount() {
  if (H.phase !== 'question' && H.phase !== 'vote') return;
  const ps = [...H.players.values()];
  const relevant = H.phase === 'vote'
    ? ps.filter((p) => canVote(p) && (online(p) || p.votes[H.qi] !== undefined))
    : ps.filter((p) => online(p) || isDone(p));
  const done = relevant.filter(isDone).length;
  $('#answer-count').textContent = `${H.phase === 'vote' ? 'Głosy' : 'Odpowiedzi'}: ${done} / ${relevant.length}`;
  if (relevant.length > 0 && done >= relevant.length) {
    const ph = H.phase, qi = H.qi;
    setTimeout(() => {
      if (H.phase !== ph || H.qi !== qi) return;
      if (ph === 'question' && cur().type === 'open') startVote(); else endQuestion();
    }, 700);
  }
}

/* ---- wyniki pytania ---- */
function rankOf(p) {
  let r = 1;
  H.players.forEach((x) => { if (x.score > p.score) r++; });
  return r;
}

function correctText(q) {
  switch (q.type) {
    case 'quiz': case 'tf': return q.answers[q.correct];
    case 'type': return q.accept[0];
    case 'slider': return `${fmt(q.correct)} ${q.unit}`.trim();
    case 'order': return q.items.join(' → ');
    default: return '';
  }
}

function resultMsg(p) {
  const q = cur();
  const a = p.answers[H.qi];
  const m = {
    t: 'result', type: q.type, scored: TYPES[q.type].scored,
    answered: !!a, correct: !!(a && a.correct), pts: a ? a.pts || 0 : 0,
    score: p.score, rank: rankOf(p), of: H.players.size, correctText: correctText(q), extra: '',
  };
  if (q.type === 'slider' && a) m.extra = `Twoja odpowiedź: ${fmt(a.value)} (różnica ${fmt(a.diff)})`;
  if (q.type === 'open') m.votes = a ? a.votes || 0 : 0;
  return m;
}

function renderReveal(q) {
  const body = $('#q-body');
  const answers = [...H.players.values()].map((p) => ({ p, a: p.answers[H.qi] })).filter((x) => x.a);
  switch (q.type) {
    case 'quiz':
    case 'tf': {
      const counts = q.answers.map(() => 0);
      answers.forEach(({ a }) => { counts[a.a]++; });
      body.innerHTML = choiceGrid(q, true, counts);
      break;
    }
    case 'type': {
      const groups = new Map();
      answers.forEach(({ a }) => {
        const k = norm(a.text);
        const g = groups.get(k) || { text: a.text, count: 0, ok: a.correct };
        g.count++;
        groups.set(k, g);
      });
      const list = [...groups.values()].sort((x, y) => (y.ok - x.ok) || (y.count - x.count)).slice(0, 20);
      body.innerHTML = `<div class="reveal-main">✔ ${esc(q.accept[0])}</div>`
        + (q.accept.length > 1 ? `<div class="sub-hint">Zaliczane też: ${esc(q.accept.slice(1).join(', '))}</div>` : '')
        + `<div class="chips">${list.map((g) => `<span class="chip ${g.ok ? 'ok' : 'no'}">${esc(g.text)}${g.count > 1 ? ` ×${g.count}` : ''}</span>`).join('')}</div>`
        + `<div class="stats">Poprawnie: ${answers.filter((x) => x.a.correct).length} / ${answers.length}</div>`;
      break;
    }
    case 'slider': {
      const pct = (v) => ((v - q.min) / (q.max - q.min)) * 100;
      const vals = answers.map((x) => x.a.value);
      const avg = vals.length ? vals.reduce((s, v) => s + v, 0) / vals.length : null;
      const lo = Math.max(q.min, q.correct - q.margin), hi = Math.min(q.max, q.correct + q.margin);
      const closest = answers.slice().sort((x, y) => x.a.diff - y.a.diff).slice(0, 3);
      body.innerHTML = `<div class="reveal-main">${esc(`${fmt(q.correct)} ${q.unit}`.trim())}</div>
        <div class="track">
          <div class="band" style="left:${pct(lo)}%;width:${pct(hi) - pct(lo)}%"></div>
          ${vals.map((v) => `<span class="dot" style="left:${pct(v)}%"></span>`).join('')}
          <span class="target" style="left:${pct(q.correct)}%"></span>
        </div>
        <div class="track-labels"><span>${fmt(q.min)}</span><span>${fmt(q.max)}</span></div>
        <div class="stats">Trafiło (±${fmt(q.margin)}): ${answers.filter((x) => x.a.correct).length} / ${answers.length}`
        + (avg != null ? ` · Średnia: ${fmt(Math.round(avg * 100) / 100)}` : '') + '</div>'
        + (closest.length ? `<div class="stats">Najbliżej: ${closest.map((x) => `${esc(x.p.name)} (${fmt(x.a.value)})`).join(', ')}</div>` : '');
      break;
    }
    case 'order':
      body.innerHTML = `<div class="order-list">${q.items.map((t, i) =>
        `<div class="order-item c${i % 4}"><span class="badge">${i + 1}</span>${esc(t)}</div>`).join('')}</div>`
        + `<div class="stats">Poprawnie ułożyło: ${answers.filter((x) => x.a.correct).length} / ${answers.length}</div>`;
      break;
    case 'cloud':
      renderCloud();
      break;
    case 'open': {
      if (H.entries.length < 2) {
        body.innerHTML = hint('🤷', 'Za mało odpowiedzi, żeby głosować.')
          + H.entries.map((e) => `<div class="open-item"><div class="open-text">${esc(e.text)}</div><div class="open-meta">${esc(e.name)}</div></div>`).join('');
        break;
      }
      const list = H.entries.slice().sort((x, y) => y.votes - x.votes);
      const top = list[0].votes;
      body.innerHTML = `<div class="open-results">${list.map((e) => `
        <div class="open-item ${top > 0 && e.votes === top ? 'winner' : ''}">
          <div class="open-text">${top > 0 && e.votes === top ? '🏆 ' : ''}${esc(e.text)}</div>
          <div class="open-meta">${esc(e.name)} · ${e.votes} ${plural(e.votes, 'głos', 'głosy', 'głosów')}</div>
        </div>`).join('')}</div>`;
      break;
    }
  }
}

function endQuestion() {
  if (H.phase !== 'question' && H.phase !== 'vote') return;
  stopTimer();
  const q = cur();
  if (q.type === 'open') {
    H.entries.forEach((e) => {
      const p = H.players.get(e.pid);
      const a = p && p.answers[H.qi];
      if (!a) return;
      a.votes = e.votes;
      a.pts = e.votes * VOTE_POINTS;
      a.correct = e.votes > 0;
      p.score += a.pts;
    });
  }
  setPhase('reveal');
  $('#timer-row').hidden = true;
  $('#q-type').textContent = TYPES[q.type].label;
  renderReveal(q);
  const last = H.qi >= H.qs.length - 1;
  $('#skip-btn').textContent = TYPES[q.type].scored ? 'Ranking ▶' : (last ? 'Wyniki końcowe 🏆' : 'Następne pytanie ▶');
  broadcast(resultMsg);
}

function sortedPlayers() { return [...H.players.values()].sort((a, b) => b.score - a.score); }

function showBoard() {
  if (H.phase !== 'reveal') return;
  setPhase('board');
  $('#board').innerHTML = sortedPlayers().slice(0, 5).map((p) => {
    const r = p.answers[H.qi];
    const delta = r && r.pts ? `<span class="delta">+${r.pts}</span>` : '';
    return `<li><span class="rank">${rankOf(p)}</span><span class="name">${esc(p.name)}</span>${delta}<span class="score">${p.score}</span></li>`;
  }).join('');
  const last = H.qi >= H.qs.length - 1;
  $('#next-btn').textContent = last ? 'Wyniki końcowe 🏆' : 'Następne pytanie ▶';
  show('h-board');
}

function endMsg(p) { return { t: 'end', rank: rankOf(p), of: H.players.size, score: p.score }; }

function showFinal() {
  stopTimer();
  setPhase('end', FINAL_COOLDOWN_MS);
  const ps = sortedPlayers();
  const medals = ['🥇', '🥈', '🥉'];
  const order = [1, 0, 2]; // 2. miejsce, 1. miejsce, 3. miejsce
  $('#podium').innerHTML = order.filter((i) => ps[i]).map((i) => `
    <div class="pod pod${i + 1}">
      <div class="pod-name">${medals[i]} ${esc(ps[i].name)}</div>
      <div class="pod-score">${ps[i].score} pkt</div>
      <div class="pod-block">${i + 1}</div>
    </div>`).join('');
  $('#final-list').innerHTML = ps.slice(3).map((p) =>
    `<li><span class="rank">${rankOf(p)}</span><span class="name">${esc(p.name)}</span><span class="score">${p.score}</span></li>`).join('');
  show('h-final');
  broadcast(endMsg);
}

function backToLobby() {
  if (H.phase !== 'end') return;
  setPhase('lobby');
  H.qi = -1;
  H.players.forEach((p, id) => { if (!online(p)) H.players.delete(id); else { p.score = 0; p.answers = {}; p.votes = {}; } });
  renderPlayers();
  show('h-lobby');
  broadcast({ t: 'lobby' });
}

/* =========================================================
   GRACZ (telefon)
   ========================================================= */
const P = { code: '', id: '', name: '', peer: null, conn: null, joined: false, connecting: false, retryTimer: null, qi: -1, q: null };

function newId() {
  return (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));
}

function playerInit(code) {
  P.code = code;
  // ID w sessionStorage: przetrwa odświeżenie karty, a każda karta to osobny gracz
  P.id = sessionStorage.getItem('pq-id') || newId();
  sessionStorage.setItem('pq-id', P.id);
  $('#p-code').textContent = code;
  $('#nick').value = localStorage.getItem('pq-name') || '';
  show('p-join');

  $('#join-form').onsubmit = (e) => {
    e.preventDefault();
    const n = $('#nick').value.trim();
    if (!n) return;
    P.name = n;
    localStorage.setItem('pq-name', n);
    $('#join-error').textContent = '';
    setJoinBusy(true);
    playerConnect();
  };

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && P.joined && !(P.conn && P.conn.open)) playerConnect();
  });
}

function setJoinBusy(b) {
  $('#join-btn').disabled = b;
  $('#join-btn').textContent = b ? 'Łączenie…' : 'Wchodzę!';
}

function playerConnect() {
  clearTimeout(P.retryTimer);
  if (P.conn && P.conn.open) { P.conn.send({ t: 'join', id: P.id, name: P.name }); return; }
  if (P.connecting) return;
  P.connecting = true;
  if (P.joined) banner('Łączenie…');

  const go = () => {
    let done = false;
    const conn = P.peer.connect(PREFIX + P.code, { reliable: true });
    const timeout = setTimeout(() => {
      if (done) return;
      done = true;
      try { conn.close(); } catch (e) { /* ignore */ }
      playerFail('Nie udało się połączyć. Sprawdź internet i spróbuj ponownie.');
    }, 15000);
    conn.on('open', () => {
      if (done) return;
      done = true;
      clearTimeout(timeout);
      P.conn = conn;
      P.connecting = false;
      banner('');
      conn.send({ t: 'join', id: P.id, name: P.name });
    });
    conn.on('data', playerOnData);
    conn.on('close', () => {
      if (P.conn === conn) { P.conn = null; if (P.joined) scheduleRetry(); }
    });
  };

  if (P.peer && !P.peer.destroyed && P.peer.open) { go(); return; }
  if (P.peer) P.peer.destroy();
  P.peer = new Peer(PEER_OPTS);
  P.peer.on('open', go);
  P.peer.on('error', (err) => {
    console.warn('Peer error', err.type, err);
    if (err.type === 'peer-unavailable') playerFail('Nie znaleziono pokoju ' + P.code + '. Sprawdź, czy gra jest otwarta na ekranie prowadzącego.');
    else playerFail('Błąd połączenia (' + err.type + '). Spróbuj ponownie.');
  });
}

function playerFail(msg) {
  P.connecting = false;
  if (!P.joined) {
    setJoinBusy(false);
    $('#join-error').textContent = msg;
    show('p-join');
  } else scheduleRetry();
}

function scheduleRetry() {
  banner('Rozłączono – ponowne łączenie…');
  clearTimeout(P.retryTimer);
  P.retryTimer = setTimeout(playerConnect, 2000);
}

function wait(title, text) {
  $('#wait-title').textContent = title;
  $('#wait-text').textContent = text;
  show('p-wait');
}

function playerOnData(d) {
  if (!d || typeof d !== 'object') return;
  switch (d.t) {
    case 'nameTaken':
      setJoinBusy(false);
      $('#join-error').textContent = 'Ten nick jest już zajęty – wybierz inny.';
      show('p-join');
      break;
    case 'welcome':
      P.joined = true;
      $('#p-name').textContent = d.name;
      setJoinBusy(false);
      break;
    case 'lobby':
      wait('Jesteś w grze! 🎉', 'Czekaj, aż prowadzący zacznie. Patrz na duży ekran 👀');
      break;
    case 'question':
      renderPlayerQuestion(d);
      break;
    case 'answered':
      if (d.done === false) cloudSent(d.n);
      else wait('Odpowiedź wysłana ✔', 'Czekamy na pozostałych…');
      break;
    case 'vote':
      renderVote(d);
      break;
    case 'voted':
      wait('Głos oddany ✔', 'Czekamy na pozostałych…');
      break;
    case 'wait':
      wait(d.title, d.text);
      break;
    case 'result':
      renderResult(d);
      break;
    case 'end':
      renderEnd(d);
      break;
  }
}

function sendAnswer(payload) {
  if (!(P.conn && P.conn.open)) { banner('Brak połączenia – spróbuj za chwilę'); return false; }
  P.conn.send(Object.assign({ t: 'answer', qi: P.qi }, payload));
  if (navigator.vibrate) navigator.vibrate(30);
  return true;
}

function renderPlayerQuestion(d) {
  P.qi = d.qi;
  P.q = d;
  $('#p-qtext').innerHTML = `<span class="muted">${d.num}/${d.total} · ${esc(TYPES[d.type].label)}</span><br>${esc(d.q)}`;
  const body = $('#p-body');
  switch (d.type) {
    case 'quiz':
    case 'tf': {
      body.innerHTML = `<div class="answers phone${d.type === 'tf' ? ' tf' : ''}">${d.answers.map((txt, i) => `
        <button class="ans ${answerClass(d.type, i)}" data-i="${i}">
          <span class="shape">${answerIcon(d.type, i)}</span><span class="txt">${esc(txt)}</span>
        </button>`).join('')}</div>`;
      const btns = body.querySelectorAll('button');
      btns.forEach((btn) => {
        btn.onclick = () => {
          if (sendAnswer({ a: Number(btn.dataset.i) })) btns.forEach((b) => { b.disabled = true; });
        };
      });
      break;
    }
    case 'type':
    case 'cloud':
    case 'open':
      textForm(d, body);
      break;
    case 'slider':
      sliderForm(d, body);
      break;
    case 'order':
      orderForm(d, body);
      break;
  }
  show('p-question');
}

function textForm(d, body) {
  const max = d.type === 'open' ? 80 : d.type === 'type' ? 40 : 30;
  const ph = d.type === 'cloud' ? 'Wpisz słowo' : 'Twoja odpowiedź';
  body.innerHTML = `<form class="text-form">
      <input class="big-input" maxlength="${max}" placeholder="${ph}" autocomplete="off" autocorrect="off" enterkeyhint="send">
      <button class="btn big" type="submit">Wyślij</button>
      <p class="form-info"></p>
    </form>`;
  const form = body.querySelector('form');
  const input = form.querySelector('input');
  const btn = form.querySelector('button');
  if (d.type === 'cloud') cloudInfo(d.sent || 0);
  form.onsubmit = (e) => {
    e.preventDefault();
    const text = input.value.trim();
    if (!text) return;
    if (sendAnswer({ text })) { btn.disabled = true; input.disabled = true; }
  };
  setTimeout(() => input.focus(), 50);
}

function cloudInfo(n) {
  const info = $('#p-body .form-info');
  if (info && P.q && P.q.max > 1) info.textContent = `Wysłane: ${n} / ${P.q.max} – każde słowo osobno`;
}

function cloudSent(n) {
  const form = $('#p-body .text-form');
  if (!form) return;
  const input = form.querySelector('input');
  input.value = '';
  input.disabled = false;
  form.querySelector('button').disabled = false;
  cloudInfo(n);
  input.focus();
}

function sliderForm(d, body) {
  const dec = (String(d.step).split('.')[1] || '').length;
  const snap = (v) => Math.min(d.max, Math.max(d.min, Math.round((v - d.min) / d.step) * d.step + d.min));
  let val = snap((d.min + d.max) / 2);
  body.innerHTML = `<div class="slider-box">
      <div class="slider-val"></div>
      <input type="range" min="${d.min}" max="${d.max}" step="${d.step}" value="${val}">
      <div class="slider-labels"><span>${fmt(d.min)}</span><span>${fmt(d.max)}</span></div>
      <div class="slider-nudge"><button type="button" class="btn" data-d="-1">−</button><button type="button" class="btn" data-d="1">+</button></div>
      <button class="btn big send" type="button">Wyślij</button>
    </div>`;
  const range = body.querySelector('input');
  const out = body.querySelector('.slider-val');
  const upd = () => { out.textContent = `${fmt(Number(val.toFixed(dec)))} ${d.unit || ''}`.trim(); range.value = val; };
  range.oninput = () => { val = Number(range.value); upd(); };
  body.querySelectorAll('[data-d]').forEach((b) => { b.onclick = () => { val = snap(val + Number(b.dataset.d) * d.step); upd(); }; });
  body.querySelector('.send').onclick = (e) => {
    if (sendAnswer({ value: Number(val.toFixed(dec)) })) { e.target.disabled = true; range.disabled = true; }
  };
  upd();
}

function orderForm(d, body) {
  let chosen = [];
  const render = () => {
    body.innerHTML = `<div class="order-pick">${d.items.map((it, k) => {
      const pos = chosen.indexOf(it.id);
      return `<button type="button" class="order-item c${k % 4} ${pos >= 0 ? 'picked' : ''}" data-id="${it.id}">
          <span class="badge">${pos >= 0 ? pos + 1 : String.fromCharCode(65 + k)}</span>${esc(it.text)}</button>`;
    }).join('')}</div>
      <p class="form-info">Klikaj od pierwszego do ostatniego. Kliknij ponownie, żeby cofnąć.</p>
      <div class="row"><button type="button" class="btn clear">Wyczyść</button>
      <button type="button" class="btn big send" ${chosen.length === d.items.length ? '' : 'disabled'}>Wyślij</button></div>`;
    body.querySelectorAll('.order-item').forEach((b) => {
      b.onclick = () => {
        const id = Number(b.dataset.id);
        const pos = chosen.indexOf(id);
        if (pos >= 0) chosen.splice(pos, 1); else chosen.push(id);
        render();
      };
    });
    body.querySelector('.clear').onclick = () => { chosen = []; render(); };
    body.querySelector('.send').onclick = (e) => {
      if (chosen.length !== d.items.length) return;
      if (sendAnswer({ order: chosen.slice() })) e.target.disabled = true;
    };
  };
  render();
}

function renderVote(d) {
  P.qi = d.qi;
  $('#p-qtext').innerHTML = `<span class="muted">Głosowanie 🗳️ – wybierz najlepszą</span><br>${esc(d.q)}`;
  const body = $('#p-body');
  body.innerHTML = `<div class="vote-buttons">${d.entries.map((e) =>
    `<button class="vote-btn" data-i="${e.i}"><span class="badge">${e.i + 1}</span>${esc(e.text)}</button>`).join('')}</div>`;
  const btns = body.querySelectorAll('button');
  btns.forEach((b) => {
    b.onclick = () => {
      if (!(P.conn && P.conn.open)) return;
      P.conn.send({ t: 'vote', qi: d.qi, i: Number(b.dataset.i) });
      btns.forEach((x) => { x.disabled = true; });
      b.classList.add('chosen');
    };
  });
  show('p-question');
}

function setResult(cls, icon, title, points, extra, score) {
  $('#p-result').className = 'screen ' + cls;
  $('#r-icon').textContent = icon;
  $('#r-title').textContent = title;
  $('#r-points').textContent = points;
  $('#r-extra').textContent = extra;
  $('#r-score').textContent = score;
  show('p-result');
}

function renderResult(d) {
  const score = `Wynik: ${d.score} pkt · Miejsce ${d.rank} z ${d.of}`;
  if (d.type === 'cloud') {
    setResult('neutral', '☁️', d.answered ? 'Dzięki!' : 'Czas minął!', '', 'Zobacz chmurę na dużym ekranie 👀', score);
    return;
  }
  if (d.type === 'open') {
    if (!d.answered) setResult('bad', '⏰', 'Bez odpowiedzi', '', '', score);
    else if (d.votes > 0) setResult('good', '🏆', `${d.votes} ${plural(d.votes, 'głos', 'głosy', 'głosów')}!`, '+' + d.pts, 'Ludziom się podobało!', score);
    else setResult('neutral', '😅', 'Tym razem bez głosów', '', '', score);
    return;
  }
  const extra = d.correct ? d.extra : [d.extra, 'Poprawna odpowiedź: ' + d.correctText].filter(Boolean).join(' · ');
  setResult(d.correct ? 'good' : 'bad',
    d.correct ? '✔' : (d.answered ? '✘' : '⏰'),
    d.correct ? 'Dobrze!' : (d.answered ? 'Niestety źle' : 'Czas minął!'),
    d.correct ? '+' + d.pts : '', extra, score);
}

function renderEnd(d) {
  setResult('good', ['🥇', '🥈', '🥉'][d.rank - 1] || '🎉', 'Koniec gry!', `Miejsce ${d.rank} z ${d.of}`, '', `Wynik końcowy: ${d.score} pkt`);
}

/* =========================================================
   START
   ========================================================= */
(async function main() {
  if (typeof Peer === 'undefined' || typeof qrcode === 'undefined') {
    document.body.innerHTML = '<div class="card narrow center" style="margin:20vh auto">Nie udało się wczytać bibliotek. Sprawdź internet i odśwież stronę.</div>';
    return;
  }
  await loadIceServers();
  // Test: ?relayonly=1 wymusza połączenie wyłącznie przez przekaźnik (do sprawdzenia, czy TURN działa)
  if (new URLSearchParams(location.search).has('relayonly')) PEER_OPTS.config.iceTransportPolicy = 'relay';
  const room = new URLSearchParams(location.search).get('room');
  const relay = $('#relay-info');
  if (relay) relay.textContent = TURN_ACTIVE ? '🛰️ Przekaźnik włączony – działa też na danych komórkowych' : 'Bez przekaźnika – najlepiej grać w jednym Wi-Fi';
  if (room) playerInit(room.trim().toUpperCase());
  else hostInit();
})();
