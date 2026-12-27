// The whole flow in live mode: the production bundle, the real contract on a local chain
// (id 677), the real Worker code behind a small HTTP server and a stand-in for MetaMask.
import { createServer } from 'node:http';
import { readFileSync, mkdirSync } from 'node:fs';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import ganache from 'ganache';
import { BrowserProvider, ContractFactory } from 'ethers';
import { build, preview } from 'vite';
import worker from '../../worker/src/index.js';
import { houseDrawing } from '../../src/house.js';
import { LETTERS, coverage } from '../../src/shared/drawing.js';

const { chromium } = createRequire('/')('playwright');
const root = new URL('../..', import.meta.url).pathname, out = root + 'test/e2e/out/';
mkdirSync(out, { recursive: true });
const { abi, bytecode } = JSON.parse(readFileSync(root + 'src/shared/Alphabet.json'));
const step = (t) => console.log('✓', t);

const chain = ganache.server({ logging: { quiet: true }, chain: { hardfork: 'merge', chainId: 677 }, wallet: { totalAccounts: 30 } });
await chain.listen(8645);
const provider = new BrowserProvider(chain.provider, undefined, { cacheTimeout: -1 }); provider.pollingInterval = 20;
const accounts = (await provider.listAccounts()).map((a) => a.address);
const contract = await (await new ContractFactory(abi, bytecode, await provider.getSigner(accounts[0])).deploy()).waitForDeployment();
const address = await contract.getAddress();

const kv = new Map(), env = { DRAWINGS: { get: async (k) => kv.get(k) ?? null, put: async (k, v) => void kv.set(k, v) } };
const http = createServer(async (req, res) => {
  const chunks = []; for await (const c of req) chunks.push(c);
  const r = await worker.fetch(new Request('http://localhost:8646' + req.url, { method: req.method, headers: req.headers, body: chunks.length ? Buffer.concat(chunks) : undefined }), env);
  res.writeHead(r.status, Object.fromEntries(r.headers)); res.end(Buffer.from(await r.arrayBuffer()));
}).listen(8646);

Object.assign(process.env, { VITE_CONTRACT_ADDRESS: address, VITE_WORKER_URL: 'http://localhost:8646', VITE_RPC_URL: 'http://localhost:8645' });
await build({ root, logLevel: 'error', build: { outDir: 'test/e2e/out/dist', emptyOutDir: true } });
const site = await preview({ root, logLevel: 'error', build: { outDir: 'test/e2e/out/dist' }, preview: { port: 8647 } });
const U = 'http://localhost:8647';

const browser = await chromium.launch();
const errors = [];
async function visitor(account, opts = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, ...opts });
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errors.push(e.message));
  if (account) await p.addInitScript(({ account }) => {
    let chainId = sessionStorage.chain ?? '0x1', known = !!sessionStorage.chain; const on = {};
    window.calls = [];
    window.ethereum = {
      isMetaMask: true, on: (e, f) => { on[e] = f; }, removeListener() {},
      async request({ method, params }) {
        window.calls.push(method);
        if (method === 'eth_chainId') return chainId;
        if (method === 'eth_accounts') return sessionStorage.ok ? [account] : [];
        if (method === 'eth_requestAccounts') { sessionStorage.ok = 1; return [account]; }
        if (method === 'wallet_switchEthereumChain') { if (!known) throw { code: 4902, message: 'unknown chain' }; chainId = params[0].chainId; return null; }
        if (method === 'wallet_addEthereumChain') { window.added = params[0]; known = true; chainId = sessionStorage.chain = params[0].chainId; on.chainChanged?.(chainId); return null; }
        if (method === 'eth_sendTransaction' && window.reject) { window.reject = false; throw { code: 4001, message: 'User rejected' }; }
        const r = await (await fetch('http://localhost:8645', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) })).json();
        if (r.error) throw r.error;
        return r.result;
      },
    };
  }, { account });
  return p;
}
const see = (p, text, sel = '.studio') => p.locator(sel).filter({ hasText: text }).first().waitFor({ timeout: 15000 });
async function drawStroke(p, points) {
  const b = await p.locator('.ink').boundingBox();
  const at = ([x, y]) => [b.x + (x / 1000) * b.width, b.y + (y / 1000) * b.height];
  await p.mouse.move(...at(points[0])); await p.mouse.down();
  for (const q of points.slice(1)) await p.mouse.move(...at(q), { steps: 2 });
  await p.mouse.up();
}
const seed = async (signer, i) => {
  const c = contract.connect(await provider.getSigner(signer));
  const r = await worker.fetch(new Request('http://x/upload', { method: 'POST', body: JSON.stringify(houseDrawing(LETTERS[i], 1)) }), env);
  const { cid } = await r.json();
  await (await c.claim(i)).wait(); await (await c.submit(1, i, cid, 'hand ' + i)).wait();
};

try {
  // an empty alphabet still reads well
  const guest = await visitor(null);
  await guest.goto(U); await see(guest, 'set 1 is 0/26', '.marquee'); await see(guest, 'still being drawn', '.finished');
  await guest.waitForTimeout(1500); await guest.screenshot({ path: out + 'empty.png' });
  assert.equal(await guest.locator('.preview-note').count(), 0);
  const scan = await guest.locator('footer a', { hasText: 'explorer' }).getAttribute('href');
  assert.equal(scan.toLowerCase(), `https://scan.botchain.ai/address/${address}`.toLowerCase());
  const feet = await guest.locator('footer a').evaluateAll((a) => a.map((x) => x.href));
  assert.ok(!feet.some((h) => /github\.com|x\.com|twitter/.test(h)), 'no GitHub or X in the footer');
  await guest.goto(U + '/app?letter=K'); await guest.click('[data-act=connect]'); await see(guest, 'MetaMask is not installed', '#toast');
  step('guest: empty set, footer, no MetaMask');

  const ana = await visitor(accounts[1]);
  await ana.goto(U + '/app?letter=K');
  await ana.click('[data-act=connect]');
  await ana.click('[data-act=claim]:has-text("claim K")', { trial: true });
  assert.deepEqual(await ana.evaluate(() => [added.chainId, added.rpcUrls.length]), ['0x2a5', 1]);
  step('connect adds and switches to chain 677');

  await ana.evaluate(() => { window.reject = true; });
  await ana.click('[data-act=claim]'); await see(ana, 'You declined it in the wallet');
  await ana.click('[data-retry]'); await see(ana, 'drawing K');
  assert.match(await ana.locator('.state').innerText(), /^(30:00|29:\d\d) left$/);
  step('rejected claim can be retried, countdown runs');

  await drawStroke(ana, [[300, 200], [310, 260]]);
  await ana.click('.add .btn'); await see(ana, 'Give it a bit more ink');
  await ana.click('[data-do=clear]'); assert.equal(await ana.locator('.done > *').count(), 0);
  await ana.click('[data-do=undo]'); assert.equal(await ana.locator('.done > *').count(), 1);
  await ana.click('[data-do=undo]');
  await drawStroke(ana, [[290, 170], [285, 400], [290, 830]]);
  await ana.click('[data-brush=ribbon]'); await ana.click('[data-lead="1"]'); await ana.click('[data-color="4"]');
  await drawStroke(ana, [[720, 170], [500, 360], [310, 520]]);
  await ana.click('[data-brush=block]');
  await drawStroke(ana, [[420, 440], [560, 620], [740, 830]]);
  await ana.click('[data-do=mirror]'); await ana.click('[data-brush=pixel]');
  await drawStroke(ana, [[100, 100], [120, 140]]);
  assert.equal(await ana.locator('.done > *').count() >= 5, true, 'mirror adds a twin');
  await ana.keyboard.press('Control+z'); await ana.click('[data-do=mirror]');
  await ana.screenshot({ path: out + 'drawing.png' });
  step('brushes, colours, undo, clear, mirror, ink check');

  // somebody else looks at the same slot
  const ben = await visitor(accounts[2]);
  await ben.goto(U + '/app?letter=K'); await see(ben, 'Somebody is drawing K. Free again in');
  step('others see the claim');

  // 31 minutes later
  await chain.provider.request({ method: 'evm_increaseTime', params: [1860] }); await chain.provider.request({ method: 'evm_mine', params: [] });
  await ana.reload(); await see(ana, 'your drawing is still here');
  await ana.click('[data-act=claim]:has-text("claim again")'); await see(ana, 'drawing K');
  assert.equal(await ana.locator('.done > g').count(), 3, 'the drawing came back');
  step('expired claim keeps the drawing, claim again');

  await ana.fill('[name=name]', '<img src=x onerror=alert(1)> too long');
  assert.equal((await ana.inputValue('[name=name]')).length, 24);
  await ana.click('.add .btn');
  await see(ana, "You're the K. Come back for the next set");
  await ana.waitForTimeout(1300); await ana.screenshot({ path: out + 'added.png' });
  const g = await contract.glyphs(1, 10);
  assert.equal(g.artist, accounts[1]); assert.ok(kv.has(g.cid));
  const saved = JSON.parse(kv.get(g.cid)); assert.ok(coverage(saved.strokes) > 0.08);
  step(`added on chain (${saved.strokes.length} strokes, ${kv.get(g.cid).length} bytes)`);

  await guest.goto(U); await guest.locator('#board .drawn[data-i="10"]').waitFor();
  assert.equal(await guest.locator('#board img[src="x"]').count(), 0, 'names are escaped');
  await guest.goto(U + '/a/1/K'); await see(guest, 'K, by <img', '.facts');
  step('everybody sees it, names are escaped');

  // tampered content must not be shown
  const good = kv.get(g.cid); kv.set(g.cid, good.replace('"ribbon"', '"blob"'));
  const fresh = await visitor(null); // no cached copy
  await fresh.goto(U + '/a/1/K'); await see(fresh, 'could not be loaded', '.facts'); kv.set(g.cid, good);
  step('tampered drawing refused');

  // finish the set, the last letter through the page
  const rest = [...LETTERS].map((_, i) => i).filter((i) => i !== 10 && i !== 16);
  for (let n = 0; n < rest.length; n++) await seed(accounts[n + 3], rest[n]);
  await ben.goto(U + '/app?letter=Q'); await ben.click('[data-act=connect]'); await ben.click('[data-act=claim]'); await see(ben, 'drawing Q');
  for (const s of houseDrawing('Q', 0).strokes) await drawStroke(ben, s.p);
  await ben.click('.add .btn'); await see(ben, 'Set 1 is finished. Set 2 is open.', '#toast');
  assert.equal(await contract.current(), 2n);
  step('26th letter finishes set 1 and opens set 2');

  await guest.goto(U + '/type?text=quick fox'); await guest.locator('.poster img').first().waitFor();
  assert.equal(await guest.locator('.poster .plain').count(), 0);
  const [file] = await Promise.all([guest.waitForEvent('download'), guest.click('.save')]);
  await file.saveAs(out + 'poster.png');
  step('poster ' + file.suggestedFilename());
  await guest.goto(U + '/sets'); await see(guest, 'set 2', '.allsets');
  assert.deepEqual(errors, []);
  step('no page errors');
} finally {
  await browser.close(); await chain.close(); http.close(); site.httpServer.close();
}
process.exit(0);
