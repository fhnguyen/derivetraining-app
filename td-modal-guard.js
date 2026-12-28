/* ═══════════════════════════════════════════════════════════════
   TRAINDERIVE — Windows that don't close by accident
   ───────────────────────────────────────────────────────────────
   An add-on. Load it just above </body>, with the others (the order
   doesn't matter):

       <script src="td-modal-guard.js?v=1"></script>

   • A window with something to fill in (edit athlete, leaderboard
     workout, log a score, team, new week, passwords…) no longer closes
     when you click or tap outside it. Use ✕, Cancel or Save.
   • Pressing inside any window and letting go outside it, like when
     selecting text, never closes it.
   • Windows with nothing to lose (leaderboard, search, % calculator,
     athlete menu, delete confirmations) still close with a click outside.

   It covers every window in the app that uses the .modal-bg style,
   including ones added later. No other file needs to change.
   ═══════════════════════════════════════════════════════════════ */
(function () {
'use strict';
if (window.TD_MODAL_GUARD) return;

// These have a box or a menu in them, but nothing that can be lost.
const CLOSE_FREELY = ['m-lb', 'm-search', 'm-pct'];

const FIELDS = 'textarea, select, input:not([type="search"]):not([type="hidden"])';
const WAY_OUT = '.modal-close, .btn-cancel, [data-close], [data-x]';

// Stays open only if there's a button to close it with.
function isForm(bg) {
  return CLOSE_FREELY.indexOf(bg.id) === -1 && !!bg.querySelector(FIELDS) && !!bg.querySelector(WAY_OUT);
}

// A small nudge, so it's clear the click was noticed.
function nudge(bg) {
  const box = bg.querySelector('.modal');
  if (!box || !box.animate || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  box.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.012)' }, { transform: 'scale(1)' }], { duration: 180 });
}

// Where the press began. A click that starts in the window and ends on
// the backdrop is reported by the browser as a click on the backdrop.
let pressedOn = null;
window.addEventListener('pointerdown', e => { pressedOn = e.target; }, true);

// On the window, in the capture phase, so this runs before each
// window's own "clicked outside, so close" code.
window.addEventListener('click', e => {
  const bg = e.target;
  const from = pressedOn;
  pressedOn = null;
  if (!bg || !bg.classList || !bg.classList.contains('modal-bg')) return;
  const draggedOut = !!from && from !== bg;
  const form = isForm(bg);
  if (!draggedOut && !form) return;
  e.preventDefault();
  e.stopImmediatePropagation();
  if (!draggedOut) nudge(bg);
}, true);

window.TD_MODAL_GUARD = { isForm };
})();
