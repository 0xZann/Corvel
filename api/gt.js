// Cached proxy for GeckoTerminal, used when the browser can't reach it directly
// (rate limits, blocked networks, in-app browsers). Robinhood Chain only.
const ALLOW = /^\/(networks\/robinhood\/|simple\/networks\/robinhood\/|search\/pools\?)[\w\-\/.,?=&%]*$/;
module.exports = async (req, res) => {
  const p = String((req.query && req.query.p) || '');
  if (!ALLOW.test(p) || p.length > 600 || (p.startsWith('/search/') && !/[?&]network=robinhood(&|$)/.test(p))) { res.status(400).json({ error: 'bad path' }); return }
  try {
    let r;
    for (let i = 0; i < 3; i++) {
      r = await fetch('https://api.geckoterminal.com/api/v2' + p, { headers: { accept: 'application/json;version=20230302' } });
      if (r.status !== 429) break;
      await new Promise(f => setTimeout(f, 800 * (i + 1)));
    }
    const body = await r.text();
    res.setHeader('content-type', 'application/json');
    if (r.ok) res.setHeader('cache-control', 'public, s-maxage=15, stale-while-revalidate=60');
    res.status(r.status).send(body);
  } catch (e) { res.status(502).json({ error: 'upstream unreachable' }) }
};
