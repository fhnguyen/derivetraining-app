/* ═══════════════════════════════════════════════════════════════
   TRAINDERIVE — save guard for athlete results and notes
   ───────────────────────────────────────────────────────────────
   Load LAST, after every other add-on, just above </body>:

       <script src="td-save-guard.js?v=1"></script>

   What it does
   • Every keystroke is kept on the phone straight away, so closing the
     app or switching days mid-note loses nothing.
   • Anything that hasn't reached the sheet is retried by itself.
   • Before each save the day is re-read from the sheet, and only the
     sections that were typed in are changed. An out-of-date screen can
     no longer blank out notes that are already there.
   • If the same section was changed somewhere else, both are kept.
   • The saved copy on the phone is updated after each save, so
     reopening the app shows the notes at once.
   • Lines like "RPE: 8" or "HR: 150" stay inside the note.

   No changes to Supabase, Code.gs or the sheets.
   ═══════════════════════════════════════════════════════════════ */
(function () {
'use strict';

const NEED = ['_openDay', 'saveDraft', 'loadDraft', 'clearDraft', 'draftKey', 'autoSaveSection', 'autoSaveAll',
  'refreshCurrentView', 'loadAllSheets', 'loadProgramTabs', 'loadCSVForTab', 'parseSheetCSV', 'parseResultSections',
  'saveProgramCache', 'sheetCall', 'toAlpha', 'refreshProgress', 'updateSecSummary', 'doLogout'];
const missing = typeof S === 'undefined' ? ['S'] : NEED.filter(n => typeof window[n] !== 'function');
if (missing.length) { console.warn('td-save-guard is OFF — not found in index.html:', missing.join(', ')); return; }

const REUSE_MS = 20 * 1000;     // a day read or written this recently isn't re-read before a save
const RETRY_MS = 60 * 1000;
const LIMIT_MS = 45 * 1000;     // give up waiting on the sheet (the note stays on the phone)
const WAITING  = 'Not in the sheet yet — kept on this phone, will retry';

const athlete = () => (S.user && S.user.role !== 'coach' ? S.user : null);
const limit = p => Promise.race([p, new Promise((_, no) => setTimeout(() => no(new Error('The sheet took too long')), LIMIT_MS))]);
const count = day => (day.blocks || []).reduce((n, b) => n + b.sections.length, 0);
const has = (o, k) => Object.prototype.hasOwnProperty.call(o || {}, k);

/* ── Reading results back ─────────────────────────────────────────
   The sheet stores a day as "A: … B: …". A line inside a note such as
   "RPE: 8" looks the same as a section label, so it was being split off.
   JOIN is an invisible character that marks such a line as plain text. */
const JOIN = '\u2060', LABEL = /^\s*([A-Z]{1,3}):/;
const unmark = t => String(t || '').split(JOIN).join('');
const mark = t => unmark(t).trim().split('\n').map((l, i) => (i && LABEL.test(l) ? JOIN + l : l)).join('\n');
function labelIdx(l) { let n = 0; for (const c of l) n = n * 26 + c.charCodeAt(0) - 64; return n - 1; }

const _parseResults = window.parseResultSections;
window.parseResultSections = function (raw) {
  if (!raw || !raw.trim()) return [];
  // Real labels only ever go up: A, B, C… One that jumps past a label
  // still to come ("T: 4:05" before "B: …") is part of the note.
  let last = -1;
  const src = raw.split('\n');
  const at = src.map(l => { const m = LABEL.exec(l); return m ? labelIdx(m[1]) : -1; });
  const lines = src.map((line, n) => {
    const i = at[n];
    if (i < 0) return line;
    const real = i > last && (i < 26 || last >= 20) && !at.slice(n + 1).some(j => j > last && j < i);
    if (real) { last = i; return line; }
    return JOIN + line;
  });
  return _parseResults(lines.join('\n')).map(r => Object.assign({}, r, { content: unmark(r.content) }));
};

// A label past the day's last section can't be a section: keep it as text.
function foldExtras(day) {
  const total = count(day);
  if (!total || !day.results || !day.results.some(r => /^[A-Z]{1,3}$/.test(r.label) && labelIdx(r.label) >= total)) return;
  const out = [];
  day.results.forEach(r => {
    if (labelIdx(r.label) < total) { out.push(r); return; }
    const text = r.label + ': ' + r.content, prev = out[out.length - 1];
    if (prev) prev.content = (prev.content + '\n' + text).trim();
    else out.push({ label: toAlpha(total - 1), content: text });
  });
  day.results = out;
}
const _parseSheet = window.parseSheetCSV;
window.parseSheetCSV = function (csv, tabName) {
  const r = _parseSheet.apply(this, arguments);
  Object.keys(S.dayMap).forEach(iso => { if (S.dayMap[iso].tabName === tabName) foldExtras(S.dayMap[iso]); });
  return r;
};

function textOf(day, k) {
  const r = day && (day.results || []).find((r, i) => (/^[A-Z]{1,3}$/.test(r.label || '') ? labelIdx(r.label) : i) === +k);
  return r ? r.content || '' : '';
}

/* ── What's waiting on this phone ─────────────────────────────────
   Same storage the app already uses, plus `base`: what the section said
   before it was typed in, so a change made elsewhere can be spotted. */
const mem = {};              // used only if the phone refuses storage
let shown = null;            // the section being typed in, as it first appeared

function getDraft(iso) {
  if (!S.user) return null;
  const key = draftKey(S.user.id, iso);
  if (mem[key]) return mem[key];
  let d = null;
  try { d = JSON.parse(localStorage.getItem(key) || 'null'); } catch (e) {}
  return d && d.v === 3 ? d : null;
}
function putDraft(iso, d) {
  if (!S.user) return;
  const key = draftKey(S.user.id, iso);
  if (!d || (!Object.keys(d.dirty || {}).length && d.feel == null)) {
    delete mem[key];
    try { localStorage.removeItem(key); } catch (e) {}
    return;
  }
  try { localStorage.setItem(key, JSON.stringify(d)); delete mem[key]; } catch (e) { mem[key] = d; }
}
function pending() {
  if (!athlete()) return [];
  const pre = draftKey(S.user.id, ''), keys = Object.keys(mem);
  try { for (let i = 0; i < localStorage.length; i++) keys.push(localStorage.key(i)); } catch (e) {}
  return [...new Set(keys)].filter(k => k && k.indexOf(pre) === 0).map(k => k.slice(pre.length)).filter(getDraft).sort();
}

window.loadDraft  = getDraft;
window.clearDraft = iso => putDraft(iso, null);
window.saveDraft  = function (iso) {
  if (!S.user || !iso || iso !== S.selDate) return;
  const old = getDraft(iso) || {}, dirty = Object.assign({}, S.dirty || {}), base = {};
  Object.keys(dirty).forEach(k => {
    if (has(old.dirty, k)) { if (has(old.base, k)) base[k] = old.base[k]; }
    else base[k] = shown && shown.iso === iso && shown.k === +k ? shown.text : textOf(S.dayMap[iso], k);
  });
  putDraft(iso, { v: 3, dirty, base, feel: S.dirtyFeel ? S.feel : null, savedAt: Date.now() });
};

/* ── Saving ───────────────────────────────────────────────────── */
const fresh = {};            // iso → { day, at }  last known sheet contents
const saved = {};            // iso → { day, at }  saves made this session
const outcome = {};          // iso → true | false, last attempt
let chain = Promise.resolve(), retry = null;

async function sheetDay(iso, tab) {
  const f = fresh[iso];
  if (f && f.day.tabName === tab && Date.now() - f.at < REUSE_MS) return f.day;
  const csv = await limit(loadCSVForTab(tab));
  const keep = S.dayMap, into = {};
  S.dayMap = into;
  try { window.parseSheetCSV(csv, tab, (S.user && S.user.createdAt) || null); } finally { S.dayMap = keep; }
  if (!into[iso]) throw new Error('That day is not on the "' + tab + '" tab any more');
  fresh[iso] = { day: into[iso], at: Date.now() };
  return into[iso];
}

const norm = t => unmark(t).split('\n\nCOACH FEEDBACK:')[0].replace(/\s+/g, ' ').trim();
function merge(sheet, base, typed) {
  const s = norm(sheet), t = norm(typed);
  if (!s || s === t || (base !== undefined && s === norm(base))) return typed;
  if (!t) return sheet;                    // cleared here, but changed elsewhere since
  if (t.includes(s)) return typed;
  if (s.includes(t)) return sheet;
  return sheet.trim() + '\n' + typed;      // both wrote something: keep both
}

async function syncDay(iso) {
  const uid = S.user.id, known = S.dayMap[iso];
  if (!known) return false;
  const now = await sheetDay(iso, known.tabName);
  if (!S.user || S.user.id !== uid) return false;
  const draft = getDraft(iso);             // whatever has been typed by now
  if (!draft) return true;

  const sent = Object.assign({}, draft.dirty), texts = [];
  const n = Math.max(count(now), ...Object.keys(sent).map(k => +k + 1));
  for (let k = 0; k < n; k++) {
    const there = textOf(now, k);
    texts.push(has(sent, k) ? merge(there, (draft.base || {})[k], sent[k]) : there);
  }
  const feel = draft.feel != null ? draft.feel : (now.feel || null);

  const r = await limit(sheetCall('results', {
    sheetName: now.tabName, resultsRowIdx: now.resultsRowIdx, colIndex: now.colIndex,
    sectionResults: texts.map(mark), feel, dateLabel: iso,
  }));
  if (!r || !r.ok) { delete fresh[iso]; throw new Error((r && r.error) || 'The sheet did not accept it'); }
  if (!S.user || S.user.id !== uid) return true;

  // It's in the sheet. Remember that everywhere the app looks.
  const cell = texts.map((t, i) => (t.trim() ? toAlpha(i) + ': ' + mark(t) : '')).filter(Boolean).join('\n\n');
  const day = Object.assign({}, now, { results: window.parseResultSections(cell), feel: feel == null ? '' : String(feel) });
  foldExtras(day);
  fresh[iso] = saved[iso] = { day, at: Date.now() };
  if (S.dayMap[iso]) S.dayMap[iso] = day;
  saveProgramCache();

  // Keep anything typed while the save was on its way.
  const cur = getDraft(iso) || { v: 3, dirty: {}, base: {}, feel: null }, left = {}, base = {}, screen = {};
  texts.forEach((t, k) => {
    if (!has(cur.dirty, k)) { screen[k] = t; return; }
    if (cur.dirty[k] === sent[k]) { screen[k] = t; return; }
    const extra = has(sent, k) && t !== sent[k] && t.endsWith(sent[k]) ? t.slice(0, t.length - sent[k].length) : '';
    screen[k] = left[k] = extra + cur.dirty[k];
    base[k] = has(sent, k) ? t : (cur.base || {})[k];
  });
  putDraft(iso, { v: 3, dirty: left, base, feel: cur.feel === draft.feel ? null : cur.feel, savedAt: Date.now() });

  if (S.selDate === iso) {
    S.dirty = Object.assign({}, left);
    if (draft.feel != null && S.feel === draft.feel) S.dirtyFeel = false;
    const cards = document.querySelectorAll('#d-content .sec-card');
    Object.keys(screen).forEach(k => {
      S.secResults[k] = screen[k];
      const ta = cards[k] && cards[k].querySelector('.res-ta');
      if (ta && ta.value.trim() !== screen[k].trim()) {
        const fromEnd = ta.value.length - ta.selectionEnd, on = document.activeElement === ta;
        ta.value = screen[k];
        if (on) { const p = Math.max(0, ta.value.length - fromEnd); ta.setSelectionRange(p, p); }
        ta.style.height = 'auto'; ta.style.height = Math.max(ta.scrollHeight, 92) + 'px';
        updateSecSummary(+k);
      }
    });
    shown = null;
    refreshProgress();
  }
  return true;
}

// One save at a time, so two can never cross over.
function syncAll() {
  chain = chain.then(async () => {
    for (const iso of pending()) {
      if (!athlete() || !S.user.scriptUrl) return;
      try { outcome[iso] = await syncDay(iso); }
      catch (e) { outcome[iso] = false; console.warn('Results for', iso, 'not saved yet:', e.message); }
      if (S.selDate === iso) paintStatus(outcome[iso]);
    }
    clearTimeout(retry);
    if (pending().length) retry = setTimeout(syncAll, RETRY_MS);
  }).catch(e => console.warn('td-save-guard:', e));
  return chain;
}

function paintStatus(ok) {
  const d = getDraft(S.selDate);
  document.querySelectorAll('#d-content .sec-card').forEach((card, k) => {
    const st = card.querySelector('.sec-save-st');
    if (!st) return;
    if (d && has(d.dirty, k)) { if (!ok) { st.textContent = WAITING; st.className = 'sec-save-st err'; } }
    else if (st.textContent) { st.textContent = 'Synced ✓'; st.className = 'sec-save-st ok'; }
  });
}

window.autoSaveSection = async function (idx, st) {
  // The timer can fire after the athlete has moved to another day.
  if (st && st.isConnected) {
    st.textContent = 'Syncing…'; st.className = 'sec-save-st saving';
    refreshProgress(); updateSecSummary(idx);
  }
  const ok = await window.autoSaveAll(true);
  if (ok === null && st && st.isConnected) { st.textContent = 'Saved on this phone only'; st.className = 'sec-save-st'; }
};

window.autoSaveAll = async function (silent) {
  const iso = S.selDate;
  if (!athlete() || !S.dayMap[iso]) return false;
  const say = (t, c) => { const el = document.getElementById('save-st'); if (!silent && el && S.selDate === iso) { el.textContent = t; el.className = 'save-st ' + c; } };
  window.saveDraft(iso);
  if (!S.user.scriptUrl) { say('Saved on this phone only', ''); return null; }
  say('Saving…', '');
  outcome[iso] = true;                     // nothing waiting counts as saved
  await syncAll();
  say(outcome[iso] ? 'Synced ✓' : WAITING, outcome[iso] ? 'ok' : 'err');
  return outcome[iso];
};

/* ── Keeping the screen honest ────────────────────────────────── */
// A program load that started before a save finished comes back without
// it. Put the save back in so the notes don't vanish from the screen.
const _tabs = window.loadProgramTabs;
window.loadProgramTabs = async function (names, athleteId, cutoff, into) {
  const began = Date.now(), r = await _tabs.apply(this, arguments);
  if (!athleteId) Object.keys(saved).forEach(iso => {
    if (saved[iso].at >= began && into[iso]) Object.assign(into[iso], { results: saved[iso].day.results, feel: saved[iso].day.feel });
  });
  return r;
};

const _loadAll = window.loadAllSheets;
window.loadAllSheets = async function () {
  const r = await _loadAll.apply(this, arguments);
  if (pending().length) syncAll();
  return r;
};

// Don't redraw the page underneath someone who's typing.
let redraw = false;
const typing = () => { const a = document.activeElement; return !!(a && a.classList.contains('res-ta')); };
const _refresh = window.refreshCurrentView;
window.refreshCurrentView = function () {
  if (typing()) { redraw = true; return; }
  redraw = false;
  return _refresh.apply(this, arguments);
};

const _open = window._openDay;
window._openDay = function () {
  redraw = false; shown = null;
  const r = _open.apply(this, arguments);
  const d = athlete() && getDraft(S.selDate);
  if (d) {
    document.querySelectorAll('#d-content .sec-card').forEach((c, k) => {
      const st = c.querySelector('.sec-save-st');
      if (st && has(d.dirty, k)) { st.textContent = WAITING; st.className = 'sec-save-st err'; }
    });
  }
  if (pending().length) syncAll();
  return r;
};

const cardOf = ta => [...document.querySelectorAll('#d-content .sec-card')].indexOf(ta.closest('.sec-card'));
document.addEventListener('focusin', e => {
  if (e.target.classList && e.target.classList.contains('res-ta')) shown = { iso: S.selDate, k: cardOf(e.target), text: e.target.value };
});
document.addEventListener('input', e => {   // runs after the app's own handler
  if (e.target.classList && e.target.classList.contains('res-ta') && S.selDate) window.saveDraft(S.selDate);
});
document.addEventListener('focusout', e => {
  if (!e.target.classList || !e.target.classList.contains('res-ta')) return;
  setTimeout(() => { if (redraw && !typing()) window.refreshCurrentView(); }, 300);
});

document.addEventListener('visibilitychange', () => { if (pending().length) syncAll(); });
window.addEventListener('online', () => { if (pending().length) syncAll(); });

// Send what's waiting before signing out. It stays on the phone if that fails.
const _logout = window.doLogout;
window.doLogout = async function () {
  if (pending().length) await Promise.race([syncAll(), new Promise(r => setTimeout(r, 6000))]);
  return _logout.apply(this, arguments);
};

window.TD_SAVE_GUARD = { pending, syncAll, version: 1 };   // for checking in the console
if (athlete() && pending().length) syncAll();
})();
