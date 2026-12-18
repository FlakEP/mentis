// Rechnet aus den freigegebenen Zeitfenstern, den bestehenden Terminen und den Höchstzahlen,
// welche Zeiten noch buchbar sind, und wer einen Termin übernimmt. Reine Logik ohne Netz, getestet in zeiten.test.ts.

export type Art = 'online' | 'vor_ort';

export interface Intervall {
  start: Date;
  ende: Date;
  /** Nur bei Terminen: false = sperrt die Zeit, zählt aber nicht für die Höchstzahlen (z. B. Urlaub) */
  zaehlt?: boolean;
}

/** Ein freigegebenes Zeitfenster („von–bis“), optional nur für eine Gesprächsart. */
export interface Fenster extends Intervall {
  arten: Art[];
}

/** Alles, was über eine Mitarbeiterin oder einen Mitarbeiter für die Rechnung bekannt ist. */
export interface MitarbeiterLage {
  id: string;
  fenster: Fenster[];
  /** Alle Termine im Kalender, auch selbst eingetragene (zählen für die Höchstzahlen) */
  termine: Intervall[];
  maxProTag: number | null;
  maxProWoche: number | null;
}

export interface Regeln {
  /** Dauer eines Erstgesprächs in Minuten */
  dauerMin: number;
  /** Abstand der angebotenen Startzeiten in Minuten (z. B. 60 = immer zur vollen Stunde ab Fensterbeginn) */
  rasterMin: number;
  /** Freie Zeit vor und nach jedem Termin in Minuten */
  pufferMin: number;
  /** Wie viele Stunden im Voraus frühestens gebucht werden kann */
  vorlaufStunden: number;
}

export interface FreieZeit extends Intervall {
  /** Wer diese Zeit übernehmen könnte (wird nicht nach außen gegeben) */
  mitarbeiter: string[];
}

const MINUTE = 60_000;
const ZEITZONE = 'Europe/Berlin';
const tagFormat = new Intl.DateTimeFormat('en-CA', { timeZone: ZEITZONE });

/** Kalendertag in Berliner Zeit, z. B. „2027-01-04“. */
export function berlinerTag(zeit: Date): string {
  return tagFormat.format(zeit);
}

/** Montag der Berliner Kalenderwoche als „JJJJ-MM-TT“. */
export function berlinerWoche(zeit: Date): string {
  const tag = berlinerTag(zeit);
  const mittag = new Date(`${tag}T12:00:00Z`);
  mittag.setUTCDate(mittag.getUTCDate() - ((mittag.getUTCDay() + 6) % 7));
  return mittag.toISOString().slice(0, 10);
}

export function ueberschneiden(a: Intervall, b: Intervall): boolean {
  return a.start < b.ende && b.start < a.ende;
}

function zaehle(termine: Intervall[], schluessel: (d: Date) => string, wert: string): number {
  return termine.filter((t) => t.zaehlt !== false && schluessel(t.start) === wert).length;
}

/** Kann diese Person zu dieser Zeit noch einen Termin übernehmen? */
export function istFrei(person: MitarbeiterLage, zeit: Intervall, art: Art, regeln: Regeln): boolean {
  const imFenster = person.fenster.some((f) => f.arten.includes(art) && f.start <= zeit.start && zeit.ende <= f.ende);
  if (!imFenster) return false;
  const mitPuffer = {
    start: new Date(zeit.start.getTime() - regeln.pufferMin * MINUTE),
    ende: new Date(zeit.ende.getTime() + regeln.pufferMin * MINUTE),
  };
  if (person.termine.some((t) => ueberschneiden(t, mitPuffer))) return false;
  if (person.maxProTag !== null && zaehle(person.termine, berlinerTag, berlinerTag(zeit.start)) >= person.maxProTag)
    return false;
  if (
    person.maxProWoche !== null &&
    zaehle(person.termine, berlinerWoche, berlinerWoche(zeit.start)) >= person.maxProWoche
  )
    return false;
  return true;
}

/** Alle buchbaren Zeiten im Zeitraum, nach Beginn sortiert. */
export function freieZeiten(
  lage: MitarbeiterLage[],
  art: Art,
  zeitraum: Intervall,
  jetzt: Date,
  regeln: Regeln,
): FreieZeit[] {
  const fruehestens = jetzt.getTime() + regeln.vorlaufStunden * 60 * MINUTE;
  const nachBeginn = new Map<number, FreieZeit>();
  for (const person of lage) {
    for (const fenster of person.fenster) {
      if (!fenster.arten.includes(art)) continue;
      for (
        let beginn = fenster.start.getTime();
        beginn + regeln.dauerMin * MINUTE <= fenster.ende.getTime();
        beginn += regeln.rasterMin * MINUTE
      ) {
        if (beginn < fruehestens || beginn < zeitraum.start.getTime() || beginn >= zeitraum.ende.getTime()) continue;
        const zeit = { start: new Date(beginn), ende: new Date(beginn + regeln.dauerMin * MINUTE) };
        if (!istFrei(person, zeit, art, regeln)) continue;
        const vorhanden = nachBeginn.get(beginn);
        if (vorhanden) {
          if (!vorhanden.mitarbeiter.includes(person.id)) vorhanden.mitarbeiter.push(person.id);
        } else nachBeginn.set(beginn, { ...zeit, mitarbeiter: [person.id] });
      }
    }
  }
  return [...nachBeginn.values()].sort((a, b) => a.start.getTime() - b.start.getTime());
}

/**
 * Automatische Zuteilung: Von allen, die frei sind, übernimmt die Person mit den wenigsten Terminen
 * in dieser Woche (bei Gleichstand: am selben Tag, dann alphabetisch). Null, wenn niemand frei ist.
 */
export function teileZu(lage: MitarbeiterLage[], zeit: Intervall, art: Art, regeln: Regeln): string | null {
  const woche = berlinerWoche(zeit.start);
  const tag = berlinerTag(zeit.start);
  const kandidaten = lage
    .filter((p) => istFrei(p, zeit, art, regeln))
    .map((p) => ({
      id: p.id,
      woche: zaehle(p.termine, berlinerWoche, woche),
      tag: zaehle(p.termine, berlinerTag, tag),
    }))
    .sort((a, b) => a.woche - b.woche || a.tag - b.tag || a.id.localeCompare(b.id));
  return kandidaten[0]?.id ?? null;
}

/** Zeitpunkt aus Berliner Datum und Uhrzeit, z. B. berlinerZeit('2027-07-05', '09:30') (Sommer- und Winterzeit). */
export function berlinerZeit(datum: string, uhrzeit = '00:00'): Date {
  const gewuenscht = Date.parse(`${datum}T${uhrzeit}:00Z`);
  let versuch = gewuenscht;
  // Zweimal angleichen genügt, auch an den Umstellungstagen
  for (let i = 0; i < 2; i++) {
    const teile = Object.fromEntries(
      new Intl.DateTimeFormat('en-GB', {
        timeZone: ZEITZONE,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        hourCycle: 'h23',
      })
        .formatToParts(new Date(versuch))
        .map((t) => [t.type, t.value]),
    );
    const angezeigt = Date.parse(`${teile.year}-${teile.month}-${teile.day}T${teile.hour}:${teile.minute}:00Z`);
    versuch += gewuenscht - angezeigt;
  }
  return new Date(versuch);
}
