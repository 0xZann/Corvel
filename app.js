/* Corvel: meme coin terminal on Robinhood Chain */
'use strict';
const CFG = Object.assign({ walletConnectProjectId: '', x: '', telegram: '', quickBuy: [0.005, 0.01, 0.05, 0.1], slippageBps: 300, tokenSymbol: '', tokenAddress: '', rpc: '', perps: [] }, window.CORVEL_CONFIG || {});
const $ = id => document.getElementById(id);
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ADDR = /^0x[0-9a-fA-F]{40}$/;
const NATIVE = '0xEeeeeEeeeEeEeeEeEeEeeEEEeeeeEeeeeeeeEEeE';
const CHAIN = { id: 4663, hex: '0x1237', name: 'Robinhood Chain', short: 'Robinhood', gt: 'robinhood', ds: 'robinhood', exp: 'https://robinhoodchain.blockscout.com' };
const EXP = CHAIN.exp;
const WETH = '0x0bd7d308f8e1639fab988df18a8011f41eacad73', USDG = '0x5fc5360d0400a0fd4f2af552add042d716f1d168', ZERO = '0x0000000000000000000000000000000000000000';
const PAY = [
  { sym: 'ETH', img: '/tok/ETH.png', name: 'Ether', addr: NATIVE, dec: 18, q: null, usd: 'eth' },
  { sym: 'USDG', img: '/tok/USDG.png', name: 'Global Dollar', addr: USDG, dec: 6, q: [5, 10, 50, 100], usd: 1 },
  { sym: 'WETH', img: '/tok/WETH.png', name: 'Wrapped Ether', addr: WETH, dec: 18, q: null, usd: 'eth' },
];
const QUOTES = new Set([WETH, USDG, ZERO]);
// Local logos for the base assets; everything else uses the token's own image, then a generated badge.
const LOGO = { [WETH]: '/tok/WETH.png', [USDG]: '/tok/USDG.png', [ZERO]: '/tok/ETH.png', [NATIVE.toLowerCase()]: '/tok/ETH.png' };
const logoOf = (addr, url) => LOGO[String(addr || '').toLowerCase()] || (url && !/missing/.test(url) ? url : '');
const RPC = CFG.rpc || 'https://rpc.mainnet.chain.robinhood.com';
const GT = 'https://api.geckoterminal.com/api/v2';
const ARW = '<svg viewBox="0 0 16 16"><path d="M3 8h10M9 4l4 4-4 4" fill="none" stroke="currentColor" stroke-width="1.6"/></svg>';
const ls = { get(k, d) { try { const v = localStorage.getItem('cv:' + k); return v == null ? d : JSON.parse(v) } catch { return d } }, set(k, v) { try { localStorage.setItem('cv:' + k, JSON.stringify(v)) } catch {} } };

/* ---------- formatting ---------- */
const SUB = '₀₁₂₃₄₅₆₇₈₉';
function px(v) {
  v = +v; if (!isFinite(v) || v <= 0) return '—';
  if (v >= 1000) return '$' + v.toLocaleString('en-US', { maximumFractionDigits: 0 });
  if (v >= 1) return '$' + v.toFixed(v >= 100 ? 2 : 3);
  if (v >= 0.001) return '$' + v.toPrecision(4).replace(/0+$/, '');
  const s = v.toExponential(3), e = -parseInt(s.split('e')[1], 10), d = s.split('e')[0].replace('.', '').replace(/0+$/, '');
  return '$0.0' + String(e - 1).split('').map(x => SUB[x]).join('') + d;
}
function cmp(v) { v = +v; if (!isFinite(v)) return '—'; const a = Math.abs(v); return '$' + (a >= 1e9 ? (v / 1e9).toFixed(2) + 'B' : a >= 1e6 ? (v / 1e6).toFixed(2) + 'M' : a >= 1e3 ? (v / 1e3).toFixed(1) + 'K' : v.toFixed(0)) }
function num(v, d = 4) { v = +v; if (!isFinite(v)) return '—'; const a = Math.abs(v); if (a >= 1e9) return (v / 1e9).toFixed(2) + 'B'; if (a >= 1e6) return (v / 1e6).toFixed(2) + 'M'; if (a >= 1e4) return (v / 1e3).toFixed(1) + 'K'; if (a >= 1) return v.toLocaleString('en-US', { maximumFractionDigits: 2 }); return v ? v.toPrecision(d) : '0' }
const pct = v => (v == null || !isFinite(v)) ? '—' : (v >= 0 ? '+' : '') + (+v).toFixed(Math.abs(v) >= 100 ? 0 : 2) + '%';
const cls = v => v >= 0 ? 'up' : 'dn';
function ago(t) { const s = (Date.now() - new Date(t)) / 1000; if (!isFinite(s)) return '—'; if (s < 60) return Math.max(1, s | 0) + 's'; if (s < 3600) return (s / 60 | 0) + 'm'; if (s < 86400) return (s / 3600 | 0) + 'h'; if (s < 86400 * 60) return (s / 86400 | 0) + 'd'; return (s / 86400 / 30 | 0) + 'mo' }
const shortA = a => a ? a.slice(0, 6) + '…' + a.slice(-4) : '';
window.cvFb = el => { const r = (el.dataset.fb || '').split('|').filter(Boolean); if (!r.length) { const sp = el.parentElement, a = sp && sp.dataset && sp.dataset.ad; el.remove(); if (a && !sp.classList.contains('bt')) dsWant(a, true); return } el.dataset.fb = r.slice(1).join('|'); el.src = r[0] };
// DexScreener as a second logo source for Robinhood Chain tokens (cached in the browser).
const DSL = (() => { try { return JSON.parse(localStorage.getItem('cv:dsl') || '{}') } catch { return {} } })(); const dsQ = new Set(); let dsT = 0;
function dsWant(a, failed) { a = String(a || '').toLowerCase(); if (!/^0x[0-9a-f]{40}$/.test(a)) return; const v = DSL[a]; if (typeof v === 'number' && Date.now() - v < 36e5) return; if (typeof v === 'string' && !failed) return dsApply(a); if (failed && typeof v === 'string') { DSL[a] = Date.now(); return } dsQ.add(a); clearTimeout(dsT); dsT = setTimeout(dsRun, 250) }
async function dsRun() { const L = [...dsQ].slice(0, 30); L.forEach(a => dsQ.delete(a)); if (!L.length) return; try { const r = await fetch('https://api.dexscreener.com/tokens/v1/robinhood/' + L.join(',')); const j = await r.json(); (Array.isArray(j) ? j : []).forEach(p => { const a = String(((p.baseToken || {}).address) || '').toLowerCase(), u = (p.info || {}).imageUrl; if (a && u && L.includes(a)) DSL[a] = u }) } catch {} L.forEach(a => { if (typeof DSL[a] !== 'string') DSL[a] = Date.now() }); try { localStorage.setItem('cv:dsl', JSON.stringify(DSL)) } catch {} L.forEach(dsApply); if (dsQ.size) dsT = setTimeout(dsRun, 300) }
function dsApply(a) { const u = DSL[a]; if (typeof u !== 'string') return; document.querySelectorAll(`.tki[data-ad="${a}"]`).forEach(sp => { if (!sp.querySelector('img')) sp.insertAdjacentHTML('beforeend', `<img src="${esc(u)}" alt="" loading="lazy" onerror="this.remove()">`) }) }
// Brand colours for Robinhood Stock Token tiles; anything not listed gets a stable colour from its ticker.
const BRAND = { NVDA: '#76B900', TSLA: '#CC0000', AAPL: '#1D1D1F', MSFT: '#00A4EF', META: '#0467DF', AMZN: '#FF9900', GOOGL: '#4285F4', GOOG: '#4285F4', SPY: '#00843D', QQQ: '#1F4BD8', ANT: '#D97757', SPCX: '#0A0A0A', HOOD: '#CCFF00', CRM: '#00A1E0', V: '#1A1F71', MA: '#EB001B', JPM: '#1A3C6E', INTC: '#0071C5', AMD: '#1A1A1A', AVGO: '#CC092F', DELL: '#007DB8', CRWD: '#E01F27', WDAY: '#005CB9', PLTR: '#101113', COIN: '#0052FF', MSTR: '#E5512C', NFLX: '#E50914', DIS: '#113CCF', BABA: '#FF6A00', UBER: '#0A0A0A', ABNB: '#FF5A5F', SHOP: '#95BF47', SNOW: '#29B5E8', PYPL: '#003087', ORCL: '#C74634', IBM: '#0F62FE', CSCO: '#049FD9', ADBE: '#FA0F00', QCOM: '#3253DC', TSM: '#C4161C', MU: '#0B3D91', ARM: '#0091BD', SMCI: '#2E7D32', GE: '#3B73B9', KO: '#F40009', PEP: '#004B93', MCD: '#FFC72C', WMT: '#0071CE', COST: '#E31837', NKE: '#111111', SBUX: '#00704A', BA: '#0033A0', F: '#003478', GM: '#0170CE', RIVN: '#F2A900', GME: '#E2231A', AMC: '#E31E24', RBLX: '#1A1A1A', SNAP: '#FFFC00', PINS: '#E60023', SPOT: '#1DB954', CRWV: '#2741E7', IREN: '#00B2A9', MARA: '#0F1E3D', RIOT: '#1B3A6B', HOOD2: '#CCFF00', SOFI: '#00A9CE', AFRM: '#4A4AF4', RDDT: '#FF4500', DASH: '#FF3008', EA: '#FF4747', TEAM: '#0052CC', QBTS: '#008CD3', RGTI: '#1B1D3A', NU: '#820AD1', CBRS: '#F05A28', FUTU: '#0068FF', OPENAI: '#10A37F', SKHY: '#EA002C', GLD: '#FFC72C', SLV: '#A8A9AD', CIEN: '#00A0DF', ON: '#E87722', APLD: '#0057B8', RUN: '#FFB600', GLXY: '#111111', SATS: '#D71920', FICO: '#0B5394', SNDK: '#E30613', LUNR: '#1A1A1A', ASTS: '#1A1A1A', BMNR: '#1A3C6E', CRCL: '#3D6BFF', OKLO: '#1A1A1A', IONQ: '#3D2DC1', XOM: '#ED1B2F', CVX: '#0054A4', BAC: '#E31837', GS: '#6F9FD8', WFC: '#D71E28', C: '#056DAE', T: '#00A8E0', VZ: '#CD040B', LLY: '#D52B1E', UNH: '#002677', PFE: '#0093D0', MRNA: '#E31837', HD: '#F96302', LOW: '#004990', TGT: '#CC0000', ROKU: '#6F1AB1', ZM: '#2D8CFF', NET: '#F38020', DDOG: '#632CA6', MDB: '#00684A', ACHR: '#1A1A1A', JOBY: '#0B1F3A', TTWO: '#1A1A1A', MTSI: '#E30613', MXL: '#C8102E', TSEM: '#0066B3', VICR: '#E4002B', WULF: '#F7931A', CLSK: '#16A34A', USAR: '#1A3C6E', BE: '#6CB33E', SOXL: '#00A3E0', P: '#7C3AED' };
const brandOf = t => { t = String(t || '').toUpperCase().replace(/[^A-Z0-9]/g, ''); return BRAND[t] || `hsl(${hueOf(t)} 55% 38%)` };
const isLight = c => { const m = /^#([0-9a-f]{6})$/i.exec(c); if (!m) return false; const n = parseInt(m[1], 16), r = n >> 16, g = n >> 8 & 255, b = n & 255; return 0.299 * r + 0.587 * g + 0.114 * b > 170 };
const imgTag = (src, cls) => { const L = (Array.isArray(src) ? src : [src]).filter(Boolean); return L.length ? `<img${cls ? ` class="${cls}"` : ''} src="${esc(L[0])}" data-fb="${esc(L.slice(1).join('|'))}" alt="" loading="lazy" onerror="cvFb(this)">` : '' };
// Company logos for Robinhood Stock Tokens: ticker logo first, the company site icon for private names, Robinhood's token icon last.
const PRIVD = { ANT: 'anthropic.com', SPCX: 'spacex.com', OPENAI: 'openai.com', CBRS: 'cerebras.ai', XAI: 'x.ai', SHEIN: 'shein.com', STRIPE: 'stripe.com', DBX: 'databricks.com' };
// Company logo by ISIN (exact company, square, brand colours); private companies also try their site icon. Never Robinhood's generic token icon.
const stockLogos = (ticker, _rh, isin) => { const t = String(ticker || '').toUpperCase().replace(/[^A-Z0-9]/g, ''), L = []; if (/^[A-Z]{2}[A-Z0-9]{9}\d$/.test(isin || '')) L.push(`https://assets.parqet.com/logos/isin/${isin}?format=png&size=128`); if (PRIVD[t]) L.push(`https://www.google.com/s2/favicons?domain=${PRIVD[t]}&sz=256`); return L };
let stSwT = 0; function stSweep() { clearTimeout(stSwT); stSwT = setTimeout(async () => { await stkList(); document.querySelectorAll('.tki.bt[data-ad]').forEach(sp => { if (sp.querySelector('img')) return; const x = stockByAddr(sp.dataset.ad); if (x) sp.insertAdjacentHTML('beforeend', imgTag(stockLogos(x.s, null, x.isin))) }) }, 120) }
const stockByAddr = a => (typeof STK !== 'undefined' ? STK : []).find(x => x.addr.toLowerCase() === String(a || '').toLowerCase());
function hueOf(s) { let h = 0; for (const c of String(s || '?')) h = (h * 31 + c.charCodeAt(0)) % 360; return h }
const ic = (sym, img, addr, bc) => { const a = String(addr || '').toLowerCase(), has = Array.isArray(img) ? img.length : !!img; let im = img; if (bc) { if (!has && a) setTimeout(stSweep, 0) } else if (!has && typeof DSL[a] === 'string') im = DSL[a]; else if (!has && a) setTimeout(() => dsWant(a), 0);
  return `<span class="tki${bc ? ' bt' : ''}" style="--h:${hueOf(sym)}${bc ? ';--bc:' + bc : ''}"${a ? ` data-ad="${a}"` : ''}>${esc(String(sym || '?').replace(/^\$/, '').slice(0, 3).toUpperCase())}${imgTag(im)}</span>` };
function toast(t, m, k) { const d = document.createElement('div'); d.className = 'toast ' + (k || ''); d.innerHTML = `<b>${esc(t)}</b><span>${m || ''}</span>`; $('toasts').appendChild(d); setTimeout(() => d.remove(), 6500) }
const sleep = ms => new Promise(r => setTimeout(r, ms));

/* ---------- GeckoTerminal (rate-limited, cached) ---------- */
const gtCache = new Map(); let gtLast = 0, gtChain = Promise.resolve(), gtDirectOff = 0;
function gt(path, ttl = 10000) {
  const hit = gtCache.get(path); if (hit && Date.now() - hit.t < ttl) return Promise.resolve(hit.v);
  const run = async () => {
    const wait = gtLast + 450 - Date.now(); if (wait > 0) await sleep(wait); gtLast = Date.now();
    const viaProxy = () => fetch('/api/gt?p=' + encodeURIComponent(path));
    for (let i = 0; i < 3; i++) {
      let r = null;
      if (Date.now() > gtDirectOff) { try { r = await fetch(GT + path, { headers: { accept: 'application/json;version=20230302' } }) } catch { r = null } }
      if (!r || r.status === 429 || r.status >= 500) { if (r === null || r.status === 429) gtDirectOff = Date.now() + 60000; try { r = await viaProxy() } catch { r = null } }
      if (!r || r.status === 429 || r.status >= 500) { await sleep(1200 * (i + 1)); continue }
      if (!r.ok) throw new Error('Market data error (' + r.status + ')');
      const v = await r.json(); gtCache.set(path, { t: Date.now(), v }); return v;
    }
    if (hit) return hit.v;
    throw new Error('Market data is slow right now. Tap to retry.');
  };
  const p = gtChain.then(run, run); gtChain = p.catch(() => {}); return p;
}
const INC = 'include=base_token,quote_token';
function pools(r) {
  const inc = {}; (r.included || []).forEach(x => inc[x.id] = x.attributes || {});
  const out = [];
  (r.data || []).forEach(p => {
    const a = p.attributes || {}, rel = p.relationships || {};
    const bId = rel.base_token && rel.base_token.data && rel.base_token.data.id, qId = rel.quote_token && rel.quote_token.data && rel.quote_token.data.id;
    const b = inc[bId] || {}, q = inc[qId] || {};
    const bAddr = (b.address || String(bId || '').replace(/^robinhood_/, '')).toLowerCase(), qAddr = (q.address || String(qId || '').replace(/^robinhood_/, '')).toLowerCase();
    let flip = QUOTES.has(bAddr) && !QUOTES.has(qAddr);
    const t = flip ? q : b, addr = flip ? qAddr : bAddr;
    if (!ADDR.test(addr) || QUOTES.has(addr)) return;
    const ch = a.price_change_percentage || {}, tx = (a.transactions || {}).h24 || {};
    out.push({
      pool: a.address, addr, sym: t.symbol || '?', name: t.name || '', img: /robinhood token/i.test(t.name || '') ? stockLogos(t.symbol, null, (stockByAddr(addr) || {}).isin) : logoOf(addr, t.image_url), bc: /robinhood token/i.test(t.name || '') ? brandOf(t.symbol) : '', dec: t.decimals,
      p: +(flip ? a.quote_token_price_usd : a.base_token_price_usd) || 0, mc: +a.market_cap_usd || +a.fdv_usd || 0, fdv: +a.fdv_usd || 0, liq: +a.reserve_in_usd || 0,
      vol: +((a.volume_usd || {}).h24) || 0, c5: flip ? null : +ch.m5, c1: flip ? null : +ch.h1, c24: flip ? null : +ch.h24, buys: tx.buys || 0, sells: tx.sells || 0,
      created: a.pool_created_at, dex: ((rel.dex || {}).data || {}).id || '', pair: a.name || ''
    });
  });
  return out;
}
const uniq = L => { const m = new Map(); L.forEach(x => { const o = m.get(x.addr); if (!o || x.liq > o.liq) m.set(x.addr, x) }); return [...m.values()] };

/* ---------- RPC + wallet ---------- */
const RPCS = [...new Set([RPC, 'https://rpc.mainnet.chain.robinhood.com'])]; let rpcI = 0, rpcViaApi = false;
async function rpc(method, params) {
  let err;
  for (let k = 0; k < RPCS.length; k++) {
    const url = RPCS[(rpcI + k) % RPCS.length];
    try {
      const body = JSON.stringify({ jsonrpc: '2.0', id: 1, method, params });
      let r; try { if (rpcViaApi) throw 0; r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body }) } catch { rpcViaApi = true; r = await fetch('/api/rpc', { method: 'POST', headers: { 'content-type': 'application/json' }, body }) }
      if (r.status === 429 || r.status >= 500) throw new Error('rpc ' + r.status);
      const j = await r.json(); if (j.error) { if (/rate|limit|busy/i.test(j.error.message || '')) throw new Error(j.error.message); throw Object.assign(new Error(j.error.message), { fatal: 1 }) }
      rpcI = (rpcI + k) % RPCS.length; return j.result;
    } catch (e) { if (e.fatal) throw e; err = e }
  }
  throw err || new Error('Robinhood Chain RPC unreachable');
}
const pad32 = h => String(h).replace(/^0x/, '').toLowerCase().padStart(64, '0');
async function erc20Bal(token, who) { const r = await rpc('eth_call', [{ to: token, data: '0x70a08231' + pad32(who) }, 'latest']); return BigInt(r && r !== '0x' ? r : 0) }
async function ethBal(who) { return BigInt(await rpc('eth_getBalance', [who, 'latest'])) }
async function decimalsOf(token) { try { const r = await rpc('eth_call', [{ to: token, data: '0x313ce567' }, 'latest']); return parseInt(r, 16) } catch { return 18 } }
function toUnits(s, d) { s = String(s).trim(); if (!/^\d*\.?\d*$/.test(s) || !s || s === '.') return 0n; const [i, f = ''] = s.split('.'); return BigInt(i || '0') * 10n ** BigInt(d) + BigInt((f + '0'.repeat(d)).slice(0, d) || '0') }
function fromUnits(v, d) { v = BigInt(v); const neg = v < 0n; if (neg) v = -v; const b = 10n ** BigInt(d), i = v / b, f = (v % b).toString().padStart(d, '0').slice(0, 8).replace(/0+$/, ''); return (neg ? '-' : '') + i + (f ? '.' + f : '') }

let wallet = null, wProv = null, AK = null, akLoading = null;
const WP = []; addEventListener('eip6963:announceProvider', e => { const d = e.detail; if (d && d.info && !WP.some(x => x.info.uuid === d.info.uuid)) WP.push(d) }); try { dispatchEvent(new Event('eip6963:requestProvider')) } catch {}
const isMobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
const walletList = () => { const L = [...WP]; if (!L.length && window.ethereum) L.push({ info: { uuid: 'inj', name: window.ethereum.isCoinbaseWallet ? 'Coinbase Wallet' : window.ethereum.isRabby ? 'Rabby' : window.ethereum.isMetaMask ? 'MetaMask' : 'Browser wallet', icon: '' }, provider: window.ethereum }); return L };
function provider() { if (AK && AK.getWalletProvider) { try { const p = AK.getWalletProvider(); if (p) return p } catch {} } return wProv || window.ethereum || null }
function wUI() {
  ['wb', 'wb2'].forEach(id => { const b = $(id); if (!b) return; b.classList.toggle('on', !!wallet); b.innerHTML = wallet ? '<i></i>' + shortA(wallet) : 'Connect wallet' });
  balRefresh(); if (VIEW === 'portfolio') pfLoad(); if (VIEW === 'quantum' && window.PQ) PQ.page(); if (VIEW === 'perps' && window.LX) LX.start();
}
async function useProvider(pv, name) {
  try {
    const a = await pv.request({ method: 'eth_requestAccounts' }); if (!a || !a.length) throw 0;
    wProv = pv; wallet = a[0]; $('wm').hidden = true; toast('Wallet connected', esc((name ? name + ' · ' : '') + shortA(wallet)), 'g');
    if (pv.on && !pv._cv) { pv._cv = 1; pv.on('accountsChanged', x => { if (pv === wProv) { wallet = x && x[0] || null; wUI() } }) }
    ls.set('lastW', name || ''); wUI();
  } catch { toast('Connection cancelled', 'You can try again any time.') }
}
function deepLinks() { const url = location.href.split('#')[0], host = url.replace(/^https?:\/\//, ''), e = encodeURIComponent(url); return [['Coinbase Wallet', 'https://go.cb-w.com/dapp?cb_url=' + e], ['MetaMask', 'https://metamask.app.link/dapp/' + host], ['Rabby', 'https://rabby.io/'], ['Trust Wallet', 'https://link.trustwallet.com/open_url?coin_id=60&url=' + e], ['OKX Wallet', 'https://www.okx.com/download?deeplink=' + encodeURIComponent('okx://wallet/dapp/url?dappUrl=' + e)]] }
function openWM() {
  closeMenu(); const L = walletList(), b = $('wmB');
  if (L.length) b.innerHTML = '<p>Choose a wallet</p>' + L.map((w, i) => `<button class="wo" data-wi="${i}">${w.info.icon ? `<img src="${esc(w.info.icon)}" alt="">` : '<i></i>'}<span>${esc(w.info.name)}</span><small>Detected</small></button>`).join('');
  else b.innerHTML = `<p>${isMobile ? 'Open Corvel inside your wallet app to connect.' : 'No wallet found in this browser. Install one, then reload.'}</p>` + (isMobile ? deepLinks() : [['Coinbase Wallet', 'https://www.coinbase.com/wallet/downloads'], ['MetaMask', 'https://metamask.io/download/'], ['Rabby', 'https://rabby.io/']]).map(([n, u]) => `<a class="wo" href="${esc(u)}" target="_blank" rel="noopener"><i></i><span>${esc(n)}</span><small>Open</small></a>`).join('');
  $('wm').hidden = false;
}
async function wcLoad() {
  const V = CFG.appkitVersion || '1.7.3';
  const M = await import('https://cdn.jsdelivr.net/npm/@reown/appkit-cdn@' + V + '/dist/appkit.js');
  const N = M.networks || M; const RH = N.robinhood || { id: CHAIN.id, caipNetworkId: 'eip155:' + CHAIN.id, chainNamespace: 'eip155', name: CHAIN.name, nativeCurrency: { name: 'Ether', symbol: 'ETH', decimals: 18 }, rpcUrls: { default: { http: [RPC] } }, blockExplorers: { default: { name: 'Blockscout', url: EXP } } }; const nets = [RH, N.mainnet].filter(Boolean);
  return M.createAppKit({ adapters: [new M.WagmiAdapter({ projectId: CFG.walletConnectProjectId, networks: nets })], networks: nets, projectId: CFG.walletConnectProjectId,
    metadata: { name: 'Corvel', description: 'Meme coin terminal on Robinhood Chain', url: location.origin, icons: [location.origin + '/icon.png'] },
    features: { analytics: false, email: false, socials: false, swaps: false, onramp: false }, themeMode: 'dark', themeVariables: { '--w3m-accent': '#22C99A', '--w3m-border-radius-master': '3px' } });
}
function wcInit() { if (AK) return Promise.resolve(AK); if (akLoading) return akLoading; akLoading = wcLoad().then(k => { AK = k; AK.subscribeAccount(st => { const a = st && st.isConnected && st.address ? st.address : null; if (a === wallet) return; wallet = a; wUI() }); return AK }).catch(e => { akLoading = null; throw e }); return akLoading }
async function connect() {
  if (wallet) { if (confirm('Disconnect ' + shortA(wallet) + '?')) { wallet = null; wProv = null; try { AK && AK.disconnect && AK.disconnect() } catch {} wUI() } return }
  closeMenu();
  if (CFG.walletConnectProjectId && !walletList().length) { const bs = ['wb', 'wb2'].map($).filter(Boolean); if (!AK) bs.forEach(b => b.textContent = 'Opening…'); try { (await wcInit()).open(); return } catch (e) { console.warn('[Corvel] WalletConnect', e) } finally { wUI() } }
  if (!WP.length) { try { dispatchEvent(new Event('eip6963:requestProvider')) } catch {} await sleep(60) }
  const L = walletList(); if (L.length === 1) return useProvider(L[0].provider, L[0].info.name); openWM();
}
$('wb').onclick = connect; $('wb2').onclick = connect; $('wmX').onclick = () => $('wm').hidden = true;
$('wm').onclick = e => { if (e.target === $('wm')) $('wm').hidden = true };
$('wmB').onclick = e => { const b = e.target.closest('[data-wi]'); if (b) { const w = walletList()[+b.dataset.wi]; useProvider(w.provider, w.info.name) } };
async function toChain(pv) {
  const id = await pv.request({ method: 'eth_chainId' }).catch(() => null); if (id && parseInt(id, 16) === CHAIN.id) return;
  try { await pv.request({ method: 'wallet_switchEthereumChain', params: [{ chainId: CHAIN.hex }] }) }
  catch (e) { if (e && (e.code === 4902 || /unrecognized|not added|unknown chain/i.test(e.message || ''))) await pv.request({ method: 'wallet_addEthereumChain', params: [{ chainId: CHAIN.hex, chainName: CHAIN.name, nativeCurrency: { name: 'Ether', symbol: 'ETH', decimals: 18 }, rpcUrls: ['https://rpc.mainnet.chain.robinhood.com'], blockExplorerUrls: [EXP], iconUrls: [location.origin + '/tok/RH.png'] }] }); else throw e }
}
async function waitTx(h) { for (let i = 0; i < 90; i++) { await sleep(1500); const r = await rpc('eth_getTransactionReceipt', [h]).catch(() => null); if (r) return r } throw new Error('Still pending. Check it on the explorer.') }

/* ---------- menu + routing ---------- */
const ROWS = [['trade', 'Trade', 'Memes, charts, one-tap buys', '<path d="M4 19V9M10 19V5M16 19v-7M22 19H2"/>'], ['perps', 'Perps', 'Leverage on Robinhood memes', '<path d="M3 17l6-6 4 4 8-8"/><path d="M14 7h7v7"/>'], ['stocks', 'Stocks', 'Official Stock Tokens', '<path d="M3 21h18M5 21V10M10 21V10M14 21V10M19 21V10M2 10l10-6 10 6z"/>'], ['portfolio', 'Portfolio', 'Your wallet and receipts', '<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>'], ['quantum', 'Quantum', 'Post-quantum tools', '<circle cx="12" cy="12" r="2"/><ellipse cx="12" cy="12" rx="10" ry="4"/><ellipse cx="12" cy="12" rx="10" ry="4" transform="rotate(60 12 12)"/><ellipse cx="12" cy="12" rx="10" ry="4" transform="rotate(120 12 12)"/>'], ['home', 'Home', 'Back to the start', '<path d="M3 11l9-7 9 7v9H3z"/>']];
const MARW = '<svg class="ar" viewBox="0 0 16 16"><path d="M3 8h10M9 4l4 4-4 4" fill="none" stroke="currentColor" stroke-width="1.6"/></svg>';
$('mrows').innerHTML = ROWS.map(([k, t, d], i) => `<a href="${k === 'home' ? '/' : '/' + k}" data-k="${k}" style="--i:${i}"><span class="no">0${i + 1}</span><b>${k === 'quantum' ? '<em>' + t + '</em>' : t}</b><small>${d}</small><span class="st" id="ms-${k}">${MARW}</span></a>`).join('');
function menuLive() {
  const T = (window.__trend || []).slice(0, 10), set = (k, h) => { const e = $('ms-' + k); if (e) e.innerHTML = h + MARW };
  if (T.length) { const t = T[0]; set('trade', `${imgTag(t.img)}${esc(t.sym)} <span class="${cls(t.c24 || 0)}">${pct(t.c24)}</span>`); const it = T.map(x => `<span>${imgTag(x.img, 'ti')}<b>${esc(x.sym)}</b>${px(x.p)} <span class="${cls(x.c24 || 0)}">${pct(x.c24)}</span></span>`).join(''); $('mmT').innerHTML = it + it }
  else $('mmT').innerHTML = '<span class="mu">Loading Robinhood Chain…</span>';
  if (window.PERPS && PERPS.count) { const n = PERPS.count(); set('perps', n ? n + ' live' : 'Lighter') } else set('perps', 'Lighter');
  set('stocks', STK.length ? STK.length + ' tokens' : 'Official list');
  set('portfolio', wallet ? '<i class="on"></i>' + shortA(wallet) : '<i></i>Not connected');
  set('quantum', `<i class="${window.PQ && PQ.state && PQ.state() === 'up' ? 'on' : ''}"></i>${window.PQ && PQ.state && PQ.state() === 'up' ? 'Sealed' : 'ML-KEM ready'}`);
  set('home', '');
  document.querySelectorAll('.mrows a').forEach(a => a.toggleAttribute('aria-current', a.dataset.k === VIEW));
  rpc('eth_gasPrice', []).then(g => $('mmGas').textContent = (parseInt(g, 16) / 1e9).toFixed(3) + ' gwei').catch(() => {});
  rpc('eth_blockNumber', []).then(b => { const n = parseInt(b, 16); if (n > 0) $('mmBlk').textContent = '#' + n.toLocaleString('en-US') }).catch(() => {});
  const S2 = []; if (/^https?:\/\/(x|twitter)\.com\/.+/.test(CFG.x)) S2.push(`<a href="${esc(CFG.x)}" target="_blank" rel="noopener">X</a>`); if (/^https?:\/\/t\.me\/.+/.test(CFG.telegram)) S2.push(`<a href="${esc(CFG.telegram)}" target="_blank" rel="noopener">Telegram</a>`); S2.push('<a href="/terms">Terms</a>'); $('mmS').innerHTML = S2.join('');
}
function closeMenu() { $('mm').hidden = true; $('mmb').hidden = true; $('mm').style.transform = ''; $('hb').setAttribute('aria-expanded', 'false'); document.documentElement.classList.remove('mmo') }
$('hb').onclick = () => { const o = $('mm').hidden; if (!o) return closeMenu(); menuLive(); $('mm').hidden = false; $('hb').setAttribute('aria-expanded', 'true'); document.documentElement.classList.add('mmo') };
$('mmb').onclick = closeMenu;
(() => { const m = $('mm'); let y0 = null, dy = 0;
  m.addEventListener('touchstart', e => { if (m.scrollTop > 0) return; y0 = e.touches[0].clientY; dy = 0; m.classList.add('drag') }, { passive: true });
  m.addEventListener('touchmove', e => { if (y0 == null) return; dy = Math.max(0, e.touches[0].clientY - y0); m.style.transform = dy ? `translateY(${dy}px)` : '' }, { passive: true });
  m.addEventListener('touchend', () => { if (y0 == null) return; m.classList.remove('drag'); y0 = null; if (dy > 70) closeMenu(); else m.style.transform = '' });
})();
$('mm').onclick = e => { if (e.target.closest('a') || e.target === $('mm')) closeMenu() };
document.addEventListener('keydown', e => { if (e.key === 'Escape') { closeMenu(); $('wm').hidden = true; $('term').classList.remove('sheet') } });
if (/^https?:\/\/(x|twitter)\.com\/.+/.test(CFG.x)) $('fnav').insertAdjacentHTML('beforeend', `<a href="${esc(CFG.x)}" target="_blank" rel="noopener">X</a>`);
if (/^https?:\/\/t\.me\/.+/.test(CFG.telegram)) $('fnav').insertAdjacentHTML('beforeend', `<a href="${esc(CFG.telegram)}" target="_blank" rel="noopener">Telegram</a>`);

let VIEW = 'home';
const VIEWS = { home: 'home', trade: 'tradeV', perps: 'perpsV', stocks: 'stocksV', portfolio: 'portfolioV', quantum: 'quantumV', terms: 'termsV', privacy: 'privacyV' };
const PANES = ['list', 'chart', 'trades', 'safety'], PNAME = { list: 'tokens', chart: 'chart', trades: 'trades', safety: 'safety' };
function nav(path, replace) { if (path === location.pathname) return route(); history[replace ? 'replaceState' : 'pushState'](null, '', path); route() }
document.addEventListener('click', e => {
  const a = e.target.closest && e.target.closest('a[href]'); if (!a || e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || a.target === '_blank') return;
  const u = new URL(a.href, location.href); if (u.origin !== location.origin || u.pathname.startsWith('/api/') || /\.[a-z0-9]+$/i.test(u.pathname)) return;
  const seg = u.pathname.split('/')[1] || 'home'; if (!VIEWS[seg] && seg !== 'home') return;
  e.preventDefault(); nav(u.pathname);
});
addEventListener('popstate', route);
function route() {
  if (location.hash.length > 1) { const old = location.hash.replace(/^#\/?/, ''); history.replaceState(null, '', '/' + old) }
  const parts = location.pathname.split('/').filter(Boolean), v = parts[0] || 'home', arg = parts[1], pn = parts[2]; VIEW = VIEWS[v] ? v : 'home';
  for (const k in VIEWS) $(VIEWS[k]).hidden = k !== VIEW;
  document.querySelectorAll('.xn a').forEach(a => a.toggleAttribute('aria-current', a.dataset.v === VIEW));
  closeMenu(); $('term').classList.remove('sheet');
  if ((VIEW !== 'trade' && VIEW !== 'perps') || !arg) scrollTo(0, 0);
  if (VIEW === 'home') homeLoad();
  if (VIEW === 'trade') { termInit(); const P = Object.keys(PNAME).find(k => PNAME[k] === pn); if (arg && ADDR.test(arg)) { if (!S.tok || S.tok.addr !== arg.toLowerCase()) openToken(arg); setP(P || ($('term').dataset.p === 'list' ? 'chart' : $('term').dataset.p), true) } else if (P) setP(P, true) }
  if (VIEW === 'stocks') stR();
  if (VIEW === 'perps' && window.PERPS) PERPS.route(arg);
  if (VIEW === 'quantum' && window.PQ) PQ.page();
  if (VIEW === 'portfolio') pfLoad();
  document.title = VIEW === 'trade' && S.tok ? `${S.tok.sym} ${px(S.pool && S.pool.p)} · Corvel` : 'Corvel | Trade what\'s moving on Robinhood Chain';
}
const scH = () => document.querySelector('.xh').classList.toggle('sc', scrollY > 8); addEventListener('scroll', scH, { passive: true }); scH();
const rio = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add('in'); rio.unobserve(e.target) } }), { threshold: .08 });
document.querySelectorAll('.rv').forEach(el => rio.observe(el));

/* ---------- candles ---------- */
const TF = { '1m': ['minute', 1], '5m': ['minute', 5], '15m': ['minute', 15], '1h': ['hour', 1], '4h': ['hour', 4], '1d': ['day', 1] };
async function ohlcv(pool, addr, tf) { const [u, a] = TF[tf]; const r = await gt(`/networks/robinhood/pools/${pool}/ohlcv/${u}?aggregate=${a}&limit=200&currency=usd&token=${addr}`, 20000); return ((((r.data || {}).attributes) || {}).ohlcv_list || []).map(x => ({ t: x[0] * 1000, o: +x[1], h: +x[2], l: +x[3], c: +x[4], v: +x[5] })).reverse() }
function drawCandles(cv, bars, opt = {}) {
  const r = cv.getBoundingClientRect(), W = r.width, H = r.height; if (!W || !H) return; const dpr = Math.min(devicePixelRatio || 1, 2);
  cv.width = W * dpr; cv.height = H * dpr; const g = cv.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H);
  if (!bars.length) { g.fillStyle = '#8A909B'; g.font = '13px "Plus Jakarta Sans",sans-serif'; g.textAlign = 'center'; g.fillText(opt.empty || 'No candles yet', W / 2, H / 2); return }
  g.font = '11px "Space Mono",monospace';
  const sp = W < 520 ? 6 : 8, lab = v => px(v).replace('$', '');
  let RA = 0; const tmp = bars.slice(-Math.floor(W / sp)); tmp.forEach(b => RA = Math.max(RA, g.measureText(lab(b.h)).width)); RA = Math.ceil(RA) + 18;
  const PW = W - RA, vis = Math.min(bars.length, Math.floor(PW / sp)), bs = bars.slice(-vis), top = 14, volH = opt.vol === false ? 0 : Math.min(60, H * .16), bot = H - 22 - volH;
  let hi = -Infinity, lo = Infinity, vm = 0; bs.forEach(b => { hi = Math.max(hi, b.h); lo = Math.min(lo, b.l); vm = Math.max(vm, b.v) }); const pd = (hi - lo) * .08 || hi * .01; hi += pd; lo -= pd;
  const y = v => top + (hi - v) / (hi - lo) * (bot - top), x0 = PW - vis * sp;
  g.strokeStyle = '#1E2229'; g.fillStyle = '#8A909B'; g.textAlign = 'left';
  for (let i = 0; i <= 4; i++) { const v = lo + (hi - lo) * i / 4, yy = Math.round(y(v)) + .5; g.beginPath(); g.moveTo(0, yy); g.lineTo(PW, yy); g.stroke(); g.fillText(lab(v), PW + 8, yy + 4) }
  bs.forEach((b, i) => {
    const x = x0 + i * sp + sp / 2, up = b.c >= b.o, c = up ? '#22C99A' : '#F6465D'; g.strokeStyle = c; g.fillStyle = c;
    g.beginPath(); g.moveTo(Math.round(x) + .5, y(b.h)); g.lineTo(Math.round(x) + .5, y(b.l)); g.stroke();
    const yo = y(b.o), yc = y(b.c); g.fillRect(Math.round(x - sp * .35), Math.min(yo, yc), Math.max(1, Math.round(sp * .7)), Math.max(1, Math.abs(yc - yo)));
    if (volH && vm) { g.globalAlpha = .35; const vh = b.v / vm * (volH - 4); g.fillRect(Math.round(x - sp * .35), H - 20 - vh, Math.max(1, Math.round(sp * .7)), vh); g.globalAlpha = 1 }
  });
  const last = bs[bs.length - 1], ly = Math.round(y(last.c)) + .5, lc = last.c >= last.o ? '#22C99A' : '#F6465D';
  g.setLineDash([2, 3]); g.strokeStyle = lc; g.beginPath(); g.moveTo(0, ly); g.lineTo(PW, ly); g.stroke(); g.setLineDash([]);
  g.fillStyle = lc; g.fillRect(PW, ly - 9, RA, 18); g.fillStyle = last.c >= last.o ? '#03140E' : '#fff'; g.fillText(lab(last.c), PW + 8, ly + 4);
  g.fillStyle = '#8A909B'; g.textAlign = 'center'; const step = Math.max(1, Math.floor(vis / (W < 520 ? 3 : 6)));
  for (let i = step; i < vis; i += step) { const d = new Date(bs[i].t), lb = opt.day ? (d.getMonth() + 1) + '/' + d.getDate() : String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); g.fillText(lb, x0 + i * sp + sp / 2, H - 5) }
  cv._geo = { x0, sp, bs, PW };
}

/* ---------- HOME ---------- */
let homeT = 0, homeBars = [];
async function homeLoad() {
  if (Date.now() - homeT < 30000) return; homeT = Date.now();
  try {
    const L = uniq(pools(await gt('/networks/robinhood/trending_pools?' + INC + '&page=1', 30000))).slice(0, 20);
    window.__trend = L;
    if (!L.length) return;
    $('hBoard').innerHTML = L.slice(0, 6).map(x => `<a class="brow" href="/trade/${x.addr}">${ic(x.sym, x.img, x.addr, x.bc)}<span style="min-width:0"><b>${esc(x.sym)}</b><small>MC ${cmp(x.mc)} · ${ago(x.created)}</small></span><span class="r"><b>${px(x.p)}</b><span class="${cls(x.c24)}">${pct(x.c24)}</span></span></a>`).join('');
    ORB.mix(L.slice(0, 6).map(x => ({ t: tkN(x.sym).slice(0, 3), img: x.img })), 'm');
    const items = L.map(x => `<span>${imgTag(x.img, 'ti')}<b>${esc(x.sym)}</b>${px(x.p)} <span class="${cls(x.c24)}">${pct(x.c24)}</span></span>`).join(''); $('tape').innerHTML = items + items;
    window.__ciDone && window.__ciDone();
    $('sVol').textContent = cmp(L.reduce((s, x) => s + x.vol, 0)); $('sTx').textContent = num(L.reduce((s, x) => s + x.buys + x.sells, 0));
    const h = L[0]; $('hcard').href = '/trade/' + h.addr; $('hIc').outerHTML = ic(h.sym, h.img, h.addr, h.bc).replace('class="tki"', 'class="tki" id="hIc"'); $('hSym').textContent = h.sym; $('hPx').textContent = px(h.p); $('hCh').textContent = pct(h.c24); $('hCh').className = 'n ' + cls(h.c24);
    homeBars = await ohlcv(h.pool, h.addr, '15m'); drawCandles($('hc'), homeBars, { vol: false });
    gt('/networks/robinhood/new_pools?' + INC + '&page=1', 30000).then(r => { $('sNew').textContent = pools(r).filter(x => Date.now() - new Date(x.created) < 3600e3).length + (pools(r).length >= 20 ? '+' : '') }).catch(() => {});
    rpc('eth_gasPrice', []).then(g => $('sGas').textContent = (parseInt(g, 16) / 1e9).toFixed(3) + ' gwei').catch(() => {});
  } catch (e) { console.warn('[Corvel] home', e); homeT = 0; $('hSym').textContent = 'Market data is loading slowly' }
}
addEventListener('resize', () => { if (VIEW === 'home') drawCandles($('hc'), homeBars, { vol: false }); if (VIEW === 'trade') drawT() });
setInterval(() => { if (VIEW === 'home' && !document.hidden) { homeT = 0; homeLoad() } }, 60000);

/* ---------- TRADE ---------- */
const S = { list: 'trending', rows: [], tok: null, pool: null, tf: '15m', bars: [], trades: [], side: 'buy', slip: ls.get('slip', CFG.slippageBps), bal: { base: 0n, tok: 0n }, base: PAY.find(x => x.sym === ls.get('base', 'ETH')) || PAY[0], q: null, qSeq: 0, sec: null, busy: false };
let termReady = false;
function termInit() {
  if (termReady) { listLoad(); return } termReady = true;
  $('ltabs').onclick = e => { const b = e.target.closest('[data-l]'); if (!b) return; S.list = b.dataset.l; [...$('ltabs').children].forEach(x => x.setAttribute('aria-pressed', x === b)); $('q').value = ''; listLoad(true) };
  let qT; $('q').oninput = () => { clearTimeout(qT); qT = setTimeout(search, 350) };
  $('q').onkeydown = e => { if (e.key === 'Enter') { clearTimeout(qT); search() } };
  $('lst').onclick = e => { const r = e.target.closest('[data-a]'); if (r) { nav('/trade/' + r.dataset.a); setP('chart') } };
  $('mt').onclick = e => { const b = e.target.closest('[data-p]'); if (b) setP(b.dataset.p) };
  $('tfs').onclick = e => { const b = e.target.closest('[data-tf]'); if (!b || !S.pool) return; S.tf = b.dataset.tf; [...$('tfs').querySelectorAll('[data-tf]')].forEach(x => x.setAttribute('aria-pressed', x === b)); loadBars() };
  document.querySelector('#pfm .side').onclick = e => { const b = e.target.closest('[data-s]'); if (b) setSide(b.dataset.s) };
  document.querySelector('.mbar').onclick = e => { const b = e.target.closest('[data-s]'); if (!b) return; if (!S.tok) { setP('list'); return } setSide(b.dataset.s); $('fxT').textContent = (S.side === 'buy' ? 'Buy ' : 'Sell ') + S.tok.sym; $('term').classList.add('sheet') };
  $('fxX').onclick = $('shade').onclick = () => $('term').classList.remove('sheet');
  $('paB').onclick = e => { e.stopPropagation(); const m = $('paM'); m.hidden = !m.hidden; if (!m.hidden) payUI() };
  $('paM').onclick = e => { const b = e.target.closest('[data-pi]'); if (b) setBase(+b.dataset.pi) };
  document.addEventListener('click', e => { if (!e.target.closest('#paM,#paB')) $('paM').hidden = true });
  $('qk').onclick = e => { const b = e.target.closest('[data-v]'); if (!b) return; if (S.side === 'buy') $('amt').value = b.dataset.v; else { const v = S.bal.tok * BigInt(b.dataset.v) / 100n; $('amt').value = fromUnits(v, S.tok.dec) } requote() };
  document.querySelector('.slp').onclick = e => { const b = e.target.closest('[data-sl]'); if (!b) return; S.slip = +b.dataset.sl; ls.set('slip', S.slip); slipUI(); requote() };
  $('amt').oninput = requote; $('go').onclick = execute;
  $('trs').onclick = e => { const a = e.target.closest('[data-cp]'); if (a) { navigator.clipboard && navigator.clipboard.writeText(a.dataset.cp); toast('Copied', esc(shortA(a.dataset.cp))) } };
  $('th').onclick = e => { const a = e.target.closest('[data-cp]'); if (a) { navigator.clipboard && navigator.clipboard.writeText(a.dataset.cp); toast('Contract copied', esc(a.dataset.cp)) } };
  const cv = $('tcv'); cv.onpointermove = e => { const G = cv._geo; if (!G) return; const r = cv.getBoundingClientRect(), i = Math.floor((e.clientX - r.left - G.x0) / G.sp), b = G.bs[i]; if (b) legend(b) }; cv.onpointerleave = () => legend();
  slipUI(); setSide('buy'); listLoad(true);
  setInterval(() => { if (VIEW === 'trade' && !document.hidden) listLoad() }, 45000);
  setInterval(() => { if (VIEW === 'trade' && !document.hidden && S.pool) poolRefresh() }, 20000);
  setInterval(() => { if (VIEW === 'trade' && !document.hidden && S.pool) loadTrades() }, 15000);
  setInterval(() => { if (VIEW === 'trade' && !document.hidden && S.pool) loadBars(true) }, 30000);
  if (matchMedia('(max-width:760px)').matches) setP(S.tok ? 'chart' : 'list');
}
function setP(p, fromRoute) { $('term').dataset.p = p; if (!fromRoute && VIEW === 'trade' && S.tok && $('mt').offsetParent) { const t = '/trade/' + S.tok.addr + '/' + PNAME[p]; if (t !== location.pathname) history.replaceState(null, '', t) } [...$('mt').children].forEach(x => x.setAttribute('aria-pressed', x.dataset.p === p)); if (p === 'chart') requestAnimationFrame(drawT) }
function slipUI() { document.querySelectorAll('.slp [data-sl]').forEach(b => b.setAttribute('aria-pressed', +b.dataset.sl === S.slip)) }
let listT = 0;
async function listLoad(force) {
  if ($('q').value.trim()) return; if (!force && Date.now() - listT < 40000) return; listT = Date.now();
  try {
    let L;
    if (S.list === 'trending') L = pools(await gt('/networks/robinhood/trending_pools?' + INC + '&page=1', 30000));
    else if (S.list === 'new') L = pools(await gt('/networks/robinhood/new_pools?' + INC + '&page=1', 20000));
    else L = pools(await gt('/networks/robinhood/pools?' + INC + '&page=1&sort=h24_volume_usd_desc', 60000)).filter(x => x.liq > 20000).sort((a, b) => (b.c24 || 0) - (a.c24 || 0));
    S.rows = uniq(L); pinOwn(); listR();
  } catch (e) { listT = 0; $('lst').innerHTML = `<div class="emp">${esc(e.message || 'Could not load pairs.')}</div>` }
}
let pinT = 0;
async function pinFill(a) {
  if (Date.now() - pinT < 30000) return; pinT = Date.now();
  try { let L = []; try { L = pools(await gt(`/networks/robinhood/tokens/${a}/pools?${INC}&page=1`, 30000)).filter(x => x.addr === a).sort((x, y) => y.liq - x.liq) } catch {} let p = L[0]; if (!p) p = await freshPool(a); if (!p) { pinT = 0; return } if (p.pending) setTimeout(() => { pinT = 0; if (S.list === 'trending') pinFill(a) }, 45000);
    const r = S.rows.find(x => x.addr === a && x.pinned); if (!r) return; Object.assign(r, p, { pinned: 1, img: CFG.tokenLogo || p.img, sym: (CFG.tokenSymbol || '').replace(/^\$/, '') || p.sym || r.sym }); listR() } catch {}
}
function pinOwn() { if (!ADDR.test(CFG.tokenAddress || '') || S.list !== 'trending') return; const a = CFG.tokenAddress.toLowerCase(); if (!S.rows.some(x => x.addr === a)) S.rows.unshift({ addr: a, sym: (CFG.tokenSymbol || 'TOKEN').replace(/^\$/, ''), name: 'Official token', img: CFG.tokenLogo || '', p: 0, mc: 0, liq: 0, c24: null, created: null, pinned: 1 }); else { const i = S.rows.findIndex(x => x.addr === a); S.rows.unshift(Object.assign(S.rows.splice(i, 1)[0], { pinned: 1, img: CFG.tokenLogo || S.rows[i].img })) } pinFill(a) }
function listR() {
  if (!S.rows.length) { $('lst').innerHTML = '<div class="emp">Nothing here right now.</div>'; return }
  $('lst').innerHTML = S.rows.map(x => {
    const age = x.created ? ago(x.created) : '', fresh = x.created && Date.now() - new Date(x.created) < 864e5;
    return `<div class="lr" data-a="${x.addr}" ${S.tok && S.tok.addr === x.addr ? 'aria-current="true"' : ''}>${ic(x.sym, x.img, x.addr, x.bc)}<span style="min-width:0"><b>${esc(x.sym)}${x.pinned ? '<span class="pill ok">Official</span>' : fresh ? '<span class="pill new">New</span>' : ''}</b><small>${x.mc ? 'MC ' + cmp(x.mc) + ' · ' : ''}${x.liq ? 'Liq ' + cmp(x.liq) : ''}${age ? ' · ' + age : ''}</small></span><span class="r"><b>${px(x.p)}</b><span class="${cls(x.c24 || 0)}">${x.c24 == null ? '' : pct(x.c24)}</span></span></div>`;
  }).join('');
}
async function search() {
  const q = $('q').value.trim(); if (!q) { listLoad(true); return }
  if (ADDR.test(q)) { nav('/trade/' + q.toLowerCase()); setP('chart'); return }
  $('lst').innerHTML = '<div class="emp">Searching…</div>';
  try { S.rows = uniq(pools(await gt('/search/pools?query=' + encodeURIComponent(q) + '&network=robinhood&' + INC, 30000))); listR() }
  catch (e) { $('lst').innerHTML = `<div class="emp">${esc(e.message)}</div>` }
}
// Brand-new tokens: GeckoTerminal can take a few minutes to index a pool. Fall back to DexScreener + on-chain data so the token can still be viewed and traded.
const hexStr = h => { try { h = (h || '').slice(2); if (h.length < 128) return ''; const len = parseInt(h.slice(64, 128), 16); return decodeURIComponent(h.slice(128, 128 + len * 2).replace(/(..)/g, '%$1')) } catch { return '' } };
async function freshPool(addr) {
  let d = null; try { const r = await fetch('https://api.dexscreener.com/latest/dex/tokens/' + addr); if (r.ok) { const j = await r.json(); d = (j.pairs || []).filter(x => x.chainId === CHAIN.ds && (x.baseToken || {}).address && x.baseToken.address.toLowerCase() === addr).sort((x, y) => ((y.liquidity || {}).usd || 0) - ((x.liquidity || {}).usd || 0))[0] || null } } catch {}
  let sym = d ? d.baseToken.symbol : '', name = d ? d.baseToken.name : '', dec = null;
  try { const [s, n, dd] = await Promise.all([sym ? null : rpc('eth_call', [{ to: addr, data: '0x95d89b41' }, 'latest']), name ? null : rpc('eth_call', [{ to: addr, data: '0x06fdde03' }, 'latest']), decimalsOf(addr)]); if (s) sym = hexStr(s); if (n) name = hexStr(n); dec = dd } catch { if (!d) return null }
  if (!sym && !d) return null;
  if (ADDR.test(CFG.tokenAddress || '') && CFG.tokenAddress.toLowerCase() === addr && !sym) sym = CFG.tokenSymbol;
  return { pool: d ? d.pairAddress : addr, addr, sym: sym || '?', name: name || '', img: (ADDR.test(CFG.tokenAddress || '') && CFG.tokenAddress.toLowerCase() === addr && CFG.tokenLogo) || (d && d.info && d.info.imageUrl) || '', dec,
    p: d ? +d.priceUsd || 0 : 0, mc: d ? +(d.marketCap || d.fdv) || 0 : 0, fdv: d ? +d.fdv || 0 : 0, liq: d ? +((d.liquidity || {}).usd) || 0 : 0, vol: d ? +((d.volume || {}).h24) || 0 : 0,
    c5: d ? +((d.priceChange || {}).m5) : null, c1: d ? +((d.priceChange || {}).h1) : null, c24: d ? +((d.priceChange || {}).h24) : null, buys: d ? (((d.txns || {}).h24 || {}).buys || 0) : 0, sells: d ? (((d.txns || {}).h24 || {}).sells || 0) : 0,
    created: d && d.pairCreatedAt ? new Date(d.pairCreatedAt).toISOString() : null, dex: d ? d.dexId : '', pair: '', pending: 1 };
}
async function openToken(addr) {
  addr = addr.toLowerCase(); $('th').innerHTML = '<div class="emp" style="width:100%">Loading token…</div>';
  try {
    let L = []; try { L = pools(await gt(`/networks/robinhood/tokens/${addr}/pools?${INC}&page=1`, 30000)).filter(x => x.addr === addr).sort((a, b) => b.liq - a.liq) } catch (e) { if (!/404/.test(e.message || '')) throw e }
    if (!L.length) { const f = await freshPool(addr); if (!f) throw new Error('No Robinhood Chain pool found for this token yet.'); L = [f] }
    const p = L[0]; clearTimeout(S.pendT); if (p.pending && S.tok !== undefined) S.pendT = setTimeout(() => { if (S.tok && S.tok.addr === addr && VIEW === 'trade') openToken(addr) }, 45000); S.pool = p; S.tok = { addr, sym: p.sym, name: p.name, img: p.img, bc: p.bc, dec: p.dec != null ? +p.dec : await decimalsOf(addr) };
    S.bars = []; S.trades = []; S.sec = null; S.q = null; $('amt').value = ''; $('qt').hidden = true;
    headR(); listR(); setSide(S.side); loadBars(); loadTrades(); loadSafety(); balRefresh(); if (window.AI) AI.token(S.tok);
    document.title = `${S.tok.sym} ${px(p.p)} · Corvel`;
    const held = ls.get('held', []); if (!held.includes(addr)) { held.unshift(addr); ls.set('held', held.slice(0, 40)) }
  } catch (e) { S.tok = null; S.pool = null; if (window.AI) AI.token(null); $('th').innerHTML = `<div class="emp" style="width:100%;cursor:pointer" id="thR">${esc(/fetch|network|load failed/i.test(e.message || '') ? 'Could not reach market data. Tap to retry.' : (e.message || 'Could not open this token.'))}</div>`; const R = $('thR'); if (R) R.onclick = () => openToken(addr); setSide(S.side) }
}
async function poolRefresh() { try { const L = pools(await gt(`/networks/robinhood/pools/${S.pool.pool}?${INC}`, 15000)); const p = L.find(x => x.addr === S.tok.addr); if (p) { S.pool = Object.assign(S.pool, p); headR() } } catch {} }
function headR() {
  const p = S.pool, t = S.tok, ch = p.c24;
  $('th').innerHTML = `<div class="tid">${ic(t.sym, t.img, t.addr, t.bc)}<div style="min-width:0"><b>${esc(t.sym)}</b><small>${esc(t.name)}</small><div class="ca">${shortA(t.addr)} <button data-cp="${t.addr}">Copy</button><a href="${EXP}/token/${t.addr}" target="_blank" rel="noopener">Explorer</a><a href="https://www.geckoterminal.com/robinhood/pools/${p.pool}" target="_blank" rel="noopener">GeckoTerminal</a></div></div></div>
   <div class="kv big"><span>Price</span><b>${px(p.p)}</b></div><div class="kv"><span>24h</span><b class="${cls(ch || 0)}">${pct(ch)}</b></div><div class="kv"><span>Market cap</span><b>${cmp(p.mc)}</b></div><div class="kv"><span>Liquidity</span><b>${cmp(p.liq)}</b></div><div class="kv"><span>24h volume</span><b>${cmp(p.vol)}</b></div><div class="kv"><span>Buys / sells</span><b><span class="up">${num(p.buys)}</span> / <span class="dn">${num(p.sells)}</span></b></div><div class="kv"><span>Pair age</span><b>${p.created ? ago(p.created) : '—'}</b></div>`;
}
async function loadBars(soft) { const p = S.pool, tf = S.tf; if (!soft) { S.bars = []; drawT() } if (p.pending) { drawCandles($('tcv'), [], { empty: 'New pool. The chart shows up once it is indexed, usually within a few minutes.' }); return } try { const b = await ohlcv(p.pool, S.tok.addr, tf); if (p !== S.pool || tf !== S.tf) return; S.bars = b; drawT(); legend() } catch (e) { if (!soft) drawCandles($('tcv'), [], { empty: e.message }) } }
function drawT() { if (VIEW === 'trade' && S.tok) drawCandles($('tcv'), S.bars, { day: S.tf === '1d' || S.tf === '4h', empty: 'Loading candles…' }) }
function legend(b) { b = b || S.bars[S.bars.length - 1]; $('leg').textContent = b ? `O ${px(b.o)}  H ${px(b.h)}  L ${px(b.l)}  C ${px(b.c)}  V ${cmp(b.v)}` : '' }
async function loadTrades() {
  const p = S.pool; if (p.pending) { S.trades = []; try { $('trN').textContent = '' } catch {} ; if ($('trs')) $('trs').innerHTML = '<div class="emp">Trades show up once this new pool is indexed.</div>'; return } try {
    const r = await gt(`/networks/robinhood/pools/${p.pool}/trades`, 10000); if (p !== S.pool) return;
    S.trades = (r.data || []).slice(0, 60).map(x => { const a = x.attributes || {}; const isBuy = (a.to_token_address || '').toLowerCase() === S.tok.addr; return { buy: isBuy, usd: +a.volume_in_usd, amt: isBuy ? +a.to_token_amount : +a.from_token_amount, who: a.tx_from_address, hash: a.tx_hash, t: a.block_timestamp } });
    $('trN').textContent = S.trades.length ? 'latest ' + S.trades.length : '';
    $('trs').innerHTML = S.trades.length ? `<table><thead><tr><th>Time</th><th>Side</th><th>Value</th><th>${esc(S.tok.sym)}</th><th>Wallet</th></tr></thead><tbody>${S.trades.map(x => `<tr><td class="mu">${ago(x.t)}</td><td class="${x.buy ? 'up' : 'dn'}">${x.buy ? 'Buy' : 'Sell'}</td><td>${cmp(x.usd)}</td><td>${num(x.amt)}</td><td><a href="${EXP}/tx/${esc(x.hash)}" target="_blank" rel="noopener">${esc(shortA(x.who))}</a></td></tr>`).join('')}</tbody></table>` : '<div class="emp">No trades yet.</div>';
  } catch {}
}
async function loadSafety() {
  const t = S.tok; $('sfS').innerHTML = ''; $('sf').innerHTML = '<div class="emp">Checking contract…</div>';
  try {
    const { status, body: j } = await apiGet('security', { address: t.addr }); if (t !== S.tok) return; if (status !== 200) throw new Error(j.error || 'Unavailable');
    S.sec = j; const row = (lab, ok, val, warn) => `<div class="sfr"><span>${lab}</span><b class="pill ${ok ? 'ok' : warn ? 'wn' : 'bad'}">${val}</b></div>`;
    const tax = v => v == null ? '?' : (v * 100).toFixed(1) + '%';
    const bad = [j.honeypot, j.cannotSell, (j.sellTax || 0) > .1, (j.buyTax || 0) > .1, j.hiddenOwner, j.takeBackOwner].filter(Boolean).length;
    const warn = [!j.openSource, j.mintable, !j.ownerRenounced, j.lpLocked < .5, j.top10 > .5, j.proxy].filter(Boolean).length;
    $('sfS').innerHTML = bad ? `<span class="pill bad">${bad} red flag${bad > 1 ? 's' : ''}</span>` : warn ? `<span class="pill wn">${warn} to check</span>` : '<span class="pill ok">No flags</span>';
    $('sf').innerHTML = row('Honeypot', !j.honeypot && !j.cannotSell, j.honeypot || j.cannotSell ? 'Yes' : 'No') + row('Buy tax', (j.buyTax || 0) <= .05, tax(j.buyTax), (j.buyTax || 0) <= .1) + row('Sell tax', (j.sellTax || 0) <= .05, tax(j.sellTax), (j.sellTax || 0) <= .1)
      + row('Contract verified', j.openSource, j.openSource ? 'Yes' : 'No', true) + row('Owner renounced', j.ownerRenounced, j.ownerRenounced ? 'Yes' : 'No', true) + row('Can mint more', !j.mintable, j.mintable ? 'Yes' : 'No', true)
      + row('Liquidity locked', j.lpLocked >= .9, (j.lpLocked * 100).toFixed(0) + '%', j.lpLocked >= .5) + row('Top 10 holders', j.top10 <= .3, (j.top10 * 100).toFixed(1) + '%', j.top10 <= .5) + `<div class="sfr"><span>Holders</span><b class="n">${num(j.holders)}</b></div>`;
  } catch (e) { if (t === S.tok) $('sf').innerHTML = `<div class="emp">${esc(e.message || 'Safety data unavailable.')}</div>` }
}
const isNat = b => b.addr === NATIVE;
function baseUsd(b) { b = b || S.base; return b.usd === 'eth' ? ethUsd() : b.usd === 1 ? 1 : 0 }
function payUI() {
  const b = S.base; $('paK').textContent = S.side === 'buy' ? 'Pay with' : 'Receive in';
  $('paB').innerHTML = ic(b.sym, b.img || '') + `<b>${esc(b.sym)}</b><svg viewBox="0 0 12 12"><path d="M3 4.5l3 3 3-3" fill="none" stroke="currentColor" stroke-width="1.5"/></svg>`;
  $('paM').innerHTML = PAY.map((x, i) => `<button data-pi="${i}" ${x === b ? 'aria-current="true"' : ''}>${ic(x.sym, x.img || '')}<span><b>${esc(x.sym)}</b><small>${esc(x.name)}</small></span><em id="pb${i}"></em></button>`).join('');
  if (wallet) PAY.forEach((x, i) => (isNat(x) ? ethBal(wallet) : erc20Bal(x.addr, wallet)).then(v => { const e = $('pb' + i); if (e) e.textContent = v > 0n ? num(fromUnits(v, x.dec), 4) : '' }).catch(() => {}));
}
function setBase(i) { S.base = PAY[i] || PAY[0]; ls.set('base', S.base.sym); $('paM').hidden = true; S.bal.base = 0n; setSide(S.side); balRefresh() }
function setSide(s) {
  S.side = s; document.querySelectorAll('#pfm .side [data-s]').forEach(b => b.setAttribute('aria-pressed', b.dataset.s === s));
  const sym = S.tok ? S.tok.sym : 'token';
  if (!S.base) S.base = PAY.find(x => x.sym === ls.get('base', 'ETH')) || PAY[0]; const B = S.base;
  $('amtU').textContent = s === 'buy' ? B.sym : sym; $('balL').textContent = (s === 'buy' ? B.sym : sym) + ' balance'; payUI();
  $('qk').innerHTML = s === 'buy' ? (B.q || CFG.quickBuy).slice(0, 4).map(v => `<button data-v="${v}">${v}</button>`).join('') : [25, 50, 75, 100].map(v => `<button data-v="${v}">${v}%</button>`).join('');
  $('go').className = 'go' + (s === 'sell' ? ' s' : ''); $('amt').value = ''; S.q = null; $('qt').hidden = true; balUI(); goUI();
}
async function balRefresh() {
  if (!wallet) { S.bal = { base: 0n, tok: 0n }; balUI(); goUI(); return }
  try { const B = S.base || PAY[0]; S.bal.base = isNat(B) ? await ethBal(wallet) : await erc20Bal(B.addr, wallet); S.bal.tok = S.tok ? await erc20Bal(S.tok.addr, wallet) : 0n } catch {} balUI(); goUI();
}
function balUI() { $('bal').textContent = !wallet ? '—' : S.side === 'buy' ? num(fromUnits(S.bal.base, S.base.dec), 4) + ' ' + S.base.sym : S.tok ? num(fromUnits(S.bal.tok, S.tok.dec)) + ' ' + S.tok.sym : '—' }
function amtRaw() { return toUnits($('amt').value, S.side === 'buy' ? S.base.dec : (S.tok ? S.tok.dec : 18)) }
function goUI(msg) {
  const b = $('go'), raw = amtRaw();
  if (msg) { b.textContent = msg; b.disabled = true; return }
  if (!S.tok) { b.textContent = 'Pick a token'; b.disabled = true; return }
  if (!wallet) { b.textContent = 'Connect wallet'; b.disabled = false; return }
  if (!raw) { b.textContent = 'Enter an amount'; b.disabled = true; return }
  const have = S.side === 'buy' ? S.bal.base : S.bal.tok; if (raw > have) { b.textContent = 'Not enough ' + (S.side === 'buy' ? S.base.sym : S.tok.sym); b.disabled = true; return }
  if (S.q && S.q.err) { b.textContent = S.q.err; b.disabled = true; return }
  if (!S.q) { b.textContent = 'Getting price…'; b.disabled = true; return }
  b.textContent = (S.side === 'buy' ? 'Buy ' : 'Sell ') + S.tok.sym; b.disabled = S.busy;
}
let qT;
function requote() { clearTimeout(qT); S.q = null; goUI(); const raw = amtRaw(); if (!S.tok || !raw) { $('qt').hidden = true; goUI(); return } qT = setTimeout(() => getQuote('price'), 400) }
async function apiGet(route, q) {
  if (window.PQ && PQ.on()) { try { return await PQ.fetch(route, q) } catch (e) { console.warn('[Corvel] PQ tunnel', e); PQ.fail(e) } }
  const r = await fetch('/api/' + route + '?' + new URLSearchParams(q)); const j = await r.json().catch(() => ({})); return { status: r.status, body: j };
}
async function swapApi(mode) {
  const raw = amtRaw(), buy = S.side === 'buy';
  const p = new URLSearchParams({ mode, sellToken: buy ? S.base.addr : S.tok.addr, buyToken: buy ? S.tok.addr : S.base.addr, sellAmount: raw.toString(), slippageBps: String(S.slip) });
  if (wallet) p.set('taker', wallet);
  const { status, body: j } = await apiGet('swap', Object.fromEntries(p)); const r = { ok: status >= 200 && status < 300 };
  if (!r.ok) throw new Error(j.error || (j.validationErrors && j.validationErrors[0] && j.validationErrors[0].description) || j.message || 'No route found');
  if (j.liquidityAvailable === false) throw new Error('Not enough liquidity for this size');
  return j;
}
async function getQuote(mode) {
  const seq = ++S.qSeq;
  try {
    const q = await swapApi(mode); if (seq !== S.qSeq) return q; S.q = q;
    const buy = S.side === 'buy', outD = buy ? S.tok.dec : S.base.dec, outS = buy ? S.tok.sym : S.base.sym;
    const src = [...new Set(((q.route || {}).fills || []).map(f => f.source))].slice(0, 3).join(', ');
    const outUsd = buy ? +fromUnits(q.buyAmount, outD) * (S.pool.p || 0) : +fromUnits(q.buyAmount, outD) * baseUsd();
    $('qt').innerHTML = `<div><span>You get</span><b>${num(fromUnits(q.buyAmount, outD))} ${esc(outS)}${outUsd ? ' · ' + cmp(outUsd) : ''}</b></div><div><span>Minimum after slippage</span><b>${num(fromUnits(q.minBuyAmount || q.buyAmount, outD))}</b></div>${src ? `<div><span>Route</span><b>${esc(src)}</b></div>` : ''}${q.fees && q.fees.integratorFee ? `<div><span>Corvel fee</span><b>${num(fromUnits(q.fees.integratorFee.amount, outD))} ${esc(outS)}</b></div>` : ''}<div><span>Slippage</span><b>${S.slip / 100}%</b></div>`;
    $('qt').hidden = false; goUI(); return q;
  } catch (e) { if (seq === S.qSeq) { S.q = { err: e.message.slice(0, 60) }; $('qt').hidden = true; goUI() } throw e }
}
async function execute() {
  if (!wallet) return connect(); if (!S.tok || S.busy) return;
  const pv = provider(); if (!pv) { toast('No wallet', 'Connect a wallet first.', 'r'); return }
  const tok = S.tok, B = S.base, buy = S.side === 'buy', raw = amtRaw(); S.busy = true;
  try {
    goUI('Switching to Robinhood Chain…'); await toChain(pv);
    goUI('Getting final quote…'); let q = await getQuote('quote');
    const al = q.issues && q.issues.allowance;
    const apT = buy ? (isNat(B) ? null : B) : tok;
    if (apT && al && al.spender) {
      goUI('Approve ' + apT.sym + ' in your wallet…');
      const h = await pv.request({ method: 'eth_sendTransaction', params: [{ from: wallet, to: apT.addr, data: '0x095ea7b3' + pad32(al.spender) + pad32(raw.toString(16)) }] });
      goUI('Waiting for approval…'); const rc = await waitTx(h); if (rc.status !== '0x1') throw new Error('Approval failed');
      q = await getQuote('quote');
    }
    if (!q.transaction) throw new Error('Quote has no transaction. Try again.');
    goUI('Confirm in your wallet…'); const t = q.transaction;
    const tx = { from: wallet, to: t.to, data: t.data, value: '0x' + BigInt(t.value || 0).toString(16) }; if (t.gas) tx.gas = '0x' + BigInt(t.gas).toString(16);
    const h = await pv.request({ method: 'eth_sendTransaction', params: [tx] });
    toast('Transaction sent', `<a href="${EXP}/tx/${esc(h)}" target="_blank" rel="noopener">View on explorer</a>`);
    goUI('Waiting for confirmation…'); const rc = await waitTx(h);
    if (rc.status !== '0x1') throw new Error('The swap reverted. Try a higher slippage.');
    const outD = buy ? tok.dec : B.dec, got = fromUnits(q.buyAmount, outD);
    toast(buy ? 'Bought ' + tok.sym : 'Sold ' + tok.sym, `${num(got)} ${esc(buy ? tok.sym : B.sym)} · <a href="${EXP}/tx/${esc(h)}" target="_blank" rel="noopener">Explorer</a>`, 'g');
    const H = ls.get('hist', []), ent = { t: Date.now(), side: S.side, sym: tok.sym, addr: tok.addr, inAmt: $('amt').value, outAmt: got, hash: h, usd: buy ? +$('amt').value * baseUsd(B) : +got * baseUsd(B), base: B.sym, wallet }; H.unshift(ent); ls.set('hist', H.slice(0, 100));
    if (window.PQ) PQ.receipt(ent).catch(e => console.warn('[Corvel] PQ receipt', e));
    $('amt').value = ''; $('qt').hidden = true; S.q = null; $('term').classList.remove('sheet');
  } catch (e) { const m = e && (e.code === 4001 || /reject|denied|cancel/i.test(e.message || '')) ? 'You cancelled the transaction.' : (e && e.message || 'Something went wrong').slice(0, 140); toast('Trade not completed', esc(m), 'r') }
  finally { S.busy = false; await balRefresh(); goUI() }
}
let ETHUSD = 0; const ethUsd = () => ETHUSD;
async function ethPrice() { try { const r = await gt('/simple/networks/robinhood/token_price/' + WETH, 60000); ETHUSD = +Object.values((((r.data || {}).attributes) || {}).token_prices || {})[0] || ETHUSD } catch {} }

/* ---------- STOCKS: official Robinhood Stock Tokens ---------- */
let STK = [], stkP = null; const STX = { d: {}, at: {} };
const tkN = s => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
function stkList() {
  if (stkP) return stkP;
  stkP = (async () => { try { const r = await fetch('/api/stocks'); const j = await r.json(); if (!r.ok) throw 0; STK = (j.stocks || []).map(x => ({ s: x.symbol, n: x.company, addr: x.address, logo: x.logo, isin: x.isin || '' })) } catch { stkP = null } return STK })();
  return stkP;
}
const stkBy = a => STK.find(x => x.addr.toLowerCase() === String(a || '').toLowerCase());
const stkLike = sym => { const t = tkN(sym); return t ? STK.find(x => tkN(x.s) === t || 'X' + tkN(x.s) === t || tkN(x.s) + 'X' === t) : null };
const stIc = x => `<span class="tki sl bt" style="--bc:${brandOf(x.s)}">${esc(tkN(x.s).slice(0, 4))}${imgTag(stockLogos(x.s, x.logo, x.isin))}</span>`;
const FEAT = ['NVDA', 'TSLA', 'AAPL', 'MSFT', 'META', 'AMZN', 'GOOGL', 'SPY', 'QQQ', 'ANT', 'SPCX', 'HOOD'];
async function stHome() {
  await stkList(); if (!STK.length) { $('hStk').innerHTML = '<div class="emp">Stock list is loading slowly.</div>'; return }
  const L = FEAT.map(t => STK.find(x => tkN(x.s) === t)).filter(Boolean); STK.forEach(x => { if (L.length < 12 && !L.includes(x)) L.push(x) });
  if (window.ORB) ORB.mix(L.slice(0, 6).map(x => ({ t: tkN(x.s).slice(0, 3), img: stockLogos(x.s, x.logo, x.isin), st: 1, bc: brandOf(x.s) })), 's');
  $('hStk').innerHTML = L.slice(0, 12).map(x => `<a class="stc" href="/trade/${x.addr.toLowerCase()}">${stIc(x)}<span><b>${esc(x.s)}</b><small>${esc(x.n)}</small></span></a>`).join('');
}
async function stLoad(L) {
  const need = L.map(x => x.addr.toLowerCase()).filter(a => !STX.at[a] || Date.now() - STX.at[a] > 60000).slice(0, 30); if (!need.length) return;
  need.forEach(a => STX.at[a] = Date.now());
  try { const r = await gt('/networks/robinhood/tokens/multi/' + need.join(','), 60000); (r.data || []).forEach(t => { const a = t.attributes || {}; STX.d[String(a.address).toLowerCase()] = { p: +a.price_usd || 0, vol: +((a.volume_usd || {}).h24) || 0 } }) } catch { need.forEach(a => STX.at[a] = 0) }
}
let stQ = '';
async function stR() {
  if (!$('stF').dataset.on) { $('stF').dataset.on = 1; let t; $('stF').oninput = () => { clearTimeout(t); t = setTimeout(() => { stQ = $('stF').value.trim().toLowerCase(); stR() }, 200) } }
  if (!STK.length) $('stT').innerHTML = '<div class="emp">Loading the official list…</div>';
  await stkList(); if (!STK.length) { $('stT').innerHTML = '<div class="emp">The official list is unavailable right now. Try again in a minute.</div>'; return }
  const L = STK.filter(x => !stQ || x.s.toLowerCase().includes(stQ) || x.n.toLowerCase().includes(stQ)).slice(0, 60);
  $('stN').textContent = STK.length + ' tokens' + (stQ ? ' · ' + L.length + ' shown' : '');
  if ($('stC')) $('stC').textContent = STK.length;
  const draw = () => { $('stT').innerHTML = L.length ? L.map(x => { const d = STX.d[x.addr.toLowerCase()] || {}; return `<a class="skc" style="--bc:${brandOf(x.s)}" href="/trade/${x.addr.toLowerCase()}">${stIc(x)}<span style="min-width:0"><b>${esc(x.s)} <span class="pill ok">Official</span></b><small>${esc(x.n)}</small></span><span class="r">${d.p ? px(d.p) : '—'}<small>${d.vol ? cmp(d.vol) + ' vol' : ''}</small></span><span class="ft2"><span>${shortA(x.addr)}</span><span>Trade →</span></span></a>` }).join('') : '<div class="emp">No stock matches that search.</div>' };
  draw(); await stLoad(L); draw();
}
$('vfF').onsubmit = async e => {
  e.preventDefault(); const a = $('vfQ').value.trim(), o = $('vfR'), show = (c, h) => { o.className = 'vo ' + c; o.innerHTML = h; o.hidden = false };
  if (!ADDR.test(a)) return show('bad', '<b>That is not a valid address.</b>Paste the full 0x… contract of a token on Robinhood Chain.');
  show('', 'Checking…'); await stkList(); if (!STK.length) return show('bad', '<b>Could not load the official list.</b>Try again in a minute.');
  const hit = stkBy(a); if (hit) return show('ok', `<b>Official · ${esc(hit.s)} (${esc(hit.n)})</b>Robinhood Stock Token on Robinhood Chain, matched against Robinhood's own asset list.<br><code>${esc(hit.addr)}</code>`);
  let sym = '', name = ''; try { const r = await gt('/networks/robinhood/tokens/' + a.toLowerCase(), 60000); sym = r.data.attributes.symbol || ''; name = r.data.attributes.name || '' } catch {}
  const lk = stkLike(sym) || STK.find(x => name && x.n.length > 3 && name.toLowerCase().includes(x.n.toLowerCase()));
  if (lk) show('bad', `<b>Not the real ${esc(lk.s)}.</b>This token${sym ? ' (' + esc(sym) + ')' : ''} borrows the ${esc(lk.n)} name or ticker, but it is not the official contract.<br>Official: <code>${esc(lk.addr)}</code>`);
  else show('bad', `<b>Not a Robinhood Stock Token.</b>${sym ? esc(sym) + ' is' : 'This address is'} not on the official list. That does not make it a scam, only that it is not one of the ${STK.length} official tokens.`);
};

/* ---------- PORTFOLIO ---------- */
async function pfLoad() {
  const H = ls.get('hist', []);
  $('pfX').innerHTML = H.length ? '<table><thead><tr><th>When</th><th>Side</th><th>Token</th><th>Paid</th><th>Got</th><th></th></tr></thead><tbody>' + H.slice(0, 30).map(x => `<tr><td class="mu">${ago(x.t)} ago</td><td class="${x.side === 'buy' ? 'up' : 'dn'}">${x.side === 'buy' ? 'Buy' : 'Sell'}</td><td><a href="/trade/${x.addr}" style="text-decoration:none"><b>${esc(x.sym)}</b></a></td><td class="n">${esc(num(x.inAmt))} ${x.side === 'buy' ? esc(x.base || 'ETH') : esc(x.sym)}</td><td class="n">${esc(num(x.outAmt))} ${x.side === 'buy' ? esc(x.sym) : esc(x.base || 'ETH')}</td><td><a class="lnk" href="${EXP}/tx/${esc(x.hash)}" target="_blank" rel="noopener">Explorer</a>${window.PQ ? PQ.badge(x) : ''}</td></tr>`).join('') + '</tbody></table>' : '<div class="emp">No trades on Corvel from this browser yet.</div>';
  if (!wallet) { $('pfT').textContent = '—'; $('pfW').innerHTML = 'Connect a wallet to see your tokens.'; $('pfH').innerHTML = '<div class="emp"><button class="sb" onclick="connect()">Connect wallet</button></div>'; $('pfN').textContent = ''; return }
  $('pfW').textContent = shortA(wallet) + ' · tokens you traded or opened on Corvel'; $('pfH').innerHTML = '<div class="emp">Loading balances…</div>';
  try {
    await ethPrice(); const addrs = [...new Set(['0x5fc5360d0400a0fd4f2af552add042d716f1d168', '0x0bd7d308f8e1639fab988df18a8011f41eacad73', ...ls.get('held', []).map(x => String(x).toLowerCase())])].slice(0, 32);
    const eth = +fromUnits(await ethBal(wallet), 18), bals = await Promise.all(addrs.map(a => erc20Bal(a, wallet).catch(() => 0n)));
    const own = addrs.map((a, i) => ({ a, raw: bals[i] })).filter(x => x.raw > 0n); let info = {};
    if (own.length) { const r = await gt('/networks/robinhood/tokens/multi/' + own.map(x => x.a).join(','), 30000); (r.data || []).forEach(t => { const x = t.attributes || {}; info[String(x.address).toLowerCase()] = x }) }
    const rows = [{ sym: 'ETH', name: 'Ether', img: '/tok/ETH.png', amt: eth, p: ETHUSD, a: null }].concat(own.map(x => { const t = info[x.a] || {}; const d = t.decimals != null ? +t.decimals : 18; return { sym: t.symbol || shortA(x.a), name: t.name || '', img: logoOf(x.a, t.image_url), amt: +fromUnits(x.raw, d), p: +t.price_usd || 0, a: x.a } }));
    rows.forEach(r => r.v = r.amt * r.p); rows.sort((x, y) => y.v - x.v); const tot = rows.reduce((s, r) => s + r.v, 0);
    $('pfT').textContent = cmp(tot).replace(/\.0K/, 'K'); if ($('pfBar')) $('pfBar').innerHTML = tot ? rows.filter(r => r.v / tot > .01).map(r => `<i style="width:${(r.v / tot * 100).toFixed(1)}%;background:hsl(${hueOf(r.sym)} 70% 55%)" title="${esc(r.sym)}"></i>`).join('') : ''; $('pfN').textContent = rows.length + (rows.length === 1 ? ' token' : ' tokens');
    $('pfH').innerHTML = '<table><thead><tr><th>Token</th><th>Amount</th><th>Price</th><th>Value</th><th></th></tr></thead><tbody>' + rows.map(r => `<tr><td><span class="nm">${ic(r.sym, r.img, r.a)}<span><b>${esc(r.sym)}</b><small>${esc(r.name)}</small></span></span></td><td class="n">${num(r.amt)}</td><td class="n">${px(r.p)}</td><td class="n">${r.v ? '$' + r.v.toLocaleString('en-US', { maximumFractionDigits: 2 }) : '—'}</td><td>${r.a ? `<a class="sb" href="/trade/${r.a}">Trade</a>` : ''}</td></tr>`).join('') + '</tbody></table>';
  } catch (e) { $('pfH').innerHTML = `<div class="emp">${esc(e.message || 'Could not load balances.')}</div>` }
}
window.connect = connect;


/* ---------- orbit + sky (hero) ---------- */
window.ORB = (() => {
  const orbit = $('orbit'), sats = $('sats'), RM = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let W = 480, vis = true, last = 0, EL = []; window.__rx = 62; window.__ry = 0;
  const face = (x, b) => `<span class="cf${b ? ' b' : ''}${x.st ? ' st' : ''}"${x.bc ? ` style="--bc:${x.bc}"` : ''}>${esc(x.t)}${imgTag(x.img)}</span>`;
  const fill = L => { L = L.slice(0, 10); sats.innerHTML = L.map((x, i) => `<span class="ot${i < 4 ? ' s' : ''}"><span class="coin" style="animation-delay:-${(i * .53).toFixed(2)}s;animation-duration:${(4.2 + (i % 3) * .7).toFixed(1)}s">${[-1.5, -.5, .5, 1.5].map(z => `<i class="ce" style="transform:translateZ(${z}px)"></i>`).join('')}${face(x)}${face(x, 1)}</span></span>`).join(''); EL = [...sats.children]; frame(last) };
  new ResizeObserver(() => { W = orbit.clientWidth; frame(last) }).observe(orbit);
  function frame(t) {
    last = t; const s = t / 1000, P = 1100, rx = __rx * Math.PI / 180, ry = __ry * Math.PI / 180, cx = Math.cos(rx), sx = Math.sin(rx), cy = Math.cos(ry), sy = Math.sin(ry);
    const put = (arr, r, spd, off) => arr.forEach((el, i) => {
      const th = s * spd + off + i * 2 * Math.PI / arr.length, x = r * Math.cos(th), y = r * Math.sin(th);
      const x1 = x * cy, z1 = -x * sy, y2 = y * cx - z1 * sx, z2 = y * sx + z1 * cx, k = P / (P - z2), d = z2 / r;
      const sc = k * (.82 + .22 * d);
      el.style.transform = `translate3d(${(x1 * k).toFixed(1)}px,${(y2 * k).toFixed(1)}px,0) translate(-50%,-50%) scale(${sc.toFixed(3)})`;
      el.style.zIndex = z2 > 0 ? 60 + Math.round(d * 30) : 10 + Math.round((d + 1) * 15); el.style.opacity = (z2 > 0 ? 1 : .55 + .45 * (1 + d)).toFixed(2);
    });
    put(EL.slice(0, 4), W * .30, .32, .4); put(EL.slice(4), W * .44, -.2, 0);
  }
  const loop = t => { if (vis && VIEW === 'home') frame(t); requestAnimationFrame(loop) }; if (RM) frame(0); else requestAnimationFrame(loop);
  new IntersectionObserver(es => { vis = es[0].isIntersecting }).observe(orbit);
  const sky = $('sky'); let h = ''; for (let i = 0; i < 26; i++) { const z = Math.random() < .2 ? 2 : 1; h += `<i class="star" style="left:${(Math.random() * 100).toFixed(1)}%;top:${(Math.random() * 100).toFixed(1)}%;width:${z}px;height:${z}px;animation-delay:${(Math.random() * 4).toFixed(2)}s;animation-duration:${(2.5 + Math.random() * 3).toFixed(2)}s"></i>` } sky.innerHTML = h;
  const shoot = () => { if (!vis || VIEW !== 'home' || document.hidden) return; const m = document.createElement('i'); m.className = 'meteor'; const big = Math.random() < .3, len = big ? 140 + Math.random() * 60 : 70 + Math.random() * 60, ang = 18 + Math.random() * 22, dur = (big ? 1.1 : .8) + Math.random() * .6;
    m.style.cssText = `left:${(45 + Math.random() * 50).toFixed(1)}%;top:${(2 + Math.random() * 35).toFixed(1)}%;width:${len | 0}px;--a:${(-ang).toFixed(1)}deg;--d:${(220 + Math.random() * 160) | 0}px;animation-duration:${dur.toFixed(2)}s;${big ? 'height:2px' : ''}`; sky.appendChild(m); m.addEventListener('animationend', () => m.remove()) };
  if (!RM) { const next = () => { shoot(); if (Math.random() < .25) setTimeout(shoot, 220); setTimeout(next, 900 + Math.random() * 1800) }; setTimeout(next, 1500) }
  const o3d = $('o3d'), o3f = $('o3f'); let tx = 0, ty = 0, gx = 0, gy = 0, gyro = false;
  if (matchMedia('(hover:hover)').matches) addEventListener('pointermove', e => { if (VIEW !== 'home') return; const r = orbit.getBoundingClientRect(); tx = Math.max(-1, Math.min(1, (e.clientX - r.left - r.width / 2) / r.width * 2)); ty = Math.max(-1, Math.min(1, (e.clientY - r.top - r.height / 2) / r.height * 2)) }, { passive: true });
  addEventListener('deviceorientation', e => { if (e.gamma == null) return; gyro = true; tx = Math.max(-1, Math.min(1, e.gamma / 25)); ty = Math.max(-1, Math.min(1, ((e.beta || 45) - 45) / 25)) }, { passive: true });
  const tilt = t => { const s = t / 1000, ix = Math.sin(s * .5) * .35, iy = Math.cos(s * .4) * .25; gx += (tx + ix - gx) * .06; gy += (ty + iy - gy) * .06; __rx = 62 - gy * 8; __ry = gx * 12; o3d.style.transform = o3f.style.transform = `rotateX(${__rx.toFixed(2)}deg) rotateY(${__ry.toFixed(2)}deg)` };
  if (!RM) { const tl = t => { if (vis && VIEW === 'home') tilt(t); requestAnimationFrame(tl) }; requestAnimationFrame(tl) } else o3d.style.transform = o3f.style.transform = 'rotateX(62deg)';
  const MIX = { m: [], s: [] }; const mix = (L, k) => { MIX[k] = L; fill([...MIX.m.slice(0, 4), ...MIX.s.slice(0, 6), ...MIX.m.slice(4)]) };
  return { fill, mix };
})();

/* ---------- 3d: wave field + card tilt ---------- */
(() => {
  const cv = $('wave'); if (!cv || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const cx = cv.getContext('2d'); let w = 0, h = 0, dpr = 1, vis = true, mx = 0;
  const COLS = 90, ROWS = 36;
  const size = () => { dpr = Math.min(2, devicePixelRatio || 1); w = cv.clientWidth; h = cv.clientHeight; cv.width = w * dpr; cv.height = h * dpr };
  new ResizeObserver(size).observe(cv); size();
  new IntersectionObserver(es => { vis = es[0].isIntersecting }).observe(cv);
  addEventListener('pointermove', e => { mx = e.clientX / innerWidth - .5 }, { passive: true });
  const draw = t => {
    requestAnimationFrame(draw); if (!vis || VIEW !== 'home' || !w) return;
    const s = t / 1000, f = Math.min(w, 900) * .9, camY = 120, hz = h * .08;
    cx.setTransform(dpr, 0, 0, dpr, 0, 0); cx.clearRect(0, 0, w, h);
    for (let r = 0; r < ROWS; r++) {
      const z = 220 + r * 30, k = f / z, a = Math.max(0, 1 - r / ROWS);
      for (let c = 0; c < COLS; c++) {
        const x = (c - COLS / 2) * 24 + mx * 60 * (1 - r / ROWS);
        const y = Math.sin(c * .22 + s * 1.1) * 18 + Math.cos(r * .35 + s * .8) * 22 + Math.sin((c + r) * .12 - s * .6) * 12;
        const sx = w / 2 + x * k, sy = hz + (camY - y) * k * .9;
        if (sx < -4 || sx > w + 4 || sy < -4 || sy > h + 4) continue;
        const lift = (y + 52) / 104, rad = Math.max(.5, 1.7 * k);
        cx.fillStyle = `rgba(${77 + lift * 80 | 0},${134 + lift * 70 | 0},255,${(a * (.25 + .6 * lift)).toFixed(3)})`;
        cx.fillRect(sx - rad / 2, sy - rad / 2, rad, rad);
      }
    }
  };
  requestAnimationFrame(draw);
})();
(() => {
  if (!matchMedia('(hover:hover)').matches || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const sel = '.stc,#hcard,#hBoard,.idx li,.nums>div,.faq details,.bx,.wmc,.qc';
  document.addEventListener('pointermove', e => {
    const el = e.target.closest && e.target.closest(sel); if (el) el.classList.add('tilt'); document.querySelectorAll('.tilt.on').forEach(o => { if (o !== el) { o.classList.remove('on'); o.style.transform = '' } });
    if (!el) return; const r = el.getBoundingClientRect(), px = (e.clientX - r.left) / r.width, py = (e.clientY - r.top) / r.height, m = Math.min(1, 380 / Math.max(r.width, r.height));
    el.classList.add('on'); el.style.setProperty('--gx', px * 100 + '%'); el.style.setProperty('--gy', py * 100 + '%');
    el.style.transform = `perspective(900px) rotateX(${((.5 - py) * 8 * m).toFixed(2)}deg) rotateY(${((px - .5) * 10 * m).toFixed(2)}deg) translateZ(0)`;
  }, { passive: true });
})();

/* ---------- boot ---------- */
// warm up WalletConnect early on browsers without an injected wallet, so Connect opens instantly
if (CFG.walletConnectProjectId) setTimeout(() => { if (!walletList().length && !AK) { const go = () => wcInit().catch(() => {}); 'requestIdleCallback' in window ? requestIdleCallback(go, { timeout: 2500 }) : setTimeout(go, 800) } }, 600);
stHome(); ethPrice(); route();
PAY.forEach(x => { if (!isNat(x)) rpc('eth_call', [{ to: x.addr, data: '0x313ce567' }, 'latest']).then(r => { const d = parseInt(r, 16); if (d > 0 && d < 40) x.dec = d }).catch(() => {}) });
if (ls.get('lastW', '') && window.ethereum) window.ethereum.request({ method: 'eth_accounts' }).then(a => { if (a && a[0]) { wProv = window.ethereum; wallet = a[0]; wUI() } }).catch(() => {});
