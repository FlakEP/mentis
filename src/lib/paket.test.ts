// Tests für die Rechenregeln des Paketrechners (src/lib/paket.ts). Aufruf über „npm run check“.
// Der Test-Platzhalter ist zusammengesetzt, damit „npm run platzhalter“ ihn nicht als offen meldet.
import { describe, expect, it } from 'vitest';
import { alsZahl, bausteinZustaende, formatiereBetrag, paketpreis, START_AUSWAHL, type PaketRechnung } from './paket';

const PAKET: PaketRechnung = {
  erstgespraech: { online: '80', vor_ort: '100' },
  bausteine: [
    { id: 'fest', art: 'fest', preis: '300' },
    {
      id: 'leistung',
      art: 'empfohlen',
      entfaellt_bei: 'leistungsdiagnostik',
      preis: '200',
    },
    { id: 'extra', art: 'optional', preis: '50' },
  ],
};

describe('Paketrechner', () => {
  it('rechnet das empfohlene Paket mit Erstgespräch', () => {
    expect(paketpreis(PAKET, START_AUSWAHL)).toBe(580);
    expect(paketpreis(PAKET, { ...START_AUSWAHL, erstgespraech: 'vor_ort' })).toBe(600);
  });

  it('nimmt zusätzliche Bausteine nur mit, wenn sie angekreuzt sind', () => {
    expect(paketpreis(PAKET, { ...START_AUSWAHL, zusaetzlich: ['extra'] })).toBe(630);
  });

  it('lässt die Empfehlung bei passendem Vorbefund entfallen, aber wieder zuwählen', () => {
    const mitBefund = { ...START_AUSWAHL, vorbefunde: ['leistungsdiagnostik'] };
    expect(paketpreis(PAKET, mitBefund)).toBe(380);
    expect(bausteinZustaende(PAKET, mitBefund)[1]).toEqual({
      id: 'leistung',
      enthalten: false,
      waehlbar: true,
      entfaellt: true,
    });
    expect(paketpreis(PAKET, { ...mitBefund, zusaetzlich: ['leistung'] })).toBe(580);
  });

  it('kann feste und empfohlene Bausteine ohne Vorbefund nicht abwählen', () => {
    const zustaende = bausteinZustaende(PAKET, {
      ...START_AUSWAHL,
      zusaetzlich: [],
    });
    expect(zustaende.map((z) => z.waehlbar)).toEqual([false, false, true]);
  });

  it('zeigt keine Summe, solange ein Platzhalter offen ist', () => {
    const offen = {
      ...PAKET,
      erstgespraech: { online: '[[' + 'PLATZHALTER: Preis]]', vor_ort: '100' },
    };
    expect(paketpreis(offen, START_AUSWAHL)).toBeNull();
    expect(paketpreis(offen, { ...START_AUSWAHL, erstgespraech: 'vor_ort' })).toBe(600);
    expect(alsZahl('')).toBeNull();
  });

  it('schreibt Beträge passend zur Sprache', () => {
    expect(formatiereBetrag(1200, 'de')).toBe('1.200 €');
    expect(formatiereBetrag(1200, 'en')).toBe('€1,200');
  });
});
