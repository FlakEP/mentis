// Schnittstelle des Mitarbeitendenbereichs (/intern/api/…): eigene Zeitfenster ansehen, anlegen, löschen
// und die eigenen Höchstzahlen pro Tag und Woche setzen. Anmeldung mit Benutzername und Passwort von Radicale.
// Benutzt von server.ts; die Oberfläche liegt in intern/ (index.html, app.js, stil.css).

import { createHash } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Person } from './buchungen.ts';
import type { Kalender } from './kalender.ts';
import type { Speicher } from './speicher.ts';
import { berlinerZeit, type Art } from './zeiten.ts';

type Koerper = (req: IncomingMessage) => Promise<Record<string, unknown>>;

const DATUM = /^\d{4}-\d{2}-\d{2}$/;
const UHRZEIT = /^([01]\d|2[0-3]):[0-5]\d$/;

export class InternerBereich {
  /** Erfolgreiche Anmeldungen für 10 Minuten merken (nur Prüfsumme, kein Passwort) */
  private angemeldet = new Map<string, { person: string; bis: number }>();

  private readonly kalender: Kalender;
  private readonly speicher: Speicher;
  private readonly personen: Person[];
  private readonly radicaleAdresse: string;

  constructor(kalender: Kalender, speicher: Speicher, personen: Person[], radicaleAdresse: string) {
    this.kalender = kalender;
    this.speicher = speicher;
    this.personen = personen;
    this.radicaleAdresse = radicaleAdresse;
  }

  /** Prüft die Anmeldedaten bei Radicale: Wer dort sein eigenes Verzeichnis lesen darf, ist angemeldet. */
  private async person(req: IncomingMessage): Promise<string | null> {
    const kopf = req.headers.authorization ?? '';
    if (!kopf.startsWith('Basic ')) return null;
    const schluessel = createHash('sha256').update(kopf).digest('hex');
    const gemerkt = this.angemeldet.get(schluessel);
    if (gemerkt && gemerkt.bis > Date.now()) return gemerkt.person;
    const [benutzer = ''] = Buffer.from(kopf.slice(6), 'base64').toString('utf8').split(':');
    if (!this.personen.some((p) => p.id === benutzer)) return null;
    const antwort = await fetch(`${this.radicaleAdresse}/${encodeURIComponent(benutzer)}/`, {
      method: 'PROPFIND',
      headers: { Authorization: kopf, Depth: '0' },
    });
    if (antwort.status !== 207) return null;
    this.angemeldet.set(schluessel, { person: benutzer, bis: Date.now() + 10 * 60_000 });
    return benutzer;
  }

  private antworte(res: ServerResponse, status: number, daten?: unknown) {
    const kopf: Record<string, string> = {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    };
    if (status === 401) kopf['WWW-Authenticate'] = 'Basic realm="Mentis Uno intern", charset="UTF-8"';
    res.writeHead(status, kopf);
    res.end(daten === undefined ? '' : JSON.stringify(daten));
  }

  async bearbeite(req: IncomingMessage, res: ServerResponse, url: URL, koerper: Koerper): Promise<string> {
    const muster = `${req.method} ${url.pathname.replace(/\/fenster\/.+$/, '/fenster/:uid')}`;
    const person = await this.person(req);
    if (!person) return (this.antworte(res, 401), muster);
    const pfad = url.pathname.slice('/intern/api'.length);

    if (req.method === 'GET' && pfad === '/woche') {
      const von = url.searchParams.get('von') ?? '';
      if (!DATUM.test(von)) return (this.antworte(res, 400), muster);
      const bis = new Date(`${von}T12:00:00Z`);
      bis.setUTCDate(bis.getUTCDate() + 7);
      const zeitraum = { start: berlinerZeit(von), ende: berlinerZeit(bis.toISOString().slice(0, 10)) };
      const [fenster, termine] = await Promise.all([
        this.kalender.fensterMitUid(person, zeitraum),
        this.kalender.termine(person, zeitraum),
      ]);
      this.antworte(res, 200, { person, fenster, termine, grenzen: this.speicher.grenzen(person) });
      return muster;
    }

    if (req.method === 'POST' && pfad === '/fenster') {
      const d = await koerper(req);
      const datum = String(d.datum ?? '');
      const von = String(d.von ?? '');
      const bis = String(d.bis ?? '');
      const arten = (Array.isArray(d.arten) ? d.arten : []).filter((a): a is Art => a === 'online' || a === 'vor_ort');
      if (!DATUM.test(datum) || !UHRZEIT.test(von) || !UHRZEIT.test(bis) || von >= bis || arten.length === 0)
        return (this.antworte(res, 400, { fehler: 'ungueltig' }), muster);
      const uid = await this.kalender.legeFensterAn(person, {
        start: berlinerZeit(datum, von),
        ende: berlinerZeit(datum, bis),
        arten,
      });
      this.antworte(res, 201, { uid });
      return muster;
    }

    const loeschen = pfad.match(/^\/fenster\/([\w.@-]+)$/);
    if (req.method === 'DELETE' && loeschen?.[1]) {
      await this.kalender.loescheFenster(person, loeschen[1]);
      this.antworte(res, 204);
      return muster;
    }

    if (req.method === 'PUT' && pfad === '/grenzen') {
      const d = await koerper(req);
      const wert = (x: unknown) =>
        x === null || x === '' || x === undefined ? null : Math.max(0, Math.floor(Number(x)));
      const grenzen = { maxProTag: wert(d.maxProTag), maxProWoche: wert(d.maxProWoche) };
      if (Number.isNaN(grenzen.maxProTag) || Number.isNaN(grenzen.maxProWoche))
        return (this.antworte(res, 400, { fehler: 'ungueltig' }), muster);
      this.speicher.setzeGrenzen(person, grenzen);
      this.antworte(res, 200, grenzen);
      return muster;
    }

    this.antworte(res, 404);
    return muster;
  }
}
