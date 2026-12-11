// GET /api/perps?type=markets                         -> Lighter (Robinhood Chain instance) perp markets + funding
// GET /api/perps?type=candles&id=44&interval=15m       -> recent candles for one market
// Read-only proxy for the public API of Lighter's Robinhood Chain instance (api.rh.lighter.xyz),
// the official perps venue of Robinhood Chain. Corvel never places perp orders.
const API = 'https://api.rh.lighter.xyz/api/v1';
const IV = { '5m': 300, '15m': 900, '1h': 3600, '4h': 14400, '1d': 86400 };
const get = async p => { const r = await fetch(API + p, { headers: { accept: 'application/json' }, signal: AbortSignal.timeout(8000) }); if (!r.ok) throw new Error('lighter ' + r.status); return r.json() };
module.exports = async (req, res) => {
  const q = req.query || {};
  try {
    if (q.type === 'candles') {
      const id = parseInt(q.id, 10), iv = IV[q.interval] ? q.interval : '15m';
      if (!(id >= 0)) return res.status(400).json({ error: 'bad market' });
      const end = Math.floor(Date.now() / 1000), start = end - IV[iv] * 200;
      const j = await get(`/candles?market_id=${id}&resolution=${iv}&start_timestamp=${start}&end_timestamp=${end}&count_back=200`);
      res.setHeader('Cache-Control', 's-maxage=15, stale-while-revalidate=60');
      return res.status(200).json((j.c || []).map(x => ({ t: x.t, o: +x.o, h: +x.h, l: +x.l, c: +x.c, v: +x.V })));
    }
    const [d, f] = await Promise.all([get('/orderBookDetails'), get('/funding-rates').catch(() => ({}))]);
    const fr = {}; (f.funding_rates || []).forEach(x => { if (x.exchange === 'lighter') fr[x.market_id] = +x.rate });
    const out = (d.order_book_details || []).filter(m => m.market_type === 'perp' && m.status === 'active').map(m => ({
      id: m.market_id, coin: m.symbol, mark: +m.mark_price, oracle: +m.index_price, chg: +m.daily_price_change,
      vol: +m.daily_quote_token_volume, oiUsd: +m.open_interest_usd, funding: fr[m.market_id] ?? null,
      maxLev: Math.max(1, Math.floor(10000 / (+m.min_initial_margin_fraction || 10000))), mmr: (+m.maintenance_margin_fraction || 0) / 10000,
      sd: +m.size_decimals, pd: +m.price_decimals, minBase: +m.min_base_amount, minQuote: +m.min_quote_amount
    }));
    res.setHeader('Cache-Control', 's-maxage=10, stale-while-revalidate=30');
    return res.status(200).json({ venue: 'Lighter · Robinhood Chain', markets: out });
  } catch (e) {
    return res.status(502).json({ error: 'Perp market data is unavailable right now.' });
  }
};
