/* ═══════════════════════════════════════════════════════════════
   TRAINDERIVE — Chat screen that stays put
   ───────────────────────────────────────────────────────────────
   An add-on. Load it AFTER td-chat.js (and td-leaderboard.js), just
   above </body>:

       <script src="td-chat.js?v=3"></script>
       <script src="td-leaderboard.js?v=1"></script>
       <script src="td-chat-layout.js?v=1"></script>

   Athlete, with a conversation open:
   • The chat's name, back button and the 🏆 leaderboard bar stay at
     the top. The message box stays at the bottom, above the tab bar.
   • Only the messages scroll, in between.
   • While typing, the conversation fills the space above the keyboard
     (the tab bar already steps aside), so the message box sits right
     on top of the keyboard and the chat's name stays in view.

   Why: the page used to scroll as a whole and relied on "sticky"
   positioning for the header and message box. On phones the app's
   main area clips sideways overflow, which switches sticky off, so
   both scrolled away. Here the open conversation is its own fixed
   panel instead, sized to the part of the screen you can see.

   The coach's chat already scrolls this way and isn't touched.
   ═══════════════════════════════════════════════════════════════ */
(function () {
'use strict';
if (window.TD_CHAT_LAYOUT) return;

const CSS = `
html.chp-on, html.chp-on body { overflow:hidden; overscroll-behavior:none; }
html.chp-on .ch-wrap.athlete .ch-thread {
  position:fixed; z-index:150; left:0; right:0; margin:0 auto;
  top:var(--chp-top, 60px); height:var(--chp-h, 70vh); min-height:0;
  max-width:calc(var(--col, 780px) + 2 * var(--gut));
  padding:0 calc(var(--gut) + env(safe-area-inset-right, 0px)) 0 calc(var(--gut) + env(safe-area-inset-left, 0px));
  display:flex; flex-direction:column; background:var(--wash);
}
html.chp-on .ch-wrap.athlete .ch-th-hd {
  position:relative; top:auto; flex-shrink:0;
}
html.chp-on .ch-wrap.athlete .ch-msgs {
  flex:1 1 auto; min-height:0; overflow-y:auto; -webkit-overflow-scrolling:touch; overscroll-behavior:contain;
  margin:0 calc(-1 * var(--gut)); padding:8px var(--gut) 12px;
}
html.chp-on .ch-wrap.athlete .ch-compose,
html.chp-on body.ch-typing .ch-wrap.athlete .ch-compose {
  position:relative; bottom:auto; flex-shrink:0; padding-bottom:10px;
}
`;

const $ = (sel, root) => (root || document).querySelector(sel);
const chat = () => (window.TD_CHAT && window.TD_CHAT.state) ? window.TD_CHAT.state() : null;
const wrap = () => $('#v-chat .ch-wrap.athlete');
const msgs = () => { const w = wrap(); return w && $('.ch-msgs', w); };

// An athlete has a conversation open on the Chat tab.
function threadOpen() {
  const w = wrap(), v = document.getElementById('v-chat'), app = document.getElementById('s-app');
  return !!(w && v && app && app.classList.contains('active') && v.classList.contains('active') &&
            w.classList.contains('is-thread'));
}

// td-chat.js scrolls the whole page for athletes. With the panel on,
// the messages scroll instead, so point it there.
function patchScroller() {
  const st = chat(), view = st && st.view;
  if (!view || view.mode !== 'athlete' || view.__chpPatched) return;
  const page = view.scroller || document.scrollingElement || document.documentElement;
  try {
    Object.defineProperty(view, 'scroller', {
      configurable: true, enumerable: true,
      get: () => (document.documentElement.classList.contains('chp-on') && msgs()) || page,
    });
    view.__chpPatched = true;
  } catch (e) { /* leave it as it was */ }
}

let wasOn = false;
function layout() {
  patchScroller();
  const on = threadOpen();
  const root = document.documentElement;
  root.classList.toggle('chp-on', on);
  if (!on) { wasOn = false; return; }

  const m = msgs();
  const atBottom = !wasOn || !m || (m.scrollHeight - m.scrollTop - m.clientHeight < 60);

  const vv = window.visualViewport;
  const vTop = vv ? vv.offsetTop : 0;
  const vBot = vv ? vv.offsetTop + vv.height : window.innerHeight;
  const typing = document.body.classList.contains('ch-typing');

  let top, bottom;
  if (typing) {
    // Keyboard up: use everything that's visible.
    top = vTop;
    bottom = vBot;
  } else {
    const hd = $('#s-app .app-hd');
    const hdBottom = hd ? hd.getBoundingClientRect().bottom + 3 : 0;      // + the gradient line
    const bar = $('.tabbar');
    const barTop = bar && getComputedStyle(bar).display !== 'none' ? bar.getBoundingClientRect().top : vBot;
    top = Math.max(hdBottom, vTop);
    bottom = Math.min(barTop, vBot);
  }
  root.style.setProperty('--chp-top', Math.round(top) + 'px');
  root.style.setProperty('--chp-h', Math.max(180, Math.round(bottom - top)) + 'px');

  // Keep the newest message in view when the panel opens or the keyboard comes up.
  if (m && atBottom) m.scrollTop = m.scrollHeight;
  wasOn = true;
}

let queued = false;
function later() {
  if (queued) return;
  queued = true;
  requestAnimationFrame(() => { queued = false; layout(); });
}

function hook() {
  const mo = new MutationObserver(later);
  const watch = el => { if (el) mo.observe(el, { attributes: true, attributeFilter: ['class'] }); };
  watch(document.body);
  watch(document.getElementById('s-app'));
  watch(document.getElementById('v-chat'));
  watch(wrap());

  if (window.visualViewport) {
    window.visualViewport.addEventListener('resize', later);
    window.visualViewport.addEventListener('scroll', later);
  }
  window.addEventListener('resize', later);
  window.addEventListener('orientationchange', () => setTimeout(layout, 300));

  // td-chat.js scrolls the page to the top when a conversation opens
  // or closes; with the panel that's harmless, but keep the page there
  // so the header measures right.
  const _applyRoute = window.applyRoute;
  if (typeof _applyRoute === 'function') {
    window.applyRoute = function () {
      const r = _applyRoute.apply(this, arguments);
      later();
      return r;
    };
  }
}

/* ── Go ──────────────────────────────────────────── */
if (!wrap()) {
  console.warn('td-chat-layout.js: load it after td-chat.js');
  return;
}
const st = document.createElement('style');
st.id = 'td-chat-layout-css';
st.textContent = CSS;
document.head.appendChild(st);
hook();
layout();
// Sign-in and the chat's own start-up finish after this file loads.
let tries = 0;
const boot = setInterval(() => { patchScroller(); if ((chat() && chat().view) || ++tries > 40) clearInterval(boot); }, 250);

window.TD_CHAT_LAYOUT = { layout };
})();
