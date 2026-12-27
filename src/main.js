import '@fontsource-variable/rethink-sans';
import './style.css';
import { state, on, start, short, lettersDrawn, slotsOf, finishedSets, drawingOf, who } from './store.js';
import { CHAIN, CONTRACT_ADDRESS, LINKS, PREVIEW } from './config.js';
import { LETTERS } from './shared/drawing.js';
import { glyphImg, plain, esc } from './glyph.js';
import { startRouter, here, href } from './router.js';
import { $, $$, LOGO, STAR, askConnect, toast } from './ui.js';
import { gsap, calm, ScrollTrigger } from './motion.js';
import { homeView } from './views/home.js';
import { appView } from './views/app.js';
import { typeView } from './views/type.js';
import { setsView } from './views/sets.js';
import { letterView } from './views/letter.js';
import { faqView, privacyView } from './views/pages.js';

// ---- nav ----
$('#nav').innerHTML = `${PREVIEW ? '<p class="preview-note">preview: sample letters, nothing is sent to BOT Chain</p>' : ''}
<header class="nav"><a class="home" href="${href('/')}" aria-label="26 hands, home">${LOGO}<span>26 hands</span></a>
<nav aria-label="main"><a href="${href('/app')}">draw</a><a href="${href('/type')}">type</a><a href="${href('/sets')}">sets</a></nav>
<button class="btn wallet">connect</button></header>`;
const wallet = $('.wallet');
wallet.onclick = () => {
  if (state.account && !state.wrongChain) toast(PREVIEW ? 'This is a pretend wallet for the preview' : `Connected as ${short(state.account)}. Disconnect in MetaMask.`);
  else askConnect();
};
on('wallet', () => {
  wallet.textContent = !state.account ? 'connect' : state.wrongChain ? 'switch to BOT Chain' : short(state.account);
  wallet.classList.toggle('warn', state.wrongChain);
});

// ---- footer: BOT CHAIN in community letters ----
$('#foot').innerHTML = `<footer>
  <a class="botchain" href="${LINKS.botchain}" target="_blank" rel="noopener" aria-label="BOT Chain website">
    <span class="fword">${[...'BOT CHAIN'].map((l) => (l === ' ' ? '<i></i>' : `<span data-l="${l}"></span>`)).join('')}</span>
    <img src="${import.meta.env.BASE_URL}botchain.svg" alt="BOT Chain" width="1031" height="205">
  </a>
  <p class="who quiet">spelled with letters from the latest set</p>
  <div class="ledger">
    <div><span>contract</span><span>Alphabet</span>${CONTRACT_ADDRESS
    ? `<button class="copy-address" title="copy the address">${short(CONTRACT_ADDRESS)} <em>copy</em></button><a href="${CHAIN.scan}/address/${CONTRACT_ADDRESS}" target="_blank" rel="noopener">view on explorer ↗</a>`
    : `<span class="quiet">not deployed yet</span><a href="${CHAIN.scan}" target="_blank" rel="noopener">view explorer ↗</a>`}</div>
    <div><span>letters drawn</span><b class="n-letters">0</b></div>
    <div><span>sets finished</span><b class="n-sets">0</b></div>
  </div>
  <nav aria-label="footer"><a href="${href('/app')}">draw</a><a href="${href('/type')}">type</a><a href="${href('/sets')}">sets</a><a href="${href('/faq')}">faq</a>
    <a href="${LINKS.docs}" target="_blank" rel="noopener">bot chain docs</a><a href="${LINKS.faucet}" target="_blank" rel="noopener">faucet</a><a href="${LINKS.telegram}" target="_blank" rel="noopener">telegram</a><a href="${href('/privacy')}">privacy</a></nav>
  <p class="close">© 2026 26 hands ${STAR} every letter belongs to somebody</p>
</footer>`;
$('.copy-address')?.addEventListener('click', () => navigator.clipboard.writeText(CONTRACT_ADDRESS).then(() => toast('Address copied'), () => toast(CONTRACT_ADDRESS)));
const fletters = $$('.fword [data-l]'), whoLine = $('.who');
const footWord = $('.botchain');
footWord.addEventListener('pointerenter', () => { if (!calm) gsap.timeline().to(fletters, { y: -28, duration: 0.22, ease: 'power2.out', stagger: 0.05, overwrite: true }).to(fletters, { y: 0, duration: 0.7, ease: 'bounce.out', stagger: 0.05 }, 0.22); });
fletters.forEach((el) => el.addEventListener('pointerenter', () => { whoLine.textContent = el.dataset.by || `nobody has drawn the ${el.dataset.l} yet`; }));
footWord.addEventListener('pointerleave', () => { whoLine.textContent = 'spelled with letters from the latest set'; });

function footer() {
  if (!state.ready) return;
  // the newest set that has the letter: the current one, else the last finished one
  const sets = [state.current, ...finishedSets().slice(0, 1)];
  for (const el of fletters) {
    const i = LETTERS.indexOf(el.dataset.l);
    const g = sets.map((n) => slotsOf(n)?.[i]?.glyph).find((x) => x && !x.hidden && drawingOf(x));
    el.innerHTML = g ? glyphImg(drawingOf(g)) : plain(el.dataset.l);
    el.dataset.by = g ? `${el.dataset.l} by ${who(g)}` : '';
  }
  $('.n-letters').textContent = lettersDrawn();
  $('.n-sets').textContent = state.current - 1;
}
on('change', footer);

// ---- routes ----
const ROUTES = [
  [/^\/$/, homeView, ''], [/^\/app$/, appView, 'draw'], [/^\/type$/, typeView, 'type'], [/^\/sets$/, setsView, 'sets'],
  [/^\/a\/(?<set>\d+)\/(?<letter>[A-Za-z])$/, letterView, 'letter'], [/^\/faq$/, faqView, 'questions'], [/^\/privacy$/, privacyView, 'privacy'],
];
const main = $('#main');
let leave = null, firstView = true;
function show() {
  leave?.();
  const { path, query } = here();
  const hit = ROUTES.map(([re, view, title]) => ({ m: path.match(re), view, title })).find((r) => r.m);
  const root = document.createElement('div'); // a fresh node, so listeners go away with the page
  main.replaceChildren(root);
  document.body.classList.toggle('in-app', path === '/app');
  if (hit) leave = hit.view(root, { ...hit.m.groups, query }) ?? null;
  else { leave = null; root.innerHTML = `<section class="wrap page"><h1 class="title">nobody drew this page</h1><p><a class="btn solid" href="${href('/')}">back to the alphabet</a></p></section>`; }
  const what = hit?.m.groups?.letter ? `${esc(hit.m.groups.letter.toUpperCase())}, set ${hit.m.groups.set}` : hit?.title;
  document.title = what ? `${what} · 26 hands` : '26 hands: an alphabet drawn by 26 strangers';
  $$('#nav nav a').forEach((a) => a.toggleAttribute('aria-current', a.getAttribute('href') === href(path)));
  if (!firstView) { scrollTo(0, 0); main.focus({ preventScroll: true }); if (!calm) gsap.from(root, { opacity: 0, duration: 0.35, clearProps: 'opacity' }); }
  firstView = false;
  ScrollTrigger.refresh();
}
startRouter(show);
start();
document.fonts.ready.then(() => ScrollTrigger.refresh());
