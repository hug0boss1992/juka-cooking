// Aufgefrischte Startseite: Aufbau, Farben, Schrift und Inhalte wie juka-cooking.de. Räumlich sind nur ihre echten Fotos:
// 1. drei Rezeptfotos als Fächer im Kopfbereich, 2. Karten richten sich beim Scrollen auf, 3. der Kopfbereich bleibt in der Tiefe zurück.
const root = document.documentElement;
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const ease = (t) => 1 - Math.pow(1 - clamp(t), 3);

// ---- Karten und Kopfbereich ------------------------------------------------------------------------------------------
const hero = document.querySelector('.hero'), heroInner = document.querySelector('.profile');
const SEL = '.top-recipes-grid a, .feed-grid a, .rz-grid a, .lust-grid a, .partner-products a';
const cards = new Map(); // a-Element -> aktueller Wert 0 (liegt) … 1 (steht)
const addCards = (scope) => { for (const a of scope.querySelectorAll(SEL)) if (!cards.has(a)) { cards.set(a, reduced ? 1 : 0); if (!reduced) a.style.setProperty('--auf', 0); } };
let wake = () => {};
if (!reduced) {
  root.classList.add('tiefe');
  if (hero) {
  const measure = () => root.style.setProperty('--kopf-top', Math.min(0, innerHeight - hero.offsetHeight) + 'px');
  measure(); addEventListener('resize', measure); new ResizeObserver(measure).observe(hero);
  }
  let running = false;
  const step = () => {
    let busy = false; const vh = innerHeight;
    if (hero) {
    const gone = clamp(scrollY / Math.max(1, hero.offsetHeight));
    heroInner.style.transform = gone > 0.001 ? `translate3d(0, ${(gone * 26).toFixed(1)}px, 0) scale(${(1 - gone * 0.07).toFixed(4)})` : '';
    heroInner.style.opacity = gone > 0.001 ? (1 - gone * 0.75).toFixed(3) : '';
    }
    for (const [a, v] of cards) {
      const li = a.parentElement; const r = li.getBoundingClientRect(); if (r.width === 0) continue;
      if (r.top > vh * 1.3 && v === 0) continue;
      const col = r.left / innerWidth; // benachbarte Karten folgen leicht versetzt
      const ziel = ease((vh * 1.02 - r.top - col * vh * 0.1) / (vh * 0.42));
      let n = v + (ziel - v) * 0.14; if (Math.abs(ziel - n) < 0.002) n = ziel; else busy = true;
      if (n !== v) { cards.set(a, n); a.style.setProperty('--auf', n.toFixed(3)); }
    }
    if (busy) requestAnimationFrame(step); else running = false;
  };
  wake = () => { if (!running) { running = true; requestAnimationFrame(step); } };
  addEventListener('scroll', wake, { passive: true }); addEventListener('resize', wake);
  for (const g of document.querySelectorAll('.feed-grid')) new MutationObserver(() => { addCards(g); wake(); }).observe(g, { childList: true });
  for (const t of ['click', 'input', 'change']) addEventListener(t, () => setTimeout(wake, 30));
  { // Karten reagieren auf echte Mausbewegung (manche Browser melden „keine Maus“, obwohl eine da ist)
    const sel = SEL;
    document.addEventListener('pointermove', (e) => { if (e.pointerType !== 'mouse') return; const a = e.target.closest?.(sel); if (!a) return; if (!a.classList.contains('maus')) { a.classList.add('maus'); a.parentElement.parentElement.classList.add('hat-maus'); } const r = a.parentElement.getBoundingClientRect(); a.style.setProperty('--nx', (((e.clientX - r.left) / r.width - 0.5) * 9).toFixed(2) + 'deg'); a.style.setProperty('--ny', (((e.clientY - r.top) / r.height - 0.5) * -7).toFixed(2) + 'deg'); }, { passive: true });
    document.addEventListener('pointerout', (e) => { const a = e.target.closest?.(sel); if (a && !a.contains(e.relatedTarget)) { a.style.removeProperty('--nx'); a.style.removeProperty('--ny'); a.classList.remove('maus'); a.parentElement.parentElement.classList.remove('hat-maus'); } });
  }
}
addCards(document); wake();

// ---- Weicher Seitenwechsel: das angetippte Rezeptfoto wächst in die Rezeptseite hinein und beim Zurückgehen wieder zurück.
// Nur in Browsern, die das können (View Transitions); sonst öffnet die Seite ganz normal.
if (!reduced && 'onpagereveal' in window) {
  const markiere = (bild) => { if (!bild) return; for (const b of document.querySelectorAll('[style*="view-transition-name"]')) b.style.viewTransitionName = ''; bild.style.viewTransitionName = 'rezeptfoto'; };
  document.addEventListener('click', (e) => { const a = e.target.closest?.('.top-recipes-grid a, .rz-grid a, .faecher a.mitte'); if (a && /\/rezepte\/[^/]+\.html$/.test(a.pathname)) markiere(a.querySelector('img')); }, true);
  const raeumen = () => { for (const b of document.querySelectorAll('[style*="view-transition-name"]')) b.style.viewTransitionName = ''; };
  addEventListener('pagereveal', (e) => {
    if (document.querySelector('.rn-cover')) return; // Rezeptseite: Ziel steht im Stylesheet
    if (!e.viewTransition) { raeumen(); return; }
    const von = navigation.activation?.from?.url?.split('#')[0];
    const a = von && [...document.querySelectorAll('.top-recipes-grid a, .rz-grid a, .faecher a.mitte')].find((x) => x.href === von && x.offsetParent);
    if (a) markiere(a.querySelector('img')); else raeumen();
    e.viewTransition.finished.catch(() => {}).then(raeumen);
  });
  // Bricht der Browser einen Übergang ab (z. B. Zielseite ohne Übergang), ist das kein Fehler
  const still = (t) => { if (!t) return; for (const k of ['finished', 'ready', 'updateCallbackDone']) t[k]?.catch(() => {}); };
  addEventListener('pageswap', (e) => still(e.viewTransition)); addEventListener('pagereveal', (e) => still(e.viewTransition));
  addEventListener('unhandledrejection', (e) => { if (e.reason?.name === 'InvalidStateError' && /ViewTransition|Transition was/.test(e.reason.message)) e.preventDefault(); });
}

// ---- Kräuter- und Pfefferkrümel folgen der Maus – nur oben im Kopfbereich der Startseite, nur mit Maus, nie bei „weniger Bewegung“.
// In der Vorschau abschaltbar: Schalter in der Fußzeile oder ?kruemel=aus.
const feld = document.body.id === 'start' && document.querySelector('.hero .faecher') && hero; // nur Startseite
const wahl = new URLSearchParams(location.search).get('kruemel'); // ?kruemel=an erzwingt den Effekt auch ohne erkannte Maus (zum Prüfen)
// Start erst bei der ersten echten Mausbewegung: manche Browser melden „keine Maus“, obwohl eine da ist.
const kruemelStart = () => {
  if (wahl) { try { sessionStorage.setItem('kruemel', wahl); } catch { /* egal */ } }
  let an = (() => { try { return sessionStorage.getItem('kruemel') !== 'aus'; } catch { return true; } })();
  const c = document.createElement('canvas'); c.className = 'kruemel'; c.setAttribute('aria-hidden', 'true'); feld.prepend(c); const x = c.getContext('2d');
  const FARBEN = ['#3e593f', '#6f8a57', '#829962', '#8a4c32', '#b77956', '#2b3327'];
  let teile = [], W = 0, H = 0, lx = null, ly = null, weg = 0, raf = 0, zuletzt = 0;
  const mass = () => { const d = Math.min(devicePixelRatio || 1, 2); W = feld.clientWidth; H = feld.clientHeight; c.width = W * d; c.height = H * d; x.setTransform(d, 0, 0, d, 0, 0); };
  mass(); new ResizeObserver(mass).observe(feld);
  const lauf = (jetzt) => {
    const dt = Math.min(0.04, (jetzt - zuletzt) / 1000 || 0.016); zuletzt = jetzt; x.clearRect(0, 0, W, H);
    teile = teile.filter((t) => (t.alter += dt) < t.leben);
    for (const t of teile) {
      t.vy += 210 * dt; t.vx *= 1 - 1.6 * dt; t.x += t.vx * dt; t.y += t.vy * dt; t.w += t.dw * dt;
      const q = t.alter / t.leben; x.globalAlpha = (q < 0.15 ? q / 0.15 : 1 - (q - 0.15) / 0.85) * 0.95;
      x.save(); x.translate(t.x, t.y); x.rotate(t.w); x.fillStyle = t.f;
      if (t.rund) { x.beginPath(); x.arc(0, 0, t.g * 0.45, 0, 6.283); x.fill(); } else { x.beginPath(); x.ellipse(0, 0, t.g, t.g * 0.36, 0, 0, 6.283); x.fill(); }
      x.restore();
    }
    x.globalAlpha = 1; raf = teile.length ? requestAnimationFrame(lauf) : 0;
  };
  addEventListener('pointermove', (e) => {
    if (!an || e.pointerType === 'touch') return; const r = feld.getBoundingClientRect(), px = e.clientX - r.left, py = e.clientY - r.top;
    if (!e.target.closest?.('.hero')) { lx = null; return; } // nur solange die Maus wirklich über dem Kopfbereich ist, nicht über dem Blatt darüber
    if (lx !== null) {
      const dx = px - lx, dy = py - ly, d = Math.hypot(dx, dy); weg += d;
      while (weg > 12 && teile.length < 140) { weg -= 12; const k = Math.random(); teile.push({ x: px - dx * k + (Math.random() - 0.5) * 10, y: py - dy * k + (Math.random() - 0.5) * 10, vx: dx * 1.4 + (Math.random() - 0.5) * 70, vy: dy * 1.2 - 40 - Math.random() * 60, w: Math.random() * 6.3, dw: (Math.random() - 0.5) * 9, g: 3 + Math.random() * 4.5, rund: Math.random() < 0.3, f: FARBEN[Math.floor(Math.random() * FARBEN.length)], alter: 0, leben: 1.1 + Math.random() * 0.9 }); }
      if (weg > 12) weg = 0;
    }
    lx = px; ly = py; if (!raf && teile.length) { zuletzt = performance.now(); raf = requestAnimationFrame(lauf); }
  }, { passive: true });
  const fuss = document.querySelector('.vorschau-hinweis');
  if (fuss) { const b = document.createElement('button'); b.type = 'button'; b.className = 'kruemel-schalter'; const text = () => { b.textContent = an ? 'Krümel an der Maus: an' : 'Krümel an der Maus: aus'; b.setAttribute('aria-pressed', String(an)); }; text(); b.addEventListener('click', () => { an = !an; try { sessionStorage.setItem('kruemel', an ? 'an' : 'aus'); } catch { /* egal */ } text(); }); fuss.append(' · ', b); }
};
if (feld && !reduced) {
  if (wahl === 'an' || matchMedia('(hover: hover) and (pointer: fine)').matches) kruemelStart();
  else { const erste = (e) => { if (e.pointerType !== 'mouse') return; removeEventListener('pointermove', erste); kruemelStart(); }; addEventListener('pointermove', erste, { passive: true }); }
}

// ---- Empfehlungen als Karten: Die vier Karten bleiben an ihrem Platz. Die gewählte hebt sich an, darunter klappt ein Fenster
// mit ihren Produkten in 3D auf (Kadir, 18.12.2026: kein Umspringen, kein Überblenden). Ohne JavaScript öffnet die Karte wie ein normales <details>.
// Handy (Justyna, 25.12.2026): Empfehlungen in der alten Listenform statt Karten, und direkt beim Öffnen der Seite sichtbar –
// dafür rückt der Foto-Fächer aus dem Kopfbereich unter die Empfehlungen.
if (matchMedia('(max-width: 36rem)').matches) {
  document.querySelector('.partner-list.kacheln')?.classList.remove('kacheln');
  const box = document.querySelector('.hero .faecher-box'), emp = document.querySelector('#empfehlungen');
  if (box && emp) { const u = document.createElement('section'); u.className = 'wrap faecher-unten'; u.append(box); emp.after(u); }
}
const kacheln = document.querySelector('.partner-list.kacheln');
if (kacheln) {
  const alle = [...kacheln.querySelectorAll('details.partner')];
  const fenster = document.createElement('div'), huelle = document.createElement('div'), innen = document.createElement('div');
  fenster.className = 'partner-fenster'; fenster.id = 'partner-fenster'; fenster.hidden = true; huelle.className = 'partner-fenster-huelle'; innen.className = 'partner-fenster-innen';
  huelle.append(innen); fenster.append(huelle); kacheln.after(fenster); kacheln.classList.add('mit-fenster');
  const inhalt = new Map(alle.map((d) => [d, d.querySelector('.partner-content')]));
  for (const d of alle) { const k = d.querySelector('summary'); k.setAttribute('aria-controls', 'partner-fenster'); k.setAttribute('aria-expanded', 'false'); }
  let offen = null, uhr = 0;
  const zeiger = (d) => { const r = d.getBoundingClientRect(), k = kacheln.getBoundingClientRect(); fenster.style.setProperty('--zeiger', (r.left + r.width / 2 - k.left).toFixed(1) + 'px'); };
  const zurueck = (d) => { d.append(inhalt.get(d)); d.classList.remove('gewaehlt'); d.querySelector('summary').setAttribute('aria-expanded', 'false'); };
  const herein = (d) => { innen.append(inhalt.get(d)); d.classList.add('gewaehlt'); d.querySelector('summary').setAttribute('aria-expanded', 'true'); zeiger(d); };
  function waehle(d) {
    clearTimeout(uhr); const alt = offen, ziel = alt === d ? null : d;
    if (!alt) { // öffnen
      offen = ziel; herein(ziel); fenster.hidden = false; void fenster.offsetHeight; fenster.classList.add('auf'); wake();
      requestAnimationFrame(() => { const r = (kacheln.closest('section') || kacheln).getBoundingClientRect(); const oben = r.top - (innerWidth < 576 ? 8 : 70); if (Math.abs(oben) > 40) scrollTo({ top: scrollY + oben, behavior: reduced ? 'auto' : 'smooth' }); }); // Überschrift und Karten bleiben im Bild
    } else if (!ziel) { // schließen
      offen = null; fenster.classList.remove('auf'); alt.classList.remove('gewaehlt'); alt.querySelector('summary').setAttribute('aria-expanded', 'false');
      uhr = setTimeout(() => { zurueck(alt); fenster.hidden = true; }, reduced ? 0 : 420);
    } else { // wechseln: Inhalt kippt kurz weg, der neue klappt auf
      offen = ziel; alt.classList.remove('gewaehlt'); alt.querySelector('summary').setAttribute('aria-expanded', 'false'); ziel.classList.add('gewaehlt'); zeiger(ziel); fenster.classList.add('wechsel');
      uhr = setTimeout(() => { zurueck(alt); herein(ziel); void innen.offsetHeight; fenster.classList.remove('wechsel'); wake(); }, reduced ? 0 : 190);
    }
  }
  kacheln.addEventListener('click', (e) => { const k = e.target.closest('summary'); if (!k || !kacheln.contains(k)) return; e.preventDefault(); waehle(k.parentElement); });
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && offen && !document.querySelector('dialog[open]')) { const d = offen; waehle(d); d.querySelector('summary').focus({ preventScroll: true }); } });
  addEventListener('resize', () => { if (offen) zeiger(offen); });
  // Karten neigen sich leicht zur Maus
  if (!reduced) {
    kacheln.addEventListener('pointermove', (e) => { const d = e.target.closest?.('details.partner'); if (!d || e.pointerType !== 'mouse') return; d.classList.add('maus'); const r = d.getBoundingClientRect(); d.style.setProperty('--tx', (((e.clientX - r.left) / r.width - 0.5) * 12).toFixed(2) + 'deg'); d.style.setProperty('--ty', (((e.clientY - r.top) / r.height - 0.5) * -9).toFixed(2) + 'deg'); }, { passive: true });
    kacheln.addEventListener('pointerout', (e) => { const d = e.target.closest?.('details.partner'); if (d && !d.contains(e.relatedTarget)) { d.style.removeProperty('--tx'); d.style.removeProperty('--ty'); d.classList.remove('maus'); } });
  }
}

// ---- Suche auf der Startseite: öffnet die Rezeptsuche direkt (die Website erlaubt kein Absenden von Formularen)
document.querySelector('.lust-suche')?.addEventListener('submit', (e) => { e.preventDefault(); const q = e.currentTarget.querySelector('input').value.trim(); location.href = e.currentTarget.getAttribute('action') + (q ? '?q=' + encodeURIComponent(q) : ''); });
// ---- Links nach außen öffnen einen neuen Tab, auch die nachgeladenen Beiträge; Jukas Seite bleibt offen
document.addEventListener('click', (e) => { const a = e.target.closest?.('a[href]'); if (a && /^https?:$/.test(a.protocol) && a.hostname !== location.hostname && !a.target) { a.target = '_blank'; a.rel = (a.rel ? a.rel + ' ' : '') + 'noopener'; } }, true);

// ---- Empfehlungen: Rabattcode kopieren, geöffneten Partner ins Bild holen
let hinweis;
const sag = (text) => { hinweis ??= document.body.appendChild(Object.assign(document.createElement('div'), { className: 'hinweis' })); hinweis.setAttribute('role', 'status'); hinweis.textContent = text; hinweis.classList.add('an'); clearTimeout(sag.t); sag.t = setTimeout(() => hinweis.classList.remove('an'), 2400); };
document.addEventListener('click', async (e) => { const b = e.target.closest?.('.partner-code'); if (!b) return; const code = b.dataset.code; let ok = false;
  try { await navigator.clipboard.writeText(code); ok = true; } catch { // ältere Browser oder fehlende Freigabe: über ein unsichtbares Feld kopieren
    const f = Object.assign(document.createElement('textarea'), { value: code, readOnly: true }); f.style.cssText = 'position:fixed;opacity:0;'; document.body.append(f); f.select(); try { ok = document.execCommand('copy'); } catch { ok = false; } f.remove(); b.focus({ preventScroll: true }); }
  sag(ok ? `Code ${code} kopiert` : `Code: ${code}`); });
for (const d of document.querySelectorAll('details.partner')) d.addEventListener('toggle', () => { if (!d.open) return; wake(); requestAnimationFrame(() => { const r = (d.closest('.kacheln') || d).getBoundingClientRect(); if (r.top < 70 || r.top > innerHeight * 0.6) scrollTo({ top: scrollY + r.top - 84, behavior: reduced ? 'auto' : 'smooth' }); }); });

// ---- Foto-Fächer im Kopfbereich: öffnet sich beim Laden, folgt weich der Maus bzw. der Handyneigung ---------------------
const fan = document.querySelector('.faecher');
if (fan) {
  const stage = fan.querySelector('.faecher-buehne');
  const open = () => requestAnimationFrame(() => requestAnimationFrame(() => fan.classList.add('offen')));
  // Durchblättern: Pfeile, Wischen, Pfeiltasten oder Tippen auf die hinteren Fotos. Auf der Startseite wechselt das erste Gericht jede Woche.
  const karten = [...stage.querySelectorAll('a')], N = karten.length, nav = fan.parentElement.querySelector('.faecher-nav');
  let vorn = 0;
  const legen = () => karten.forEach((a, i) => {
    let d = (i - vorn + N) % N; if (d > N / 2) d -= N;
    a.className = d === 0 ? 'mitte' : d === 1 ? 'rechts' : d === -1 ? 'links' : d > 0 ? 'fort fort-r' : 'fort fort-l'; a.tabIndex = d === 0 ? 0 : -1; if (Math.abs(d) > 1) a.setAttribute('aria-hidden', 'true'); else a.removeAttribute('aria-hidden');
    const b = a.querySelector('img'); if (Math.abs(d) <= 2 && b.dataset.src) { b.src = b.dataset.src; b.removeAttribute('data-src'); }
  });
  const blaettern = (r) => { vorn = (vorn + r + N) % N; legen(); };
  if (N > 3) {
    if ('woche' in fan.dataset) vorn = Math.floor((Date.now() / 864e5 + 3) / 7) % N;
    legen(); nav.hidden = false; nav.addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) blaettern(+b.dataset.richtung); });
    fan.parentElement.addEventListener('keydown', (e) => { const r = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (r) { e.preventDefault(); blaettern(r); if (document.activeElement.closest('.faecher')) karten[vorn].focus(); } });
    let x0 = null, gewischt = false;
    fan.addEventListener('pointerdown', (e) => { x0 = e.clientX; gewischt = false; });
    addEventListener('pointerup', (e) => { if (x0 === null) return; const dx = e.clientX - x0; x0 = null; if (Math.abs(dx) > 36) { gewischt = true; blaettern(dx < 0 ? 1 : -1); setTimeout(() => { gewischt = false; }, 60); } });
    addEventListener('pointercancel', () => { x0 = null; });
    fan.addEventListener('dragstart', (e) => e.preventDefault());
    fan.addEventListener('click', (e) => { const a = e.target.closest('a'); if (!a) return; if (gewischt) { e.preventDefault(); return; } if (a !== karten[vorn] && e.detail) { e.preventDefault(); blaettern(a.classList.contains('links') ? -1 : 1); } });
  }
  const imgs = [...fan.querySelectorAll('img[src]')]; Promise.race([Promise.all(imgs.map((i) => i.decode().catch(() => {}))), new Promise((r) => setTimeout(r, 1500))]).then(open);
  if (!reduced) {
    let x = 0, y = 0, gx = 0, gy = 0, raf = 0;
    const tick = () => { x += (gx - x) * 0.07; y += (gy - y) * 0.07; stage.style.transform = `rotateX(${y.toFixed(2)}deg) rotateY(${x.toFixed(2)}deg)`; raf = Math.abs(gx - x) + Math.abs(gy - y) > 0.02 ? requestAnimationFrame(tick) : 0; };
    const aim = (a, b) => { gx = a; gy = b; if (!raf) raf = requestAnimationFrame(tick); };
    addEventListener('pointermove', (e) => { if (e.pointerType !== 'touch' && scrollY < hero.offsetHeight) aim((e.clientX / innerWidth - 0.6) * 22, (e.clientY / innerHeight - 0.35) * -12); }, { passive: true });
    document.documentElement.addEventListener('pointerleave', () => aim(0, 0));
    let base = null; addEventListener('deviceorientation', (e) => { if (e.gamma == null || scrollY > hero.offsetHeight) return; base ??= { b: e.beta, g: e.gamma }; base.b += (e.beta - base.b) * 0.01; base.g += (e.gamma - base.g) * 0.01; aim(clamp((e.gamma - base.g) * 0.7, -14, 14), clamp((e.beta - base.b) * -0.4, -8, 8)); }, { passive: true });
  }
}
