// Frischt die fertig gebauten Seiten in public/ auf (Design „schlicht“, von Kadir am 18.12.2026 freigegeben).
// Läuft als letzter Schritt vor dem Hochladen (feed.yml). Die Generatoren (build-site, publish-recipes, build-mediakit)
// bleiben unverändert: Dieses Skript ändert nur die Darstellung, keine Rezepte, Links, Codes oder Kennzeichnungen.
//
//   node scripts/auffrischen.mjs            → schreibt nach public/ (im Workflow; nicht committen)
//   node scripts/auffrischen.mjs <ordner>   → schreibt nur die geänderten Dateien in <ordner> (zum lokalen Ansehen)
//
// Sicherheitsnetz: Passt eine Seite nicht zum erwarteten Aufbau, bleibt sie unverändert und es gibt eine Warnung.
// Das Hochladen bricht deshalb nie an diesem Schritt ab.
import { readFile, writeFile, mkdir, readdir, copyFile } from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const SRC = path.join(ROOT, 'public');
const OUT = process.argv[2] ? path.resolve(process.argv[2]) : SRC;
const TEILE = path.join(ROOT, 'scripts', 'frisch');
const warnungen = [];
const warn = (text) => { warnungen.push(text); console.log(`::warning::Auffrischen: ${text}`); };
const muss = (ok, was) => { if (!ok) throw new Error(`${was} nicht gefunden`); };

// Leiste unten fürs Handy: Start, Rezepte, Suche, Empfehlungen. `auf` = Weg zur Startseite, `hier` = aktuelle Seite.
const SYM = { start: 'M3 10.5 12 3l9 7.5M5.5 9v11h13V9', rezepte: 'M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3ZM5 17a3 3 0 0 1 3-3h11M9 8h6', suche: 'M11 4a7 7 0 1 1 0 14 7 7 0 0 1 0-14Zm5 12 4.5 4.5', tipps: 'M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10Z' };
const leiste = (auf, hier) => `  <nav class="daumen" aria-label="Schnellzugriff">${[['start', 'Start', `${auf}index.html`], ['rezepte', 'Rezepte', `${auf}rezepte/`], ['suche', 'Suche', `${auf}rezepte/#suche`], ['tipps', 'Empfehlungen', `${auf}index.html#empfehlungen`]].map(([k, name, href]) => `<a href="${href}"${k === hier ? ' aria-current="page"' : ''}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${SYM[k]}"/></svg>${name}</a>`).join('')}</nav>\n`;
const mitLeiste = (h, auf, hier) => h.replace('</body>', () => `${leiste(auf, hier)}</body>`);

// Rezeptdaten aus der Übersicht (Rang = Beliebtheit)
const rzText = await readFile(path.join(SRC, 'rezepte', 'index.html'), 'utf8');
const rezepte = [...rzText.matchAll(/data-tags="([^"]*)" data-rank="(\d+)"[\s\S]*?<a href="([^"]+)\.html"[\s\S]*?src="\.\.\/([^"]+)"[\s\S]*?rz-title">([\s\S]*?)<\/h2>/g)]
  .map((m) => ({ tags: m[1].split(' '), rang: +m[2], slug: m[3], img: m[4], titel: m[5] })).sort((a, b) => a.rang - b.rang);

// Gerichte im Fächer der Startseite: Fotos, die das Gericht klar zeigen. Fehlt eines (umbenannt, entfernt), wird es übersprungen;
// sind es dann weniger als fünf, füllen die beliebtesten Rezepte auf.
const WUNSCH = ['15-minuten-pasta-mit-hackfleisch-paprika', 'kartoffel-gyros-auflauf-mit-kaesekruste', 'cremige-haehnchen-penne', 'der-cremigste-kartoffelauflauf-ueberhaupt', 'cremige-fusilli-mit-hackbaellchen-in-tomatensosse', 'cremige-kartoffelpfanne-mit-bacon-champignons', 'cremiger-kartoffel-brokkoli-haehnchen-auflauf', 'cremige-champignon-suppe', 'hackbaellchen-in-cremiger-sauce-mit-kartoffelpueree'];
const FAECHER = WUNSCH.map((slug) => rezepte.find((r) => r.slug === slug)).filter(Boolean);
for (const r of rezepte) { if (FAECHER.length >= 5) break; if (!FAECHER.includes(r)) FAECHER.push(r); }

// Fächer: ohne JavaScript stehen die ersten drei Karten, mit JavaScript lassen sich alle durchblättern
function macheFaecher(karten, name, woche, faul) {
  const platz = (i) => (i === 0 ? 'mitte' : i === 1 ? 'rechts' : i === karten.length - 1 ? 'links' : 'fort');
  return `<div class="faecher-box"><div class="faecher" role="group" aria-roledescription="Karussell" aria-label="${name}"${woche ? ' data-woche' : ''}><div class="faecher-buehne">\n            ${karten.map((k, i) => `<a class="${platz(i)}" href="${k.href}"${platz(i) === 'fort' ? ' tabindex="-1"' : ''}><img ${platz(i) === 'fort' ? 'data-src' : 'src'}="${k.img}" alt="" width="640" height="800"${faul ? ' loading="lazy"' : ''}>${k.ad ? '<em class="ad">Anzeige</em>' : ''}<span>${k.titel}</span></a>`).join('\n            ')}\n          </div></div><p class="faecher-nav" hidden><button type="button" data-richtung="-1" aria-label="Vorheriges Gericht">‹</button><button type="button" data-richtung="1" aria-label="Nächstes Gericht">›</button></p></div>`;
}

// „Worauf hast du Lust?“: Kategorien mit großem Foto, ohne Wiederholung von Fächer und Bestenliste
function lust() {
  const benutzt = new Set([...FAECHER.map((r) => r.slug), ...rezepte.slice(0, 6).map((r) => r.slug)]);
  const kacheln = [['pasta', 'Pasta &amp; Nudeln'], ['auflauf', 'Aufläufe'], ['haehnchen', 'Hähnchen'], ['schnell', 'Schnell, bis 20 Min.']].map(([tag, name]) => {
    const l = rezepte.filter((r) => r.tags.includes(tag)); const r = l.find((x) => !benutzt.has(x.slug)) || l[0]; if (!r) return '';
    benutzt.add(r.slug); return `<li><a href="rezepte/#${tag}"><img src="${r.img}" alt="" width="640" height="800" loading="lazy" decoding="async"><span><strong>${name}</strong><small>${l.length} Rezepte</small></span></a></li>`;
  }).filter(Boolean);
  // Das Suchfeld schickt kein Formular ab (die Seite erlaubt das nicht, form-action 'none'); schlicht.js öffnet die Rezeptsuche.
  return `<section class="wrap lust" aria-labelledby="lust-titel"><div class="lust-kopf"><h2 id="lust-titel">Worauf hast du Lust?</h2><form class="lust-suche" action="rezepte/" method="get" role="search"><label for="lust-q">Rezept oder Zutat suchen</label><input id="lust-q" type="search" name="q" placeholder="z. B. Hähnchen, Brokkoli" autocomplete="off" enterkeyhint="search"><button type="submit" aria-label="Suchen"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${SYM.suche}"/></svg></button></form></div><ul class="lust-grid">${kacheln.join('')}</ul></section>`;
}

function startseite(h) {
  h = h.replace('<link rel="stylesheet" href="styles.css">', '$&\n  <link rel="stylesheet" href="schlicht.css">\n  <script type="module" src="schlicht.js"></script>');
  muss(h.includes('schlicht.js'), 'Stilverweis');
  const faecher = macheFaecher(FAECHER.map((r) => ({ href: `rezepte/${r.slug}.html`, img: r.img, titel: r.titel })), 'Rezepte zum Durchblättern', true);
  h = h.replace(/<div class="portrait">([\s\S]*?)<\/div>\s*<div class="profile-copy">\s*(<h1[\s\S]*?<\/h1>)\s*(<p class="tagline">[\s\S]*?<\/p>)([\s\S]*?)<nav class="contact-links"([^>]*)>([\s\S]*?)<\/nav>\s*<\/div>/,
    (_, bild, name, tag, rest, attr, mail) => `<div class="person"><div class="portrait">${bild}</div><div class="profile-copy"><div class="namen">${name}${tag}</div>${rest}<div class="knoepfe"><a class="knopf" href="rezepte/">Rezepte entdecken</a><nav class="contact-links"${attr}>${mail}</nav></div></div></div>\n        ${faecher}`);
  muss(h.includes('class="person"'), 'Kopfbereich');
  // Reihenfolge (Kadir, 18.12.2026): Empfehlungen stehen über „Worauf hast du Lust?“
  h = h.replace(/(<section id="empfehlungen")/, '<div class="blatt">\n    $1').replace(/(<section id="rezepte")/, () => `${lust()}\n\n    <section id="rezepte"`);
  muss(h.includes('class="blatt"') && h.includes('class="wrap lust"'), 'Abschnitte Empfehlungen/Rezepte');
  // Empfehlungen: immer nur ein Partner offen, Zahl der Produkte, Produktbilder vorab, Code zum Kopieren, bei Ninja der Weg zu den Rezepten
  h = h.replace(/<details class="partner">[\s\S]*?<\/details>/g, (d) => {
    const produkte = [...d.matchAll(/<a class="partner-product"[\s\S]*?<img src="([^"]+)"/g)].map((m) => m[1]), marke = d.match(/class="partner-logo"[^>]*alt="([^"]+)"/)?.[1] || '';
    const pille = d.match(/partner-discount">[^<]*<strong>([^<]+)<\/strong>/)?.[1] || '', code = d.match(/Mit dem Code ([A-Z0-9-]+)/)?.[1] || (pille && !pille.includes('+') ? pille : '');
    const wort = marke === 'SharkNinja' ? 'ninja' : '', treffer = wort ? rezepte.filter((r) => new RegExp(`data-search="[^"]*${wort}[^"]*"[^>]*>\\s*<a href="${r.slug}\\.html"`).test(rzText)).length : 0;
    d = d.replace('<details class="partner">', '<details class="partner" name="empfehlung">');
    // Amazon: eigenes Fenster mit Linkkarten – der Storefront (aus links.md) und die Amazon-Startseite (bisheriger Shoplink)
    if (marke === 'Amazon') {
      const logo = d.match(/class="partner-logo" src="([^"]+)"/)?.[1] || 'products/amazon-logo.svg';
      d = d.replace(/<a class="partner-product"([\s\S]*?)<\/a>/g, (m, rest) => `<a class="partner-product partner-link"${rest.replace('Produkt ansehen', 'Storefront ansehen')}</a>`);
      const start = d.match(/<p class="partner-shop">\s*(?:<span>[\s\S]*?<\/span>\s*)?<a href="([^"]+)" rel="([^"]+)">/);
      if (start) {
        const karte = `<li><a class="partner-product partner-link" href="${start[1]}" rel="${start[2]}">\n              <img src="${logo}" alt="" loading="lazy" decoding="async">\n              <span class="partner-product-copy">\n                <strong>Amazon-Startseite</strong>\n                <small>Über meinen Partnerlink bei Amazon einkaufen.</small>\n                <span class="partner-product-link">Zu Amazon ↗</span>\n              </span>\n            </a></li>`;
        d = d.replace(/\s*<p class="partner-shop">[\s\S]*?<\/p>/, '');
        d = d.includes('<ul class="partner-products">') ? d.replace(/(<ul class="partner-products">[\s\S]*?)(\s*<\/ul>)/, (m, a2, b2) => `${a2}\n            ${karte}${b2}`) : d.replace('<div class="partner-content">', () => `<div class="partner-content">\n          <ul class="partner-products">\n            ${karte}\n          </ul>`);
      }
      return d;
    }
    if (produkte.length) d = d.replace('<span class="partner-labels">', () => `<span class="partner-bilder" aria-hidden="true">${produkte.slice(0, 3).map((b) => `<img src="${b}" alt="" loading="lazy" decoding="async">`).join('')}</span><span class="partner-labels"><span class="partner-zahl">${produkte.length} Produkte</span>`);
    const extra = [code && `<button type="button" class="partner-code" data-code="${code}">Code <strong>${code}</strong> kopieren</button>`, treffer && `<a class="partner-rezepte" href="rezepte/?q=${wort}">${treffer} Rezepte mit Ninja-Geräten ansehen →</a>`].filter(Boolean).join('');
    return extra ? d.replace(/<\/div>\s*<\/details>$/, () => `  <p class="partner-extra">${extra}</p>\n        </div>\n      </details>`) : d;
  });
  h = h.replace('<div class="partner-list">', '<div class="partner-list kacheln">'); // Empfehlungen als Karten, das Fenster klappt darunter auf (schlicht.js)
  h = h.replace(/\n\s*<\/main>/, '\n    </div>\n  </main>');
  return mitLeiste(h, '', 'start');
}

// Kooperationsseite: gleiche Texte und Zahlen; Kopfbereich mit Fächer, Partner mit wenigen Beispielen nebeneinander
async function koopseite(h) {
  h = h.replace('<link rel="stylesheet" href="mediakit.css">', '$&\n  <link rel="stylesheet" href="../schlicht.css">\n  <link rel="stylesheet" href="koop-neu.css">\n  <script type="module" src="../schlicht.js"></script>\n  <script type="module" src="koop-neu.js"></script>');
  muss(h.includes('koop-neu.js'), 'Stilverweis');
  // Die beliebtesten Rezepte, verlinkt auf das Instagram-Video; Werbung bleibt gekennzeichnet
  const karten = [];
  for (const r of rezepte.slice(0, 7)) {
    const q = await readFile(path.join(SRC, 'rezepte', r.slug + '.html'), 'utf8').catch(() => '');
    const href = q.match(/class="rn-btn rn-btn-light" href="(https:\/\/www\.instagram\.com[^"]+)"/)?.[1];
    if (href) karten.push({ href, img: '../' + r.img, titel: r.titel, ad: q.slice(0, q.indexOf('</h1>')).includes('class="ad"') });
  }
  muss(karten.length >= 3, 'Rezepte für den Fächer');
  h = h.replace(/<div class="portrait">([\s\S]*?)<\/div>\s*<div class="profile-copy">\s*(<p class="mk-kicker">[\s\S]*?<\/p>)\s*(<h1[\s\S]*?<\/h1>)\s*(<p class="tagline">[\s\S]*?<\/p>)([\s\S]*?)<p class="mk-actions">([\s\S]*?)<\/p>\s*<\/div>/,
    (_, bild, kick, name, tag, rest, knopf) => `<div class="person">${kick}<div class="portrait">${bild}</div><div class="profile-copy"><div class="namen">${name}${tag}</div>${rest}<div class="knoepfe">${knopf.replace('mk-button', 'knopf')}<a class="koop-zahlen" href="#mk-reach">Zahlen ansehen</a></div></div></div>\n        <div class="koop-faecher">${macheFaecher(karten, 'Beliebte Rezept-Videos', false, true)}<p class="koop-unter">Meine beliebtesten Rezepte auf Instagram</p></div>`);
  muss(h.includes('koop-faecher'), 'Kopfbereich');
  h = h.replace(/(<section class="hero"[\s\S]*?<\/section>)/, (_, x) => x + '\n    <div class="blatt">').replace(/\n\s*<\/main>/, '\n    </div>\n  </main>');
  h = h.replace(/<article class="mk-partner">[\s\S]*?<\/article>/g, (a) => { const n = (a.match(/<li>/g) || []).length; return a.replace('class="mk-partner"', `class="mk-partner ${n > 2 ? 'breit' : 'schmal'}" data-n="${n}"`).replace(/\s*<ul class="feed-grid mk-examples">\s*<\/ul>/, ''); });
  h = h.replace(/<strong>([^<]{10,})<\/strong>(?=<span>)/g, '<strong class="lang">$1</strong>'); // lange Werte einzeilig halten
  const art = h.indexOf('<article class="mk-partner'), ende = h.lastIndexOf('</article>') + 10;
  if (art > 0 && ende > art) h = h.slice(0, art) + '<div class="mk-partner-raster">' + h.slice(art, ende) + '</div>' + h.slice(ende);
  return mitLeiste(h, '../', '');
}

// Rezeptübersicht: Kategorien mit Foto. Rezeptseite: Zutaten neben den Schritten, Foto mit Tiefe, Knöpfe für den Kochmodus.
function rezeptseite(h, f) {
  h = h.replace('<link rel="stylesheet" href="rezepte.css">', '$&\n  <link rel="stylesheet" href="../schlicht.css">\n  <link rel="stylesheet" href="rezepte-neu.css">\n  <script type="module" src="../schlicht.js"></script>\n  <script type="module" src="rezepte-neu.js"></script>');
  muss(h.includes('rezepte-neu.js'), 'Stilverweis');
  if (f === 'index.html') {
    const karten = [...h.matchAll(/<li class="rz-card" data-tags="([^"]*)"[\s\S]*?<img src="([^"]+)"/g)].map((m) => ({ tags: m[1].split(' '), img: m[2] })); const benutzt = new Set();
    const bild = (t) => { const k = karten.find((c) => (t === 'alle' || c.tags.includes(t)) && !benutzt.has(c.img)) || karten.find((c) => t === 'alle' || c.tags.includes(t)); if (k) benutzt.add(k.img); return k?.img; };
    h = h.replace(/(<button type="button" class="chip" data-filter="([^"]+)"[^>]*>)([\s\S]*?) \((\d+)\)<\/button>/g, (m, b, t, name, n) => { const src = bild(t); return src ? `${b}<img src="${src}" alt="" width="43" height="43" loading="lazy" decoding="async"><span>${name.replace(/&(?!amp;)/, '&amp;').replace(' (bis 20 Min.)', '')}<small>${t === 'schnell' ? 'bis 20 Min. · ' : ''}${n} Rezepte</small></span></button>` : m; });
    return mitLeiste(h, '../', 'rezepte');
  }
  const z = h.match(/\s*<section class="rn-ingredients"[\s\S]*?<\/section>/); muss(z, 'Zutaten'); h = h.replace(z[0], '');
  const s = h.match(/<section class="rn-steps"[\s\S]*?<\/section>/); muss(s, 'Zubereitung');
  h = h.replace(s[0], () => `<div class="rn-kochen">${z[0]}\n      ${s[0].replace(/(<h2 id="zubereitung">[^<]*<\/h2>)/, '<div class="rn-steps-kopf">$1<button type="button" class="rn-btn rn-btn-light km-start">Kochmodus</button></div>')}\n      </div>`);
  h = h.replace(/(<figure class="rn-cover">)(<img[^>]*>)/, '$1<div class="rn-karte">$2</div>');
  h = h.replace('<p class="rn-actions"><a class="rn-btn" href="#zubereitung">', '<p class="rn-actions"><button type="button" class="rn-btn km-start">Kochmodus starten</button> <a class="rn-btn rn-btn-light" href="#zubereitung">');
  muss(h.includes('rn-karte') && (h.match(/km-start"/g) || []).length === 2, 'Foto oder Knöpfe');
  return mitLeiste(h, '../', '');
}

// Versionsmarke je Design-Datei (aus ihrem Inhalt): Ändert sich eine Datei, ändert sich ihre Adresse, und Browser laden sie neu,
// statt eine alte Fassung aus dem Zwischenspeicher zu zeigen (25.12.2026: Handy zeigte nach dem Hochladen noch die alte Ansicht).
const TEILDATEIEN = [['', ['schlicht.css', 'schlicht.js', 'frueh.js']], ['rezepte', ['rezepte-neu.css', 'rezepte-neu.js']], ['kooperationen', ['koop-neu.css', 'koop-neu.js']]];
const marke = {};
for (const [, dateien] of TEILDATEIEN) for (const f of dateien) marke[f] = createHash('sha1').update(await readFile(path.join(TEILE, f))).digest('hex').slice(0, 10);
const mitMarke = (h) => h.replace(/\b(href|src)="((?:\.\.\/)?(schlicht\.css|schlicht\.js|frueh\.js|rezepte-neu\.css|rezepte-neu\.js|koop-neu\.css|koop-neu\.js))"/g, (m, a, weg, f) => `${a}="${weg}?v=${marke[f]}"`);

let fertig = 0, gleich = 0;
for (const d of ['', 'rezepte', 'kooperationen']) {
  await mkdir(path.join(OUT, d), { recursive: true });
  for (const f of (await readdir(path.join(SRC, d))).filter((x) => x.endsWith('.html'))) {
    const roh = await readFile(path.join(SRC, d, f), 'utf8');
    if (roh.includes('schlicht.css')) { gleich++; continue; } // schon aufgefrischt (zweiter Lauf)
    if (roh.includes('http-equiv="refresh"')) continue; // reine Weiterleitung, braucht kein Design
    let h = null;
    try {
      if (!d && f === 'index.html') h = startseite(roh);
      else if (d === 'rezepte') h = rezeptseite(roh, f);
      else if (d === 'kooperationen' && f === 'index.html') h = await koopseite(roh);
    } catch (e) { warn(`${d ? d + '/' : ''}${f} bleibt unverändert (${e.message})`); h = null; }
    if (h === null) continue;
    // Links nach außen (Shops, Instagram, TikTok) öffnen in einem neuen Tab, Jukas Seite bleibt offen (Kadir, 18.12.2026)
    h = h.replace(/<a\b([^>]*\bhref="https?:\/\/[^"]*"[^>]*)>/g, (m, at) => (/\btarget=/.test(at) || /juka-cooking\.de/.test(at) ? m : `<a${/\brel=/.test(at) ? at : at + ' rel="noopener"'} target="_blank">`));
    // Läuft vor dem ersten Bild (siehe frueh.js)
    h = h.replace(/(\n\s*)(<link rel="stylesheet" href="(?:\.\.\/)?styles\.css">)/, (m, e, l) => `${e}<script src="${d ? '../' : ''}frueh.js"></script>${e}${l}`);
    await writeFile(path.join(OUT, d, f), mitMarke(h)); fertig++;
  }
}
for (const [ordner, dateien] of TEILDATEIEN)
  for (const f of dateien) await copyFile(path.join(TEILE, f), path.join(OUT, ordner, f));
console.log(`Aufgefrischt: ${fertig} Seiten${gleich ? `, ${gleich} waren es schon` : ''}${warnungen.length ? `, ${warnungen.length} unverändert gelassen` : ''} → ${path.relative(ROOT, OUT) || '.'}`);
