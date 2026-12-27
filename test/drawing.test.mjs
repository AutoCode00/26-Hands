import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { parseDrawing, hasEnoughInk, cidOf, CID_PATTERN } from '../src/shared/drawing.js';
import worker from '../worker/src/index.js';

const line = Array.from({ length: 20 }, (_, i) => [300, 100 + i * 40]);
const good = () => ({ v: 1, letter: 'I', colors: [0, 5], strokes: [{ b: 'blob', c: 0, p: line }] });
const env = () => { const m = new Map(); return { m, DRAWINGS: { get: async (k) => m.get(k) ?? null, put: async (k, v) => void m.set(k, v) } }; };
const post = (body, e = env(), headers = {}) => worker.fetch(new Request('https://w/upload', { method: 'POST', headers, body: typeof body === 'string' ? body : JSON.stringify(body) }), e);

test('accepts a valid drawing', () => assert.deepEqual(parseDrawing(good()), good()));

test('rejects anything outside the format', () => {
  const cases = [
    null, [], 'x', { ...good(), svg: '<svg/>' }, { ...good(), v: 2 }, { ...good(), letter: 'a' }, { ...good(), letter: 'AB' }, { ...good(), letter: '' },
    { ...good(), colors: [0, 10] }, { ...good(), colors: ['red', 1] }, { ...good(), strokes: [] },
    { ...good(), strokes: [{ b: 'spray', c: 0, p: line }] }, { ...good(), strokes: [{ b: 'blob', c: 0, p: line, onload: 'x' }] },
    { ...good(), strokes: [{ b: 'blob', c: 0, p: [['"><script>', 1]] }] }, { ...good(), strokes: [{ b: 'blob', c: 0, p: [[1001, 0]] }] },
    { ...good(), strokes: [{ b: 'blob', c: 0, p: [[1.5, 0]] }] }, { ...good(), strokes: Array(41).fill(good().strokes[0]) },
  ];
  for (const c of cases) assert.throws(() => parseDrawing(c), undefined, JSON.stringify(c)?.slice(0, 80));
});

test('asks for more ink', () => {
  assert.equal(hasEnoughInk(good()), true);
  const g = good();
  assert.equal(hasEnoughInk({ ...g, strokes: [{ b: 'blob', c: 0, p: line.slice(0, 11) }] }), false, 'too few points');
  assert.equal(hasEnoughInk({ ...g, strokes: [{ b: 'blob', c: 0, p: Array(50).fill([500, 500]) }] }), false, 'a dot');
});

test('cid is a CIDv1 over the sha256', async () => {
  const bytes = new TextEncoder().encode('hello');
  const cid = await cidOf(bytes);
  assert.match(cid, CID_PATTERN);
  // decode base32 back and compare with node's own hash
  let bits = ''; for (const ch of cid.slice(1)) bits += 'abcdefghijklmnopqrstuvwxyz234567'.indexOf(ch).toString(2).padStart(5, '0');
  const out = Buffer.from(bits.match(/.{8}/g).map((b) => parseInt(b, 2)));
  assert.equal(out.toString('hex'), '01551220' + createHash('sha256').update('hello').digest('hex'));
});

test('worker: upload then read back', async () => {
  const e = env();
  const r = await post(good(), e);
  assert.equal(r.status, 200);
  const { cid } = await r.json();
  const back = await worker.fetch(new Request('https://w/ipfs/' + cid), e);
  const text = await back.text();
  assert.deepEqual(JSON.parse(text), good());
  assert.equal(await cidOf(new TextEncoder().encode(text)), cid);
});

test('worker: refusals', async () => {
  assert.equal((await post('<svg onload=alert(1)>')).status, 400);
  assert.equal((await post({ ...good(), html: 'x' })).status, 400);
  assert.equal((await post({ ...good(), strokes: [{ b: 'blob', c: 0, p: [[1, 1]] }] })).status, 422);
  assert.equal((await post(' '.repeat(50000))).status, 413);
  assert.equal((await post(good(), { ...env(), ALLOWED_ORIGINS: 'https://a.com' }, { origin: 'https://b.com' })).status, 403);
  assert.equal((await post(good(), { ...env(), LIMITER: { limit: async () => ({ success: false }) } })).status, 429);
  assert.equal((await worker.fetch(new Request('https://w/ipfs/../x'), env())).status, 404);
});
