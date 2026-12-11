/* Corvel motion layer: scroll progress, cursor glow, word scramble, count-ups,
   price flashes, magnetic buttons and a lattice field for the quantum sections.
   Everything respects prefers-reduced-motion. */
'use strict';
(() => {
  const RM = matchMedia('(prefers-reduced-motion: reduce)').matches, HOVER = matchMedia('(hover:hover)').matches;
  const $$ = (s, r) => [...(r || document).querySelectorAll(s)];

  /* scroll progress */
  const prog = document.getElementById('prog');
  const onScroll = () => { const h = document.documentElement.scrollHeight - innerHeight; prog.style.transform = `scaleX(${h > 0 ? Math.min(1, scrollY / h) : 0})` };
  addEventListener('scroll', onScroll, { passive: true }); addEventListener('resize', onScroll); onScroll();

  if (RM) return;

  /* cursor glow */
  const glow = document.getElementById('glow');
  if (HOVER) { let x = -999, y = -999, gx = x, gy = y; addEventListener('pointermove', e => { x = e.clientX; y = e.clientY }, { passive: true }); const t = () => { gx += (x - gx) * .12; gy += (y - gy) * .12; glow.style.transform = `translate3d(${gx - 320}px,${gy - 320}px,0)`; requestAnimationFrame(t) }; requestAnimationFrame(t) }

  /* hero word scramble */
  const hw = document.getElementById('hw');
  if (hw) {
    const words = ['moving.', 'pumping.', 'trending.', 'running.'], CH = '!<>-_/[]{}=+*^?#01';
    let wi = 0;
    const scramble = to => { const from = hw.textContent, n = Math.max(from.length, to.length), q = []; for (let i = 0; i < n; i++) q.push({ f: from[i] || '', t: to[i] || '', s: Math.random() * 14 | 0, e: (Math.random() * 14 | 0) + 14 }); let fr = 0;
      const step = () => { let out = '', done = 0; for (const c of q) { if (fr >= c.e) { done++; out += c.t } else if (fr >= c.s) out += `<span class="sc">${CH[Math.random() * CH.length | 0]}</span>`; else out += c.f } hw.innerHTML = out; if (done < q.length) { fr++; requestAnimationFrame(step) } }; step() };
    setInterval(() => { if (document.hidden || VIEW !== 'home') return; wi = (wi + 1) % words.length; scramble(words[wi]) }, 3600);
  }

  /* count-up on stat numbers */
  const parse = t => { const m = String(t).match(/^(\$?)([\d.,]+)\s*([KMB]?)(.*)$/); return m ? { pre: m[1], v: parseFloat(m[2].replace(/,/g, '')), suf: m[3], rest: m[4], dec: (m[2].split('.')[1] || '').length } : null };
  $$('.nums b').forEach(el => {
    let busy = false; new MutationObserver(() => {
      if (busy) return; const p = parse(el.textContent); if (!p || !isFinite(p.v)) return; busy = true; const t0 = performance.now(), D = 1100;
      const f = now => { const k = Math.min(1, (now - t0) / D), e = 1 - Math.pow(1 - k, 3); el.textContent = p.pre + (p.v * e).toFixed(p.dec) + p.suf + p.rest; if (k < 1) requestAnimationFrame(f); else setTimeout(() => busy = false, 50) };
      requestAnimationFrame(f);
    }).observe(el, { childList: true, characterData: true, subtree: true });
  });

  /* price flashes on live lists */
  const last = new Map();
  const watch = (id, rowSel, keyOf, priceOf) => { const root = document.getElementById(id); if (!root) return; new MutationObserver(() => { $$(rowSel, root).forEach(r => { const k = keyOf(r), p = priceOf(r); if (!k || !isFinite(p)) return; const o = last.get(id + k); last.set(id + k, p); if (o == null || o === p) return; r.classList.remove('fl-u', 'fl-d'); void r.offsetWidth; r.classList.add(p > o ? 'fl-u' : 'fl-d') }) }).observe(root, { childList: true }) };
  const num = s => { s = String(s || '').replace(/[$,]/g, ''); const m = s.match(/^0\.0([₀-₉]+)(\d+)/); if (m) { const z = +[...m[1]].map(c => '₀₁₂₃₄₅₆₇₈₉'.indexOf(c)).join(''); return parseFloat('0.' + '0'.repeat(z + 1) + m[2]) } return parseFloat(s) };
  watch('lst', '.lr', r => r.dataset.a, r => num((r.querySelector('.r b') || {}).textContent));
  watch('hBoard', '.brow', r => r.getAttribute('href'), r => num((r.querySelector('.r b') || {}).textContent));
  watch('ppL', 'tr[data-c]', r => r.dataset.c, r => num((r.children[1] || {}).textContent));

  /* magnetic buttons */
  if (HOVER) document.addEventListener('pointermove', e => {
    $$('.mag.on').forEach(b => { if (!b.contains(e.target)) { b.classList.remove('on'); b.style.transform = '' } });
    const b = e.target.closest && e.target.closest('.mag'); if (!b) return; const r = b.getBoundingClientRect();
    b.classList.add('on'); b.style.transform = `translate(${((e.clientX - r.left) / r.width - .5) * 10}px,${((e.clientY - r.top) / r.height - .5) * 8}px)`;
  }, { passive: true });

  /* lattice field: points of a skewed 2D lattice drifting, linked when close (a nod to lattice crypto) */
  $$('canvas.lat').forEach(cv => {
    const g = cv.getContext('2d'); let w = 0, h = 0, pts = [], vis = false, mx = -1e4, my = -1e4;
    const size = () => { const d = Math.min(2, devicePixelRatio || 1); w = cv.clientWidth; h = cv.clientHeight; cv.width = w * d; cv.height = h * d; g.setTransform(d, 0, 0, d, 0, 0);
      pts = []; const s = 46; for (let j = -1; j * s * .87 < h + s; j++) for (let i = -1; i * s < w + s; i++) pts.push({ bx: i * s + (j % 2) * s / 2, by: j * s * .87, ph: Math.random() * 6.28 }) };
    new ResizeObserver(size).observe(cv); size();
    new IntersectionObserver(es => vis = es[0].isIntersecting).observe(cv);
    cv.parentElement.addEventListener('pointermove', e => { const r = cv.getBoundingClientRect(); mx = e.clientX - r.left; my = e.clientY - r.top }, { passive: true });
    cv.parentElement.addEventListener('pointerleave', () => { mx = my = -1e4 });
    const draw = t => {
      requestAnimationFrame(draw); if (!vis || !w) return; const s = t / 1000; g.clearRect(0, 0, w, h);
      for (const p of pts) { p.x = p.bx + Math.sin(s * .6 + p.ph) * 6; p.y = p.by + Math.cos(s * .5 + p.ph) * 6; const d = Math.hypot(p.x - mx, p.y - my); p.k = d < 160 ? 1 - d / 160 : 0 }
      g.lineWidth = 1;
      for (let i = 0; i < pts.length; i++) { const a = pts[i]; for (let j = i + 1; j < pts.length; j++) { const b = pts[j], dx = a.x - b.x, dy = a.y - b.y, d2 = dx * dx + dy * dy; if (d2 > 3300) continue; const al = .07 + Math.max(a.k, b.k) * .45; g.strokeStyle = `rgba(77,134,255,${al.toFixed(3)})`; g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); g.stroke() } }
      for (const p of pts) { const r = 1.2 + p.k * 2.4; g.fillStyle = p.k ? `rgba(156,192,255,${(.4 + p.k * .6).toFixed(2)})` : 'rgba(120,150,230,.35)'; g.fillRect(p.x - r / 2, p.y - r / 2, r, r) }
    };
    requestAnimationFrame(draw);
  });
})();
