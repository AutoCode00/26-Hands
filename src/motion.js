import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { MorphSVGPlugin } from 'gsap/MorphSVGPlugin';
import { CustomEase } from 'gsap/CustomEase';
import { CustomBounce } from 'gsap/CustomBounce';
import { drawingSvg } from './glyph.js';
gsap.registerPlugin(ScrollTrigger, MorphSVGPlugin, CustomEase, CustomBounce);
CustomBounce.create('drop', { strength: 0.5, squash: 2, squashID: 'drop-squash' });
export { gsap, ScrollTrigger };

export const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Draws the letter again, stroke by stroke, in the order the artist made it. */
export function redraw(svg, d, duration = 1.8, delay = 0) {
  if (calm) return null;
  svg.innerHTML = '';
  const s = { t: 0 };
  return gsap.to(s, { t: 1, duration, delay, ease: 'power1.inOut', onUpdate: () => { svg.innerHTML = drawingSvg(d, s.t); }, onComplete: () => { svg.innerHTML = drawingSvg(d); } });
}

/** Each brush arrives with its own temper. el holds an inline glyph svg. */
export function enter(el, d, delay = 0) {
  if (calm) return;
  const svg = el.querySelector('svg');
  if (!svg || !d) return;
  const kind = d.strokes[0].b;
  gsap.set(el, { transformOrigin: '50% 90%' });
  if (kind === 'blob') {
    gsap.fromTo(el, { yPercent: -160 }, { yPercent: 0, duration: 1.7, delay, ease: 'drop' });
    gsap.fromTo(el, { scaleX: 1, scaleY: 1 }, { scaleX: 1.25, scaleY: 0.72, duration: 1.7, delay, ease: 'drop-squash' });
  } else if (kind === 'block') {
    gsap.fromTo(el, { rotation: -200, scale: 0.2, opacity: 0, transformOrigin: '50% 50%' }, { rotation: 0, scale: 1, opacity: 1, duration: 1.3, delay, ease: 'back.out(1.6)' });
  } else if (kind === 'pixel') {
    gsap.fromTo(svg.querySelectorAll('.px'), { opacity: 0, y: -260 }, { opacity: 1, y: 0, duration: 0.45, delay, ease: 'power2.out', stagger: { amount: 1, from: 'end' } });
  } else redraw(svg, d, 1.5, delay);
}

/** A small answer to a hover, again per brush. */
export function poke(el, d) {
  if (calm || !d || gsap.isTweening(el)) return;
  const kind = d.strokes[0].b;
  const tl = gsap.timeline();
  if (kind === 'blob') tl.to(el, { scaleX: 1.16, scaleY: 0.82, duration: 0.14, transformOrigin: '50% 90%' }).to(el, { scaleX: 1, scaleY: 1, duration: 0.9, ease: 'elastic.out(1.1,.35)' });
  else if (kind === 'block') tl.to(el, { rotation: '+=90', duration: 0.6, ease: 'back.inOut(1.7)', transformOrigin: '50% 50%' }).to(el, { rotation: 0, duration: 0.6, ease: 'back.inOut(1.7)' }, '+=.1');
  else if (kind === 'pixel') tl.to(el, { y: -26, duration: 0.24, ease: 'steps(4)' }).to(el, { y: 0, duration: 0.24, ease: 'steps(4)' });
  else { const s = el.querySelector('svg'); if (s) redraw(s, d, 0.9); }
}

export function wave(els) {
  if (calm) return;
  gsap.timeline().to(els, { y: -46, duration: 0.26, ease: 'power2.out', stagger: 0.045 }).to(els, { y: 0, duration: 0.7, ease: 'bounce.out', stagger: 0.045 }, 0.26);
}
