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

  // Optional: your own token on Robinhood Chain. When tokenAddress is set it is pinned in the terminal.
  tokenSymbol: 'CORVEL',
  tokenAddress: '0x288112f0dfad57eadccb0f6812e70010f47d22c1',
  tokenLogo: '/tok/CORVEL.png',

  // Optional: your own Robinhood Chain RPC (Alchemy, Chainstack, QuickNode...).
  // Default is the public, rate-limited https://rpc.mainnet.chain.robinhood.com
  rpc: '',

  // Perp markets that always show on /perps. coin = Lighter (Robinhood Chain) ticker, token = the Robinhood Chain contract.
  // Other Robinhood memes appear automatically when their ticker and price match a Lighter market.
  perps: [
    { coin: 'CASHCAT', token: '0x020bfc650a365f8bb26819deaabf3e21291018b4' },
    { coin: 'PONS', token: '0x39dbed3a2bd333467115de45665cc57f813c4571' }
  ]
};
