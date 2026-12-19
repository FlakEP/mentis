// Startet den Buchungsdienst: öffentliche Schnittstelle für die Website (/v1/…) und den Mitarbeitendenbereich (/intern).
// Einstellungen kommen aus Umgebungsvariablen (siehe .env.example). Aufruf: npm start (im Container automatisch).
// Protokolliert werden nur Methode, Pfadmuster und Status – keine Inhalte, keine IP-Adressen.

import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Buchungsdienst, type Einstellungen, type Person } from './buchungen.ts';
import { RadicaleKalender } from './kalender.ts';
import { KonsolenPostausgang, SmtpPostausgang } from './mail.ts';
import { DateiSpeicher } from './speicher.ts';
import { InternerBereich } from './intern.ts';

const umgebung = (name: string, standard?: string): string => {
  const wert = process.env[name] ?? standard;
  if (wert === undefined || wert === '') throw new Error(`Umgebungsvariable ${name} fehlt (siehe .env.example).`);
  return wert;
};
const zahl = (name: string, standard: number) => Number(process.env[name] ?? standard);

const personen: Person[] = JSON.parse(umgebung('MITARBEITENDE')) as Person[];
const website = umgebung('WEBSITE', 'https://mentis.uno');
const einstellungen: Einstellungen = {
  regeln: {
    dauerMin: zahl('DAUER_MINUTEN', 50),
    rasterMin: zahl('RASTER_MINUTEN', 60),
    pufferMin: zahl('PUFFER_MINUTEN', 10),
    vorlaufStunden: zahl('VORLAUF_STUNDEN', 24),
  },
  personen,
  website,
  bestaetigenMinuten: zahl('BESTAETIGEN_MINUTEN', 30),
  stornoStunden: zahl('STORNO_STUNDEN', 48),
  ort: {
    de: {
      online: process.env.ORT_ONLINE_DE ?? 'Den Link zum Videogespräch erhalten Sie vorab per E-Mail.',
      vor_ort: process.env.ORT_VOR_ORT_DE ?? 'In unseren Räumlichkeiten in Berlin-Dahlem',
    },
    en: {
      online: process.env.ORT_ONLINE_EN ?? 'You will receive the video link by email beforehand.',
      vor_ort: process.env.ORT_VOR_ORT_EN ?? 'At our premises in Berlin-Dahlem',
    },
  },
};

const radicale = {
  adresse: umgebung('RADICALE_ADRESSE', 'http://radicale:5232'),
  benutzer: umgebung('RADICALE_BENUTZER'),
  passwort: umgebung('RADICALE_PASSWORT'),
};
const kalender = new RadicaleKalender(radicale);
const speicher = new DateiSpeicher(join(umgebung('DATEN_ORDNER', '/daten'), 'buchungsdienst.json'));
// Ohne SMTP-Passwort (z. B. vor dem Wechsel auf Zoho Mail Lite) werden E-Mails nur angekündigt, nicht verschickt.
const post = process.env.SMTP_HOST && process.env.SMTP_PASSWORT
  ? new SmtpPostausgang({
      host: umgebung('SMTP_HOST'),
      port: zahl('SMTP_PORT', 465),
      benutzer: umgebung('SMTP_BENUTZER'),
      passwort: umgebung('SMTP_PASSWORT'),
      absender: umgebung('SMTP_ABSENDER'),
    })
  : new KonsolenPostausgang();
const dienst = new Buchungsdienst(kalender, speicher, post, einstellungen);
const intern = new InternerBereich(kalender, speicher, personen, radicale.adresse);

/* ---------- Hilfen ---------- */

function antworte(res: ServerResponse, status: number, daten?: unknown) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(daten === undefined ? '' : JSON.stringify(daten));
}

async function koerper(req: IncomingMessage): Promise<Record<string, unknown>> {
  let text = '';
  for await (const teil of req) {
    text += teil;
    if (text.length > 20_000) throw new Error('zu groß');
  }
  const daten: unknown = text ? JSON.parse(text) : {};
  return typeof daten === 'object' && daten !== null ? (daten as Record<string, unknown>) : {};
}

const s = (wert: unknown) => (typeof wert === 'string' ? wert : '');

/** Einfache Bremse gegen Massenanfragen: höchstens 20 Änderungen pro Stunde je Absender (nur im Arbeitsspeicher). */
const versuche = new Map<string, number[]>();
function gebremst(req: IncomingMessage): boolean {
  const absender = s(req.headers['x-forwarded-for']).split(',')[0]?.trim() || req.socket.remoteAddress || '?';
  const jetzt = Date.now();
  const liste = (versuche.get(absender) ?? []).filter((t) => jetzt - t < 3600_000);
  liste.push(jetzt);
  versuche.set(absender, liste);
  return liste.length > 20;
}
setInterval(() => versuche.clear(), 6 * 3600_000).unref();

const GRUND_STATUS = { ungueltig: 400, vergeben: 409, unbekannt: 404, zu_spaet: 409 } as const;

const DATEIEN: Record<string, [string, string]> = {
  '/intern': ['index.html', 'text/html; charset=utf-8'],
  '/intern/': ['index.html', 'text/html; charset=utf-8'],
  '/intern/app.js': ['app.js', 'text/javascript; charset=utf-8'],
  '/intern/stil.css': ['stil.css', 'text/css; charset=utf-8'],
};
const internOrdner = new URL('../intern/', import.meta.url).pathname;

/* ---------- Anfragen ---------- */

async function bearbeite(req: IncomingMessage, res: ServerResponse): Promise<string> {
  const url = new URL(req.url ?? '/', 'http://dienst');
  const pfad = url.pathname;

  // Website darf die öffentliche Schnittstelle aufrufen
  if (pfad.startsWith('/v1/')) {
    res.setHeader('Access-Control-Allow-Origin', website);
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    res.setHeader('Vary', 'Origin');
    if (req.method === 'OPTIONS') return (antworte(res, 204), 'OPTIONS /v1');
  }

  if (req.method === 'GET' && pfad === '/v1/zeiten') {
    const art = url.searchParams.get('art') === 'vor_ort' ? 'vor_ort' : 'online';
    const von = url.searchParams.get('von') ?? '';
    const tage = Math.min(Math.max(Number(url.searchParams.get('tage') ?? 7), 1), 14);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(von)) return (antworte(res, 400), 'GET /v1/zeiten');
    antworte(res, 200, { zeiten: await dienst.freie(art, von, tage) });
    return 'GET /v1/zeiten';
  }

  if (req.method === 'POST' && pfad === '/v1/buchungen') {
    if (gebremst(req)) return (antworte(res, 429), 'POST /v1/buchungen');
    const d = await koerper(req);
    const ergebnis = await dienst.buche({
      art: d.art === 'vor_ort' ? 'vor_ort' : 'online',
      start: s(d.start),
      name: s(d.name),
      email: s(d.email),
      telefon: s(d.telefon),
      nachricht: s(d.nachricht),
      einwilligung: d.einwilligung === true,
      sprache: d.sprache === 'en' ? 'en' : 'de',
      website: s(d.website),
    });
    antworte(
      res,
      ergebnis.ok ? 201 : GRUND_STATUS[ergebnis.grund],
      ergebnis.ok ? { ok: true } : { fehler: ergebnis.grund },
    );
    return 'POST /v1/buchungen';
  }

  const verwaltung = pfad.match(/^\/v1\/buchungen\/([\w-]{20,64})(?:\/(bestaetigen|absagen|verschieben))?$/);
  if (verwaltung) {
    const [, token = '', aktion] = verwaltung;
    if (req.method === 'GET' && !aktion) {
      const daten = await dienst.lese(token);
      antworte(res, daten ? 200 : 404, daten ?? { fehler: 'unbekannt' });
      return 'GET /v1/buchungen/:token';
    }
    if (req.method === 'POST' && aktion) {
      if (gebremst(req)) return (antworte(res, 429), `POST /v1/buchungen/:token/${aktion}`);
      const d = await koerper(req);
      const ergebnis =
        aktion === 'bestaetigen'
          ? await dienst.bestaetige(token)
          : aktion === 'absagen'
            ? await dienst.sageAb(token)
            : await dienst.verschiebe(token, s(d.start));
      antworte(
        res,
        ergebnis.ok ? 200 : GRUND_STATUS[ergebnis.grund],
        ergebnis.ok ? { ok: true } : { fehler: ergebnis.grund },
      );
      return `POST /v1/buchungen/:token/${aktion}`;
    }
  }

  // Mitarbeitendenbereich: Seite und Dateien
  const datei = DATEIEN[pfad];
  if (req.method === 'GET' && datei) {
    res.writeHead(200, {
      'Content-Type': datei[1],
      'Content-Security-Policy': "default-src 'self'; frame-ancestors 'none'",
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'no-store',
    });
    res.end(readFileSync(join(internOrdner, datei[0])));
    return `GET ${pfad}`;
  }
  if (pfad.startsWith('/intern/api/')) return intern.bearbeite(req, res, url, koerper);

  if (req.method === 'GET' && pfad === '/gesund') return (antworte(res, 200, { ok: true }), 'GET /gesund');
  antworte(res, 404);
  return `${req.method} (unbekannt)`;
}

const server = createServer((req, res) => {
  bearbeite(req, res)
    .then((muster) => console.log(`${muster} → ${res.statusCode}`))
    .catch((fehler: unknown) => {
      // Nur die Fehlerart protokollieren, keine Inhalte
      console.error(`Fehler: ${fehler instanceof Error ? fehler.message : 'unbekannt'}`);
      if (!res.headersSent) antworte(res, 500);
      else res.end();
    });
});

const port = zahl('PORT', 8080);
server.listen(port, () => console.log(`Buchungsdienst läuft auf Port ${port}`));

// Unbestätigte Buchungen regelmäßig freigeben
setInterval(() => {
  dienst.raeumeAuf().catch((fehler: unknown) => console.error(`Aufräumen fehlgeschlagen: ${String(fehler)}`));
}, 5 * 60_000).unref();
