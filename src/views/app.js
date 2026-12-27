import { getStrokePoints } from 'perfect-freehand';
import { state, on, slotsOf, isDrawn, isClaimed, same, freeSlots, drewIndex, heldIndex, claim, submit, upload, filled } from '../store.js';
import { LETTERS, PALETTE, PALETTE_NAMES, BRUSHES, LIMITS, parseDrawing, hasEnoughInk } from '../shared/drawing.js';
import { glyph, glyphImg, plain, strokeSvg, simplify, esc } from '../glyph.js';
import { $, $$, slotBoard, countdown, withTx, askConnect, toast } from '../ui.js';
import { href, replace } from '../router.js';
import { gsap, calm, wave } from '../motion.js';

const store = {
  get: (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } },
  set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private mode */ } },
  del: (k) => { try { localStorage.removeItem(k); } catch { /* private mode */ } },
};
const SAMPLE = [[150, 700], [230, 420], [380, 290], [520, 420], [560, 640], [680, 730], [850, 560], [880, 320]];

export function appView(root, { query }) {
  const wanted = LETTERS.indexOf((query.get('letter') || '-').toUpperCase());
  let i = wanted, set = 0;
  let strokes = [], colors = [0, 2], lead = 0, brush = 'blob', mirror = false, name = store.get('26h:name') ?? '';
  let undo = [], redo = [], live = null, busy = false, uploaded = null, justAdded = false;

  root.innerHTML = `<section class="studio">
    <header class="bar"><h1></h1><p class="state"></p></header>
    <div class="tools" role="group" aria-label="brush">
      ${BRUSHES.map((b) => `<button class="brush" data-brush="${b}"><svg viewBox="0 100 1000 820" fill="none" aria-hidden="true"></svg><span>${b}</span></button>`).join('')}
      <div class="edits"><button data-do="undo">undo</button><button data-do="redo">redo</button><button data-do="mirror" aria-pressed="false">mirror</button><button data-do="clear">clear</button></div>
    </div>
    <div class="easel"><div class="canvas"><div class="guide"></div><svg class="ink" viewBox="0 0 1000 1000" fill="none" role="img" aria-label="drawing canvas"><g class="done"></g><g class="live"></g></svg><div class="veil"></div></div></div>
    <div class="side">
      <div class="leads" role="group" aria-label="draw with"><button data-lead="0"></button><button data-lead="1"></button><span class="quiet">pick one, then its colour</span></div>
      <div class="palette" role="group" aria-label="palette">${PALETTE.map((c, k) => `<button data-color="${k}" style="--c:${c}" aria-label="${PALETTE_NAMES[k]}" title="${PALETTE_NAMES[k]}"></button>`).join('')}</div>
      <div class="previews" aria-hidden="true"><div class="big"></div><div class="small"></div></div>
      <form class="add"><label class="field"><span>name to show, if you like</span><input name="name" autocomplete="nickname" value="${esc(name)}"></label><button class="btn solid">add my letter</button></form>
      <p class="tx"></p>
    </div>
    <div class="strip-wrap"><div class="strip"></div></div>
  </section>`;

  const ink = $('.ink', root), doneG = $('.done', root), liveG = $('.live', root), veil = $('.veil', root), tx = $('.tx', root);
  const board = slotBoard($('.strip', root), { mode: 'strip', linkFor: (s, k) => (isDrawn(s) ? `/a/${state.current}/${LETTERS[k]}` : `/app?letter=${LETTERS[k]}`) });

  const key = () => `26h:draft:${set}:${LETTERS[i]}`;
  const drawing = () => ({ v: 1, letter: LETTERS[i], colors, strokes });
  const mine = () => { const s = slotsOf()?.[i]; return !!s && set === state.current && isClaimed(s) && same(s.claim.by, state.account); };
  const canDraw = () => mine() && !busy;

  function load() {
    undo = []; redo = []; uploaded = null; strokes = [];
    const d = i >= 0 && store.get(key());
    if (d) try { const p = parseDrawing(d); strokes = p.strokes; colors = p.colors; } catch { store.del(key()); }
    ink.style.opacity = 1;
    paint(); controls();
  }
  function paint() {
    doneG.innerHTML = strokes.map((s) => strokeSvg(s, colors)).join('');
    const g = strokes.length ? glyph(drawing()) : '';
    $('.big', root).innerHTML = g; $('.small', root).innerHTML = g;
  }
  function changed() {
    uploaded = null; if (!busy) tx.textContent = '';
    if (strokes.length) store.set(key(), drawing()); else store.del(key());
    paint(); controls();
  }
  const snap = () => JSON.stringify({ strokes, colors });
  function commit(fn) { undo.push(snap()); redo = []; fn(); changed(); }
  function step(from, to) { if (!from.length || !canDraw()) return; to.push(snap()); ({ strokes, colors } = JSON.parse(from.pop())); changed(); }

  function controls() {
    $$('.brush', root).forEach((b) => {
      b.setAttribute('aria-pressed', String(b.dataset.brush === brush));
      $('svg', b).innerHTML = strokeSvg({ b: b.dataset.brush, c: lead, p: SAMPLE }, colors);
    });
    $$('[data-lead]', root).forEach((b) => { const k = +b.dataset.lead; b.style.setProperty('--c', PALETTE[colors[k]]); b.setAttribute('aria-pressed', String(k === lead)); b.setAttribute('aria-label', `${k ? 'second' : 'first'} colour, ${PALETTE_NAMES[colors[k]]}`); });
    $$('[data-color]', root).forEach((b) => b.setAttribute('aria-pressed', String(+b.dataset.color === colors[lead])));
    $('[data-do=undo]', root).disabled = !undo.length || !canDraw();
    $('[data-do=redo]', root).disabled = !redo.length || !canDraw();
    $('[data-do=clear]', root).disabled = !strokes.length || !canDraw();
    $('[data-do=mirror]', root).setAttribute('aria-pressed', String(mirror));
    $('.add .btn', root).disabled = !canDraw() || !strokes.length;
  }

  // ---- drawing with mouse, pen or finger ----
  const toInt = (v) => Math.max(0, Math.min(1000, Math.round(v)));
  const tidy = (raw) => {
    const pts = raw.length > 3 ? getStrokePoints(raw, { size: 60, streamline: 0.45, simulatePressure: false }).map((q) => q.point) : raw;
    return simplify(pts, 1.5).flatMap((q, k, all) => {
      // keep long straight runs supplied with points, so they can be redrawn at a steady pace
      const p = all[k - 1], n = p ? Math.ceil(Math.hypot(q[0] - p[0], q[1] - p[1]) / 60) : 1;
      return Array.from({ length: n }, (_, j) => { const t = (j + 1) / n; return p ? [toInt(p[0] + (q[0] - p[0]) * t), toInt(p[1] + (q[1] - p[1]) * t)] : [toInt(q[0]), toInt(q[1])]; });
    });
  };
  const both = (p) => { const s = { b: brush, c: lead, p }; return mirror ? [s, { ...s, p: p.map(([x, y]) => [1000 - x, y]) }] : [s]; };
  let frame = 0;
  const at = (e) => { const r = ink.getBoundingClientRect(); return [((e.clientX - r.left) / r.width) * 1000, ((e.clientY - r.top) / r.height) * 1000]; };
  ink.addEventListener('pointerdown', (e) => {
    if (!canDraw() || live || e.button) return;
    e.preventDefault();
    ink.setPointerCapture(e.pointerId);
    live = { id: e.pointerId, raw: [at(e)] };
    drawLive();
  });
  function drawLive() { cancelAnimationFrame(frame); frame = requestAnimationFrame(() => { liveG.innerHTML = live ? both(tidy(live.raw)).map((s) => strokeSvg(s, colors)).join('') : ''; }); }
  ink.addEventListener('pointermove', (e) => {
    if (live?.id !== e.pointerId) return;
    for (const c of e.getCoalescedEvents?.() ?? [e]) live.raw.push(at(c));
    drawLive();
  });
  const finish = (e) => {
    if (live?.id !== e.pointerId) return;
    const added = both(tidy(live.raw));
    live = null; cancelAnimationFrame(frame); liveG.innerHTML = '';
    const total = [...strokes, ...added];
    if (total.length > LIMITS.strokes || total.reduce((n, s) => n + s.p.length, 0) > LIMITS.points) { toast('That is as much ink as one letter can hold.'); return; }
    if (!canDraw()) return;
    commit(() => { strokes = total; });
  };
  ink.addEventListener('pointerup', finish);
  ink.addEventListener('pointercancel', finish);

  // ---- status: what can be done with this slot right now ----
  function status() {
    if (!state.ready) { $('.bar h1', root).textContent = 'draw a letter'; $('.state', root).textContent = state.error ? 'BOT Chain is not answering, trying again' : 'reading BOT Chain'; veil.hidden = true; return; }
    const L = LETTERS[i], s = slotsOf()[i], drew = drewIndex(), held = heldIndex(), free = freeSlots();
    let title = 'draw a letter', line = `set ${state.current} is ${filled(state.current)}/26`, cover = '';
    const claimBtn = (t) => `<button class="btn solid" data-act="claim">${t}</button>`;
    if (drew >= 0) {
      const R = LETTERS[drew];
      title = `you're the ${R}`; line = 'Come back for the next set';
      cover = `${justAdded ? '' : glyphish(drew)}<p>You're the ${R}. Come back for the next set.</p><div class="actions"><a class="btn solid" href="${href(`/type?set=${state.current}&text=${R.toLowerCase()}`)}">type with it</a><a class="btn" href="${href(`/a/${state.current}/${R}`)}">see your letter</a></div>`;
    } else if (i < 0) {
      cover = free.length ? `<p>Pick a free letter below, or let us choose.</p><button class="btn solid" data-act="any">any free letter</button>` : '<p>Every slot is taken right now. One frees up when a claim runs out.</p>';
    } else if (mine()) {
      title = `drawing ${L}`; line = `${countdown(s.claim.until)} left`;
    } else if (isDrawn(s)) {
      title = `${L} is drawn`; line = 'Pick another letter below';
      cover = `<p>Somebody already drew the ${L}.</p><div class="actions">${free.length ? '<button class="btn solid" data-act="any">any free letter</button>' : ''}<a class="btn" href="${href(`/a/${state.current}/${L}`)}">see it</a></div>`;
    } else if (isClaimed(s)) {
      title = `${L} is being drawn`; line = `free again in ${countdown(s.claim.until)}`;
      cover = `<p>Somebody is drawing ${L}. Free again in ${countdown(s.claim.until)}</p>${free.length ? '<button class="btn solid" data-act="any">any free letter</button>' : ''}`;
    } else if (held >= 0) {
      const H = LETTERS[held];
      title = `you are holding ${H}`; line = `${countdown(slotsOf()[held].claim.until)} left`;
      cover = `<p>One letter at a time. You are still drawing ${H}.</p><button class="btn solid" data-act="held">back to ${H}</button>`;
    } else {
      title = strokes.length ? `your ${L} is waiting` : `${L} is free`; line = 'yours for 30 minutes';
      cover = !state.account ? `<p>${strokes.length ? 'Your drawing is safe. ' : ''}Connect MetaMask to claim ${L}.</p><button class="btn solid" data-act="connect">connect</button>`
        : state.wrongChain ? `<p>Your wallet is on another network.</p><button class="btn solid" data-act="connect">switch to BOT Chain</button>`
          : `<p>${strokes.length ? 'The claim ran out, but your drawing is still here.' : `Hold ${L} for 30 minutes and draw it.`}</p>${claimBtn(strokes.length ? 'claim again' : `claim ${L}`)}`;
    }
    $('.bar h1', root).textContent = title;
    $('.state', root).innerHTML = line;
    const guide = i >= 0 && drew < 0 ? plain(L, false) : '';
    if ($('.guide', root).dataset.l !== guide.length + L) { $('.guide', root).innerHTML = guide; $('.guide', root).dataset.l = guide.length + L; }
    if (veil.dataset.html !== cover.replace(/>\d+:\d\d</g, '')) { veil.innerHTML = cover; veil.dataset.html = cover.replace(/>\d+:\d\d</g, ''); }
    veil.hidden = !cover || busy;
    root.firstElementChild.classList.toggle('drawing', mine() || busy);
    board.els.forEach((el, k) => el.classList.toggle('picked', k === i && drew < 0));
    controls();
  }
  function glyphish(k) { const g = $('.glyph', board.els[k]); return g ? `<div class="won">${g.outerHTML}</div>` : ''; }

  function pick(k) {
    if (busy || k < 0) return;
    if (live) return;
    i = k; justAdded = false; tx.innerHTML = '';
    replace('/app?letter=' + LETTERS[i]);
    load(); status();
    board.els[i].scrollIntoView({ block: 'nearest', inline: 'center', behavior: calm ? 'auto' : 'smooth' });
  }

  async function doClaim() {
    if (busy) return;
    busy = true; status();
    await withTx(tx, (sent) => claim(i, sent), doClaim);
    busy = false; status();
  }

  async function doAdd() {
    if (busy || !mine()) return;
    if (!hasEnoughInk(drawing())) { tx.className = 'tx bad'; tx.textContent = 'Give it a bit more ink'; return; }
    busy = true; status();
    const letter = i, inSet = set;
    const ok = await withTx(tx, async (sent) => {
      tx.textContent = 'Saving your drawing';
      uploaded ??= await upload(drawing());
      tx.textContent = 'Confirm in your wallet';
      await submit(inSet, letter, uploaded, name.trim(), sent);
    }, doAdd);
    busy = false;
    if (ok) { store.del(key()); leap(letter); justAdded = true; setTimeout(() => { justAdded = false; status(); }, calm ? 0 : 1300); }
    status();
  }

  /** The drawing leaves the canvas and jumps into its slot. */
  function leap(k) {
    const to = board.els[k], from = ink.getBoundingClientRect();
    to.scrollIntoView({ block: 'nearest', inline: 'center' });
    ink.style.opacity = 0;
    if (calm) return;
    const b = to.getBoundingClientRect(), fly = document.createElement('div');
    fly.className = 'fly';
    fly.style.cssText = `left:${from.left}px;top:${from.top}px;width:${from.width}px;height:${from.height}px`;
    fly.innerHTML = glyphImg(parseDrawing(drawing()));
    document.body.append(fly);
    gsap.timeline({ onComplete: () => fly.remove() })
      .to(fly, { x: b.left + b.width / 2 - from.left - from.width / 2, duration: 1, ease: 'power1.inOut' }, 0)
      .to(fly, { y: b.top + b.height / 2 - from.top - from.height / 2, duration: 1, ease: 'back.in(1.4)' }, 0)
      .to(fly, { scale: b.width / from.width, rotation: 360, duration: 1, ease: 'power2.in' }, 0);
  }

  root.addEventListener('click', async (e) => {
    const t = e.target.closest('button, a');
    if (!t) return;
    const { brush: b, lead: l, color, act, do: edit } = t.dataset;
    if (t.classList.contains('slot') && !isDrawn(slotsOf()?.[+t.dataset.i] ?? {})) { e.preventDefault(); pick(+t.dataset.i); }
    if (b) { brush = b; controls(); }
    if (l) { lead = +l; controls(); }
    if (color) { const set1 = () => { colors = colors.map((c, k) => (k === lead ? +color : c)); }; if (strokes.length && canDraw()) commit(set1); else if (!strokes.length) { set1(); controls(); } }
    if (edit === 'undo') step(undo, redo);
    if (edit === 'redo') step(redo, undo);
    if (edit === 'mirror') { mirror = !mirror; controls(); }
    if (edit === 'clear' && canDraw()) commit(() => { strokes = []; });
    if (act === 'any') { const f = freeSlots(); pick(f[Math.floor(Math.random() * f.length)] ?? -1); }
    if (act === 'held') pick(heldIndex());
    if (act === 'connect') askConnect();
    if (act === 'claim') doClaim();
  });
  const nameInput = $('[name=name]', root);
  nameInput.addEventListener('input', () => {
    if ([...nameInput.value].length > LIMITS.name) nameInput.value = [...nameInput.value].slice(0, LIMITS.name).join('');
    name = nameInput.value; store.set('26h:name', name);
  });
  $('.add', root).addEventListener('submit', (e) => { e.preventDefault(); doAdd(); });
  const keys = (e) => {
    if (e.target.matches('input')) return;
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); if (e.shiftKey) step(redo, undo); else step(undo, redo); }
    else if (!e.metaKey && !e.ctrlKey && '1234'.includes(e.key)) { brush = BRUSHES[e.key - 1]; controls(); }
  };
  addEventListener('keydown', keys);

  function update(info = {}) {
    board.update();
    if (state.ready && set !== state.current) {
      set = state.current;
      if (heldIndex() >= 0 && wanted < 0) i = heldIndex();
      if (!busy) load();
    }
    status();
    if (info.completed) { wave(board.els); toast(`Set ${info.completed} is finished. Set ${state.current} is open.`); }
  }
  update();
  if (i >= 0) board.els[i].scrollIntoView({ block: 'nearest', inline: 'center' });
  const offs = [on('change', update), on('wallet', () => { if (state.ready && heldIndex() >= 0 && i < 0) pick(heldIndex()); board.update(); status(); })];
  return () => { offs.forEach((f) => f()); removeEventListener('keydown', keys); cancelAnimationFrame(frame); board.destroy(); };
}
