/* Corvel settings. Edit these, then redeploy. */
window.CORVEL_CONFIG = {
  // WalletConnect / Reown project id (free at cloud.reown.com). Leave empty to use browser wallets only.
  walletConnectProjectId: 'a139e7799f496a66965b32e3edb68173',

  // Social links. Leave the bare https://x.com/ to hide them.
  x: 'https://x.com/CorvelHQ',
  telegram: 'https://t.me/CorvelHQ',

  // Quick-buy buttons in ETH, and the default slippage (300 = 3%).
  quickBuy: [0.005, 0.01, 0.05, 0.1],
  slippageBps: 300,

  // Optional: your own token on Base. When tokenAddress is set it is pinned in the terminal.
  tokenSymbol: 'CORVEL',
  tokenAddress: '0xabfe31401126819898f216cdc972d43aacb9cccc',
  tokenLogo: '/tok/CORVEL.png',

  // Optional: your own Base RPC (Alchemy, QuickNode...). Default is https://mainnet.base.org
  baseRpc: ''
};
