// Lädt vor dem ersten Bild: Bricht der Browser einen weichen Seitenwechsel ab, ist das kein Fehler.
for (const name of ['pageswap', 'pagereveal']) addEventListener(name, (e) => { const t = e.viewTransition; if (t) for (const k of ['finished', 'ready', 'updateCallbackDone']) t[k]?.catch(() => {}); });
// Lässt der Browser den Übergang auf der neuen Seite aus, meldet er das als abgelehntes Versprechen, bevor ein Skript es abfangen kann.
addEventListener('unhandledrejection', (e) => { if (e.reason && e.reason.name === 'InvalidStateError' && /Transition was aborted|ViewTransition/.test(String(e.reason.message))) e.preventDefault(); });
