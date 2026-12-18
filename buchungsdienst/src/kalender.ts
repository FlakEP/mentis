// Zugriff auf die Kalender der Mitarbeitenden in Radicale (CalDAV): freigegebene Zeitfenster lesen,
// Termine lesen, Buchungen anlegen, ändern und löschen. Benutzt von buchungen.ts und intern.ts.
// Je Person zwei Kalender: „verfuegbar“ (Zeitfenster) und „termine“ (alle Termine, auch selbst eingetragene).

import ICAL from 'ical.js';
import type { Art, Fenster, Intervall } from './zeiten.ts';

/** Eine Buchung, wie sie als Termin im Kalender steht. */
export interface Buchung {
  uid: string;
  mitarbeiter: string;
  art: Art;
  start: Date;
  ende: Date;
  status: 'vorlaeufig' | 'bestaetigt';
  name: string;
  email: string;
  telefon: string;
  nachricht: string;
  sprache: 'de' | 'en';
  /** SHA-256 des Verwaltungslinks (der Link selbst wird nie gespeichert) */
  tokenHash: string;
  /** Nur bei vorläufigen Buchungen: bis wann bestätigt werden muss */
  ablauf: Date | null;
}

export interface TerminEintrag extends Intervall {
  /** Ganztägige Einträge (z. B. Urlaub) sperren den Tag, zählen aber nicht als Termin */
  zaehlt: boolean;
}

export interface Kalender {
  fenster(mitarbeiter: string, zeitraum: Intervall): Promise<Fenster[]>;
  termine(mitarbeiter: string, zeitraum: Intervall): Promise<TerminEintrag[]>;
  buchung(mitarbeiter: string, uid: string): Promise<Buchung | null>;
  speichere(buchung: Buchung): Promise<void>;
  loesche(mitarbeiter: string, uid: string): Promise<void>;
  /** Zeitfenster im Kalender „verfuegbar“ anlegen bzw. löschen (Mitarbeitendenbereich) */
  legeFensterAn(mitarbeiter: string, fenster: Fenster): Promise<string>;
  loescheFenster(mitarbeiter: string, uid: string): Promise<void>;
  /** Fenster mit UID, für die Anzeige im Mitarbeitendenbereich */
  fensterMitUid(mitarbeiter: string, zeitraum: Intervall): Promise<(Fenster & { uid: string })[]>;
}

/* ---------- iCalendar lesen und schreiben ---------- */

/** Gesprächsart eines Zeitfensters aus dem Titel: „online“, „vor Ort“ oder beides. */
export function artenAusTitel(titel: string): Art[] {
  const t = titel.toLowerCase();
  const online = t.includes('online');
  const vorOrt = t.includes('vor ort') || t.includes('vor-ort') || t.includes('praxis');
  if (online && !vorOrt) return ['online'];
  if (vorOrt && !online) return ['vor_ort'];
  return ['online', 'vor_ort'];
}

interface Vorkommen extends Intervall {
  uid: string;
  titel: string;
  ganztaegig: boolean;
  ereignis: ICAL.Event;
}

/** Alle Vorkommen der Termine in einem iCalendar-Text im Zeitraum (Wiederholungen aufgelöst). */
export function vorkommen(ics: string, zeitraum: Intervall): Vorkommen[] {
  const ergebnis: Vorkommen[] = [];
  const komponente = new ICAL.Component(ICAL.parse(ics));
  for (const vevent of komponente.getAllSubcomponents('vevent')) {
    const ereignis = new ICAL.Event(vevent);
    if (ereignis.isRecurrenceException()) continue;
    const titel = ereignis.summary ?? '';
    const ganztaegig = ereignis.startDate.isDate;
    const dauer = ereignis.endDate.toJSDate().getTime() - ereignis.startDate.toJSDate().getTime();
    const hinzufuegen = (start: Date, ende: Date) => {
      if (start < zeitraum.ende && zeitraum.start < ende)
        ergebnis.push({ uid: ereignis.uid, titel, ganztaegig, start, ende, ereignis });
    };
    if (!ereignis.isRecurring()) {
      hinzufuegen(ereignis.startDate.toJSDate(), ereignis.endDate.toJSDate());
      continue;
    }
    const iterator = ereignis.iterator();
    for (let n = 0, naechste = iterator.next(); naechste && n < 2000; n++, naechste = iterator.next()) {
      const details = ereignis.getOccurrenceDetails(naechste);
      const start = details.startDate.toJSDate();
      if (start >= zeitraum.ende) break;
      hinzufuegen(start, new Date(start.getTime() + dauer));
    }
  }
  return ergebnis;
}

const X = {
  art: 'x-mu-art',
  status: 'x-mu-status',
  email: 'x-mu-email',
  name: 'x-mu-name',
  telefon: 'x-mu-telefon',
  sprache: 'x-mu-sprache',
  token: 'x-mu-token',
  ablauf: 'x-mu-ablauf',
} as const;

const ART_TEXT: Record<Art, string> = { online: 'online', vor_ort: 'vor Ort' };

function utc(datum: Date): ICAL.Time {
  return ICAL.Time.fromJSDate(datum, true);
}

/** Buchung als iCalendar-Text (für den Kalender der zuständigen Person). */
export function buchungAlsIcs(b: Buchung): string {
  const kalender = new ICAL.Component(['vcalendar', [], []]);
  kalender.addPropertyWithValue('prodid', '-//Mentis Uno//Buchungsdienst//DE');
  kalender.addPropertyWithValue('version', '2.0');
  const vevent = new ICAL.Component('vevent');
  vevent.addPropertyWithValue('uid', b.uid);
  vevent.addPropertyWithValue('dtstamp', utc(new Date()));
  vevent.addPropertyWithValue('dtstart', utc(b.start));
  vevent.addPropertyWithValue('dtend', utc(b.ende));
  const vorlaeufig = b.status === 'vorlaeufig' ? ' (noch nicht bestätigt)' : '';
  vevent.addPropertyWithValue('summary', `Erstgespräch ${ART_TEXT[b.art]}: ${b.name}${vorlaeufig}`);
  vevent.addPropertyWithValue(
    'description',
    [`E-Mail: ${b.email}`, b.telefon && `Telefon: ${b.telefon}`, b.nachricht && `Nachricht:\n${b.nachricht}`]
      .filter(Boolean)
      .join('\n'),
  );
  vevent.addPropertyWithValue('status', b.status === 'bestaetigt' ? 'CONFIRMED' : 'TENTATIVE');
  vevent.addPropertyWithValue('categories', 'Mentis-Buchung');
  vevent.addPropertyWithValue(X.art, b.art);
  vevent.addPropertyWithValue(X.status, b.status);
  vevent.addPropertyWithValue(X.email, b.email);
  vevent.addPropertyWithValue(X.name, b.name);
  vevent.addPropertyWithValue(X.telefon, b.telefon);
  vevent.addPropertyWithValue(X.sprache, b.sprache);
  vevent.addPropertyWithValue(X.token, b.tokenHash);
  if (b.ablauf) vevent.addPropertyWithValue(X.ablauf, b.ablauf.toISOString());
  kalender.addSubcomponent(vevent);
  return kalender.toString();
}

/** Liest eine vom Dienst angelegte Buchung zurück (null bei fremden Terminen). */
export function buchungAusIcs(ics: string, mitarbeiter: string): Buchung | null {
  const vevent = new ICAL.Component(ICAL.parse(ics)).getFirstSubcomponent('vevent');
  if (!vevent) return null;
  const wert = (name: string) => String(vevent.getFirstPropertyValue(name) ?? '');
  const tokenHash = wert(X.token);
  if (!tokenHash) return null;
  const ereignis = new ICAL.Event(vevent);
  const ablauf = wert(X.ablauf);
  const beschreibung = wert('description');
  return {
    uid: ereignis.uid,
    mitarbeiter,
    art: wert(X.art) === 'vor_ort' ? 'vor_ort' : 'online',
    start: ereignis.startDate.toJSDate(),
    ende: ereignis.endDate.toJSDate(),
    status: wert(X.status) === 'bestaetigt' ? 'bestaetigt' : 'vorlaeufig',
    name: wert(X.name),
    email: wert(X.email),
    telefon: wert(X.telefon),
    nachricht: beschreibung.includes('Nachricht:\n') ? (beschreibung.split('Nachricht:\n')[1] ?? '') : '',
    sprache: wert(X.sprache) === 'en' ? 'en' : 'de',
    tokenHash,
    ablauf: ablauf ? new Date(ablauf) : null,
  };
}

/** Zeitfenster als iCalendar-Text. */
export function fensterAlsIcs(uid: string, f: Fenster): string {
  const kalender = new ICAL.Component(['vcalendar', [], []]);
  kalender.addPropertyWithValue('prodid', '-//Mentis Uno//Buchungsdienst//DE');
  kalender.addPropertyWithValue('version', '2.0');
  const vevent = new ICAL.Component('vevent');
  vevent.addPropertyWithValue('uid', uid);
  vevent.addPropertyWithValue('dtstamp', utc(new Date()));
  vevent.addPropertyWithValue('dtstart', utc(f.start));
  vevent.addPropertyWithValue('dtend', utc(f.ende));
  const titel = f.arten.length === 2 ? 'Verfügbar' : f.arten[0] === 'online' ? 'Verfügbar online' : 'Verfügbar vor Ort';
  vevent.addPropertyWithValue('summary', titel);
  vevent.addPropertyWithValue('transp', 'TRANSPARENT');
  kalender.addSubcomponent(vevent);
  return kalender.toString();
}

/* ---------- Radicale (CalDAV über HTTP) ---------- */

export interface RadicaleEinstellungen {
  /** z. B. http://radicale:5232 (im selben Docker-Netz, nicht öffentlich) */
  adresse: string;
  benutzer: string;
  passwort: string;
}

const datumCaldav = (d: Date) =>
  d
    .toISOString()
    .replace(/[-:]/g, '')
    .replace(/\.\d{3}/, '');

export class RadicaleKalender implements Kalender {
  private readonly e: RadicaleEinstellungen;
  constructor(e: RadicaleEinstellungen) {
    this.e = e;
  }

  private pfad(mitarbeiter: string, kalender: 'verfuegbar' | 'termine', datei = '') {
    return `${this.e.adresse}/${encodeURIComponent(mitarbeiter)}/${kalender}/${datei}`;
  }

  private async anfrage(url: string, init: RequestInit): Promise<Response> {
    const antwort = await fetch(url, {
      ...init,
      headers: {
        Authorization: `Basic ${Buffer.from(`${this.e.benutzer}:${this.e.passwort}`).toString('base64')}`,
        ...init.headers,
      },
    });
    if (!antwort.ok && antwort.status !== 404)
      throw new Error(`Radicale antwortet mit ${antwort.status} (${init.method})`);
    return antwort;
  }

  /** CalDAV-Abfrage: alle Termine, die den Zeitraum berühren, als iCalendar-Texte. */
  private async abfrage(mitarbeiter: string, kalender: 'verfuegbar' | 'termine', zeitraum: Intervall) {
    const koerper = `<?xml version="1.0" encoding="utf-8"?>
<c:calendar-query xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav">
  <d:prop><c:calendar-data/></d:prop>
  <c:filter><c:comp-filter name="VCALENDAR"><c:comp-filter name="VEVENT">
    <c:time-range start="${datumCaldav(zeitraum.start)}" end="${datumCaldav(zeitraum.ende)}"/>
  </c:comp-filter></c:comp-filter></c:filter>
</c:calendar-query>`;
    const antwort = await this.anfrage(this.pfad(mitarbeiter, kalender), {
      method: 'REPORT',
      headers: { Depth: '1', 'Content-Type': 'application/xml; charset=utf-8' },
      body: koerper,
    });
    if (antwort.status === 404) return [];
    const xml = await antwort.text();
    // Die Kalenderdaten stehen als Text im XML; Sonderzeichen sind maskiert
    return [...xml.matchAll(/<(?:\w+:)?calendar-data[^>]*>([\s\S]*?)<\/(?:\w+:)?calendar-data>/g)].map((t) =>
      (t[1] ?? '')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&quot;/g, '"')
        .replace(/&#13;/g, '\r')
        .replace(/&amp;/g, '&'),
    );
  }

  async fensterMitUid(mitarbeiter: string, zeitraum: Intervall) {
    const texte = await this.abfrage(mitarbeiter, 'verfuegbar', zeitraum);
    return texte
      .flatMap((ics) => vorkommen(ics, zeitraum))
      .filter((v) => !v.ganztaegig)
      .map((v) => ({ uid: v.uid, start: v.start, ende: v.ende, arten: artenAusTitel(v.titel) }));
  }

  async fenster(mitarbeiter: string, zeitraum: Intervall): Promise<Fenster[]> {
    return (await this.fensterMitUid(mitarbeiter, zeitraum)).map(({ start, ende, arten }) => ({ start, ende, arten }));
  }

  async termine(mitarbeiter: string, zeitraum: Intervall): Promise<TerminEintrag[]> {
    const texte = await this.abfrage(mitarbeiter, 'termine', zeitraum);
    return texte
      .flatMap((ics) => vorkommen(ics, zeitraum))
      .filter((v) => v.ereignis.component.getFirstPropertyValue('status') !== 'CANCELLED')
      .map((v) => ({ start: v.start, ende: v.ende, zaehlt: !v.ganztaegig }));
  }

  async buchung(mitarbeiter: string, uid: string): Promise<Buchung | null> {
    const antwort = await this.anfrage(this.pfad(mitarbeiter, 'termine', `${uid}.ics`), { method: 'GET' });
    if (antwort.status === 404) return null;
    return buchungAusIcs(await antwort.text(), mitarbeiter);
  }

  async speichere(b: Buchung): Promise<void> {
    await this.anfrage(this.pfad(b.mitarbeiter, 'termine', `${b.uid}.ics`), {
      method: 'PUT',
      headers: { 'Content-Type': 'text/calendar; charset=utf-8' },
      body: buchungAlsIcs(b),
    });
  }

  async loesche(mitarbeiter: string, uid: string): Promise<void> {
    await this.anfrage(this.pfad(mitarbeiter, 'termine', `${uid}.ics`), { method: 'DELETE' });
  }

  async legeFensterAn(mitarbeiter: string, f: Fenster): Promise<string> {
    const uid = `fenster-${crypto.randomUUID()}`;
    await this.anfrage(this.pfad(mitarbeiter, 'verfuegbar', `${uid}.ics`), {
      method: 'PUT',
      headers: { 'Content-Type': 'text/calendar; charset=utf-8' },
      body: fensterAlsIcs(uid, f),
    });
    return uid;
  }

  async loescheFenster(mitarbeiter: string, uid: string): Promise<void> {
    await this.anfrage(this.pfad(mitarbeiter, 'verfuegbar', `${encodeURIComponent(uid)}.ics`), { method: 'DELETE' });
  }
}
