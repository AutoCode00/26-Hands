// House letters: used as borrowed letters in the hero until visitors have drawn enough,
// and as the sample alphabet when no contract is configured.
import { LETTERS } from './shared/drawing.js';

const PATHS = {
  A: 'M240 830L500 180L760 830|M345 610L655 610',
  B: 'M290 180L290 820|M290 185C780 130 770 480 300 480C840 470 830 850 290 818',
  C: 'M745 300C610 90 235 140 235 500C235 860 610 910 760 700',
  D: 'M280 180L280 820|M280 185C900 140 900 860 280 818',
  E: 'M725 185L290 185L290 815L735 815|M290 500L650 500',
  F: 'M735 185L300 185L300 840|M300 510L660 510',
  G: 'M745 285C600 80 225 140 225 500C225 870 710 910 760 545L540 545',
  H: 'M265 170L265 830|M735 170L735 830|M265 500L735 500',
  I: 'M330 185L670 185|M500 185L500 815|M330 815L670 815',
  J: 'M650 170L650 610C650 910 300 910 280 650',
  K: 'M285 170L285 830|M725 170L300 530|M430 430L745 830',
  L: 'M310 170L310 815L735 815',
  M: 'M205 830L250 180L500 600L750 180L795 830',
  N: 'M255 830L255 180L745 820L745 170',
  O: 'M500 175C120 175 120 825 500 825C880 825 880 175 500 175',
  P: 'M290 835L290 185C860 130 860 610 295 570',
  Q: 'M490 175C110 175 110 810 490 810C870 810 870 175 490 175|M590 620L795 850',
  R: 'M285 835L285 185C850 130 850 590 290 550|M480 560L745 835',
  S: 'M720 285C610 100 260 130 285 330C310 510 720 460 720 680C710 890 330 890 265 700',
  T: 'M225 185L775 185|M500 185L500 835',
  U: 'M260 170L260 560C260 910 740 910 740 560L740 170',
  V: 'M240 170L500 815L760 170',
  W: 'M170 170L325 815L500 350L675 815L830 170',
  X: 'M260 170L740 830|M740 170L260 830',
  Y: 'M245 170L500 510L755 170|M500 510L500 835',
  Z: 'M260 185L740 185L260 815L750 815',
};

function trace(path) {
  return path.split('|').map((part) => {
    const out = [];
    for (const [, cmd, nums] of part.matchAll(/([MLC])([^MLC]*)/g)) {
      const n = nums.trim().split(/\s+/).map(Number), a = out[out.length - 1];
      if (cmd === 'M') out.push([n[0], n[1]]);
      else if (cmd === 'L') for (let i = 1; i <= 8; i++) out.push([a[0] + ((n[0] - a[0]) * i) / 8, a[1] + ((n[1] - a[1]) * i) / 8]);
      else for (let i = 1; i <= 20; i++) {
        const t = i / 20, u = 1 - t, w = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t];
        out.push([0, 1].map((k) => w[0] * a[k] + w[1] * n[k] + w[2] * n[2 + k] + w[3] * n[4 + k]));
      }
    }
    return out;
  });
}

const LOOKS = [
  ['blob', 0, 9], ['block', 1, 3], ['pixel', 2, 9], ['ribbon', 4, 8], ['blob', 3, 5], ['block', 0, 2], ['ribbon', 6, 7],
  ['pixel', 4, 8], ['blob', 6, 3], ['block', 2, 0], ['ribbon', 3, 0], ['pixel', 0, 3], ['blob', 4, 2], ['block', 6, 7], ['ribbon', 9, 2],
];
const FIXED = { H: 0, A: 1, N: 2, D: 3, S: 4 }; // the hero word shows every brush

/** A house drawing. seed changes brush, colours, lean and wobble. */
export function houseDrawing(letter, seed = 2) {
  const i = LETTERS.indexOf(letter);
  const [b, c1, c2] = LOOKS[seed === 2 && letter in FIXED ? FIXED[letter] : (i * 7 + seed * 4 + (i >> 2)) % LOOKS.length];
  const lean = b === 'pixel' ? 0 : (((i * 5 + seed * 3) % 7) - 3) * 0.035;
  const wob = b === 'pixel' || b === 'block' ? 0 : 9;
  const clamp = (v) => Math.max(0, Math.min(1000, Math.round(v)));
  return {
    v: 1, letter, colors: [c1, c2],
    strokes: trace(PATHS[letter]).map((p) => ({
      b, c: 0,
      p: p.map(([x, y]) => [clamp(x + (500 - y) * lean + Math.sin(y / 90 + i) * wob), clamp(y + Math.cos(x / 100 + i + seed) * wob)]),
    })),
  };
}
