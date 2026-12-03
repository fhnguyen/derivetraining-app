/* ═══════════════════════════════════════════════════════════════
   TRAINDERIVE — Announcements
   ───────────────────────────────────────────────────────────────
   An add-on, like td-chat.js. Load it after athlete-tabs.js, just
   above </body>:

       <script src="td-announce.js?v=1"></script>

   Needs announce-setup.sql run once in Supabase first.

   Coach (Settings → Announcement)
   • Write a title and a message, Preview it, then Post. It goes to
     every athlete; posting a new one replaces the old.
   • While one is live: when it went out, how many athletes have seen
     it, Preview, and Turn off.

   Athlete
   • The next time they open the app, the announcement pops up once.
     "Got it" (or tapping outside) and it never shows again, on any
     phone they use.
   ═══════════════════════════════════════════════════════════════ */
(function () {
'use strict';
if (window.TD_ANNOUNCE) return;

const RECHECK_MS = 60 * 1000;       // when the app comes back to the front, at most once a minute

const CSS = `
.an-box { padding:16px 0 18px; border-top:1px solid var(--line); }
.an-box .setting-desc { margin-bottom:12px; }
.an-live {
  display:flex; align-items:center; gap:10px; flex-wrap:wrap; margin:0 0 14px;
  background:var(--blue-soft); border-left:4px solid var(--blue); border-radius:0 4px 4px 0; padding:10px 12px;
}
.an-live-txt { flex:1; min-width:160px; font-size:12.5px; line-height:1.5; color:var(--ink-2); }
.an-live-txt strong { color:var(--ink); }
.an-live-tag { font-size:8.5px; font-weight:800; letter-spacing:1.6px; text-transform:uppercase; color:#fff; background:var(--blue); padding:3px 6px 2px; border-radius:2px; margin-right:6px; }
.an-box .fld { margin-bottom:10px; }
.an-box textarea { min-height:96px; }
.an-count { font-size:11px; color:var(--ink-3); text-align:right; margin-top:4px; }
.an-acts { display:flex; gap:8px; justify-content:flex-end; flex-wrap:wrap; }
.an-msg { font-size:12.5px; color:var(--magenta); margin-top:8px; }
.btn-sm.armed { background:var(--blue); border-color:var(--blue); color:#fff; }

#m-announce .modal { max-width:440px; }
.an-eyebrow { font-size:9px; font-weight:800; letter-spacing:2px; text-transform:uppercase; color:var(--gold-ink); margin-bottom:6px; }
.an-body { font-size:15px; line-height:1.6; color:var(--ink-2); white-space:pre-wrap; overflow-wrap:anywhere; }
.an-body a { color:var(--blue); font-weight:600; }
#m-announce .modal-foot .btn-confirm { flex:1; padding:14px 16px; }
#m-announce .an-preview { font-size:9px; font-weight:800; letter-spacing:1.6px; text-transform:uppercase; color:var(--ink-3); margin-right:auto; }
`;

/* ── Helpers ─────────────────────────────────────── */
const sb = () => window.SB || null;
const me = () => (typeof S !== 'undefined' && S.user) ? S.user : null;
const isCoach = () => !!(me() && me().role === 'coach');
const toast = (m, t) => { if (typeof showToast === 'function') showToast(m, t); };
function esc(s) {
  return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}
const linkify = html => html.replace(/\bhttps?:\/\/[^\s<]+/g, u => {
  const m = u.match(/^(.*?)([.,!?;:)\]]*)$/);
  return '<a href="' + m[1] + '" target="_blank" rel="noopener">' + m[1] + '</a>' + m[2];
});
const notSetUp = err => /td_announce|schema cache|does not exist|relation/i.test((err && err.message) || '');
const day = ts => new Date(ts).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });

// Seen on this phone — saves asking the server every time the app opens.
const seenKey = () => 'td_ann_seen_' + (me() ? me().id : '');
function seenHere() { try { return JSON.parse(localStorage.getItem(seenKey()) || '[]'); } catch (e) { return []; } }
function markSeenHere(id) {
  try { const s = seenHere(); if (s.indexOf(id) === -1) { s.push(id); localStorage.setItem(seenKey(), JSON.stringify(s.slice(-20))); } } catch (e) {}
}

async function liveOne() {
  const { data, error } = await sb().from('td_announcements').select('id,title,body,created_at')
    .eq('active', true).order('created_at', { ascending: false }).limit(1);
  if (error) return { error };
  return { row: (data && data[0]) || null };
}

/* ── The pop-up ───────────────────────────────────── */
function injectModal() {
  if (document.getElementById('m-announce')) return;
  document.body.insertAdjacentHTML('beforeend',
    '<div class="modal-bg" id="m-announce" role="dialog" aria-modal="true" aria-labelledby="an-title"><div class="modal">' +
      '<div class="modal-hd"><div><div class="an-eyebrow">From your coach</div>' +
        '<div class="modal-title" id="an-title"></div></div></div>' +
      '<div class="modal-body"><div class="an-body" id="an-body"></div></div>' +
      '<div class="modal-foot"><span class="an-preview" id="an-preview" hidden>Preview</span>' +
        '<button type="button" class="btn-confirm" id="an-ok">Got it</button></div>' +
    '</div></div>');
  const bg = document.getElementById('m-announce');
  bg.addEventListener('click', e => { if (e.target === bg || e.target.id === 'an-ok') closePopup(); });
}

let showing = null;            // { id, preview }
function openPopup(a, preview) {
  injectModal();
  document.getElementById('an-title').textContent = a.title;
  document.getElementById('an-body').innerHTML = linkify(esc(a.body));
  document.getElementById('an-preview').hidden = !preview;
  showing = { id: a.id, preview: !!preview };
  document.getElementById('m-announce').classList.add('open');
}
async function closePopup() {
  document.getElementById('m-announce').classList.remove('open');
  const s = showing; showing = null;
  if (!s || s.preview || !s.id) return;
  markSeenHere(s.id);
  const { error } = await sb().from('td_announcement_reads').insert({ announcement_id: s.id });
  if (error && error.code !== '23505') console.warn('Announcement: couldn’t mark as seen —', error.message);
}

/* ── Athlete: check for one ───────────────────────── */
let lastCheck = 0, checking = false;
async function checkForAthlete(force) {
  const u = me();
  if (!u || isCoach() || !sb() || checking || showing) return;
  if (!force && Date.now() - lastCheck < RECHECK_MS) return;
  const app = document.getElementById('s-app');
  if (!app || !app.classList.contains('active')) return;
  // Not on top of something else (setting a password, another pop-up).
  if (window._authFlow || document.querySelector('.modal-bg.open')) return;
  checking = true; lastCheck = Date.now();
  try {
    const { row, error } = await liveOne();
    if (error || !row || seenHere().indexOf(row.id) !== -1) return;
    const { data: reads } = await sb().from('td_announcement_reads').select('announcement_id').eq('announcement_id', row.id).limit(1);
    if (reads && reads.length) { markSeenHere(row.id); return; }       // seen on another phone
    if (document.querySelector('.modal-bg.open') || me() !== u) return;
    openPopup(row, false);
  } finally { checking = false; }
}

/* ── Coach: Settings → Announcement ───────────────── */
const COACH = { live: null, seen: 0 };

function athleteCount() {
  return (window.PROFILES || []).filter(p => p.role !== 'coach' && !p.archivedAt).length;
}

function injectCoachBox() {
  const panel = document.getElementById('adm-settings');
  if (!panel || document.getElementById('an-box')) return;
  const box = document.createElement('div');
  box.className = 'an-box'; box.id = 'an-box';
  box.innerHTML =
    '<div class="setting-label">Announcement</div>' +
    '<div class="setting-desc">A pop-up every athlete sees once, the next time they open the app.</div>' +
    '<div id="an-live"></div>' +
    '<div class="fld"><label for="an-in-title">Title</label>' +
      '<input type="text" id="an-in-title" maxlength="80" placeholder="New: show your coach your work"></div>' +
    '<div class="fld"><label for="an-in-body">Message</label>' +
      '<textarea id="an-in-body" maxlength="1000" placeholder="Tap the 📎 in any results box to add a video (up to 60 seconds) or up to 5 photos."></textarea>' +
      '<div class="an-count" id="an-count">0 / 1000</div></div>' +
    '<div class="an-acts"><button type="button" class="btn-sm" id="an-prev">Preview</button>' +
      '<button type="button" class="btn-sm" id="an-post">Post to all athletes</button></div>' +
    '<div class="an-msg" id="an-msg"></div>';
  const title = panel.querySelector('.section-title');
  if (title) title.after(box); else panel.prepend(box);

  const t = box.querySelector('#an-in-title'), b = box.querySelector('#an-in-body');
  const count = () => { box.querySelector('#an-count').textContent = b.value.length + ' / 1000'; };
  b.addEventListener('input', count);
  box.addEventListener('click', e => {
    const id = e.target.id;
    if (id === 'an-prev') {
      if (!t.value.trim() || !b.value.trim()) { setMsg('Write a title and a message first.'); return; }
      setMsg(''); openPopup({ title: t.value.trim(), body: b.value.trim() }, true);
    } else if (id === 'an-post') {
      post(e.target);
    } else if (id === 'an-live-prev' && COACH.live) {
      openPopup(COACH.live, true);
    } else if (id === 'an-stop') {
      stop(e.target);
    }
  });
}
function setMsg(m) { const el = document.getElementById('an-msg'); if (el) el.textContent = m; }

// A button that needs a second tap, for things that reach every athlete.
function armed(btn, text) {
  if (btn.dataset.armed) { delete btn.dataset.armed; btn.classList.remove('armed'); return true; }
  const was = btn.textContent;
  btn.dataset.armed = '1'; btn.classList.add('armed'); btn.textContent = text;
  setTimeout(() => { if (btn.dataset.armed) { delete btn.dataset.armed; btn.classList.remove('armed'); btn.textContent = was; } }, 4000);
  return false;
}

async function post(btn) {
  const t = document.getElementById('an-in-title'), b = document.getElementById('an-in-body');
  const title = t.value.trim(), body = b.value.trim();
  if (!title || !body) { setMsg('Write a title and a message first.'); return; }
  setMsg('');
  if (!armed(btn, COACH.live ? 'Tap again — replaces the live one' : 'Tap again to send')) return;
  btn.disabled = true;
  const { error } = await sb().rpc('td_announce_post', { p_title: title, p_body: body });
  btn.disabled = false; btn.textContent = 'Post to all athletes';
  if (error) { setMsg(notSetUp(error) ? 'Run announce-setup.sql in Supabase first.' : error.message); return; }
  t.value = ''; b.value = ''; document.getElementById('an-count').textContent = '0 / 1000';
  toast('Posted — athletes see it next time they open the app', 'ok');
  loadCoach();
}

async function stop(btn) {
  if (!armed(btn, 'Tap again to turn off')) return;
  btn.disabled = true;
  const { error } = await sb().rpc('td_announce_stop');
  btn.disabled = false;
  if (error) { setMsg(error.message); return; }
  toast('Turned off', 'ok');
  loadCoach();
}

async function loadCoach() {
  const live = document.getElementById('an-live');
  if (!live || !isCoach() || !sb()) return;
  const { row, error } = await liveOne();
  if (error) {
    live.innerHTML = notSetUp(error) ? '<div class="an-msg">Run announce-setup.sql in Supabase to turn this on.</div>' : '';
    return;
  }
  COACH.live = row;
  if (!row) { live.innerHTML = ''; return; }
  const { count } = await sb().from('td_announcement_reads').select('user_id', { count: 'exact', head: true }).eq('announcement_id', row.id);
  const total = athleteCount();
  live.innerHTML = '<div class="an-live"><div class="an-live-txt"><span class="an-live-tag">Live</span>' +
    '<strong>' + esc(row.title) + '</strong><br>Posted ' + esc(day(row.created_at)) + ' · seen by ' + (count || 0) +
    (total ? ' of ' + total : '') + ' athlete' + ((total || count) === 1 ? '' : 's') + '</div>' +
    '<button type="button" class="btn-sm" id="an-live-prev">Preview</button>' +
    '<button type="button" class="btn-sm danger" id="an-stop">Turn off</button></div>';
}

/* ── Hooks ───────────────────────────────────────── */
function hook() {
  const _route = window.applyRoute;
  window.applyRoute = function (route) {
    const r = _route.apply(this, arguments);
    if (route !== 'login' && route !== 'admin') setTimeout(() => checkForAthlete(false), 900);
    return r;
  };
  const _tab = window.switchAdmTab;
  if (typeof _tab === 'function') {
    window.switchAdmTab = function (name) {
      const r = _tab.apply(this, arguments);
      if (name === 'settings') { injectCoachBox(); loadCoach(); }
      return r;
    };
  }
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') checkForAthlete(false);
  });
  ['doLogout', 'doAdminLogout'].forEach(fn => {
    const orig = window[fn];
    if (typeof orig !== 'function') return;
    window[fn] = function () {
      lastCheck = 0; showing = null; COACH.live = null;
      const m = document.getElementById('m-announce'); if (m) m.classList.remove('open');
      return orig.apply(this, arguments);
    };
  });
}

if (typeof S === 'undefined' || typeof applyRoute !== 'function') {
  console.warn('td-announce.js must load after the main script in index.html');
  return;
}
const st = document.createElement('style');
st.id = 'td-announce-css';
st.textContent = CSS;
document.head.appendChild(st);
hook();
injectCoachBox();

window.TD_ANNOUNCE = { check: () => checkForAthlete(true), refresh: loadCoach };
})();
