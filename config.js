/* Corvel settings. Edit these, then redeploy. */
window.CORVEL_CONFIG = {
  // WalletConnect / Reown project id (free at cloud.reown.com). Leave empty to use browser wallets only.
  walletConnectProjectId: '',

  // Social links. Placeholder links stay hidden until you fill them in.
  x: 'https://x.com/',
  telegram: 'https://t.me/',

  // Perp markets shown in the terminal, in order. Anything Hyperliquid does not list is skipped.
  markets: ['ETH', 'BTC', 'SOL', 'VIRTUAL', 'AERO', 'HYPE'],

  // Optional: your own token on Base. When tokenAddress is set, the "Official CA" bars appear.
  tokenSymbol: '',
  tokenAddress: '',
  tokenLogo: '',

  // Optional: your own Base RPC (Alchemy, QuickNode...). Default is https://mainnet.base.org
  baseRpc: '',

  geckoNetwork: 'base',
  hlNetwork: 'mainnet',   // 'testnet' to try orders with fake funds
  routing: 'path'         // clean URLs like /trade. Use 'hash' if you host without vercel.json
};
