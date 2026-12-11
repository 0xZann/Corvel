// GET|POST /api/ai?mode=check&address=0x...&lang=id   -> AI read of a Robinhood Chain token (public data only)
// GET|POST /api/ai?mode=ask&text=beli CASHCAT 0.01 ETH -> turns a trade instruction into a draft order (never executes)
// Uses Google Gemini (GEMINI_API_KEY in Vercel; GEMINI_MODEL optional, default gemini-3.1-flash-lite).
// Only public market data and the user's typed instruction are sent: no wallet addresses, balances or keys.
const { ADDR } = require('./_chain.js');
const KEY = () => process.env.GEMINI_API_KEY, MODEL = () => process.env.GEMINI_MODEL || 'gemini-3.1-flash-lite';
const LIMIT = +(process.env.AI_LIMIT_PER_HOUR || 10);
const hits = new Map(), cache = new Map();

function limited(ip) {
  const now = Date.now(), L = (hits.get(ip) || []).filter(t => now - t < 3600e3);
  if (L.length >= LIMIT) { hits.set(ip, L); return true }
  L.push(now); hits.set(ip, L); if (hits.size > 5000) hits.clear(); return false;
}
const S = (type, extra) => Object.assign({ type }, extra || {});
const CHECK_SCHEMA = S('OBJECT', { properties: {
  risk: S('STRING', { enum: ['low', 'medium', 'high', 'unknown'] }),
  headline: S('STRING'), points: S('ARRAY', { items: S('STRING') }), watch: S('STRING')
}, required: ['risk', 'headline', 'points', 'watch'] });
const ASK_SCHEMA = S('OBJECT', { properties: {
  action: S('STRING', { enum: ['buy', 'sell', 'long', 'short', 'check', 'none'] }),
  token: S('STRING'), amount: S('NUMBER'), unit: S('STRING', { enum: ['ETH', 'USDG', 'WETH', 'USD', 'PERCENT', 'TOKEN', 'NONE'] }),
  leverage: S('NUMBER'), reply: S('STRING')
}, required: ['action', 'reply'] });

async function gemini(system, user, schema, maxTokens) {
  const body = t => JSON.stringify({ systemInstruction: { parts: [{ text: system }] }, contents: [{ role: 'user', parts: [{ text: user }] }],
    generationConfig: Object.assign({ responseMimeType: 'application/json', responseSchema: schema, temperature: 0.2, maxOutputTokens: maxTokens }, t ? { thinkingConfig: { thinkingLevel: 'minimal' } } : {}) });
  // Model names change; if the configured one is missing for this key, fall back to stable Flash-Lite aliases.
  const models = [...new Set([MODEL(), 'gemini-flash-lite-latest', 'gemini-2.5-flash-lite'])];
  const why = async r => { try { const j = await r.clone().json(); return String((j.error || {}).message || '').replace(/AIza[\w-]+/g, '…').slice(0, 160) } catch { return '' } };
  let r, used;
  for (const m of models) {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(m)}:generateContent`;
    const call = t => fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': KEY() }, body: body(t), signal: AbortSignal.timeout(20000) });
    r = await call(true); used = m;
    if (r.status === 400 && /thinking/i.test(await why(r))) r = await call(false);
    if (![404, 500, 503].includes(r.status)) break; // missing or overloaded: try the next Flash-Lite model
  }
  if (r.status === 429 || r.status === 503) throw Object.assign(new Error('busy'), { status: 429 });
  if (!r.ok) throw Object.assign(new Error('Gemini ' + r.status + (await why(r) ? ': ' + await why(r) : '')), { status: r.status, detail: true });
  gemini.model = used;
  const j = await r.json(), txt = (((j.candidates || [])[0] || {}).content || {}).parts || [];
  return JSON.parse(txt.map(p => p.text || '').join('') || '{}');
}

async function facts(a) {
  const gt = p => fetch('https://api.geckoterminal.com/api/v2' + p, { headers: { accept: 'application/json;version=20230302' }, signal: AbortSignal.timeout(8000) }).then(r => r.ok ? r.json() : null).catch(() => null);
  const [tok, pools, sec] = await Promise.all([
    gt(`/networks/robinhood/tokens/${a}`), gt(`/networks/robinhood/tokens/${a}/pools?page=1`),
    fetch('https://api.gopluslabs.io/api/v1/token_security/4663?contract_addresses=' + a, { signal: AbortSignal.timeout(8000) }).then(r => r.json()).catch(() => null)
  ]);
  const t = (tok && tok.data && tok.data.attributes) || {}, P = ((pools && pools.data) || []).map(p => p.attributes || {}).sort((x, y) => (+y.reserve_in_usd || 0) - (+x.reserve_in_usd || 0));
  const p = P[0] || {}, s = sec && sec.result && sec.result[a] || null;
  const holders = s ? (s.holders || []).slice(0, 10).map(h => ({ pct: +(+h.percent * 100).toFixed(2), contract: !!+h.is_contract, locked: !!+h.is_locked })) : [];
  return {
    token: { name: t.name, symbol: t.symbol, price_usd: +t.price_usd || null, fdv_usd: +t.fdv_usd || null, market_cap_usd: +t.market_cap_usd || null, volume_24h_usd: +((t.volume_usd || {}).h24) || null },
    main_pool: p.address ? { name: p.name, created: p.pool_created_at, liquidity_usd: +p.reserve_in_usd || 0, change_pct: p.price_change_percentage, txns_24h: (p.transactions || {}).h24, volume_usd: p.volume_usd } : null,
    pools_count: P.length, total_liquidity_usd: P.reduce((x, q) => x + (+q.reserve_in_usd || 0), 0),
    safety: s ? { honeypot: s.is_honeypot === '1', cannot_sell_all: s.cannot_sell_all === '1', buy_tax: s.buy_tax, sell_tax: s.sell_tax, open_source: s.is_open_source === '1', mintable: s.is_mintable === '1', proxy: s.is_proxy === '1', owner_renounced: !s.owner_address || /^0x0{40}$/i.test(s.owner_address) || /dead$/i.test(s.owner_address), hidden_owner: s.hidden_owner === '1', can_take_back_ownership: s.can_take_back_ownership === '1', blacklist: s.is_blacklisted === '1', holder_count: +s.holder_count || 0, top10_holders: holders, creator_pct: +(+s.creator_percent * 100).toFixed(3) } : 'unavailable',
    as_of: new Date().toISOString()
  };
}

const LANG = () => 'English';
module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const q = Object.assign({}, req.query || {}, typeof req.body === 'object' && req.body ? req.body : {});
  if (!KEY()) return res.status(503).json({ error: 'AI is not set up yet. Add GEMINI_API_KEY in Vercel.' });
  const ip = String((req.headers && (req.headers['x-forwarded-for'] || req.headers['x-real-ip'])) || 'pq').split(',')[0].trim();
  if (limited(ip)) return res.status(429).json({ error: 'AI limit reached for this hour. Try again later.' });
  try {
    if (q.mode === 'check') {
      const a = String(q.address || '').toLowerCase(); if (!ADDR.test(a)) return res.status(400).json({ error: 'Pass a token address.' });
      const ck = a + '|' + LANG(q.lang), hit = cache.get(ck); if (hit && Date.now() - hit.t < 300e3) return res.status(200).json(hit.v);
      const f = await facts(a);
      const sys = `You are Corvel's token analyst for meme coins on Robinhood Chain. You only describe facts from the JSON you are given. Never predict prices, never tell the user to buy or sell, never invent numbers. Judge risk from contract safety, holder concentration, liquidity depth vs market cap, pool age and buy/sell flow. risk: low|medium|high (unknown if data is missing). headline: one short sentence. points: 3 to 5 short bullets, each with a concrete number from the data. watch: one sentence on what to check before trading. Write in ${LANG(q.lang)}.`;
      const out = await gemini(sys, JSON.stringify(f), CHECK_SCHEMA, 700);
      const v = { risk: out.risk || 'unknown', headline: String(out.headline || ''), points: (out.points || []).slice(0, 5).map(String), watch: String(out.watch || ''), model: gemini.model || MODEL(), as_of: f.as_of };
      cache.set(ck, { t: Date.now(), v }); if (cache.size > 2000) cache.clear();
      return res.status(200).json(v);
    }
    if (q.mode === 'ask') {
      const text = String(q.text || '').slice(0, 200).trim(); if (!text) return res.status(400).json({ error: 'Type something.' });
      const sys = `You turn short trading instructions for Corvel (a Robinhood Chain meme coin terminal) into a draft. Corvel never executes on its own: the user reviews and confirms every order. Fields: action buy|sell (spot), long|short (perps), check (wants a token analysis), none (anything else). token: the ticker or 0x address exactly as written, without $. amount + unit: ETH, USDG, WETH or USD for money, PERCENT for sell 50% etc., TOKEN for token quantity, NONE if missing. leverage: only for long/short. reply: one short friendly sentence in English confirming what will be prefilled, or for none a brief answer that you only help draft trades and read tokens. Never give investment advice or price predictions.`;
      const out = await gemini(sys, text, ASK_SCHEMA, 300);
      return res.status(200).json({ action: out.action || 'none', token: String(out.token || '').replace(/^\$/, '').slice(0, 64), amount: +out.amount || 0, unit: out.unit || 'NONE', leverage: +out.leverage || 0, reply: String(out.reply || '').slice(0, 300) });
    }
    return res.status(400).json({ error: 'Unknown mode.' });
  } catch (e) {
    if (e.status === 429) return res.status(503).json({ error: 'AI is busy right now. Try again in a minute.' });
    return res.status(502).json({ error: 'AI is unavailable right now.', reason: String((e && (e.name === 'TimeoutError' ? 'Gemini timed out' : e.message)) || 'unknown').replace(/AIza[\w-]+/g, '…').slice(0, 200) });
  }
};
