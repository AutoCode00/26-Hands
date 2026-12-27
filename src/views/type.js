import { state, on, slotsOf, finishedSets, filled, drawingOf, who } from '../store.js';
import { LETTERS } from '../shared/drawing.js';
import { glyphImg, plain, esc } from '../glyph.js';
import { $, $$, savePng, toast } from '../ui.js';
import { gsap, calm } from '../motion.js';

const MAX = 24;
const clean = (t) => t.toUpperCase().replace(/[^A-Z0-9 .,:;!?&'"()+\-/#@*]/g, '').slice(0, MAX);

/** Letters carry their own air, so they sit closer together than their boxes. */
const PITCH = 0.8, LEADING = 0.9;
/** Splits text into lines so the letters come out as large as they can on a 4:5 page. */
export function layout(text) {
  // only a word of ten letters or more may be cut
  const words = text.trim().split(/\s+/).filter(Boolean).flatMap((w) => (w.length < 10 ? [w] : [w.slice(0, Math.ceil(w.length / Math.ceil(w.length / 9))), w.slice(Math.ceil(w.length / Math.ceil(w.length / 9)))]))
    .flatMap((w) => w.match(/.{1,9}/g));
  const width = (l) => [...l].reduce((n, c) => n + (c === ' ' ? 0.45 : PITCH), 0.1);
  let best = { area: 0, lines: [] };
  const longest = Math.max(0, ...words.map((w) => w.length));
  for (let cols = longest; cols && cols <= text.length; cols++) {
    const lines = [];
    for (const w of words) {
      const last = lines[lines.length - 1];
      if (last !== undefined && last.length + 1 + w.length <= cols) lines[lines.length - 1] = last + ' ' + w;
      else lines.push(w);
    }
    // every line fills the page on its own, then all shrink together if they get too tall
    const sizes = lines.map((l) => Math.min(92 / width(l), 80));
    const fit = Math.min(1, 100 / sizes.reduce((n, s) => n + s * LEADING, 0));
    const area = lines.reduce((n, l, k) => n + l.length * (sizes[k] * fit) ** 2, 0);
    if (area > best.area) best = { area, lines: lines.map((text, k) => ({ text, size: sizes[k] * fit })) };
  }
  return best.lines;
}

export function typeTool(root, { text = 'hello stranger', set } = {}) {
  let value = clean(text), chosen = set, paper = false, frozen = '';
  root.classList.add('typer');
  root.innerHTML = `
    <div class="controls">
      <label class="field"><span>your word</span><input name="word" maxlength="${MAX}" autocomplete="off" spellcheck="false" value="${esc(value.toLowerCase())}"></label>
      <p class="quiet count" aria-live="off"></p>
      <div class="field"><span>alphabet</span><div class="chips sets" role="group" aria-label="alphabet"></div></div>
      <div class="field"><span>background</span><div class="chips" role="group" aria-label="background"><button data-paper="0">black</button><button data-paper="1">white</button></div></div>
      <button class="btn solid save">download poster</button>
      <p class="quiet note"></p>
    </div>
    <div class="poster-wrap"><div class="poster"><div class="lines"></div><p class="credits"></p></div></div>`;
  const poster = $('.poster', root), input = $('input', root);

  function draw(animate) {
    if (!state.ready) return;
    const done = finishedSets();
    const options = [...done, ...(filled(state.current) ? [state.current] : [])];
    if (!options.includes(chosen)) chosen = done[0] ?? state.current;
    const slots = slotsOf(chosen) ?? [];
    const lines = layout(value);
    const artists = new Set();
    let gaps = false;
    const html = lines.map((l) => `<div style="--size:${l.size.toFixed(2)}">${[...l.text].map((ch) => {
      if (ch === ' ') return '<i class="sp"></i>';
      const i = LETTERS.indexOf(ch), g = i >= 0 ? slots[i]?.glyph : null;
      const d = g && !g.hidden ? drawingOf(g) : null;
      if (d) artists.add(who(g)); else if (i >= 0) gaps = true;
      return `<span>${d ? glyphImg(d) : plain(ch, false)}</span>`;
    }).join('')}</div>`).join('');
    const sig = html + chosen;
    poster.classList.toggle('paper', paper);
    if (sig !== frozen) {
      $('.lines', poster).innerHTML = html || '<p class="quiet">type something</p>';
      if (animate && !calm) { const s = $$('span', poster); gsap.fromTo(s[s.length - 1] ?? [], { yPercent: -60, scale: 1.3 }, { yPercent: 0, scale: 1, duration: 0.7, ease: 'drop' }); }
      frozen = sig;
    }
    $('.credits', poster).innerHTML = `<b>26 hands</b><span>${artists.size ? 'Letters by ' + [...artists].map(esc).join(', ') : ''}</span>`;
    $('.count', root).textContent = `${value.length} of ${MAX}`;
    $('.sets', root).innerHTML = options.map((n) => `<button data-set="${n}" aria-pressed="${n === chosen}">set ${n}${n === state.current ? ' (in progress)' : ''}</button>`).join('') || '<span class="quiet">no letters yet</span>';
    $$('[data-paper]', root).forEach((b) => b.setAttribute('aria-pressed', String(!!+b.dataset.paper === paper)));
    $('.note', root).textContent = gaps ? 'Plain letters fill the gaps until somebody draws them.' : '';
    $('.save', root).disabled = !value.trim();
  }
  input.addEventListener('input', () => { value = clean(input.value); if (input.value.toUpperCase() !== value) input.value = value.toLowerCase(); draw(true); });
  root.addEventListener('click', async (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.set) { chosen = +b.dataset.set; draw(); $(`[data-set="${chosen}"]`, root)?.focus(); }
    if (b.dataset.paper) { paper = b.dataset.paper === '1'; draw(); }
    if (b.classList.contains('save')) {
      b.disabled = true; b.textContent = 'making the poster';
      try { await savePng(poster, `26-hands-${value.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'poster'}.png`, 1600); }
      catch (err) { console.warn(err); toast('The poster could not be saved. Try again.'); }
      b.disabled = false; b.textContent = 'download poster';
    }
  });
  draw();
  return on('change', () => draw());
}

export function typeView(root, { query }) {
  root.innerHTML = '<section class="wrap page"><h1 class="title">type something</h1><div id="typer"></div></section>';
  return typeTool($('#typer', root), { text: query.get('text') || 'hello stranger', set: +query.get('set') || undefined });
}
