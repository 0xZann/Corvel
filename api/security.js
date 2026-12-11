// GET /api/security?address=0x... -> token safety facts from GoPlus (Robinhood Chain, 4663)
const ADDR = /^0x[0-9a-fA-F]{40}$/;
module.exports = async (req, res) => {
  const a = String((req.query || {}).address || '').trim().toLowerCase();
  if (!ADDR.test(a)) return res.status(400).json({ error: 'Pass ?address=0x...' });
  try {
    const r = await fetch('https://api.gopluslabs.io/api/v1/token_security/4663?contract_addresses=' + a, { signal: AbortSignal.timeout(6000) });
    const j = await r.json();
    const t = j && j.result && j.result[a];
    if (!t) return res.status(404).json({ error: 'No safety data for this token yet.' });
    const lp = (t.lp_holders || []).reduce((s, h) => s + (h.is_locked == 1 ? +h.percent || 0 : 0), 0);
    const top10 = (t.holders || []).slice(0, 10).reduce((s, h) => s + (+h.percent || 0), 0);
    res.setHeader('Cache-Control', 's-maxage=120, stale-while-revalidate=600');
    return res.status(200).json({
      honeypot: t.is_honeypot === '1', cannotSell: t.cannot_sell_all === '1',
      buyTax: t.buy_tax === '' ? null : +t.buy_tax, sellTax: t.sell_tax === '' ? null : +t.sell_tax,
      openSource: t.is_open_source === '1', mintable: t.is_mintable === '1', proxy: t.is_proxy === '1',
      hiddenOwner: t.hidden_owner === '1', takeBackOwner: t.can_take_back_ownership === '1',
      ownerRenounced: !t.owner_address || /^0x0{40}$/i.test(t.owner_address) || /dead$/i.test(t.owner_address),
      blacklist: t.is_blacklisted === '1', holders: +t.holder_count || 0, lpLocked: lp, top10
    });
  } catch (e) {
    return res.status(502).json({ error: 'Safety check is unavailable right now.' });
  }
};
