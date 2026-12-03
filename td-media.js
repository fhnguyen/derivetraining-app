/* ═══════════════════════════════════════════════════════════════
   TRAINDERIVE — Photos and videos on results
   ───────────────────────────────────────────────────────────────
   An add-on, like td-chat.js. Load it AFTER athlete-tabs.js, just
   above </body>:

       <script src="athlete-tabs.js?v=25"></script>
       <script src="td-media.js?v=6"></script>
       <script src="td-chat.js?v=3"></script>

   Needs media-setup.sql run once in Supabase first.

   Athlete
   • A paperclip in the corner of each results box attaches up to 5
     photos (several can be picked at once) OR one video per section.
     Photos show as thumbnails, each with its own ✕; a video has
     Replace and Remove. Tap a photo to see it full screen.
   • Photos are shrunk on the phone (about 300 KB, location data
     removed) before they upload.
   • Videos: up to 60 seconds, 200 MB. They upload in 6 MB pieces, so a
     dropped connection picks up where it stopped. The screen is kept
     awake while a video uploads.
   • A section with only a photo or video counts as logged.
   • While something uploads and its section is off screen (another
     tab, another day, scrolled away), a thin strip above the bottom
     bar shows "Uploading video · 42%". Tap it to go to the section.

   Coach (athlete → day)
   • Photos or the video sit under the athlete's result, with
     "Deletes <date>" and a Keep button for the section. Delete a
     video with Delete, a photo with its ✕.
   • Days with a photo or video get a small mark on the calendar.
   • Once a day, while the coach panel is open, expired files and
     leftovers (cancelled uploads, deleted athletes) are removed.

   Videos delete themselves 60 days after upload, photos after 90,
   unless the coach taps Keep. Who can see and change what is enforced
   by the rules in media-setup.sql; this file only draws it.
   ═══════════════════════════════════════════════════════════════ */
(function () {
'use strict';
if (window.TD_MEDIA) return;

const BUCKET        = 'td-results';
const MAX_VIDEO_SEC = 60;
const MAX_VIDEO_MB  = 200;
const MAX_PHOTOS    = 5;                  // per section (or one video)
const MAX_PHOTO_MB  = 40;                 // before shrinking
const PHOTO_PX = 1600, PHOTO_Q = 0.82;    // longest side, JPEG quality
const POSTER_PX = 720, POSTER_Q = 0.75;   // a video's still frame
const CHUNK = 6 * 1024 * 1024;            // Supabase resumable uploads need exactly 6 MB pieces
const SIGN_SECS = 2 * 3600;               // how long a viewing link lasts
const SWEEP_EVERY_MS = 20 * 3600 * 1000;
const SWEEP_KEY = 'td_media_sweep_at';
const COLS = 'id,athlete_id,day,section,kind,path,poster_path,mime,bytes,duration_s,width,height,created_at,expires_at';

/* ───────────────────────────────────────────────────────────────
   STYLES
   ─────────────────────────────────────────────────────────────── */
const CSS = `
.md-slot { margin-top:12px; }
.md-slot:empty { display:none; }

/* The paperclip, tucked into the results box's bottom-right corner */
.md-ta-wrap { position:relative; }
.md-ta-wrap .res-ta { padding-right:46px; }
.md-clip {
  position:absolute; right:5px; bottom:9px; width:36px; height:36px;
  display:grid; place-items:center; padding:0; border:0; border-radius:3px;
  background:none; color:var(--ink-3); cursor:pointer; transition:color .15s, background .15s;
}
.md-clip:hover { color:var(--blue); background:var(--blue-soft); }
.md-clip svg { width:20px; height:20px; }
.md-clip[hidden] { display:none; }

.md-lbl { font-size:9px; font-weight:800; letter-spacing:2px; text-transform:uppercase; color:var(--blue); margin:0 0 7px 2px; }
.md-media { position:relative; max-width:440px; border-radius:4px; overflow:hidden; background:#0d0f14; }
.md-media img, .md-media video { display:block; width:100%; height:auto; max-height:62vh; object-fit:contain; background:#0d0f14; }
.md-ph { display:block; width:100%; padding:0; border:0; background:none; cursor:zoom-in; }
.md-missing { padding:18px 14px; font-size:12.5px; color:#fff; display:flex; align-items:center; gap:10px; flex-wrap:wrap; }
.md-meta { display:flex; align-items:center; gap:6px; flex-wrap:wrap; margin-top:8px; max-width:440px; }
.md-when { flex:1; min-width:120px; font-size:11.5px; font-weight:600; color:var(--ink-3); }
.md-when.kept { color:var(--gold-ink); }
.btn-sm.md-keep.on { background:var(--gold); border-color:var(--gold); color:var(--ink); }

.md-up { display:flex; align-items:center; gap:12px; border:1px solid var(--line); border-radius:4px; padding:10px 12px; background:var(--paper); }
.md-up.err { border-color:var(--magenta); }
.md-up-thumb {
  width:54px; height:54px; flex-shrink:0; border-radius:3px; background:var(--wash) center / cover no-repeat;
  display:grid; place-items:center; color:var(--ink-3);
}
.md-up-thumb svg { width:22px; height:22px; }
.md-up-mid { flex:1; min-width:0; }
.md-up-lbl { font-size:13px; font-weight:700; color:var(--ink); }
.md-up-sub { font-size:11.5px; line-height:1.45; color:var(--ink-3); margin-top:2px; }
.md-up.err .md-up-lbl, .md-up.err .md-up-sub { color:var(--magenta); }
.md-bar { height:4px; background:var(--line); border-radius:2px; margin-top:8px; overflow:hidden; }
.md-bar i { display:block; height:100%; width:0; background:var(--blue); border-radius:2px; transition:width .25s; }
.md-up[data-st="retry"] .md-bar i { background:var(--gold); }
.md-up-acts { display:flex; flex-direction:column; gap:6px; flex-shrink:0; }

.md-lb {
  position:fixed; inset:0; z-index:700; display:flex; align-items:center; justify-content:center;
  background:rgba(10,12,16,.94); cursor:zoom-out;
  padding:calc(env(safe-area-inset-top, 0px) + 12px) 10px calc(env(safe-area-inset-bottom, 0px) + 12px);
}
.md-lb img { max-width:100%; max-height:100%; object-fit:contain; border-radius:2px; }
.md-lb-x {
  position:absolute; top:calc(env(safe-area-inset-top, 0px) + 10px); right:10px; width:44px; height:44px;
  border:0; border-radius:3px; background:rgba(255,255,255,.12); color:#fff; font-size:18px; cursor:pointer;
}

/* Photos: a row of thumbnails */
.md-grid { display:flex; flex-wrap:wrap; gap:6px; max-width:440px; }
.md-th { position:relative; width:76px; height:76px; flex-shrink:0; border-radius:4px; overflow:hidden;
  background:var(--wash) center / cover no-repeat; }
.md-th-img { display:block; width:100%; height:100%; padding:0; border:0; background:none; cursor:zoom-in; }
.md-th-img img { display:block; width:100%; height:100%; object-fit:cover; }
.md-th-missing { color:var(--ink-3); font-size:20px; cursor:pointer; }
.md-th-ico { position:absolute; inset:0; display:grid; place-items:center; color:var(--ink-3); }
.md-th-ico svg { width:22px; height:22px; }
.md-th.up::after { content:''; position:absolute; inset:0; background:rgba(255,255,255,.45); }
.md-th.err { box-shadow:inset 0 0 0 2px var(--magenta); }
.md-th-x {
  position:absolute; top:3px; right:3px; z-index:2; min-width:22px; height:22px; padding:0; border:0; border-radius:11px;
  display:grid; place-items:center; background:rgba(20,22,28,.6); color:#fff; font-size:11px; line-height:1; cursor:pointer;
}
.md-th-x.armed { background:var(--magenta); padding:0 7px; font-size:8.5px; font-weight:800; letter-spacing:1px; text-transform:uppercase; }
.md-th-bar { position:absolute; left:6px; right:6px; bottom:6px; z-index:2; height:3px; border-radius:2px; overflow:hidden; background:rgba(255,255,255,.75); }
.md-th-bar i { display:block; height:100%; width:0; background:var(--blue); transition:width .25s; }
.md-th-retry {
  position:absolute; left:50%; top:50%; z-index:2; transform:translate(-50%, -50%); width:34px; height:34px;
  border:0; border-radius:50%; background:var(--magenta); color:#fff; font-size:17px; cursor:pointer;
}
.md-err { font-size:11.5px; line-height:1.45; color:var(--magenta); margin-top:6px; max-width:440px; }
.md-grid + .md-meta, .md-err + .md-meta { margin-top:8px; }
.md-lb-nav {
  position:absolute; top:50%; transform:translateY(-50%); width:44px; height:64px; border:0; border-radius:3px;
  background:rgba(255,255,255,.12); color:#fff; font-size:30px; line-height:1; cursor:pointer;
}
.md-lb-nav.prev { left:8px; } .md-lb-nav.next { right:8px; }
.md-lb-n {
  position:absolute; left:0; right:0; bottom:calc(env(safe-area-inset-bottom, 0px) + 14px); text-align:center;
  color:rgba(255,255,255,.75); font-size:11px; font-weight:800; letter-spacing:2px;
}

/* Upload strip: a whisper above the bottom bar while something uploads
   off screen. Tap it to go back to the section. */
.md-strip {
  position:fixed; left:0; right:0; z-index:199; bottom:calc(var(--tb-h, 50px) + var(--tb-pad, 0px));
  display:flex; justify-content:center; pointer-events:none;
  background:rgba(255,255,255,.9); backdrop-filter:blur(10px); -webkit-backdrop-filter:blur(10px);
  opacity:0; transform:translateY(6px); transition:opacity .25s, transform .25s;
}
.md-strip.on { opacity:1; transform:none; pointer-events:auto; }
.md-strip-in {
  position:relative; width:100%; max-width:560px; height:22px; padding:0 14px;
  display:flex; align-items:center; justify-content:center; gap:7px;
  background:none; border:0; cursor:pointer; font-family:var(--sans);
  font-size:8.5px; font-weight:800; letter-spacing:1.6px; text-transform:uppercase; color:var(--ink-3);
}
.md-strip-dot { width:5px; height:5px; border-radius:50%; background:var(--blue); flex-shrink:0; animation:pulse 2s ease-in-out infinite; }
.md-strip-line { position:absolute; left:0; bottom:0; height:2px; width:0; background:var(--blue); transition:width .3s; }
.md-strip[data-st="retry"] .md-strip-dot, .md-strip[data-st="retry"] .md-strip-line { background:var(--gold); }
.md-strip[data-st="err"] .md-strip-in { color:var(--magenta); }
.md-strip[data-st="err"] .md-strip-dot { background:var(--magenta); animation:none; }
.md-strip[data-st="err"] .md-strip-line { display:none; }
body.ch-typing .md-strip, html.tm-full .md-strip, #s-app:has(#v-chat.active.ch-open) .md-strip { display:none; }
body.md-strip-on:has(#s-app.active) .toast { bottom:calc(var(--tb-h, 50px) + var(--tb-pad, 0px) + 36px); }

/* Coach: a section with only a photo or video isn't "no result" */
.sec-card.md-has-media .adm-no-result { display:none; }
.sec-card .adm-result-box + .md-slot { margin-top:-2px; }

/* Coach calendar: days with a photo or video */
#detail-body .cc.md-has::after {
  content:''; position:absolute; top:4px; right:4px; width:11px; height:11px; background:var(--blue);
  -webkit-mask:var(--md-ico) center / contain no-repeat; mask:var(--md-ico) center / contain no-repeat;
  --md-ico:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='2.4' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M4 8h3l2-3h6l2 3h3v11H4z'/%3E%3Ccircle cx='12' cy='13' r='3.5'/%3E%3C/svg%3E");
}
#detail-body .cc.md-has.md-vid::after {
  --md-ico:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='black'%3E%3Cpath d='M7 4.5v15l12.5-7.5z'/%3E%3C/svg%3E");
}
.md-leg-ic { width:11px; height:11px; display:inline-block; background:var(--blue);
  -webkit-mask:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='2.4' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M4 8h3l2-3h6l2 3h3v11H4z'/%3E%3Ccircle cx='12' cy='13' r='3.5'/%3E%3C/svg%3E") center / contain no-repeat;
  mask:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='2.4' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M4 8h3l2-3h6l2 3h3v11H4z'/%3E%3Ccircle cx='12' cy='13' r='3.5'/%3E%3C/svg%3E") center / contain no-repeat; }
`;

const svg = inner => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" ' +
  'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + inner + '</svg>';
const ICON = {
  clip:  svg('<path d="M20.5 11.4l-8.3 8.3a5.2 5.2 0 0 1-7.4-7.4l8.6-8.6a3.5 3.5 0 0 1 4.9 4.9l-8.6 8.6a1.7 1.7 0 0 1-2.5-2.5l7.9-7.9"/>'),
  cam:   svg('<path d="M3.5 8h3.2l1.8-2.6h7l1.8 2.6h3.2v11.2H3.5z"/><circle cx="12" cy="13.3" r="3.6"/>'),
  video: svg('<rect x="3" y="6" width="13" height="12" rx="2"/><path d="M16 10.5l5-3v9l-5-3z"/>'),
  photo: svg('<rect x="3.5" y="4.5" width="17" height="15" rx="2"/><circle cx="9" cy="10" r="1.8"/><path d="M20.5 16l-5-5-8.5 8.5"/>'),
};

/* ───────────────────────────────────────────────────────────────
   SMALL HELPERS
   ─────────────────────────────────────────────────────────────── */
const sb = () => window.SB || null;
const me = () => (typeof S !== 'undefined' && S.user) ? S.user : null;
const isCoach = () => !!(me() && me().role === 'coach');
const coachAthlete = () => (typeof ADM !== 'undefined' && ADM.detailUserId) || null;
const alpha = i => (typeof toAlpha === 'function' ? toAlpha(i) : String.fromCharCode(65 + i));
const toast = (m, t) => { if (typeof showToast === 'function') showToast(m, t); };
const dk = (a, iso) => a + '|' + iso;
const sk = (a, iso, sec) => a + '|' + iso + '|' + sec;
const pad = n => String(n).padStart(2, '0');
const isoOf = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const CANCEL = { cancelled: true };

function esc(s) {
  return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}
function rid() {
  try { if (crypto.randomUUID) return crypto.randomUUID().slice(0, 13); } catch (e) {}
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}
function mbText(bytes) { const m = bytes / 1048576; return m < 10 ? m.toFixed(1) : String(Math.round(m)); }
function shortDate(ts) { return new Date(ts).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }); }
function clock(sec) { const s = Math.round(+sec || 0); return Math.floor(s / 60) + ':' + pad(s % 60); }
function userErr(msg) { const e = new Error(msg); e.user = true; return e; }
// A problem with the file itself (too long, too big, wrong kind): trying the same file again won't help.
function fileErr(msg) { const e = userErr(msg); e.pickAnother = true; return e; }
function friendly(err) {
  const m = String((err && (err.message || err.error_description || err.error)) || err || '');
  if (/td_media_|td_result_media|schema cache|does not exist|Bucket not found/i.test(m)) return 'Photos and videos aren’t set up yet. Run media-setup.sql in Supabase.';
  if (/mime|content type|not supported/i.test(m)) return 'That kind of file can’t be uploaded. Try a different photo or video.';
  if (/maximum allowed size|too large|exceeded|413|payload/i.test(m)) return 'That file is bigger than your Supabase upload limit allows.';
  if (/network|failed to fetch|load failed|offline/i.test(m)) return 'No connection. Check your signal, then tap Try again.';
  if (/row-level security|policy|not authori|permission/i.test(m)) return 'Not allowed — try signing out and back in.';
  return m || 'Something went wrong. Tap Try again.';
}

/* ───────────────────────────────────────────────────────────────
   STATE
   ─────────────────────────────────────────────────────────────── */
const MD = {
  days:  {},   // 'athlete|iso' → { list: [rows] }  (list null = couldn't load)
  urls:  {},   // storage path → { url, exp }
  jobs:  {},   // job id → an upload in progress (job.k says which section)
  queues: {},  // 'athlete|iso|A' → that section's uploads, one after another
  marks: {},   // coach calendar: 'athlete|first-of-month' → { iso: 'photo'|'video' }
  warned: false,
};

const live = r => !r.expires_at || new Date(r.expires_at).getTime() > Date.now();
function rowsFor(a, iso, sec) {
  const d = MD.days[dk(a, iso)];
  return d && d.list ? d.list.filter(r => r.section === sec).sort((x, y) => String(x.created_at).localeCompare(String(y.created_at))) : [];
}
function jobsFor(k) { return Object.values(MD.jobs).filter(j => j.k === k); }
function urlOf(path) {
  const u = path && MD.urls[path];
  return u && u.exp > Date.now() ? u.url : null;
}

/* ───────────────────────────────────────────────────────────────
   LOADING + VIEWING LINKS
   ─────────────────────────────────────────────────────────────── */
async function sign(rows) {
  const client = sb();
  if (!client) return;
  const soon = Date.now() + 5 * 60 * 1000;
  const need = [...new Set(rows.flatMap(r => [r.path, r.poster_path])
    .filter(p => p && !(MD.urls[p] && MD.urls[p].exp > soon)))];
  if (!need.length) return;
  const exp = Date.now() + SIGN_SECS * 1000;
  const { data, error } = await client.storage.from(BUCKET).createSignedUrls(need, SIGN_SECS);
  if (error) { console.warn('Results media: viewing links failed —', error.message); return; }
  (data || []).forEach(d => {
    const url = d.signedUrl || d.signedURL;
    if (url && d.path) MD.urls[d.path] = { url, exp };
  });
}

async function loadDay(a, iso) {
  const client = sb();
  if (!client || !a || !iso) return;
  const { data, error } = await client.from('td_result_media').select(COLS).eq('athlete_id', a).eq('day', iso);
  if (error) {
    if (!MD.warned) { MD.warned = true; console.warn('Results media:', error.message); }
    if (!MD.days[dk(a, iso)]) MD.days[dk(a, iso)] = { list: null };
    paintDay(a, iso);
    return;
  }
  const list = (data || []).filter(live);
  await sign(list);
  MD.days[dk(a, iso)] = { list };
  paintDay(a, iso);
  afterChange(a, iso);
}

/* ───────────────────────────────────────────────────────────────
   DRAWING A SLOT
   One per section card. It shows, in order of priority: a video
   uploading (athlete only), photos (with any still uploading), the
   video, or nothing — the paperclip in the results box adds more.
   ─────────────────────────────────────────────────────────────── */
function makeSlot(mode, a, iso, idx) {
  const s = document.createElement('div');
  s.className = 'md-slot';
  const sec = alpha(idx);
  Object.assign(s.dataset, { mode, a, iso, sec, idx: String(idx), day: dk(a, iso), k: sk(a, iso, sec) });
  return s;
}
function slotsFor(sel) { return [...document.querySelectorAll('.md-slot' + sel)]; }
function paintDay(a, iso) { slotsFor('[data-day="' + dk(a, iso) + '"]').forEach(paint); }
function paintKey(k) { slotsFor('[data-k="' + k + '"]').forEach(paint); syncWake(); syncStrip(); }
function paintBarJob(job) { slotsFor('[data-k="' + job.k + '"]').forEach(s => paintBar(s, job)); syncStrip(); }

function paint(slot) {
  const { a, iso, sec, mode, k } = slot.dataset;
  const rows = rowsFor(a, iso, sec);
  const video = rows.find(r => r.kind === 'video');
  const photos = rows.filter(r => r.kind === 'photo');
  const jobs = mode === 'athlete' ? jobsFor(k) : [];
  const vjob = jobs.find(j => j.kind === 'video');
  const pjobs = jobs.filter(j => j.kind === 'photo');
  const day = MD.days[dk(a, iso)];
  const card = slot.closest('.sec-card');
  if (card) card.classList.toggle('md-has-media', !!rows.length);

  let sig, html;
  if (vjob) {
    sig = ['job', vjob.id, vjob.state, vjob.preview ? 1 : 0, vjob.err || ''].join('|');
    html = jobHTML(vjob);
  } else if (pjobs.length || (!video && photos.length)) {
    const shown = video ? [] : photos;                       // photos replacing a video: the video goes once they land
    sig = 'ph|' + shown.map(r => [r.id, r.expires_at, urlOf(r.path) ? 1 : 0].join(':')).join(',') +
          '|' + pjobs.map(j => [j.id, j.state, j.preview ? 1 : 0, j.err || ''].join(':')).join(',');
    html = photosHTML(shown, pjobs, mode);
  } else if (video) {
    sig = ['row', video.id, video.expires_at, urlOf(video.path) || '', urlOf(video.poster_path) || ''].join('|');
    html = videoHTML(video, mode);
  } else {
    sig = 'none'; html = '';
  }
  // The paperclip: shown once the section has loaded, while there's room
  // for another photo and no video in it or on its way.
  const clip = mode === 'athlete' && card && card.querySelector('.md-clip');
  if (clip) {
    const room = MAX_PHOTOS - photos.length - pjobs.filter(j => j.state !== 'err').length;
    clip.hidden = !(day && day.list && !video && !vjob && room > 0);
  }
  if (slot.dataset.sig !== sig) {
    const playing = slot.querySelector('video');
    if (playing && !playing.paused && video && sig.indexOf('row|' + video.id + '|') === 0) return;   // don't yank a video someone is watching
    slot.dataset.sig = sig;
    slot.innerHTML = html;
  }
  jobs.forEach(j => paintBar(slot, j));
  if (rows.length && card && !slot.dataset.opened) { slot.dataset.opened = '1'; card.classList.add('open'); }
  if (mode === 'athlete') athleteSummary(slot, rows);
}

function whenText(rows, mode) {
  const kept = rows.every(r => !r.expires_at);
  if (kept) return { kept, text: mode === 'coach' ? 'Kept — won’t auto-delete' : 'Your coach is keeping ' + (rows.length > 1 ? 'these' : 'this') };
  const soonest = rows.filter(r => r.expires_at).map(r => r.expires_at).sort()[0];
  return { kept, text: (mode === 'coach' ? 'Deletes ' : 'Saved until ') + shortDate(soonest) };
}
function keepBtn(kept) {
  return '<button type="button" class="btn-sm md-keep' + (kept ? ' on' : '') + '" data-md="keep">' + (kept ? 'Kept ✓' : 'Keep') + '</button>';
}

function videoHTML(row, mode) {
  const url = urlOf(row.path), poster = urlOf(row.poster_path);
  const ratio = row.width && row.height ? ' style="aspect-ratio:' + row.width + ' / ' + row.height + '"' : '';
  const media = !url
    ? '<div class="md-missing">Couldn’t load this video.<button type="button" class="btn-sm" data-md="reload">Retry</button></div>'
    // #t=0.1 makes Safari show the first frame when there's no still saved.
    : '<video controls playsinline preload="metadata"' + (poster ? ' poster="' + esc(poster) + '"' : '') +
      ' src="' + esc(poster ? url : url + '#t=0.1') + '"' + ratio + '></video>';
  const w = whenText([row], mode);
  const label = mode === 'coach'
    ? '<div class="md-lbl">Client video' + (row.duration_s ? ' · ' + clock(row.duration_s) : '') + '</div>' : '';
  const acts = mode === 'coach'
    ? keepBtn(w.kept) + '<button type="button" class="btn-sm danger" data-md="remove" data-id="' + esc(row.id) + '">Delete</button>'
    : '<button type="button" class="btn-sm" data-md="replace">Replace</button>' +
      '<button type="button" class="btn-sm danger" data-md="remove" data-id="' + esc(row.id) + '">Remove</button>';
  return label + '<div class="md-media">' + media + '</div>' +
    '<div class="md-meta"><span class="md-when' + (w.kept ? ' kept' : '') + '">' + esc(w.text) + '</span>' + acts + '</div>';
}

function photosHTML(photos, pjobs, mode) {
  const tiles = photos.map(r => {
    const url = urlOf(r.path);
    return '<div class="md-th">' +
      (url ? '<button type="button" class="md-th-img" data-md="zoom" data-id="' + esc(r.id) + '" aria-label="Open photo full screen">' +
               '<img src="' + esc(url) + '" alt="Photo for section ' + esc(r.section) + '"></button>'
           : '<button type="button" class="md-th-img md-th-missing" data-md="reload" aria-label="Reload photo">↻</button>') +
      '<button type="button" class="md-th-x" data-md="remove" data-id="' + esc(r.id) + '" aria-label="' +
        (mode === 'coach' ? 'Delete' : 'Remove') + ' this photo">✕</button></div>';
  }).concat(pjobs.map(j => {
    const err = j.state === 'err';
    return '<div class="md-th ' + (err ? 'err' : 'up') + '" data-job="' + esc(j.id) + '"' +
      (j.preview ? ' style="background-image:url(\'' + esc(j.preview) + '\')"' : '') + '>' +
      (j.preview ? '' : '<span class="md-th-ico">' + ICON.photo + '</span>') +
      (err && !j.pickAnother ? '<button type="button" class="md-th-retry" data-md="retry" data-job="' + esc(j.id) + '" aria-label="Try again">↻</button>' : '') +
      (err ? '' : '<span class="md-th-bar"><i></i></span>') +
      '<button type="button" class="md-th-x" data-md="cancel" data-job="' + esc(j.id) + '" aria-label="' + (err ? 'Dismiss' : 'Cancel') + '">✕</button></div>';
  }));
  const failed = pjobs.find(j => j.state === 'err');
  const busy = pjobs.filter(j => j.state !== 'err').length;
  const label = mode === 'coach'
    ? '<div class="md-lbl">Client photo' + (photos.length > 1 ? 's · ' + photos.length : '') + '</div>' : '';
  let meta = '';
  if (photos.length) {
    const w = whenText(photos, mode);
    const count = mode === 'athlete' ? photos.length + ' of ' + MAX_PHOTOS + ' photos · ' : '';
    meta = '<div class="md-meta"><span class="md-when' + (w.kept ? ' kept' : '') + '">' + esc(count + w.text) + '</span>' +
      (mode === 'coach' ? keepBtn(w.kept) : '') + '</div>';
  } else if (busy) {
    meta = '<div class="md-meta"><span class="md-when">Uploading ' + busy + (busy === 1 ? ' photo…' : ' photos…') + '</span></div>';
  }
  return label + '<div class="md-grid">' + tiles.join('') + '</div>' +
    (failed ? '<div class="md-err">' + esc(failed.err) + '</div>' : '') + meta;
}

function jobHTML(job) {
  const lbl = {
    wait:  'Waiting…',
    prep:  'Checking your video…',
    up:    'Uploading video',
    retry: 'Connection dropped — retrying…',
    save:  'Saving…',
    err:   'Not added',
  }[job.state] || 'Working…';
  const sub = job.state === 'err' ? job.err
    : (job.state === 'up' || job.state === 'retry') ? 'Keep the app open until this finishes'
    : '';
  const thumb = job.preview
    ? '<div class="md-up-thumb" style="background-image:url(\'' + esc(job.preview) + '\')"></div>'
    : '<div class="md-up-thumb">' + ICON.video + '</div>';
  const err = job.state === 'err';
  const id = ' data-job="' + esc(job.id) + '"';
  const acts = err
    ? (job.pickAnother ? '<button type="button" class="btn-sm" data-md="add">Choose another</button>'
                       : '<button type="button" class="btn-sm" data-md="retry"' + id + '>Try again</button>') +
      '<button type="button" class="btn-sm" data-md="cancel"' + id + '>Dismiss</button>'
    : job.state === 'save' ? '' : '<button type="button" class="btn-sm" data-md="cancel"' + id + '>Cancel</button>';
  return '<div class="md-up' + (err ? ' err' : '') + '" data-st="' + job.state + '">' + thumb +
    '<div class="md-up-mid"><div class="md-up-lbl">' + esc(lbl) + '<span class="md-pct"></span></div>' +
    (sub ? '<div class="md-up-sub">' + esc(sub) + '</div>' : '') +
    (err ? '' : '<div class="md-bar"><i></i></div>') + '</div>' +
    (acts ? '<div class="md-up-acts">' + acts + '</div>' : '') + '</div>';
}

function jobPct(job) {
  if (job.state === 'save') return 1;
  if (job.state === 'wait') return 0.02;
  if (job.kind === 'photo') return job.state === 'up' ? 0.6 : 0.15;   // photos are small: show steps, not bytes
  return job.state === 'prep' ? 0.02 : Math.max(0.02, job.pct || 0);
}
function paintBar(slot, job) {
  if (job.kind === 'photo') {
    const bar = slot.querySelector('[data-job="' + job.id + '"] .md-th-bar i');
    if (bar) bar.style.width = Math.round(jobPct(job) * 100) + '%';
    return;
  }
  const bar = slot.querySelector('.md-bar i'), pct = slot.querySelector('.md-pct');
  if (bar) bar.style.width = Math.round(jobPct(job) * 100) + '%';
  if (pct) pct.textContent = job.state === 'up' ? ' · ' + Math.floor((job.pct || 0) * 100) + '%' : '';
}

// The collapsed card shows what was logged; with only media, say so.
function mediaLabel(rows) {
  if (!rows.length) return '';
  if (rows.some(r => r.kind === 'video')) return '▶ Video';
  return rows.length === 1 ? 'Photo' : rows.length + ' photos';
}
function athleteSummary(slot, rows) {
  const card = slot.closest('.sec-card'), sum = card && card.querySelector('.sec-sum');
  if (!sum || typeof S === 'undefined') return;
  if ((S.secResults[+slot.dataset.idx] || '').trim()) return;
  sum.textContent = mediaLabel(rows);
}

/* ───────────────────────────────────────────────────────────────
   ATHLETE: PICK → PREPARE → UPLOAD → ATTACH
   ─────────────────────────────────────────────────────────────── */
let lastInput = null;
function pickFile(info) {
  // Made inside the tap, so iPhone allows the picker to open.
  if (lastInput) lastInput.remove();
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = 'image/*,video/*';
  input.multiple = true;                        // up to 5 photos at once
  input.style.cssText = 'position:fixed;left:-9999px;top:0;width:1px;height:1px;opacity:0';
  document.body.appendChild(input);
  lastInput = input;
  input.addEventListener('change', () => {
    const files = input.files ? [...input.files] : [];
    input.remove(); if (lastInput === input) lastInput = null;
    if (files.length) addFiles(info, files);
  });
  input.addEventListener('cancel', () => { input.remove(); if (lastInput === input) lastInput = null; });
  input.click();
}

function kindOf(file) {
  const t = (file.type || '').toLowerCase(), n = (file.name || '').toLowerCase();
  if (t.indexOf('video/') === 0 || /\.(mov|mp4|m4v|webm|3gp)$/.test(n)) return 'video';
  if (t.indexOf('image/') === 0 || /\.(jpe?g|png|heic|heif|webp|gif)$/.test(n)) return 'photo';
  return null;
}
function videoType(file) {
  const t = (file.type || '').toLowerCase();
  const e = (((file.name || '').match(/\.([a-z0-9]+)$/i) || [])[1] || '').toLowerCase();
  if (t === 'video/quicktime' || e === 'mov') return { type: 'video/quicktime', ext: 'mov' };
  if (t === 'video/webm' || e === 'webm')     return { type: 'video/webm', ext: 'webm' };
  if (t === 'video/3gpp' || e === '3gp')      return { type: 'video/3gpp', ext: '3gp' };
  return { type: 'video/mp4', ext: 'mp4' };
}

// What was picked → uploads. One video, or photos up to the five a
// section holds. A video replaces a section's photos only by Replace
// on a video; from the paperclip it asks for the photos to go first,
// so nobody loses five photos by tapping the wrong thing.
function addFiles(info, files) {
  const { a, iso, sec } = info, k = sk(a, iso, sec);
  const u = me();
  if (!u || u.id !== a || isCoach()) return;
  const kinds = files.map(kindOf);
  if (kinds.some(x => !x)) { toast('That file can’t be added. Pick a photo or a video.', 'err'); return; }
  const vids = kinds.filter(x => x === 'video').length;
  if (vids && files.length > 1) { toast('Pick one video, or up to ' + MAX_PHOTOS + ' photos', 'err'); return; }

  jobsFor(k).filter(j => j.state === 'err').forEach(j => dropJob(j.id));   // a new pick clears old failures
  const rows = rowsFor(a, iso, sec);
  const photos = rows.filter(r => r.kind === 'photo').length;
  const busy = jobsFor(k).filter(j => j.state !== 'err');

  if (vids) {
    if (busy.length) { toast('Wait for the upload in this section to finish', 'err'); paintKey(k); return; }
    if (photos) { toast('Remove the photos in this section first to add a video', 'err'); paintKey(k); return; }
    enqueue(newJob(info, files[0], 'video'));
    return;
  }
  if (busy.some(j => j.kind === 'video')) { toast('Wait for the video to finish uploading', 'err'); return; }
  const hasVideo = rows.some(r => r.kind === 'video');
  const room = MAX_PHOTOS - (hasVideo ? 0 : photos) - busy.length;
  if (room <= 0) { toast('Up to ' + MAX_PHOTOS + ' photos per section', 'err'); paintKey(k); return; }
  if (files.length > room) toast('Up to ' + MAX_PHOTOS + ' photos per section — adding the first ' + room, 'err');
  files.slice(0, room).forEach(f => enqueue(newJob(info, f, 'photo')));
}

function newJob(info, file, kind) {
  const { a, iso, sec } = info;
  const job = { id: rid(), k: sk(a, iso, sec), a, iso, sec, file, kind, state: 'wait', pct: 0, cancelled: false };
  MD.jobs[job.id] = job;
  return job;
}
// A section's uploads run one after another, in the order picked.
function enqueue(job) {
  const q = MD.queues[job.k] || Promise.resolve();
  MD.queues[job.k] = q.then(() => runJob(job)).catch(() => {});
  paintKey(job.k);
}

async function runJob(job) {
  const { a, iso, sec, k, file, kind } = job;
  if (job.cancelled || !MD.jobs[job.id]) { dropJob(job.id); paintKey(k); return; }
  job.state = 'prep';
  paintKey(k);

  const uploaded = [];
  try {
    const base = a + '/' + iso + '/' + sec + '-' + rid();
    let params;

    if (kind === 'photo') {
      if (file.size > MAX_PHOTO_MB * 1048576) throw fileErr('That photo is ' + mbText(file.size) + ' MB — too big to open. Try a screenshot of it instead.');
      const out = await shrinkPhoto(file);
      if (job.cancelled) throw CANCEL;
      job.preview = URL.createObjectURL(out.blob);
      job.state = 'up'; paintKey(k);
      const path = base + '.jpg';
      await putSmall(path, out.blob, 'image/jpeg');
      uploaded.push(path);
      params = { p_kind: 'photo', p_path: path, p_poster: null, p_mime: 'image/jpeg', p_bytes: out.blob.size,
                 p_duration: null, p_width: out.w, p_height: out.h };
    } else {
      if (file.size > MAX_VIDEO_MB * 1048576) {
        throw fileErr('That video is ' + mbText(file.size) + ' MB — the limit is ' + MAX_VIDEO_MB +
          ' MB. Trim it shorter, or film in 1080p instead of 4K.');
      }
      const meta = await videoMeta(file);
      if (job.cancelled) throw CANCEL;
      if (meta.duration && meta.duration > MAX_VIDEO_SEC + 0.5) {
        throw fileErr('Please trim video to less than ' + MAX_VIDEO_SEC + ' seconds');
      }
      if (meta.poster) job.preview = URL.createObjectURL(meta.poster);
      const vt = videoType(file);
      job.state = 'up'; paintKey(k);
      const path = base + '.' + vt.ext;
      await tusUpload(file, path, vt.type, job);
      uploaded.push(path);
      let poster = null;
      if (meta.poster && !job.cancelled) {
        try { await putSmall(base + '-poster.jpg', meta.poster, 'image/jpeg'); poster = base + '-poster.jpg'; uploaded.push(poster); }
        catch (e) { console.warn('Results media: no still frame saved —', e.message); }
      }
      params = { p_kind: 'video', p_path: path, p_poster: poster, p_mime: vt.type, p_bytes: file.size,
                 p_duration: meta.duration ? Math.round(meta.duration * 100) / 100 : null,
                 p_width: meta.w, p_height: meta.h };
    }

    if (job.cancelled) throw CANCEL;
    job.state = 'save'; paintKey(k);
    const { data, error } = await sb().rpc('td_media_attach', Object.assign({ p_day: iso, p_section: sec }, params));
    if (error) throw error;
    uploaded.length = 0;                                 // they belong to the row now
    const row = data && data.row;
    const old = (data && data.old) || [];
    if (old.length) removeObjects(old);                  // what this replaced
    const d = MD.days[dk(a, iso)] || (MD.days[dk(a, iso)] = { list: [] });
    // Same rule as the database: a video clears the section, a photo clears a video.
    d.list = (d.list || []).filter(r => r.section !== sec || (kind === 'photo' && r.kind === 'photo')).concat(row ? [row] : []);
    if (row) await sign([row]);
    dropJob(job.id);
    paintKey(k);
    afterChange(a, iso);
    if (!jobsFor(k).some(j => j.state !== 'err')) toast(kind === 'video' ? 'Video added' : (photosAdded(a, iso, sec)), 'ok');
  } catch (err) {
    if (uploaded.length) removeObjects(uploaded);
    if (err === CANCEL || job.cancelled) { dropJob(job.id); paintKey(k); return; }
    if (!err.user) console.warn('Results media upload failed:', err);
    job.state = 'err';
    job.err = err.user ? err.message : friendly(err);
    if (/up to 5 photos/i.test(job.err)) job.pickAnother = true;
    else job.pickAnother = !!err.pickAnother;
    paintKey(k);
  }
}
function photosAdded(a, iso, sec) {
  const n = rowsFor(a, iso, sec).length;
  return n > 1 ? n + ' photos added' : 'Photo added';
}

function retryJob(id) {
  const j = MD.jobs[id];
  if (!j || j.state !== 'err') return;
  Object.assign(j, { state: 'wait', err: null, pct: 0, cancelled: false, pickAnother: false });
  if (j.preview) { try { URL.revokeObjectURL(j.preview); } catch (e) {} j.preview = null; }
  enqueue(j);
}
function dropJob(id) {
  const j = MD.jobs[id];
  if (!j) return;
  if (j.preview) { try { URL.revokeObjectURL(j.preview); } catch (e) {} }
  delete MD.jobs[id];
}
function cancelJob(id) {
  const j = MD.jobs[id];
  if (!j) return;
  if (j.state === 'err' || j.state === 'wait') { j.cancelled = true; dropJob(id); paintKey(j.k); return; }
  j.cancelled = true;
  if (j.xhr) { try { j.xhr.abort(); } catch (e) {} }
  if (j.wake) j.wake();
}

async function putSmall(path, blob, type) {
  const { error } = await sb().storage.from(BUCKET).upload(path, blob, { contentType: type, upsert: false, cacheControl: '3600' });
  if (error) throw error;
}

function removeObjects(paths) {
  const client = sb(), list = (paths || []).filter(Boolean);
  if (!client || !list.length) return Promise.resolve();
  const runs = [];
  for (let i = 0; i < list.length; i += 100) {
    runs.push(client.storage.from(BUCKET).remove(list.slice(i, i + 100))
      .then(({ error }) => { if (error) console.warn('Results media: couldn’t delete files —', error.message); })
      .catch(e => console.warn('Results media: couldn’t delete files —', e.message)));
  }
  return Promise.all(runs);
}

/* ── Photos: shrink on the phone ──────────────────── */
// Redrawing it also leaves behind the photo's hidden details, location included.
function loadImage(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => resolve({ img, url });
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(fileErr('Couldn’t open that photo. Try a JPEG or PNG — or take a screenshot of it and add that.'));
    };
    img.src = url;
  });
}
function canvasBlob(c, q) {
  return new Promise((res, rej) => c.toBlob(b => b ? res(b) : rej(new Error('Couldn’t process that image')), 'image/jpeg', q));
}
async function shrinkPhoto(file) {
  const { img, url } = await loadImage(file);
  try {
    const w0 = img.naturalWidth, h0 = img.naturalHeight;
    if (!w0 || !h0) throw fileErr('Couldn’t open that photo.');
    const s = Math.min(1, PHOTO_PX / Math.max(w0, h0));
    const w = Math.max(1, Math.round(w0 * s)), h = Math.max(1, Math.round(h0 * s));
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, h);      // transparent PNGs get a white background
    ctx.drawImage(img, 0, 0, w, h);
    const blob = await canvasBlob(c, PHOTO_Q);
    c.width = c.height = 0;                                  // hand the memory back (iPhone is strict)
    return { blob, w, h };
  } finally { URL.revokeObjectURL(url); }
}

/* ── Videos: length, size and a still frame ────────── */
async function frameJpeg(v) {
  const w0 = v.videoWidth, h0 = v.videoHeight;
  if (!w0 || !h0) return null;
  const s = Math.min(1, POSTER_PX / Math.max(w0, h0));
  const c = document.createElement('canvas');
  c.width = Math.round(w0 * s); c.height = Math.round(h0 * s);
  c.getContext('2d').drawImage(v, 0, 0, c.width, c.height);
  try { return await canvasBlob(c, POSTER_Q); } finally { c.width = c.height = 0; }
}
function videoMeta(file) {
  return new Promise(resolve => {
    const url = URL.createObjectURL(file);
    const v = document.createElement('video');
    v.muted = true; v.defaultMuted = true; v.playsInline = true; v.preload = 'auto';
    v.setAttribute('muted', ''); v.setAttribute('playsinline', '');
    v.style.cssText = 'position:fixed;left:-9999px;top:0;width:2px;height:2px;opacity:0;pointer-events:none';
    let done = false, nudged = false, grabbing = false, t2 = null;
    const facts = () => ({
      duration: isFinite(v.duration) && v.duration > 0 ? v.duration : null,
      w: v.videoWidth || null, h: v.videoHeight || null,
    });
    const finish = poster => {
      if (done) return;
      done = true; clearTimeout(t1); clearTimeout(t2);
      const out = Object.assign(facts(), { poster: poster || null });
      try { v.pause(); v.removeAttribute('src'); v.load(); } catch (e) {}
      v.remove(); URL.revokeObjectURL(url);
      resolve(out);
    };
    const grab = async () => {
      if (done || grabbing) return;
      grabbing = true;
      let p = null;
      try { p = await frameJpeg(v); } catch (e) {}
      finish(p);
    };
    const t1 = setTimeout(() => finish(null), 10000);
    v.addEventListener('loadedmetadata', () => {
      try { v.currentTime = Math.min(0.15, (isFinite(v.duration) ? v.duration : 1) / 2); } catch (e) {}
      // iPhone sometimes won't draw a frame until the video has played a moment.
      t2 = setTimeout(() => {
        if (done || nudged) return;
        nudged = true;
        try { const p = v.play(); if (p && p.then) p.then(() => v.pause()).catch(() => {}); } catch (e) {}
      }, 1500);
    });
    v.addEventListener('seeked', grab);
    v.addEventListener('timeupdate', () => { if (nudged) grab(); });
    v.addEventListener('error', () => finish(null));
    document.body.appendChild(v);
    v.src = url;
    try { v.load(); } catch (e) {}
  });
}

/* ── Resumable upload (tus) ───────────────────────── */
// Straight to Supabase's storage server, 6 MB at a time. If a piece
// fails it asks the server how much arrived and carries on from there.
function storageBase() {
  const u = String(window.SB_URL || '').replace(/\/+$/, '');
  const m = /^https:\/\/([a-z0-9]+)\.supabase\.co$/i.exec(u);
  return m ? 'https://' + m[1] + '.storage.supabase.co' : u;
}
async function authHeaders() {
  const { data } = await sb().auth.getSession();
  const session = data && data.session;
  if (!session) throw userErr('You’ve been signed out. Sign in again, then add it again.');
  return { authorization: 'Bearer ' + session.access_token, apikey: window.SB_KEY };
}
const b64 = s => btoa(unescape(encodeURIComponent(s)));
function serverMsg(text) {
  try { const j = JSON.parse(text); return j.message || j.error || ''; } catch (e) { return String(text || '').slice(0, 160); }
}
function pause(ms, job) {
  return new Promise(res => {
    const done = () => { clearTimeout(t); job.wake = null; res(); };
    const t = setTimeout(done, ms);
    job.wake = done;
  });
}

async function tusUpload(file, path, type, job) {
  const endpoint = storageBase() + '/storage/v1/upload/resumable';
  const meta = [['bucketName', BUCKET], ['objectName', path], ['contentType', type], ['cacheControl', '3600']]
    .map(([k, v]) => k + ' ' + b64(v)).join(',');
  let res;
  try {
    res = await fetch(endpoint, {
      method: 'POST',
      headers: Object.assign(await authHeaders(), {
        'Tus-Resumable': '1.0.0', 'Upload-Length': String(file.size), 'Upload-Metadata': meta, 'x-upsert': 'false',
      }),
    });
  } catch (e) { throw userErr('No connection. Check your signal, then tap Try again.'); }
  if (res.status !== 201) {
    const msg = serverMsg(await res.text().catch(() => ''));
    throw new Error(msg || 'Upload refused (HTTP ' + res.status + ')');
  }
  const loc = res.headers.get('Location');
  if (!loc) throw new Error('The upload server didn’t say where to send the video');
  job.tusUrl = new URL(loc, endpoint).href;

  let offset = 0, fails = 0;
  while (offset < file.size) {
    if (job.cancelled) throw CANCEL;
    try {
      offset = await tusPatch(job, file, offset);
      fails = 0;
      if (job.state !== 'up') { job.state = 'up'; paintKey(job.k); }
    } catch (e) {
      if (e === CANCEL || job.cancelled) throw CANCEL;
      if (e.fatal) throw e;
      if (++fails > 8) throw userErr('The upload keeps dropping out. Check your connection, then tap Try again.');
      job.state = 'retry'; paintKey(job.k);
      await pause(Math.min(20000, 1500 * Math.pow(2, fails - 1)), job);   // or sooner, when the phone is back online
      if (job.cancelled) throw CANCEL;
      try { offset = await tusOffset(job); } catch (e2) { if (e2.fatal) throw e2; }
    }
  }
}

async function tusPatch(job, file, offset) {
  const hdrs = await authHeaders();
  const end = Math.min(offset + CHUNK, file.size);
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    job.xhr = xhr;
    xhr.open('PATCH', job.tusUrl);
    Object.keys(hdrs).forEach(h => xhr.setRequestHeader(h, hdrs[h]));
    xhr.setRequestHeader('Tus-Resumable', '1.0.0');
    xhr.setRequestHeader('Upload-Offset', String(offset));
    xhr.setRequestHeader('Content-Type', 'application/offset+octet-stream');
    xhr.timeout = 120000;
    xhr.upload.onprogress = ev => { job.pct = (offset + (ev.loaded || 0)) / file.size; paintBarJob(job); };
    xhr.onload = () => {
      job.xhr = null;
      if (xhr.status === 204 || xhr.status === 200) {
        const n = parseInt(xhr.getResponseHeader('Upload-Offset'), 10);
        const next = isFinite(n) ? n : end;
        job.pct = next / file.size; paintBarJob(job);
        resolve(next);
        return;
      }
      const err = new Error(serverMsg(xhr.responseText) || 'Upload failed (HTTP ' + xhr.status + ')');
      // 4xx means the server won't take it, except the ones worth retrying.
      err.fatal = xhr.status >= 400 && xhr.status < 500 && [401, 408, 409, 423, 429].indexOf(xhr.status) === -1;
      reject(err);
    };
    xhr.onerror = () => { job.xhr = null; reject(new Error('network')); };
    xhr.ontimeout = () => { job.xhr = null; reject(new Error('network')); };
    xhr.onabort = () => { job.xhr = null; reject(CANCEL); };
    xhr.send(file.slice(offset, end));
  });
}

async function tusOffset(job) {
  const res = await fetch(job.tusUrl, {
    method: 'HEAD', cache: 'no-store',
    headers: Object.assign(await authHeaders(), { 'Tus-Resumable': '1.0.0' }),
  });
  if (res.status === 404 || res.status === 410) {
    const e = userErr('That upload expired. Tap Try again to start it over.'); e.fatal = true; throw e;
  }
  if (!res.ok) throw new Error('HTTP ' + res.status);
  const n = parseInt(res.headers.get('Upload-Offset'), 10);
  if (!isFinite(n)) throw new Error('No offset');
  return n;
}

/* ── Keep the screen on while something uploads ────── */
let wl = null, wlAsking = false;
async function syncWake() {
  const busy = Object.values(MD.jobs).some(j => j.state !== 'err');
  try {
    if (busy && !wl && !wlAsking && 'wakeLock' in navigator && document.visibilityState === 'visible') {
      wlAsking = true;
      wl = await navigator.wakeLock.request('screen');
      wl.addEventListener('release', () => { wl = null; });
    } else if (!busy && wl) {
      const w = wl; wl = null; await w.release();
    }
  } catch (e) { wl = null; }
  wlAsking = false;
}
function uploading() { return Object.values(MD.jobs).some(j => j.state !== 'err'); }

/* ── Upload strip ─────────────────────────────────── */
// Shown only while the section being uploaded to is off screen: another
// tab, another day, or scrolled away. Its own card already shows progress.
let strip = null, stripQueued = false;
function stripEl() {
  if (strip) return strip;
  const app = document.getElementById('s-app');
  if (!app) return null;
  strip = document.createElement('div');
  strip.className = 'md-strip';
  strip.setAttribute('role', 'status');
  strip.innerHTML = '<button type="button" class="md-strip-in"><span class="md-strip-dot"></span>' +
    '<span class="md-strip-txt"></span><span class="md-strip-line"></span></button>';
  strip.addEventListener('click', () => { if (strip.job) goToJob(strip.job); });
  app.appendChild(strip);
  return strip;
}
function slotOnScreen(job) {
  const app = document.getElementById('s-app'), day = document.getElementById('v-day');
  if (!app || !app.classList.contains('active') || !day || !day.classList.contains('active')) return false;
  if (typeof S === 'undefined' || S.selDate !== job.iso) return false;
  const s = slotsFor('[data-k="' + job.k + '"]')[0];
  if (!s) return false;
  const r = s.getBoundingClientRect();
  return r.height > 0 && r.bottom > 60 && r.top < window.innerHeight - 70;
}
function syncStrip() {
  if (stripQueued) return;
  stripQueued = true;
  requestAnimationFrame(() => { stripQueued = false; drawStrip(); });
}
function drawStrip() {
  const u = me();
  const jobs = Object.values(MD.jobs).filter(j => u && j.a === u.id);
  jobs.forEach(j => { if (j.state === 'err' && slotOnScreen(j)) j.seen = true; });   // a failure, once seen, stops nagging
  const active = jobs.filter(j => j.state !== 'err');
  const failed = jobs.filter(j => j.state === 'err' && !j.seen);
  const show = (active.length && !active.every(slotOnScreen)) || failed.length;
  const el = show ? stripEl() : strip;
  document.body.classList.toggle('md-strip-on', !!show);
  if (!el) return;
  el.classList.toggle('on', !!show);
  if (!show) { el.job = null; return; }

  let st, txt, pct = 0;
  if (active.length) {
    const what = active.length > 1 ? active.length + (active.every(j => j.kind === 'photo') ? ' photos' : ' files') : active[0].kind;
    const bytes = active.reduce((n, j) => n + (j.file ? j.file.size : 0), 0) || 1;
    pct = active.reduce((n, j) => n + (j.file ? j.file.size : 0) * (j.state === 'save' ? 1 : j.pct || 0), 0) / bytes;
    st = active.some(j => j.state === 'retry') ? 'retry' : 'up';
    txt = st === 'retry' ? 'Reconnecting…'
        : active.every(j => j.state === 'save') ? 'Saving ' + what + '…'
        : active.every(j => j.state === 'prep') ? 'Preparing ' + what + '…'
        : 'Uploading ' + what + (pct > 0.01 ? ' · ' + Math.floor(pct * 100) + '%' : '');
    el.job = active[0];
  } else {
    st = 'err';
    txt = (failed[0].kind === 'video' ? 'Video' : 'Photo') + ' not added · Tap to see why';
    el.job = failed[0];
  }
  el.dataset.st = st;
  el.querySelector('.md-strip-txt').textContent = txt;
  el.querySelector('.md-strip-line').style.width = Math.round(Math.max(0.02, pct) * 100) + '%';
}
function goToJob(job) {
  const reveal = () => {
    const s = slotsFor('[data-k="' + job.k + '"]')[0];
    if (!s) return;
    const card = s.closest('.sec-card');
    if (card) card.classList.add('open');
    s.scrollIntoView({ behavior: 'smooth', block: 'center' });
    syncStrip();
  };
  const day = document.getElementById('v-day');
  if (day && day.classList.contains('active') && S.selDate === job.iso) { reveal(); return; }
  // Back to the day as it was left (typing included) if that's where it was, else open it.
  if (S.lastTrain && S.lastTrain.route === 'day' && S.lastTrain.date === job.iso && !S.trainStale && window.TD_TABS) window.TD_TABS.go('train');
  else if (typeof navTo === 'function') navTo('day', { date: job.iso });
  setTimeout(reveal, 150);
}

/* ───────────────────────────────────────────────────────────────
   REMOVE + KEEP + VIEWING PHOTOS
   ─────────────────────────────────────────────────────────────── */
async function removeRow(a, iso, sec, id) {
  const row = rowsFor(a, iso, sec).find(r => r.id === id);
  if (!row) return;
  const { data, error } = await sb().rpc('td_media_remove', { p_id: row.id });
  if (error) { toast('Couldn’t remove it: ' + friendly(error), 'err'); paintDay(a, iso); return; }
  removeObjects(Array.isArray(data) ? data : [row.path, row.poster_path]);
  const d = MD.days[dk(a, iso)];
  if (d && d.list) d.list = d.list.filter(r => r.id !== row.id);
  paintDay(a, iso);
  afterChange(a, iso);
  toast(row.kind === 'video' ? 'Video removed' : 'Photo removed', 'ok');
}

// Keep works on the whole section: the video, or all its photos.
async function toggleKeep(a, iso, sec, btn) {
  const rows = rowsFor(a, iso, sec);
  if (!rows.length) return;
  const keep = rows.some(r => r.expires_at);
  btn.disabled = true;
  const results = await Promise.all(rows.map(r => sb().rpc('td_media_keep', { p_id: r.id, p_keep: keep })));
  btn.disabled = false;
  const bad = results.find(x => x.error);
  results.forEach((x, i) => { if (!x.error) rows[i].expires_at = x.data || null; });
  paintDay(a, iso);
  if (bad) { toast('Couldn’t change that: ' + friendly(bad.error), 'err'); return; }
  toast(keep ? 'Kept — won’t auto-delete' : 'Will delete ' + shortDate(rows[0].expires_at), 'ok');
}

// Full-screen photos; with several, swipe or tap the arrows.
function zoom(urls, start) {
  urls = urls.filter(Boolean);
  if (!urls.length) return;
  let i = Math.max(0, Math.min(start || 0, urls.length - 1));
  const lb = document.createElement('div');
  lb.className = 'md-lb';
  lb.innerHTML = '<img alt="">' +
    (urls.length > 1 ? '<button type="button" class="md-lb-nav prev" aria-label="Previous photo">‹</button>' +
                       '<button type="button" class="md-lb-nav next" aria-label="Next photo">›</button>' +
                       '<div class="md-lb-n"></div>' : '') +
    '<button type="button" class="md-lb-x" aria-label="Close">✕</button>';
  const img = lb.querySelector('img'), n = lb.querySelector('.md-lb-n');
  const show = () => { img.src = urls[i]; if (n) n.textContent = (i + 1) + ' / ' + urls.length; };
  const go = d => { i = (i + d + urls.length) % urls.length; show(); };
  lb.go = go;
  lb.addEventListener('click', e => {
    if (e.target.closest('.prev')) { go(-1); return; }
    if (e.target.closest('.next')) { go(1); return; }
    lb.remove();
  });
  let x0 = null;
  lb.addEventListener('touchstart', e => { x0 = e.touches[0].clientX; }, { passive: true });
  lb.addEventListener('touchend', e => {
    if (x0 == null || urls.length < 2) return;
    const dx = e.changedTouches[0].clientX - x0; x0 = null;
    if (Math.abs(dx) > 40) { e.preventDefault(); go(dx < 0 ? 1 : -1); }
  });
  show();
  document.body.appendChild(lb);
}
document.addEventListener('keydown', e => {
  const lb = document.querySelector('.md-lb');
  if (!lb) return;
  if (e.key === 'Escape') lb.remove();
  else if (e.key === 'ArrowRight' && lb.go) lb.go(1);
  else if (e.key === 'ArrowLeft' && lb.go) lb.go(-1);
});

function arm(btn, text) {
  const was = btn.innerHTML;
  btn.dataset.armed = '1';
  btn.classList.add('armed');
  btn.textContent = text;
  setTimeout(() => {
    if (btn.isConnected && btn.dataset.armed) { delete btn.dataset.armed; btn.classList.remove('armed'); btn.innerHTML = was; }
  }, 3500);
}

document.addEventListener('click', e => {
  const b = e.target.closest && e.target.closest('[data-md]');
  if (!b) return;
  const card = b.closest('.sec-card');
  const slot = b.closest('.md-slot') || (card && card.querySelector('.md-slot'));
  if (!slot) return;
  const { a, iso, sec, mode } = slot.dataset;
  const act = b.dataset.md;
  if (act === 'add' || act === 'replace') { if (mode === 'athlete') pickFile({ a, iso, sec }); return; }
  if (act === 'cancel') { cancelJob(b.dataset.job); return; }
  if (act === 'retry')  { retryJob(b.dataset.job); return; }
  if (act === 'remove') {
    const small = b.classList.contains('md-th-x');
    if (!b.dataset.armed) { arm(b, small ? 'Remove?' : (mode === 'coach' ? 'Tap again to delete' : 'Tap again to remove')); return; }
    b.disabled = true;
    removeRow(a, iso, sec, b.dataset.id);
    return;
  }
  if (act === 'keep')   { toggleKeep(a, iso, sec, b); return; }
  if (act === 'zoom') {
    const photos = rowsFor(a, iso, sec).filter(r => r.kind === 'photo');
    zoom(photos.map(r => urlOf(r.path)), photos.findIndex(r => r.id === b.dataset.id));
    return;
  }
  if (act === 'reload') { if (MD.days[dk(a, iso)]) MD.days[dk(a, iso)].list = null; loadDay(a, iso); }
});

/* ───────────────────────────────────────────────────────────────
   KNOCK-ON EFFECTS IN THE ATHLETE'S DAY
   ─────────────────────────────────────────────────────────────── */
function dayHasMedia(a, iso) {
  const d = MD.days[dk(a, iso)];
  return !!(d && d.list && d.list.length) ||
    Object.values(MD.jobs).some(j => j.a === a && j.iso === iso && j.state !== 'err');
}

function afterChange(a, iso) {
  const u = me();
  if (!u || isCoach() || u.id !== a || typeof S === 'undefined' || S.selDate !== iso) return;
  window.refreshProgress();
  // A day with a photo or video on it is a logged day: it can't be moved.
  if (dayHasMedia(a, iso)) {
    document.querySelectorAll('#d-content [onclick*="openMovePicker"]').forEach(btn => {
      const wrap = btn.parentElement;
      if (wrap && wrap.parentElement && wrap.parentElement.id === 'd-content') wrap.remove(); else btn.remove();
    });
  }
}

/* ───────────────────────────────────────────────────────────────
   COACH: CALENDAR MARKS + DAILY CLEAN-UP
   ─────────────────────────────────────────────────────────────── */
function applyMarks(marks, y, mo) {
  const grid = document.querySelector('#detail-body .cal-grid');
  if (!grid) return;
  let any = false;
  grid.querySelectorAll('.cc').forEach(cell => {
    const n = cell.querySelector('.cn');
    if (!n || cell.classList.contains('emp')) return;
    const iso = y + '-' + pad(mo + 1) + '-' + pad(parseInt(n.textContent, 10));
    cell.classList.toggle('md-has', !!marks[iso]);
    cell.classList.toggle('md-vid', marks[iso] === 'video');
    if (marks[iso]) any = true;
  });
  const legend = document.querySelector('#detail-body .cal-legend');
  if (legend && any && !legend.querySelector('.md-leg')) {
    legend.insertAdjacentHTML('beforeend', '<div class="leg md-leg"><span class="md-leg-ic"></span>Photo / video</div>');
  }
}
async function markMonth() {
  const a = coachAthlete(), client = sb();
  if (!a || !client || typeof ADM === 'undefined' || !ADM.detailMonth) return;
  const m = ADM.detailMonth, y = m.getFullYear(), mo = m.getMonth();
  const first = isoOf(new Date(y, mo, 1)), last = isoOf(new Date(y, mo + 1, 0));
  const key = a + '|' + first;
  if (MD.marks[key]) applyMarks(MD.marks[key], y, mo);
  const { data, error } = await client.from('td_result_media').select('day,kind,expires_at')
    .eq('athlete_id', a).gte('day', first).lte('day', last);
  if (error) return;
  const marks = {};
  (data || []).filter(live).forEach(r => { marks[r.day] = marks[r.day] === 'video' || r.kind === 'video' ? 'video' : 'photo'; });
  MD.marks[key] = marks;
  if (coachAthlete() === a && ADM.detailMonth.getFullYear() === y && ADM.detailMonth.getMonth() === mo) applyMarks(marks, y, mo);
}

let sweeping = false;
async function sweep() {
  if (!isCoach() || sweeping || !sb()) return;
  let last = 0;
  try { last = +localStorage.getItem(SWEEP_KEY) || 0; } catch (e) {}
  if (Date.now() - last < SWEEP_EVERY_MS) return;
  sweeping = true;
  try {
    for (let round = 0; round < 10; round++) {
      const { data, error } = await sb().rpc('td_media_sweep', { p_limit: 200 });
      if (error) { console.warn('Results media clean-up:', error.message); return; }
      const names = (data || []).map(r => (r && typeof r === 'object') ? r.obj : r).filter(Boolean);
      if (names.length) await removeObjects(names);
      if (names.length < 200) break;
    }
    try { localStorage.setItem(SWEEP_KEY, String(Date.now())); } catch (e) {}
  } finally { sweeping = false; }
}

/* ───────────────────────────────────────────────────────────────
   HOOKS INTO THE APP
   ─────────────────────────────────────────────────────────────── */
function hook() {
  // Athlete: a slot in every section card.
  const _build = window.buildSecCard;
  window.buildSecCard = function (text, idx) {
    const card = _build.apply(this, arguments);
    try {
      const u = me();
      if (u && !isCoach() && S.selDate) {
        const body = card.querySelector('.sec-body');
        if (body) {
          // Paperclip inside the results box: wrap the box so it can sit in its corner.
          const ta = body.querySelector('.res-ta');
          if (ta) {
            const wrap = document.createElement('div');
            wrap.className = 'md-ta-wrap';
            ta.parentNode.insertBefore(wrap, ta);
            wrap.appendChild(ta);
            wrap.insertAdjacentHTML('beforeend',
              '<button type="button" class="md-clip" data-md="add" hidden aria-label="Attach photos or a video" ' +
              'title="Attach up to ' + MAX_PHOTOS + ' photos or one video (up to ' + MAX_VIDEO_SEC + ' seconds)">' + ICON.clip + '</button>');
          }
          const slot = makeSlot('athlete', u.id, S.selDate, idx);
          body.appendChild(slot);
          paint(slot);
        }
      }
    } catch (e) { console.warn('Results media:', e); }
    return card;
  };

  // Coach: the same, under the athlete's result.
  const _abuild = window.adminBuildSecCard;
  if (typeof _abuild === 'function') {
    window.adminBuildSecCard = function (text, idx, blockLabel, secIdx, day) {
      const card = _abuild.apply(this, arguments);
      try {
        const a = coachAthlete();
        if (a && day && day.isoDate) {
          const body = card.querySelector('.sec-body');
          const slot = makeSlot('coach', a, day.isoDate, idx);
          const box = body && body.querySelector('.adm-result-box');
          if (box) box.after(slot); else if (body) body.appendChild(slot);
          paint(slot);
        }
      } catch (e) { console.warn('Results media:', e); }
      return card;
    };
  }

  // Opening a day fetches what's on it.
  const _open = window._openDay;
  window._openDay = function (iso) {
    const r = _open.apply(this, arguments);
    const u = me();
    if (u && !isCoach()) loadDay(u.id, iso);
    return r;
  };
  const _aopen = window.adminOpenDay;
  if (typeof _aopen === 'function') {
    window.adminOpenDay = function (iso) {
      const r = _aopen.apply(this, arguments);
      const a = coachAthlete();
      if (a) loadDay(a, iso);
      return r;
    };
  }

  const _detail = window.renderDetailBody;
  if (typeof _detail === 'function') {
    window.renderDetailBody = function () {
      const r = _detail.apply(this, arguments);
      markMonth();
      return r;
    };
  }

  // "Logged 3 of 5" counts a section with only a photo or video.
  window.refreshProgress = function () {
    const el = document.getElementById('day-progress');
    const day = S.dayMap[S.selDate];
    if (!el || !day || !day.blocks) return;
    const total = day.blocks.reduce((n, b) => n + b.sections.length, 0);
    const u = me();
    let done = 0;
    for (let i = 0; i < total; i++) {
      if ((S.secResults[i] || '').trim() || (u && rowsFor(u.id, S.selDate, alpha(i)).length)) done++;
    }
    el.innerHTML = done >= total && total > 0 ? '✓ &nbsp;All ' + total + ' logged' : 'Logged ' + done + ' of ' + total;
  };

  const _sum = window.updateSecSummary;
  if (typeof _sum === 'function') {
    window.updateSecSummary = function (idx) {
      _sum.apply(this, arguments);
      const u = me();
      if (!u || !S.selDate || (S.secResults[idx] || '').trim()) return;
      const label = mediaLabel(rowsFor(u.id, S.selDate, alpha(idx)));
      const card = document.querySelectorAll('#d-content .sec-card')[idx];
      const sum = card && card.querySelector('.sec-sum');
      if (label && sum) sum.textContent = label;
    };
  }

  // A day with media on it stays put.
  const _move = window.openMovePicker;
  if (typeof _move === 'function') {
    window.openMovePicker = function (iso) {
      const u = me();
      if (u && dayHasMedia(u.id, iso)) { toast('Remove the photos or video on this day before moving it', 'err'); return; }
      return _move.apply(this, arguments);
    };
  }

  // Coach panel: tidy up once a day.
  const _route = window.applyRoute;
  window.applyRoute = function (route) {
    const r = _route.apply(this, arguments);
    if (route === 'admin') setTimeout(sweep, 4000);
    syncStrip();
    return r;
  };

  // The strip follows the athlete around: scrolling, switching tabs.
  window.addEventListener('scroll', syncStrip, { passive: true });
  window.addEventListener('resize', syncStrip);
  document.addEventListener('click', () => setTimeout(syncStrip, 60), true);

  // Signing out drops everything, uploads included.
  ['doLogout', 'doAdminLogout'].forEach(fn => {
    const orig = window[fn];
    if (typeof orig !== 'function') return;
    window[fn] = function () {
      Object.keys(MD.jobs).forEach(k => { cancelJob(k); dropJob(k); });
      MD.days = {}; MD.urls = {}; MD.marks = {}; MD.queues = {};
      return orig.apply(this, arguments);
    };
  });

  // Back from the lock screen or another app: pick uploads straight back
  // up, and refresh any viewing links that are about to run out.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') return;
    Object.values(MD.jobs).forEach(j => { if (j.wake) j.wake(); });
    syncWake();
    syncStrip();
    refreshLinks();
  });
  window.addEventListener('online', () => Object.values(MD.jobs).forEach(j => { if (j.wake) j.wake(); }));
  window.addEventListener('beforeunload', e => { if (uploading()) { e.preventDefault(); e.returnValue = ''; } });
}

async function refreshLinks() {
  const slots = slotsFor('');
  const rows = [];
  new Set(slots.map(s => s.dataset.day)).forEach(d => { const x = MD.days[d]; if (x && x.list) rows.push(...x.list); });
  if (!rows.length) return;
  await sign(rows);
  slots.forEach(paint);
}

/* ───────────────────────────────────────────────────────────────
   GO
   ─────────────────────────────────────────────────────────────── */
if (typeof S === 'undefined' || typeof applyRoute !== 'function' || typeof buildSecCard !== 'function') {
  console.warn('td-media.js must load after the main script in index.html');
  return;
}
const st = document.createElement('style');
st.id = 'td-media-css';
st.textContent = CSS;
document.head.appendChild(st);
hook();

window.TD_MEDIA = { state: () => MD, reload: loadDay, sweep: () => { try { localStorage.removeItem(SWEEP_KEY); } catch (e) {} return sweep(); } };
})();
