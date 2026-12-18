// Hilfsfunktionen der Terminauswahl: Wochen berechnen, freie Zeiten nach Tagen gruppieren, Datum und Uhrzeit schreiben.
// Läuft im Browser (src/scripts/buchung.ts); die Tests stehen in buchung.test.ts.
// Schnittstelle zum Buchungsdienst: siehe buchungsdienst/API.md.

export type GespraechsArt = "online" | "vor_ort";

/** Ein freier Termin, wie ihn der Buchungsdienst liefert (Zeitpunkte als ISO-Text mit Zeitzone). */
export interface FreieZeit {
  start: string;
  ende: string;
}

export interface Tag {
  /** Kalendertag in Berliner Zeit, z. B. „2027-01-04“ */
  datum: string;
  zeiten: FreieZeit[];
}

const ZEITZONE = "Europe/Berlin";

/** Kalendertag (JJJJ-MM-TT) eines Zeitpunkts in Berliner Zeit. */
export function kalendertag(zeitpunkt: Date): string {
  // en-CA schreibt Datumsangaben als JJJJ-MM-TT
  return new Intl.DateTimeFormat("en-CA", { timeZone: ZEITZONE }).format(
    zeitpunkt,
  );
}

/** Addiert Tage zu einem Kalendertag (JJJJ-MM-TT). */
export function plusTage(datum: string, tage: number): string {
  const d = new Date(`${datum}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + tage);
  return d.toISOString().slice(0, 10);
}

/** Montag der Woche, in der der Kalendertag liegt. */
export function wochenbeginn(datum: string): string {
  const wochentag = new Date(`${datum}T12:00:00Z`).getUTCDay(); // 0 = Sonntag
  return plusTage(datum, -((wochentag + 6) % 7));
}

/** Verteilt freie Zeiten auf die Tage ab „von“ (leere Tage bleiben in der Liste). */
export function nachTagen(
  zeiten: FreieZeit[],
  von: string,
  anzahl: number,
): Tag[] {
  const tage: Tag[] = Array.from({ length: anzahl }, (_, i) => ({
    datum: plusTage(von, i),
    zeiten: [],
  }));
  const sortiert = [...zeiten].sort(
    (a, b) => Date.parse(a.start) - Date.parse(b.start),
  );
  for (const zeit of sortiert) {
    tage
      .find((tag) => tag.datum === kalendertag(new Date(zeit.start)))
      ?.zeiten.push(zeit);
  }
  return tage;
}

const gebietsschema = (sprache: "de" | "en") =>
  sprache === "de" ? "de-DE" : "en-GB";

/** „Mo., 4. Jan.“ bzw. „Mon 4 Jan“ */
export function tagKurz(datum: string, sprache: "de" | "en"): string {
  return new Intl.DateTimeFormat(gebietsschema(sprache), {
    weekday: "short",
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  }).format(new Date(`${datum}T12:00:00Z`));
}

/** „4. Januar 2027“ bzw. „4 January 2027“ */
export function datumLang(datum: string, sprache: "de" | "en"): string {
  return new Intl.DateTimeFormat(gebietsschema(sprache), {
    dateStyle: "long",
    timeZone: "UTC",
  }).format(new Date(`${datum}T12:00:00Z`));
}

/** Uhrzeit in Berliner Zeit, z. B. „09:30“ */
export function uhrzeit(zeitpunkt: string, sprache: "de" | "en"): string {
  return new Intl.DateTimeFormat(gebietsschema(sprache), {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: ZEITZONE,
  }).format(new Date(zeitpunkt));
}

/** „Montag, 4. Januar 2027, 09:30“ für die Zusammenfassung */
export function terminLang(zeitpunkt: string, sprache: "de" | "en"): string {
  return new Intl.DateTimeFormat(gebietsschema(sprache), {
    dateStyle: "full",
    timeStyle: "short",
    timeZone: ZEITZONE,
  }).format(new Date(zeitpunkt));
}

/**
 * Erfundene freie Zeiten für die Vorschau (BUCHUNG_API = 'demo', nur lokal).
 * Werktags einige Zeiten, abhängig vom Datum, damit jede Woche anders aussieht.
 */
export function demoZeiten(
  von: string,
  anzahl: number,
  art: GespraechsArt,
  jetzt = new Date(),
): FreieZeit[] {
  const zeiten: FreieZeit[] = [];
  for (let i = 0; i < anzahl; i++) {
    const datum = plusTage(von, i);
    const wochentag = new Date(`${datum}T12:00:00Z`).getUTCDay();
    if (wochentag === 0 || wochentag === 6) continue;
    const tagZahl = Number(datum.slice(8, 10));
    for (const stunde of [9, 10, 11, 14, 15, 16, 17]) {
      if ((tagZahl + stunde + (art === "online" ? 0 : 1)) % 3 !== 0) continue;
      // Winterzeit-Versatz genügt für eine Vorschau
      const start = new Date(
        `${datum}T${String(stunde - 1).padStart(2, "0")}:00:00Z`,
      );
      if (start.getTime() - jetzt.getTime() < 24 * 3600 * 1000) continue;
      zeiten.push({
        start: start.toISOString(),
        ende: new Date(start.getTime() + 50 * 60 * 1000).toISOString(),
      });
    }
  }
  return zeiten;
}
