import test, { before, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ganache from 'ganache';
import { BrowserProvider, ContractFactory } from 'ethers';

const { abi, bytecode } = JSON.parse(readFileSync(new URL('../src/shared/Alphabet.json', import.meta.url)));
let eth, provider, signers, c, snap;
const CID = 'bafkreitest';
const as = (i) => c.connect(signers[i]);
const send = async (p) => (await p).wait();
const later = async (s) => { await eth.request({ method: 'evm_increaseTime', params: [s] }); await eth.request({ method: 'evm_mine', params: [] }); };
const reverts = (p, name) => assert.rejects(p, (e) => {
  const data = e.data?.result ?? e.data ?? e.error?.data?.result ?? e.info?.error?.data?.result ?? e.info?.error?.data;
  assert.equal(c.interface.parseError(data)?.name, name); return true;
});

before(async () => {
  eth = ganache.provider({ logging: { quiet: true }, chain: { hardfork: 'merge', chainId: 677 }, wallet: { totalAccounts: 30 } });
  provider = new BrowserProvider(eth, undefined, { cacheTimeout: -1 });
  provider.pollingInterval = 20;
  signers = await Promise.all((await provider.listAccounts()).map((a) => provider.getSigner(a.address)));
  c = await (await new ContractFactory(abi, bytecode, signers[0]).deploy()).waitForDeployment();
});
beforeEach(async () => { snap = await eth.request({ method: 'evm_snapshot', params: [] }); });
test.afterEach(async () => { await eth.request({ method: 'evm_revert', params: [snap] }); });
after(() => eth.disconnect());

test('claim, submit, read back', async () => {
  await send(as(1).claim(10));
  await send(as(1).submit(1, 10, CID, 'Ana'));
  const [g, cl] = await c.getSet(1);
  assert.equal(g[10].artist, signers[1].address); assert.equal(g[10].cid, CID); assert.equal(g[10].name, 'Ana');
  assert.equal(cl[10].until, 0n); assert.equal(await c.filled(1), 1n); assert.equal(await c.drew(1, signers[1].address), true);
});

test('claim rules', async () => {
  await reverts(as(1).claim.staticCall(26), 'BadLetter');
  await send(as(1).claim(0));
  await reverts(as(2).claim.staticCall(0), 'SlotClaimed');
  await reverts(as(1).claim.staticCall(1), 'AlreadyHolding');
  await reverts(as(2).submit.staticCall(1, 0, CID, ''), 'NotYourClaim');
  await send(as(1).submit(1, 0, CID, ''));
  await reverts(as(2).claim.staticCall(0), 'SlotTaken');
  await reverts(as(1).claim.staticCall(1), 'AlreadyDrew');
  await reverts(as(1).submit.staticCall(1, 0, CID, ''), 'NotYourClaim');
});

test('claims expire after 30 minutes', async () => {
  await send(as(1).claim(5));
  await later(1801);
  await reverts(as(1).submit.staticCall(1, 5, CID, ''), 'NotYourClaim');
  await send(as(2).claim(5));
  await send(as(1).claim(6)); // an expired hold does not block
  await send(as(2).submit(1, 5, CID, ''));
});

test('text limits and set number', async () => {
  await send(as(1).claim(0));
  await reverts(as(1).submit.staticCall(1, 0, '', ''), 'BadText');
  await reverts(as(1).submit.staticCall(1, 0, 'x'.repeat(101), ''), 'BadText');
  await reverts(as(1).submit.staticCall(1, 0, CID, 'x'.repeat(97)), 'BadText');
  await reverts(as(1).submit.staticCall(2, 0, CID, ''), 'NotCurrentSet');
});

test('reopen frees slot and wallet', async () => {
  await send(as(1).claim(3)); await send(as(1).submit(1, 3, CID, 'x'));
  await reverts(as(1).reopen.staticCall(1, 3), 'NotCurator');
  await reverts(as(0).reopen.staticCall(1, 4), 'SlotEmpty');
  await send(as(0).reopen(1, 3));
  assert.equal(await c.filled(1), 0n);
  await send(as(1).claim(3)); await send(as(1).submit(1, 3, CID, 'y'));
});

test('26 letters complete a set and open the next', async () => {
  for (let i = 0; i < 26; i++) { await send(as(i).claim(i)); await send(as(i).submit(1, i, CID, '')); }
  assert.equal(await c.current(), 2n); assert.equal(await c.filled(1), 26n);
  assert.equal((await c.queryFilter('Completed')).length, 1);
  await reverts(as(0).reopen.staticCall(1, 0), 'NotCurrentSet');
  await send(as(3).claim(9)); // everybody may draw again
});
