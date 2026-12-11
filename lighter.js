/* Corvel × Lighter: trade Robinhood Chain meme perps without leaving Corvel.
   Venue: Lighter's Robinhood Chain instance (api.rh.lighter.xyz, signing chain id 466324).
   Flow (Lighter's documented integrator flow):
     1. Deposit USDG from the wallet into Lighter's contract on Robinhood Chain (creates the account).
     2. Enable trading once: Corvel makes an API key in this browser, the wallet signs ChangePubKey.
     3. Orders, closes and withdrawals are signed in the browser with that key by Lighter's
        official WASM signer (vendor/lighter, from elliottech/lighter-go web-wasm, sha256 in manifest.json).
   Corvel's server never sees the key or the funds. */
'use strict';
window.LX = (() => {
  const API = 'https://api.rh.lighter.xyz/api/v1', CID = 466324, KEY_IDX = 77; // integrator range is 4-156
  const LIGHTER = '0x94bAB9693Ba2f6358507eFfcbd372b0660AFfF9d', USDG_ASSET = 3, PERPS_ROUTE = 0, SLIP = 0.03;
  const TX = { CHANGE_PUBKEY: 8, WITHDRAW: 13, CREATE_ORDER: 14, UPDATE_LEVERAGE: 20 };
  const L = { acct: null, key: null, ready: false, info: null, signer: null, client: false, busy: false, pend: 0n, err: '' };

  /* ---------- plumbing ---------- */
  const hex = u => [...new Uint8Array(u)].map(x => x.toString(16).padStart(2, '0')).join('');
  const pad = v => BigInt(v).toString(16).padStart(64, '0');
  let viaApi = false; // some wallet browsers block api.rh.lighter.xyz: fall back to Corvel's relay (/api/lx)
  async function get(p) { let r; try { if (viaApi) throw 0; r = await fetch(API + p) } catch { viaApi = true; r = await fetch('/api/lx?p=' + encodeURIComponent(p)) } return r.json().catch(() => ({})) }
  async function send(type, txInfo) {
    const body = new URLSearchParams({ tx_type: String(type), tx_info: txInfo }), H = { 'content-type': 'application/x-www-form-urlencoded' };
    let r; try { if (viaApi) throw 0; r = await fetch(API + '/sendTx', { method: 'POST', headers: H, body }) } catch { viaApi = true; r = await fetch('/api/lx?p=%2FsendTx', { method: 'POST', headers: H, body }) }
    const j = await r.json().catch(() => ({}));
    if (j.code !== 200) throw new Error('Lighter: ' + (j.message || 'rejected the transaction') + ' (code ' + (j.code || r.status) + ')');
    return j;
  }
  function loadSigner() {
    if (L.signer) return L.signer;
    L.signer = (async () => {
      if (!window.Go) await new Promise((ok, no) => { const s = document.createElement('script'); s.src = '/vendor/lighter/wasm_exec.js'; s.onload = ok; s.onerror = () => no(new Error('Could not load the Lighter signer')); document.head.appendChild(s) });
      const go = new window.Go(); let inst;
      try { inst = (await WebAssembly.instantiateStreaming(fetch('/vendor/lighter/signer.wasm'), go.importObject)).instance }
      catch { inst = (await WebAssembly.instantiate(await (await fetch('/vendor/lighter/signer.wasm')).arrayBuffer(), go.importObject)).instance }
      go.run(inst);
      for (let i = 0; i < 100 && typeof window._createClientByPrv !== 'function'; i++) await sleep(50);
      if (window._signerVersion !== 2) throw new Error('Unsupported Lighter signer version');
    })().catch(e => { L.signer = null; throw e });
    return L.signer;
  }
  // The official web-wasm exports return a bound function; calling it runs the signer and resolves the result (see lighter-go web-wasm/sdk.html).
  const W = async (f, ...a) => { let r = await window[f](...a); if (typeof r === 'function') r = await r(); return r };
  const chk = r => { if (!r || r.error) throw new Error((r && r.error) || 'Signer error'); return r };
  const store = () => wallet ? ls.get('lx:' + wallet.toLowerCase(), null) : null;
  async function nonce() { const j = await get(`/nextNonce?account_index=${L.acct}&api_key_index=${KEY_IDX}`); return j.code === 200 ? +j.nonce : 0 }

  /* ---------- account ---------- */
  async function findAccount() {
    if (!wallet) return null;
    const j = await get('/accountsByL1Address?l1_address=' + wallet);
    if (j.code !== 200) return null;
    const subs = (j.sub_accounts || []).slice().sort((a, b) => (a.account_type || 0) - (b.account_type || 0) || a.index - b.index);
    return subs.length ? subs[0].index : null;
  }
  async function keyActive(pk) {
    const j = await get(`/apikeys?account_index=${L.acct}&api_key_index=${KEY_IDX}`);
    const k = (j.api_keys || [])[0];
    return !!(k && pk && String(k.public_key).replace(/^0x/, '').toLowerCase() === String(pk).replace(/^0x/, '').toLowerCase());
  }
  async function refresh() {
    if (!wallet) { Object.assign(L, { acct: null, key: null, ready: false, info: null }); return render() }
    try {
      if (L.acct == null) L.acct = await findAccount();
      if (L.acct != null) {
        const j = await get(`/account?by=index&value=${L.acct}`); L.info = (j.accounts || [])[0] || null;
        const s = store(); L.key = s && s.acct === L.acct ? s : null;
        if (L.key && !L.ready) L.ready = await keyActive(L.key.pk);
      }
      L.pend = await pendingBalance().catch(() => 0n);
      if (!/^Deposit/.test(L.err)) L.err = '';
    } catch (e) { L.err = e.message || 'Lighter is unreachable right now' }
    render();
  }
  async function client() {
    if (L.client === L.acct) return;
    await loadSigner();
    const n = await nonce();
    chk(await W('_createClientByPrv', L.key.prv, CID, L.acct, n, KEY_IDX));
    L.client = L.acct;
  }

  /* ---------- enable trading (one wallet signature) ---------- */
  // Wallets differ on personal_sign input (plain text vs hex). Check the signature really recovers to this wallet
  // over Lighter's exact message before sending, so a wrong format never reaches Lighter as an invalid tx.
  let rec = null; const recover = () => rec || (rec = import('/vendor/rec.js'));
  async function l1Sign(pv, body) {
    if (!body) throw new Error('Signer returned an empty message. Reload the page and try again.');
    const R = await recover(), me = wallet.toLowerCase();
    const tries = ['0x' + hex(new TextEncoder().encode(body)), body]; let last = null; // hex is the EIP-191 standard form; some wallets can't parse raw multi-line text
    for (let i = 0; i < tries.length; i++) {
      let sig; try { sig = await pv.request({ method: 'personal_sign', params: [tries[i], wallet] }) } catch (e) { if (e && e.code === 4001) throw e; last = e; continue }
      sig = String(sig || ''); if (!/^0x[0-9a-fA-F]{130}$/.test(sig)) continue;
      let who = ''; try { who = R.recoverPersonal(body, sig).toLowerCase() } catch {}
      if (who === me) return sig;
      if (i === 0) { L.busy = 'Your wallet signed it in another format. Sign once more…'; render() }
    }
    throw new Error("Your wallet couldn't sign Lighter's message" + (last && last.message ? ' (' + String(last.message).slice(0, 80) + ')' : '') + '. Try another wallet app.');
  }
  async function enable() {
    if (!wallet) return connect(); if (L.acct == null) return toast('Deposit first', 'Your Lighter account is created by your first USDG deposit.', 'r');
    const pv = provider(); if (!pv) return;
    L.busy = 'Preparing the signer…'; render();
    try {
      await loadSigner();
      const seed = hex(crypto.getRandomValues(new Uint8Array(32))), n = await nonce();
      const c = chk(await W('_createClient', seed, CID, L.acct, n, KEY_IDX));
      L.busy = 'Sign the message in your wallet…'; render();
      const pk = String(c.pk || '').replace(/^0x/, '');
      if (!/^[0-9a-fA-F]{80}$/.test(pk) || !c.prv) throw new Error('Signer reply was incomplete (' + Object.keys(c || {}).join(',') + '). Reload and try again.');
      // Lighter's exact ChangePubKey message (types/txtypes TemplateChangePubKey); built here when the signer leaves it out.
      const h10 = v => '0x' + BigInt(v).toString(16).padStart(16, '0');
      const body = typeof c.body === 'string' && c.body ? c.body : `Register Lighter Account\n\npubkey: 0x${pk.toLowerCase()}\nnonce: ${h10(n)}\naccount index: ${h10(L.acct)}\napi key index: ${h10(KEY_IDX)}\nOnly sign this message for a trusted client!`;
      const sig = await l1Sign(pv, body);
      const t = chk(await W('_signChangePubKey', L.acct, sig, n, KEY_IDX));
      L.busy = 'Registering your trading key…'; render();
      await send(TX.CHANGE_PUBKEY, t.txInfo);
      L.key = { acct: L.acct, prv: c.prv, pk }; ls.set('lx:' + wallet.toLowerCase(), L.key); L.client = L.acct;
      for (let i = 0; i < 20 && !(L.ready = await keyActive(pk)); i++) await sleep(1000);
      toast(L.ready ? 'Trading enabled' : 'Key sent', L.ready ? 'You can now trade perps right here.' : 'Lighter is still processing it. Try again in a moment.', L.ready ? 'g' : '');
    } catch (e) { toast('Not enabled', esc(errMsg(e)), 'r') }
    L.busy = false; refresh();
  }
  const errMsg = e => e && (e.code === 4001 || /reject|denied|cancel/i.test(e.message || '')) ? 'You cancelled in your wallet.' : (e && e.message || 'Something went wrong').slice(0, 160);

  /* ---------- deposit / withdraw (USDG on Robinhood Chain) ---------- */
  async function deposit(amt) {
    const pv = provider(); if (!pv || !wallet) return connect();
    L.err = ''; const raw = toUnits(String(amt), 6); if (raw < 1000000n) return toast('Minimum 1 USDG', 'Lighter accepts deposits from 1 USDG.', 'r');
    L.busy = 'Switching to Robinhood Chain…'; render();
    try {
      await toChain(pv);
      const bal = await erc20Bal(USDG, wallet); if (bal < raw) throw new Error('Not enough USDG in your wallet.');
      const al = BigInt(await rpc('eth_call', [{ to: USDG, data: '0xdd62ed3e' + pad(wallet) + pad(LIGHTER) }, 'latest']) || 0);
      if (al < raw) { L.busy = 'Approve USDG in your wallet…'; render(); const h = await pv.request({ method: 'eth_sendTransaction', params: [{ from: wallet, to: USDG, data: '0x095ea7b3' + pad(LIGHTER) + pad(raw) }] }); L.busy = 'Waiting for approval…'; render(); const rc = await waitTx(h); if (rc.status !== '0x1') throw new Error('Approval failed') }
      L.busy = 'Confirm the deposit in your wallet…'; render();
      const h = await pv.request({ method: 'eth_sendTransaction', params: [{ from: wallet, to: LIGHTER, data: '0x8a857083' + pad(wallet) + pad(USDG_ASSET) + pad(PERPS_ROUTE) + pad(raw) }] });
      L.busy = 'Waiting for Robinhood Chain…'; render(); const rc = await waitTx(h); if (rc.status !== '0x1') throw new Error('Deposit reverted');
      toast('Deposit sent', `${num(amt)} USDG is on its way to Lighter. <a href="${EXP}/tx/${esc(h)}" target="_blank" rel="noopener">Explorer</a>`, 'g');
      for (let i = 0; i < 15 && L.acct == null; i++) { await sleep(2000); L.acct = await findAccount() }
    } catch (e) { L.err = 'Deposit: ' + errMsg(e); toast('Deposit not completed', esc(errMsg(e)), 'r') }
    L.busy = false; refresh();
  }
  async function withdraw(amt) {
    const raw = toUnits(String(amt), 6); if (raw < 1000000n) return toast('Minimum 1 USDG', 'Withdraw at least 1 USDG.', 'r');
    L.busy = 'Signing the withdrawal…'; render();
    try {
      await client(); const n = await nonce();
      const t = chk(await W('_signWithdraw', L.acct, USDG_ASSET, PERPS_ROUTE, raw.toString(), n));
      await send(TX.WITHDRAW, t.txInfo);
      toast('Withdrawal requested', 'Lighter settles it on Robinhood Chain, then a Claim button shows up here.', 'g');
    } catch (e) { toast('Withdrawal not sent', esc(errMsg(e)), 'r') }
    L.busy = false; refresh();
  }
  async function pendingBalance() { if (!wallet) return 0n; const r = await rpc('eth_call', [{ to: LIGHTER, data: '0xd1cbc64f' + pad(wallet) + pad(USDG_ASSET) }, 'latest']); return BigInt(r && r !== '0x' ? r : 0) }
  async function claim() {
    const pv = provider(); if (!pv) return; L.busy = 'Confirm the claim in your wallet…'; render();
    try { await toChain(pv); const amt = await pendingBalance(); if (!amt) throw new Error('Nothing to claim yet.'); const h = await pv.request({ method: 'eth_sendTransaction', params: [{ from: wallet, to: LIGHTER, data: '0x2f25807e' + pad(wallet) + pad(USDG_ASSET) + pad(amt) }] }); const rc = await waitTx(h); if (rc.status !== '0x1') throw new Error('Claim reverted'); toast('USDG claimed', 'Back in your wallet.', 'g') }
    catch (e) { toast('Claim not completed', esc(errMsg(e)), 'r') }
    L.busy = false; refresh();
  }

  /* ---------- orders ---------- */
  const scale = (v, d) => BigInt(Math.round(v * 10 ** d));
  async function placeMarket(m, isAsk, baseRaw, reduce) {
    await client(); let n = await nonce();
    const worst = m.mark * (isAsk ? 1 - SLIP : 1 + SLIP), price = scale(worst, m.pd);
    const t = chk(await W('_signCreateOrder', L.acct, m.id, Date.now(), baseRaw.toString(), price.toString(), isAsk ? 1 : 0, 1, 0, reduce ? 1 : 0, '0', 0, n));
    return send(TX.CREATE_ORDER, t.txInfo);
  }
  async function open(m, side, usd, lev) {
    if (!L.ready) return enable();
    lev = Math.max(1, Math.min(m.maxLev, Math.round(lev)));
    const base = scale(usd / m.mark, m.sd);
    if (usd < (m.minQuote || 10)) return toast('Order too small', `Lighter's minimum here is $${m.minQuote || 10}.`, 'r');
    if (Number(base) / 10 ** m.sd < (m.minBase || 0)) return toast('Order too small', `Minimum size is ${m.minBase} ${esc(m.coin)}.`, 'r');
    const free = +(L.info && L.info.available_balance) || 0; if (usd / lev > free) return toast('Not enough margin', `This needs about $${num(usd / lev)} free; you have $${num(free)}. Deposit USDG first.`, 'r');
    const ok = await confirmBox(`${side === 'long' ? 'Long' : 'Short'} ${esc(m.coin)}`, `<div><span>Size</span><b>$${num(usd)} · ${num(usd / m.mark)} ${esc(m.coin)}</b></div><div><span>Leverage</span><b>${lev}x cross</b></div><div><span>Margin used</span><b>$${num(usd / lev)}</b></div><div><span>Mark price</span><b>${px(m.mark)}</b></div><div><span>Worst fill (3% slippage)</span><b>${px(m.mark * (side === 'long' ? 1 + SLIP : 1 - SLIP))}</b></div>`, side);
    if (!ok) return;
    L.busy = 'Sending your order…'; render();
    try {
      await client();
      const want = Math.floor(10000 / lev), cur = ls.get(`lxlev:${L.acct}:${m.id}`, 0);
      if (cur !== want) { const n = await nonce(); const t = chk(await W('_signUpdateLeverage', L.acct, m.id, want, 0, n)); await send(TX.UPDATE_LEVERAGE, t.txInfo); ls.set(`lxlev:${L.acct}:${m.id}`, want); await sleep(400) }
      await placeMarket(m, side === 'short', base, false);
      toast('Order sent', `${side === 'long' ? 'Long' : 'Short'} ${esc(m.coin)} $${num(usd)} at ${lev}x.`, 'g');
    } catch (e) { toast('Order not placed', esc(errMsg(e)), 'r') }
    L.busy = false; setTimeout(refresh, 1200);
  }
  async function close(mid) {
    const p = positions().find(x => x.market_id === mid), m = (window.PERPS && PERPS.market(mid)); if (!p || !m) return;
    const ok = await confirmBox('Close ' + esc(p.symbol), `<div><span>Position</span><b>${+p.sign > 0 ? 'Long' : 'Short'} ${num(+p.position)} ${esc(p.symbol)}</b></div><div><span>Unrealized PnL</span><b class="${cls(+p.unrealized_pnl)}">$${num(+p.unrealized_pnl)}</b></div><div><span>Closes at market</span><b>reduce-only, 3% max slippage</b></div>`, 'close');
    if (!ok) return;
    L.busy = 'Closing ' + p.symbol + '…'; render();
    try { await placeMarket(m, +p.sign > 0, scale(+p.position, m.sd), true); toast('Close sent', esc(p.symbol) + ' position is closing.', 'g') }
    catch (e) { toast('Close failed', esc(errMsg(e)), 'r') }
    L.busy = false; setTimeout(refresh, 1200);
  }
  const positions = () => ((L.info && L.info.positions) || []).filter(p => +p.position !== 0);

  /* ---------- UI ---------- */
  function confirmBox(title, rows, kind) {
    return new Promise(res => {
      const d = document.createElement('div'); d.className = 'wm'; d.innerHTML = `<div class="wmc lxc"><div class="t"><b>${title}</b><button aria-label="Close">✕</button></div><div class="qt">${rows}</div><p class="fine2" style="margin:12px 0">Market order on Lighter (Robinhood Chain). Perps on meme coins can be liquidated within minutes.</p><button class="go ${kind === 'short' ? 's' : ''}" data-ok>${kind === 'close' ? 'Close position' : 'Confirm'}</button></div>`;
      const done = v => { d.remove(); res(v) }; d.onclick = e => { if (e.target === d || e.target.closest('.t button')) done(false); if (e.target.closest('[data-ok]')) done(true) };
      document.body.appendChild(d);
    });
  }
  function render() {
    const A = $('lxA'); if (!A) return;
    const oi = $('lxAmt'), keep = oi ? oi.value : '', foc = oi && document.activeElement === oi;
    const i = L.info, pos = positions(), bal = i ? +i.collateral : 0, free = i ? +i.available_balance : 0, upnl = pos.reduce((a, p) => a + (+p.unrealized_pnl || 0), 0);
    let state;
    if (!wallet) state = `<button class="sb" data-lx="connect">Connect wallet</button>`;
    else if (L.acct == null) state = `<span class="mu">No Lighter account yet. Your first deposit creates it.</span>`;
    else if (!L.ready) state = `<button class="sb" data-lx="enable">Enable trading · one signature</button>`;
    else state = `<span class="pill ok">Trading enabled</span>`;
    A.innerHTML = `<div class="lxh"><div><p class="k" style="margin:0 0 6px">Your Lighter account</p><b class="n lxb">${i ? '$' + num(bal) : '—'}</b><small class="mu">${i ? `Free $${num(free)} · PnL <span class="${cls(upnl)}">$${num(upnl)}</span>` : wallet ? shortA(wallet) : 'Connect to trade here'}</small></div><div class="lxs">${state}</div></div>
      ${wallet ? `<div class="lxr"><form class="lxf" id="lxForm" onsubmit="return false"><input id="lxAmt" inputmode="decimal" enterkeyhint="go" autocomplete="off" placeholder="USDG amount"><button type="button" class="sb" data-lx="dep">Deposit</button>${L.ready ? '<button type="button" class="sb ghost" data-lx="wd">Withdraw</button>' : ''}</form>${L.pend > 0n ? `<button class="sb" data-lx="claim">Claim ${num(fromUnits(L.pend, 6))} USDG</button>` : ''}</div>` : ''}
      ${L.busy ? `<div class="lxbusy"><i></i>${esc(L.busy)}</div>` : ''}${L.err ? `<p class="mu" style="font-size:13px;margin:0">${esc(L.err)}</p>` : ''}
      ${pos.length ? `<div class="lxp">${pos.map(p => `<div class="lxpi"><span><b>${esc(p.symbol)}</b> <span class="pill ${+p.sign > 0 ? 'ok' : 'bad'}">${+p.sign > 0 ? 'Long' : 'Short'}</span><small>${num(+p.position)} @ ${px(+p.avg_entry_price)} · liq ${+p.liquidation_price ? px(+p.liquidation_price) : '—'}</small></span><span class="r"><b class="n ${cls(+p.unrealized_pnl)}">${+p.unrealized_pnl >= 0 ? '+' : ''}$${num(+p.unrealized_pnl)}</b><small class="n">$${num(+p.position_value)}</small></span><button class="sb ghost" data-lxc="${p.market_id}">Close</button></div>`).join('')}</div>` : (L.ready ? '<p class="mu" style="font-size:13px;margin:0">No open positions.</p>' : '')}
      <p class="fine2">Funds sit in Lighter's contract on Robinhood Chain, not with Corvel. Lighter's terms block the US, UK and Canada.</p>`;
    const ni = $('lxAmt'); if (ni) { ni.value = keep; if (foc) ni.focus() }
    if (window.PERPS && PERPS.goUI) PERPS.goUI();
  }
  document.addEventListener('click', e => {
    const b = e.target.closest && e.target.closest('[data-lx],[data-lxc]'); if (!b || L.busy) return;
    const k = b.dataset.lx, amt = ($('lxAmt') || {}).value;
    if (b.dataset.lxc) return close(+b.dataset.lxc);
    if (k === 'connect') connect(); if (k === 'enable') enable(); if (k === 'claim') claim();
    if ((k === 'dep' || k === 'wd') && !(+String(amt || '').replace(',', '.') > 0)) { const i = $('lxAmt'); if (i) i.focus(); return toast('Type an amount', 'Enter how much USDG, e.g. 5.', 'r') }
    const a = String(amt).replace(',', '.'); if (k === 'dep') deposit(a); if (k === 'wd') withdraw(a);
  });
  document.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target && e.target.id === 'lxAmt' && !L.busy) { e.preventDefault(); const a = String(e.target.value || '').replace(',', '.'); if (+a > 0) { e.target.blur(); deposit(a) } } });
  let timer = 0, lastW = null;
  function start() { if (lastW !== wallet) { lastW = wallet; Object.assign(L, { acct: null, key: null, ready: false, info: null, client: false }) } refresh(); clearInterval(timer); timer = setInterval(() => { if (VIEW === 'perps' && !document.hidden && !L.busy && document.activeElement !== $('lxAmt')) refresh() }, 6000) }
  return { start, open, state: () => ({ ready: L.ready, acct: L.acct, busy: L.busy, wallet: !!wallet }), enable };
})();
