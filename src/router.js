// Path routing on the real site, hash routing (VITE_ROUTER=hash) where paths are not available.
const HASH = import.meta.env.VITE_ROUTER === 'hash';
const BASE = import.meta.env.BASE_URL.replace(/\/$/, '');
export const href = (p) => (HASH ? '#' + p : BASE + p);

export function here() {
  const raw = HASH ? location.hash.slice(1) || '/' : (location.pathname.slice(BASE.length) || '/') + location.search;
  const url = new URL(raw, 'https://x');
  return { path: url.pathname.replace(/\/$/, '') || '/', query: url.searchParams };
}
export const absolute = (p) => new URL(href(p), location.href).href;

let render = () => {};
export function go(p) {
  if (HASH) { location.hash = p; return; }
  history.pushState(null, '', href(p));
  render();
}
/** Change the address without leaving the page. */
export const replace = (p) => history.replaceState(null, '', href(p));

export function startRouter(fn) {
  render = fn;
  addEventListener(HASH ? 'hashchange' : 'popstate', fn);
  if (!HASH) document.addEventListener('click', (e) => {
    const a = e.target.closest('a[href]');
    if (!a || a.target || a.hasAttribute('download') || e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey) return;
    if (a.origin !== location.origin || !a.pathname.startsWith(BASE + '/') || (a.hash && a.pathname === location.pathname)) return;
    e.preventDefault();
    history.pushState(null, '', a.href);
    render();
  });
  fn();
}
