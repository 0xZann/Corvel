// Official Robinhood Stock Tokens on Robinhood Chain, read live from Robinhood's asset endpoint
// (docs.robinhood.com/chain/stock-token-apis) and cached in memory for 10 minutes.
const { CHAIN_ID, ASSETS_URL } = require('./_chain.js');
let cache = { at: 0, list: null };

async function getStocks() {
  if (cache.list && Date.now() - cache.at < 600e3) return cache.list;
  try {
    const r = await fetch(ASSETS_URL, { headers: { accept: 'application/json' }, signal: AbortSignal.timeout(8000) });
    if (!r.ok) throw new Error('assets ' + r.status);
    const j = await r.json();
    const list = [];
    for (const a of j.assets || []) {
      if (a.status && a.status !== 'ASSET_STATUS_ACTIVE') continue;
      const d = (a.deployments || []).find(x => +x.chainId === CHAIN_ID && x.contractAddress);
      if (!d) continue;
      list.push({
        symbol: a.tokenSymbol, ticker: String(a.tokenSymbol || '').toUpperCase(),
        company: String(a.tokenName || '').replace(/\s*•\s*Robinhood Token\s*$/i, ''),
        address: d.contractAddress, decimals: +a.tokenDecimals || 18, logo: a.logoUrl || '',
        multiplier: a.currentMultiplier || '1', isin: a.isin || ''
      });
    }
    if (list.length) cache = { at: Date.now(), list };
  } catch (e) {
    if (!cache.list) throw e;
  }
  return cache.list;
}
module.exports = { getStocks };
