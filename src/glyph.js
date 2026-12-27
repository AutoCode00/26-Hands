// Turns a drawing (data) into SVG. Only numbers and palette colours ever reach the markup.
import { PALETTE, rasterize, RADIUS } from './shared/drawing.js';

const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
export function mix(a, b, t) {
  const A = rgb(a), B = rgb(b);
  return '#' + A.map((v, i) => Math.round(v + (B[i] - v) * t).toString(16).padStart(2, '0')).join('');
}
const INK = '#090A0C';
const r1 = (n) => Math.round(n * 10) / 10;

/** Ramer–Douglas–Peucker. */
export function simplify(p, eps) {
  if (p.length < 3) return p;
  const [a, b] = [p[0], p[p.length - 1]];
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
  let far = 0, at = 0;
  for (let i = 1; i < p.length - 1; i++) {
    const d = len
      ? Math.abs((b[0] - a[0]) * (a[1] - p[i][1]) - (a[0] - p[i][0]) * (b[1] - a[1])) / len
      : Math.hypot(p[i][0] - a[0], p[i][1] - a[1]);
    if (d > far) { far = d; at = i; }
  }
  if (far <= eps) return [a, b];
  return [...simplify(p.slice(0, at + 1), eps).slice(0, -1), ...simplify(p.slice(at), eps)];
}

const poly = (p) => (p.length === 1 ? `M${p[0]}l.1 0` : 'M' + p.map((q) => `${r1(q[0])} ${r1(q[1])}`).join('L'));
function smooth(p) {
  if (p.length < 3) return poly(p);
  let d = `M${r1(p[0][0])} ${r1(p[0][1])}`;
  for (let i = 1; i < p.length - 1; i++) {
    const [x, y] = p[i], n = p[i + 1];
    const last = i === p.length - 2;
    d += `Q${r1(x)} ${r1(y)} ${r1(last ? n[0] : (x + n[0]) / 2)} ${r1(last ? n[1] : (y + n[1]) / 2)}`;
  }
  return d;
}
const line = (d, color, w, extra = '') => `<path d="${d}" stroke="${color}" stroke-width="${r1(w)}" ${extra}/>`;

// A balloon: ten strokes stacked from shadow to shine, each thinner and nearer the light.
function blob(p, main, other) {
  const d = smooth(simplify(p, 2)), W = RADIUS.blob * 2, n = 11;
  let out = '';
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1);
    const color = t < 0.45 ? mix(mix(main, '#1a0010', 0.58), main, t / 0.45) : mix(main, '#ffffff', ((t - 0.45) / 0.55) ** 1.7 * 0.42);
    out += `<path d="${d}" stroke="${color}" stroke-width="${r1(W * (1 - t * 0.8))}" transform="translate(${r1(-t * 24)} ${r1(-t * 30)})"/>`;
  }
  // light bouncing back from below in the second colour, then the gloss
  out += `<path d="${d}" stroke="${other}" stroke-width="7" opacity=".26" transform="translate(42 50)"/>`;
  out += `<path d="${d}" stroke="#fff" stroke-width="17" opacity=".92" pathLength="100" stroke-dasharray="9 4 2 200" stroke-dashoffset="-5" transform="translate(-37 -44)"/>`;
  return `<g stroke-linecap="round" stroke-linejoin="round">${out}</g>`;
}

// Straight, chunky segments pushed back along an isometric axis.
function block(p, main, other) {
  const pts = simplify(p, 34);
  const d = poly(pts), W = RADIUS.block * 2 - 14, n = 24, depth = 88;
  let out = '';
  for (let i = 0; i < n; i++) {
    const t = i / n; // 0 is the far end
    const k = depth * (1 - t);
    out += `<path d="${d}" stroke="${mix(mix(other, INK, 0.62), other, t ** 1.4)}" stroke-width="${W}" transform="translate(${r1(k * 0.87 - 30)} ${r1(k * 0.5 - 18)})"/>`;
  }
  out += `<g transform="translate(-30 -18)">${line(d, mix(main, '#ffffff', 0.45), W)}${line(d, main, W - 9)}</g>`;
  return `<g stroke-linecap="square" stroke-linejoin="miter" stroke-miterlimit="3">${out}</g>`;
}

// 16 × 16 squares. The bottom edge catches the second colour.
function pixel(p, main, other) {
  const cells = rasterize(p, RADIUS.pixel, 16), s = 62.5;
  let out = '';
  for (const c of [...cells].sort((a, b) => a - b)) {
    const x = c % 16, y = (c / 16) | 0;
    const under = y < 15 && !cells.has(c + 16);
    out += `<rect class="px" x="${x * s}" y="${y * s}" width="${s + 0.4}" height="${s + 0.4}" fill="${main}"/>`;
    if (under) out += `<rect class="px" x="${x * s}" y="${y * s + s * 0.62}" width="${s + 0.4}" height="${s * 0.38 + 0.4}" fill="${other}"/>`;
    if (!cells.has(c - 16) || y === 0) out += `<rect class="px" x="${x * s}" y="${y * s}" width="${s + 0.4}" height="13" fill="${mix(main, '#ffffff', 0.6)}"/>`;
  }
  return out;
}

function reach(p, by) {
  const out = p.map((q) => [...q]);
  for (const [end, prev] of [[0, 1], [p.length - 1, p.length - 2]]) {
    const dx = p[end][0] - p[prev][0], dy = p[end][1] - p[prev][1], l = Math.hypot(dx, dy) || 1;
    out[end] = [p[end][0] + (dx / l) * by, p[end][1] + (dy / l) * by];
  }
  return out;
}

// One thick striped line, cut in pieces so it passes over and under itself.
function ribbon(p, main, other) {
  const pts = simplify(p, 2), W = RADIUS.ribbon * 2;
  if (pts.length < 2) return line(poly(pts), main, W, 'stroke-linecap="round"');
  // resample so the pieces are short enough to weave
  const even = [pts[0]];
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i], k = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / 45));
    for (let j = 1; j <= k; j++) even.push([a[0] + ((b[0] - a[0]) * j) / k, a[1] + ((b[1] - a[1]) * j) / k]);
  }
  const step = Math.max(4, Math.ceil(even.length / 14));
  const dark = mix(main, INK, 0.72);
  const cap = (q) => `<circle cx="${r1(q[0])}" cy="${r1(q[1])}" r="${W / 2}" fill="${main}" stroke="none"/>`;
  let out = cap(even[0]);
  for (let i = 0; i < even.length - 1; i += step) {
    const body = even.slice(Math.max(0, i - 1), i + step + 1);
    if (body.length < 2) continue;
    // colour reaches a touch past the dark edge, so no hairline shows where pieces meet
    const d = poly(reach(body, 4));
    out += line(poly(body), dark, W + 14) + line(d, main, W);
    for (const o of [66, 20]) out += line(d, other, o) + line(d, main, o - 16);
  }
  return `<g stroke-linecap="butt" stroke-linejoin="round">${out}${cap(even[even.length - 1])}</g>`;
}
const DRAW = { blob, block, pixel, ribbon };

export function strokeSvg(s, colors) {
  return DRAW[s.b](s.p, PALETTE[colors[s.c]], PALETTE[colors[1 - s.c]]);
}

/** The drawing as SVG content. progress (0–1) cuts it short, for redraw animations. */
export function drawingSvg(d, progress = 1) {
  if (progress >= 1) return d.strokes.map((s) => strokeSvg(s, d.colors)).join('');
  let left = Math.max(1, Math.round(d.strokes.reduce((n, s) => n + s.p.length, 0) * progress));
  let out = '';
  for (const s of d.strokes) {
    if (left <= 0) break;
    out += strokeSvg({ ...s, p: s.p.slice(0, left) }, d.colors);
    left -= s.p.length;
  }
  return out;
}

// a little air, because block letters lean out of the canvas
const BOX = '-60 -60 1120 1120';
const svg = (inner, label, cls = '') =>
  `<svg class="glyph ${cls}" viewBox="${BOX}" fill="none" role="img" aria-label="${label}">${inner}</svg>`;

export const glyph = (d) => svg(drawingSvg(d), d.letter, 'b-' + d.strokes[0].b);

const uris = new WeakMap();
/** The same letter as an image: one node instead of a hundred, for grids and posters. */
export function glyphImg(d) {
  if (!uris.has(d)) uris.set(d, 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="${BOX}" width="560" height="560" fill="none">${drawingSvg(d)}</svg>`));
  return `<img class="glyph" src="${uris.get(d)}" alt="${d.letter}" draggable="false">`;
}

const XML = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = (s) => String(s).replace(/[&<>"']/g, (c) => XML[c]);

/** Built-in plain characters: gaps, digits and punctuation. */
export const plain = (ch, outline = true) =>
  svg(`<text x="500" y="800" text-anchor="middle" font-family="'Rethink Sans Variable', sans-serif" font-weight="700" font-size="880" ${outline ? 'stroke="currentColor" stroke-width="7"' : 'fill="currentColor"'}>${esc(ch)}</text>`, esc(ch), 'plain');
