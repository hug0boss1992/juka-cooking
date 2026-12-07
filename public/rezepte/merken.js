// „Link teilen“ auf Rezeptseiten: am Handy das Teilen-Menü des Geräts, sonst Link kopieren.
// Kein fremdes Skript, nichts wird übertragen außer durch die Auswahl der Nutzerin.
(() => {
  const btn = document.querySelector('.rn-save-share');
  if (!btn) return;
  const url = btn.dataset.url || location.href;
  const title = btn.dataset.title || document.title;
  const label = btn.textContent;
  const melde = (text) => { btn.textContent = text; setTimeout(() => { btn.textContent = label; }, 2500); };
  if (!navigator.share && !navigator.clipboard) return;
  btn.hidden = false;
  btn.addEventListener('click', async () => {
    if (navigator.share) {
      try { await navigator.share({ title, url }); } catch { /* abgebrochen */ }
      return;
    }
    try { await navigator.clipboard.writeText(url); melde('Link kopiert ✓'); } catch { melde('Kopieren nicht möglich'); }
  });
})();
