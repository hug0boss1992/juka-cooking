// Facebook-Rezept-Kommentare: setzt unter neuen Reels der Seite „Juka Cooking“ automatisch den
// ersten Kommentar mit dem Rezept-Link („👉 Hier geht's zum Rezept mit allen Zutaten: …“).
//
// Warum: Die Seite darf nur 2 Beiträge mit Link pro Monat erstellen. Deshalb steht im Reel-Text
// „👇 Rezept mit allen Zutaten im ersten Kommentar“ und der Link kommt als Kommentar.
//
// Aufrufe:
//   node scripts/fb-rezept-kommentare.mjs zuordnung   – baut data/facebook-reels.json aus den
//        Plan-Dateien intern/facebook/FACEBOOK-BEITRAEGE.md und intern/youtube/RUNDE-*.md (nur lokal)
//   node scripts/fb-rezept-kommentare.mjs probe       – zeigt, was passieren würde (postet nichts)
//   node scripts/fb-rezept-kommentare.mjs             – postet fehlende Kommentare
//
// Umgebung: FB_PAGE_TOKEN (Seiten-Zugriffsschlüssel, GitHub-Secret), FB_PAGE_ID (optional, sonst die Seite des Schlüssels).
// Sicherheitsregeln: Kommentiert nur Reels mit dem Hinweis „im ersten Kommentar“, nur wenn die Seite selbst
// dort noch keinen Rezept-Link kommentiert hat, nur bei genau einem Treffer in der Zuordnung und nur,
// wenn die Rezeptseite erreichbar ist. Alles andere wird gemeldet (Ausgang 1), nie geraten.
//
// Crossposts von Instagram (Justynas eigene Reels, ohne Hinweis im Text): Kommentar nur, wenn der
// Textanfang (VERGLEICH_ZEICHEN, nicht nur die erste Zeile) genau zu einem Instagram-Text in
// data/rezepte-quelle.json passt und dieses Rezept auf der Website veröffentlicht ist
// (public/rezepte/rezepte.json). Hat der Rezept-Bot den Beitrag als Doppel zurückgehalten, wird die
// vorhandene Rezeptseite verlinkt. Gibt es (noch) keine Rezeptseite, passiert nichts – der nächste Lauf prüft erneut, solange das Reel jünger als 14 Tage ist.

import { readFile, readdir, writeFile, appendFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

const ROOT = new URL('../', import.meta.url);
const MAPPING = new URL('data/facebook-reels.json', ROOT);
const GRAPH = `https://graph.facebook.com/${process.env.FB_GRAPH_VERSION || 'v23.0'}`;
// Seiten-ID: aus FB_PAGE_ID oder beim Start über den Seiten-Schlüssel ermittelt (`me` = die Seite).
let PAGE_ID = process.env.FB_PAGE_ID || '';
const HINWEIS = /im ersten kommentar/i;
const REZEPT_LINK = /https:\/\/juka-cooking\.de\/rezepte\/[a-z0-9-]+\.html/;
const TAGE_ZURUECK = 14;

export const kommentarText = (url) => `👉 Hier geht's zum Rezept mit allen Zutaten: ${url}`;

// Vergleichstext: Kleinbuchstaben, ohne Emojis/Satzzeichen, Umlaute bleiben.
export function normalisiere(text) {
  return String(text || '')
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

export function ersteZeile(text) {
  return String(text || '').split(/\r?\n/).map((z) => z.trim()).find(Boolean) || '';
}

// Wie ersteZeile, überspringt aber reine Kennzeichnungen („WERBUNG | AD – Affiliate-Link“). Diese Zeile ist bei
// vielen Werbe-Reels gleich und darf deshalb nie über das Rezept entscheiden.
const KENNZEICHNUNG = /^(?:(?:unbezahlte|werbung|anzeige|ad|affiliate|link|kooperation|gewinnspiel)(?: |$))+$/;
export function titelZeile(text) {
  return String(text || '').split(/\r?\n/).map((z) => z.trim())
    .find((z) => normalisiere(z) && !KENNZEICHNUNG.test(normalisiere(z))) || '';
}

// Sucht den Zuordnungseintrag zum Reel-Text. Zuerst exakter Vergleich der ersten Zeile,
// sonst muss der Anfangstext (mind. 15 Zeichen) eindeutig im Reel-Text vorkommen.
export function findeRezept(beschreibung, zuordnung) {
  const kopf = normalisiere(ersteZeile(beschreibung));
  const ganz = normalisiere(beschreibung);
  let treffer = zuordnung.filter((e) => normalisiere(e.anfang) === kopf);
  if (treffer.length === 0) {
    treffer = zuordnung.filter((e) => {
      const a = normalisiere(e.anfang);
      return a.length >= 15 && ganz.includes(a);
    });
  }
  const urls = [...new Set(treffer.map((e) => e.rezept))];
  if (urls.length === 1) return { url: urls[0], eintrag: treffer[0] };
  return { url: null, grund: urls.length === 0 ? 'kein Eintrag in der Zuordnung' : `mehrdeutig (${urls.length} Rezepte)` };
}

// So viele Zeichen (nach normalisiere) müssen bei Crossposts übereinstimmen. Nur die erste Zeile reicht nicht:
// „Der perfekte Silvester-Snack!“ stand am 26. und 28.12.2026 über zwei verschiedenen Rezepten.
const VERGLEICH_ZEICHEN = 150;
export const textAnfang = (text) => normalisiere(text).slice(0, VERGLEICH_ZEICHEN).trim();

// Crossposts: Anfang des Instagram-Texts → veröffentlichte Rezeptseite (bei Doppeln die des Originals).
export function crosspostIndex(quelle, rezepte) {
  const seite = (link) => link && rezepte.find((x) => (x.links || []).includes(link));
  const index = [];
  for (const q of quelle) {
    if (!q.caption || q.status === 'abgelehnt') continue;
    const r = seite(q.permalink) || seite(q.doppeltVon) || seite(q.moeglichesDoppelVon);
    if (r) index.push({ anfang: textAnfang(q.caption), url: `https://juka-cooking.de/rezepte/${r.slug}.html` });
  }
  return index;
}

export function findeCrosspost(beschreibung, index) {
  const kopf = textAnfang(beschreibung);
  if (kopf.length < 40) return null;
  const urls = [...new Set(index.filter((e) => e.anfang === kopf).map((e) => e.url))];
  return urls.length === 1 ? urls[0] : null;
}

// Entscheidet für ein Reel, was zu tun ist (reine Logik, ohne Netz).
export function plane(reel, kommentare, zuordnung, crossposts = []) {
  const text = reel.description || '';
  const vorhanden = kommentare.some((k) => k.from?.id === PAGE_ID && REZEPT_LINK.test(k.message || ''));
  if (!HINWEIS.test(text)) {
    if (vorhanden) return { aktion: 'nichts', grund: 'Rezept-Kommentar schon vorhanden' };
    // Zuerst Instagram-Quelle, sonst exakt gleiche erste Zeile in data/facebook-reels.json
    // (dort lassen sich Crossposts auch von Hand einem Rezept zuordnen).
    const kopf = normalisiere(titelZeile(text));
    const vonHand = [...new Set(zuordnung.filter((e) => kopf.length >= 10 && normalisiere(e.anfang) === kopf).map((e) => e.rezept))];
    const url = findeCrosspost(text, crossposts) || (vonHand.length === 1 ? vonHand[0] : null);
    if (url) return { aktion: 'kommentieren', url, crosspost: true };
    return { aktion: 'nichts', grund: 'Crosspost ohne veröffentlichte Rezeptseite' };
  }
  if (vorhanden) return { aktion: 'nichts', grund: 'Rezept-Kommentar schon vorhanden' };
  const { url, grund } = findeRezept(text, zuordnung);
  if (!url) return { aktion: 'melden', grund };
  return { aktion: 'kommentieren', url };
}

async function graph(pfad, params = {}, methode = 'GET') {
  const token = process.env.FB_PAGE_TOKEN;
  if (!token) throw new Error('FB_PAGE_TOKEN fehlt.');
  const url = new URL(`${GRAPH}/${pfad}`);
  const body = new URLSearchParams({ ...params, access_token: token });
  const res = methode === 'GET'
    ? await fetch(`${url}?${body}`, { signal: AbortSignal.timeout(30_000) })
    : await fetch(url, { method: 'POST', body, signal: AbortSignal.timeout(30_000) });
  const daten = await res.json().catch(() => ({}));
  if (!res.ok || daten.error) {
    const f = daten.error || {};
    throw new Error(`Facebook ${methode} ${pfad}: ${f.message || `HTTP ${res.status}`} (Code ${f.code ?? '?'})`);
  }
  return daten;
}

async function neueReels() {
  const seit = Date.now() - TAGE_ZURUECK * 86_400_000;
  const daten = await graph(`${PAGE_ID}/video_reels`, { fields: 'id,description,created_time', limit: '50' });
  return (daten.data || []).filter((r) => !r.created_time || Date.parse(r.created_time) >= seit);
}

async function kommentareVon(id) {
  const daten = await graph(`${id}/comments`, { fields: 'from{id,name},message', filter: 'stream', limit: '100' });
  return daten.data || [];
}

async function rezeptErreichbar(url) {
  try {
    const res = await fetch(url, { method: 'HEAD', redirect: 'follow', signal: AbortSignal.timeout(20_000) });
    return res.ok;
  } catch {
    return false;
  }
}

async function bericht(zeile) {
  console.log(zeile);
  if (process.env.GITHUB_STEP_SUMMARY) await appendFile(process.env.GITHUB_STEP_SUMMARY, `${zeile}\n`);
}

async function lauf({ probe }) {
  const zuordnung = JSON.parse(await readFile(MAPPING, 'utf8')).reels;
  const quelle = JSON.parse(await readFile(new URL('data/rezepte-quelle.json', ROOT), 'utf8'));
  const rezepte = JSON.parse(await readFile(new URL('public/rezepte/rezepte.json', ROOT), 'utf8')).recipes;
  const crossposts = crosspostIndex(quelle, rezepte);
  if (!PAGE_ID) PAGE_ID = (await graph('me', { fields: 'id' })).id;
  const reels = await neueReels();
  await bericht(`### Facebook-Rezept-Kommentare${probe ? ' (Probelauf)' : ''}\n${reels.length} Reels der letzten ${TAGE_ZURUECK} Tage geprüft.`);
  let probleme = 0;
  for (const reel of reels) {
    const titel = ersteZeile(reel.description).slice(0, 80) || '(ohne Text)';
    const link = `https://www.facebook.com/reel/${reel.id}/`;
    let entscheidung;
    try {
      entscheidung = plane(reel, await kommentareVon(reel.id), zuordnung, crossposts);
    } catch (e) {
      probleme++;
      await bericht(`- ❌ ${titel} – Kommentare nicht lesbar: ${e.message} (${link})`);
      continue;
    }
    if (entscheidung.aktion === 'nichts') continue;
    if (entscheidung.aktion === 'melden') {
      probleme++;
      await bericht(`- ⚠️ ${titel} – ${entscheidung.grund}, bitte Rezept in data/facebook-reels.json eintragen (${link})`);
      continue;
    }
    if (!(await rezeptErreichbar(entscheidung.url))) {
      probleme++;
      await bericht(`- ⚠️ ${titel} – Rezeptseite nicht erreichbar: ${entscheidung.url} (${link})`);
      continue;
    }
    if (probe) {
      await bericht(`- 🔎 würde kommentieren: ${titel} → ${entscheidung.url} (${link})`);
      continue;
    }
    try {
      await graph(`${reel.id}/comments`, { message: kommentarText(entscheidung.url) }, 'POST');
      await bericht(`- ✅ Kommentar gesetzt: ${titel} → ${entscheidung.url} (${link})`);
    } catch (e) {
      probleme++;
      await bericht(`- ❌ ${titel} – Kommentar fehlgeschlagen: ${e.message} (${link})`);
    }
  }
  if (probleme) {
    await bericht(`\n${probleme} Problem(e) – siehe oben.`);
    process.exitCode = 1;
  }
}

// Baut die Zuordnung aus den internen Plan-Dateien (Abschnitte „## … (NN)“ bzw. „### NN · …“).
async function zuordnungBauen() {
  const dateien = [new URL('intern/facebook/FACEBOOK-BEITRAEGE.md', ROOT)];
  const yt = new URL('intern/youtube/', ROOT);
  for (const name of (await readdir(yt)).filter((n) => /^RUNDE-\d+\.md$/.test(n)).sort()) dateien.push(new URL(name, yt));
  const reels = [];
  for (const datei of dateien) {
    const text = await readFile(datei, 'utf8');
    for (const m of text.matchAll(/^##+ (.+?)\n([\s\S]*?)(?=^##+ |(?![\s\S]))/gm)) {
      const [, kopf, inhalt] = m;
      const nr = /\((\d\d)\)$/.exec(kopf)?.[1] || /^(\d\d) ·/.exec(kopf)?.[1];
      if (!nr) continue;
      const fbText = inhalt.includes('FB-Text:') ? inhalt.split('FB-Text:')[1].trim() : inhalt.trim();
      const rezept = REZEPT_LINK.exec(fbText)?.[0];
      if (!rezept) continue;
      reels.push({ nr, facebook: /FB (\w\w \d\d\.\d\d\.\d{4} \d\d:\d\d)/.exec(kopf)?.[1] || null, anfang: ersteZeile(fbText), rezept });
    }
  }
  const doppelt = reels.filter((r, i) => reels.findIndex((s) => normalisiere(s.anfang) === normalisiere(r.anfang)) !== i);
  if (doppelt.length) throw new Error(`Gleicher Textanfang mehrfach: ${doppelt.map((r) => r.nr).join(', ')}`);
  const inhalt = {
    _hinweis: 'Zuordnung Facebook-Reel → Rezept für scripts/fb-rezept-kommentare.mjs. „anfang“ = erste Zeile des Reel-Texts. Neu erzeugen mit: node scripts/fb-rezept-kommentare.mjs zuordnung',
    reels,
  };
  await writeFile(MAPPING, `${JSON.stringify(inhalt, null, 2)}\n`);
  console.log(`${reels.length} Reels in data/facebook-reels.json`);
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const modus = process.argv[2];
  const job = modus === 'zuordnung' ? zuordnungBauen() : lauf({ probe: modus === 'probe' });
  job.catch((e) => {
    console.error(`Fehler: ${e.message}`);
    process.exitCode = 1;
  });
}
