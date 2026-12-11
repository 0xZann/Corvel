/* Corvel AI (Gemini via /api/ai, sealed by the PQ tunnel when it is on).
   1. "Check with AI" on every token: a plain-language read of contract safety, holders, liquidity and flow.
   2. Assistant: type "beli CASHCAT 0.01 ETH" or "long PONS $20 2x" and the order form is filled in for you.
   Nothing is ever executed by the AI: you still review and confirm every order. */
'use strict';
window.AI = (() => {
  const lang = 'en'; // match the rest of Corvel; commands in any language still work
  const T = lang === 'id' ? {
    check: 'Cek token pakai AI', checking: 'AI lagi baca data token…', again: 'Cek ulang', risk: { low: 'Risiko rendah', medium: 'Risiko sedang', high: 'Risiko tinggi', unknown: 'Data kurang' },
    note: 'AI bisa salah. Ini rangkuman data, bukan nasihat keuangan.', ph: 'Contoh: beli CASHCAT 0.01 ETH · long PONS $20 2x · cek HOOKR', title: 'Asisten Corvel', hi: 'Ketik apa yang mau lu lakuin. Gue isiin formnya, lu tinggal konfirmasi.', fill: 'Isi form', notFound: 'Token itu belum ketemu di Robinhood Chain.', noPerp: 'Belum ada pasar perps buat token itu.', send: 'Kirim'
  } : {
    check: 'Check with AI', checking: 'AI is reading the token data…', again: 'Check again', risk: { low: 'Low risk', medium: 'Medium risk', high: 'High risk', unknown: 'Not enough data' },
    note: 'AI can be wrong. This is a data summary, not financial advice.', ph: 'e.g. buy CASHCAT 0.01 ETH · long PONS $20 2x · check HOOKR', title: 'Corvel Agent', hi: 'Tell me what you want to do. I fill in the form, you confirm.', fill: 'Fill the form', notFound: "Couldn't find that token on Robinhood Chain.", noPerp: 'No perp market for that token yet.', send: 'Send'
  };
  const call = async q => { const { status, body } = await apiGet('ai', Object.assign({ lang }, q)); if (status !== 200) throw new Error(body.error || 'AI unavailable'); return body };

  /* ---------- token read ---------- */
  let cur = null, auto = false;
  function token(t) { cur = t && t.addr; const c = $('aiC'); if (!c) return; if (!t) { c.hidden = true; return } c.hidden = false; c.innerHTML = `<button class="aib" id="aiGo"><i>✦</i>${T.check}</button>`; $('aiGo').onclick = () => check(t.addr); if (auto) { auto = false; check(t.addr) } }
  async function check(a) {
    const c = $('aiC'); c.innerHTML = `<div class="aiw"><i class="aisp"></i>${T.checking}</div>`;
    try {
      const r = await call({ mode: 'check', address: a }); if (cur !== a) return;
      c.innerHTML = `<div class="aih"><span class="pill ${r.risk === 'low' ? 'ok' : r.risk === 'medium' ? 'wn' : r.risk === 'high' ? 'bad' : ''}">${esc(T.risk[r.risk] || r.risk)}</span><small class="mu">✦ Gemini</small></div><b class="aihl">${esc(r.headline)}</b><ul class="aiul">${r.points.map(p => `<li>${esc(p)}</li>`).join('')}</ul>${r.watch ? `<p class="aiwt">${esc(r.watch)}</p>` : ''}<div class="aif"><span class="fine2">${T.note}</span><button class="sb ghost" id="aiRe">${T.again}</button></div>`;
      $('aiRe').onclick = () => check(a);
    } catch (e) { if (cur === a) { c.innerHTML = `<div class="aiw">${esc(e.message)}</div><button class="sb ghost" id="aiRe">${T.again}</button>`; $('aiRe').onclick = () => check(a) } }
  }

  /* ---------- assistant ---------- */
  const box = document.createElement('div');
  box.innerHTML = `<button class="aifab" id="aiF" aria-label="${T.title}"><i>✦</i><span>Talk with Agent</span></button>
    <div class="aish" id="aiS" hidden><div class="aisc"><div class="t"><b>${T.title}</b><button id="aiX" aria-label="Close">✕</button></div><div class="aim" id="aiM"><div class="aib2">${T.hi}</div></div><form class="aiin" id="aiForm"><input id="aiQ" maxlength="200" placeholder="${T.ph}" autocomplete="off"><button class="sb" type="submit">${T.send}</button></form><p class="fine2">${T.note}</p></div></div>`;
  document.body.appendChild(box);
  const openS = () => { $('aiS').hidden = false; setTimeout(() => $('aiQ').focus(), 50) }, closeS = () => $('aiS').hidden = true;
  $('aiF').onclick = () => $('aiS').hidden ? openS() : closeS(); $('aiX').onclick = closeS; $('aiS').onclick = e => { if (e.target === $('aiS')) closeS() };
  const msg = (h, me) => { const d = document.createElement('div'); d.className = me ? 'aime' : 'aib2'; d.innerHTML = h; $('aiM').appendChild(d); $('aiM').scrollTop = 1e9; return d };
  $('aiForm').onsubmit = async e => {
    e.preventDefault(); const q = $('aiQ').value.trim(); if (!q) return; $('aiQ').value = ''; msg(esc(q), true);
    const w = msg(`<i class="aisp"></i>`);
    try {
      const r = await call({ mode: 'ask', text: q }); w.innerHTML = esc(r.reply || '');
      if (['buy', 'sell', 'long', 'short', 'check'].includes(r.action) && r.token) { const b = document.createElement('button'); b.className = 'sb'; b.textContent = T.fill + ' →'; b.style.marginTop = '8px'; b.onclick = () => act(r, w); w.appendChild(document.createElement('br')); w.appendChild(b) }
    } catch (err) { w.textContent = err.message }
  };

  async function resolve(sym) {
    if (ADDR.test(sym)) return sym.toLowerCase(); const t = tkN(sym);
    const pick = L => L.filter(x => tkN(x.sym) === t).sort((a, b) => b.liq - a.liq)[0];
    let x = pick([...(S.rows || []), ...(window.__trend || [])]);
    if (!x) { try { x = pick(pools(await gt('/search/pools?query=' + encodeURIComponent(sym) + '&network=robinhood&' + INC, 30000))) } catch {} }
    if (!x) { await stkList(); const s = STK.find(k => tkN(k.s) === t); if (s) return s.addr.toLowerCase() }
    return x ? x.addr : null;
  }
  const waitFor = async f => { for (let i = 0; i < 60; i++) { if (f()) return true; await sleep(150) } return false };
  async function act(r, w) {
    closeS();
    if (r.action === 'long' || r.action === 'short') {
      nav('/perps'); await waitFor(() => window.PERPS && PERPS.count()); const m = PERPS.find(r.token); if (!m) return toast(T.title, T.noPerp, 'r');
      nav('/perps/' + m.coin); await sleep(300); const usd = r.unit === 'ETH' || r.unit === 'WETH' ? r.amount * (ETHUSD || 0) : r.amount;
      return PERPS.prefill({ side: r.action, size: usd || 0, lev: r.leverage || 0 });
    }
    const a = await resolve(r.token); if (!a) return toast(T.title, T.notFound, 'r');
    if (r.action === 'check') { auto = true; nav('/trade/' + a); setP('chart'); return }
    nav('/trade/' + a); setP('chart'); await waitFor(() => S.tok && S.tok.addr === a);
    setSide(r.action);
    if (r.action === 'buy') { const i = PAY.findIndex(p => p.sym === (r.unit === 'USD' ? 'USDG' : r.unit)); if (i >= 0) setBase(i); if (r.amount > 0) $('amt').value = String(r.amount) }
    else { await balRefresh(); if (r.unit === 'PERCENT' && r.amount > 0) $('amt').value = fromUnits(S.bal.tok * BigInt(Math.min(100, Math.round(r.amount))) / 100n, S.tok.dec); else if (r.amount > 0) $('amt').value = String(r.amount) }
    requote(); if (matchMedia('(max-width:760px)').matches) { $('fxT').textContent = (S.side === 'buy' ? 'Buy ' : 'Sell ') + S.tok.sym; $('term').classList.add('sheet') }
    toast(T.title, esc(r.reply || ''), 'g');
  }
  return { token, check };
})();
