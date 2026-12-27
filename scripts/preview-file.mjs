// Builds the preview mode as one self-contained HTML file: dist-preview/index.html
process.env.VITE_ROUTER = 'hash';
process.env.VITE_CONTRACT_ADDRESS = '';
const { build } = await import('vite');
const { readFileSync, writeFileSync } = await import('node:fs');
const out = await build({
  logLevel: 'error', base: './',
  build: { outDir: 'dist-preview', emptyOutDir: true, assetsInlineLimit: 1e7, cssCodeSplit: false, write: false, rolldownOptions: { output: { codeSplitting: false } } },
});
const files = (Array.isArray(out) ? out[0] : out).output;
const js = files.filter((f) => f.type === 'chunk'), css = files.find((f) => f.fileName.endsWith('.css')).source;
if (js.length !== 1) throw new Error('expected one script, got ' + js.map((f) => f.fileName));
const uri = (f) => 'data:image/svg+xml;base64,' + readFileSync(f).toString('base64');
const code = js[0].code.replace(/<\/script/g, '<\\/script').replace(/\uFFFD/g, '\\uFFFD').replace(/\$\{[^}]*\}botchain\.svg|\.\/botchain\.svg/g, () => uri('public/botchain.svg'));
if (!code.includes(uri('public/botchain.svg').slice(0, 60))) throw new Error('logo was not inlined');
const html = readFileSync('index.html', 'utf8')
  .replace('/favicon.svg', () => uri('public/favicon.svg'))
  .replace('<script type="module" src="/src/main.js"></script>', '')
  .replace('</title>', '</title><meta name="claude:search" content="26 hands, a shared alphabet website in preview with sample letters. Claim a letter, draw it with four brushes on a canvas, add it to a set of 26, then type a word and make a poster. Near-black page with loud colourful letters.">')
  .replace('</head>', () => `<style>${css}</style></head>`)
  .replace('</body>', () => `<script type="module">${code}</script></body>`);
const { mkdirSync } = await import('node:fs');
mkdirSync('dist-preview', { recursive: true });
writeFileSync('dist-preview/index.html', html);
console.log('dist-preview/index.html', Math.round(html.length / 1024), 'KB');
