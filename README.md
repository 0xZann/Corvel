# Corvel — Perps for Base

Satu file `index.html` + 2 serverless function. Siap deploy ke Vercel.

## Isi
- `index.html` — landing, terminal Trade (perps + Base spot), Swap, Portfolio, News, Terms, Privacy
- `config.js` — semua setting (WalletConnect, sosmed, market, token resmi)
- `api/swap.js` — proxy 0x Swap API v2 di Base (chainId 8453)
- `api/news.js` — headline dari RSS crypto, di-tag per coin buat news pin di chart
- `api/verify.js` — `GET /api/verify?address=0x...&symbol=NVDA` → cek token itu saham tokenized resmi atau palsu (buat bot / AI agent)
- `api/stocks.js` — `GET /api/stocks` → daftar 10 saham resmi
- `api/_stocks.js` — daftar alamat resmi (sumber: base.org/stocks). Update di sini + di `config.js` (`stocks`) kalau Coinbase nambah saham
- `news.json` — headline manual (opsional), format: `[{"time":"2026-12-09T10:00:00Z","coin":"ETH","title":"...","source":"...","url":"..."}]`
- `logo.svg`, `icon.png`, `apple-touch-icon.png`, `og.png`, `vercel.json`

## Deploy
1. Push folder ini ke repo GitHub baru, lalu Import di Vercel (framework: Other).
2. Vercel → Settings → Environment Variables:
   - `ZEROX_API_KEY` = API key dari dashboard.0x.org (wajib buat Swap)
   - `SWAP_FEE_RECIPIENT` + `SWAP_FEE_BPS` (opsional, fee swap ke wallet lu, mis. 20 = 0.2%)
3. Isi `config.js`: `walletConnectProjectId` (cloud.reown.com), link X/Telegram, dan `tokenAddress` kalau punya token di Base.
4. Di Reown, tambahin domain lu ke allowlist project.

## Cara kerjanya
- Perps: data + eksekusi lewat Hyperliquid. User approve "trading key" sekali (bisa trade, gak bisa withdraw). Margin = USDC di akun Hyperliquid.
- Base spot: list token + candle dari GeckoTerminal (network `base`), swap lewat 0x.
- Kalau API gagal, halaman otomatis jatuh ke demo data (ada label "Demo data").

## Ganti nama brand
Cari-ganti `Corvel` di `index.html`, ganti `logo.svg` + png icon, dan `og.png`.
