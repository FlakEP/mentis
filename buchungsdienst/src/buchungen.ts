// Ablauf einer Buchung: freie Zeiten anbieten, vorläufig buchen, per Link bestätigen, absagen, verschieben,
// abgelaufene vorläufige Buchungen aufräumen. Benutzt von server.ts; getestet in buchungen.test.ts.
// Alle Änderungen laufen nacheinander (eine Warteschlange), damit niemals zwei Personen denselben Termin bekommen.

import { createHash, randomBytes } from 'node:crypto';
import type { Buchung, Kalender } from './kalender.ts';
import { TEXTE, terminText, type Postausgang } from './mail.ts';
import type { Speicher } from './speicher.ts';
import {
  berlinerWoche,
  berlinerZeit,
  freieZeiten,
  teileZu,
  ueberschneiden,
  type Art,
  type Intervall,
  type MitarbeiterLage,
  type Regeln,
} from './zeiten.ts';

export interface Person {
  /** Benutzername in Radicale */
  id: string;
  email: string;
}

export interface Einstellungen {
  regeln: Regeln;
  personen: Person[];
  /** Adresse der Website ohne „/“ am Ende, z. B. https://mentis.uno */
  website: string;
  /** Minuten, in denen eine vorläufige Buchung bestätigt werden muss */
  bestaetigenMinuten: number;
  /** Bis wie viele Stunden vorher kostenfrei verschoben oder abgesagt werden kann */
  stornoStunden: number;
  /** Ortsangabe für Termine vor Ort (in der Bestätigung) */
  ort: Record<'de' | 'en', Record<Art, string>>;
}

export interface Eingabe {
  art: Art;
  start: string;
  name: string;
  email: string;
  telefon: string;
  nachricht: string;
  einwilligung: boolean;
  sprache: 'de' | 'en';
  website: string;
}

export type Ergebnis<T = void> =
  { ok: true; wert: T } | { ok: false; grund: 'ungueltig' | 'vergeben' | 'unbekannt' | 'zu_spaet' };

const TAG = 24 * 3600_000;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const hash = (token: string) => createHash('sha256').update(token).digest('hex');

export class Buchungsdienst {
  private kette: Promise<unknown> = Promise.resolve();

  private readonly kalender: Kalender;
  private readonly speicher: Speicher;
  private readonly post: Postausgang;
  private readonly e: Einstellungen;
  private readonly jetzt: () => Date;

  constructor(kalender: Kalender, speicher: Speicher, post: Postausgang, e: Einstellungen, jetzt = () => new Date()) {
    this.kalender = kalender;
    this.speicher = speicher;
    this.post = post;
    this.e = e;
    this.jetzt = jetzt;
  }

  /** Führt Änderungen streng nacheinander aus. */
  private nacheinander<T>(arbeit: () => Promise<T>): Promise<T> {
    const lauf = this.kette.then(arbeit, arbeit);
    this.kette = lauf.catch(() => undefined);
    return lauf;
  }

  /** Lage aller Personen; der Zeitraum wird auf ganze Wochen erweitert, damit die Höchstzahlen stimmen. */
  private async lage(zeitraum: Intervall, ohneUid?: string): Promise<MitarbeiterLage[]> {
    const von = new Date(`${berlinerWoche(zeitraum.start)}T00:00:00Z`);
    von.setTime(von.getTime() - TAG);
    const bis = new Date(`${berlinerWoche(zeitraum.ende)}T00:00:00Z`);
    bis.setTime(bis.getTime() + 8 * TAG);
    const weit = { start: von, ende: bis };
    return Promise.all(
      this.e.personen.map(async ({ id }) => {
        const [fenster, termine] = await Promise.all([
          this.kalender.fenster(id, weit),
          this.kalender.termine(id, weit),
        ]);
        // Beim Verschieben zählt der eigene alte Termin nicht mit
        const ohneEigenen = ohneUid ? await this.ohneEigenen(id, termine, ohneUid) : termine;
        return { id, fenster, termine: ohneEigenen, ...this.speicher.grenzen(id) };
      }),
    );
  }

  private async ohneEigenen(id: string, termine: Intervall[], uid: string) {
    const eigener = await this.kalender.buchung(id, uid);
    if (!eigener) return termine;
    return termine.filter(
      (t) => !(t.start.getTime() === eigener.start.getTime() && t.ende.getTime() === eigener.ende.getTime()),
    );
  }

  async freie(art: Art, von: string, tage: number) {
    const start = berlinerZeit(von);
    const ende = new Date(`${von}T12:00:00Z`);
    ende.setUTCDate(ende.getUTCDate() + tage);
    const zeitraum = { start, ende: berlinerZeit(ende.toISOString().slice(0, 10)) };
    const zeiten = freieZeiten(await this.lage(zeitraum), art, zeitraum, this.jetzt(), this.e.regeln);
    return zeiten.map(({ start, ende }) => ({ start: start.toISOString(), ende: ende.toISOString() }));
  }

  private zeitAus(start: string): Intervall | null {
    const beginn = new Date(start);
    if (Number.isNaN(beginn.getTime())) return null;
    return { start: beginn, ende: new Date(beginn.getTime() + this.e.regeln.dauerMin * 60_000) };
  }

  private link(token: string, sprache: 'de' | 'en') {
    return `${this.e.website}${sprache === 'de' ? '/termin/' : '/en/appointment/'}#${token}`;
  }

  private angaben(b: Buchung, token: string) {
    return {
      name: b.name,
      art: b.art,
      termin: terminText(b.start, b.sprache),
      link: this.link(token, b.sprache),
      ort: this.e.ort[b.sprache][b.art],
    };
  }

  private email(person: string) {
    return this.e.personen.find((p) => p.id === person)?.email;
  }

  private async hinweisIntern(b: Buchung, ereignis: 'neu' | 'abgesagt' | 'verschoben') {
    const an = this.email(b.mitarbeiter);
    if (an) await this.post.sende({ an, ...TEXTE.hinweisIntern(ereignis, b.art, terminText(b.start, 'de')) });
  }

  buche(eingabe: Eingabe): Promise<Ergebnis> {
    return this.nacheinander(async () => {
      // Fangfeld gefüllt: so tun, als hätte es geklappt
      if (eingabe.website) return { ok: true, wert: undefined };
      const zeit = this.zeitAus(eingabe.start);
      const gueltig =
        zeit &&
        (eingabe.art === 'online' || eingabe.art === 'vor_ort') &&
        eingabe.name.trim().length > 0 &&
        eingabe.name.length <= 200 &&
        EMAIL.test(eingabe.email) &&
        eingabe.email.length <= 254 &&
        eingabe.telefon.length <= 50 &&
        eingabe.nachricht.length <= 1000 &&
        eingabe.einwilligung === true;
      if (!gueltig || !zeit) return { ok: false, grund: 'ungueltig' };

      const lage = await this.lage(zeit);
      const angeboten = freieZeiten(lage, eingabe.art, zeit, this.jetzt(), this.e.regeln).some(
        (z) => z.start.getTime() === zeit.start.getTime(),
      );
      const person = angeboten ? teileZu(lage, zeit, eingabe.art, this.e.regeln) : null;
      if (!person) return { ok: false, grund: 'vergeben' };

      const token = randomBytes(24).toString('base64url');
      const ablauf = new Date(this.jetzt().getTime() + this.e.bestaetigenMinuten * 60_000);
      const buchung: Buchung = {
        uid: `buchung-${randomBytes(12).toString('hex')}`,
        mitarbeiter: person,
        art: eingabe.art,
        ...zeit,
        status: 'vorlaeufig',
        name: eingabe.name.trim(),
        email: eingabe.email.trim(),
        telefon: eingabe.telefon.trim(),
        nachricht: eingabe.nachricht.trim(),
        sprache: eingabe.sprache === 'en' ? 'en' : 'de',
        tokenHash: hash(token),
        ablauf,
      };
      await this.kalender.speichere(buchung);
      this.speicher.setzeVerweis(buchung.tokenHash, {
        mitarbeiter: person,
        uid: buchung.uid,
        ablauf: ablauf.toISOString(),
      });
      await this.post.sende({
        an: buchung.email,
        ...TEXTE.bitteBestaetigen(buchung.sprache, this.angaben(buchung, token), this.e.bestaetigenMinuten),
      });
      return { ok: true, wert: undefined };
    });
  }

  private async finde(token: string): Promise<Buchung | null> {
    const verweis = this.speicher.verweis(hash(token));
    if (!verweis) return null;
    const buchung = await this.kalender.buchung(verweis.mitarbeiter, verweis.uid);
    if (!buchung || buchung.tokenHash !== hash(token)) return null;
    if (buchung.status === 'vorlaeufig' && buchung.ablauf && buchung.ablauf < this.jetzt()) return null;
    return buchung;
  }

  private kostenfrei(b: Buchung) {
    return b.start.getTime() - this.jetzt().getTime() >= this.e.stornoStunden * 3600_000;
  }

  /** Was die Verwaltungsseite anzeigt (keine Kontaktdaten). */
  async lese(token: string) {
    const b = await this.finde(token);
    if (!b) return null;
    return {
      art: b.art,
      start: b.start.toISOString(),
      ende: b.ende.toISOString(),
      status: b.status,
      aenderbar: this.kostenfrei(b),
      sprache: b.sprache,
    };
  }

  bestaetige(token: string): Promise<Ergebnis> {
    return this.nacheinander(async () => {
      const b = await this.finde(token);
      if (!b) return { ok: false, grund: 'unbekannt' };
      if (b.status === 'bestaetigt') return { ok: true, wert: undefined };
      const bestaetigt: Buchung = { ...b, status: 'bestaetigt', ablauf: null };
      await this.kalender.speichere(bestaetigt);
      this.speicher.setzeVerweis(b.tokenHash, { mitarbeiter: b.mitarbeiter, uid: b.uid, ablauf: null });
      await this.post.sende({
        an: b.email,
        ...TEXTE.bestaetigt(b.sprache, this.angaben(b, token), this.e.stornoStunden),
      });
      await this.hinweisIntern(b, 'neu');
      return { ok: true, wert: undefined };
    });
  }

  sageAb(token: string): Promise<Ergebnis> {
    return this.nacheinander(async () => {
      const b = await this.finde(token);
      if (!b) return { ok: false, grund: 'unbekannt' };
      if (b.status === 'bestaetigt' && !this.kostenfrei(b)) return { ok: false, grund: 'zu_spaet' };
      await this.kalender.loesche(b.mitarbeiter, b.uid);
      this.speicher.loescheVerweis(b.tokenHash);
      if (b.status === 'bestaetigt') {
        await this.post.sende({ an: b.email, ...TEXTE.abgesagt(b.sprache, this.angaben(b, token)) });
        await this.hinweisIntern(b, 'abgesagt');
      }
      return { ok: true, wert: undefined };
    });
  }

  verschiebe(token: string, start: string): Promise<Ergebnis> {
    return this.nacheinander(async () => {
      const b = await this.finde(token);
      if (!b) return { ok: false, grund: 'unbekannt' };
      if (!this.kostenfrei(b)) return { ok: false, grund: 'zu_spaet' };
      const zeit = this.zeitAus(start);
      if (!zeit) return { ok: false, grund: 'ungueltig' };
      const lage = await this.lage(zeit, b.uid);
      const frei = freieZeiten(lage, b.art, zeit, this.jetzt(), this.e.regeln).some(
        (z) => z.start.getTime() === zeit.start.getTime(),
      );
      // Möglichst bei derselben Person bleiben, sonst neu zuteilen
      const bisherige = lage.find((p) => p.id === b.mitarbeiter);
      const bleibt = bisherige && !bisherige.termine.some((t) => ueberschneiden(t, zeit)) && frei;
      const person = bleibt ? b.mitarbeiter : frei ? teileZu(lage, zeit, b.art, this.e.regeln) : null;
      if (!person) return { ok: false, grund: 'vergeben' };
      const neu: Buchung = { ...b, ...zeit, mitarbeiter: person };
      await this.kalender.speichere(neu);
      if (person !== b.mitarbeiter) await this.kalender.loesche(b.mitarbeiter, b.uid);
      this.speicher.setzeVerweis(b.tokenHash, {
        mitarbeiter: person,
        uid: b.uid,
        ablauf: b.ablauf?.toISOString() ?? null,
      });
      if (neu.status === 'bestaetigt') {
        await this.post.sende({
          an: b.email,
          ...TEXTE.bestaetigt(b.sprache, this.angaben(neu, token), this.e.stornoStunden),
        });
        await this.hinweisIntern(neu, 'verschoben');
      }
      return { ok: true, wert: undefined };
    });
  }

  /** Löscht vorläufige Buchungen, deren Bestätigungsfrist abgelaufen ist. Läuft regelmäßig (server.ts). */
  raeumeAuf(): Promise<number> {
    return this.nacheinander(async () => {
      let anzahl = 0;
      for (const [tokenHash, v] of this.speicher.alleVerweise()) {
        if (v.ablauf && new Date(v.ablauf) < this.jetzt()) {
          await this.kalender.loesche(v.mitarbeiter, v.uid);
          this.speicher.loescheVerweis(tokenHash);
          anzahl++;
        }
      }
      return anzahl;
    });
  }
}
