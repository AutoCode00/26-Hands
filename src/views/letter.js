import { state, on, slotsOf, needSet, drawingOf, who, short, isCurator, reopen, refresh } from '../store.js';
import { LETTERS, PALETTE, PALETTE_NAMES } from '../shared/drawing.js';
import { CHAIN, PREVIEW } from '../config.js';
import { glyph, glyphImg, plain, esc } from '../glyph.js';
import { $, savePng, toast, withTx } from '../ui.js';
import { href, absolute } from '../router.js';
import { redraw } from '../motion.js';

export function letterView(root, { set, letter }) {
  const n = Number(set), i = LETTERS.indexOf(letter.toUpperCase()), L = LETTERS[i];
  let done = '';
  async function draw() {
    if (!state.ready) { root.innerHTML = '<section class="wrap page"><p class="quiet">reading BOT Chain</p></section>'; return; }
    await needSet(n).catch(() => {});
    if (!root.isConnected) return;
    const g = i >= 0 ? slotsOf(n)?.[i]?.glyph : null;
    const d = g && !g.hidden ? drawingOf(g) : null;
    const sig = `${g?.cid} ${!!d} ${state.account}`;
    if (sig === done) return;
    done = sig;
    if (!g) {
      const open = n === state.current && L;
      root.innerHTML = `<section class="wrap page"><h1 class="title">${open ? `nobody has drawn this ${L} yet` : 'there is no letter here'}</h1><p><a class="btn solid" href="${href(open ? '/app?letter=' + L : '/sets')}">${open ? `claim ${L}` : 'see every set'}</a></p></section>`;
      return;
    }
    const near = (step) => { for (let k = 1; k < 26; k++) { const j = (i + step * k + 26 * 26) % 26; if (slotsOf(n)[j].glyph) return `/a/${n}/${LETTERS[j]}`; } return `/a/${n}/${L}`; };
    const brushes = d ? [...new Set(d.strokes.map((s) => s.b))].join(', ') : '';
    root.innerHTML = `<section class="wrap page letterpage">
      <div class="stage">${d ? glyph(d) : plain(L)}</div>
      <div class="facts"><h1 class="title">${L}, by ${esc(who(g))}</h1>
        ${g.hidden ? '<p>This letter was hidden by the curator.</p>' : d ? '' : '<p>The drawing could not be loaded right now. The record below is from the chain.</p>'}
        <dl class="table">
          <div><dt>set</dt><dd><a href="${href('/sets#set-' + n)}">${n}</a></dd></div>
          <div><dt>artist</dt><dd>${PREVIEW ? 'sample' : `<a href="${CHAIN.scan}/address/${g.artist}" target="_blank" rel="noopener">${short(g.artist)}</a>`}</dd></div>
          <div><dt>added</dt><dd>${new Date(g.at * 1000).toLocaleString('en', { dateStyle: 'medium', timeStyle: 'short' })}</dd></div>
          ${d ? `<div><dt>brush</dt><dd>${brushes}</dd></div><div><dt>colours</dt><dd>${d.colors.map((c) => `<i class="dot" style="background:${PALETTE[c]}"></i>${PALETTE_NAMES[c]}`).join(' ')}</dd></div>` : ''}
        </dl>
        ${d ? '<div class="actions"><button class="btn again">watch it again</button><button class="btn card-save">save share card</button><button class="btn copy">copy link</button></div>' : ''}
        <p class="tx"></p>
        <nav class="pager" aria-label="letters"><a href="${href(near(-1))}">previous</a><a href="${href(near(1))}">next</a></nav>
      </div></section>
      ${d ? `<div class="offstage" aria-hidden="true"><div class="sharecard">${glyphImg(d)}<div><b>${L}</b><p>drawn by ${esc(who(g))}</p><span>26 hands, set ${n}</span></div></div></div>` : ''}`;
    if (d) {
      const svg = $('.stage svg', root);
      const play = () => redraw(svg, d, 2.2);
      play();
      $('.again', root).onclick = play;
      $('.card-save', root).onclick = () => savePng($('.sharecard', root), `26-hands-${n}-${L}.png`, 1200).catch(() => toast('The card could not be saved. Try again.'));
      $('.copy', root).onclick = () => navigator.clipboard.writeText(absolute(`/a/${n}/${L}`)).then(() => toast('Link copied'), () => toast('The browser did not allow copying'));
    }
    if (n === state.current && state.account && await isCurator(state.account).catch(() => false)) {
      const b = document.createElement('button');
      b.className = 'link'; b.textContent = 'curator: reopen this slot';
      const run = async () => { if (await withTx($('.tx', root), (sent) => reopen(n, i, sent), run)) { await refresh(); } };
      b.onclick = run;
      $('.facts', root)?.append(b);
    }
  }
  draw();
  const offs = [on('change', draw), on('wallet', draw)];
  return () => offs.forEach((f) => f());
}
