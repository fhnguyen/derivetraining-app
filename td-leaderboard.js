/* ═══════════════════════════════════════════════════════════════
   TRAINDERIVE — Team leaderboards
   ───────────────────────────────────────────────────────────────
   An add-on, like td-chat.js. Load it AFTER td-chat.js, just above
   </body>:

       <script src="td-chat.js?v=3"></script>
       <script src="td-leaderboard.js?v=2"></script>

   Needs leaderboard-setup.sql run once in Supabase first.

   Coach
   • Teams tab: each team gets a 🏆 Leaderboard button.
   • In a team chat, a trophy bar sits under the chat's name. Tap it to
     post a workout, or to see the one that's up.
   • A workout has a title, the workout text, and how it's scored:
     for time (with an optional time cap), AMRAP rounds + reps, reps,
     load, distance, calories or any other number. Athletes can enter
     1–10 scores (5 rounds, or Snatch + Clean & Jerk), combined by
     adding, averaging, or taking the lowest or highest one.
   • Posting a workout pins it in that team's chat, unpins the last
     one, and (optionally) announces it in the chat, which also sends
     the usual notification.
   • The coach can edit, unpin or delete a workout, and add, edit or
     remove anyone's score.

   Athlete (team chat)
   • The trophy bar shows the pinned workout and where they stand.
   • Tap it: the workout, and everyone's scores, ranked. Rx scores rank
     above Modified ones on the one board. Fist bump anyone's score.
   • Log your score: boxes made for the kind of score (minutes and
     seconds, rounds + reps, a weight…), Rx or Modified, and a note for
     what was modified. Optionally posted to the team chat too.
   • Older workouts stay available from the picker at the top.

   Scores update live. Who can see and change what is enforced by the
   rules in leaderboard-setup.sql; this file only draws it.
   ═══════════════════════════════════════════════════════════════ */
(function () {
'use strict';
if (window.TD_LB) return;

/* ───────────────────────────────────────────────────────────────
   STYLES
   ─────────────────────────────────────────────────────────────── */
const CSS = `
/* Trophy bar under the chat's name */
.ch-th-hd { flex-wrap:wrap; }
.lb-bar {
  flex-basis:100%; width:100%; display:flex; align-items:center; gap:10px; margin-top:8px;
  text-align:left; font:inherit; color:inherit; cursor:pointer;
  background:var(--paper); border:1px solid var(--gold-bdr); border-left:4px solid var(--gold);
  border-radius:4px; padding:8px 10px 8px 12px; transition:border-color .15s, background .15s;
}
.lb-bar[hidden] { display:none; }
.lb-bar:hover { border-color:var(--gold); background:#FFFCF6; }
.lb-bar.empty { border-style:dashed; border-left-style:solid; }
.lb-bar-ic { font-size:18px; line-height:1; flex-shrink:0; }
.lb-bar-mid { flex:1; min-width:0; display:flex; flex-direction:column; gap:1px; }
.lb-bar-k { font-size:8.5px; font-weight:800; letter-spacing:1.8px; text-transform:uppercase; color:var(--gold-ink); }
.lb-bar-t { font-weight:700; font-size:14px; color:var(--ink); white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
.lb-bar-r { flex-shrink:0; font-size:11.5px; font-weight:700; color:var(--ink-2); white-space:nowrap; }
.lb-bar-r.cta {
  background:var(--blue); color:#fff; font-size:9.5px; font-weight:800; letter-spacing:1.4px; text-transform:uppercase;
  padding:7px 10px; border-radius:3px;
}
.lb-bar-ch { flex-shrink:0; color:var(--ink-3); font-size:18px; line-height:1; }

/* The leaderboard sheet */
#m-lb .modal { max-width:600px; }
.lb-kicker { font-size:9px; font-weight:800; letter-spacing:2px; text-transform:uppercase; color:var(--gold-ink); margin-bottom:5px; }
#m-lb .modal-title { overflow-wrap:anywhere; }
.lb-pick { margin-bottom:12px; }
.lb-pick select {
  width:100%; background:var(--paper); border:1px solid var(--line); border-radius:4px; padding:10px 12px;
  font-family:inherit; font-size:16px; color:var(--ink); outline:none; cursor:pointer;
}
.lb-pick select:focus { border-color:var(--blue); }
.lb-wod {
  background:var(--wash); border:1px solid var(--line); border-left:4px solid var(--blue); border-radius:0 4px 4px 0;
  padding:12px 14px; font-size:calc(14.5px * var(--read-scale, 1)); line-height:1.6; color:var(--ink-2);
  white-space:pre-wrap; overflow-wrap:anywhere;
}
.lb-wod a { color:var(--blue); font-weight:600; }
.lb-how { display:flex; flex-wrap:wrap; gap:6px; margin-top:10px; }
.lb-chip {
  font-size:9px; font-weight:800; letter-spacing:1.4px; text-transform:uppercase; color:var(--blue);
  background:var(--blue-soft); border:1px solid rgba(0,68,223,.2); border-radius:3px; padding:5px 8px;
}
.lb-chip.gold { color:var(--gold-ink); background:var(--gold-bg); border-color:var(--gold-bdr); }
.lb-chip.mute { color:var(--ink-3); background:var(--wash); border-color:var(--line); }
.lb-tools { display:flex; flex-wrap:wrap; gap:6px; margin-top:14px; padding-top:14px; border-top:1px solid var(--line); }
.lb-list-hd {
  display:flex; align-items:baseline; justify-content:space-between; gap:10px; margin:20px 0 8px;
  font-size:9px; font-weight:800; letter-spacing:2px; text-transform:uppercase; color:var(--ink-3);
}
.lb-list-hd strong { font-family:var(--display); font-size:22px; font-weight:400; letter-spacing:.5px; color:var(--ink); }
.lb-sep {
  display:flex; align-items:center; gap:10px; margin:14px 2px 8px;
  font-size:9px; font-weight:800; letter-spacing:2px; text-transform:uppercase; color:var(--gold-ink);
}
.lb-sep::after { content:''; flex:1; height:1px; background:var(--gold-bdr); }
.lb-row {
  display:flex; align-items:center; gap:12px; padding:11px 12px; margin-bottom:6px;
  background:var(--paper); border:1px solid var(--line); border-radius:4px;
}
.lb-row.mine { border-color:var(--blue); background:var(--blue-soft); }
.lb-rk {
  width:32px; height:32px; flex-shrink:0; display:grid; place-items:center; border-radius:3px; padding-top:2px;
  font-family:var(--display); font-size:20px; line-height:1; background:var(--wash); color:var(--ink-2);
}
.lb-rk.r1 { background:var(--gold); color:var(--ink); }
.lb-rk.r2 { background:#CDD3DE; color:var(--ink); }
.lb-rk.r3 { background:#E6B98E; color:var(--ink); }
.lb-mid { flex:1; min-width:0; }
.lb-name { display:flex; align-items:center; flex-wrap:wrap; gap:6px; font-weight:700; font-size:14.5px; color:var(--ink); }
.lb-tag { font-size:8px; font-weight:800; letter-spacing:1.3px; text-transform:uppercase; padding:3px 5px 2px; border-radius:2px; }
.lb-tag.rx { color:var(--blue); background:rgba(0,68,223,.1); }
.lb-tag.sc { color:var(--gold-ink); background:var(--gold-bg); }
.lb-note { font-size:12.5px; line-height:1.45; color:var(--ink-2); margin-top:3px; white-space:pre-wrap; overflow-wrap:anywhere; }
.lb-parts { font-size:11.5px; line-height:1.45; color:var(--ink-3); margin-top:3px; }
.lb-right { display:flex; flex-direction:column; align-items:flex-end; gap:6px; flex-shrink:0; max-width:46%; }
.lb-score { font-family:var(--display); font-size:25px; line-height:.95; color:var(--ink); text-align:right; overflow-wrap:anywhere; }
.lb-score.cap { font-family:var(--sans); font-size:12.5px; font-weight:800; line-height:1.3; color:var(--ink-2); }
.lb-acts { display:flex; align-items:center; gap:6px; }
.lb-bump {
  display:inline-flex; align-items:center; gap:4px; height:26px; padding:0 9px; cursor:pointer; font:inherit;
  font-size:12px; font-weight:700; color:var(--ink-3); background:var(--paper); border:1px solid var(--line); border-radius:13px;
  transition:border-color .15s, background .15s, color .15s;
}
.lb-bump:hover { border-color:var(--gold); }
.lb-bump.on { border-color:var(--gold); background:var(--gold-bg); color:var(--gold-ink); }
.lb-bump:disabled { cursor:default; opacity:.7; }
.lb-bump:disabled:hover { border-color:var(--line); }
.lb-bump.on:disabled:hover { border-color:var(--gold); }
.lb-link {
  background:none; border:0; padding:4px 0; cursor:pointer; font:inherit;
  font-size:9.5px; font-weight:800; letter-spacing:1.4px; text-transform:uppercase; color:var(--blue);
}
.lb-empty {
  text-align:center; padding:30px 16px; font-size:13.5px; line-height:1.6; color:var(--ink-3);
  background:var(--wash); border:1px dashed var(--line); border-radius:4px;
}
.lb-err { color:var(--magenta); }
#m-lb .modal-foot .btn-confirm { flex:1; padding:14px 16px; }
@media (min-width:641px) { #m-lb .modal-foot .btn-confirm { flex:0 0 auto; } }

/* Score form + workout editor */
.lb-mini { font-size:12.5px; line-height:1.5; color:var(--ink-3); margin:-4px 0 14px; }
.lb-mini strong { color:var(--ink); }
.lb-entry { margin-bottom:14px; }
.lb-entry > label:not(.lb-chk) {
  display:block; font-size:9px; font-weight:800; letter-spacing:2px; text-transform:uppercase; color:var(--ink-3); margin-bottom:6px;
}
.lb-in { display:flex; align-items:center; gap:8px; flex-wrap:wrap; }
.lb-in input {
  width:96px; background:var(--paper); border:1px solid var(--line); border-radius:4px; padding:11px 12px;
  font-family:inherit; font-size:18px; font-weight:600; color:var(--ink); outline:none; text-align:center;
  font-variant-numeric:tabular-nums;
}
.lb-in input.wide { width:150px; }
.lb-in input:focus { border-color:var(--blue); }
.lb-in input:disabled { background:var(--wash); color:var(--ink-3); }
.lb-in[hidden], .lb-chk[hidden] { display:none; }
.lb-in .lb-u { font-size:12px; font-weight:700; letter-spacing:1px; text-transform:uppercase; color:var(--ink-3); }
.lb-in .lb-colon { font-family:var(--display); font-size:26px; color:var(--ink-3); }
.lb-chk {
  display:flex; align-items:center; gap:10px; margin-top:10px; cursor:pointer;
  font-size:13.5px; font-weight:600; color:var(--ink-2);
}
.lb-chk input { width:18px; height:18px; accent-color:var(--blue); flex-shrink:0; }
.lb-seg { display:flex; border:1px solid var(--line); border-radius:3px; overflow:hidden; }
.lb-seg button {
  flex:1; padding:12px 0 10px; background:var(--paper); border:0; cursor:pointer;
  font-family:var(--display); font-size:21px; letter-spacing:1px; line-height:1; color:var(--ink-3);
  transition:background .15s, color .15s;
}
.lb-seg button + button { border-left:1px solid var(--line); }
.lb-seg button.on { background:var(--blue); color:#fff; }
.lb-seg button.on[data-scaled="1"] { background:var(--gold); color:var(--ink); }
.lb-row2 { display:grid; grid-template-columns:1fr 1fr; gap:12px; }
.lb-row2 .fld { margin-bottom:14px; }
.lb-lock {
  font-size:12.5px; line-height:1.5; color:var(--gold-ink); background:var(--gold-bg);
  border-left:3px solid var(--gold); border-radius:0 3px 3px 0; padding:9px 12px; margin-bottom:14px;
}
.lb-foot-left { margin-right:auto; }
.lb-del { color:var(--magenta) !important; }
.tmc-act [data-lb-team] { color:var(--gold-ink); }
.tmc-act [data-lb-team]:hover { background:var(--gold); border-color:var(--gold); color:var(--ink); }
@media (max-width:420px) { .lb-row2 { grid-template-columns:1fr; gap:0; } }
`;

/* ───────────────────────────────────────────────────────────────
   SMALL HELPERS
   ─────────────────────────────────────────────────────────────── */
const $ = (sel, root) => (root || document).querySelector(sel);
const sb = () => window.SB || null;
const me = () => (typeof S !== 'undefined' && S.user) ? S.user : null;
const isCoach = () => !!(me() && me().role === 'coach');
const toast = (m, t) => { if (typeof showToast === 'function') showToast(m, t); };
const chat = () => (window.TD_CHAT && window.TD_CHAT.state) ? window.TD_CHAT.state() : null;

function esc(s) {
  return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}
function linkify(escaped) {
  return escaped.replace(/\bhttps?:\/\/[^\s<]+/g, url => {
    const m = url.match(/^(.*?)([.,!?;:)\]]*)$/);
    return '<a href="' + m[1] + '" target="_blank" rel="noopener">' + m[1] + '</a>' + m[2];
  });
}
const shortDate = iso => new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
const pref = (k, d) => { try { const v = localStorage.getItem(k); return v == null ? d : v === '1'; } catch (e) { return d; } };
const setPref = (k, v) => { try { localStorage.setItem(k, v ? '1' : '0'); } catch (e) {} };
const SHARE_KEY = 'td_lb_share';

/* ───────────────────────────────────────────────────────────────
   SCORING
   ─────────────────────────────────────────────────────────────── */
const TYPES = {
  time:        { label: 'For time',              lower: true },
  rounds_reps: { label: 'AMRAP: rounds + reps',  lower: false },
  reps:        { label: 'Reps',                  lower: false, unit: 'reps' },
  load:        { label: 'Load (weight)',         lower: false, units: ['lb', 'kg'] },
  distance:    { label: 'Distance',              lower: false, units: ['m', 'km', 'mi'] },
  calories:    { label: 'Calories',              lower: false, unit: 'cal' },
  points:      { label: 'Points / other number', lower: false },
};
const COMBINE = {
  sum: { label: 'Add them up',      chip: 'Added up' },
  avg: { label: 'Average them',     chip: 'Averaged' },
  min: { label: 'Lowest one counts',  chip: 'Lowest counts' },
  max: { label: 'Highest one counts', chip: 'Highest counts' },
};

const num = x => String(Math.round(x * 100) / 100);
const unitOf = w => w.unit || TYPES[w.score_type].unit || '';
const withUnit = (w, v) => num(v) + (unitOf(w) ? ' ' + unitOf(w) : '');

// 462 → "7:42", 3725.5 → "1:02:05.5"
function fmtTime(sec) {
  const T = Math.round(sec * 10);
  const h = Math.floor(T / 36000), m = Math.floor((T % 36000) / 600), st = T % 600;
  const ss = String(Math.floor(st / 10)).padStart(2, '0') + (st % 10 ? '.' + (st % 10) : '');
  return h ? h + ':' + String(m).padStart(2, '0') + ':' + ss : m + ':' + ss;
}

function entryText(w, e) {
  if (!e) return '';
  if (w.score_type === 'time') return e.cap ? 'Capped, ' + e.reps + ' reps' : fmtTime(e.t);
  if (w.score_type === 'rounds_reps') return e.r + ' + ' + (e.p || 0);
  return withUnit(w, e.v);
}

// One number per entry, for adding up and ranking.
function entryVal(w, e) {
  if (w.score_type === 'time') return e.cap ? NaN : +e.t;
  if (w.score_type === 'rounds_reps') {
    const r = +e.r, p = +(e.p || 0);
    return w.reps_per_round ? r * w.reps_per_round + p : r * 1e5 + p;
  }
  return +e.v;
}

// A score's result: what it ranks by, and how it reads.
function result(w, sc) {
  const es = Array.isArray(sc.entries) ? sc.entries : [];
  if (w.score_type === 'time' && es.length === 1 && es[0] && es[0].cap) {
    return { capped: true, capReps: +es[0].reps || 0, value: 0, text: 'Capped · ' + (+es[0].reps || 0) + ' reps' };
  }
  const vals = es.map(e => entryVal(w, e));
  if (!vals.length || vals.some(v => !isFinite(v))) return { bad: true, value: 0, text: '—' };
  if (vals.length === 1) return { value: vals[0], text: entryText(w, es[0]) };

  const sum = vals.reduce((a, b) => a + b, 0);
  if (w.combine === 'min' || w.combine === 'max') {
    const v = w.combine === 'min' ? Math.min(...vals) : Math.max(...vals);
    return { value: v, text: entryText(w, es[vals.indexOf(v)]) };
  }
  const v = w.combine === 'avg' ? sum / vals.length : sum;
  if (w.score_type === 'time') return { value: v, text: fmtTime(v) };
  if (w.score_type === 'rounds_reps') {
    if (w.reps_per_round) {
      const R = Math.floor(v / w.reps_per_round + 1e-9);
      return { value: v, text: R + ' + ' + num(v - R * w.reps_per_round) };
    }
    const n = w.combine === 'avg' ? vals.length : 1;
    const R = es.reduce((a, e) => a + (+e.r), 0) / n, P = es.reduce((a, e) => a + (+(e.p || 0)), 0) / n;
    return { value: v, text: num(R) + ' + ' + num(P) };
  }
  return { value: v, text: withUnit(w, v) };
}

// Rx above Modified; finishers above capped; then by the workout's direction.
function cmp(w, a, b) {
  if (!!a.scaled !== !!b.scaled) return a.scaled ? 1 : -1;
  if (!!a.res.bad !== !!b.res.bad) return a.res.bad ? 1 : -1;
  if (!!a.res.capped !== !!b.res.capped) return a.res.capped ? 1 : -1;
  const d = a.res.capped ? b.res.capReps - a.res.capReps
          : (w.lower_better ? a.res.value - b.res.value : b.res.value - a.res.value);
  return Math.abs(d) < 1e-9 ? 0 : d;
}

function ranked(w) {
  const rows = (L.scores[w.id] || []).map(s => Object.assign({}, s, { res: result(w, s) }));
  rows.sort((a, b) => cmp(w, a, b) || (new Date(a.created_at) - new Date(b.created_at)));
  rows.forEach((r, i) => { r.rank = i && cmp(w, rows[i - 1], r) === 0 ? rows[i - 1].rank : i + 1; });
  return rows;
}

function howChips(w) {
  const t = TYPES[w.score_type] || TYPES.points;
  const c = [t.label + (w.unit && !t.unit ? ' (' + w.unit + ')' : '')];
  if (w.time_cap_secs) c.push('Cap ' + fmtTime(w.time_cap_secs));
  if (w.reps_per_round) c.push(w.reps_per_round + ' reps a round');
  if (w.score_count > 1) c.push(w.score_count + ' scores · ' + COMBINE[w.combine].chip);
  return c.map(x => '<span class="lb-chip">' + esc(x) + '</span>').join('') +
    '<span class="lb-chip gold">' + (w.lower_better ? 'Lowest wins' : 'Highest wins') + '</span>';
}

/* ───────────────────────────────────────────────────────────────
   STATE
   ─────────────────────────────────────────────────────────────── */
const L = {
  uid: null,
  channel: null,
  team: null,          // { id, name } — the team the bar and sheet are about
  loaded: false,
  err: null,
  workouts: [],        // this team's workouts, newest first
  viewId: null,        // the workout open in the sheet
  scores: {},          // workout id → score rows
  bumps: {},           // score id → { n, mine }
  timer: null,
  seq: 0,
};
const pinned = () => L.workouts.find(w => w.pinned) || null;
const viewed = () => L.workouts.find(w => w.id === L.viewId) || null;
const isOpen = id => { const m = document.getElementById(id); return !!(m && m.classList.contains('open')); };

/* ───────────────────────────────────────────────────────────────
   LOADING
   ─────────────────────────────────────────────────────────────── */
async function loadTeam() {
  const client = sb(), t = L.team;
  if (!client || !t) return;
  const seq = ++L.seq;
  const { data, error } = await client.from('td_lb_workouts').select('*')
    .eq('team_id', t.id).order('created_at', { ascending: false }).limit(60);
  if (seq !== L.seq) return;                        // a newer load started meanwhile
  if (error) {
    L.err = /td_lb|schema cache|relation|does not exist/i.test(error.message)
      ? 'Leaderboards aren’t set up yet. Run leaderboard-setup.sql in Supabase.'
      : 'Couldn’t load the leaderboard. ' + error.message;
    console.warn('Leaderboard:', error.message);
  } else {
    L.err = null;
    L.workouts = data || [];
    if (!viewed()) L.viewId = (pinned() || L.workouts[0] || {}).id || null;
    const ids = [...new Set([pinned() && pinned().id, L.viewId].filter(Boolean))];
    if (ids.length) {
      const sc = await client.from('td_lb_scores')
        .select('id,workout_id,athlete_id,athlete_name,entries,scaled,note,created_at,updated_at')
        .in('workout_id', ids);
      if (seq !== L.seq) return;
      if (!sc.error) {
        ids.forEach(id => { L.scores[id] = []; });
        (sc.data || []).forEach(s => (L.scores[s.workout_id] = L.scores[s.workout_id] || []).push(s));
        const sids = (sc.data || []).map(s => s.id);
        const bumps = {};
        if (sids.length) {
          const b = await client.from('td_lb_bumps').select('score_id,user_id').in('score_id', sids);
          if (seq !== L.seq) return;
          (b.data || []).forEach(x => {
            const o = bumps[x.score_id] = bumps[x.score_id] || { n: 0, mine: false };
            o.n++; if (x.user_id === L.uid) o.mine = true;
          });
        }
        sids.forEach(id => { L.bumps[id] = bumps[id] || { n: 0, mine: false }; });
      }
    }
  }
  L.loaded = true;
  renderBar();
  renderSheet();
}
function scheduleLoad(ms) {
  clearTimeout(L.timer);
  L.timer = setTimeout(loadTeam, ms == null ? 350 : ms);
}

function setTeam(team) {
  L.team = team;
  L.loaded = false; L.err = null;
  L.workouts = []; L.viewId = null; L.scores = {}; L.bumps = {};
  L.seq++;
  renderBar();
  if (team) loadTeam();
}

/* ───────────────────────────────────────────────────────────────
   THE TROPHY BAR (in a team chat)
   ─────────────────────────────────────────────────────────────── */
// The team chat open on screen right now, if any.
function threadTeam() {
  const st = chat(), o = st && st.open;
  return o && o.kind === 'team' && o.team_id ? { id: o.team_id, name: o.title } : null;
}

function ensureBar() {
  const st = chat(), v = st && st.view;
  const hd = v && v.wrap && $('.ch-th-hd', v.wrap);
  if (!hd) return null;
  let bar = $('.lb-bar', hd);
  if (!bar) {
    bar = document.createElement('button');
    bar.type = 'button';
    bar.className = 'lb-bar';
    bar.hidden = true;
    bar.addEventListener('click', onBar);
    hd.appendChild(bar);
  }
  return bar;
}

function renderBar() {
  const bar = ensureBar();
  if (!bar) return;
  const tt = threadTeam();
  if (!tt || !L.team || tt.id !== L.team.id || !L.loaded) { bar.hidden = true; return; }
  bar.classList.remove('empty');
  const w = pinned();

  if (L.err) {
    bar.hidden = !isCoach();
    bar.innerHTML = '<span class="lb-bar-ic">🏆</span><span class="lb-bar-mid"><span class="lb-bar-k">Leaderboard</span>' +
      '<span class="lb-bar-t lb-err">' + esc(L.err) + '</span></span>';
    return;
  }
  if (!w) {
    if (!isCoach()) { bar.hidden = true; return; }
    bar.hidden = false;
    bar.classList.add('empty');
    bar.innerHTML = '<span class="lb-bar-ic">🏆</span><span class="lb-bar-mid"><span class="lb-bar-k">Leaderboard</span>' +
      '<span class="lb-bar-t">Post a workout for this team</span></span><span class="lb-bar-r cta">+ New</span>';
    return;
  }
  const rows = ranked(w), mine = rows.find(r => r.athlete_id === L.uid);
  let right;
  if (mine) right = '<span class="lb-bar-r">You · #' + mine.rank + ' of ' + rows.length + '</span>';
  else if (!isCoach()) right = '<span class="lb-bar-r cta">Log score</span>';
  else right = '<span class="lb-bar-r">' + (rows.length ? rows.length + (rows.length === 1 ? ' score' : ' scores') : 'No scores yet') + '</span>';
  bar.hidden = false;
  bar.innerHTML = '<span class="lb-bar-ic">🏆</span><span class="lb-bar-mid"><span class="lb-bar-k">Leaderboard</span>' +
    '<span class="lb-bar-t">' + esc(w.title) + '</span></span>' + right + '<span class="lb-bar-ch">&#8250;</span>';
}

function onBar() {
  if (!pinned() && isCoach() && !L.err) { openWorkoutEditor(null); return; }
  L.viewId = (pinned() || {}).id || L.viewId;
  openSheet();
}

// Keep the bar in step with whichever conversation is open.
function sync() {
  checkUser();
  const tt = threadTeam();
  if (!tt) { renderBar(); return; }
  // Never switch teams under an open sheet or form.
  if (isOpen('m-lb') || isOpen('m-lb-score') || isOpen('m-lb-wo')) { renderBar(); return; }
  if (!L.team || L.team.id !== tt.id) setTeam(tt);
  else { L.team.name = tt.name; renderBar(); }
}

/* ───────────────────────────────────────────────────────────────
   THE LEADERBOARD SHEET
   ─────────────────────────────────────────────────────────────── */
function openSheet() {
  renderSheet(true);
  openModal('m-lb');
  const m = $('#m-lb .modal'); if (m) m.scrollTop = 0;
}
function closeSheet() {
  closeModal('m-lb');
  sync();
}

function renderSheet(force) {
  if (!force && !isOpen('m-lb')) return;
  const body = $('#lb-body'), foot = $('#lb-foot'), title = $('#lb-title'), kick = $('#lb-kicker');
  const teamName = L.team ? L.team.name : '';
  const coach = isCoach();

  if (!L.loaded) {
    kick.textContent = teamName + ' · Leaderboard';
    title.textContent = 'Leaderboard';
    body.innerHTML = '<div class="sbox"><div class="spinner"></div><p>Loading…</p></div>';
    foot.innerHTML = '';
    return;
  }
  if (L.err) {
    kick.textContent = teamName + ' · Leaderboard';
    title.textContent = 'Leaderboard';
    body.innerHTML = '<div class="lb-empty lb-err">' + esc(L.err) + '</div>';
    foot.innerHTML = '';
    return;
  }
  const w = viewed();
  if (!w) {
    kick.textContent = teamName + ' · Leaderboard';
    title.textContent = 'No workouts yet';
    body.innerHTML = '<div class="lb-empty">' + (coach
      ? 'Post a workout and it’s pinned at the top of the ' + esc(teamName) + ' chat for everyone to log a score.'
      : 'Your coach hasn’t posted a leaderboard workout yet.') + '</div>';
    foot.innerHTML = coach ? '<button class="btn-confirm" type="button" data-lb="new">+ New Workout</button>' : '';
    return;
  }

  kick.textContent = teamName + ' · ' + (w.pinned ? 'Pinned' : 'Posted') + ' ' + shortDate(w.created_at);
  title.textContent = w.title;

  let h = '';
  if (L.workouts.length > 1) {
    h += '<div class="lb-pick"><select data-lb-pick aria-label="Pick a workout">' + L.workouts.map(x =>
      '<option value="' + esc(x.id) + '"' + (x.id === w.id ? ' selected' : '') + '>' +
      esc(shortDate(x.created_at) + ' · ' + x.title + (x.pinned ? '  (pinned)' : '')) + '</option>').join('') +
      '</select></div>';
  }
  if (w.description) h += '<div class="lb-wod">' + linkify(esc(w.description)) + '</div>';
  h += '<div class="lb-how">' + howChips(w) + '</div>';

  if (coach) {
    h += '<div class="lb-tools">' +
      '<button class="btn-sm" type="button" data-lb="edit">Edit</button>' +
      '<button class="btn-sm" type="button" data-lb="pin">' + (w.pinned ? 'Unpin' : 'Pin to chat') + '</button>' +
      '<button class="btn-sm" type="button" data-lb="new">+ New Workout</button>' +
      '<button class="btn-sm danger" type="button" data-lb="del-wo">Delete</button>' +
      '</div>';
  }

  const rows = L.scores[w.id] ? ranked(w) : null;
  h += '<div class="lb-list-hd"><strong>Scores</strong><span>' +
    (rows ? rows.length + (rows.length === 1 ? ' athlete' : ' athletes') : '') + '</span></div>';

  if (!rows) {
    h += '<div class="sbox"><div class="spinner"></div></div>';
  } else if (!rows.length) {
    h += '<div class="lb-empty">No scores yet. ' + (coach ? 'They’ll show up here as athletes log them.' : 'Be the first!') + '</div>';
  } else {
    const anyRx = rows.some(r => !r.scaled);
    let shownSep = false;
    rows.forEach(r => {
      if (r.scaled && anyRx && !shownSep) { h += '<div class="lb-sep">Modified</div>'; shownSep = true; }
      h += rowHTML(w, r);
    });
  }
  body.innerHTML = h;

  const mine = rows && rows.find(r => r.athlete_id === L.uid);
  foot.innerHTML = coach
    ? '<button class="btn-confirm" type="button" data-lb="score">+ Add a Score</button>'
    : '<button class="btn-confirm" type="button" data-lb="score">' + (mine ? 'Edit Your Score' : 'Log Your Score') + '</button>';
}

function rowHTML(w, r) {
  const mine = r.athlete_id === L.uid;
  const b = L.bumps[r.id] || { n: 0, mine: false };
  const rk = r.rank <= 3 ? ' r' + r.rank : '';
  let parts = '';
  if ((r.entries || []).length > 1) {
    parts = r.entries.map((e, i) => {
      const lbl = (w.score_labels || [])[i];
      return (lbl ? esc(lbl) + ' ' : (i + 1) + ': ') + esc(entryText(w, e));
    }).join(' &nbsp;·&nbsp; ');
  }
  return '<div class="lb-row' + (mine ? ' mine' : '') + '">' +
    '<span class="lb-rk' + rk + '">' + r.rank + '</span>' +
    '<div class="lb-mid">' +
      '<div class="lb-name">' + esc(r.athlete_name || 'Athlete') + (mine ? ' <span style="font-weight:600;color:var(--ink-3)">(you)</span>' : '') +
        (r.scaled ? '<span class="lb-tag sc">Modified</span>' : '<span class="lb-tag rx">Rx</span>') + '</div>' +
      (r.note ? '<div class="lb-note">' + esc(r.note) + '</div>' : '') +
      (parts ? '<div class="lb-parts">' + parts + '</div>' : '') +
    '</div>' +
    '<div class="lb-right">' +
      '<div class="lb-score' + (r.res.capped ? ' cap' : '') + '">' + esc(r.res.text) + '</div>' +
      '<div class="lb-acts">' +
        ((mine || isCoach()) ? '<button class="lb-link" type="button" data-lb-edit="' + esc(r.athlete_id) + '">Edit</button>' : '') +
        '<button class="lb-bump' + (b.mine ? ' on' : '') + '" type="button" data-bump="' + r.id + '"' +
          (mine ? ' disabled title="Fist bumps from your team"' : ' title="Fist bump"') + '>🤜' +
          (b.n ? ' ' + b.n : '') + '</button>' +
      '</div>' +
    '</div>' +
  '</div>';
}

async function toggleBump(id) {
  const client = sb();
  if (!client || !L.uid) return;
  const b = L.bumps[id] = L.bumps[id] || { n: 0, mine: false };
  const was = b.mine;
  b.mine = !was; b.n += was ? -1 : 1;
  renderSheet();
  const { error } = was
    ? await client.from('td_lb_bumps').delete().eq('score_id', id).eq('user_id', L.uid)
    : await client.from('td_lb_bumps').insert({ score_id: id });
  if (error && !/duplicate/i.test(error.message)) {
    b.mine = was; b.n += was ? 1 : -1;
    renderSheet();
    toast('Couldn’t send that fist bump', 'err');
  }
}

async function togglePin() {
  const w = viewed();
  if (!w) return;
  const { error } = await sb().from('td_lb_workouts').update({ pinned: !w.pinned }).eq('id', w.id);
  if (error) { toast('Couldn’t change it: ' + error.message, 'err'); return; }
  toast(w.pinned ? 'Unpinned from the chat' : 'Pinned to the chat', 'ok');
  loadTeam();
}

let delArmed = null;
async function deleteWorkout(btn) {
  const w = viewed();
  if (!w) return;
  if (delArmed !== w.id) {
    delArmed = w.id;
    btn.textContent = 'Tap again to delete';
    setTimeout(() => { if (delArmed === w.id) { delArmed = null; renderSheet(); } }, 4000);
    return;
  }
  delArmed = null;
  const { error } = await sb().from('td_lb_workouts').delete().eq('id', w.id);
  if (error) { toast('Couldn’t delete: ' + error.message, 'err'); return; }
  L.viewId = null;
  toast('Workout deleted', 'ok');
  loadTeam();
}

/* ───────────────────────────────────────────────────────────────
   LOGGING A SCORE
   ─────────────────────────────────────────────────────────────── */
const SF = { w: null, athleteId: null, existing: null, scaled: false, members: [] };

async function openScoreForm(athleteId) {
  const w = viewed();
  if (!w) return;
  SF.w = w;
  SF.athleteId = athleteId || (isCoach() ? null : L.uid);
  SF.members = [];
  $('#m-lb-score-err').textContent = '';
  if (isCoach()) {
    const { data } = await sb().from('td_team_members').select('athlete_id').eq('team_id', w.team_id);
    const byId = {};
    (window.PROFILES || []).forEach(p => { byId[p.id] = p.name; });
    (L.scores[w.id] || []).forEach(s => { if (!byId[s.athlete_id]) byId[s.athlete_id] = s.athlete_name; });
    SF.members = (data || []).map(m => ({ id: m.athlete_id, name: byId[m.athlete_id] || 'Athlete' }))
      .sort((a, b) => a.name.localeCompare(b.name));
    SF.members.push({ id: L.uid, name: (me().name || 'Coach') + ' (you)' });
  }
  fillScoreForm();
  openModal('m-lb-score');
  setTimeout(() => {
    const first = $('#m-lb-score .lb-in input:not(:disabled)');
    if (first && !matchMedia('(pointer: coarse)').matches) first.focus();
  }, 60);
}

function fillScoreForm() {
  const w = SF.w;
  SF.existing = SF.athleteId ? (L.scores[w.id] || []).find(s => s.athlete_id === SF.athleteId) || null : null;
  const ex = SF.existing;
  SF.scaled = ex ? !!ex.scaled : false;
  const coach = isCoach();
  const who = coach && SF.athleteId && SF.athleteId !== L.uid
    ? (SF.members.find(m => m.id === SF.athleteId) || {}).name || 'Athlete' : null;
  $('#m-lb-score-title').textContent = who ? 'Score: ' + who.split(' ')[0] : (ex ? 'Your Score' : 'Log Your Score');

  let h = '';
  if (coach) {
    h += '<div class="fld"><label>Athlete</label><select id="lb-sf-who">' +
      '<option value="">Pick an athlete…</option>' +
      SF.members.map(m => {
        const has = (L.scores[w.id] || []).some(s => s.athlete_id === m.id);
        return '<option value="' + esc(m.id) + '"' + (m.id === SF.athleteId ? ' selected' : '') + '>' +
          esc(m.name + (has ? '  · has a score' : '')) + '</option>';
      }).join('') + '</select></div>';
  }
  h += '<div class="lb-mini"><strong>' + esc(w.title) + '</strong> · ' +
    esc((TYPES[w.score_type] || TYPES.points).label) +
    (w.score_count > 1 ? ' · ' + w.score_count + ' scores, ' + COMBINE[w.combine].chip.toLowerCase() : '') +
    ' · ' + (w.lower_better ? 'lowest wins' : 'highest wins') + '</div>';

  const es = ex ? ex.entries || [] : [];
  for (let i = 0; i < w.score_count; i++) h += entryHTML(w, i, es[i]);

  h += '<div class="fld"><label>Rx or modified?</label><div class="lb-seg">' +
    '<button type="button" data-scaled="0"' + (SF.scaled ? '' : ' class="on"') + '>Rx</button>' +
    '<button type="button" data-scaled="1"' + (SF.scaled ? ' class="on"' : '') + '>Modified</button></div></div>';
  h += '<div class="fld"><label>Note <span style="font-weight:400;opacity:.6">(optional)</span></label>' +
    '<textarea id="lb-sf-note" maxlength="500" rows="2" placeholder="' +
    (SF.scaled ? 'What did you modify? Weight, reps, movement subs…' : 'How it went, splits, anything to add') + '">' +
    esc(ex ? ex.note : '') + '</textarea></div>';
  if (!ex && (!coach || SF.athleteId === L.uid)) {
    h += '<label class="lb-chk" style="margin:-4px 0 8px"><input type="checkbox" id="lb-sf-share"' +
      (pref(SHARE_KEY, true) ? ' checked' : '') + '> Post my score in the team chat too</label>';
  }
  $('#m-lb-score-body').innerHTML = h;

  const capBox = $('#lb-sf-cap');
  if (capBox) capBox.dispatchEvent(new Event('change', { bubbles: true }));

  $('#m-lb-score-foot').innerHTML =
    (ex ? '<button class="btn-cancel lb-del lb-foot-left" type="button" id="lb-sf-del">Delete score</button>' : '') +
    '<button class="btn-cancel" type="button" data-close="m-lb-score">Cancel</button>' +
    '<button class="btn-confirm" type="button" id="lb-sf-save">' + (ex ? 'Save' : 'Post Score') + '</button>';
}

function entryHTML(w, i, e) {
  const lbl = (w.score_labels || [])[i] || (w.score_count > 1 ? 'Score ' + (i + 1) : 'Your score');
  const v = x => x == null || x === '' ? '' : esc(x);
  let h = '<div class="lb-entry" data-i="' + i + '"><label>' + esc(lbl) + '</label><div class="lb-in">';
  if (w.score_type === 'time') {
    const t = e && !e.cap ? +e.t : null;
    const m = t != null ? Math.floor(t / 60) : '', s = t != null ? num(t - Math.floor(t / 60) * 60) : '';
    h += '<input data-k="m" inputmode="numeric" placeholder="min" value="' + v(m) + '" aria-label="Minutes">' +
         '<span class="lb-colon">:</span>' +
         '<input data-k="s" inputmode="decimal" placeholder="sec" value="' + v(s) + '" aria-label="Seconds">';
    h += '</div>';
    if (w.time_cap_secs && w.score_count === 1) {
      h += '<label class="lb-chk"><input type="checkbox" id="lb-sf-cap"' + (e && e.cap ? ' checked' : '') + '> ' +
        'Hit the ' + fmtTime(w.time_cap_secs) + ' time cap</label>' +
        '<div class="lb-in" id="lb-sf-capreps" style="margin-top:8px" hidden>' +
        '<input data-k="reps" class="wide" inputmode="numeric" placeholder="reps done" value="' + v(e && e.cap ? e.reps : '') + '" aria-label="Reps done at the cap">' +
        '<span class="lb-u">reps</span></div>';
    }
    return h + '</div>';
  }
  if (w.score_type === 'rounds_reps') {
    h += '<input data-k="r" inputmode="numeric" placeholder="rounds" value="' + v(e ? e.r : '') + '" aria-label="Rounds">' +
         '<span class="lb-u">rounds +</span>' +
         '<input data-k="p" inputmode="numeric" placeholder="reps" value="' + v(e ? e.p : '') + '" aria-label="Extra reps">' +
         '<span class="lb-u">reps</span>';
    return h + '</div></div>';
  }
  h += '<input data-k="v" class="wide" inputmode="decimal" placeholder="0" value="' + v(e ? e.v : '') + '" aria-label="' + esc(lbl) + '">' +
       (unitOf(w) ? '<span class="lb-u">' + esc(unitOf(w)) + '</span>' : '');
  return h + '</div></div>';
}

// The boxes → entries, or a message saying what's missing.
function readEntries(w) {
  const out = [];
  const n = s => { s = String(s || '').trim().replace(',', '.'); return s === '' ? null : Number(s); };
  for (let i = 0; i < w.score_count; i++) {
    const box = $('#m-lb-score .lb-entry[data-i="' + i + '"]');
    const get = k => { const el = box.querySelector('[data-k="' + k + '"]'); return el ? el.value : ''; };
    const name = w.score_count > 1 ? ((w.score_labels || [])[i] || 'score ' + (i + 1)) : 'your score';
    if (w.score_type === 'time') {
      const cap = $('#lb-sf-cap');
      if (cap && cap.checked) {
        const reps = n(get('reps'));
        if (reps == null || !Number.isInteger(reps) || reps < 0) return { err: 'Enter how many reps you got done at the cap.' };
        out.push({ cap: true, reps });
        continue;
      }
      const m = n(get('m')), s = n(get('s'));
      if (m == null && s == null) return { err: 'Enter a time for ' + name + '.' };
      if ((m != null && (!Number.isInteger(m) || m < 0)) || (s != null && (isNaN(s) || s < 0 || s >= 60))) {
        return { err: 'Check the time for ' + name + ': whole minutes, and seconds under 60.' };
      }
      const t = Math.round(((m || 0) * 60 + (s || 0)) * 10) / 10;
      if (!(t > 0)) return { err: 'Enter a time for ' + name + '.' };
      if (w.time_cap_secs && w.score_count === 1 && t > w.time_cap_secs) {
        return { err: 'That’s over the ' + fmtTime(w.time_cap_secs) + ' cap. Tick “Hit the time cap” and enter your reps.' };
      }
      out.push({ t });
    } else if (w.score_type === 'rounds_reps') {
      const r = n(get('r')), p = n(get('p'));
      if (r == null && p == null) return { err: 'Enter rounds and reps for ' + name + '.' };
      if ((r != null && (!Number.isInteger(r) || r < 0)) || (p != null && (!Number.isInteger(p) || p < 0))) {
        return { err: 'Rounds and reps are whole numbers.' };
      }
      if (w.reps_per_round && (p || 0) >= w.reps_per_round) {
        return { err: 'A round is ' + w.reps_per_round + ' reps, so extra reps must be fewer than that.' };
      }
      if (!w.reps_per_round && (p || 0) >= 1000) return { err: 'Extra reps must be fewer than a full round.' };
      out.push({ r: r || 0, p: p || 0 });
    } else {
      const x = n(get('v'));
      if (x == null || isNaN(x) || x < 0) return { err: 'Enter a number for ' + name + '.' };
      out.push({ v: x });
    }
  }
  return { entries: out };
}

async function saveScore() {
  const w = SF.w, err = $('#m-lb-score-err'), client = sb();
  err.textContent = '';
  if (!w || !client) return;
  if (isCoach() && !SF.athleteId) { err.textContent = 'Pick the athlete this score is for.'; return; }
  const r = readEntries(w);
  if (r.err) { err.textContent = r.err; return; }
  const note = ($('#lb-sf-note').value || '').trim();
  const share = $('#lb-sf-share');
  if (share) setPref(SHARE_KEY, share.checked);

  const btn = $('#lb-sf-save');
  btn.disabled = true; btn.textContent = 'Saving…';
  const row = { entries: r.entries, scaled: SF.scaled, note };
  let res;
  if (SF.existing) {
    res = await client.from('td_lb_scores').update(row).eq('id', SF.existing.id).select().single();
  } else {
    row.workout_id = w.id;
    if (isCoach()) row.athlete_id = SF.athleteId;
    res = await client.from('td_lb_scores').insert(row).select().single();
  }
  btn.disabled = false; btn.textContent = SF.existing ? 'Save' : 'Post Score';
  if (res.error) {
    err.textContent = /duplicate/i.test(res.error.message) ? 'There’s already a score for this athlete. Edit that one instead.'
      : res.error.message;
    return;
  }

  // Show it straight away, ahead of the live update.
  const list = L.scores[w.id] = (L.scores[w.id] || []).filter(s => s.id !== res.data.id);
  list.push(res.data);

  if (share && share.checked) {
    const txt = result(w, res.data).text;
    const body = '🏆 ' + w.title + ': ' + txt + (SF.scaled ? ' (Modified)' : ' (Rx)') + (note ? '\n' + note : '');
    client.from('td_messages').insert({ team_id: w.team_id, body: body.slice(0, 4000) })
      .then(({ error }) => { if (error) console.warn('Leaderboard: chat post failed —', error.message); });
  }

  closeModal('m-lb-score');
  toast(SF.existing ? 'Score updated' : 'Score posted', 'ok');
  renderSheet(); renderBar();
  scheduleLoad(0);
}

let delScoreArmed = false;
async function deleteScore(btn) {
  if (!SF.existing) return;
  if (!delScoreArmed) {
    delScoreArmed = true; btn.textContent = 'Tap again to delete';
    setTimeout(() => { delScoreArmed = false; if (btn.isConnected) btn.textContent = 'Delete score'; }, 4000);
    return;
  }
  delScoreArmed = false;
  const id = SF.existing.id, w = SF.w;
  const { error } = await sb().from('td_lb_scores').delete().eq('id', id);
  if (error) { toast('Couldn’t delete: ' + error.message, 'err'); return; }
  L.scores[w.id] = (L.scores[w.id] || []).filter(s => s.id !== id);
  closeModal('m-lb-score');
  toast('Score deleted', 'ok');
  renderSheet(); renderBar();
  scheduleLoad(0);
}

/* ───────────────────────────────────────────────────────────────
   POSTING A WORKOUT (coach)
   ─────────────────────────────────────────────────────────────── */
const WF = { id: null, locked: false, dirWasSet: false };

function openWorkoutEditor(id) {
  if (!L.team) return;
  const w = id ? L.workouts.find(x => x.id === id) : null;
  WF.id = w ? w.id : null;
  WF.locked = !!(w && (L.scores[w.id] || []).length);
  WF.dirWasSet = !!w;
  $('#m-lb-wo-title').textContent = w ? 'Edit Workout' : 'New Workout';
  $('#m-lb-wo-err').textContent = '';
  const f = id => document.getElementById(id);
  f('lb-wo-team').textContent = L.team.name;
  f('lb-wo-name').value = w ? w.title : '';
  f('lb-wo-desc').value = w ? w.description : '';
  f('lb-wo-type').value = w ? w.score_type : 'time';
  f('lb-wo-count').value = String(w ? w.score_count : 1);
  f('lb-wo-labels').value = w ? (w.score_labels || []).join(', ') : '';
  f('lb-wo-combine').value = w ? w.combine : 'sum';
  f('lb-wo-dir').value = w ? (w.lower_better ? 'low' : 'high') : 'low';
  const cap = w && w.time_cap_secs;
  f('lb-wo-capm').value = cap ? Math.floor(cap / 60) : '';
  f('lb-wo-caps').value = cap ? cap % 60 : '';
  f('lb-wo-rpr').value = w && w.reps_per_round ? w.reps_per_round : '';
  f('lb-wo-announce').checked = true;
  f('lb-wo-announce-row').hidden = !!w;
  f('lb-wo-lock').hidden = !WF.locked;
  ['lb-wo-type', 'lb-wo-count', 'lb-wo-combine', 'lb-wo-unit', 'lb-wo-capm', 'lb-wo-caps', 'lb-wo-rpr']
    .forEach(k => { f(k).disabled = WF.locked; });
  fillUnits(w ? w.unit : null);
  woShow();
  f('lb-wo-save').textContent = w ? 'Save' : 'Post Workout';
  openModal('m-lb-wo');
  if (!w) setTimeout(() => f('lb-wo-name').focus(), 60);
}

function fillUnits(keep) {
  const type = $('#lb-wo-type').value, t = TYPES[type];
  const sel = $('#lb-wo-unit');
  const units = t.units || [];
  sel.innerHTML = units.map(u => '<option value="' + u + '">' + u + '</option>').join('');
  if (keep && units.includes(keep)) sel.value = keep;
}

// Show only the fields that apply to the chosen scoring.
function woShow() {
  const type = $('#lb-wo-type').value, count = +$('#lb-wo-count').value;
  const t = TYPES[type];
  $('#lb-wo-unit-fld').hidden = !(t.units && t.units.length);
  $('#lb-wo-cap-fld').hidden = !(type === 'time' && count === 1);
  $('#lb-wo-rpr-fld').hidden = type !== 'rounds_reps';
  $('#lb-wo-multi').hidden = count < 2;
  const lbls = $('#lb-wo-labels');
  lbls.placeholder = type === 'load' ? 'e.g. Snatch, Clean & Jerk' : 'e.g. Round 1, Round 2, Round 3';
}

async function saveWorkout() {
  const err = $('#m-lb-wo-err'), client = sb();
  err.textContent = '';
  if (!client || !L.team) return;
  const g = id => document.getElementById(id).value.trim();
  const title = g('lb-wo-name');
  if (!title) { err.textContent = 'Give the workout a name.'; return; }
  const type = g('lb-wo-type'), count = +g('lb-wo-count');
  const row = {
    title,
    description: document.getElementById('lb-wo-desc').value.trim(),
    score_type: type,
    unit: TYPES[type].units ? g('lb-wo-unit') : '',
    score_count: count,
    score_labels: count > 1 ? g('lb-wo-labels').split(',').map(s => s.trim()).filter(Boolean).slice(0, count) : [],
    combine: count > 1 ? g('lb-wo-combine') : 'sum',
    lower_better: g('lb-wo-dir') === 'low',
    time_cap_secs: null,
    reps_per_round: null,
  };
  if (type === 'time' && count === 1 && (g('lb-wo-capm') || g('lb-wo-caps'))) {
    const m = Number(g('lb-wo-capm') || 0), s = Number(g('lb-wo-caps') || 0);
    if (!Number.isInteger(m) || m < 0 || !Number.isInteger(s) || s < 0 || s > 59 || m * 60 + s < 1) {
      err.textContent = 'Check the time cap: whole minutes and seconds.'; return;
    }
    row.time_cap_secs = m * 60 + s;
  }
  if (type === 'rounds_reps' && g('lb-wo-rpr')) {
    const r = Number(g('lb-wo-rpr'));
    if (!Number.isInteger(r) || r < 1 || r > 999) { err.textContent = 'Reps per round is a whole number, 1 to 999.'; return; }
    row.reps_per_round = r;
  }

  const btn = $('#lb-wo-save');
  btn.disabled = true; btn.textContent = 'Saving…';
  let res;
  if (WF.id) {
    const upd = Object.assign({}, row);
    if (WF.locked) ['score_type', 'unit', 'score_count', 'combine', 'time_cap_secs', 'reps_per_round'].forEach(k => delete upd[k]);
    res = await client.from('td_lb_workouts').update(upd).eq('id', WF.id).select().single();
  } else {
    row.team_id = L.team.id;
    row.pinned = true;
    res = await client.from('td_lb_workouts').insert(row).select().single();
  }
  btn.disabled = false; btn.textContent = WF.id ? 'Save' : 'Post Workout';
  if (res.error) { err.textContent = res.error.message; return; }

  if (!WF.id && document.getElementById('lb-wo-announce').checked) {
    const body = '🏆 New leaderboard workout: ' + title +
      '\nTap the trophy bar at the top of this chat to see it and log your score.';
    const { error } = await client.from('td_messages').insert({ team_id: L.team.id, body });
    if (error) console.warn('Leaderboard: announcement failed —', error.message);
  }

  closeModal('m-lb-wo');
  toast(WF.id ? 'Workout updated' : 'Workout posted and pinned', 'ok');
  L.viewId = res.data.id;
  if (!WF.id) L.scores[res.data.id] = [];
  await loadTeam();
  if (!isOpen('m-lb')) openSheet();
}

/* ───────────────────────────────────────────────────────────────
   MARKUP
   ─────────────────────────────────────────────────────────────── */
function inject() {
  const st = document.createElement('style');
  st.id = 'td-lb-css';
  st.textContent = CSS;
  document.head.appendChild(st);

  const typeOpts = Object.keys(TYPES).map(k => '<option value="' + k + '">' + TYPES[k].label + '</option>').join('');
  const countOpts = Array.from({ length: 10 }, (_, i) => '<option value="' + (i + 1) + '">' + (i + 1) + '</option>').join('');
  const combOpts = Object.keys(COMBINE).map(k => '<option value="' + k + '">' + COMBINE[k].label + '</option>').join('');

  document.body.insertAdjacentHTML('beforeend',
    // The leaderboard
    '<div class="modal-bg" id="m-lb"><div class="modal">' +
      '<div class="modal-hd"><div style="min-width:0"><div class="lb-kicker" id="lb-kicker"></div>' +
        '<div class="modal-title" id="lb-title">Leaderboard</div></div>' +
        '<button class="modal-close" type="button" data-close="m-lb">&#10005;</button></div>' +
      '<div class="modal-body" id="lb-body"></div>' +
      '<div class="modal-foot" id="lb-foot"></div>' +
    '</div></div>' +

    // Logging a score
    '<div class="modal-bg" id="m-lb-score"><div class="modal" style="max-width:480px">' +
      '<div class="modal-hd"><div class="modal-title" id="m-lb-score-title">Log Your Score</div>' +
        '<button class="modal-close" type="button" data-close="m-lb-score">&#10005;</button></div>' +
      '<div class="modal-body"><div class="form-err" id="m-lb-score-err"></div><div id="m-lb-score-body"></div></div>' +
      '<div class="modal-foot" id="m-lb-score-foot"></div>' +
    '</div></div>' +

    // Posting a workout
    '<div class="modal-bg" id="m-lb-wo"><div class="modal">' +
      '<div class="modal-hd"><div style="min-width:0"><div class="lb-kicker" id="lb-wo-team"></div>' +
        '<div class="modal-title" id="m-lb-wo-title">New Workout</div></div>' +
        '<button class="modal-close" type="button" data-close="m-lb-wo">&#10005;</button></div>' +
      '<div class="modal-body">' +
        '<div class="form-err" id="m-lb-wo-err"></div>' +
        '<div class="lb-lock" id="lb-wo-lock" hidden>Scores are in, so how it’s scored is locked. ' +
          'You can still change the name, the workout text and who wins.</div>' +
        '<div class="fld"><label>Name</label><input type="text" id="lb-wo-name" maxlength="80" placeholder="Week 49: Fran"></div>' +
        '<div class="fld"><label>Workout</label><textarea id="lb-wo-desc" rows="5" maxlength="4000" ' +
          'placeholder="21-15-9&#10;Thrusters (95/65)&#10;Pull-ups"></textarea></div>' +
        '<div class="lb-row2">' +
          '<div class="fld"><label>Scored by</label><select id="lb-wo-type">' + typeOpts + '</select></div>' +
          '<div class="fld" id="lb-wo-unit-fld"><label>Unit</label><select id="lb-wo-unit"></select></div>' +
        '</div>' +
        '<div class="fld" id="lb-wo-cap-fld"><label>Time cap <span style="font-weight:400;opacity:.6">(optional)</span></label>' +
          '<div class="lb-in"><input id="lb-wo-capm" inputmode="numeric" placeholder="min"><span class="lb-colon">:</span>' +
          '<input id="lb-wo-caps" inputmode="numeric" placeholder="sec"></div>' +
          '<div class="form-hint">Athletes who hit the cap enter their reps instead and rank after everyone who finished.</div></div>' +
        '<div class="fld" id="lb-wo-rpr-fld"><label>Reps in one round <span style="font-weight:400;opacity:.6">(optional)</span></label>' +
          '<div class="lb-in"><input id="lb-wo-rpr" class="wide" inputmode="numeric" placeholder="e.g. 30"></div>' +
          '<div class="form-hint">Lets several AMRAP scores be added or averaged as total reps.</div></div>' +
        '<div class="lb-row2">' +
          '<div class="fld"><label>Scores per athlete</label><select id="lb-wo-count">' + countOpts + '</select></div>' +
          '<div class="fld"><label>Who wins</label><select id="lb-wo-dir">' +
            '<option value="low">Lowest score wins</option><option value="high">Highest score wins</option></select></div>' +
        '</div>' +
        '<div id="lb-wo-multi">' +
          '<div class="fld"><label>Combine the scores by</label><select id="lb-wo-combine">' + combOpts + '</select></div>' +
          '<div class="fld"><label>Name each score <span style="font-weight:400;opacity:.6">(optional, comma separated)</span></label>' +
            '<input type="text" id="lb-wo-labels" maxlength="300"></div>' +
        '</div>' +
        '<label class="lb-chk" id="lb-wo-announce-row" style="margin-bottom:10px"><input type="checkbox" id="lb-wo-announce" checked> ' +
          'Announce it in the team chat (sends the usual notification)</label>' +
      '</div>' +
      '<div class="modal-foot"><button class="btn-cancel" type="button" data-close="m-lb-wo">Cancel</button>' +
        '<button class="btn-confirm" type="button" id="lb-wo-save">Post Workout</button></div>' +
    '</div></div>');
}

function wire() {
  // Closing: ✕, Cancel, or a tap outside.
  ['m-lb', 'm-lb-score', 'm-lb-wo'].forEach(id => {
    const bg = document.getElementById(id);
    bg.addEventListener('click', e => {
      const x = e.target.closest('[data-close]');
      if (e.target === bg || x) {
        if (id === 'm-lb') closeSheet(); else { closeModal(id); if (!isOpen('m-lb')) sync(); }
      }
    });
  });

  // The leaderboard sheet
  const sheet = document.getElementById('m-lb');
  sheet.addEventListener('click', e => {
    const bump = e.target.closest('[data-bump]');
    if (bump && !bump.disabled) { toggleBump(+bump.dataset.bump); return; }
    const ed = e.target.closest('[data-lb-edit]');
    if (ed) { openScoreForm(ed.dataset.lbEdit); return; }
    const a = e.target.closest('[data-lb]');
    if (!a) return;
    const act = a.dataset.lb;
    if (act === 'score') openScoreForm(isCoach() ? null : L.uid);
    else if (act === 'new') openWorkoutEditor(null);
    else if (act === 'edit') openWorkoutEditor(L.viewId);
    else if (act === 'pin') togglePin();
    else if (act === 'del-wo') deleteWorkout(a);
  });
  sheet.addEventListener('change', e => {
    if (!e.target.matches('[data-lb-pick]')) return;
    L.viewId = e.target.value;
    renderSheet();
    if (!L.scores[L.viewId]) loadTeam();
  });

  // The score form
  const sf = document.getElementById('m-lb-score');
  sf.addEventListener('click', e => {
    const seg = e.target.closest('[data-scaled]');
    if (seg) {
      SF.scaled = seg.dataset.scaled === '1';
      sf.querySelectorAll('[data-scaled]').forEach(b => b.classList.toggle('on', b === seg));
      const note = $('#lb-sf-note');
      if (note) note.placeholder = SF.scaled ? 'What did you modify? Weight, reps, movement subs…' : 'How it went, splits, anything to add';
      if (SF.scaled && note && !note.value) note.focus();
      return;
    }
    if (e.target.id === 'lb-sf-save') saveScore();
    else if (e.target.id === 'lb-sf-del') deleteScore(e.target);
  });
  sf.addEventListener('change', e => {
    if (e.target.id === 'lb-sf-who') { SF.athleteId = e.target.value || null; fillScoreForm(); return; }
    if (e.target.id === 'lb-sf-cap') {
      const on = e.target.checked;
      const reps = $('#lb-sf-capreps');
      if (reps) reps.hidden = !on;
      sf.querySelectorAll('.lb-entry[data-i="0"] [data-k="m"], .lb-entry[data-i="0"] [data-k="s"]').forEach(i => { i.disabled = on; });
      if (on && e.isTrusted) { const r = sf.querySelector('[data-k="reps"]'); if (r) r.focus(); }
    }
  });
  sf.addEventListener('keydown', e => {
    if (e.key === 'Enter' && e.target.matches('.lb-in input')) { e.preventDefault(); saveScore(); }
  });

  // The workout editor
  document.getElementById('lb-wo-type').addEventListener('change', e => {
    fillUnits(null);
    if (!WF.dirWasSet) $('#lb-wo-dir').value = TYPES[e.target.value].lower ? 'low' : 'high';
    woShow();
  });
  document.getElementById('lb-wo-dir').addEventListener('change', () => { WF.dirWasSet = true; });
  document.getElementById('lb-wo-count').addEventListener('change', woShow);
  document.getElementById('lb-wo-save').addEventListener('click', saveWorkout);
}

/* ───────────────────────────────────────────────────────────────
   TEAMS TAB (coach): a Leaderboard button on each team
   ─────────────────────────────────────────────────────────────── */
function addTeamButtons() {
  document.querySelectorAll('#td-teams [data-team-chat]').forEach(chatBtn => {
    const act = chatBtn.parentElement;
    if (!act || act.querySelector('[data-lb-team]')) return;
    const b = document.createElement('button');
    b.className = 'btn-sm'; b.type = 'button';
    b.dataset.lbTeam = chatBtn.dataset.teamChat;
    b.textContent = '🏆 Leaderboard';
    chatBtn.insertAdjacentElement('afterend', b);
  });
}
function wireTeams() {
  const box = document.getElementById('td-teams');
  if (!box) return;
  new MutationObserver(addTeamButtons).observe(box, { childList: true, subtree: true });
  box.addEventListener('click', e => {
    const b = e.target.closest('[data-lb-team]');
    if (!b) return;
    const card = b.closest('.tmc');
    const name = card && $('.tmc-name', card) ? $('.tmc-name', card).textContent : 'Team';
    setTeam({ id: b.dataset.lbTeam, name });
    openSheet();
  });
}

/* ───────────────────────────────────────────────────────────────
   SIGN-IN, LIVE UPDATES, AND HOOKS INTO THE APP
   ─────────────────────────────────────────────────────────────── */
function checkUser() {
  const u = me(), uid = u ? u.id : null;
  if (uid === L.uid) return;
  stop();
  L.uid = uid;
  if (!uid || !sb()) return;
  try {
    L.channel = sb().channel('td-lb-' + uid);
    ['td_lb_workouts', 'td_lb_scores', 'td_lb_bumps'].forEach(table => {
      L.channel.on('postgres_changes', { event: '*', schema: 'public', table }, () => { if (L.team) scheduleLoad(); });
    });
    L.channel.subscribe(status => { if (status === 'SUBSCRIBED' && L.team && L.loaded) scheduleLoad(0); });
  } catch (e) { console.warn('Leaderboard: live updates unavailable —', e.message); }
}

function stop() {
  const client = sb();
  if (L.channel && client) { try { client.removeChannel(L.channel); } catch (e) {} }
  clearTimeout(L.timer);
  Object.assign(L, { uid: null, channel: null, team: null, loaded: false, err: null, workouts: [], viewId: null, scores: {}, bumps: {} });
  L.seq++;
  ['m-lb', 'm-lb-score', 'm-lb-wo'].forEach(id => { const m = document.getElementById(id); if (m) m.classList.remove('open'); });
  document.querySelectorAll('.lb-bar').forEach(b => { b.hidden = true; });
}

function hook() {
  // Watch the chat: opening, switching and closing conversations.
  let queued = false;
  const later = () => { if (queued) return; queued = true; requestAnimationFrame(() => { queued = false; sync(); }); };
  const mo = new MutationObserver(later);
  document.querySelectorAll('.ch-wrap').forEach(w => {
    mo.observe(w, { attributes: true, attributeFilter: ['class'] });
    const t = $('.ch-th-title', w);
    if (t) mo.observe(t, { childList: true, characterData: true, subtree: true });
  });

  ['doLogout', 'doAdminLogout'].forEach(fn => {
    const orig = window[fn];
    if (typeof orig !== 'function') return;
    window[fn] = function () { stop(); return orig.apply(this, arguments); };
  });

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && L.team) scheduleLoad(0);
  });
}

/* ───────────────────────────────────────────────────────────────
   GO
   ─────────────────────────────────────────────────────────────── */
if (typeof S === 'undefined' || typeof openModal !== 'function') {
  console.warn('td-leaderboard.js must load after the main script in index.html');
  return;
}
if (!window.TD_CHAT) console.warn('td-leaderboard.js: load td-chat.js before this file');
inject();
wire();
wireTeams();
addTeamButtons();
hook();
// Sign-in finishes after this file loads, so keep an eye out for it.
let tries = 0;
const boot = setInterval(() => { checkUser(); if (L.uid || ++tries > 40) clearInterval(boot); }, 250);

window.TD_LB = { state: () => L, open: openSheet, refresh: loadTeam };
})();
