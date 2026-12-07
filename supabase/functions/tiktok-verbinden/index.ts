// TikTok Login Kit (Web) für juka-cooking.de/tiktok/:
// 1. aktion "start": liefert die TikTok-Anmeldeadresse (Client-Key aus den Secrets).
// 2. aktion "code":  tauscht den Code serverseitig gegen Tokens, liest Profil und öffentliche
//    Videos und speichert den Refresh-Token in public.tiktok_verbindung (nur service_role).
// Gespeichert wird nur, wenn die Videos zu @juka.cooking gehören. Tokens verlassen die Funktion nie.
// Secrets (im Supabase-Dashboard gesetzt): TIKTOK_CLIENT_KEY, TIKTOK_CLIENT_SECRET,
// TIKTOK_SANDBOX_CLIENT_KEY, TIKTOK_SANDBOX_CLIENT_SECRET.
import { createClient } from 'npm:@supabase/supabase-js@2.45.4';

const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
const ORIGINS = new Set(['https://juka-cooking.de', 'https://www.juka-cooking.de']);
const REDIRECT = 'https://juka-cooking.de/tiktok/';
const API = 'https://open.tiktokapis.com/v2/';
const KONTO = /^https:\/\/www\.tiktok\.com\/@juka\.cooking\/video\/\d+\/?$/i;
const CDN = /(?:^|\.)tiktokcdn(?:-us|-eu)?\.com$/i;

function headersFor(origin: string) {
  return { 'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Headers': 'content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Cache-Control': 'no-store', 'Content-Type': 'application/json', Vary: 'Origin' };
}

function zugang(modus: string) {
  const pre = modus === 'sandbox' ? 'TIKTOK_SANDBOX_' : 'TIKTOK_';
  return { key: Deno.env.get(pre + 'CLIENT_KEY') ?? '', secret: Deno.env.get(pre + 'CLIENT_SECRET') ?? '' };
}

Deno.serve(async (req) => {
  const origin = req.headers.get('origin') ?? '';
  const headers = headersFor(ORIGINS.has(origin) ? origin : 'https://juka-cooking.de');
  const answer = (status: number, body: Record<string, unknown>) => new Response(JSON.stringify(body), { status, headers });
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers });
  if (req.method !== 'POST') return answer(405, { ok: false });
  if (!ORIGINS.has(origin)) return answer(403, { ok: false });

  let body: { aktion?: unknown; modus?: unknown; code?: unknown };
  try { body = JSON.parse((await req.text()).slice(0, 4000)); } catch { return answer(400, { ok: false, fehler: 'ungueltig' }); }
  const modus = body.modus === 'sandbox' ? 'sandbox' : 'live';
  const { key, secret } = zugang(modus);
  if (!key || !secret) return answer(503, { ok: false, fehler: 'einrichtung' });

  if (body.aktion === 'start') {
    const state = crypto.randomUUID();
    const url = new URL('https://www.tiktok.com/v2/auth/authorize/');
    url.search = new URLSearchParams({ client_key: key, scope: 'user.info.basic,video.list', response_type: 'code', redirect_uri: REDIRECT, state, disable_auto_auth: '1' }).toString();
    return answer(200, { ok: true, url: url.toString(), state });
  }

  if (body.aktion !== 'code') return answer(400, { ok: false, fehler: 'ungueltig' });
  const code = String(body.code ?? '');
  if (!code || code.length > 1000) return answer(400, { ok: false, fehler: 'ungueltig' });

  // 1. Code gegen Tokens tauschen
  const tokenRes = await fetch(API + 'oauth/token/', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_key: key, client_secret: secret, code, grant_type: 'authorization_code', redirect_uri: REDIRECT }),
  });
  const token = await tokenRes.json().catch(() => null);
  if (!token?.access_token || !token?.refresh_token) {
    console.error('TikTok-Token', tokenRes.status, token?.error ?? '', token?.log_id ?? '');
    return answer(502, { ok: false, fehler: 'token', code: typeof token?.error === 'string' ? token.error.slice(0, 40) : 'unbekannt' });
  }
  const auth = { authorization: `Bearer ${token.access_token}` };

  // 2. Profil
  const userRes = await fetch(API + 'user/info/?fields=open_id,avatar_url,display_name', { headers: auth });
  const user = (await userRes.json().catch(() => null))?.data?.user;
  if (!user?.open_id) return answer(502, { ok: false, fehler: 'profil' });

  // 3. Öffentliche Videos (erste Seite)
  const listRes = await fetch(API + 'video/list/?fields=id,share_url,cover_image_url,title,video_description', {
    method: 'POST', headers: { ...auth, 'content-type': 'application/json' }, body: JSON.stringify({ max_count: 12 }),
  });
  const list = await listRes.json().catch(() => null);
  const roh: Array<Record<string, string>> = Array.isArray(list?.data?.videos) ? list.data.videos : [];
  const videos = roh.map((v) => {
    let cover = '';
    try { const u = new URL(v.cover_image_url); if (u.protocol === 'https:' && CDN.test(u.hostname)) cover = u.toString(); } catch { /* ohne Bild */ }
    const link = String(v.share_url ?? '').split('?')[0];
    return { titel: String(v.title || v.video_description || '').slice(0, 140), cover, link };
  });

  // 4. Nur das Konto @juka.cooking darf gespeichert werden
  const eigenesKonto = videos.length > 0 && videos.every((v) => KONTO.test(v.link));
  if (!eigenesKonto) return answer(403, { ok: false, fehler: 'falsches_konto' });
  const { data: alt } = await db.from('tiktok_verbindung').select('open_id').eq('modus', modus).maybeSingle();
  if (alt && alt.open_id !== user.open_id) return answer(409, { ok: false, fehler: 'anderes_konto' });
  const refreshBis = Number.isFinite(token.refresh_expires_in) ? new Date(Date.now() + token.refresh_expires_in * 1000).toISOString() : null;
  const { error } = await db.from('tiktok_verbindung').upsert({ modus, open_id: user.open_id, refresh_token: token.refresh_token, refresh_bis: refreshBis, scope: String(token.scope ?? ''), aktualisiert: new Date().toISOString() });
  if (error) { console.error('Speichern', error.message); return answer(500, { ok: false, fehler: 'speichern' }); }

  return answer(200, { ok: true, modus, name: String(user.display_name ?? ''), avatar: CDN.test(new URL(user.avatar_url || 'https://x.invalid').hostname) ? user.avatar_url : '', videos });
});
