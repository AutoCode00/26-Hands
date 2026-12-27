import { PREVIEW, HIDDEN } from './config.js';
import { LETTERS } from './shared/drawing.js';

const src = PREVIEW ? await import('./preview.js') : await import('./chain.js');
export const { explain, hasWallet, upload, reopen, isCurator, onRightChain } = src;

export const state = {
  ready: false, error: false, current: 1, sets: {}, account: null, wrongChain: false, skew: 0,
};
const bus = new EventTarget();
/** Subscribe to a change; returns an unsubscribe function. */
export function on(type, fn) {
  const h = (e) => fn(e.detail);
  bus.addEventListener(type, h);
  return () => bus.removeEventListener(type, h);
}
const emit = (type, detail) => bus.dispatchEvent(new CustomEvent(type, { detail }));

export const now = () => Date.now() / 1000 + state.skew;
export const same = (a, b) => !!a && !!b && a.toLowerCase() === b.toLowerCase();
export const short = (a) => `${a.slice(0, 6)}…${a.slice(-4)}`;
export const who = (g) => g.name.trim() || short(g.artist);

const drawings = new Map();
/** The validated drawing for a glyph, once loaded. */
export const drawingOf = (g) => (g ? drawings.get(g.cid)?.value : null) ?? null;
async function fetchDrawing(g, i) {
  let entry = drawings.get(g.cid);
  if (!entry || (entry.failed && Date.now() - entry.failed > 30000)) {
    entry = {};
    drawings.set(g.cid, entry);
    entry.promise = src.readDrawing(g.cid).then((d) => { entry.value = d; }, () => { entry.failed = Date.now(); });
  }
  await entry.promise;
  if (entry.value && entry.value.letter !== LETTERS[i]) entry.value = null; // right file, wrong slot
}

const signature = (s) => JSON.stringify(s);
async function loadSet(n) {
  const slots = await src.readSet(n);
  slots.forEach((s, i) => { if (s.glyph) s.glyph.hidden = HIDDEN.includes(`${n}:${LETTERS[i]}`); });
  const before = state.sets[n];
  const changed = !before || signature(before) !== signature(slots);
  state.sets[n] = slots;
  // a slow or missing drawing must not hold up the alphabet: wait a moment, then fill it in later
  const missing = slots.map((s, i) => [s.glyph, i]).filter(([g]) => g && !g.hidden && !drawingOf(g));
  if (missing.length) {
    let late = false;
    const all = Promise.all(missing.map(([g, i]) => fetchDrawing(g, i))).then(() => { if (late && missing.some(([g]) => drawingOf(g))) emit('change', {}); });
    await Promise.race([all, new Promise((r) => setTimeout(r, 2500))]);
    late = true;
  }
  return changed;
}

let loading = null;
/** Reads the head and the current set; older sets are read once. */
export function refresh() {
  return (loading ??= (async () => {
    try {
      const before = state.current, first = !state.ready;
      const head = await src.readHead();
      state.skew = head.now - Date.now() / 1000;
      state.current = head.current;
      const need = [head.current];
      if (first) for (let n = head.current - 1; n >= 1 && n >= head.current - 12; n--) need.push(n);
      else for (let n = before; n < head.current; n++) need.push(n);
      const changed = (await Promise.all(need.map(loadSet))).some(Boolean);
      const recovered = state.error;
      state.ready = true; state.error = false;
      if (changed || first || recovered) emit('change', { completed: !first && head.current > before ? before : null });
    } catch (e) {
      console.warn('refresh failed', e);
      if (!state.error) { state.error = true; emit('change', {}); }
    } finally { loading = null; }
  })());
}
/** Makes sure one set is loaded (for deep links to older sets). */
export async function needSet(n) {
  if (state.sets[n] || !Number.isInteger(n) || n < 1 || n > state.current) return;
  await loadSet(n);
}

export const isDrawn = (s) => !!s.glyph;
export const isClaimed = (s) => !s.glyph && !!s.claim && s.claim.until > now();
export const slotsOf = (n = state.current) => state.sets[n] ?? null;
export const filled = (n) => slotsOf(n)?.filter(isDrawn).length ?? 0;
export const freeSlots = () => (slotsOf() ?? []).map((s, i) => i).filter((i) => !isDrawn(slotsOf()[i]) && !isClaimed(slotsOf()[i]));
export const lettersDrawn = () => (state.current - 1) * 26 + filled(state.current);
export const finishedSets = () => Object.keys(state.sets).map(Number).filter((n) => n < state.current).sort((a, b) => b - a);
export const drewIndex = () => (state.account ? (slotsOf() ?? []).findIndex((s) => same(s.glyph?.artist, state.account)) : -1);
export const heldIndex = () => (state.account ? (slotsOf() ?? []).findIndex((s) => isClaimed(s) && same(s.claim.by, state.account)) : -1);

export async function connect(silent) {
  const a = await src.connect(silent);
  state.account = a;
  state.wrongChain = !!a && !(await src.onRightChain());
  emit('wallet');
  return a;
}
src.watchWallet(async (a) => {
  if (a !== undefined) state.account = a;
  state.wrongChain = !!state.account && !(await src.onRightChain());
  emit('wallet');
});
export async function claim(i, onSent) { await src.claim(i, onSent); await loading; await refresh(); }
export async function submit(set, i, cid, name, onSent) { await src.submit(set, i, cid, name, onSent); await loading; await refresh(); }

// claims also change when time passes, not only when somebody sends a transaction
let freeBefore = '';
export function start() {
  refresh();
  if (!PREVIEW) connect(true).catch(() => {});
  setInterval(() => { if (!document.hidden) refresh(); }, 12000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(); });
  setInterval(() => {
    emit('tick');
    const f = freeSlots().join();
    if (state.ready && f !== freeBefore) { const had = freeBefore; freeBefore = f; if (had) emit('change', {}); }
  }, 1000);
}
