// Everything that changes between environments lives here.
const env = import.meta.env ?? {};

/** Mainnet Alphabet contract. Empty = the site runs in preview mode with sample letters. */
export const CONTRACT_ADDRESS = env.VITE_CONTRACT_ADDRESS || /* deploy script writes here */ '';
/** Cloudflare Worker, no trailing slash. */
export const WORKER_URL = env.VITE_WORKER_URL || '';

const NETS = {
  mainnet: { id: 677, name: 'BOT Chain', rpc: 'https://rpc.botchain.ai', scan: 'https://scan.botchain.ai' },
  testnet: { id: 968, name: 'BOT Chain Testnet', rpc: 'https://rpc.bohr.life', scan: 'https://scan.bohr.life' },
};
export const CHAIN = { ...(NETS[env.VITE_NETWORK] ?? NETS.mainnet) };
if (env.VITE_RPC_URL) CHAIN.rpc = env.VITE_RPC_URL;
export const CURRENCY = { name: 'BOT', symbol: 'BOT', decimals: 18 };

/** Letters of finished sets the site should not show, as 'set:letter', for example '1:K'. */
export const HIDDEN = [];

export const LINKS = {
  botchain: 'https://botchain.ai',
  docs: 'https://dev-docs.botchain.ai',
  faucet: 'https://faucet.botchain.ai/basic',
  telegram: 'https://t.me/BOTChainNetwork',
};
export const PREVIEW = !CONTRACT_ADDRESS;
