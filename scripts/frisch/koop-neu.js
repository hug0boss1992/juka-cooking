// Kooperationsseite: Zahlen zählen einmal hoch, sobald sie ins Bild kommen; die Balken wachsen mit.
// Die echten Werte stehen im HTML. Ohne JavaScript oder bei „weniger Bewegung“ stehen sie sofort da.
if (!matchMedia('(prefers-reduced-motion: reduce)').matches && 'IntersectionObserver' in window) {
  document.documentElement.classList.add('js-zahlen');
  const zahl = /\d{1,3}(?:\.\d{3})+|\d+(?:,\d+)?/g; // 21.417 · 4,8 · 3
  const zaehlen = (n) => {
    const knoten = n.firstChild; if (knoten?.nodeType !== 3) return; const ziel = knoten.data, t0 = performance.now(), dauer = 1100;
    const bild = (now) => {
      const q = Math.min(1, (now - t0) / dauer); if (q === 1) { knoten.data = ziel; return; } const e = 1 - Math.pow(1 - q, 4);
      knoten.data = ziel.replace(zahl, (z) => { const st = (z.split(',')[1] || '').length; return (parseFloat(z.replace(/\./g, '').replace(',', '.')) * e).toLocaleString('de-DE', { minimumFractionDigits: st, maximumFractionDigits: st }); });
      requestAnimationFrame(bild);
    }; requestAnimationFrame(bild);
  };
  const io = new IntersectionObserver((es) => { for (const e of es) if (e.isIntersecting) { io.unobserve(e.target); e.target.classList.add('da'); for (const n of e.target.querySelectorAll('strong, .mk-big')) zaehlen(n); } }, { threshold: 0.35 });
  for (const n of document.querySelectorAll('.mk-stat, .mk-audience .mk-card')) io.observe(n);
}
