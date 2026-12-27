import { state, on, slotsOf, filled, finishedSets, freeSlots, drawingOf, who, isDrawn, isClaimed } from '../store.js';
import { LETTERS } from '../shared/drawing.js';
import { glyph, plain } from '../glyph.js';
import { houseDrawing } from '../house.js';
import { $, $$, ARROW, STAR, PIP, slotBoard, slotGlyph } from '../ui.js';
import { href } from '../router.js';
import { gsap, ScrollTrigger, calm, enter, poke, wave } from '../motion.js';
import { typeTool } from './type.js';

/** Newest real drawing of a letter: the current set first, then older ones, then the house. */
export function borrow(letter) {
  const i = LETTERS.indexOf(letter);
  for (const n of [state.current, ...finishedSets()]) {
    const g = slotsOf(n)?.[i]?.glyph, d = g && !g.hidden && drawingOf(g);
    if (d) return { d, by: who(g), to: `/a/${n}/${letter}`, set: n };
  }
  return { d: houseDrawing(letter), by: null, to: `/app?letter=${letter}`, set: 0 };
}

const HOW = [
  ['claim a letter', 'It is yours for 30 minutes. One letter per wallet in every set.', '/app', '#F08BE0'],
  ['draw it', 'Blob, block, pixel or ribbon. Two colours, any shape you like.', '/app', '#FF5A47'],
  ['add it', 'Your letter jumps into its slot and stays on BOT Chain.', '/app', '#C6FF3D'],
  ['type with it', 'Write a word in 26 handwritings and download the poster.', '/type', '#FFC93C'],
];
// slot, splash, letter, poster: one shape that keeps changing its mind
const SHAPES = [
  'M60 60H340V340H60V60M96 96V304H304V96H96',
  'M200 40C260 30 262 92 312 88C372 84 380 150 338 180C310 200 372 236 340 288C314 330 262 290 236 330C206 376 148 368 144 318C140 276 70 306 48 252C28 200 92 190 82 148C72 100 112 70 146 86C172 98 160 46 200 40Z',
  'M80 50H150V170L250 50H338L218 192L346 350H256L170 238L150 260V350H80V50Z',
  'M90 30H310V370H90V30M200 92L132 262H168L180 230H220L232 262H268L200 92M200 152L212 200H188L200 152M120 306V326H280V306H120',
];

export function homeView(root) {
  root.innerHTML = `
  <section class="hero" aria-label="26 hands">
    <div class="word" role="img" aria-label="hands">${[...'HANDS'].map((l) => `<a class="hl" data-l="${l}" tabindex="-1"><span></span></a>`).join('')}</div>
    <div class="under wrap"><h1>an alphabet drawn by 26 strangers</h1><a class="btn" href="${href('/app')}">claim a letter</a></div>
  </section>
  <div class="marquee" aria-label="live progress"><div class="track"></div></div>
  <section class="wrap" id="set"><h2 class="title">the current set</h2><div id="board"></div></section>
  <section class="wrap" id="how"><h2 class="title">how it works</h2>
    <div class="how"><div class="table">${HOW.map(([t, p, to], i) => `<a class="row" data-i="${i}" href="${href(to)}"><span class="name">${t}</span><span class="desc">${p}</span><span class="go">${ARROW}</span></a>`).join('')}</div>
    <svg class="morph" viewBox="0 0 400 400" aria-hidden="true"><path fill="${HOW[0][3]}" fill-rule="evenodd" d="${SHAPES[0]}"/></svg></div></section>
  <section class="wrap" id="sets"><h2 class="title">finished sets</h2><div class="table finished"></div></section>
  <section class="wrap" id="type"><h2 class="title">type something</h2><div id="typer"></div></section>
  <section class="wrap" id="yours"><h2 class="title">your letter is free</h2><div class="yours"></div></section>`;

  const off = [];
  const board = slotBoard($('#board', root), {
    linkFor: (s, i) => (isDrawn(s) ? `/a/${state.current}/${LETTERS[i]}` : `/app?letter=${LETTERS[i]}`),
    extra: '<div class="slot info"><b class="num"></b><span class="cap">letters in</span></div><div class="slot info"><b class="setno"></b><span class="cap">in progress</span></div>',
  });
  const letters = $$('.hl', root);
  const shown = new Map();
  let entered = false, yours = -1, scroll = null;

  function hero() {
    letters.forEach((el, k) => {
      const { d, by, to } = borrow(el.dataset.l);
      if (shown.get(el) === d || (!by && shown.has(el) && shown.get(el).house)) return;
      if (!by) d.house = true;
      shown.set(el, d);
      el.title = by ? `${el.dataset.l} by ${by}` : `${el.dataset.l} is a house letter until somebody draws it`;
      el.href = href(to);
      el.firstElementChild.innerHTML = glyph(d);
      enter(el.firstElementChild, d, entered ? 0 : 0.15 + k * 0.13);
    });
    entered = true;
  }
  letters.forEach((el) => el.addEventListener('pointerenter', () => poke(el.firstElementChild, shown.get(el))));

  // the hero letters fall out of the word and land in their slots
  function tumble() {
    scroll?.scrollTrigger.kill(); scroll?.kill(); scroll = null;
    if (calm) return;
    const page = (el) => { let x = 0, y = 0, e = el; while (e) { x += e.offsetLeft; y += e.offsetTop; e = e.offsetParent; } return { x, y, w: el.offsetWidth, h: el.offsetHeight }; };
    const target = (el) => board.els[LETTERS.indexOf(el.dataset.l)];
    const landed = (yes) => letters.forEach((el) => { const g = $('.glyph', target(el)); if (g) g.style.opacity = yes ? '' : 0; el.style.visibility = yes ? 'hidden' : ''; });
    scroll = gsap.timeline({
      scrollTrigger: { trigger: '.hero', start: 'top top', endTrigger: '#board', end: 'top 45%', scrub: 0.6, invalidateOnRefresh: true, onRefresh: (s) => { if (s.progress > 0 && s.progress < 1) landed(false); } },
      onStart: () => landed(false), onComplete: () => landed(true),
      onUpdate() { if (this.progress() < 1 && this.progress() > 0) landed(false); },
      onReverseComplete: () => { landed(true); letters.forEach((el) => { el.style.visibility = ''; }); },
    });
    letters.forEach((el, k) => {
      const at = k * 0.05, a = () => page(el), b = () => page(target(el));
      const spin = [-360, 270, -180, 360, -270][k];
      scroll
        .to(el, { x: () => b().x + b().w / 2 - a().x - a().w / 2, duration: 0.8, ease: 'power1.inOut' }, at)
        .to(el, { y: () => b().y + b().h / 2 - a().y - a().h / 2, duration: 0.8, ease: 'drop' }, at)
        .to(el, { rotation: spin, duration: 0.68, ease: 'power1.out' }, at)
        .to(el, { rotation: Math.sign(spin) * Math.round(Math.abs(spin) / 360) * 360, duration: 0.12, ease: 'power1.in' }, at + 0.68)
        .to(el, { scale: () => (b().w * 0.78) / a().w, duration: 0.8, ease: 'power2.in' }, at);
    });
  }

  function marquee() {
    const free = freeSlots(), out = [];
    const count = `<span>set ${state.current} is ${filled(state.current)}/26</span>`;
    free.forEach((i, k) => { out.push(`<span class="c${i % 5}">${LETTERS[i].toLowerCase()} is free</span>`); if (k % 3 === 2) out.push(count); });
    slotsOf().forEach((s, i) => { if (isClaimed(s)) out.push(`<span>somebody is drawing ${LETTERS[i].toLowerCase()}</span>`); });
    out.push(count);
    // a few of the newest letters, as drawn
    slotsOf().map((s, i) => [s, i]).filter(([s]) => isDrawn(s) && drawingOf(s.glyph) && !s.glyph.hidden).sort((a, b) => b[0].glyph.at - a[0].glyph.at).slice(0, 3)
      .forEach(([s, i], k) => out.splice(k * 3 + 1, 0, `<span class="mini">${slotGlyph(s, i)}</span>`));
    let unit = out.join(STAR) + STAR;
    while (out.length && unit.split(STAR).length < 14) unit += unit;
    const t = $('.track', root);
    t.innerHTML = `<div>${unit}</div><div aria-hidden="true">${unit}</div>`;
    t.style.setProperty('--time', `${unit.split(STAR).length * 2.6}s`);
  }

  function finished() {
    const list = finishedSets();
    $('.finished', root).innerHTML = list.map((n) => {
      const day = new Date(Math.max(...slotsOf(n).map((s) => s.glyph.at)) * 1000).toLocaleDateString('en', { day: 'numeric', month: 'short', year: 'numeric' });
      return `<a class="row setrow" href="${href('/sets#set-' + n)}"><span class="name">set ${n}</span><span class="desc">finished ${day}</span><span class="alpha" aria-hidden="true">${slotsOf(n).map((s, i) => slotGlyph(s, i)).join('')}</span><span class="go">${ARROW}</span></a>`;
    }).join('') || `<div class="row still"><span class="name">set ${state.current}</span><span class="desc">The first alphabet is still being drawn. ${26 - filled(state.current)} letters to go.</span></div>`;
  }

  function pickYours() {
    const free = freeSlots(), box = $('.yours', root);
    $('#yours .title', root).textContent = free.length ? 'your letter is free' : 'every letter is taken';
    if (!free.length) { yours = -1; box.innerHTML = '<p>Somebody is drawing each of the last ones. A slot frees up when a claim runs out.</p>'; return; }
    if (free.includes(yours)) return;
    yours = free[Math.floor(Math.random() * free.length)];
    const l = LETTERS[yours];
    box.innerHTML = `<a class="huge" href="${href('/app?letter=' + l)}" aria-label="claim ${l}">${plain(l)}<span class="pip big">${PIP}</span></a><div><p>Nobody has drawn the ${l} in set ${state.current} yet.</p><a class="btn solid" href="${href('/app?letter=' + l)}">claim it</a></div>`;
  }

  function update(info = {}) {
    if (!state.ready) { hero(); if (state.error) $('.track', root).innerHTML = '<div><span>BOT Chain is not answering, trying again</span></div>'; return; }
    hero(); board.update(); marquee(); finished(); pickYours();
    $('.num', root).textContent = `${filled(state.current)}/26`;
    $('.setno', root).textContent = `set ${state.current}`;
    if (info.completed) wave(board.els);
    ScrollTrigger.refresh();
  }

  const ctx = gsap.context(() => {
    update();
    tumble();
    if (calm) return;
    const path = $('.morph path', root);
    let step = 0;
    const show = (i) => {
      if (i === step) return;
      step = i;
      gsap.to(path, { morphSVG: { shape: SHAPES[i], type: 'rotational' }, fill: HOW[i][3], duration: 0.8, ease: 'back.out(1.3)', overwrite: true });
      $$('#how .row', root).forEach((r, k) => r.classList.toggle('on', k === i));
    };
    $$('#how .row', root).forEach((r, i) => {
      r.addEventListener('pointerenter', () => show(i));
      r.addEventListener('focus', () => show(i));
      ScrollTrigger.create({ trigger: r, start: 'top 58%', end: 'bottom 58%', onToggle: (s) => s.isActive && show(i) });
    });
    $$('.title', root).forEach((t) => gsap.from(t, { yPercent: 60, opacity: 0, duration: 0.8, ease: 'power3.out', scrollTrigger: { trigger: t, start: 'top 90%' } }));
    gsap.to('.pip.big', { rotation: 14, x: 16, duration: 1.4, yoyo: true, repeat: -1, ease: 'sine.inOut' });
  }, root);

  off.push(typeTool($('#typer', root)), on('change', update));
  return () => { off.forEach((f) => f()); scroll?.scrollTrigger.kill(); scroll?.kill(); board.destroy(); ctx.revert(); };
}
