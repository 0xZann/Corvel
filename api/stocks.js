// GET /api/stocks -> official Coinbase tokenized stocks on Base
const STOCKS = require('./_stocks.js');
module.exports = (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Cache-Control', 's-maxage=3600, stale-while-revalidate=86400');
  res.status(200).json({ chainId: 8453, issuer: 'Coinbase', source: 'https://base.org/stocks', stocks: STOCKS });
};
