// glosuj: głosowanie na żywo na webinar albo wystąpienie. Worker = API nad D1 + statyczne widoki z public/.
// Widoki: / (telefon), /ekran (stream), /prowadzacy?k=HOST_KEY (sterowanie i eksport).
import { PYTANIA, PRYWATNOSC, pytanie } from './config.js';

const prywatnoscGotowa = () => !!(PRYWATNOSC.administrator && PRYWATNOSC.email);

const COOKIE = 'gid';
const ID_RE = /^[a-f0-9-]{36}$/;

const json = (body, status = 200, extra = {}) => new Response(JSON.stringify(body), {
  status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...extra },
});

const teraz = () => new Date().toISOString();

function voterZCookie(request) {
  const c = request.headers.get('cookie') || '';
  const m = c.match(/(?:^|;\s*)gid=([^;]+)/);
  return m && ID_RE.test(m[1]) ? m[1] : null;
}

// Ciasteczko funkcjonalne: tylko losowy identyfikator, żeby pilnować 1 głosu na pytanie. Bez analityki.
function setCookie(request, id) {
  const secure = new URL(request.url).protocol === 'https:' ? '; Secure' : '';
  return `${COOKIE}=${id}; Path=/; Max-Age=2592000; SameSite=Lax; HttpOnly${secure}`;
}

async function kluczOk(request, env) {
  const url = new URL(request.url);
  const dany = url.searchParams.get('k') || request.headers.get('x-klucz') || '';
  const wzor = env.HOST_KEY || '';
  if (!wzor || wzor.length < 12) return false; // bez sekretu nikt nie steruje (fail closed)
  const a = new TextEncoder().encode(dany);
  const b = new TextEncoder().encode(wzor);
  if (a.byteLength !== b.byteLength) return false;
  return crypto.subtle.timingSafeEqual(a, b);
}

// ---------------------------------------------------------------- stan publiczny (cache 1 s w izolacie)

let cache = { at: 0, body: null };

async function stanBaza(env) {
  return env.DB.prepare('SELECT active_q, show_results, epoch FROM state WHERE id = 1').first();
}

async function wynikiPytania(env, q) {
  const p = pytanie(q);
  const [rows, kart] = await env.DB.batch([
    env.DB.prepare('SELECT opt, COUNT(*) AS n FROM votes WHERE q = ? GROUP BY opt').bind(q),
    env.DB.prepare('SELECT COUNT(*) AS n FROM ballots WHERE q = ?').bind(q),
  ]);
  const wyniki = p.opcje.map(() => 0);
  for (const r of rows.results) if (r.opt >= 0 && r.opt < wyniki.length) wyniki[r.opt] = r.n;
  return { wyniki, glosy: kart.results[0]?.n || 0 };
}

async function stanPubliczny(env) {
  if (cache.body && Date.now() - cache.at < 1000) return cache.body;
  const s = await stanBaza(env);
  const body = { epoch: s.epoch, pokaz: !!s.show_results, q: null, glosy: 0, wyniki: [] };
  const p = s.active_q ? pytanie(s.active_q) : null;
  if (p) {
    body.q = { id: p.id, nr: PYTANIA.indexOf(p) + 1, z: PYTANIA.length, tekst: p.tekst, opcje: p.opcje, multi: !!p.multi, kontakt: prywatnoscGotowa() ? (p.kontakt ?? null) : null };
    if (body.q.kontakt != null) body.q.prywatnosc = PRYWATNOSC;
    Object.assign(body, await wynikiPytania(env, p.id));
  }
  cache = { at: Date.now(), body };
  return body;
}

// ---------------------------------------------------------------- uczestnik

async function apiGlos(request, env) {
  let voter = voterZCookie(request);
  const nowe = !voter;
  if (!voter) voter = crypto.randomUUID();
  const extra = nowe ? { 'set-cookie': setCookie(request, voter) } : {};

  let dane;
  try { dane = await request.json(); } catch { return json({ blad: 'zły format' }, 400, extra); }
  const s = await stanBaza(env);
  const p = pytanie(Number(dane.q));
  if (!p || s.active_q !== p.id) return json({ blad: 'To pytanie jest już zamknięte.' }, 409, extra);

  const opcje = [...new Set((Array.isArray(dane.opcje) ? dane.opcje : []).map(Number))]
    .filter((o) => Number.isInteger(o) && o >= 0 && o < p.opcje.length);
  if (!opcje.length || (!p.multi && opcje.length !== 1)) return json({ blad: 'Wybierz odpowiedź.' }, 400, extra);

  const at = teraz();
  const karta = await env.DB.prepare('INSERT OR IGNORE INTO ballots (q, voter, at) VALUES (?, ?, ?)').bind(p.id, voter, at).run();
  if (!karta.meta.changes) return json({ juz: true }, 200, extra);
  await env.DB.batch(opcje.map((o) => env.DB.prepare('INSERT OR IGNORE INTO votes (q, voter, opt, at) VALUES (?, ?, ?, ?)').bind(p.id, voter, o, at)));
  cache.at = 0;
  return json({ ok: true }, 200, extra);
}

async function apiKontakt(request, env) {
  if (!prywatnoscGotowa()) return json({ blad: 'Formularz kontaktu jest wyłączony.' }, 400);
  const voter = voterZCookie(request);
  if (!voter) return json({ blad: 'Najpierw zagłosuj.' }, 400);
  let dane;
  try { dane = await request.json(); } catch { return json({ blad: 'zły format' }, 400); }
  const kontakt = String(dane.kontakt || '').trim().replace(/\s+/g, ' ');
  if (dane.zgoda !== true) return json({ blad: 'Zaznacz zgodę na kontakt.' }, 400);
  if (kontakt.length < 5 || kontakt.length > 120) return json({ blad: 'Wpisz e-mail albo numer telefonu.' }, 400);
  const email = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(kontakt);
  const tel = /^[+()\d\s-]{7,20}$/.test(kontakt) && kontakt.replace(/\D/g, '').length >= 9;
  if (!email && !tel) return json({ blad: 'To nie wygląda na e-mail ani telefon.' }, 400);
  await env.DB.prepare(`INSERT INTO contacts (voter, kontakt, zgoda, at) VALUES (?, ?, 1, ?)
    ON CONFLICT(voter) DO UPDATE SET kontakt = excluded.kontakt, zgoda = 1, at = excluded.at`).bind(voter, kontakt, teraz()).run();
  return json({ ok: true });
}

// ---------------------------------------------------------------- prowadzący

async function apiHostStan(env) {
  const s = await stanBaza(env);
  const [glosy, kontakty, osoby] = await env.DB.batch([
    env.DB.prepare('SELECT q, COUNT(*) AS n FROM ballots GROUP BY q'),
    env.DB.prepare('SELECT COUNT(*) AS n FROM contacts'),
    env.DB.prepare('SELECT COUNT(DISTINCT voter) AS n FROM ballots'),
  ]);
  const ile = Object.fromEntries(glosy.results.map((r) => [r.q, r.n]));
  const aktywne = s.active_q ? await wynikiPytania(env, s.active_q) : null;
  return json({
    aktywne: s.active_q, pokaz: !!s.show_results, epoch: s.epoch,
    osoby: osoby.results[0].n, kontakty: kontakty.results[0].n,
    pytania: PYTANIA.map((p) => ({ id: p.id, tekst: p.tekst, opcje: p.opcje, multi: !!p.multi, kontakt: p.kontakt ?? null, glosy: ile[p.id] || 0 })),
    prywatnoscGotowa: prywatnoscGotowa(),
    wyniki: aktywne,
  });
}

async function apiHostAkcja(request, env, akcja) {
  let dane = {};
  try { dane = await request.json(); } catch { /* puste body */ }
  const at = teraz();
  if (akcja === 'aktywuj') {
    const q = dane.q == null ? null : Number(dane.q);
    if (q !== null && !pytanie(q)) return json({ blad: 'nie ma takiego pytania' }, 400);
    await env.DB.prepare('UPDATE state SET active_q = ?, updated_at = ? WHERE id = 1').bind(q, at).run();
  } else if (akcja === 'pokaz') {
    await env.DB.prepare('UPDATE state SET show_results = ?, updated_at = ? WHERE id = 1').bind(dane.pokaz ? 1 : 0, at).run();
  } else if (akcja === 'reset') {
    if (dane.potwierdz !== 'RESET') return json({ blad: 'brak potwierdzenia' }, 400);
    await env.DB.batch([
      env.DB.prepare('DELETE FROM votes'),
      env.DB.prepare('DELETE FROM ballots'),
      env.DB.prepare('DELETE FROM contacts'),
      env.DB.prepare('UPDATE state SET active_q = NULL, show_results = 0, epoch = epoch + 1, updated_at = ? WHERE id = 1').bind(at),
    ]);
  } else {
    return json({ blad: 'nieznana akcja' }, 404);
  }
  cache.at = 0;
  return apiHostStan(env);
}

// ---------------------------------------------------------------- CSV (średnik + BOM: Excel PL i Arkusze Google otwierają bez kreatora)

const czasPL = (iso) => new Date(iso).toLocaleString('sv-SE', { timeZone: 'Europe/Warsaw' });
const pole = (v) => {
  const s = v == null ? '' : String(v);
  return /[;"\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
const csv = (nazwa, naglowek, wiersze) => new Response(
  '﻿' + [naglowek, ...wiersze].map((w) => w.map(pole).join(';')).join('\r\n') + '\r\n',
  { headers: {
    'content-type': 'text/csv; charset=utf-8', 'cache-control': 'no-store',
    'content-disposition': `attachment; filename="${nazwa}-${new Date().toISOString().slice(0, 10)}.csv"`,
  } },
);
const tekstOpcji = (q, o) => pytanie(q)?.opcje[o] ?? `?${o}`;

async function odpowiedziOsob(env) {
  const { results } = await env.DB.prepare('SELECT q, voter, opt FROM votes ORDER BY voter, q, opt').all();
  const osoby = new Map();
  for (const r of results) {
    if (!osoby.has(r.voter)) osoby.set(r.voter, {});
    const o = osoby.get(r.voter);
    (o[r.q] ||= []).push(tekstOpcji(r.q, r.opt));
  }
  return osoby;
}

async function csvGlosy(env) {
  const { results } = await env.DB.prepare('SELECT q, voter, opt, at FROM votes ORDER BY at, voter, opt').all();
  return csv('glosy', ['pytanie_nr', 'pytanie', 'odpowiedz', 'glosujacy', 'czas'],
    results.map((r) => [r.q, pytanie(r.q)?.tekst, tekstOpcji(r.q, r.opt), r.voter, czasPL(r.at)]));
}

async function csvOsoby(env) {
  const osoby = await odpowiedziOsob(env);
  return csv('osoby', ['glosujacy', ...PYTANIA.map((p) => `p${p.id}`)],
    [...osoby].map(([v, o]) => [v, ...PYTANIA.map((p) => (o[p.id] || []).join(' + '))]));
}

async function csvKontakty(env) {
  const { results } = await env.DB.prepare('SELECT voter, kontakt, zgoda, at FROM contacts ORDER BY at').all();
  const osoby = await odpowiedziOsob(env);
  const j = (v, q) => (osoby.get(v)?.[q] || []).join(' + ');
  return csv('kontakty', ['czas', 'kontakt', 'zgoda', ...PYTANIA.map((p) => `p${p.id}`), 'glosujacy'],
    results.map((r) => [czasPL(r.at), r.kontakt, r.zgoda ? 'tak' : 'nie', ...PYTANIA.map((p) => j(r.voter, p.id)), r.voter]));
}

// ---------------------------------------------------------------- router

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const { pathname: p } = url;
    const m = request.method;

    try {
      if (p === '/api/stan' && m === 'GET') return json(await stanPubliczny(env));
      if (p === '/api/glos' && m === 'POST') return apiGlos(request, env);
      if (p === '/api/kontakt' && m === 'POST') return apiKontakt(request, env);

      if (p.startsWith('/api/host/') || p === '/prowadzacy' || p === '/prowadzacy.html') {
        if (!(await kluczOk(request, env))) return new Response('Nie ma takiej strony.', { status: 404 });
        if (p === '/prowadzacy' || p === '/prowadzacy.html') {
          const r = await env.ASSETS.fetch(new URL('/prowadzacy', url));
          const h = new Headers(r.headers);
          h.set('cache-control', 'no-store');
          h.set('referrer-policy', 'no-referrer');
          return new Response(r.body, { status: r.status, headers: h });
        }
        const akcja = p.slice('/api/host/'.length);
        if (akcja === 'stan' && m === 'GET') return apiHostStan(env);
        if (akcja === 'csv/glosy') return csvGlosy(env);
        if (akcja === 'csv/osoby') return csvOsoby(env);
        if (akcja === 'csv/kontakty') return csvKontakty(env);
        if (m === 'POST') return apiHostAkcja(request, env, akcja);
        return json({ blad: 'nie ma' }, 404);
      }
      if (p.startsWith('/api/')) return json({ blad: 'nie ma' }, 404);

      // Statyczne widoki. Na / od razu ciasteczko z identyfikatorem.
      const r = await env.ASSETS.fetch(request);
      if ((p === '/' || p === '/index.html') && !voterZCookie(request) && r.ok) {
        const h = new Headers(r.headers);
        h.append('set-cookie', setCookie(request, crypto.randomUUID()));
        h.set('cache-control', 'no-store');
        return new Response(r.body, { status: r.status, headers: h });
      }
      return r;
    } catch (e) {
      console.error(e);
      return json({ blad: 'Coś poszło nie tak, spróbuj za chwilę.' }, 500);
    }
  },
};
