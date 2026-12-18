// Rezeptübersicht (weiches Umsortieren, Kategorie per #anker) und Rezeptseite (räumliches Foto, Kochmodus).
// Das Filtern selbst macht weiterhin rezepte.js der Originalseite.
const ruhig = matchMedia('(prefers-reduced-motion: reduce)').matches;
const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };

// ---- Übersicht -------------------------------------------------------------------------------------------------------------
const liste = document.querySelector('.rz > .rz-grid');
if (liste) {
  const karten = [...liste.children];
  // Vor jeder Änderung Positionen merken, danach gleiten die Karten an ihren neuen Platz
  const merken = () => {
    if (ruhig) return; const vh = innerHeight; const alt = new Map();
    for (const k of karten) if (!k.hidden) { const r = k.getBoundingClientRect(); if (r.bottom > -vh && r.top < vh * 2) alt.set(k, r); }
    queueMicrotask(() => setTimeout(() => {
      let neu = 0;
      for (const k of karten) {
        if (k.hidden) continue; const r = k.getBoundingClientRect(); if (r.bottom < -80 || r.top > vh + 80) continue;
        for (const a of k.getAnimations()) a.cancel();
        const o = alt.get(k);
        if (o) { const dx = o.left - r.left, dy = o.top - r.top; if (dx || dy) k.animate([{ transform: `translate3d(${dx}px, ${dy}px, 0)` }, { transform: 'none' }], { duration: 520, easing: 'cubic-bezier(.2,.8,.2,1)' }); }
        else k.animate([{ opacity: 0, transform: 'translate3d(0, 24px, 0) scale(.94)' }, { opacity: 1, transform: 'none' }], { duration: 420, delay: Math.min(neu++, 10) * 28, easing: 'cubic-bezier(.2,.8,.2,1)', fill: 'backwards' });
      }
    }));
  };
  document.addEventListener('click', (e) => { const c = e.target.closest?.('.chip'); if (!c) return; merken(); history.replaceState(null, '', c.dataset.filter === 'alle' ? location.pathname : '#' + c.dataset.filter); if (c.parentElement.scrollWidth > c.parentElement.clientWidth) c.scrollIntoView({ behavior: ruhig ? 'auto' : 'smooth', inline: 'center', block: 'nearest' }); }, true);
  document.addEventListener('input', (e) => { if (e.target.closest('.rz-search')) merken(); }, true);
  document.addEventListener('change', (e) => { if (e.target.closest('.rz-sort')) merken(); }, true);
  const feld = document.querySelector('.rz-search input');
  const start = () => {
    const h = location.hash.slice(1), q = new URLSearchParams(location.search).get('q');
    if (q && !feld.value) { feld.value = q.slice(0, 60); feld.dispatchEvent(new Event('input', { bubbles: true })); document.querySelector('.rz-count')?.scrollIntoView({ block: 'center' }); }
    if (h === 'suche') { feld.scrollIntoView({ block: 'center' }); feld.focus({ preventScroll: true }); return; }
    const c = document.querySelector(`.chip[data-filter="${CSS.escape(h)}"]`); if (c && c.getAttribute('aria-pressed') !== 'true') c.click();
  };
  // Zufallsrezept aus der aktuellen Auswahl
  const zufall = el('button', 'rz-zufall', 'Überrasch mich'); zufall.type = 'button'; document.querySelector('.rz-sort')?.after(zufall);
  zufall.addEventListener('click', () => { const da = karten.filter((k) => !k.hidden); if (da.length) location.href = da[Math.floor(Math.random() * da.length)].querySelector('a').href; });
  addEventListener('DOMContentLoaded', start); addEventListener('hashchange', start); // rezepte.js (defer) muss zuerst bereit sein
}

// ---- Rezeptfoto neigt sich weich mit -----------------------------------------------------------------------------------
const foto = document.querySelector('.rn-karte');
if (foto && !ruhig && matchMedia('(hover: hover) and (pointer: fine)').matches) {
  let x = 0, y = 0, gx = 0, gy = 0, raf = 0;
  const tick = () => { x += (gx - x) * 0.08; y += (gy - y) * 0.08; foto.style.transform = `rotateX(${y.toFixed(2)}deg) rotateY(${x.toFixed(2)}deg)`; raf = Math.abs(gx - x) + Math.abs(gy - y) > 0.02 ? requestAnimationFrame(tick) : 0; };
  const ziel = (a, b) => { gx = a; gy = b; if (!raf) raf = requestAnimationFrame(tick); };
  addEventListener('pointermove', (e) => { if (e.pointerType !== 'touch') ziel((e.clientX / innerWidth - 0.3) * 18, (e.clientY / innerHeight - 0.45) * -12); }, { passive: true });
  document.documentElement.addEventListener('pointerleave', () => ziel(0, 0));
}

// ---- Kochmodus ---------------------------------------------------------------------------------------------------------------
const schritte = [...document.querySelectorAll('.rn-steps ol > li')];
const knoepfe = document.querySelectorAll('.km-start');
if (schritte.length && typeof HTMLDialogElement === 'function') {
  const titel = document.querySelector('.rn h1').textContent.trim();
  let dialog, bahn, blaetter, stand, balken, zurueck, weiter, wach, akt = 0, sperre = null;
  // Timer: Zeitangaben im Schritt („ca. 10 Minuten“, „3–5 Minuten“) werden zu einem Knopf. Bei einer Spanne läuft die kürzere Zeit.
  const zeit = /(\d+)(?:\s*[–-]\s*(\d+))?\s*(Minuten?|Min\b\.?|Sekunden?)/giu;
  let uhr = null, ton = null;
  const mmss = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  const piep = () => { try { const t = ton.currentTime; for (let i = 0; i < 3; i++) { const o = ton.createOscillator(), g = ton.createGain(); o.frequency.value = 880; o.connect(g).connect(ton.destination); g.gain.setValueAtTime(0.0001, t + i * 0.45); g.gain.exponentialRampToValueAtTime(0.25, t + i * 0.45 + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + i * 0.45 + 0.32); o.start(t + i * 0.45); o.stop(t + i * 0.45 + 0.35); } } catch { /* ohne Ton */ } navigator.vibrate?.([300, 150, 300, 150, 300]); };
  const uhrAus = () => { if (uhr) { clearInterval(uhr.takt); uhr = null; } const c = dialog?.querySelector('.km-uhr'); if (c) c.hidden = true; };
  function uhrAn(sek, text, schritt) {
    uhrAus(); try { ton ??= new (window.AudioContext || window.webkitAudioContext)(); ton.resume(); } catch { ton = null; }
    const c = dialog.querySelector('.km-uhr'), anzeige = c.querySelector('b'), wo = c.querySelector('span'); c.hidden = false; c.classList.remove('um'); wo.textContent = `Schritt ${schritt}`;
    const ende = Date.now() + sek * 1000;
    const tick = () => { const rest = Math.max(0, Math.round((ende - Date.now()) / 1000)); anzeige.textContent = mmss(rest); if (rest === 0) { clearInterval(uhr.takt); c.classList.add('um'); anzeige.textContent = 'Zeit um'; wo.textContent = `${text} · Schritt ${schritt}`; piep(); } };
    uhr = { takt: setInterval(tick, 250) }; tick();
  }

  function bauen() {
    dialog = el('dialog', 'kochmodus'); dialog.setAttribute('aria-label', 'Kochmodus: ' + titel);
    const kopf = el('div', 'km-kopf'), zeile = el('div', 'km-zeile'), links = el('div');
    stand = el('p', 'km-stand'); stand.setAttribute('aria-live', 'polite'); links.append(stand, el('p', 'km-titel', titel));
    const zu = el('button', 'km-zu', '×'); zu.type = 'button'; zu.setAttribute('aria-label', 'Kochmodus schließen'); zu.addEventListener('click', () => dialog.close());
    const chip = el('p', 'km-uhr'); chip.hidden = true; chip.setAttribute('role', 'timer'); chip.setAttribute('aria-live', 'polite'); const aus = el('button', '', '×'); aus.type = 'button'; aus.setAttribute('aria-label', 'Timer beenden'); aus.addEventListener('click', uhrAus); chip.append(el('b'), el('span'), aus);
    balken = el('div', 'km-balken'); balken.setAttribute('aria-hidden', 'true'); zeile.append(links, chip, zu); kopf.append(zeile, balken);
    bahn = el('div', 'km-bahn'); blaetter = [];
    const blatt = (cls) => { const b = el('section', 'km-blatt'), k = el('div', 'km-karte' + (cls ? ' ' + cls : '')); b.append(k); bahn.append(b); blaetter.push(b); balken.append(el('i')); return k; };
    // 1. Zutaten: dieselben Häkchen wie auf der Seite
    const z = blatt('zutaten'); z.append(el('h2', '', 'Alles bereitlegen')); const ul = el('ul');
    for (const li of document.querySelectorAll('.rn-ingredients li')) {
      const n = li.cloneNode(true), a = li.querySelector('input'), b = n.querySelector('input');
      if (a) { const gleich = () => { b.checked = a.checked; }; gleich(); a.addEventListener('change', gleich); b.addEventListener('change', () => { a.checked = b.checked; }); } ul.append(n);
    }
    z.append(ul);
    // 2. ein Blatt je Schritt
    schritte.forEach((s, i) => { const k = blatt(), t = s.textContent.trim(); k.append(el('span', 'km-nr', i + 1), el('p', 'km-text' + (t.length > 130 ? ' lang' : ''), t));
      const zeiten = [...t.matchAll(zeit)].map((m) => ({ sek: +m[1] * (/^s/i.test(m[3]) ? 1 : 60), text: m[0].replace(/\s+/g, ' ') })).filter((z) => z.sek >= 10 && z.sek <= 3 * 3600);
      if (zeiten.length) { const reihe = el('p', 'km-timer'); for (const z of zeiten.slice(0, 3)) { const b = el('button', '', `Timer ${mmss(z.sek)}`); b.type = 'button'; b.title = `Timer für „${z.text}“ starten`; b.addEventListener('click', () => uhrAn(z.sek, z.text, i + 1)); reihe.append(b); } k.append(reihe); } });
    // 3. Abschluss
    const f = blatt('fertig'), bild = document.querySelector('.rn-cover img').cloneNode(); bild.alt = ''; f.append(bild, el('h2', '', 'Guten Appetit!')); const tipp = document.querySelector('.rn-tip'); f.append(el('p', '', tipp ? tipp.textContent.trim() : 'Lass es dir schmecken.'));
    const fuss = el('div', 'km-fuss'); zurueck = el('button', '', 'Zurück'); weiter = el('button', 'km-weiter', 'Weiter'); zurueck.type = weiter.type = 'button'; wach = el('p', 'km-wach'); fuss.append(zurueck, weiter, wach);
    zurueck.addEventListener('click', () => zeig(akt - 1)); weiter.addEventListener('click', () => (akt === blaetter.length - 1 ? dialog.close() : zeig(akt + 1)));
    dialog.append(kopf, bahn, fuss); document.body.append(dialog);
    let raf = 0; bahn.addEventListener('scroll', () => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; lage(); }); }, { passive: true });
    dialog.addEventListener('keydown', (e) => { const d = { ArrowRight: 1, ArrowLeft: -1, PageDown: 1, PageUp: -1 }[e.key]; if (d) { e.preventDefault(); zeig(akt + d); } });
    dialog.addEventListener('close', () => { uhrAus(); document.documentElement.style.overflow = ''; sperre?.release().catch(() => {}); sperre = null; });
    document.addEventListener('visibilitychange', () => { if (dialog.open && !document.hidden) wachbleiben(); });
    addEventListener('resize', () => { if (dialog.open) { bahn.scrollTo({ left: akt * bahn.clientWidth, behavior: 'instant' }); lage(); } });
  }
  function zeig(i, sofort) { i = Math.max(0, Math.min(blaetter.length - 1, i)); bahn.scrollTo({ left: i * bahn.clientWidth, behavior: sofort || ruhig ? 'instant' : 'smooth' }); if (sofort) lage(true); }
  // Blätter drehen sich beim Wischen leicht wie Karten; aktueller Schritt folgt der Scrollposition
  function lage(neu) {
    const p = bahn.scrollLeft / (bahn.clientWidth || 1);
    if (!ruhig) blaetter.forEach((b, i) => { const d = Math.max(-1, Math.min(1, i - p)); b.firstChild.style.transform = Math.abs(d) < 0.002 ? '' : `translateZ(${(-160 * Math.abs(d)).toFixed(1)}px) rotateY(${(d * -32).toFixed(2)}deg)`; });
    const i = Math.round(p); if (i === akt && !neu) return; akt = i; const n = schritte.length;
    stand.textContent = i === 0 ? 'Zutaten' : i > n ? 'Fertig' : `Schritt ${i} von ${n}`;
    [...balken.children].forEach((x, k) => x.classList.toggle('an', k <= i)); blaetter.forEach((b, k) => { b.inert = k !== i; });
    zurueck.disabled = i === 0; weiter.textContent = i === 0 ? 'Los geht’s' : i === n ? 'Fertig' : i > n ? 'Schließen' : 'Weiter';
  }
  async function wachbleiben() { try { sperre = await navigator.wakeLock.request('screen'); wach.textContent = 'Das Display bleibt an, solange der Kochmodus offen ist.'; } catch { wach.textContent = ''; } }
  for (const k of knoepfe) k.addEventListener('click', () => { if (!dialog) bauen(); document.documentElement.style.overflow = 'hidden'; dialog.showModal(); zeig(0, true); weiter.focus({ preventScroll: true }); wachbleiben(); });
} else for (const k of knoepfe) k.remove();
