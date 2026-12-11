# Corvel — meme coin terminal on Robinhood Chain

Static site (`index.html` + `app.js` + `perps.js` + `quantum.js`) plus Vercel functions in `api/`.
Chain: Robinhood Chain mainnet (chain ID 4663, gas in ETH, explorer robinhoodchain.blockscout.com).

## What it does
- **Trade**: Trending / New / Gainers pairs on Robinhood Chain (GeckoTerminal), search or paste a contract, candles 1m–1D, live trades, safety check (GoPlus), quick buy/sell with ETH, WETH or USDG routed by 0x.
- **Perps**: perp markets for Robinhood Chain meme coins only, from Lighter's Robinhood Chain instance (api.rh.lighter.xyz), the chain's official perps venue (USDG margin). A market is listed when it is pinned in `config.js` or when its ticker and price both match the Robinhood Chain spot pool. Funding, open interest, basis vs spot, candles and an isolated-margin liquidation estimate. Orders are placed on Lighter (robinhoodchain.lighter.xyz or Robinhood Wallet); Corvel does not custody or route perp orders.
- **Stocks**: every official Robinhood Stock Token, read live from `https://api.robinhood.com/rhj/assets`, plus a copycat-ticker checker.
- **Portfolio**: balances for tokens opened/traded on Corvel + trade history (stored in the browser), with post-quantum receipts.
- **Quantum**:
  - *PQ tunnel* — swap, safety and stock requests are sealed with ML-KEM-768 + X25519 (hybrid), HKDF-SHA256 and AES-256-GCM on top of HTTPS (`/api/pq`).
  - *PQ receipts* — every trade is signed with ML-DSA-65 (FIPS 204) by a key kept in the browser and linked once to the wallet with `personal_sign`. Receipts can be verified and exported.
  - *Exposure check* — tells you whether a wallet's public key is already on-chain (Robinhood Chain, Ethereum, Base, Arbitrum).
  - Limits: on-chain transactions are still ECDSA-signed. No web app can change that.

## Setup on Vercel
- `ZEROX_API_KEY` — required for swaps (dashboard.0x.org)
- `SWAP_FEE_RECIPIENT` + `SWAP_FEE_BPS` — optional fee on every swap, paid in the token the user receives (e.g. 30 = 0.3%)
- `PQ_KEM_SEED` — recommended: 64 hex chars for the PQ tunnel key. Generate with
  `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`.
  Without it the tunnel key is derived from `ZEROX_API_KEY`. Changing it rotates the key; browsers pick up the new one automatically.

## In-app perps trading (Lighter)
`lighter.js` + `vendor/lighter/` (official signer from elliottech/lighter-go `web-wasm`, sha256 in `vendor/lighter/manifest.json`).
1. Deposit USDG → `deposit(address,uint16,uint8,uint256)` on Lighter's contract `0x94bA…FfF9d` (asset 3, route 0); first deposit creates the Lighter account.
2. Enable trading → API key index 77 generated in the browser, wallet signs ChangePubKey (chain id 466324).
3. Market orders, reduce-only close, leverage update, withdraw (then Claim via `withdrawPendingBalance`) are signed in the browser and sent to `api.rh.lighter.xyz/api/v1/sendTx`.
The key is stored in the browser's localStorage per wallet; Corvel's server never sees it.

## AI (Gemini)
`api/ai.js` + `assist.js`. Set `GEMINI_API_KEY` in Vercel (free tier works; `GEMINI_MODEL` optional, default `gemini-3.1-flash-lite`; `AI_LIMIT_PER_HOUR` optional, default 10 per IP).
- **Check with AI** on every token: Gemini reads public data only (GeckoTerminal + GoPlus) and returns risk, headline, points, what to watch. Cached 5 min per token.
- **Assistant** (✦ AI button): turns "beli CASHCAT 0.01 ETH" / "long PONS $20 2x" into a prefilled form. It never executes; the user confirms.
No wallet address, balance or key is sent to Gemini. Requests go through the PQ tunnel when it is on.

## Logos
Meme logos: GeckoTerminal first, DexScreener as fallback (cached in the browser). Stock Tokens: brand-coloured tiles with the company logo by ticker.

## config.js
`walletConnectProjectId`, social links, quick-buy amounts, default slippage, optional official token, optional Robinhood Chain RPC (`rpc`), pinned perp markets (`perps`).

## API
- `/api/swap` — 0x proxy (chain 4663)
- `/api/security?address=` — GoPlus safety summary
- `/api/verify?address=` — is it an official Robinhood Stock Token
- `/api/stocks` — official Stock Token list
- `/api/perps?type=markets|candles` — Lighter (Robinhood Chain) read-only proxy
- `/api/pq` — post-quantum tunnel (GET key, POST sealed request)
- `/api/gt` — GeckoTerminal fallback proxy

## Rebuilding the PQ browser bundle
`npm install && npm run build:pq` writes `vendor/pq.js` from `@noble/post-quantum`.
