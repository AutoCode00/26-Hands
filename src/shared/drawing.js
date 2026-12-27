// The drawing format, shared by the browser and the Worker. A drawing is data, never markup:
// { v: 1, letter: 'K', colors: [0, 5], strokes: [{ b: 'blob', c: 0, p: [[x, y], …] }] }
// Points are integers on a 1000 × 1000 canvas. colors index PALETTE; c says which leads the stroke.

export const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
export const PALETTE = [
  '#FF5A47', '#7A3DF0', '#FFC93C', '#F08BE0', '#C6FF3D',
  '#FFFDFA', '#4DB8FF', '#2B50FF', '#12B886', '#FF8A1F',
];
export const PALETTE_NAMES = ['tomato', 'violet', 'yellow', 'pink', 'lime', 'paper', 'sky', 'cobalt', 'green', 'orange'];
export const BRUSHES = ['blob', 'block', 'pixel', 'ribbon'];
/** Half the ink width of each brush, for coverage and pixel filling. */
export const RADIUS = { blob: 84, block: 66, pixel: 62, ribbon: 62 };
export const LIMITS = { strokes: 40, points: 2400, bytes: 48 * 1024, minPoints: 12, minCoverage: 0.08, name: 24 };

const isInt = (n, max) => Number.isInteger(n) && n >= 0 && n <= max;
const onlyKeys = (o, keys) =>
  o !== null && typeof o === 'object' && !Array.isArray(o) &&
  Object.keys(o).length === keys.length && keys.every((k) => Object.hasOwn(o, k));

function distSq(px, py, a, b) {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const len = dx * dx + dy * dy;
  const t = len ? Math.max(0, Math.min(1, ((px - a[0]) * dx + (py - a[1]) * dy) / len)) : 0;
  const x = px - a[0] - t * dx, y = py - a[1] - t * dy;
  return x * x + y * y;
}

/** Marks every cell of an n × n grid whose centre lies within r of the line. */
export function rasterize(points, r, n, into = new Set()) {
  const s = 1000 / n, cell = (v) => Math.max(0, Math.min(n - 1, Math.floor(v / s)));
  for (let i = 0; i < points.length; i++) {
    const a = points[i], b = points[i + 1] ?? a;
    if (i && b === a) break;
    for (let y = cell(Math.min(a[1], b[1]) - r); y <= cell(Math.max(a[1], b[1]) + r); y++)
      for (let x = cell(Math.min(a[0], b[0]) - r); x <= cell(Math.max(a[0], b[0]) + r); x++)
        if (!into.has(y * n + x) && distSq((x + 0.5) * s, (y + 0.5) * s, a, b) <= r * r) into.add(y * n + x);
  }
  return into;
}

export function coverage(strokes) {
  const cells = new Set();
  for (const s of strokes) rasterize(s.p, RADIUS[s.b], 50, cells);
  return cells.size / 2500;
}

/** Throws unless d matches the format; returns a clean copy with nothing extra in it. */
export function parseDrawing(d) {
  const bad = (m) => { throw new Error(m); };
  if (!onlyKeys(d, ['v', 'letter', 'colors', 'strokes']) || d.v !== 1) bad('not a 26 hands drawing');
  if (typeof d.letter !== 'string' || d.letter.length !== 1 || !LETTERS.includes(d.letter)) bad('letter must be A–Z');
  if (!Array.isArray(d.colors) || d.colors.length !== 2 || !d.colors.every((c) => isInt(c, PALETTE.length - 1))) bad('pick two palette colours');
  if (!Array.isArray(d.strokes) || !d.strokes.length || d.strokes.length > LIMITS.strokes) bad('wrong number of strokes');
  let total = 0;
  const strokes = d.strokes.map((s) => {
    if (!onlyKeys(s, ['b', 'c', 'p']) || !BRUSHES.includes(s.b) || !isInt(s.c, 1)) bad('unknown brush or colour');
    if (!Array.isArray(s.p) || !s.p.length || (total += s.p.length) > LIMITS.points) bad('too many points');
    return {
      b: s.b, c: s.c,
      p: s.p.map((q) => (Array.isArray(q) && q.length === 2 && isInt(q[0], 1000) && isInt(q[1], 1000) ? [q[0], q[1]] : bad('point outside the canvas'))),
    };
  });
  return { v: 1, letter: d.letter, colors: [d.colors[0], d.colors[1]], strokes };
}

export function hasEnoughInk(d) {
  return d.strokes.reduce((n, s) => n + s.p.length, 0) >= LIMITS.minPoints && coverage(d.strokes) >= LIMITS.minCoverage;
}

/** CIDv1 (raw, sha2-256) of some bytes: the same id IPFS gives the file. */
export async function cidOf(bytes) {
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  const all = [1, 0x55, 0x12, 0x20, ...hash];
  const abc = 'abcdefghijklmnopqrstuvwxyz234567';
  let out = 'b', acc = 0, bits = 0;
  for (const byte of all) {
    acc = (acc << 8) | byte; bits += 8;
    while (bits >= 5) { bits -= 5; out += abc[(acc >> bits) & 31]; acc &= (1 << bits) - 1; }
  }
  return bits ? out + abc[(acc << (5 - bits)) & 31] : out;
}
export const CID_PATTERN = /^bafkrei[a-z2-7]{52}$/;
