// Preview data source, used while no contract address is configured. Everything stays in this
// tab: sample letters, a pretend wallet and pretend transactions. The site says so in a banner.
import { houseDrawing } from './house.js';
import { LETTERS, cidOf } from './shared/drawing.js';

export class Friendly extends Error {}
const now = () => Math.floor(Date.now() / 1000);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const ME = '0x26a0000000000000000000000000000000000026';
const drawings = new Map();
const t0 = now();

const sample = (set, i) => {
  const cid = `sample-${set}-${LETTERS[i]}`;
  drawings.set(cid, houseDrawing(LETTERS[i], set - 1));
  return { artist: '0x' + (set * 100 + i).toString(16).padStart(40, '0'), cid, name: `sample ${set}·${i + 1}`, at: t0 - (4 - set) * 86400 + i * 1700 };
};
const OPEN = [...'KQXBMYEV'].map((l) => LETTERS.indexOf(l));
const sets = { 1: null, 2: null, 3: null };
for (const n of [1, 2, 3])
  sets[n] = [...LETTERS].map((_, i) => ({ glyph: n === 3 && OPEN.includes(i) ? null : sample(n, i), claim: null }));
sets[3][LETTERS.indexOf('M')].claim = { by: '0x' + '9'.repeat(40), until: t0 + 760 };
let current = 3;

export const readHead = async () => ({ current, now: now() });
export const readSet = async (n) => structuredClone(sets[n]);
export const readDrawing = async (cid) => structuredClone(drawings.get(cid));
export const isCurator = async () => false;
export async function upload(d) {
  const cid = await cidOf(new TextEncoder().encode(JSON.stringify(d)));
  drawings.set(cid, structuredClone(d));
  return cid;
}
export const hasWallet = () => true;
export const connect = async (silent) => (silent ? null : ME);
export const onRightChain = async () => true;
export const watchWallet = () => {};
export const explain = (e) => (e instanceof Friendly ? e.message : 'Something went wrong. Try again.');

export async function claim(i, onSent) {
  await wait(500); onSent?.(null); await wait(700);
  const s = sets[current];
  if (s.some((x) => x.glyph?.artist === ME)) throw new Friendly('You already drew a letter in this set.');
  const held = s.findIndex((x, j) => j !== i && x.claim?.by === ME && x.claim.until > now());
  if (held >= 0) throw new Friendly('You are already holding another letter. Finish it first.');
  if (s[i].glyph || s[i].claim?.until > now()) throw new Friendly('Somebody is drawing this letter right now.');
  s[i].claim = { by: ME, until: now() + 1800 };
}
export async function submit(set, i, cid, name, onSent) {
  await wait(500); onSent?.(null); await wait(700);
  const s = sets[set][i];
  if (s.claim?.by !== ME || s.claim.until <= now()) throw new Friendly('Your claim ran out. Claim the letter again.');
  sets[set][i] = { glyph: { artist: ME, cid, name, at: now() }, claim: null };
  if (sets[set].every((x) => x.glyph)) {
    current = set + 1;
    sets[current] = [...LETTERS].map(() => ({ glyph: null, claim: null }));
  }
}
export const reopen = async () => {};
