// Live data source: reads through the public RPC, writes through MetaMask.
import { JsonRpcProvider, BrowserProvider, Contract } from 'ethers';
import { abi } from './shared/abi.json';
import { CHAIN, CONTRACT_ADDRESS, CURRENCY, WORKER_URL } from './config.js';
import { cidOf, CID_PATTERN, parseDrawing, LIMITS } from './shared/drawing.js';

const rpc = new JsonRpcProvider(CHAIN.rpc, CHAIN.id, { staticNetwork: true, batchMaxCount: 10 });
const reader = new Contract(CONTRACT_ADDRESS, abi, rpc);
const HEX_ID = '0x' + CHAIN.id.toString(16);

/** An error whose message can be shown as is. */
export class Friendly extends Error {}

export async function readHead() {
  const [block, current] = await Promise.all([rpc.getBlock('latest'), reader.current()]);
  return { current: Number(current), now: block.timestamp };
}
export async function readSet(n) {
  const [g, c] = await reader.getSet(n);
  return g.map((x, i) => ({
    glyph: BigInt(x.artist) ? { artist: x.artist, cid: x.cid, name: [...x.name].slice(0, LIMITS.name).join(''), at: Number(x.at) } : null,
    claim: Number(c[i].until) ? { by: c[i].by, until: Number(c[i].until) } : null,
  }));
}
export const isCurator = async (a) => (await reader.curator()).toLowerCase() === a.toLowerCase();

/** Fetches a drawing and checks that it is the exact content the chain points to. */
export async function readDrawing(cid) {
  if (!CID_PATTERN.test(cid)) throw new Error('unknown cid');
  for (const base of [WORKER_URL, 'https://ipfs.io']) {
    try {
      const r = await fetch(`${base}/ipfs/${cid}`, { signal: AbortSignal.timeout(12000) });
      if (!r.ok) continue;
      const bytes = new Uint8Array(await r.arrayBuffer());
      if ((await cidOf(bytes)) === cid) return parseDrawing(JSON.parse(new TextDecoder().decode(bytes)));
    } catch { /* try the next gateway */ }
  }
  throw new Error('drawing unavailable');
}

export async function upload(drawing) {
  let r;
  try { r = await fetch(`${WORKER_URL}/upload`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(drawing) }); }
  catch { throw new Friendly('Could not reach the drawing store. Your drawing is safe, try again.'); }
  const out = await r.json().catch(() => ({}));
  if (!r.ok) throw new Friendly(out.error || 'The drawing could not be saved. Try again.');
  return out.cid;
}

// ---- wallet ----
let injected = null;
const found = [];
window.addEventListener('eip6963:announceProvider', (e) => found.push(e.detail));
window.dispatchEvent(new Event('eip6963:requestProvider'));
function getInjected() {
  return (injected ??= found.find((d) => d.info?.rdns === 'io.metamask')?.provider ??
    window.ethereum?.providers?.find((p) => p.isMetaMask) ?? window.ethereum ?? null);
}
export const hasWallet = () => !!getInjected();

async function switchChain() {
  const eth = getInjected();
  if (parseInt(await eth.request({ method: 'eth_chainId' }), 16) === CHAIN.id) return;
  try {
    await eth.request({ method: 'wallet_switchEthereumChain', params: [{ chainId: HEX_ID }] });
  } catch (e) {
    if (isRejection(e)) throw e;
    await eth.request({
      method: 'wallet_addEthereumChain',
      params: [{ chainId: HEX_ID, chainName: CHAIN.name, nativeCurrency: CURRENCY, rpcUrls: [CHAIN.rpc], blockExplorerUrls: [CHAIN.scan] }],
    });
  }
  if (parseInt(await eth.request({ method: 'eth_chainId' }), 16) !== CHAIN.id) throw new Friendly('Switch to BOT Chain');
}
export async function connect(silent = false) {
  const eth = getInjected();
  if (!eth) { if (silent) return null; throw new Friendly('MetaMask is not installed. You can still look around and type.'); }
  const accounts = await eth.request({ method: silent ? 'eth_accounts' : 'eth_requestAccounts' });
  if (!accounts[0]) return null;
  if (!silent) await switchChain();
  return accounts[0];
}
export const onRightChain = async () => !hasWallet() || parseInt(await getInjected().request({ method: 'eth_chainId' }), 16) === CHAIN.id;
export function watchWallet(cb) {
  getInjected()?.on?.('accountsChanged', (a) => cb(a[0] ?? null));
  getInjected()?.on?.('chainChanged', () => cb(undefined));
}

const isRejection = (e) => e?.code === 4001 || e?.code === 'ACTION_REJECTED' || e?.info?.error?.code === 4001;
const REVERTS = {
  SlotTaken: 'Somebody just finished this letter. Pick another one.',
  SlotClaimed: 'Somebody is drawing this letter right now.',
  AlreadyDrew: 'You already drew a letter in this set.',
  AlreadyHolding: 'You are already holding another letter. Finish it first.',
  NotCurrentSet: 'This set is finished. Pick a letter in the new one.',
  NotYourClaim: 'Your claim ran out. Claim the letter again.',
  NotCurator: 'Only the curator can do that.',
};
export function explain(e) {
  if (e instanceof Friendly) return e.message;
  if (isRejection(e)) return 'You declined it in the wallet. Nothing was sent.';
  const data = [e?.data, e?.data?.data, e?.error?.data, e?.info?.error?.data, e?.info?.error?.data?.data].find((d) => typeof d === 'string' && d.length > 9);
  const name = e?.revert?.name ?? (data ? reader.interface.parseError(data)?.name : null);
  if (REVERTS[name]) return REVERTS[name];
  if (e?.code === 'INSUFFICIENT_FUNDS') return 'This wallet has no BOT for the network fee.';
  return 'The transaction did not go through. Try again.';
}

async function send(method, args, onSent) {
  await switchChain();
  const signer = await new BrowserProvider(getInjected()).getSigner();
  const c = new Contract(CONTRACT_ADDRESS, abi, signer);
  await reader[method].staticCall(...args, { from: signer.address }); // a clear reason before the wallet opens
  const tx = await c[method](...args);
  onSent?.(tx.hash);
  const receipt = await rpc.waitForTransaction(tx.hash, 1, 120000);
  if (!receipt) throw new Friendly('Still waiting for the network. Check your wallet before you try again.');
  if (receipt.status !== 1) throw new Error('reverted');
}
export const claim = (letter, onSent) => send('claim', [letter], onSent);
export const submit = (set, letter, cid, name, onSent) => send('submit', [set, letter, cid, name], onSent);
export const reopen = (set, letter, onSent) => send('reopen', [set, letter], onSent);
