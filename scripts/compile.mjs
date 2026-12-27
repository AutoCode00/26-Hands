// Compiles contracts/Alphabet.sol → src/shared/Alphabet.json (abi + bytecode).
import { readFileSync, writeFileSync } from 'node:fs';
import solc from 'solc';
const root = new URL('..', import.meta.url);
const input = {
  language: 'Solidity',
  sources: { 'Alphabet.sol': { content: readFileSync(new URL('contracts/Alphabet.sol', root), 'utf8') } },
  settings: {
    evmVersion: 'paris',
    optimizer: { enabled: true, runs: 200 },
    outputSelection: { '*': { '*': ['abi', 'evm.bytecode.object'] } },
  },
};
const out = JSON.parse(solc.compile(JSON.stringify(input)));
for (const e of out.errors ?? []) console.error(e.formattedMessage);
if (out.errors?.some((e) => e.severity === 'error')) process.exit(1);
const c = out.contracts['Alphabet.sol'].Alphabet;
writeFileSync(new URL('src/shared/Alphabet.json', root), JSON.stringify({ compiler: solc.version(), evmVersion: 'paris', optimizerRuns: 200, abi: c.abi, bytecode: '0x' + c.evm.bytecode.object }, null, 1));
writeFileSync(new URL('contracts/standard-input.json', root), JSON.stringify(input, null, 1)); // for explorer verification
writeFileSync(new URL('src/shared/abi.json', root), JSON.stringify({ abi: c.abi }));
console.log('compiled with', solc.version(), '·', c.evm.bytecode.object.length / 2, 'bytes');
