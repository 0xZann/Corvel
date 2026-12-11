// GET /api/verify?address=0x...[&symbol=NVDA]
// Tells you whether a Robinhood Chain token is an official Robinhood Stock Token.
const { getStocks } = require('./_stocks.js');
const { CHAIN_ID } = require('./_chain.js');
const norm = s => String(s || '').toUpperCase().replace(/[^A-Z]/g, '');
const SRC = 'https://docs.robinhood.com/chain/contracts';

module.exports = async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  const q = req.query || {};
  const address = String(q.address || '').trim();
  if (!/^0x[0-9a-fA-F]{40}$/.test(address)) return res.status(400).json({ error: 'Pass ?address=0x... (a token address on Robinhood Chain).' });
  let STOCKS;
  try { STOCKS = await getStocks() } catch { return res.status(502).json({ error: 'The official stock list is unavailable right now.' }) }
  res.setHeader('Cache-Control', 's-maxage=600, stale-while-revalidate=86400');
  const hit = STOCKS.find(x => x.address.toLowerCase() === address.toLowerCase());
  if (hit) return res.status(200).json({ verified: true, chainId: CHAIN_ID, address: hit.address, symbol: hit.symbol, ticker: hit.ticker, company: hit.company, issuer: 'Robinhood', source: SRC });
  const t = norm(q.symbol);
  const like = t ? STOCKS.find(x => t === norm(x.symbol)) : null;
  return res.status(200).json({
    verified: false, chainId: CHAIN_ID, address,
    impersonates: like ? { symbol: like.symbol, company: like.company, officialAddress: like.address } : null,
    note: like ? 'Uses the ticker of an official Stock Token but is not the official contract.' : 'Not on the official list of Robinhood Stock Tokens.',
    source: SRC
  });
};
