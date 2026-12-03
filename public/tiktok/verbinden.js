// TikTok-Verbindung für @juka.cooking (Login Kit Web). Der Token-Tausch läuft serverseitig
// in der Supabase-Funktion tiktok-verbinden; diese Seite sieht nie ein Token.
(() => {
  const FN = 'https://qwfbzcbcfznctzyoqbky.supabase.co/functions/v1/tiktok-verbinden';
  const $ = (id) => document.getElementById(id);
  const status = (text) => { $('status').textContent = text; };
  const params = new URLSearchParams(location.search);

  // Sandbox für den Test vor der Freigabe: einmal mit ?modus=sandbox öffnen.
  let modus = 'live';
  try {
    if (params.get('modus') === 'sandbox' || params.get('modus') === 'live') sessionStorage.setItem('tiktok-modus', params.get('modus'));
    modus = sessionStorage.getItem('tiktok-modus') === 'sandbox' ? 'sandbox' : 'live';
  } catch { /* ohne Speicher: live */ }

  async function rufe(daten) {
    const res = await fetch(FN, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...daten, modus }) });
    return res.json().catch(() => ({ ok: false, fehler: 'netz' }));
  }

  const meldungen = {
    einrichtung: 'Die Verbindung ist noch nicht eingerichtet.',
    token: 'TikTok hat die Anmeldung nicht bestätigt. Bitte erneut versuchen.',
    falsches_konto: 'Bitte mit dem Konto @juka.cooking anmelden.',
    anderes_konto: 'Es ist bereits ein anderes Konto verbunden.',
    netz: 'Keine Verbindung zum Server. Bitte erneut versuchen.',
  };

  $('verbinden').addEventListener('click', async () => {
    $('verbinden').disabled = true;
    status('Weiter zu TikTok …');
    const antwort = await rufe({ aktion: 'start' });
    if (!antwort.ok || !antwort.url) { status(meldungen[antwort.fehler] || 'Es ist ein Fehler aufgetreten.'); $('verbinden').disabled = false; return; }
    try { sessionStorage.setItem('tiktok-state', antwort.state); } catch { /* weiter ohne Prüfung nicht erlaubt */ }
    location.assign(antwort.url);
  });

  function karte(video) {
    const a = document.createElement('a');
    a.className = 'karte';
    a.href = video.link;
    a.target = '_blank';
    a.rel = 'noopener';
    if (video.cover) {
      const img = document.createElement('img');
      img.src = video.cover;
      img.alt = '';
      img.loading = 'lazy';
      img.referrerPolicy = 'no-referrer';
      a.append(img);
    }
    const p = document.createElement('span');
    p.textContent = video.titel || 'Video auf TikTok ansehen';
    a.append(p);
    return a;
  }

  async function rueckkehr() {
    const code = params.get('code');
    const fehler = params.get('error');
    if (!code && !fehler) return;
    history.replaceState(null, '', location.pathname);
    if (fehler) { status('Die Anmeldung bei TikTok wurde abgebrochen.'); return; }
    let erwartet = null;
    try { erwartet = sessionStorage.getItem('tiktok-state'); sessionStorage.removeItem('tiktok-state'); } catch { /* */ }
    if (!erwartet || erwartet !== params.get('state')) { status('Die Anmeldung konnte nicht zugeordnet werden. Bitte erneut verbinden.'); return; }
    $('start').hidden = true;
    status('Verbindung wird hergestellt und Videos werden geladen …');
    const antwort = await rufe({ aktion: 'code', code });
    if (!antwort.ok) { $('start').hidden = false; status(meldungen[antwort.fehler] || 'Es ist ein Fehler aufgetreten.'); return; }
    status('');
    $('name').textContent = antwort.name || '@juka.cooking';
    if (antwort.avatar) { $('avatar').src = antwort.avatar; $('avatar').referrerPolicy = 'no-referrer'; $('avatar').hidden = false; }
    $('videos').replaceChildren(...antwort.videos.map(karte));
    $('ergebnis').hidden = false;
  }

  rueckkehr();
})();
