/* ═══════════════════════════════════════════════════════════════
   TRAINDERIVE — Daily log (sleep, weight + macros)
   ───────────────────────────────────────────────────────────────
   An add-on. Load it AFTER athlete-tabs.js, with the others just
   above </body>:

       <script src="td-daily.js?v=6"></script>

   Needs daily-log-setup.sql run once in Supabase first.

   Coach
   • Edit athlete → "Daily log tab" switch. Off for everyone until you
     turn it on. Under it: how many days are logged, and whether any are
     still waiting to reach the spreadsheet.

   Athlete (only when it's on)
   • A Daily tab in the bottom bar. Pick a day, then: total sleep, how
     the sleep felt (1–5), body weight (lb or kg), and grams of carbs, protein and fat. All
     optional. Saves as they type; past days can be filled in or fixed.

   • Weight is stored and sent to the sheet in lb. An athlete who picks
     kg types and sees kg, and it stays on kg for them.

   • Each day in Train has a button at the top that opens that day's log,
     and shows what's in it. "Workout" on the log goes back.

   Where it goes
   • Every keystroke is kept on the phone first, then saved to Supabase,
     then copied to a "Daily Log" tab in their spreadsheet (DailyLog.gs).
     If the last step can't happen, those days wait and are sent the
     next time the athlete opens the app.
   ═══════════════════════════════════════════════════════════════ */
(function () {
'use strict';
if (window.TD_DAILY) return;
if (typeof S === 'undefined' || typeof applyRoute !== 'function' || !document.querySelector('#s-app .tabbar-in')) {
  console.warn('td-daily.js must load after athlete-tabs.js');
  return;
}

const BUILD = '6';                    // shown at the bottom of the Daily tab
const BOOT_HASH = location.hash;     // before the main script rewrites it

/* ── Styles ─────────────────────────────────────────────────── */
const CSS = `
#v-daily .hero { padding:14px 0 12px; }
#v-daily .day-hd { margin:0 0 10px; }
#v-daily .day-title { font-size:clamp(28px, 8.4vw, 38px); line-height:1; padding-top:3px; white-space:nowrap; }
#v-daily .wn-day { font:inherit; cursor:pointer; }
#v-daily .wn-day:disabled { cursor:default; opacity:.45; }
#v-daily .wn-arr:disabled { opacity:.35; cursor:default; }
#v-daily .dl-dot { width:5px; height:5px; border-radius:50%; background:transparent; }
#v-daily .dl-dot.on { background:var(--gold); }
#v-daily .tb-col { padding:12px 0 44px; }
.dl-card { position:relative; overflow:hidden; background:var(--paper); border:1px solid var(--line); border-radius:4px; padding:20px 16px 18px; margin-bottom:10px; }
.dl-card::before { content:''; position:absolute; top:0; left:0; right:0; height:4px; background:var(--dl, var(--blue)); }
.dl-card.food { --dl:var(--gold); }
.dl-card.weight { --dl:var(--orange); }
.dl-t { font-family:var(--display); font-weight:400; font-size:25px; line-height:1; color:var(--ink); }
.dl-h { font-size:12.5px; line-height:1.45; color:var(--ink-3); margin-top:4px; }
.dl-sub { margin-top:20px; font-weight:700; font-size:14.5px; color:var(--ink); }
.dl-row { display:flex; gap:10px; margin-top:12px; }
.dl-f { flex:1; min-width:0; }
.dl-f label { display:block; font-size:9px; font-weight:800; letter-spacing:1.6px; text-transform:uppercase; color:var(--ink-3); margin-bottom:6px; }
.dl-box { display:flex; align-items:center; border:1px solid var(--line); border-radius:4px; background:var(--paper); transition:border-color .15s; }
.dl-box:focus-within { border-color:var(--blue); }
.dl-box.bad { border-color:var(--magenta); }
.dl-box input {
  flex:1; width:0; min-width:0; border:0; outline:none; background:none; text-align:center;
  font-family:var(--display); font-size:30px; line-height:1; color:var(--ink); padding:12px 0 8px 10px;
}
.dl-box input::placeholder { color:var(--border2); }
.dl-box span { flex-shrink:0; padding:0 11px 0 3px; font-size:12px; font-weight:700; color:var(--ink-3); }
.dl-feel { display:flex; margin-top:10px; border:1px solid var(--line); border-radius:3px; overflow:hidden; }
.dl-feel button {
  flex:1; padding:13px 0 11px; border:0; background:var(--paper); cursor:pointer;
  font-family:var(--display); font-size:22px; line-height:1; color:var(--ink-3); transition:background .15s, color .15s;
}
.dl-feel button + button { border-left:1px solid var(--line); }
.dl-feel button.on { color:#fff; background:var(--blue); }
.dl-feel button.on[data-feel="1"] { background:var(--magenta); }
.dl-feel button.on[data-feel="2"] { background:var(--orange); color:var(--ink); }
.dl-feel button.on[data-feel="3"] { background:var(--gold); color:var(--ink); }
.dl-feel button.on[data-feel="4"] { background:var(--blue-lt); }
.dl-ends { display:flex; justify-content:space-between; margin-top:7px; font-size:8.5px; font-weight:700; letter-spacing:2px; text-transform:uppercase; color:var(--ink-3); }
.dl-st {
  position:fixed; left:50%; bottom:calc(var(--tb-h, 50px) + var(--tb-pad, 4px) + 10px); transform:translateX(-50%); z-index:150;
  width:max-content; max-width:calc(100% - 32px); padding:8px 14px; border-radius:18px; pointer-events:none;
  background:var(--paper); border:1px solid var(--line); box-shadow:0 4px 16px rgba(20,22,28,.12);
  text-align:center; font-size:12.5px; font-weight:700; line-height:1.4; color:var(--ink-3); transition:opacity .25s;
}
.dl-st:empty, .dl-st.gone { opacity:0; }
.dl-st.ok { color:var(--blue); }
.dl-st.err { color:var(--magenta); border-color:var(--magenta); }
#v-daily .day-hd { display:flex; flex-direction:row; align-items:center; justify-content:space-between; gap:10px; }
#dl-back { flex-shrink:0; }
#dl-back[hidden] { display:none; }
.dl-go {
  display:flex; align-items:center; gap:10px; width:100%; margin-bottom:10px; padding:10px 12px; cursor:pointer; text-align:left;
  font:inherit; color:var(--ink); background:var(--paper); border:1px solid var(--line); border-left:4px solid var(--gold); border-radius:4px;
}
.dl-go svg { width:20px; height:20px; flex-shrink:0; color:var(--gold-ink); }
.dl-go-t { flex:1; min-width:0; font-size:13.5px; font-weight:700; line-height:1.4; }
.dl-go-c { flex-shrink:0; font-size:18px; line-height:1; color:var(--ink-3); }
.dl-foot { padding:8px 4px 0; text-align:center; font-size:12px; line-height:1.5; color:var(--ink-3); overflow-wrap:anywhere; }
.dl-foot b { display:block; font-weight:700; color:var(--ink-2); }
.dl-foot.err b { color:var(--magenta); }
.dl-unit { display:flex; align-self:flex-end; flex-shrink:0; border:1px solid var(--line); border-radius:4px; overflow:hidden; }
.dl-unit button { width:52px; height:54px; border:0; background:var(--paper); cursor:pointer; font-family:var(--sans); font-size:13px; font-weight:800; color:var(--ink-3); }
.dl-unit button + button { border-left:1px solid var(--line); }
.dl-unit button.on { background:var(--blue); color:#fff; }
#m-daily-row { border-bottom:1px solid var(--line); margin:4px 0 14px; }
#m-daily-row[hidden] { display:none; }
#m-daily-row .toggle { flex-shrink:0; }
`;

/* ── Small helpers ──────────────────────────────────────────── */
const $ = id => document.getElementById(id);
const sb = () => window.SB || null;
const me = () => S.user || null;
const athlete = () => !!(me() && me().role !== 'coach');
const on = () => athlete() && me().dailyLog === true;
const addDays = (iso, n) => { const d = new Date(iso + 'T12:00:00'); d.setDate(d.getDate() + n); return isoFmt(d); };
const weekOf = iso => addDays(iso, -new Date(iso + 'T12:00:00').getDay());       // its Sunday
const showing = () => { const v = $('v-daily'); return !!(v && v.classList.contains('active')); };

const FIELDS = ['sleep_min', 'sleep_feel', 'carbs_g', 'protein_g', 'fat_g', 'weight_lb'];
const MACROS = [['carbs_g', 'Carbs'], ['protein_g', 'Protein'], ['fat_g', 'Fat']];
const MACRO_MAX = 2000, WEIGHT_MAX = 1500;
const MOON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    '<path d="M20 14.2A8.3 8.3 0 1 1 9.8 4a6.6 6.6 0 0 0 10.2 10.2z"/></svg>';

const D = { uid: null, day: null, rows: {}, loaded: {}, saving: false, again: false, timer: null, sheetBusy: false, sheetAgain: false, sheetTimer: null, checked: 0 };

/* ── What's typed but not saved yet ─────────────────────────────
   Kept on the phone from the first keystroke. Holds only the boxes
   that changed, so saving one never writes an old copy of the rest. */
const draftKey = () => 'td_daily_' + D.uid;
function drafts() { try { return JSON.parse(localStorage.getItem(draftKey())) || {}; } catch (e) { return {}; } }
function putDrafts(d) {
  try { if (Object.keys(d).length) localStorage.setItem(draftKey(), JSON.stringify(d)); else localStorage.removeItem(draftKey()); } catch (e) {}
  D.mem = d;                                   // still works if storage is blocked
}
const pending = () => Object.assign({}, D.mem || {}, drafts());
function change(field, value) {
  const d = pending();
  d[D.day] = Object.assign({}, d[D.day], { [field]: value });
  putDrafts(d);
  status('Saving…');
  clearTimeout(D.timer);
  D.timer = setTimeout(save, 800);
  renderWeek();
}
const rowFor = day => Object.assign({}, D.rows[day], pending()[day]);
const hasAny = r => FIELDS.some(f => r[f] != null);

function status(text, cls) {
  const el = $('dl-st');
  if (!el) return;
  clearTimeout(D.fade);
  el.textContent = text || ''; el.className = 'dl-st' + (cls ? ' ' + cls : '');
  if (cls === 'ok') D.fade = setTimeout(() => el.classList.add('gone'), 2200);
}

// The line at the bottom: where entries are, which account, which version.
function foot(text, bad) {
  const el = $('dl-foot');
  if (!el) return;
  el.classList.toggle('err', !!bad);
  el.firstChild.textContent = text;
  el.lastChild.textContent = ((me() && me().email) || '') + ' · Daily v' + BUILD;
}
// A phone can freeze a request that then never answers. Give up on it, so the
// next one isn't left waiting behind it for good.
function within(ms, promise) {
  let t;
  return Promise.race([promise, new Promise((_, no) => { t = setTimeout(() => no(new Error('No answer. Check your connection')), ms); })])
    .finally(() => clearTimeout(t));
}

/* ── Saving ─────────────────────────────────────────────────── */
async function save() {
  clearTimeout(D.timer);
  const client = sb(), uid = D.uid;
  if (!client || !uid) return;
  if (D.saving) { D.again = true; return; }
  const todo = pending(), days = Object.keys(todo);
  if (!days.length) return;
  D.saving = true;
  let failed = null;
  for (const day of days) {
    let res;
    try {
      res = await within(15000, client.from('td_daily_logs')
        .upsert(Object.assign({ athlete_id: uid, day }, todo[day]), { onConflict: 'athlete_id,day' }).select().single());
    } catch (e) { res = { error: e }; }
    if (D.uid !== uid) { D.saving = false; return; }          // signed out meanwhile
    if (res.error) { failed = res.error; continue; }
    D.rows[day] = res.data;
    // Saved. Anything typed while it was on its way stays waiting.
    const now = pending();
    if (now[day]) {
      Object.keys(todo[day]).forEach(k => { if (now[day][k] === todo[day][k]) delete now[day][k]; });
      if (!Object.keys(now[day]).length) delete now[day];
      putDrafts(now);
    }
  }
  D.saving = false;
  if (D.again) { D.again = false; save(); return; }
  if (failed) {
    console.warn('Daily log:', failed.message);
    if (failed.code === '42501') { await refreshSwitch(true); if (!on()) return; }
    status('Not saved yet. It’s kept on this phone and will try again.', 'err');
    foot('Not saved yet: ' + failed.message, true);
  } else if (!Object.keys(pending()).length && !badBox()) {
    status('Saved ✓', 'ok');
  }
  renderWeek();
  clearTimeout(D.sheetTimer);
  D.sheetTimer = setTimeout(toSheet, 2500);      // one trip to the sheet, not one per box
}

/* ── Copying to the spreadsheet ─────────────────────────────────
   One at a time, always from what's saved, so an older copy can never
   land on top of a newer one. */
async function toSheet() {
  const client = sb(), uid = D.uid;
  if (!client || !uid || !on()) return;
  if (!me().scriptUrl) { foot('Saved in the app. This account has no spreadsheet script set up.', true); return; }
  if (D.sheetBusy) { D.sheetAgain = true; return; }
  D.sheetBusy = true;
  try {
    const { data, error } = await within(15000, client.from('td_daily_logs').select('*')
      .eq('athlete_id', uid).is('synced_at', null).order('day', { ascending: false }).limit(60));
    if (D.uid !== uid) return;
    if (error) { foot('Couldn’t check the spreadsheet: ' + error.message, true); return; }
    if (!data.length) { foot('Everything saved is in the spreadsheet ✓'); return; }
    foot('Sending to the spreadsheet…');
    const r = await within(40000, sheetCall('dailyLog', { rows: data.map(x => ({
      day: x.day, sleepMin: x.sleep_min, sleepFeel: x.sleep_feel, carbs: x.carbs_g, protein: x.protein_g, fat: x.fat_g, weight: x.weight_lb })) }));
    // The server calls a garbled reply "ok", so look for the script's own answer.
    if (!r || !r.ok || r.action !== 'dailyLog') {
      foot('Saved, but not in the spreadsheet yet: ' + ((r && (r.error || r.note)) || 'no answer'), true);
      console.warn('Daily log: not in the sheet yet —', r && (r.error || r.note)); return; }
    let old = false;
    for (const x of data) {
      // A sheet whose script is from before weight: keep the day waiting until it's updated.
      if (x.weight_lb != null && !r.weight) { old = true; console.warn('Daily log: update Code.gs in this sheet to add weight'); continue; }
      // Only if it hasn't changed since it was sent.
      await client.from('td_daily_logs').update({ synced_at: new Date().toISOString() })
        .eq('athlete_id', uid).eq('day', x.day).eq('updated_at', x.updated_at);
    }
    if (old) foot('Saved. The spreadsheet’s script needs updating to take weight.', true);
    else foot('In the spreadsheet ✓ ' + new Date().toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }));
  } catch (e) { console.warn('Daily log: sheet copy failed —', e.message); foot('Saved, but not in the spreadsheet yet: ' + e.message, true); }
  finally {
    D.sheetBusy = false;
    if (D.sheetAgain) { D.sheetAgain = false; toSheet(); }
  }
}

/* ── Loading ────────────────────────────────────────────────── */
async function loadWeek(sun) {
  const client = sb(), uid = D.uid;
  if (!client || !uid) return;
  const { data, error } = await client.from('td_daily_logs').select('*')
    .eq('athlete_id', uid).gte('day', sun).lte('day', addDays(sun, 6));
  if (D.uid !== uid) return;
  if (error) {
    console.warn('Daily log:', error.message);
    if (D.day && weekOf(D.day) === sun) status('Couldn’t load what you logged before. You can still add to it.', 'err');
    return;
  }
  (data || []).forEach(r => {
    const have = D.rows[r.day];                  // a save may have finished while this was loading
    if (!have || new Date(have.updated_at) <= new Date(r.updated_at)) D.rows[r.day] = r;
  });
  D.loaded[sun] = true;
  renderGo();
  if (!D.day || weekOf(D.day) !== sun) return;
  renderWeek();
  // Never redraw a box that's being typed in.
  if (!$('v-daily').contains(document.activeElement) || !document.activeElement.matches('input')) fill();
}

/* ── The tab ────────────────────────────────────────────────── */
function inject() {
  const st = document.createElement('style');
  st.id = 'td-daily-css'; st.textContent = CSS;
  document.head.appendChild(st);

  const box = (id, unit, label) => '<div class="dl-f"><label for="' + id + '">' + label + '</label>' +
    '<div class="dl-box"><input id="' + id + '" type="text" inputmode="decimal" autocomplete="off" placeholder="–" maxlength="6">' +
    '<span>' + unit + '</span></div></div>';

  document.querySelector('#s-app .app-main').insertAdjacentHTML('beforeend',
    '<div id="v-daily" class="view">' +
      '<section class="hero"><div class="hero-photo" aria-hidden="true"></div><div class="hero-in">' +
        '<div class="day-hd"><div class="day-title" id="dl-title"></div>' +
          '<button type="button" class="btn-sm" id="dl-back" hidden>&#8592; Workout</button></div>' +
        '<div class="week-nav" id="dl-week"></div>' +
      '</div></section>' +
      '<div class="tb-col">' +
        '<div class="dl-card"><div class="dl-t">Sleep</div><div class="dl-h" id="dl-night"></div>' +
          '<div class="dl-row">' + box('dl-hr', 'hr', 'Hours') + box('dl-min', 'min', 'Minutes') + '</div>' +
          '<div class="dl-sub" id="dl-feel-q">How did your sleep feel?</div>' +
          '<div class="dl-h">Your own read, not what your watch or ring said.</div>' +
          '<div class="dl-feel" id="dl-feel" role="group" aria-labelledby="dl-feel-q">' +
            [1, 2, 3, 4, 5].map(n => '<button type="button" data-feel="' + n + '" aria-pressed="false">' + n + '</button>').join('') + '</div>' +
          '<div class="dl-ends"><span>Rough</span><span>Great</span></div></div>' +
        '<div class="dl-card weight"><div class="dl-t">Body weight</div><div class="dl-h">Optional. First thing in the morning is easiest to compare.</div>' +
          '<div class="dl-row">' + box('dl-weight_lb', 'lb', 'Weight') +
            '<div class="dl-unit" role="group" aria-label="Weight units"><button type="button" data-wu="lb">lb</button><button type="button" data-wu="kg">kg</button></div></div></div>' +
        '<div class="dl-card food"><div class="dl-t">Macros</div><div class="dl-h">Total for the day.</div>' +
          '<div class="dl-row">' + MACROS.map(m => box('dl-' + m[0], 'g', m[1])).join('') + '</div></div>' +
        '<div class="dl-foot" id="dl-foot"><b></b><span></span></div>' +
        '<div class="dl-st" id="dl-st" role="status"></div>' +
      '</div></div>');

  const tab = document.createElement('button');
  tab.className = 'tab'; tab.id = 'tab-daily'; tab.dataset.tab = 'daily'; tab.type = 'button'; tab.hidden = true;
  tab.innerHTML = MOON + '<span class="tab-lbl">Daily</span>';
  document.querySelector('#s-app .tabbar-in').insertBefore(tab, $('tab-train').nextSibling);
}

/* ── The button on each day in Train ────────────────────────── */
function summary(r) {
  const bits = [];
  if (r.sleep_min != null) bits.push(Math.floor(r.sleep_min / 60) + 'h' + (r.sleep_min % 60 ? ' ' + r.sleep_min % 60 + 'm' : '') + ' sleep');
  if (r.sleep_feel != null) bits.push('felt ' + r.sleep_feel + '/5');
  MACROS.forEach(m => { if (r[m[0]] != null) bits.push(r[m[0]] + m[1].charAt(0)); });
  if (r.weight_lb != null) bits.push('weight ✓');          // not the number: this shows on the workout page
  return bits.join(' · ');
}
function renderGo() {
  const host = $('d-content'), iso = S.selDate;
  if (!host) return;
  let b = $('dl-go');
  if (!on() || !iso || iso > isoToday()) { if (b) b.remove(); return; }
  if (!b) {
    b = document.createElement('button');
    b.type = 'button'; b.id = 'dl-go'; b.className = 'dl-go';
    b.innerHTML = MOON + '<span class="dl-go-t"></span><span class="dl-go-c" aria-hidden="true">&#8250;</span>';
    b.addEventListener('click', () => { D.goto = S.selDate; TD_TABS_GO('daily'); });
  }
  if (host.firstChild !== b) host.prepend(b);
  b.querySelector('.dl-go-t').textContent = summary(rowFor(iso)) || 'Log sleep, weight + macros';
}

function renderWeek() {
  renderGo();
  if (!D.day) return;
  const today = isoToday(), sun = weekOf(D.day);
  let h = '<button type="button" class="wn-arr" data-wk="-7" aria-label="Previous week">&#8592;</button><div class="wn-days">';
  for (let i = 0; i < 7; i++) {
    const iso = addDays(sun, i), d = new Date(iso + 'T12:00:00');
    h += '<button type="button" class="wn-day has-w' + (iso === D.day ? ' active' : '') + (iso === today ? ' is-today' : '') +
      '" data-day="' + iso + '"' + (iso > today ? ' disabled' : '') +
      ' aria-label="' + d.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' }) + (hasAny(rowFor(iso)) ? ', logged' : '') + '">' +
      '<span class="wn-d">' + ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'][i] + '</span><span class="wn-n">' + d.getDate() + '</span>' +
      '<span class="dl-dot' + (hasAny(rowFor(iso)) ? ' on' : '') + '"></span></button>';
  }
  h += '</div><button type="button" class="wn-arr" data-wk="7" aria-label="Next week"' + (addDays(sun, 7) > today ? ' disabled' : '') + '>&#8594;</button>';
  $('dl-week').innerHTML = h;
}

// The saved day → the boxes.
function fill() {
  const r = rowFor(D.day), d = new Date(D.day + 'T12:00:00');
  $('dl-title').textContent = d.toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' });
  $('dl-night').textContent = 'The night before: ' +
    new Date(addDays(D.day, -1) + 'T12:00:00').toLocaleDateString('en-US', { weekday: 'long' }) + ' night into ' +
    d.toLocaleDateString('en-US', { weekday: 'long' }) + '.';
  $('dl-hr').value  = r.sleep_min == null ? '' : Math.floor(r.sleep_min / 60);
  $('dl-min').value = r.sleep_min == null ? '' : r.sleep_min % 60;
  MACROS.forEach(m => { $('dl-' + m[0]).value = r[m[0]] == null ? '' : r[m[0]]; });
  showWeight(r.weight_lb);
  showFeel(r.sleep_feel);
  document.querySelectorAll('#v-daily .dl-box.bad').forEach(b => b.classList.remove('bad'));
}
function showFeel(n) {
  document.querySelectorAll('#dl-feel button').forEach(b => {
    const yes = +b.dataset.feel === n;
    b.classList.toggle('on', yes); b.setAttribute('aria-pressed', yes);
  });
}
const badBox = () => document.querySelector('#v-daily .dl-box.bad');

function openDay(iso) {
  if (D.day && D.day !== iso && Object.keys(pending()).length) save();
  D.day = iso; D.seen = isoToday();
  renderWeek(); fill();
  status(pending()[iso] ? 'Not saved yet. It’s kept on this phone and will try again.' : '', pending()[iso] ? 'err' : '');
  if (!D.loaded[weekOf(iso)]) loadWeek(weekOf(iso));
}

// Left open overnight? Then start on today, not where they were yesterday.
const newDay = () => !!D.seen && D.seen !== isoToday();

// A box → a number, null when empty, NaN when it isn't one.
function num(id) {
  const t = $(id).value.trim().replace(',', '.');
  return t === '' ? null : /^\d*\.?\d+$|^\d+\.$/.test(t) ? parseFloat(t) : NaN;
}
function mark(id, bad) { $(id).closest('.dl-box').classList.toggle('bad', bad); }
function complain(msg) { status(msg, 'err'); }

function readSleep() {
  const h = num('dl-hr'), m = num('dl-min');
  const badM = m != null && !(m < 60), total = Math.round((h || 0) * 60 + (m || 0));
  const badH = h != null && !(h <= 24 && total <= 1440);
  mark('dl-hr', badH); mark('dl-min', badM);
  if (badM) return complain('Minutes go from 0 to 59.');
  if (badH) return complain('Check the hours: a day only has 24.');
  change('sleep_min', h == null && m == null ? null : total);
}
function readMacro(f) {
  const v = num('dl-' + f), bad = v != null && !(v <= MACRO_MAX);
  mark('dl-' + f, bad);
  if (bad) return complain('Check that number: grams, up to ' + MACRO_MAX + '.');
  change(f, v == null ? null : Math.round(v));
}

/* Stored in lb to a tenth. That's finer than a tenth of a kg, so a weight
   typed in kg always reads back as the same number. */
const LB_PER_KG = 2.2046226218;
const tenth = n => Math.round(n * 10) / 10;
const unitKey = () => 'td_weight_unit_' + D.uid;
function unit() {
  let u = null;
  try { u = localStorage.getItem(unitKey()); } catch (e) {}
  return (u || (me() && me().weightUnit)) === 'kg' ? 'kg' : 'lb';
}
function showWeight(lb) {
  const u = unit();
  $('dl-weight_lb').value = lb == null ? '' : u === 'kg' ? tenth(lb / LB_PER_KG) : lb;
  $('dl-weight_lb').nextElementSibling.textContent = u;
  document.querySelectorAll('#v-daily [data-wu]').forEach(b => {
    b.classList.toggle('on', b.dataset.wu === u); b.setAttribute('aria-pressed', b.dataset.wu === u);
  });
}
// Their pick sticks: on this phone right away, and on their profile for other devices.
async function pickUnit(u) {
  if (u === unit()) return;
  me().weightUnit = u;
  try { localStorage.setItem(unitKey(), u); } catch (e) {}
  if ($('dl-weight_lb').closest('.dl-box').classList.contains('bad')) { mark('dl-weight_lb', false); status(''); }
  showWeight(rowFor(D.day).weight_lb);
  const { error } = await sb().from('profiles').update({ weight_unit: u }).eq('id', D.uid);
  if (error) console.warn('Weight unit kept on this phone only:', error.message);
}
function readWeight() {
  const t = num('dl-weight_lb'), v = t == null ? null : tenth(unit() === 'kg' ? t * LB_PER_KG : t);
  const bad = v != null && !(v >= 0.1 && v <= WEIGHT_MAX);
  mark('dl-weight_lb', bad);
  if (bad) return complain('Check that weight, in ' + unit() + '.');
  change('weight_lb', v);
}

function wire() {
  const view = $('v-daily');
  view.addEventListener('click', e => {
    if (e.target.closest('#dl-back')) { TD_TABS_GO('train'); return; }
    const wu = e.target.closest('[data-wu]');
    if (wu) { pickUnit(wu.dataset.wu); return; }
    const wk = e.target.closest('[data-wk]'), day = e.target.closest('[data-day]'), feel = e.target.closest('[data-feel]');
    if (wk) { const t = addDays(D.day, +wk.dataset.wk), today = isoToday(); openDay(t > today ? today : t); }
    else if (day) openDay(day.dataset.day);
    else if (feel) {
      const n = +feel.dataset.feel, next = rowFor(D.day).sleep_feel === n ? null : n;   // tap again to clear
      showFeel(next); change('sleep_feel', next);
    }
  });
  view.addEventListener('input', e => {
    const id = e.target.id;
    if (id === 'dl-hr' || id === 'dl-min') readSleep();
    else if (id === 'dl-weight_lb') readWeight();
    else if (id.indexOf('dl-') === 0) readMacro(id.slice(3));
  });
  view.addEventListener('focusin', e => { if (e.target.matches('input')) e.target.select(); });
  // "7.5" in the hours box becomes 7 and 30; grams round to whole numbers, weight to a tenth.
  view.addEventListener('focusout', e => {
    if (!e.target.matches('input') || e.target.closest('.dl-box').classList.contains('bad')) return;
    const r = rowFor(D.day), id = e.target.id;
    if (id === 'dl-hr' && /[.,]/.test(e.target.value) && r.sleep_min != null) {
      $('dl-hr').value = Math.floor(r.sleep_min / 60); $('dl-min').value = r.sleep_min % 60;
    } else if (id === 'dl-weight_lb') {
      if (/[.,]/.test(e.target.value)) showWeight(r.weight_lb);
    } else if (id !== 'dl-hr' && id !== 'dl-min' && /[.,]/.test(e.target.value) && r[id.slice(3)] != null) e.target.value = r[id.slice(3)];
  });
  view.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.matches('input')) e.target.blur(); });

  document.addEventListener('td:tabreselect', e => { if (e.detail === 'daily' && D.day) { $('dl-back').hidden = true; openDay(isoToday()); } });
  document.addEventListener('visibilitychange', () => {
    if (!D.uid) return;
    // Phones freeze the app the moment it's put away, so don't wait for the
    // timers: send now, and check again for anything left on the way back.
    if (document.visibilityState === 'hidden') { if (on()) save().then(toSheet); return; }
    refreshSwitch();
    if (on()) { save().then(toSheet); D.loaded = {}; if (showing()) { if (newDay() && $('dl-back').hidden) openDay(isoToday()); else loadWeek(weekOf(D.day)); } else if (S.selDate) loadWeek(weekOf(S.selDate)); }
  });
  window.addEventListener('online', () => { if (on()) save().then(toSheet); });
}

/* ── On or off for this athlete ─────────────────────────────── */
function syncTab() {
  const u = me(), uid = athlete() ? u.id : null;
  if (uid !== D.uid) {
    clearTimeout(D.timer); clearTimeout(D.sheetTimer);
    Object.assign(D, { uid, day: null, rows: {}, loaded: {}, mem: null, again: false, sheetAgain: false });
    if (on()) { save(); D.sheetTimer = setTimeout(toSheet, 4000); }    // anything left from last time
  }
  $('tab-daily').hidden = !on();
  renderGo();
  if (!on() && showing()) TD_TABS_GO('train');
}
const TD_TABS_GO = t => { if (window.TD_TABS && window.TD_TABS.go) window.TD_TABS.go(t); else navTo(t === 'daily' ? 'daily' : 'cal'); };

// The coach may flip the switch while the app is open.
async function refreshSwitch(force) {
  if (!athlete() || !sb() || (!force && Date.now() - D.checked < 60000)) return;
  D.checked = Date.now();
  const u = me();
  const { data, error } = await sb().from('profiles').select('daily_log').eq('id', u.id).single();
  if (error || me() !== u) return;
  const was = on();
  u.dailyLog = data.daily_log === true;
  syncTab();
  if (!was && on()) { save(); toSheet(); }
}

/* ── Hooks into the app ─────────────────────────────────────── */
function wrap(name, fn) {
  const orig = window[name];
  if (typeof orig !== 'function') { console.warn('td-daily.js: ' + name + ' not found'); return; }
  window[name] = function () { return fn.call(this, orig, arguments); };
}

function hook() {
  wrap('toAppUser', (orig, a) => Object.assign(orig.apply(null, a), { dailyLog: a[0].daily_log, weightUnit: a[0].weight_unit || '' }));
  wrap('showAthleteHeader', (orig, a) => { const r = orig.apply(null, a); syncTab(); return r; });
  wrap('applyRoute', (orig, a) => {
    if (a[0] !== 'daily') { $('v-daily').classList.remove('active'); return orig.apply(null, a); }
    if (!me())  { history.replaceState({ route: 'login' }, '', '#login'); showScreen('s-login'); return; }
    if (!athlete()) return orig.call(null, 'admin');
    if (!on()) { openBestDay(null); return; }
    showScreen('s-app');
    document.querySelectorAll('#s-app .view').forEach(v => v.classList.toggle('active', v.id === 'v-daily'));
    document.querySelectorAll('#s-app .tabbar .tab').forEach(t => t.classList.toggle('active', t.dataset.tab === 'daily'));
    // From a day in Train: that day. From the bottom bar: today.
    const from = D.goto; D.goto = null;
    $('dl-back').hidden = !from;
    openDay(from || isoToday());
    foot(''); save().then(toSheet);               // and send anything still waiting
  });
  wrap('renderDayContent', (orig, a) => {
    const r = orig.apply(null, a);
    renderGo();
    if (on() && S.selDate && !D.loaded[weekOf(S.selDate)]) loadWeek(weekOf(S.selDate));
    return r;
  });
  wrap('doLogout', async (orig, a) => {
    if (on() && Object.keys(pending()).length) await Promise.race([save(), new Promise(r => setTimeout(r, 2500))]);
    const r = await orig.apply(null, a);
    syncTab();
    return r;
  });
  if (BOOT_HASH === '#daily') S.pendingTab = 'daily';

  // Coach: the switch on Edit athlete.
  const adv = $('m-adv'), role = $('m-role');
  if (!adv || !role) { console.warn('td-daily.js: edit window not found'); return; }
  adv.insertAdjacentHTML('beforebegin',
    '<div class="setting-row" id="m-daily-row"><div><div class="setting-label">Daily log tab</div>' +
    '<div class="setting-desc" id="m-daily-desc"></div></div>' +
    '<label class="toggle"><input type="checkbox" id="m-daily" aria-label="Daily log tab"><span class="toggle-slider"></span></label></div>');
  const DESC = 'Lets this athlete log sleep, weight and macros each day.';
  const showRow = () => { $('m-daily-row').hidden = role.value !== 'athlete'; };
  role.addEventListener('change', showRow);

  wrap('openAddUser', (orig, a) => { const r = orig.apply(null, a); $('m-daily').checked = false; $('m-daily-desc').textContent = DESC; showRow(); return r; });
  wrap('openEditUser', (orig, a) => {
    const r = orig.apply(null, a), u = PROFILES.find(p => p.id === a[0]);
    $('m-daily').checked = !!(u && u.dailyLog);
    $('m-daily-desc').textContent = DESC;
    showRow();
    if (u && u.dailyLog) countDays(u);
    return r;
  });
  async function countDays(u) {
    const q = () => sb().from('td_daily_logs').select('day', { count: 'exact', head: true }).eq('athlete_id', u.id);
    const [all, wait] = await Promise.all([q(), q().is('synced_at', null)]);
    if (all.error || wait.error || !all.count || editingUserId !== u.id) return;
    $('m-daily-desc').textContent = DESC + ' ' + all.count + (all.count === 1 ? ' day' : ' days') + ' logged' +
      (wait.count ? ', ' + wait.count + ' not in the spreadsheet yet.' : ', all in the spreadsheet.');
  }

  wrap('saveUser', async (orig, a) => {
    const want = role.value === 'athlete' && $('m-daily').checked;
    const id = editingUserId, email = $('m-email').value.trim().toLowerCase();
    const r = await orig.apply(null, a);
    if ($('m-user').classList.contains('open')) return r;        // it didn't save; the window says why
    const u = PROFILES.find(p => id ? p.id === id : (p.email || '').toLowerCase() === email);
    if (!u || !!u.dailyLog === want) return r;
    const { error } = await sb().from('profiles').update({ daily_log: want }).eq('id', u.id);
    if (error) {
      showToast(/daily_log/.test(error.message) ? 'Run daily-log-setup.sql in Supabase first' : 'Daily log not changed: ' + error.message, 'err');
      return r;
    }
    u.dailyLog = want;
    showToast('Daily log ' + (want ? 'on' : 'off') + ' for ' + (u.name || 'athlete'), 'ok');
    return r;
  });
}

inject();
wire();
hook();
syncTab();

window.TD_DAILY = { state: () => D, save, toSheet };
})();
