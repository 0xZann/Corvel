/* Corvel Perps: leverage markets for Robinhood Chain meme coins.
   Venue: Lighter's Robinhood Chain instance, the official perps partner of Robinhood Chain
   (USDG margin locked in Lighter's contract on Robinhood Chain). A market is listed only when it
   is pinned in config.js or when its ticker AND its price both match a meme coin trading on
   Robinhood Chain spot. Corvel does not place perp orders: "Trade" opens Lighter. */
'use strict';
window.PERPS = (() => {
  // Lighter's Robinhood Chain instance: the official perps venue of Robinhood Chain (USDG margin, settles on Robinhood Chain).
  const LT = 'https://api.rh.lighter.xyz/api/v1', UI = 'https://robinhoodchain.lighter.xyz/trade/';
  const P = { mk: [], at: 0, sel: null, tf: '15m', bars: [], side: 'long', lev: 2, size: 100, loading: null, spot: {}, spark: {} };
  const tfs = ['5m', '15m', '1h', '4h', '1d'], IVS = { '5m': 300, '15m': 900, '1h': 3600, '4h': 14400, '1d': 86400 };
  const lt = async p => { const r = await fetch(LT + p); if (!r.ok) throw new Error('Lighter ' + r.status); return r.json() };
  async function markets() {
    try { const r = await fetch('/api/perps?type=markets'); if (!r.ok) throw 0; return (await r.json()).markets }
    catch {
      const [d, f] = await Promise.all([lt('/orderBookDetails'), lt('/funding-rates').catch(() => ({}))]); const fr = {}; (f.funding_rates || []).forEach(x => { if (x.exchange === 'lighter') fr[x.market_id] = +x.rate });
      return (d.order_book_details || []).filter(m => m.market_type === 'perp' && m.status === 'active').map(m => ({ id: m.market_id, coin: m.symbol, mark: +m.mark_price, oracle: +m.index_price, chg: +m.daily_price_change, vol: +m.daily_quote_token_volume, oiUsd: +m.open_interest_usd, funding: fr[m.market_id] ?? null, maxLev: Math.max(1, Math.floor(10000 / (+m.min_initial_margin_fraction || 10000))), mmr: (+m.maintenance_margin_fraction || 0) / 10000, sd: +m.size_decimals, pd: +m.price_decimals, minBase: +m.min_base_amount, minQuote: +m.min_quote_amount }));
    }
  }
  async function candles(m, iv) {
    try { const r = await fetch(`/api/perps?type=candles&id=${m.id}&interval=${iv}`); if (!r.ok) throw 0; return await r.json() }
    catch { const end = Math.floor(Date.now() / 1000); const j = await lt(`/candles?market_id=${m.id}&resolution=${iv}&start_timestamp=${end - IVS[iv] * 200}&end_timestamp=${end}&count_back=200`); return (j.c || []).map(x => ({ t: x.t, o: +x.o, h: +x.h, l: +x.l, c: +x.c, v: +x.V })) }
  }

  // Meme coins trading on Robinhood Chain right now (spot), keyed by ticker.
  async function rhMemes() {
    const paths = ['/networks/robinhood/trending_pools?' + INC + '&page=1', '/networks/robinhood/trending_pools?' + INC + '&page=2', '/networks/robinhood/pools?' + INC + '&page=1&sort=h24_volume_usd_desc', '/networks/robinhood/pools?' + INC + '&page=2&sort=h24_volume_usd_desc'];
    const all = []; for (const p of paths) { try { all.push(...pools(await gt(p, 60000))) } catch {} }
    const by = {}; uniq(all).forEach(x => { if (/robinhood token/i.test(x.name || '')) return; const k = tkN(x.sym); if (!k) return; if (!by[k] || x.liq > by[k].liq) by[k] = x });
    return by;
  }
  async function pinnedSpot(addr) {
    try { const L = pools(await gt(`/networks/robinhood/tokens/${addr}/pools?${INC}&page=1`, 60000)).filter(x => x.addr === addr).sort((a, b) => b.liq - a.liq); return L[0] || null } catch { return null }
  }

  async function load(force) {
    if (P.loading) return P.loading; if (!force && P.mk.length && Date.now() - P.at < 20000) return P.mk;
    P.loading = (async () => {
      const [M, by] = await Promise.all([markets(), rhMemes()]);
      const pins = (CFG.perps || []).filter(x => x && x.coin);
      const out = [];
      for (const m of M) {
        const pin = pins.find(x => x.coin === m.coin);
        let spot = null, mult = 1, how = '';
        if (pin) { spot = P.spot[pin.coin] || (ADDR.test(pin.token || '') ? await pinnedSpot(pin.token.toLowerCase()) : null); if (spot) P.spot[pin.coin] = spot; mult = pin.mult || (/^1000[A-Z]/.test(m.coin) ? 1000 : 1); how = 'pinned' }
        else {
          const raw = m.coin.replace(/^1000(?=[A-Z])/, ''); mult = raw !== m.coin ? 1000 : 1;
          const s = by[tkN(raw)]; if (!s || !s.p || !m.mark) continue;
          const ratio = (m.mark / mult) / s.p; if (ratio < 0.75 || ratio > 1.33 || s.liq < 25000) continue; // same ticker, different coin
          spot = s; how = 'price-matched';
        }
        if (!pin && !spot) continue;
        out.push(Object.assign({}, m, { spot, mult, how, basis: spot && spot.p ? ((m.mark / mult) / spot.p - 1) * 100 : null }));
      }
      out.sort((a, b) => (b.how === 'pinned') - (a.how === 'pinned') || b.vol - a.vol);
      P.mk = out; P.at = Date.now(); return out;
    })().finally(() => { P.loading = null });
    return P.loading;
  }

  const fund = f => f == null ? '—' : (f * 100).toFixed(4) + '%';
  const apr = f => f == null ? '—' : (f * 3 * 365 * 100).toFixed(1) + '%';
  function spark(m) {
    const b = P.spark[m.coin]; if (!b || b.length < 2) return '<svg class="spk" viewBox="0 0 100 32"></svg>';
    let lo = Infinity, hi = -Infinity; b.forEach(x => { lo = Math.min(lo, x.c); hi = Math.max(hi, x.c) }); const r = hi - lo || 1;
    const pts = b.map((x, i) => `${(i / (b.length - 1) * 100).toFixed(1)},${(30 - (x.c - lo) / r * 28).toFixed(1)}`).join(' '), up = b[b.length - 1].c >= b[0].c, c = up ? '#22C99A' : '#F6465D';
    return `<svg class="spk" viewBox="0 0 100 32" preserveAspectRatio="none"><defs><linearGradient id="sg${m.id}" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="${c}" stop-opacity=".35"/><stop offset="1" stop-color="${c}" stop-opacity="0"/></linearGradient></defs><polygon points="0,32 ${pts} 100,32" fill="url(#sg${m.id})"/><polyline points="${pts}" fill="none" stroke="${c}" stroke-width="1.6" vector-effect="non-scaling-stroke"/></svg>`;
  }
  async function sparks() { for (const m of P.mk) { if (P.spark[m.coin] && Date.now() - P.spark[m.coin].at < 120e3) continue; try { const b = await candles(m, '1h'); P.spark[m.coin] = b.slice(-48); P.spark[m.coin].at = Date.now() } catch {} } listR() }
  function listR() {
    const L = P.mk; $('ppN').textContent = L.length ? L.length + (L.length === 1 ? ' market' : ' markets') : '';
    const tot = L.reduce((a, m) => a + (m.oiUsd || 0), 0), vol = L.reduce((a, m) => a + (m.vol || 0), 0);
    if ($('ppK')) $('ppK').innerHTML = `<span class="hk"><b>${L.length}</b>meme markets</span><span class="hk"><b>${cmp(tot)}</b>open interest</span><span class="hk"><b>${cmp(vol)}</b>24h volume</span><span class="hk"><b>USDG</b>margin on Robinhood Chain</span>`;
    if (!L.length) { $('ppL').innerHTML = '<div class="emp">No Robinhood Chain meme has a perp market on Lighter right now. Pinned markets in config.js always show here.</div>'; return }
    $('ppL').innerHTML = L.map(m => {
      const s = m.spot || {};
      return `<button class="pcd ${P.sel && P.sel.coin === m.coin ? 'on' : ''}" data-c="${esc(m.coin)}"><span class="pct">${ic(s.sym || m.coin, s.img, s.addr)}<span><b>${esc(m.coin)}<em>-PERP</em></b><small>${m.maxLev}x · ${m.how === 'pinned' ? 'Pinned' : 'Matched to spot'}</small></span><span class="pch2 ${cls(m.chg || 0)}">${pct(m.chg)}</span></span>
        <span class="ppx n">${px(m.mark)}</span>${spark(m)}
        <span class="pst"><span><i>Funding 8h</i><b class="n ${(m.funding || 0) >= 0 ? 'up' : 'dn'}">${fund(m.funding)}</b></span><span><i>Open interest</i><b class="n">${cmp(m.oiUsd)}</b></span><span><i>Basis</i><b class="n ${m.basis == null ? 'mu' : Math.abs(m.basis) > 2 ? 'wn' : ''}">${m.basis == null ? '—' : pct(m.basis)}</b></span></span></button>`;
    }).join('');
  }

  function liq(m, side, lev) {
    const s = side === 'long' ? 1 : -1, l = m.mmr || 1 / (2 * m.maxLev), p = m.mark;
    return p - s * p * (1 / lev - l) / (1 - l * s);
  }
  function calcR() {
    const m = P.sel; if (!m) return; const lev = Math.min(P.lev, m.maxLev), N = P.size, margin = N / lev, lp = liq(m, P.side, lev), dist = Math.abs(lp / m.mark - 1) * 100;
    const fDay = N * (m.funding || 0) * 3 * (P.side === 'long' ? 1 : -1);
    $('ppC').innerHTML = `<div><span>Entry (mark)</span><b>${px(m.mark)}</b></div><div><span>Margin you post</span><b>${'$' + num(margin)}</b></div><div><span>Estimated liquidation</span><b class="dn">${px(lp)}</b></div><div><span>Distance to liquidation</span><b>${dist.toFixed(1)}%</b></div><div><span>Funding per day at this rate</span><b class="${fDay > 0 ? 'dn' : 'up'}">${fDay > 0 ? 'you pay ' : 'you earn '}$${num(Math.abs(fDay))}</b></div>`;
  }
  function detailR() {
    const m = P.sel, s = m.spot || {};
    $('ppD').innerHTML = `<div class="card th"><div class="tid">${ic(s.sym || m.coin, s.img, s.addr)}<div style="min-width:0"><b>${esc(m.coin)}-PERP</b><small>${esc(s.name || m.coin)} · Lighter on Robinhood Chain · ${m.how === 'pinned' ? 'pinned in config' : 'ticker and price match Robinhood Chain spot'}</small>${s.addr ? `<div class="ca">${shortA(s.addr)} <a href="/trade/${s.addr}">Spot on Corvel</a><a href="${EXP}/token/${s.addr}" target="_blank" rel="noopener">Explorer</a></div>` : ''}</div></div>
      <div class="kv big"><span>Mark</span><b>${px(m.mark)}</b></div><div class="kv"><span>24h</span><b class="${cls(m.chg || 0)}">${pct(m.chg)}</b></div><div class="kv"><span>Oracle</span><b>${px(m.oracle)}</b></div><div class="kv"><span>Robinhood spot</span><b>${s.p ? px(s.p * m.mult) : '—'}</b></div><div class="kv"><span>Funding 8h / APR</span><b class="${m.funding >= 0 ? 'up' : 'dn'}">${fund(m.funding)} · ${apr(m.funding)}</b></div><div class="kv"><span>Open interest</span><b>${cmp(m.oiUsd)}</b></div><div class="kv"><span>Max leverage</span><b>${m.maxLev}x</b></div></div>
     <div class="pgrid"><div class="card pch"><div class="tbar" id="ppT">${tfs.map(t => `<button data-tf="${t}" aria-pressed="${t === P.tf}">${t === '1d' ? '1D' : t}</button>`).join('')}<span class="sp"></span><span class="leg">${m.mult > 1 ? 'Price per 1,000 tokens' : 'Perp candles'}</span></div><div class="tcv"><canvas id="ppV"></canvas></div></div>
      <div class="card pfm"><div class="side"><button class="b" data-ps="long" aria-pressed="${P.side === 'long'}">Long</button><button class="s" data-ps="short" aria-pressed="${P.side === 'short'}">Short</button></div><div class="frm">
       <div class="fl"><span>Position size</span><span class="n">USD</span></div><div class="amt"><input id="ppS" inputmode="decimal" value="${P.size}"><span>USD</span></div>
       <div class="fl"><span>Leverage</span><b class="n" id="ppLv">${Math.min(P.lev, m.maxLev)}x</b></div><input type="range" class="rng" id="ppR" min="1" max="${m.maxLev}" step="1" value="${Math.min(P.lev, m.maxLev)}">
       <div class="qt" id="ppC"></div>
       <button class="go ${P.side === 'short' ? 's' : ''}" id="ppGo"></button><a class="lnk" style="font-size:12px;text-align:center" href="${UI}${encodeURIComponent(m.coin)}" target="_blank" rel="noopener">Or open ${esc(m.coin)} on Lighter ↗</a>
       <p class="fine2">Liquidation shown is an isolated-margin estimate. Orders here use cross margin on Lighter; your real liquidation price appears in the account panel above once the position is open. Leverage can wipe out your margin in minutes on a meme coin; the venue's own numbers are final.</p></div></div></div>`;
    $('ppT').onclick = e => { const b = e.target.closest('[data-tf]'); if (!b) return; P.tf = b.dataset.tf; [...$('ppT').querySelectorAll('[data-tf]')].forEach(x => x.setAttribute('aria-pressed', x === b)); bars() };
    $('ppD').querySelector('.side').onclick = e => { const b = e.target.closest('[data-ps]'); if (!b) return; P.side = b.dataset.ps; detailR() };
    $('ppS').oninput = () => { P.size = Math.max(0, +$('ppS').value || 0); calcR(); goUI() };
    $('ppR').oninput = () => { P.lev = +$('ppR').value; $('ppLv').textContent = P.lev + 'x'; calcR(); goUI() };
    $('ppGo').onclick = () => { if (!wallet) return connect(); if (window.LX) LX.open(P.sel, P.side, P.size, Math.min(P.lev, P.sel.maxLev)) };
    goUI(); calcR(); bars(true);
  }
  function goUI() { const b = $('ppGo'), m = P.sel; if (!b || !m) return; const st = window.LX ? LX.state() : {}; b.disabled = !!st.busy; b.textContent = !st.wallet ? 'Connect wallet' : st.acct == null ? 'Deposit USDG to start (above)' : !st.ready ? 'Enable trading · one signature' : `${P.side === 'long' ? 'Long' : 'Short'} ${m.coin} · $${num(P.size)} at ${Math.min(P.lev, m.maxLev)}x`; if (st.wallet && st.acct == null) b.disabled = true }
  async function bars(keep) {
    const m = P.sel, tf = P.tf; if (!keep) P.bars = []; drawCandles($('ppV'), P.bars, { empty: 'Loading candles…', day: tf === '1d' || tf === '4h' });
    try { const b = await candles(m, tf); if (m !== P.sel || tf !== P.tf) return; P.bars = b; drawCandles($('ppV'), b, { day: tf === '1d' || tf === '4h' }) } catch (e) { drawCandles($('ppV'), [], { empty: 'Candles unavailable right now.' }) }
  }
  function open(coin) {
    const m = P.mk.find(x => x.coin === coin); if (!m) { $('ppD').innerHTML = ''; P.sel = null; return }
    const same = P.sel && P.sel.coin === coin; P.sel = m; listR(); if (!same || !$('ppV')) detailR(); else { calcR(); bars(true) }
    document.title = `${m.coin}-PERP ${px(m.mark)} · Corvel`;
  }
  let wired = false;
  async function route(arg) {
    if (window.LX) LX.start();
    if (!wired) { wired = true; $('ppL').onclick = e => { const r = e.target.closest('[data-c]'); if (r) { P.jump = true; nav('/perps/' + r.dataset.c) } }; setInterval(() => { if (VIEW === 'perps' && !document.hidden) load(true).then(() => { listR(); if (P.sel) open(P.sel.coin) }).catch(() => {}) }, 20000); addEventListener('resize', () => { if (VIEW === 'perps' && P.sel && $('ppV')) drawCandles($('ppV'), P.bars, { day: P.tf === '1d' || P.tf === '4h' }) }) }
    if (!P.mk.length) $('ppL').innerHTML = '<div class="emp">Matching Lighter markets with Robinhood Chain memes…</div>';
    try { await load(); listR(); sparks(); const c = (arg && P.mk.find(x => x.coin.toUpperCase() === String(arg).toUpperCase()) || {}).coin || (P.sel && P.sel.coin) || (P.mk[0] && P.mk[0].coin); if (c) open(c); if (P.jump && arg) { P.jump = false; requestAnimationFrame(() => { const d = $('ppD'), y = d.getBoundingClientRect().top + scrollY - 70; scrollTo({ top: y, behavior: 'smooth' }) }) } }
    catch (e) { $('ppL').innerHTML = `<div class="emp">${esc(e.message || 'Perp data is unavailable right now.')}</div>` }
  }
  function prefill(o) { if (o.side) P.side = o.side; if (o.size > 0) P.size = Math.round(o.size * 100) / 100; if (o.lev > 0) P.lev = Math.round(o.lev); if (P.sel) { detailR(); setTimeout(() => $('ppD').scrollIntoView({ behavior: 'smooth', block: 'start' }), 80) } }
  const find = sym => { const t = String(sym || '').toUpperCase().replace(/[^A-Z0-9]/g, ''); return P.mk.find(m => m.coin.toUpperCase() === t || m.coin.toUpperCase() === '1000' + t || (m.spot && tkN(m.spot.sym) === t)) };
  return { route, load, count: () => P.mk.length, market: id => P.mk.find(x => x.id === id), goUI, prefill, find };
})();
