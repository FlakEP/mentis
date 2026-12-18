// Kleine Datei-Ablage des Dienstes (JSON im Datenordner): welcher Verwaltungslink zu welchem Termin gehört
// und die Höchstzahlen je Person. Enthält bewusst keine Namen oder Kontaktdaten – die stehen nur im Kalender.

import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

export interface Verweis {
  mitarbeiter: string;
  uid: string;
  /** Vorläufige Buchungen: bis wann bestätigt werden muss (ISO) */
  ablauf: string | null;
}

export interface Grenzen {
  maxProTag: number | null;
  maxProWoche: number | null;
}

interface Inhalt {
  verweise: Record<string, Verweis>;
  grenzen: Record<string, Grenzen>;
}

export interface Speicher {
  verweis(tokenHash: string): Verweis | null;
  setzeVerweis(tokenHash: string, verweis: Verweis): void;
  loescheVerweis(tokenHash: string): void;
  alleVerweise(): [string, Verweis][];
  grenzen(mitarbeiter: string): Grenzen;
  setzeGrenzen(mitarbeiter: string, grenzen: Grenzen): void;
}

const OHNE_GRENZEN: Grenzen = { maxProTag: null, maxProWoche: null };

/** Ablage im Arbeitsspeicher (für Tests). */
export class SpeicherImArbeitsspeicher implements Speicher {
  protected inhalt: Inhalt = { verweise: {}, grenzen: {} };
  protected gespeichert(): void {}
  verweis(h: string) {
    return this.inhalt.verweise[h] ?? null;
  }
  setzeVerweis(h: string, v: Verweis) {
    this.inhalt.verweise[h] = v;
    this.gespeichert();
  }
  loescheVerweis(h: string) {
    delete this.inhalt.verweise[h];
    this.gespeichert();
  }
  alleVerweise() {
    return Object.entries(this.inhalt.verweise);
  }
  grenzen(m: string) {
    return this.inhalt.grenzen[m] ?? OHNE_GRENZEN;
  }
  setzeGrenzen(m: string, g: Grenzen) {
    this.inhalt.grenzen[m] = g;
    this.gespeichert();
  }
}

/** Ablage in einer JSON-Datei; jede Änderung wird sofort (über eine Zwischendatei) geschrieben. */
export class DateiSpeicher extends SpeicherImArbeitsspeicher {
  private readonly datei: string;
  constructor(datei: string) {
    super();
    this.datei = datei;
    mkdirSync(dirname(datei), { recursive: true });
    try {
      this.inhalt = { verweise: {}, grenzen: {}, ...JSON.parse(readFileSync(datei, 'utf8')) };
    } catch (fehler) {
      if ((fehler as NodeJS.ErrnoException).code !== 'ENOENT') throw fehler;
    }
  }
  protected override gespeichert() {
    writeFileSync(`${this.datei}.neu`, JSON.stringify(this.inhalt, null, 2));
    renameSync(`${this.datei}.neu`, this.datei);
  }
}
