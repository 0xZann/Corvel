// GET /api/verify?address=0x...[&symbol=NVDA]
// Tells you whether a Base token is an official Coinbase tokenized stock.
const STOCKS = require('./_stocks.js');
const norm = s => String(s || '').toUpperCase().replace(/[^A-Z]/g, '');

module.exports = (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Cache-Control', 's-maxage=3600, stale-while-revalidate=86400');
  const q = req.query || {};
  const address = String(q.address || '').trim();
  if (!/^0x[0-9a-fA-F]{40}$/.test(address)) {
    return res.status(400).json({ error: 'Pass ?address=0x... (a token address on Base).' });
  }
  const hit = STOCKS.find(x => x.address.toLowerCase() === address.toLowerCase());
  if (hit) {
    return res.status(200).json({
      verified: true, chainId: 8453, address: hit.address, symbol: hit.symbol, ticker: hit.ticker,
      company: hit.company, issuer: 'Coinbase', standard: 'B20', source: 'https://base.org/stocks'
    });
  }
  const t = norm(q.symbol);
  const like = t ? STOCKS.find(x => t === norm(x.symbol) || t === x.ticker) : null;
  return res.status(200).json({
    verified: false, chainId: 8453, address,
    impersonates: like ? { symbol: like.symbol, company: like.company, officialAddress: like.address } : null,
    note: like ? 'Uses the ticker of an official tokenized stock but is not the official contract.'
               : 'Not on the official list of Coinbase tokenized stocks on Base.',
    source: 'https://base.org/stocks'
  });
};
