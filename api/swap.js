// GET /api/swap?mode=price|quote&sellToken=&buyToken=&sellAmount=&taker=&slippageBps=
// Proxies 0x Swap API v2 (allowance-holder) on Robinhood Chain so the API key stays on the server.
const CHAIN_ID = 4663;
const ADDR = /^0x[0-9a-fA-F]{40}$/;

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const key = process.env.ZEROX_API_KEY;
  if (!key) return res.status(500).json({ error: 'Swap is not configured yet. Set ZEROX_API_KEY in Vercel.' });

  const q = req.query || {};
  const mode = q.mode === 'quote' ? 'quote' : 'price';
  if (!ADDR.test(q.sellToken || '') || !ADDR.test(q.buyToken || '')) return res.status(400).json({ error: 'Unknown token.' });
  if (!/^\d+$/.test(q.sellAmount || '') || /^0+$/.test(q.sellAmount)) return res.status(400).json({ error: 'Enter an amount.' });
  if (mode === 'quote' && !ADDR.test(q.taker || '')) return res.status(400).json({ error: 'Connect a wallet to get a final quote.' });

  const p = new URLSearchParams({ chainId: String(CHAIN_ID), sellToken: q.sellToken, buyToken: q.buyToken, sellAmount: q.sellAmount });
  if (ADDR.test(q.taker || '')) p.set('taker', q.taker);
  p.set('slippageBps', String(Math.max(1, Math.min(5000, parseInt(q.slippageBps, 10) || 50))));

  // Optional integrator fee, paid in the token the user receives.
  const feeTo = process.env.SWAP_FEE_RECIPIENT, feeBps = parseInt(process.env.SWAP_FEE_BPS || '0', 10);
  if (ADDR.test(feeTo || '') && feeBps > 0 && feeBps <= 1000) {
    p.set('swapFeeRecipient', feeTo); p.set('swapFeeBps', String(feeBps)); p.set('swapFeeToken', q.buyToken);
  }

  try {
    const r = await fetch(`https://api.0x.org/swap/allowance-holder/${mode}?${p}`, {
      headers: { '0x-api-key': key, '0x-version': 'v2' }
    });
    const j = await r.json().catch(() => ({}));
    return res.status(r.status).json(j);
  } catch (e) {
    return res.status(502).json({ error: 'Could not reach the swap router. Try again in a moment.' });
  }
};
