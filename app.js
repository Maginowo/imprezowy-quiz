'use strict';

/* =========================================================
   Imprezowy Quiz – host (komputer/TV) i gracze (telefony)
   Komunikacja: WebRTC przez PeerJS (przeglądarka hosta = serwer gry)
   ========================================================= */

const PREFIX = 'impreza-quiz-7f3k-';          // prefiks ID pokoju na publicznym serwerze PeerJS
const SHAPES = ['▲', '◆', '●', '■'];
const PEER_OPTS = {
  debug: 1,
  config: {
    iceServers: [
      { urls: 'stun:stun.l.google.com:19302' },
      { urls: 'stun:stun1.l.google.com:19302' },
    ],
  },
};

let TURN_ACTIVE = false;

// Pobiera serwery TURN z Metered (jeśli skonfigurowano config.js). Przy błędzie gra działa dalej na samym STUN.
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

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
function show(id) { document.querySelectorAll('.screen').forEach((el) => { el.hidden = el.id !== id; }); }
function banner(text) { const b = $('#banner'); b.textContent = text || ''; b.hidden = !text; }
function answerClass(type, i) { return type === 'tf' ? (i === 0 ? 'c3' : 'c0') : 'c' + i; }
function answerIcon(type, i) { return type === 'tf' ? (i === 0 ? '✔' : '✘') : SHAPES[i]; }
function typeLabel(type) { return type === 'tf' ? 'Prawda / Fałsz' : 'Quiz'; }

/* =========================================================
   HOST
   ========================================================= */
const H = { peer: null, code: '', players: new Map(), qs: [], qi: -1, phase: 'lobby', qStart: 0, timerId: null, wakeLock: null };

function buildQuestions(mode, shuffle) {
  const src = (window.QUIZ && QUIZ.questions) || [];
  const qs = src
    .filter((q) => mode === 'mix' || q.type === mode)
    .map((q) => (q.type === 'tf'
      ? { type: 'tf', q: q.q, answers: ['Prawda', 'Fałsz'], correct: q.correct ? 0 : 1, time: q.time || QUIZ.tfTime || 15 }
      : { type: 'quiz', q: q.q, answers: q.answers.slice(0, 4), correct: q.correct, time: q.time || QUIZ.quizTime || 20 }));
  if (shuffle) {
    for (let i = qs.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [qs[i], qs[j]] = [qs[j], qs[i]]; }
  }
  return qs;
}

function hostInit() {
  $('#quiz-title').textContent = (window.QUIZ && QUIZ.title) || 'Quiz';
  document.title = $('#quiz-title').textContent;
  show('h-lobby');
  hostCreatePeer();

  $('#mode').onchange = updateQCount;
  updateQCount();
  $('#start-btn').onclick = startGame;
  $('#skip-btn').onclick = () => (H.phase === 'question' ? endQuestion() : showBoard());
  $('#next-btn').onclick = nextQuestion;
  $('#again-btn').onclick = backToLobby;

  // Spacja / Enter = "dalej" (wygodne przy prezentowaniu z laptopa)
  document.addEventListener('keydown', (e) => {
    if ((e.key !== ' ' && e.key !== 'Enter') || /INPUT|SELECT|BUTTON/.test(e.target.tagName)) return;
    e.preventDefault();
    if (H.phase === 'lobby' && !$('#start-btn').disabled) startGame();
    else if (H.phase === 'question') endQuestion();
    else if (H.phase === 'reveal') showBoard();
    else if (H.phase === 'board') nextQuestion();
  });
  window.addEventListener('beforeunload', (e) => { if (H.players.size) { e.preventDefault(); e.returnValue = ''; } });
}

function updateQCount() {
  const n = buildQuestions($('#mode').value, false).length;
  $('#q-count').textContent = n + ' pyt.';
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
      p = { id, name, score: 0, answers: {}, conn };
      H.players.set(id, p);
    } else {
      if (p.conn && p.conn !== conn) { try { p.conn.close(); } catch (e) { /* ignore */ } }
      p.conn = conn;
    }
    conn.playerId = id;
    conn.send({ t: 'welcome', name: p.name });
    syncPlayer(p);
    renderPlayers();
    if (H.phase === 'question') updateAnswerCount();
    return;
  }

  if (d.t === 'answer') {
    const p = H.players.get(conn.playerId);
    if (!p || H.phase !== 'question' || d.qi !== H.qi || p.answers[H.qi]) return;
    const q = H.qs[H.qi];
    const a = Number(d.a);
    if (!Number.isInteger(a) || a < 0 || a >= q.answers.length) return;
    const elapsed = (performance.now() - H.qStart) / 1000;
    const correct = a === q.correct;
    const pts = correct ? Math.round(500 + 500 * Math.max(0, 1 - elapsed / q.time)) : 0;
    p.answers[H.qi] = { a, correct, pts };
    p.score += pts;
    sendTo(p, { t: 'answered' });
    updateAnswerCount();
  }
}

function hostOnClose(conn) {
  const p = H.players.get(conn.playerId);
  if (p && p.conn === conn) p.conn = null;
  renderPlayers();
  if (H.phase === 'question') updateAnswerCount();
}

function renderPlayers() {
  const list = $('#player-list');
  const ps = [...H.players.values()];
  $('#player-count').textContent = ps.length;
  list.innerHTML = ps.length
    ? ps.map((p) => `<li class="${online(p) ? '' : 'offline'}">${esc(p.name)}</li>`).join('')
    : '<li class="empty">Czekamy na graczy…</li>';
  $('#start-btn').disabled = !ps.length || !buildQuestions($('#mode').value, false).length;
}

function syncPlayer(p) {
  if (H.phase === 'lobby') sendTo(p, { t: 'lobby' });
  else if (H.phase === 'question') sendTo(p, p.answers[H.qi] ? { t: 'answered' } : questionMsg());
  else if (H.phase === 'reveal' || H.phase === 'board') sendTo(p, resultMsg(p));
  else if (H.phase === 'end') sendTo(p, endMsg(p));
}

async function requestWakeLock() {
  try { if ('wakeLock' in navigator && !H.wakeLock) H.wakeLock = await navigator.wakeLock.request('screen'); } catch (e) { /* ignore */ }
}

function startGame() {
  H.qs = buildQuestions($('#mode').value, $('#shuffle').checked);
  if (!H.qs.length || !H.players.size) return;
  H.players.forEach((p) => { p.score = 0; p.answers = {}; });
  H.qi = -1;
  requestWakeLock();
  nextQuestion();
}

function questionMsg() {
  const q = H.qs[H.qi];
  return { t: 'question', qi: H.qi, num: H.qi + 1, total: H.qs.length, type: q.type, q: q.q, answers: q.answers };
}

function renderHostAnswers(q, reveal, counts) {
  $('#q-answers').className = 'answers' + (q.type === 'tf' ? ' tf' : '') + (reveal ? ' reveal' : '');
  $('#q-answers').innerHTML = q.answers.map((txt, i) => `
    <div class="ans ${answerClass(q.type, i)} ${reveal ? (i === q.correct ? 'correct' : 'wrong') : ''}">
      <span class="shape">${answerIcon(q.type, i)}</span>
      <span class="txt">${esc(txt)}</span>
      ${reveal ? `<span class="count">${counts[i]}</span>` : ''}
    </div>`).join('');
}

function nextQuestion() {
  if (H.phase !== 'lobby' && H.phase !== 'board') return;
  H.qi++;
  if (H.qi >= H.qs.length) { showFinal(); return; }
  const q = H.qs[H.qi];
  H.phase = 'question';
  $('#q-num').textContent = `Pytanie ${H.qi + 1} / ${H.qs.length}`;
  $('#q-type').textContent = typeLabel(q.type);
  $('#q-text').textContent = q.q;
  $('#timer').hidden = false;
  $('.timebar').hidden = false;
  renderHostAnswers(q, false);
  $('#skip-btn').textContent = 'Pokaż odpowiedź';
  show('h-question');
  updateAnswerCount();

  H.qStart = performance.now();
  broadcast(questionMsg());
  clearInterval(H.timerId);
  H.timerId = setInterval(tick, 100);
  tick();
}

function tick() {
  const q = H.qs[H.qi];
  const left = Math.max(0, q.time - (performance.now() - H.qStart) / 1000);
  $('#timer').textContent = Math.ceil(left);
  $('#timebar-fill').style.width = (100 * left / q.time) + '%';
  $('#timer').classList.toggle('hurry', left <= 5);
  if (left <= 0) endQuestion();
}

function updateAnswerCount() {
  const ps = [...H.players.values()];
  const answered = ps.filter((p) => p.answers[H.qi]).length;
  const active = ps.filter((p) => online(p) || p.answers[H.qi]).length;
  $('#answer-count').textContent = `Odpowiedzi: ${answered} / ${active}`;
  if (H.phase === 'question' && active > 0 && answered >= active) setTimeout(endQuestion, 600);
}

function rankOf(p) {
  let r = 1;
  H.players.forEach((x) => { if (x.score > p.score) r++; });
  return r;
}

function resultMsg(p) {
  const q = H.qs[H.qi];
  const r = p.answers[H.qi];
  return {
    t: 'result', answered: !!r, correct: !!(r && r.correct), pts: r ? r.pts : 0,
    score: p.score, rank: rankOf(p), of: H.players.size, correctText: q.answers[q.correct],
  };
}

function endQuestion() {
  if (H.phase !== 'question') return;
  H.phase = 'reveal';
  clearInterval(H.timerId);
  const q = H.qs[H.qi];
  const counts = q.answers.map(() => 0);
  H.players.forEach((p) => { const r = p.answers[H.qi]; if (r) counts[r.a]++; });
  $('#timer').hidden = true;
  $('.timebar').hidden = true;
  renderHostAnswers(q, true, counts);
  $('#skip-btn').textContent = 'Ranking ▶';
  broadcast(resultMsg);
}

function sortedPlayers() { return [...H.players.values()].sort((a, b) => b.score - a.score); }

function showBoard() {
  if (H.phase !== 'reveal') return;
  H.phase = 'board';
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
  H.phase = 'end';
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
  H.phase = 'lobby';
  H.qi = -1;
  H.players.forEach((p, id) => { if (!online(p)) H.players.delete(id); else { p.score = 0; p.answers = {}; } });
  renderPlayers();
  show('h-lobby');
  broadcast({ t: 'lobby' });
}

/* =========================================================
   GRACZ (telefon)
   ========================================================= */
const P = { code: '', id: '', name: '', peer: null, conn: null, joined: false, connecting: false, retryTimer: null, qi: -1 };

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
      playerFail('Nie udało się połączyć. Upewnij się, że masz internet (najlepiej to samo Wi-Fi co prowadzący) i spróbuj ponownie.');
    }, 12000);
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
      wait('Odpowiedź wysłana ✔', 'Czekamy na pozostałych…');
      break;
    case 'result':
      renderResult(d);
      break;
    case 'end':
      renderEnd(d);
      break;
  }
}

function renderPlayerQuestion(d) {
  P.qi = d.qi;
  $('#p-qtext').innerHTML = `<span class="muted">${d.num}/${d.total}</span> ${esc(d.q)}`;
  const box = $('#p-answers');
  box.className = 'answers phone' + (d.type === 'tf' ? ' tf' : '');
  box.innerHTML = d.answers.map((txt, i) => `
    <button class="ans ${answerClass(d.type, i)}" data-i="${i}">
      <span class="shape">${answerIcon(d.type, i)}</span><span class="txt">${esc(txt)}</span>
    </button>`).join('');
  box.querySelectorAll('button').forEach((btn) => {
    btn.onclick = () => {
      if (!(P.conn && P.conn.open)) return;
      box.querySelectorAll('button').forEach((b) => { b.disabled = true; });
      P.conn.send({ t: 'answer', qi: d.qi, a: Number(btn.dataset.i) });
      if (navigator.vibrate) navigator.vibrate(30);
    };
  });
  show('p-question');
}

function renderResult(d) {
  const box = $('#p-result');
  box.className = 'screen ' + (d.correct ? 'good' : 'bad');
  $('#r-icon').textContent = d.correct ? '✔' : (d.answered ? '✘' : '⏰');
  $('#r-title').textContent = d.correct ? 'Dobrze!' : (d.answered ? 'Niestety źle' : 'Czas minął!');
  $('#r-points').textContent = d.correct ? '+' + d.pts : '';
  $('#r-extra').textContent = d.correct ? '' : 'Poprawna odpowiedź: ' + d.correctText;
  $('#r-score').textContent = `Wynik: ${d.score} pkt · Miejsce ${d.rank} z ${d.of}`;
  show('p-result');
}

function renderEnd(d) {
  const box = $('#p-result');
  box.className = 'screen good';
  $('#r-icon').textContent = ['🥇', '🥈', '🥉'][d.rank - 1] || '🎉';
  $('#r-title').textContent = 'Koniec gry!';
  $('#r-points').textContent = `Miejsce ${d.rank} z ${d.of}`;
  $('#r-extra').textContent = '';
  $('#r-score').textContent = `Wynik końcowy: ${d.score} pkt`;
  show('p-result');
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
