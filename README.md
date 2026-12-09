# Corvel — meme coin terminal on Base

Static site (`index.html` + `app.js`) plus Vercel functions in `api/`.

## What it does
- **Trade**: Trending / New / Gainers pairs on Base (GeckoTerminal), search or paste a contract, candle chart 1m–1D, live trades, safety check (GoPlus), quick buy/sell with ETH routed by 0x. Everything settles on Base.
- **Stocks**: official Coinbase tokenized stocks with a fake-ticker checker.
- **Portfolio**: Base wallet balances for tokens opened/traded on Corvel + trade history (stored in the browser).

## Setup on Vercel
- `ZEROX_API_KEY` — required for swaps (dashboard.0x.org)
- `SWAP_FEE_RECIPIENT` + `SWAP_FEE_BPS` — optional fee on every swap, paid in the token the user receives (e.g. 30 = 0.3%)

## config.js
`walletConnectProjectId`, social links, quick-buy amounts, default slippage, optional official token (pinned at the top of Trending), optional Base RPC.

## API
- `/api/swap` — 0x proxy (Base)
- `/api/security?address=` — GoPlus safety summary
- `/api/verify?address=` — is it an official tokenized stock
- `/api/stocks` — official stock list
