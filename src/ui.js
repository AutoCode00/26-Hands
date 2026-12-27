import { state, on, now, isDrawn, isClaimed, slotsOf, drawingOf, who, same, connect, explain } from './store.js';
import { LETTERS } from './shared/drawing.js';
import { glyphImg, plain, esc } from './glyph.js';
import { href } from './router.js';
import { gsap, calm } from './motion.js';

export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];

export const LOGO = '<svg class="logo" viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="8" stroke-linecap="round" aria-hidden="true"><path d="M9 36L25 53"/><path d="M19 15L27 40"/><path d="M32 8V39"/><path d="M45 12L38 40"/><path d="M56 25L42 52"/></svg>';
export const ARROW = '<svg class="arrow" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="M5 19L19 5M7 5h12v12"/></svg>';
export const STAR = '<span class="star" aria-hidden="true">✦</span>';
export const PIP = '<svg viewBox="0 0 60 60" aria-hidden="true"><path d="M20 54l-4 4M40 54l4 4" stroke="#F08BE0" stroke-width="5" stroke-linecap="round"/><circle cx="30" cy="31" r="25" fill="#F08BE0"/><path d="M11 24a21 21 0 0 1 12-12" stroke="#fff" stroke-width="4" stroke-linecap="round" fill="none" opacity=".75"/><g class="eyes" fill="#090A0C"><circle cx="23" cy="30" r="3.6"/><circle cx="38" cy="30" r="3.6"/></g><path d="M27 39q3.5 3 7 0" stroke="#090A0C" stroke-width="2.6" stroke-linecap="round" fill="none"/></svg>';

export function toast(text) {
  const t = $('#toast');
  t.textContent = text;
  t.classList.add('on');
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => t.classList.remove('on'), 5200);
}
export async function askConnect() {
  try { return await connect(); } catch (e) { toast(explain(e)); return null; }
}

export const clock = (until) => {
  const s = Math.max(0, Math.ceil(until - now()));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};
export const countdown = (until) => `<time data-until="${until}">${clock(until)}</time>`;
on('tick', () => { for (const el of $$('[data-until]')) el.textContent = clock(+el.dataset.until); });

/** A glyph for a slot: the drawing if we have it, else a plain outline. */
export const slotGlyph = (s, i) => {
  const d = s?.glyph && !s.glyph.hidden ? drawingOf(s.glyph) : null;
  return d ? glyphImg(d) : plain(LETTERS[i]);
};
export const slotTitle = (s, i) =>
  isDrawn(s) ? `${LETTERS[i]} by ${who(s.glyph)}` : isClaimed(s) ? `${LETTERS[i]}, being drawn` : `${LETTERS[i]} is free`;

const slotInner = (s, i, mode) => {
  if (isDrawn(s)) return slotGlyph(s, i) + (mode === 'grid' ? `<span class="cap by">${esc(who(s.glyph))}</span>` : '');
  if (isClaimed(s)) return plain(LETTERS[i]) + `<span class="cap">${mode === 'grid' && same(s.claim.by, state.account) ? 'yours ' : ''}${countdown(s.claim.until)}</span>`;
  return plain(LETTERS[i]) + '<span class="cap">free</span>';
};

/** The 26 slots, as a grid or a strip. Pip lives in one of the empty ones. */
export function slotBoard(root, { mode = 'grid', linkFor, extra = '' }) {
  root.classList.add('board', mode);
  root.innerHTML = LETTERS.split('').map((l, i) => `<a class="slot" data-i="${i}" href="${href('/app?letter=' + l)}">${plain(l)}</a>`).join('') + extra + `<span class="pip">${PIP}</span>`;
  const els = $$('.slot', root), pip = $('.pip', root);
  const seen = [];
  let at = -1;

  const seat = (i) => {
    const s = els[i], size = pip.offsetWidth;
    return { x: s.offsetLeft + s.offsetWidth / 2 - size / 2, y: s.offsetTop + s.offsetHeight / 2 - size * 0.42 };
  };
  function movePip(slots, bumped) {
    const free = slots.map((s, i) => i).filter((i) => !isDrawn(slots[i]) && !isClaimed(slots[i]));
    if (free.includes(at)) return gsap.isTweening(pip) ? undefined : gsap.set(pip, seat(at));
    const next = free.find((i) => i > at) ?? free[0];
    const from = at;
    at = next ?? -1;
    if (next === undefined) return gsap.to(pip, { opacity: 0, scale: 0, duration: 0.3 });
    const to = seat(next);
    if (from < 0 || calm || !bumped) return gsap.set(pip, { ...to, opacity: 1, scale: 1 });
    // knocked up, then rolls along to the next empty slot
    const start = gsap.getProperty(pip, 'y');
    gsap.timeline()
      .to(pip, { y: Math.min(start, to.y) - 90, duration: 0.38, ease: 'power2.out' })
      .to(pip, { y: to.y, duration: 0.75, ease: 'bounce.out' })
      .to(pip, { x: to.x, rotation: (to.x < gsap.getProperty(pip, 'x') ? '-' : '+') + '=720', duration: 1.1, ease: 'power1.out' }, 0);
  }
  function update() {
    const slots = slotsOf();
    if (!slots) return;
    const first = !seen.length;
    slots.forEach((s, i) => {
      const sig = JSON.stringify([s.glyph?.cid, s.glyph?.hidden, !!drawingOf(s.glyph), isClaimed(s) && s.claim.until, same(s.claim?.by, state.account)]);
      if (seen[i] === sig) return;
      const el = els[i];
      el.innerHTML = slotInner(s, i, mode);
      el.className = `slot ${isDrawn(s) ? 'drawn' : isClaimed(s) ? 'busy' : 'free'}`;
      el.title = slotTitle(s, i);
      el.setAttribute('aria-label', slotTitle(s, i));
      el.setAttribute('href', href(linkFor(s, i)));
      if (!first && isDrawn(s) && !calm) gsap.fromTo(el.firstElementChild, { yPercent: -70, scale: 1.3 }, { yPercent: 0, scale: 1, duration: 1.1, ease: 'drop', clearProps: 'transform' });
      seen[i] = sig;
    });
    movePip(slots, !first);
  }
  const ro = new ResizeObserver(() => { if (at >= 0) gsap.set(pip, seat(at)); });
  ro.observe(root);
  update();
  return { update, els, pip, destroy: () => { ro.disconnect(); gsap.killTweensOf(pip); } };
}

/** Runs one transaction and keeps the user posted in el; offers a retry when it fails. */
export async function withTx(el, run, retry) {
  const say = (t, cls = '') => { el.className = 'tx ' + cls; el.innerHTML = t; };
  say('Confirm in your wallet', 'busy');
  try {
    await run(() => say('On its way to BOT Chain', 'busy'));
    say('');
    return true;
  } catch (e) {
    console.warn(e);
    say(`${esc(explain(e))} <button class="link" data-retry>try again</button>`, 'bad');
    $('[data-retry]', el).onclick = retry;
    return false;
  }
}

export async function savePng(node, name, width) {
  const { toBlob } = await import('html-to-image');
  await document.fonts.ready;
  const blob = await toBlob(node, { pixelRatio: width / node.offsetWidth, backgroundColor: getComputedStyle(node).backgroundColor });
  if (!blob) throw new Error('no image');
  if (import.meta.env.VITE_ROUTER === 'hash') return showPng(blob, name); // an embedded page may not download
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}

function showPng(blob, name) {
  const box = document.createElement('dialog');
  box.className = 'shot';
  const src = URL.createObjectURL(blob);
  box.innerHTML = `<img src="${src}" alt="${esc(name)}"><p>Press and hold, or right-click, to save the picture.</p><button class="btn">close</button>`;
  box.addEventListener('close', () => { URL.revokeObjectURL(src); box.remove(); });
  box.addEventListener('click', (e) => { if (e.target.closest('button') || e.target === box) box.close(); });
  document.body.append(box);
  box.showModal();
}
