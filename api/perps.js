// GET /api/perps?type=markets                       -> Hyperliquid perp universe + live contexts
// GET /api/perps?type=candles&coin=CASHCAT&interval=15m -> recent candles for one perp
// Read-only proxy for Hyperliquid's public info API. Corvel never places perp orders.
const HL = 'https://api.hyperliquid.xyz/info';
const IV = { '1m': 6e4, '5m': 3e5, '15m': 9e5, '1h': 36e5, '4h': 144e5, '1d': 864e5 };
async function info(body) {
  const r = await fetch(HL, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(8000) });
  if (!r.ok) throw new Error('hl ' + r.status);
  return r.json();
}
module.exports = async (req, res) => {
  const q = req.query || {};
  try {
    if (q.type === 'candles') {
      const coin = String(q.coin || ''), iv = IV[q.interval] ? q.interval : '15m';
      if (!/^[A-Za-z0-9]{1,20}$/.test(coin)) return res.status(400).json({ error: 'bad coin' });
      const end = Date.now(), start = end - IV[iv] * 200;
      const c = await info({ type: 'candleSnapshot', req: { coin, interval: iv, startTime: start, endTime: end } });
      res.setHeader('Cache-Control', 's-maxage=15, stale-while-revalidate=60');
      return res.status(200).json((c || []).map(x => ({ t: x.t, o: +x.o, h: +x.h, l: +x.l, c: +x.c, v: +x.v })));
    }
    const [meta, ctx] = await info({ type: 'metaAndAssetCtxs' });
    const out = (meta.universe || []).map((u, i) => {
      const c = ctx[i] || {};
      return { coin: u.name, maxLev: u.maxLeverage, isolated: !!u.onlyIsolated, delisted: !!u.isDelisted, mark: +c.markPx, oracle: +c.oraclePx, prev: +c.prevDayPx, funding: +c.funding, oi: +c.openInterest, vol: +c.dayNtlVlm };
    }).filter(x => !x.delisted);
    res.setHeader('Cache-Control', 's-maxage=10, stale-while-revalidate=30');
    return res.status(200).json({ venue: 'Hyperliquid', markets: out });
  } catch (e) {
    return res.status(502).json({ error: 'Perp market data is unavailable right now.' });
  }
};
