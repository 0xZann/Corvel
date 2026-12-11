// GET /api/stocks -> official Robinhood Stock Tokens on Robinhood Chain
const { getStocks } = require('./_stocks.js');
const { CHAIN_ID } = require('./_chain.js');
module.exports = async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  try {
    const stocks = await getStocks();
    res.setHeader('Cache-Control', 's-maxage=600, stale-while-revalidate=86400');
    res.status(200).json({ chainId: CHAIN_ID, issuer: 'Robinhood', source: 'https://docs.robinhood.com/chain/contracts', stocks });
  } catch (e) {
    res.status(502).json({ error: 'The official stock list is unavailable right now.' });
  }
};
