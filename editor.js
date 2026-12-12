'use strict';

/* =========================================================
   Edytor pytań (w przeglądarce prowadzącego)
   Pytania z edytora zapisują się w localStorage i mają pierwszeństwo przed questions.js.
   ========================================================= */

const QUIZ_STORE_KEY = 'pq-custom-quiz';

function getQuiz() {
  try {
    const s = localStorage.getItem(QUIZ_STORE_KEY);
    if (s) {
      const d = JSON.parse(s);
      if (d && Array.isArray(d.questions)) return d;
    }
  } catch (e) { /* uszkodzone dane – użyj pliku */ }
  return window.QUIZ || { title: 'Quiz', questions: [] };
}
function isCustomQuiz() { return !!localStorage.getItem(QUIZ_STORE_KEY); }

const ED = { data: null };

const ED_DEFAULTS = {
  quiz:   () => ({ type: 'quiz', q: '', answers: ['', '', '', ''], correct: 0 }),
  tf:     () => ({ type: 'tf', q: '', correct: true }),
  type:   () => ({ type: 'type', q: '', accept: [] }),
  slider: () => ({ type: 'slider', q: '', min: 0, max: 100, correct: 50, margin: 5 }),
  order:  () => ({ type: 'order', q: '', items: ['', '', '', ''] }),
  poll:   () => ({ type: 'poll', q: 'Kto z nas…?', who: 'guests' }),
  cloud:  () => ({ type: 'cloud', q: '', max: 1 }),
  open:   () => ({ type: 'open', q: '', mode: 'vote' }),
};

function openEditor() {
  ED.data = JSON.parse(JSON.stringify(getQuiz()));
  if (!Array.isArray(ED.data.questions)) ED.data.questions = [];
  H.phase = 'editor';
  $('#ed-title').value = ED.data.title || '';
  $('#ed-guests').value = (ED.data.guests || []).join('\n');
  updateGuestCount();
  $('#ed-add-type').innerHTML = Object.keys(TYPES).map((t) => `<option value="${t}">${TYPES[t].label}</option>`).join('');
  bindEditor();
  renderEditor();
  show('h-editor');
}

function updateGuestCount() {
  const n = guestList(ED.data).length;
  $('#ed-guests-count').textContent = n ? `${n} ${plural(n, 'osoba', 'osoby', 'osób')}` : 'pusta – ankiety „Kto z nas” użyją nicków graczy';
}

function closeEditor() {
  H.phase = 'lobby';
  refreshLobbyQuiz();
  show('h-lobby');
}

function bindEditor() {
  if (ED.bound) return;
  ED.bound = true;
  $('#ed-title').oninput = () => { ED.data.title = $('#ed-title').value; };
  $('#ed-guests').oninput = () => {
    ED.data.guests = $('#ed-guests').value.split('\n').map((s) => s.trim()).filter(Boolean);
    updateGuestCount();
  };
  $('#ed-add').onclick = () => {
    const t = $('#ed-add-type').value;
    ED.data.questions.push(ED_DEFAULTS[t]());
    renderEditor();
    const cards = document.querySelectorAll('.ed-card');
    const last = cards[cards.length - 1];
    if (last) { last.scrollIntoView({ behavior: 'smooth', block: 'center' }); const i = last.querySelector('textarea, input'); if (i) i.focus(); }
  };
  $('#ed-save').onclick = () => {
    localStorage.setItem(QUIZ_STORE_KEY, JSON.stringify(ED.data));
    closeEditor();
  };
  $('#ed-cancel').onclick = closeEditor;
  $('#ed-reset').onclick = () => {
    if (!confirm('Usunąć zmiany z edytora i wrócić do pytań z pliku questions.js na stronie?')) return;
    localStorage.removeItem(QUIZ_STORE_KEY);
    closeEditor();
  };
  $('#ed-export').onclick = exportQuiz;
  $('#ed-import').onchange = importQuiz;

  const list = $('#ed-list');
  list.addEventListener('input', onEditorInput);
  list.addEventListener('change', onEditorInput);
  list.addEventListener('click', (e) => {
    const b = e.target.closest('[data-act]');
    if (!b) return;
    const i = Number(b.closest('.ed-card').dataset.i);
    const qs = ED.data.questions;
    if (b.dataset.act === 'up' && i > 0) [qs[i - 1], qs[i]] = [qs[i], qs[i - 1]];
    else if (b.dataset.act === 'down' && i < qs.length - 1) [qs[i + 1], qs[i]] = [qs[i], qs[i + 1]];
    else if (b.dataset.act === 'del') { if (!confirm('Usunąć to pytanie?')) return; qs.splice(i, 1); }
    else if (b.dataset.act === 'dup') qs.splice(i + 1, 0, JSON.parse(JSON.stringify(qs[i])));
    else return;
    renderEditor();
  });
}

function onEditorInput(e) {
  const el = e.target;
  const card = el.closest('.ed-card');
  if (!card || !el.dataset.k) return;
  const q = ED.data.questions[Number(card.dataset.i)];
  const k = el.dataset.k;
  const v = el.type === 'checkbox' ? el.checked : el.value;
  switch (el.dataset.kind) {
    case 'num': if (v === '') delete q[k]; else q[k] = Number(v); break;
    case 'bool': if (v) q[k] = true; else delete q[k]; break;
    case 'lines': q[k] = v.split('\n').map((s) => s.trim()).filter(Boolean); break;
    case 'csv': q[k] = v.split(/[,;\n]/).map((s) => s.trim()).filter(Boolean); break;
    case 'ans': if (!Array.isArray(q.answers)) q.answers = []; q.answers[Number(el.dataset.n)] = v; break;
    case 'radio': if (el.checked) q[k] = k === 'correct' && q.type === 'tf' ? v === 'true' : Number(v); break;
    case 'sel':
      q[k] = v;
      if (k === 'who') delete q.players; // stary zapis players: true
      if (k === 'mode' || k === 'who') { renderEditor(); return; } // inne pola zależne od wyboru
      break;
    default: if (v.trim() === '' && k !== 'q') delete q[k]; else q[k] = v;
  }
  updateCardWarn(card, q);
}

function updateCardWarn(card, q) {
  const ok = !!normalizeQuestionQuiet(q);
  const w = card.querySelector('.ed-warn');
  w.hidden = ok;
  card.classList.toggle('invalid', !ok);
}

function normalizeQuestionQuiet(q) {
  const warn = console.warn;
  console.warn = () => {};
  try { return normalizeQuestion(q, ED.data); } finally { console.warn = warn; }
}

/* ---- pola formularza ---- */
const fv = (v) => (v == null ? '' : esc(v));
function fText(label, k, v, ph, wide) {
  return `<label class="ed-field ${wide ? 'wide' : ''}"><span>${label}</span><input class="ed-input" data-k="${k}" data-kind="text" value="${fv(v)}" placeholder="${fv(ph)}"></label>`;
}
function fNum(label, k, v, ph) {
  return `<label class="ed-field small"><span>${label}</span><input class="ed-input" type="number" step="any" data-k="${k}" data-kind="num" value="${fv(v)}" placeholder="${fv(ph)}"></label>`;
}
function fLines(label, k, arr, ph) {
  return `<label class="ed-field wide"><span>${label}</span><textarea class="ed-input" rows="4" data-k="${k}" data-kind="lines" placeholder="${fv(ph)}">${esc((arr || []).join('\n'))}</textarea></label>`;
}
function fCsv(label, k, arr, ph) {
  return `<label class="ed-field wide"><span>${label}</span><input class="ed-input" data-k="${k}" data-kind="csv" value="${fv((arr || []).join(', '))}" placeholder="${fv(ph)}"></label>`;
}
function fBool(label, k, v) {
  return `<label class="ed-check"><input type="checkbox" data-k="${k}" data-kind="bool" ${v ? 'checked' : ''}> ${label}</label>`;
}

function typeFields(q, i) {
  switch (q.type) {
    case 'quiz': {
      const ans = Array.isArray(q.answers) ? q.answers : [];
      return `<div class="ed-answers">${[0, 1, 2, 3].map((n) => `
        <label class="ed-ans c${n}">
          <input type="radio" name="corr${i}" data-k="correct" data-kind="radio" value="${n}" ${Number(q.correct) === n ? 'checked' : ''} title="Poprawna">
          <input class="ed-input" data-k="answers" data-kind="ans" data-n="${n}" value="${fv(ans[n])}" placeholder="Odpowiedź ${n + 1}${n > 1 ? ' (opcjonalna)' : ''}">
        </label>`).join('')}</div><div class="ed-hint">Zaznacz kółkiem poprawną odpowiedź.</div>`;
    }
    case 'tf':
      return `<div class="ed-row">
        <label class="ed-check"><input type="radio" name="tf${i}" data-k="correct" data-kind="radio" value="true" ${q.correct === true ? 'checked' : ''}> Prawda</label>
        <label class="ed-check"><input type="radio" name="tf${i}" data-k="correct" data-kind="radio" value="false" ${q.correct !== true ? 'checked' : ''}> Fałsz</label></div>`;
    case 'type':
      return fCsv('Zaliczane odpowiedzi (po przecinku)', 'accept', q.accept, 'np. Rysy, Rysów')
        + '<div class="ed-hint">Wielkość liter i polskie znaki nie mają znaczenia.</div>';
    case 'slider':
      return `<div class="ed-row">${fNum('Min', 'min', q.min)}${fNum('Max', 'max', q.max)}${fNum('Poprawna', 'correct', q.correct)}${fNum('Tolerancja ±', 'margin', q.margin, '5% zakresu')}${fNum('Krok', 'step', q.step, '1')}${fText('Jednostka', 'unit', q.unit, 'np. km')}</div>`;
    case 'order':
      return fLines('Elementy W POPRAWNEJ kolejności (każdy w nowej linii, 2–6)', 'items', q.items, 'Pierwszy\nDrugi\nTrzeci');
    case 'poll': {
      const who = POLL_WHO[q.who] ? q.who : (q.players ? 'players' : 'answers');
      return `<div class="ed-row"><label class="ed-field"><span>Opcje do wyboru</span><select class="ed-input" data-k="who" data-kind="sel">
          ${Object.entries(POLL_WHO).map(([m, l]) => `<option value="${m}" ${who === m ? 'selected' : ''}>${l}</option>`).join('')}
        </select></label></div>`
        + (who === 'answers' ? fLines('Opcje (każda w nowej linii)', 'answers', q.answers, 'Pizza\nSushi\nKebab')
          : `<div class="ed-hint">${who === 'guests' ? 'Imiona z listy imprezowiczów (na górze edytora). Gdy lista jest pusta – nicki graczy.' : 'Opcjami będą nicki graczy, którzy dołączyli.'}</div>`);
    }
    case 'cloud':
      return `<div class="ed-row">${fNum('Ile słów na osobę (1–5)', 'max', q.max, '1')}</div>`;
    case 'open':
      return `<div class="ed-row">
          <label class="ed-field"><span>Kto wybiera</span><select class="ed-input" data-k="mode" data-kind="sel">
            ${Object.entries(OPEN_MODES).map(([m, l]) => `<option value="${m}" ${(q.mode || 'vote') === m ? 'selected' : ''}>${l}</option>`).join('')}
          </select></label>
          ${(q.mode || 'vote') === 'vote' ? fNum('Czas na głosowanie (s)', 'voteTime', q.voteTime, '30') : ''}
        </div>`
        + ((q.mode === 'judge')
          ? fText('Wzorcowa odpowiedź (pokaże się na końcu)', 'answer', q.answer, 'np. Mikołaj Kopernik', true)
            + fCsv('Automatycznie zaznacz jako poprawne (po przecinku, opcjonalnie)', 'accept', q.accept, 'np. Kopernik, Mikołaj Kopernik')
          : '');
    default: return '';
  }
}

function renderEditor() {
  const qs = ED.data.questions;
  $('#ed-list').innerHTML = qs.length ? qs.map((q, i) => {
    const type = TYPES[q.type || 'quiz'] ? (q.type || 'quiz') : 'quiz';
    const scored = TYPES[type].scored;
    return `<div class="ed-card" data-i="${i}">
      <div class="ed-card-head">
        <span class="ed-num">${i + 1}</span>
        <span class="pill">${TYPES[type].label}</span>
        <span class="ed-warn" hidden>⚠ Niekompletne – zostanie pominięte</span>
        <span class="ed-tools">
          <button type="button" class="ed-tool" data-act="up" title="W górę">↑</button>
          <button type="button" class="ed-tool" data-act="down" title="W dół">↓</button>
          <button type="button" class="ed-tool" data-act="dup" title="Duplikuj">⧉</button>
          <button type="button" class="ed-tool danger" data-act="del" title="Usuń">🗑</button>
        </span>
      </div>
      <label class="ed-field wide"><span>Pytanie</span><textarea class="ed-input" rows="2" data-k="q" data-kind="text" placeholder="Treść pytania">${esc(q.q || '')}</textarea></label>
      ${typeFields(q, i)}
      <details class="ed-more"><summary>Więcej opcji</summary>
        <div class="ed-row">
          ${fNum('Czas (s)', 'time', q.time, String(TYPES[type].time))}
          ${fNum('Czas na przeczytanie (s)', 'read', q.read, '4')}
          ${scored ? fBool('⭐ Podwójne punkty', 'double', q.double) : ''}
        </div>
        ${fText('Zdjęcie (link albo plik w repo, np. img/foto.jpg)', 'image', q.image, 'https://… lub img/nazwa.jpg', true)}
      </details>
    </div>`;
  }).join('') : '<div class="ed-empty">Brak pytań. Wybierz typ u góry i kliknij „+ Dodaj pytanie”.</div>';
  document.querySelectorAll('.ed-card').forEach((card) => updateCardWarn(card, qs[Number(card.dataset.i)]));
}

function exportQuiz() {
  const text = '/*\n  Pytania wyeksportowane z edytora Imprezowego Quizu.\n'
    + '  Opis formatu: zobacz README.md albo oryginalny questions.js.\n*/\n'
    + 'window.QUIZ = ' + JSON.stringify(ED.data, null, 2) + ';\n';
  const blob = new Blob([text], { type: 'text/javascript' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'questions.js';
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}

function importQuiz(e) {
  const file = e.target.files && e.target.files[0];
  e.target.value = '';
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    let data = null;
    const text = String(reader.result);
    try { data = JSON.parse(text); } catch (err) {
      // plik questions.js – wykonaj go w izolowanym obiekcie "window"
      try { const w = {}; new Function('window', text)(w); data = w.QUIZ; } catch (err2) { data = null; }
    }
    if (!data || !Array.isArray(data.questions)) { alert('Nie udało się wczytać pytań z tego pliku.'); return; }
    if (!confirm(`Wczytać ${data.questions.length} pytań? Obecne pytania w edytorze zostaną zastąpione.`)) return;
    ED.data = data;
    $('#ed-title').value = data.title || '';
    $('#ed-guests').value = (data.guests || []).join('\n');
    updateGuestCount();
    renderEditor();
  };
  reader.readAsText(file);
}
