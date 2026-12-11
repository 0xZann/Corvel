/* Corvel Perps: leverage markets for Robinhood Chain meme coins.
   Market data comes from Hyperliquid's public API. A market is listed only when it is
   pinned in config.js or when its ticker AND its price both match a meme coin trading on
   Robinhood Chain, so a same-name coin from another chain does not slip in.
   Corvel does not place perp orders: "Trade" opens the venue. */
'use strict';
window.PERPS = (() => {
  const HL = 'https://api.hyperliquid.xyz/info';
  const P = { mk: [], at: 0, sel: null, tf: '15m', bars: [], side: 'long', lev: 2, size: 100, loading: null, spot: {} };
  const tfs = ['5m', '15m', '1h', '4h', '1d'];

  async function hl(body) { const r = await fetch(HL, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }); if (!r.ok) throw new Error('Hyperliquid ' + r.status); return r.json() }
  async function markets() {
    try { const r = await fetch('/api/perps?type=markets'); if (!r.ok) throw 0; return (await r.json()).markets }
    catch {
      const [meta, ctx] = await hl({ type: 'metaAndAssetCtxs' });
      return (meta.universe || []).map((u, i) => { const c = ctx[i] || {}; return { coin: u.name, maxLev: u.maxLeverage, isolated: !!u.onlyIsolated, delisted: !!u.isDelisted, mark: +c.markPx, oracle: +c.oraclePx, prev: +c.prevDayPx, funding: +c.funding, oi: +c.openInterest, vol: +c.dayNtlVlm } }).filter(x => !x.delisted);
    }
  }
  async function candles(coin, iv) {
    try { const r = await fetch(`/api/perps?type=candles&coin=${encodeURIComponent(coin)}&interval=${iv}`); if (!r.ok) throw 0; return await r.json() }
    catch { const ms = { '5m': 3e5, '15m': 9e5, '1h': 36e5, '4h': 144e5, '1d': 864e5 }[iv]; const c = await hl({ type: 'candleSnapshot', req: { coin, interval: iv, startTime: Date.now() - ms * 200, endTime: Date.now() } }); return c.map(x => ({ t: x.t, o: +x.o, h: +x.h, l: +x.l, c: +x.c, v: +x.v })) }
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
        if (pin) { spot = P.spot[pin.coin] || (ADDR.test(pin.token || '') ? await pinnedSpot(pin.token.toLowerCase()) : null); if (spot) P.spot[pin.coin] = spot; mult = pin.mult || (/^k[A-Z]/.test(m.coin) ? 1000 : 1); how = 'pinned' }
        else {
          const raw = /^k[A-Z0-9]/.test(m.coin) ? m.coin.slice(1) : m.coin; mult = raw !== m.coin ? 1000 : 1;
          const s = by[tkN(raw)]; if (!s || !s.p || !m.mark) continue;
          const ratio = (m.mark / mult) / s.p; if (ratio < 0.75 || ratio > 1.33 || s.liq < 25000) continue; // same ticker, different coin
          spot = s; how = 'price-matched';
        }
        if (!pin && !spot) continue;
        out.push(Object.assign({}, m, { spot, mult, how, chg: m.prev ? (m.mark / m.prev - 1) * 100 : null, oiUsd: m.oi * m.mark, basis: spot && spot.p ? ((m.mark / mult) / spot.p - 1) * 100 : null }));
      }
      out.sort((a, b) => (b.how === 'pinned') - (a.how === 'pinned') || b.vol - a.vol);
      P.mk = out; P.at = Date.now(); return out;
    })().finally(() => { P.loading = null });
    return P.loading;
  }

  const fund = f => (f * 100).toFixed(4) + '%';
  const apr = f => (f * 24 * 365 * 100).toFixed(1) + '%';
  function listR() {
    const L = P.mk; $('ppN').textContent = L.length ? L.length + (L.length === 1 ? ' market' : ' markets') : '';
    if (!L.length) { $('ppL').innerHTML = '<div class="emp">No Robinhood Chain meme has a perp market right now. Pinned markets in config.js always show here.</div>'; return }
    $('ppL').innerHTML = '<table><thead><tr><th>Market</th><th>Mark</th><th>24h</th><th>Funding 1h</th><th>Open interest</th><th>24h volume</th><th>Spot basis</th><th></th></tr></thead><tbody>' + L.map(m => {
      const s = m.spot || {};
      return `<tr data-c="${esc(m.coin)}" ${P.sel && P.sel.coin === m.coin ? 'aria-current="true"' : ''}><td><span class="nm">${ic(s.sym || m.coin, s.img)}<span><b>${esc(m.coin)}-PERP</b> <span class="pill ${m.how === 'pinned' ? 'ok' : 'new'}">${m.how === 'pinned' ? 'Pinned' : 'Matched'}</span><small>Up to ${m.maxLev}x${m.isolated ? ' · isolated' : ''}</small></span></span></td><td class="n">${px(m.mark)}</td><td class="n ${cls(m.chg || 0)}">${pct(m.chg)}</td><td class="n ${m.funding >= 0 ? 'up' : 'dn'}">${fund(m.funding)}</td><td class="n">${cmp(m.oiUsd)}</td><td class="n">${cmp(m.vol)}</td><td class="n ${m.basis == null ? 'mu' : Math.abs(m.basis) > 2 ? 'wn' : ''}">${m.basis == null ? '—' : pct(m.basis)}</td><td><button class="sb">Open</button></td></tr>`;
    }).join('') + '</tbody></table>';
  }

  function liq(m, side, lev) {
    const s = side === 'long' ? 1 : -1, l = 1 / (2 * m.maxLev), p = m.mark;
    return p - s * p * (1 / lev - l) / (1 - l * s);
  }
  function calcR() {
    const m = P.sel; if (!m) return; const lev = Math.min(P.lev, m.maxLev), N = P.size, margin = N / lev, lp = liq(m, P.side, lev), dist = Math.abs(lp / m.mark - 1) * 100;
    const fDay = N * m.funding * 24 * (P.side === 'long' ? 1 : -1);
    $('ppC').innerHTML = `<div><span>Entry (mark)</span><b>${px(m.mark)}</b></div><div><span>Margin you post</span><b>${'$' + num(margin)}</b></div><div><span>Estimated liquidation</span><b class="dn">${px(lp)}</b></div><div><span>Distance to liquidation</span><b>${dist.toFixed(1)}%</b></div><div><span>Funding per day at this rate</span><b class="${fDay > 0 ? 'dn' : 'up'}">${fDay > 0 ? 'you pay ' : 'you earn '}$${num(Math.abs(fDay))}</b></div>`;
  }
  function detailR() {
    const m = P.sel, s = m.spot || {};
    $('ppD').innerHTML = `<div class="card th"><div class="tid">${ic(s.sym || m.coin, s.img)}<div style="min-width:0"><b>${esc(m.coin)}-PERP</b><small>${esc(s.name || m.coin)} · Hyperliquid · ${m.how === 'pinned' ? 'pinned in config' : 'ticker and price match Robinhood Chain spot'}</small>${s.addr ? `<div class="ca">${shortA(s.addr)} <a href="/trade/${s.addr}">Spot on Corvel</a><a href="${EXP}/token/${s.addr}" target="_blank" rel="noopener">Explorer</a></div>` : ''}</div></div>
      <div class="kv big"><span>Mark</span><b>${px(m.mark)}</b></div><div class="kv"><span>24h</span><b class="${cls(m.chg || 0)}">${pct(m.chg)}</b></div><div class="kv"><span>Oracle</span><b>${px(m.oracle)}</b></div><div class="kv"><span>Robinhood spot</span><b>${s.p ? px(s.p * m.mult) : '—'}</b></div><div class="kv"><span>Funding 1h / APR</span><b class="${m.funding >= 0 ? 'up' : 'dn'}">${fund(m.funding)} · ${apr(m.funding)}</b></div><div class="kv"><span>Open interest</span><b>${cmp(m.oiUsd)}</b></div><div class="kv"><span>Max leverage</span><b>${m.maxLev}x</b></div></div>
     <div class="pgrid"><div class="card pch"><div class="tbar" id="ppT">${tfs.map(t => `<button data-tf="${t}" aria-pressed="${t === P.tf}">${t === '1d' ? '1D' : t}</button>`).join('')}<span class="sp"></span><span class="leg">${m.mult > 1 ? 'Price per 1,000 tokens' : 'Perp candles'}</span></div><div class="tcv"><canvas id="ppV"></canvas></div></div>
      <div class="card pfm"><div class="side"><button class="b" data-ps="long" aria-pressed="${P.side === 'long'}">Long</button><button class="s" data-ps="short" aria-pressed="${P.side === 'short'}">Short</button></div><div class="frm">
       <div class="fl"><span>Position size</span><span class="n">USD</span></div><div class="amt"><input id="ppS" inputmode="decimal" value="${P.size}"><span>USD</span></div>
       <div class="fl"><span>Leverage</span><b class="n" id="ppLv">${Math.min(P.lev, m.maxLev)}x</b></div><input type="range" class="rng" id="ppR" min="1" max="${m.maxLev}" step="1" value="${Math.min(P.lev, m.maxLev)}">
       <div class="qt" id="ppC"></div>
       <a class="go ${P.side === 'short' ? 's' : ''}" id="ppGo" href="https://app.hyperliquid.xyz/trade/${encodeURIComponent(m.coin)}" target="_blank" rel="noopener">${P.side === 'long' ? 'Long' : 'Short'} ${esc(m.coin)} on Hyperliquid ↗</a>
       <p class="fine2">Estimate for isolated margin at today's mark price. Leverage can wipe out your margin in minutes on a meme coin; the venue's own numbers are final.</p></div></div></div>`;
    $('ppT').onclick = e => { const b = e.target.closest('[data-tf]'); if (!b) return; P.tf = b.dataset.tf; [...$('ppT').querySelectorAll('[data-tf]')].forEach(x => x.setAttribute('aria-pressed', x === b)); bars() };
    $('ppD').querySelector('.side').onclick = e => { const b = e.target.closest('[data-ps]'); if (!b) return; P.side = b.dataset.ps; detailR() };
    $('ppS').oninput = () => { P.size = Math.max(0, +$('ppS').value || 0); calcR() };
    $('ppR').oninput = () => { P.lev = +$('ppR').value; $('ppLv').textContent = P.lev + 'x'; calcR() };
    calcR(); bars(true);
  }
  async function bars(keep) {
    const m = P.sel, tf = P.tf; if (!keep) P.bars = []; drawCandles($('ppV'), P.bars, { empty: 'Loading candles…', day: tf === '1d' || tf === '4h' });
    try { const b = await candles(m.coin, tf); if (m !== P.sel || tf !== P.tf) return; P.bars = b; drawCandles($('ppV'), b, { day: tf === '1d' || tf === '4h' }) } catch (e) { drawCandles($('ppV'), [], { empty: 'Candles unavailable right now.' }) }
  }
  function open(coin) {
    const m = P.mk.find(x => x.coin === coin); if (!m) { $('ppD').innerHTML = ''; P.sel = null; return }
    const same = P.sel && P.sel.coin === coin; P.sel = m; listR(); if (!same || !$('ppV')) detailR(); else { calcR(); bars(true) }
    document.title = `${m.coin}-PERP ${px(m.mark)} · Corvel`;
  }
  let wired = false;
  async function route(arg) {
    if (!wired) { wired = true; $('ppL').onclick = e => { const r = e.target.closest('[data-c]'); if (r) nav('/perps/' + r.dataset.c) }; setInterval(() => { if (VIEW === 'perps' && !document.hidden) load(true).then(() => { listR(); if (P.sel) open(P.sel.coin) }).catch(() => {}) }, 20000); addEventListener('resize', () => { if (VIEW === 'perps' && P.sel && $('ppV')) drawCandles($('ppV'), P.bars, { day: P.tf === '1d' || P.tf === '4h' }) }) }
    if (!P.mk.length) $('ppL').innerHTML = '<div class="emp">Matching Hyperliquid markets with Robinhood Chain memes…</div>';
    try { await load(); listR(); const c = arg || (P.sel && P.sel.coin) || (P.mk[0] && P.mk[0].coin); if (c) open(c) }
    catch (e) { $('ppL').innerHTML = `<div class="emp">${esc(e.message || 'Perp data is unavailable right now.')}</div>` }
  }
  return { route, load, count: () => P.mk.length };
})();
