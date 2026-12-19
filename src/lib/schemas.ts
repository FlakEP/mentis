// Prüfregeln (Zod-Schemas) für alle Dateien in inhalte/: welche Felder es gibt und welche Pflicht sind.
// Benutzt von src/content.config.ts (Astro) und src/lib/inhalte-pruefen.ts (deutsche Fehlermeldungen beim Start).
// ÄNDERN: Wer in einer Inhaltsdatei ein neues Feld einführt, ergänzt es hier im passenden Schema.

import { z } from 'astro/zod';

/* ---------- Bausteine ---------- */

/** Ein Text, der nicht leer sein darf. */
const text = z.string().trim().min(1);

/** Ein Text, der leer bleiben darf (z. B. Telefonnummer). */
const optionalerText = z.string().default('');

/** Ein Text in beiden Sprachen. */
const zweisprachig = z.strictObject({ de: text, en: text });

/** Ein Text in beiden Sprachen, der leer sein darf (z. B. „zeitraum“ bei den Intelligenz-Tests). */
const zweisprachigOptional = z.strictObject({ de: z.string(), en: z.string() });

/** Preis: eine Zahl oder ein Platzhalter. */
const preis = z.union([z.number(), text]).transform((wert) => String(wert));

const bereich = z.enum(['adhs', 'intelligenz', 'klinisch']);

const seitenkopf = z.strictObject({
  ueberschrift: text,
  unterzeile: text,
});

/** Felder, die jede Seite hat. */
const seitenBasis = {
  seitentitel: text,
  beschreibung: text,
  noindex: z.boolean().default(false),
};

/* ---------- Seiten (inhalte/seiten/de|en/*.md) ---------- */

export const startseiteSchema = z.strictObject({
  ...seitenBasis,
  hero: z.strictObject({
    /** Kurze Zeile über den wechselnden Texten (die eigentliche h1 der Seite) */
    ueberschrift: text,
    /** Bilder der Slideshow mit Text; bild = Dateiname in src/assets/bilder/ ohne Endung */
    folien: z
      .array(
        z.strictObject({
          bild: text,
          ausschnitt: z.string().default('center'),
          titel: text,
          text,
        }),
      )
      .min(1),
  }),
  netz: z.strictObject({ ueberschrift: text, text, beschreibung: text }),
  profil: z.strictObject({
    ueberschrift: text,
    text,
    bereiche: z.array(text).length(5),
    hinweis: text,
  }),
  ablauf: z.strictObject({
    ueberschrift: text,
    schritte: z.array(z.strictObject({ titel: text, text })).min(1),
  }),
  gutachten: z.strictObject({ ueberschrift: text, text, button: text }),
  selbsttests_teaser: z.strictObject({ ueberschrift: text, text }),
  kosten: z.strictObject({ ueberschrift: text }),
});

export const leistungsseiteSchema = z.strictObject({
  ...seitenBasis,
  selbsttests: z.array(text).min(1).max(2),
  preis_ab: preis,
  dauer: text,
  krisenhinweis_anzeigen: z.boolean().default(false),
  einstieg: seitenkopf,
});

export const ueberUnsSchema = z.strictObject({
  ...seitenBasis,
  einstieg: seitenkopf,
  personen: z
    .array(
      z.strictObject({
        name: text,
        initialen: text,
        berufsbezeichnung: text,
        email: z.email().optional(),
        foto: z.string().optional(),
        stationen: z.array(z.strictObject({ zeitraum: text, text })).min(1),
        erfahrung: text,
        diagnostik: text,
      }),
    )
    .min(1),
});

export const kontaktSchema = z.strictObject({
  ...seitenBasis,
  einstieg: seitenkopf,
  kontaktdaten: z.strictObject({
    email: z.email(),
    telefon: optionalerText,
    ort: text,
    termine: text,
  }),
});

export const buchungsseiteSchema = z.strictObject({
  ...seitenBasis,
  einstieg: seitenkopf,
  schritte: z.strictObject({ art: text, termin: text, angaben: text }),
  termin: z.strictObject({
    dauer: text,
    vorige_woche: text,
    naechste_woche: text,
    woche: text,
    laedt: text,
    keine: text,
    fehler: text,
    bitte_waehlen: text,
    uhr: text,
  }),
  angaben: z.strictObject({
    name: text,
    email: text,
    telefon: text,
    nachricht: text,
    nachricht_hinweis: text,
    einwilligung: text,
    datenschutz_linktext: text,
    fehler_name: text,
    fehler_email: text,
    fehler_einwilligung: text,
  }),
  bedingungen: z.strictObject({ ueberschrift: text, punkte: z.array(text).min(1) }),
  zusammenfassung: z.strictObject({ ueberschrift: text, art: text, termin: text, preis: text, noch_offen: text }),
  absenden: text,
  sendet: text,
  erfolg: z.strictObject({ ueberschrift: text, text }),
  vergeben: text,
  fehler: text,
  ersatz: text,
});

export const terminseiteSchema = z.strictObject({
  ...seitenBasis,
  einstieg: seitenkopf,
  laedt: text,
  unbekannt: text,
  art: z.strictObject({ online: text, vor_ort: text }),
  status: z.strictObject({ vorlaeufig: text, bestaetigt: text }),
  bestaetigen: text,
  bestaetigt_text: text,
  absagen: text,
  absagen_frage: text,
  absagen_ja: text,
  abgesagt_text: text,
  verschieben: text,
  verschieben_knopf: text,
  verschoben_text: text,
  zu_spaet: text,
  fehler: text,
  neu_buchen: text,
});

export const rechtstextSchema = z.strictObject({
  ...seitenBasis,
  stand: text.optional(),
});

/* ---------- Globale Texte (inhalte/ui.yaml) ---------- */

export const uiSchema = z.strictObject({
  marke: z.strictObject({ name: text, unterzeile: zweisprachig, leitsatz: zweisprachig }),
  navigation: z.strictObject({
    start: zweisprachig,
    adhs: zweisprachig,
    intelligenz: zweisprachig,
    klinisch: zweisprachig,
    ueber_uns: zweisprachig,
    kontakt: zweisprachig,
    pakete: zweisprachig,
    impressum: zweisprachig,
    datenschutz: zweisprachig,
    sprache_wechseln: zweisprachig,
    menue_oeffnen: zweisprachig,
    menue_schliessen: zweisprachig,
    hauptmenue: zweisprachig,
    zum_inhalt: zweisprachig,
    auf_dieser_seite: zweisprachig,
  }),
  slideshow: z.strictObject({
    bild_zeigen: zweisprachig,
    anhalten: zweisprachig,
    fortsetzen: zweisprachig,
  }),
  buttons: z.strictObject({
    termin_anfragen: zweisprachig,
    erstgespraech_buchen: zweisprachig,
    paket_zusammenstellen: zweisprachig,
    selbsttest_starten: zweisprachig,
    mehr_erfahren: zweisprachig,
    weiter: zweisprachig,
    zurueck: zweisprachig,
    auswerten: zweisprachig,
    neu_starten: zweisprachig,
    schliessen: zweisprachig,
  }),
  selbstzahler: z.strictObject({ kurz: zweisprachig, lang: zweisprachig }),
  preise: z.strictObject({ ueberschrift: zweisprachig, ab: zweisprachig, hinweis: zweisprachig }),
  paket: z.strictObject({
    ueberschrift: zweisprachig,
    erstgespraech_frage: zweisprachig,
    enthalten: zweisprachig,
    empfohlen: zweisprachig,
    zusaetzlich: zweisprachig,
    entfaellt: zweisprachig,
    gesamt: zweisprachig,
    gesamt_offen: zweisprachig,
    inklusive_erstgespraech: zweisprachig,
    nur_erstgespraech: zweisprachig,
    lokal: zweisprachig,
  }),
  selbsttest: z.strictObject({
    ueberschrift: zweisprachig,
    auswahl_frage: zweisprachig,
    auswahl_selbst: zweisprachig,
    auswahl_fremd: zweisprachig,
    hinweis_vorab: zweisprachig,
    fortschritt: zweisprachig,
    ergebnis_ueberschrift: zweisprachig,
    hinweis_ergebnis: zweisprachig,
    cta_text: zweisprachig,
  }),
  krisenhinweis: z.strictObject({ ueberschrift: zweisprachig, text: zweisprachig }),
  buchungsblock: z.strictObject({
    ueberschrift: zweisprachig,
    text: zweisprachig,
    frage: zweisprachig,
    kontakt: zweisprachig,
  }),
  kontaktformular: z.strictObject({
    ueberschrift: zweisprachig,
    einleitung: zweisprachig,
    name: zweisprachig,
    email: zweisprachig,
    telefon: zweisprachig,
    anliegen: zweisprachig,
    anliegen_bitte_waehlen: zweisprachig,
    anliegen_optionen: z.strictObject({
      adhs: zweisprachig,
      intelligenz: zweisprachig,
      klinisch: zweisprachig,
      gutachten: zweisprachig,
      sonstiges: zweisprachig,
    }),
    rueckruf: zweisprachig,
    rueckruf_optionen: z.strictObject({
      egal: zweisprachig,
      vormittags: zweisprachig,
      nachmittags: zweisprachig,
      abends: zweisprachig,
    }),
    nachricht: zweisprachig,
    nachricht_hinweis: zweisprachig,
    einwilligung: zweisprachig,
    datenschutz_linktext: zweisprachig,
    pflichtfeld: zweisprachig,
    absenden: zweisprachig,
    sendet: zweisprachig,
    erfolg: zweisprachig,
    fehler: zweisprachig,
    direkt_email: zweisprachig,
    fehler_name: zweisprachig,
    fehler_email: zweisprachig,
    fehler_anliegen: zweisprachig,
    fehler_nachricht: zweisprachig,
    fehler_einwilligung: zweisprachig,
  }),
  footer: z.strictObject({ kurzbeschreibung: zweisprachig, termine: zweisprachig, copyright: zweisprachig }),
  wartung: z.strictObject({ seitentitel: zweisprachig, ueberschrift: zweisprachig, text: zweisprachig }),
  fehlerseite: z.strictObject({
    seitentitel: zweisprachig,
    ueberschrift: zweisprachig,
    text: zweisprachig,
    zur_startseite: zweisprachig,
  }),
  rechtstexte: z.strictObject({ stand: zweisprachig }),
  hinweis_englisch: z.strictObject({ en: text }),
});

export type UiTexte = z.infer<typeof uiSchema>;

/* ---------- Selbsttests (inhalte/selbsttests/*.yaml) ---------- */
// Die inhaltlichen Zusatzprüfungen (Skalen vorhanden, IDs eindeutig, Schwellenwerte
// steigend …) kommen in Phase 3 hinzu.

const antwort = z.strictObject({ wert: z.number().int().min(0), de: text, en: text });

export const selbsttestSchema = z.strictObject({
  id: text,
  bereich,
  perspektive: z.enum(['selbst', 'fremd']),
  krisenhinweis: z.boolean(),
  titel: zweisprachig,
  zielgruppe: zweisprachig,
  einleitung: zweisprachig,
  zeitraum: zweisprachigOptional,
  standardskala: text,
  fragen: z.array(z.strictObject({ id: text, skala: text.optional(), de: text, en: text })).min(1),
  auswertung: z.strictObject({
    stufen: z
      .array(z.strictObject({ id: text, max_summe: z.number().int().min(0), titel: zweisprachig, text: zweisprachig }))
      .min(1),
    hochstufen: z.array(
      z.strictObject({ fragen: z.array(text).min(1), ab_wert: z.number().int().min(0), mindeststufe: text }),
    ),
  }),
  skalen: z.record(z.string(), z.array(antwort).min(2)),
});

export type Selbsttest = z.infer<typeof selbsttestSchema>;

/* ---------- Diagnostikpakete (inhalte/pakete.yaml) ---------- */

const baustein = z.strictObject({
  id: text,
  /** fest = immer enthalten, empfohlen = enthalten außer bei passendem Vorbefund, optional = zuwählbar */
  art: z.enum(['fest', 'empfohlen', 'optional']),
  /** Nur bei „empfohlen“: Name des Vorbefunds (Abschnitt „vorbefunde“), bei dem der Baustein entfällt */
  entfaellt_bei: text.optional(),
  titel: zweisprachig,
  text: zweisprachig,
  preis,
});

const erstgespraechArt = z.strictObject({ titel: zweisprachig, text: zweisprachig, preis });

export const paketeSchema = z.strictObject({
  erstgespraech: z.strictObject({
    titel: zweisprachig,
    text: zweisprachig,
    arten: z.strictObject({ online: erstgespraechArt, vor_ort: erstgespraechArt }),
  }),
  vorbefunde: z.record(
    z.string(),
    z.strictObject({ frage: zweisprachig, ja: zweisprachig, nein: zweisprachig, hinweis_ja: zweisprachig }),
  ),
  pakete: z
    .array(
      z.strictObject({
        id: text,
        bereich,
        titel: zweisprachig,
        text: zweisprachig,
        bausteine: z.array(baustein).min(1),
        mitbringen: zweisprachig,
      }),
    )
    .min(1),
});

export type Pakete = z.infer<typeof paketeSchema>;
export type Paket = Pakete['pakete'][number];
