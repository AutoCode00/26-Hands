import { state, on, slotsOf, filled, needSet } from '../store.js';
import { LETTERS } from '../shared/drawing.js';
import { $, slotGlyph, slotTitle } from '../ui.js';
import { esc } from '../glyph.js';
import { href } from '../router.js';

export function setsView(root) {
  root.innerHTML = '<section class="wrap page"><h1 class="title">every set</h1><div class="allsets"><p class="quiet">reading BOT Chain</p></div></section>';
  let jumped = false;
  async function draw() {
    if (!state.ready) return;
    const all = Array.from({ length: state.current }, (_, i) => state.current - i);
    await Promise.all(all.map((n) => needSet(n).catch(() => {})));
    if (!root.isConnected) return;
    $('.allsets', root).innerHTML = all.filter((n) => slotsOf(n)).map((n) => {
      const open = n === state.current;
      return `<article id="set-${n}"><header><h2>set ${n}</h2><p>${open ? `${filled(n)}/26, in progress` : '26 hands'}</p><a class="link" href="${href(open ? '/app' : '/type?set=' + n)}">${open ? 'draw a letter' : 'type with it'}</a></header>
        <div class="sheet">${slotsOf(n).map((s, i) => `<a class="${s.glyph ? 'drawn' : 'free'}" title="${esc(slotTitle(s, i))}" href="${href(s.glyph ? `/a/${n}/${LETTERS[i]}` : '/app?letter=' + LETTERS[i])}">${slotGlyph(s, i)}</a>`).join('')}</div></article>`;
    }).join('');
    const id = location.hash.match(/set-\d+$/)?.[0];
    if (id && !jumped) { jumped = true; document.getElementById(id)?.scrollIntoView(); }
  }
  draw();
  return on('change', draw);
}
