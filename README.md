# 26 hands

An alphabet drawn by 26 strangers. Claim a letter, draw it your way, and help finish a typeface that lives on BOT Chain.

**Alphabet contract, BOT Chain mainnet (677):** <!-- address -->not deployed yet<!-- /address -->

## Run it

```sh
npm install
npm run dev     # preview mode: sample letters and a pretend wallet, until a contract address is set
npm test        # contract, drawing format and Worker
npm run e2e     # the whole flow in a browser, against a local chain
```

`e2e` needs Playwright with Chromium installed globally.

## Launch

1. **Contract.** `PRIVATE_KEY=0x… npm run deploy:testnet`, try it, then `PRIVATE_KEY=0x… npm run deploy:mainnet`. The deploying wallet becomes the curator for good. The mainnet run writes the address into `src/config.js` and this file. To use Remix instead: compile `contracts/Alphabet.sol` with EVM version `paris`, optimizer on, 200 runs, then paste the address into `src/config.js`. For verification on the explorer, `contracts/standard-input.json` is the compiler input (solc 0.8.28).
2. **Worker.** In `worker/`: `npx wrangler kv namespace create DRAWINGS`, paste the id into `wrangler.toml`, set `ALLOWED_ORIGINS` to your domain, `npx wrangler deploy`. Optional: `npx wrangler secret put PINATA_JWT` also pins each drawing on public IPFS.
3. **Site.** Push to `main` with GitHub Pages set to "GitHub Actions". Repository variables: `VITE_WORKER_URL` (no trailing slash), `SITE_DOMAIN` (your custom domain), or `VITE_BASE` (`/repo-name/`) if there is no domain.

To try the site against testnet: `VITE_NETWORK=testnet VITE_CONTRACT_ADDRESS=0x… VITE_WORKER_URL=… npm run dev`.

## How it holds together

- A drawing is JSON (brush, colour, points), never markup. `src/shared/drawing.js` checks it in the browser and in the Worker; `src/glyph.js` turns it into SVG.
- The CID on chain is the hash of that JSON. The site recomputes it for every drawing and refuses a file that does not match.
- Beyond the brief, the contract lets a wallet hold only one live claim at a time. Otherwise one wallet could lock all 26 slots.
- Moderation: the curator sees "reopen this slot" on a letter page of the current set. For finished sets, add `'1:K'` to `HIDDEN` in `src/config.js`.
