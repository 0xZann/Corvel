// /api/lx?p=/accountsByL1Address?l1_address=0x..  (GET)  and  POST /api/lx?p=/sendTx  -> Lighter (Robinhood Chain instance)
// Fallback for wallet browsers that block api.rh.lighter.xyz. Only signed transactions pass through; keys never do.
const API = 'https://api.rh.lighter.xyz/api/v1';
const GETS = /^\/(accountsByL1Address|account|apikeys|nextNonce|orderBookDetails|funding-rates|candles)(\?[\w=&.,:%-]*)?$/;
module.exports = async (req, res) => {
  const p = String((req.query || {}).p || '');
  try {
    if (req.method === 'POST') {
      if (p !== '/sendTx') return res.status(400).json({ code: 400, message: 'Bad path' });
      let b = req.body; if (typeof b === 'string') b = Object.fromEntries(new URLSearchParams(b));
      const body = new URLSearchParams({ tx_type: String(b.tx_type || ''), tx_info: String(b.tx_info || '') });
      const r = await fetch(API + '/sendTx', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body, signal: AbortSignal.timeout(10000) });
      return res.status(r.status).json(await r.json().catch(() => ({ code: r.status })));
    }
    if (!GETS.test(p)) return res.status(400).json({ code: 400, message: 'Bad path' });
    const r = await fetch(API + p, { signal: AbortSignal.timeout(8000) });
    return res.status(r.status).json(await r.json().catch(() => ({ code: r.status })));
  } catch { return res.status(502).json({ code: 502, message: 'Lighter is unreachable right now' }) }
};
