// Post-quantum request tunnel.
// GET  /api/pq -> the server's hybrid KEM public key (ML-KEM-768 + X25519, X-Wing style).
// POST /api/pq {kid, ct, iv, data} -> the browser encapsulates a fresh shared secret to that key,
//   derives an AES-256-GCM key with HKDF-SHA256 and sends the real request encrypted. The server
//   decapsulates, runs the request against Corvel's own API and returns the answer encrypted with
//   the same key. Even a recorded TLS session is useless to a future quantum attacker without the
//   ML-KEM secret. Set PQ_KEM_SEED (64 hex chars) in Vercel; without it the key is derived from
//   ZEROX_API_KEY so the tunnel still works out of the box.
const crypto = require('crypto');
const ROUTES = { swap: require('./swap.js'), security: require('./security.js'), verify: require('./verify.js'), stocks: require('./stocks.js'), perps: require('./perps.js'), ai: require('./ai.js') };
const INFO = Buffer.from('corvel/pq-tunnel/v1');
let K = null;

async function keys() {
  if (K) return K;
  const { ml_kem768_x25519 } = await import('@noble/post-quantum/hybrid.js');
  let seed = /^[0-9a-fA-F]{64}$/.test(process.env.PQ_KEM_SEED || '') ? Buffer.from(process.env.PQ_KEM_SEED, 'hex') : null;
  if (!seed && process.env.ZEROX_API_KEY) seed = crypto.createHash('sha256').update('corvel-pq-kem-v1|' + process.env.ZEROX_API_KEY).digest();
  if (!seed) return null;
  const { publicKey, secretKey } = ml_kem768_x25519.keygen(new Uint8Array(seed));
  const kid = crypto.createHash('sha256').update(publicKey).digest('hex').slice(0, 16);
  K = { kem: ml_kem768_x25519, pk: Buffer.from(publicKey), sk: secretKey, kid };
  return K;
}
const b64 = s => Buffer.from(String(s || ''), 'base64');
function aead(key, iv, aad, data, enc) {
  if (enc) { const c = crypto.createCipheriv('aes-256-gcm', key, iv); c.setAAD(aad); return Buffer.concat([c.update(data), c.final(), c.getAuthTag()]) }
  const d = crypto.createDecipheriv('aes-256-gcm', key, iv); d.setAAD(aad); d.setAuthTag(data.subarray(data.length - 16));
  return Buffer.concat([d.update(data.subarray(0, data.length - 16)), d.final()]);
}
function run(handler, query, headers) {
  return new Promise((resolve, reject) => {
    const res = { _s: 200, _h: {}, setHeader(k, v) { this._h[k.toLowerCase()] = v }, status(s) { this._s = s; return this },
      json(b) { resolve({ status: this._s, body: b }) }, send(b) { let j; try { j = JSON.parse(b) } catch { j = { raw: String(b) } } resolve({ status: this._s, body: j }) } };
    Promise.resolve(handler({ method: 'GET', query, headers: headers || {} }, res)).catch(reject);
  });
}

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  let k; try { k = await keys() } catch (e) { return res.status(500).json({ error: 'PQ module failed to load.' }) }
  if (!k) return res.status(503).json({ error: 'PQ tunnel is not configured. Set PQ_KEM_SEED in Vercel.' });
  if (req.method === 'GET') return res.status(200).json({ alg: 'ML-KEM-768+X25519', kdf: 'HKDF-SHA256', aead: 'AES-256-GCM', kid: k.kid, pk: k.pk.toString('base64') });
  if (req.method !== 'POST') return res.status(405).json({ error: 'GET or POST' });
  try {
    let b = req.body; if (typeof b === 'string') b = JSON.parse(b);
    if (!b || b.kid !== k.kid) return res.status(409).json({ error: 'Key rotated. Fetch the new key.', kid: k.kid });
    const ct = b64(b.ct), iv = b64(b.iv), data = b64(b.data);
    if (ct.length !== k.kem.lengths.cipherText || iv.length !== 12 || data.length < 17 || data.length > 8192) return res.status(400).json({ error: 'Bad envelope.' });
    const ss = k.kem.decapsulate(new Uint8Array(ct), k.sk);
    const key = Buffer.from(crypto.hkdfSync('sha256', Buffer.from(ss), crypto.createHash('sha256').update(ct).digest(), INFO, 32));
    const msg = JSON.parse(aead(key, iv, Buffer.from('req:' + k.kid), data, false).toString('utf8'));
    if (!msg || Math.abs(Date.now() - (+msg.ts || 0)) > 120e3) return res.status(400).json({ error: 'Stale request.' });
    const h = ROUTES[msg.route]; if (!h) return res.status(404).json({ error: 'Unknown route.' });
    const q = {}; for (const [kk, v] of Object.entries(msg.query || {})) if (typeof v === 'string' && v.length < 200) q[kk] = v;
    const out = await run(h, q, { 'x-forwarded-for': (req.headers || {})['x-forwarded-for'] || '', 'x-real-ip': (req.headers || {})['x-real-ip'] || '' });
    const riv = crypto.randomBytes(12);
    const enc = aead(key, riv, Buffer.from('res:' + k.kid), Buffer.from(JSON.stringify({ status: out.status, body: out.body, ts: Date.now() })), true);
    return res.status(200).json({ iv: riv.toString('base64'), data: enc.toString('base64') });
  } catch (e) {
    return res.status(400).json({ error: 'Could not open the envelope.' });
  }
};
