/* Corvel Quantum: post-quantum tools that work today.
   1. PQ tunnel   - API calls that carry your wallet and trade sizes travel inside an
                    ML-KEM-768 + X25519 envelope (AES-256-GCM), on top of normal HTTPS.
   2. PQ receipts - every Corvel trade gets an ML-DSA-65 (FIPS 204) signature from a key
                    that lives in this browser, linked once to your wallet.
   3. Exposure    - checks whether your wallet's public key is already on-chain, which is
                    what a future quantum attacker would need.
   On-chain transactions are still signed with your wallet's ECDSA key: no website can
   change that. These tools protect the data around your trades and show your exposure. */
'use strict';
window.PQ = (() => {
  let lib = null; const L = () => lib || (lib = import('/vendor/pq.js'));
  const te = new TextEncoder(), sub = crypto.subtle;
  const b64 = u => { let s = ''; u = new Uint8Array(u); for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(s) };
  const unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
  const hex = u => [...new Uint8Array(u)].map(x => x.toString(16).padStart(2, '0')).join('');
  const sha = async d => new Uint8Array(await sub.digest('SHA-256', d));

  /* ---------- 1. tunnel ---------- */
  const T = { pk: null, kid: '', at: 0, state: 'idle', ms: 0, n: 0, err: '' };
  const on = () => ls.get('pqTunnel', true) && T.state !== 'down';
  async function pkey(force) {
    if (!force && T.pk && Date.now() - T.at < 600e3) return;
    const r = await fetch('/api/pq'); const j = await r.json().catch(() => ({}));
    if (!r.ok || !j.pk) { T.state = 'down'; T.err = j.error || 'Tunnel not available'; throw new Error(T.err) }
    T.pk = unb64(j.pk); T.kid = j.kid; T.alg = j.alg; T.at = Date.now();
  }
  async function aesKey(ss, ct) {
    const base = await sub.importKey('raw', ss, 'HKDF', false, ['deriveKey']);
    return sub.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt: await sha(ct), info: te.encode('corvel/pq-tunnel/v1') }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  }
  async function pfetch(route, query, retry) {
    const t0 = performance.now(); await pkey(); const { ml_kem768_x25519: kem } = await L();
    const { cipherText: ct, sharedSecret: ss } = kem.encapsulate(T.pk), key = await aesKey(ss, ct), iv = crypto.getRandomValues(new Uint8Array(12));
    const data = await sub.encrypt({ name: 'AES-GCM', iv, additionalData: te.encode('req:' + T.kid) }, key, te.encode(JSON.stringify({ route, query, ts: Date.now() })));
    const r = await fetch('/api/pq', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ kid: T.kid, ct: b64(ct), iv: b64(iv), data: b64(data) }) });
    const j = await r.json().catch(() => ({}));
    if (r.status === 409 && !retry) { await pkey(true); return pfetch(route, query, 1) }
    if (!r.ok) throw new Error(j.error || 'Tunnel error ' + r.status);
    const out = JSON.parse(new TextDecoder().decode(await sub.decrypt({ name: 'AES-GCM', iv: unb64(j.iv), additionalData: te.encode('res:' + T.kid) }, key, unb64(j.data))));
    T.state = 'up'; T.ms = Math.round(performance.now() - t0); T.n++; T.err = ''; tunnelUI();
    return { status: out.status, body: out.body };
  }
  function fail(e) { T.state = 'down'; T.err = e && e.message || 'Tunnel error'; tunnelUI(); setTimeout(() => { if (T.state === 'down') T.state = 'idle' }, 120e3) }

  /* ---------- 2. ML-DSA receipts ---------- */
  let K = null;
  async function key() {
    if (K) return K; const { ml_dsa65 } = await L();
    let seed = ls.get('pqSeed', ''); if (!seed) { seed = b64(crypto.getRandomValues(new Uint8Array(32))); ls.set('pqSeed', seed) }
    const kp = ml_dsa65.keygen(unb64(seed)), fp = hex(await sha(kp.publicKey));
    K = { dsa: ml_dsa65, pk: kp.publicKey, sk: kp.secretKey, fp }; return K;
  }
  const fpShort = fp => fp.slice(0, 4) + ' ' + fp.slice(4, 8) + ' ' + fp.slice(8, 12) + ' ' + fp.slice(12, 16);
  const canon = e => JSON.stringify({ v: 1, app: 'corvel', chainId: CHAIN.id, wallet: String(e.wallet || '').toLowerCase(), side: e.side, token: e.addr, symbol: e.sym, paid: String(e.inAmt), got: String(e.outAmt), base: e.base, tx: e.hash, t: e.t });
  async function receipt(ent) {
    const k = await key(), sig = k.dsa.sign(te.encode(canon(ent)), k.sk);
    const H = ls.get('hist', []), i = H.findIndex(x => x.hash === ent.hash && x.t === ent.t); if (i < 0) return;
    H[i].pq = { fp: k.fp.slice(0, 16), sig: b64(sig) }; H.forEach((x, j) => { if (j >= 50 && x.pq) delete x.pq.sig }); ls.set('hist', H);
  }
  function badge(x) { return x.pq && x.pq.sig ? ` <button class="pqb" data-pq="${esc(x.hash)}" title="ML-DSA-65 signed receipt">PQ ✓</button>` : '' }
  async function verify(hash) {
    const x = ls.get('hist', []).find(e => e.hash === hash); if (!x || !x.pq) return;
    const k = await key(); const ok = k.fp.startsWith(x.pq.fp) && k.dsa.verify(unb64(x.pq.sig), te.encode(canon(x)), k.pk);
    toast(ok ? 'Receipt verified' : 'Receipt does not verify', ok ? 'ML-DSA-65 signature matches this trade and your quantum key ' + esc(fpShort(k.fp)) + '.' : 'The record was changed or signed by another key.', ok ? 'g' : 'r');
  }
  async function bind() {
    if (!wallet) return connect(); const pv = provider(); if (!pv) return;
    const k = await key(), msg = `Corvel quantum key\n\nWallet: ${wallet}\nML-DSA-65 key: ${k.fp}\nChain: ${CHAIN.name} (${CHAIN.id})\nIssued: ${new Date().toISOString()}\n\nThis links a post-quantum signing key to this wallet. It moves no funds.`;
    try {
      const sig = await pv.request({ method: 'personal_sign', params: ['0x' + hex(te.encode(msg)), wallet] });
      const B = ls.get('pqBind', {}); B[wallet.toLowerCase()] = { msg, sig, fp: k.fp, t: Date.now() }; ls.set('pqBind', B);
      toast('Quantum key linked', 'Your wallet signed the link to key ' + esc(fpShort(k.fp)) + '.', 'g'); page();
    } catch (e) { toast('Not linked', e && e.code === 4001 ? 'You cancelled the signature.' : esc((e && e.message || '').slice(0, 120)), 'r') }
  }
  async function exportAll() {
    const k = await key(), H = ls.get('hist', []).filter(x => x.pq && x.pq.sig);
    const doc = { format: 'corvel-pq-receipts/v1', algorithm: 'ML-DSA-65 (FIPS 204)', publicKey: b64(k.pk), fingerprint: k.fp, bindings: ls.get('pqBind', {}), receipts: H.map(x => ({ message: canon(x), signature: x.pq.sig })) };
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(doc, null, 2)], { type: 'application/json' })); a.download = 'corvel-pq-receipts.json'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  }

  /* ---------- 3. wallet exposure ---------- */
  const NETS = [['Robinhood Chain', null], ['Ethereum', 'https://ethereum-rpc.publicnode.com'], ['Base', 'https://mainnet.base.org'], ['Arbitrum', 'https://arb1.arbitrum.io/rpc']];
  async function call(url, method, params) { if (!url) return rpc(method, params); const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) }); const j = await r.json(); if (j.error) throw new Error(j.error.message); return j.result }
  async function exposure(addr) {
    const out = $('qOut'); out.innerHTML = '<div class="emp">Reading four chains…</div>';
    const rows = await Promise.all(NETS.map(async ([n, u]) => { try { const [nonce, code] = await Promise.all([call(u, 'eth_getTransactionCount', [addr, 'latest']), u ? Promise.resolve(null) : call(u, 'eth_getCode', [addr, 'latest'])]); return { n, sent: parseInt(nonce, 16) || 0, code } } catch { return { n, err: 1 } } }));
    let eth = null; try { await ethPrice(); eth = +fromUnits(await ethBal(addr), 18) } catch {}
    const rh = rows[0], code = rh.code || '0x', delegated = /^0xef0100/i.test(code), contract = code !== '0x' && !delegated;
    const exposedOn = rows.filter(r => r.sent > 0).map(r => r.n), any = exposedOn.length > 0;
    const lvl = contract ? ['ok', 'Smart account', 'This address is a contract. Its safety depends on the keys that control it, not on one ECDSA key.'] : any ? ['bad', 'Public key exposed', `This wallet has sent transactions on ${exposedOn.join(', ')}, so its public key is on-chain. A large enough quantum computer could derive the private key from it.`] : ['ok', 'Public key not exposed yet', 'Only the hash of your public key is on-chain. It stays hidden until this wallet sends its first transaction on any EVM chain.'];
    out.innerHTML = `<div class="qv ${lvl[0]}"><b>${lvl[1]}</b><span>${lvl[2]}</span>${delegated ? '<span>This EOA delegates to a smart contract (EIP-7702), but the original ECDSA key can still sign for it.</span>' : ''}</div>
      <div class="qg">${rows.map(r => `<div><span>${esc(r.n)}</span><b class="${r.err ? 'mu' : r.sent ? 'dn' : 'up'}">${r.err ? 'unreachable' : r.sent ? r.sent + ' sent · exposed' : 'no sends'}</b></div>`).join('')}<div><span>ETH on Robinhood Chain</span><b>${eth == null ? '—' : num(eth, 4) + (ETHUSD ? ' · ' + cmp(eth * ETHUSD) : '')}</b></div></div>
      <ul class="qtips">${any && !contract ? '<li>For savings you will hold for years, use a fresh address that has never sent a transaction, and only receive to it.</li><li>Keep trading wallets small. Exposure matters most for balances that sit still.</li>' : '<li>Receiving funds does not expose your key. Sending once does, on every chain at the same time.</li>'}<li>No quantum computer can do this today. NIST's migration plan targets retiring ECDSA by 2035, and Ethereum researchers are working on post-quantum accounts. When wallets support them, move long-term funds first.</li></ul>`;
  }

  /* ---------- UI ---------- */
  function tunnelUI() {
    const t = $('qTun'); if (!t) return; const st = !ls.get('pqTunnel', true) ? ['mu', 'Off'] : T.state === 'up' ? ['up', 'Active'] : T.state === 'down' ? ['dn', 'Unavailable'] : ['mu', 'Ready'];
    t.innerHTML = `<div class="qh"><b>PQ tunnel</b><span class="pill ${st[0] === 'up' ? 'ok' : st[0] === 'dn' ? 'bad' : ''}">${st[1]}</span></div><p>Swap quotes, safety checks and stock checks travel inside a hybrid post-quantum envelope on top of HTTPS. Traffic recorded today cannot be opened later with a quantum computer.</p>
      <div class="qg"><div><span>Key exchange</span><b>ML-KEM-768 + X25519</b></div><div><span>Cipher</span><b>AES-256-GCM, HKDF-SHA256</b></div><div><span>Server key</span><b class="n">${T.kid ? esc(T.kid) : '—'}</b></div><div><span>Last round trip</span><b class="n">${T.ms ? T.ms + ' ms' : '—'}</b></div><div><span>Requests sealed</span><b class="n">${T.n}</b></div><div><span>Covers</span><b>swaps, safety, stocks</b></div></div>
      ${T.err ? `<p class="mu" style="font-size:13px">${esc(T.err)}. Corvel falls back to normal HTTPS.</p>` : ''}<label class="tg"><input type="checkbox" id="qTg" ${ls.get('pqTunnel', true) ? 'checked' : ''}> Use the PQ tunnel</label>`;
    $('qTg').onchange = e => { ls.set('pqTunnel', e.target.checked); if (e.target.checked) T.state = 'idle'; tunnelUI(); if (e.target.checked) test() };
  }
  async function keyUI() {
    const k = await key(), H = ls.get('hist', []), n = H.filter(x => x.pq && x.pq.sig).length, B = wallet && ls.get('pqBind', {})[wallet.toLowerCase()];
    $('qKey').innerHTML = `<div class="qh"><b>Quantum key</b><span class="pill ${B ? 'ok' : 'wn'}">${B ? 'Linked' : wallet ? 'Not linked' : 'No wallet'}</span></div><p>A ML-DSA-65 key made in this browser signs a receipt for every trade you make on Corvel. Link it to your wallet once, and you have a record that stays verifiable after ECDSA is broken.</p>
      <div class="qg"><div><span>Fingerprint</span><b class="n">${fpShort(k.fp)}</b></div><div><span>Algorithm</span><b>ML-DSA-65 · FIPS 204</b></div><div><span>Signed receipts</span><b class="n">${n}</b></div><div><span>Linked wallet</span><b class="n">${B ? shortA(wallet) : '—'}</b></div></div>
      <div class="row"><button class="sb" id="qBind">${B ? 'Link again' : wallet ? 'Link key to wallet' : 'Connect wallet'}</button><button class="sb ghost" id="qExp" ${n ? '' : 'disabled'}>Export receipts</button></div>`;
    $('qBind').onclick = bind; $('qExp').onclick = exportAll;
  }
  function page() {
    tunnelUI(); keyUI().catch(e => { $('qKey').innerHTML = `<div class="emp">${esc(e.message)}</div>` });
    if (!$('qIn').dataset.on) { $('qIn').dataset.on = 1; $('qF').onsubmit = e => { e.preventDefault(); const a = $('qIn').value.trim(); if (!ADDR.test(a)) { $('qOut').innerHTML = '<div class="qv bad"><b>Not a valid address</b><span>Paste a full 0x… wallet address.</span></div>'; return } exposure(a) } }
    if (wallet && !$('qIn').value) { $('qIn').value = wallet; exposure(wallet) }
    if (T.state === 'idle') test();
  }
  async function test() { if (!ls.get('pqTunnel', true)) return; try { await pfetch('verify', { address: WETH }) } catch (e) { fail(e) } }
  document.addEventListener('click', e => { const b = e.target.closest && e.target.closest('[data-pq]'); if (b) verify(b.dataset.pq) });
  return { on, fetch: pfetch, fail, receipt, badge, page, state: () => T.state };
})();
