// Rechenregeln des Paketrechners: welche Bausteine enthalten sind und was das Paket kostet.
// Läuft beim Bauen (Startzustand, Prüfung von inhalte/pakete.yaml) und im Browser (src/scripts/paketrechner.ts).
// Kommt ohne Texte aus: Der Browser bekommt nur IDs, Arten und Preise.

import type { Pakete } from "./schemas";

export type ErstgespraechArt = "online" | "vor_ort";

/** Das Nötigste eines Pakets zum Rechnen (ohne Texte). */
export interface PaketRechnung {
  erstgespraech: Record<ErstgespraechArt, string>;
  bausteine: {
    id: string;
    art: "fest" | "empfohlen" | "optional";
    entfaellt_bei?: string;
    preis: string;
  }[];
}

/** Was die Person im Rechner eingestellt hat. Lebt nur im Browser und wird nirgends gespeichert. */
export interface Auswahl {
  erstgespraech: ErstgespraechArt;
  /** Vorbefunde, die laut Antwort vorliegen (z. B. „leistungsdiagnostik“) */
  vorbefunde: string[];
  /** Zusätzlich angekreuzte Bausteine */
  zusaetzlich: string[];
}

export const START_AUSWAHL: Auswahl = {
  erstgespraech: "online",
  vorbefunde: [],
  zusaetzlich: [],
};

export interface BausteinZustand {
  id: string;
  /** Zählt der Baustein zum Paketpreis? */
  enthalten: boolean;
  /** Darf die Person ihn an- oder abwählen? */
  waehlbar: boolean;
  /** Entfällt die Empfehlung wegen eines Vorbefunds? */
  entfaellt: boolean;
}

/** Zustand jedes Bausteins für eine Auswahl. */
export function bausteinZustaende(
  paket: PaketRechnung,
  auswahl: Auswahl,
): BausteinZustand[] {
  return paket.bausteine.map(({ id, art, entfaellt_bei }) => {
    const angekreuzt = auswahl.zusaetzlich.includes(id);
    if (art === "fest")
      return { id, enthalten: true, waehlbar: false, entfaellt: false };
    if (art === "empfohlen") {
      const entfaellt =
        entfaellt_bei !== undefined &&
        auswahl.vorbefunde.includes(entfaellt_bei);
      // Empfohlene Bausteine gehören fest dazu, außer ein passender Vorbefund liegt vor
      return entfaellt
        ? { id, enthalten: angekreuzt, waehlbar: true, entfaellt: true }
        : { id, enthalten: true, waehlbar: false, entfaellt: false };
    }
    return { id, enthalten: angekreuzt, waehlbar: true, entfaellt: false };
  });
}

/** Ein Preis als Zahl, oder null, solange nur ein Platzhalter eingetragen ist. */
export function alsZahl(preis: string): number | null {
  const zahl = Number(preis.trim().replace(",", "."));
  return preis.trim() !== "" && Number.isFinite(zahl) ? zahl : null;
}

/** Summe mehrerer Preise; null, wenn einer davon noch offen ist. */
export function summe(preise: string[]): number | null {
  let gesamt = 0;
  for (const preis of preise) {
    const zahl = alsZahl(preis);
    if (zahl === null) return null;
    gesamt += zahl;
  }
  return gesamt;
}

/** Paketpreis inklusive des gewählten Erstgesprächs; null, solange ein Einzelpreis fehlt. */
export function paketpreis(
  paket: PaketRechnung,
  auswahl: Auswahl,
): number | null {
  const zustaende = bausteinZustaende(paket, auswahl);
  const preise = paket.bausteine
    .filter((_, i) => zustaende[i]?.enthalten)
    .map((b) => b.preis);
  return summe([paket.erstgespraech[auswahl.erstgespraech], ...preise]);
}

/** Betrag mit Währung, z. B. „1.200 €“ (Deutsch) bzw. „€1,200“ (Englisch). */
export function formatiereBetrag(betrag: number, sprache: "de" | "en"): string {
  const zahl = new Intl.NumberFormat(sprache === "de" ? "de-DE" : "en-GB", {
    maximumFractionDigits: 2,
  }).format(betrag);
  return sprache === "de" ? `${zahl} €` : `€${zahl}`;
}

/** Rechendaten eines Pakets aus inhalte/pakete.yaml. */
export function rechnungVon(
  daten: Pakete,
  paket: Pakete["pakete"][number],
): PaketRechnung {
  const { online, vor_ort } = daten.erstgespraech.arten;
  return {
    erstgespraech: { online: online.preis, vor_ort: vor_ort.preis },
    bausteine: paket.bausteine.map(({ id, art, entfaellt_bei, preis }) => ({
      id,
      art,
      entfaellt_bei,
      preis,
    })),
  };
}

/** Inhaltliche Prüfung von inhalte/pakete.yaml (deutsche Meldungen, leer = alles in Ordnung). */
export function pruefePakete(daten: Pakete): string[] {
  const meldungen: string[] = [];
  const paketIds = new Set<string>();
  for (const paket of daten.pakete) {
    if (paketIds.has(paket.id))
      meldungen.push(`Paket „${paket.id}“: Die ID kommt doppelt vor.`);
    paketIds.add(paket.id);
    const ids = new Set<string>();
    for (const b of paket.bausteine) {
      if (ids.has(b.id))
        meldungen.push(
          `Paket „${paket.id}“: Baustein-ID „${b.id}“ kommt doppelt vor.`,
        );
      ids.add(b.id);
      if (b.entfaellt_bei !== undefined && b.art !== "empfohlen")
        meldungen.push(
          `Paket „${paket.id}“, Baustein „${b.id}“: „entfaellt_bei“ gibt es nur bei art: empfohlen.`,
        );
      if (
        b.entfaellt_bei !== undefined &&
        !(b.entfaellt_bei in daten.vorbefunde)
      )
        meldungen.push(
          `Paket „${paket.id}“, Baustein „${b.id}“: Den Vorbefund „${b.entfaellt_bei}“ gibt es im Abschnitt „vorbefunde“ nicht.`,
        );
    }
  }
  return meldungen;
}
