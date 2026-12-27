// PRIVATE_KEY=0x… npm run deploy:testnet
// PRIVATE_KEY=0x… npm run deploy:mainnet
// Mainnet also writes the address into src/config.js and README.md.
import { readFileSync, writeFileSync } from 'node:fs';
import { JsonRpcProvider, Wallet, ContractFactory, formatEther } from 'ethers';

const NETS = {
  testnet: { id: 968, rpc: 'https://rpc.bohr.life', scan: 'https://scan.bohr.life' },
  mainnet: { id: 677, rpc: 'https://rpc.botchain.ai', scan: 'https://scan.botchain.ai' },
};
const net = NETS[process.argv[2]];
if (!net) throw new Error('usage: node scripts/deploy.mjs testnet|mainnet');
if (!process.env.PRIVATE_KEY) throw new Error('Set PRIVATE_KEY. The deployer becomes the curator.');
const root = new URL('..', import.meta.url);
const { abi, bytecode } = JSON.parse(readFileSync(new URL('src/shared/Alphabet.json', root)));

const provider = new JsonRpcProvider(process.env.RPC_URL || net.rpc);
const { chainId } = await provider.getNetwork();
if (Number(chainId) !== net.id) throw new Error(`expected chain ${net.id}, the RPC says ${chainId}`);
const wallet = new Wallet(process.env.PRIVATE_KEY, provider);
console.log(`curator ${wallet.address}, balance ${formatEther(await provider.getBalance(wallet.address))} BOT`);

const contract = await new ContractFactory(abi, bytecode, wallet).deploy();
console.log('sent', contract.deploymentTransaction().hash);
await contract.waitForDeployment();
const address = await contract.getAddress();
if ((await contract.current()) !== 1n) throw new Error('deployed, but the contract does not answer as expected');
console.log(`Alphabet ${address}\n${net.scan}/address/${address}`);

if (process.argv[2] === 'mainnet') {
  const edit = (file, from, to) => {
    const url = new URL(file, root), text = readFileSync(url, 'utf8');
    if (!from.test(text)) throw new Error(`could not write the address into ${file}, add it by hand`);
    writeFileSync(url, text.replace(from, to));
  };
  edit('src/config.js', /(deploy script writes here \*\/ )'[^']*'/, `$1'${address}'`);
  edit('README.md', /<!-- address -->.*<!-- \/address -->/, `<!-- address -->[\`${address}\`](${net.scan}/address/${address})<!-- /address -->`);
  console.log('address written to src/config.js and README.md');
}
