// Tests für die Rechnung der freien Zeiten und die automatische Zuteilung (src/zeiten.ts).
import { describe, expect, it } from 'vitest';
import { berlinerWoche, freieZeiten, teileZu, type MitarbeiterLage, type Regeln } from './zeiten.ts';

const REGELN: Regeln = { dauerMin: 50, rasterMin: 60, pufferMin: 10, vorlaufStunden: 24 };
const JETZT = new Date('2027-01-01T08:00:00Z');
const WOCHE = { start: new Date('2027-01-04T00:00:00+01:00'), ende: new Date('2027-01-11T00:00:00+01:00') };
const t = (s: string) => new Date(s);

function person(id: string, extra: Partial<MitarbeiterLage> = {}): MitarbeiterLage {
  return {
    id,
    fenster: [
      { start: t('2027-01-04T09:00:00+01:00'), ende: t('2027-01-04T12:00:00+01:00'), arten: ['online', 'vor_ort'] },
    ],
    termine: [],
    maxProTag: null,
    maxProWoche: null,
    ...extra,
  };
}

describe('freie Zeiten', () => {
  it('bietet Startzeiten im Raster innerhalb des Fensters an', () => {
    const zeiten = freieZeiten([person('a')], 'online', WOCHE, JETZT, REGELN);
    expect(zeiten.map((z) => z.start.toISOString())).toEqual([
      '2027-01-04T08:00:00.000Z',
      '2027-01-04T09:00:00.000Z',
      '2027-01-04T10:00:00.000Z',
    ]);
  });

  it('hält Abstand zu bestehenden Terminen', () => {
    const a = person('a', {
      termine: [{ start: t('2027-01-04T10:00:00+01:00'), ende: t('2027-01-04T10:30:00+01:00') }],
    });
    const zeiten = freieZeiten([a], 'online', WOCHE, JETZT, REGELN);
    // 9:00–9:50 lässt genau 10 Minuten bis 10:00 → frei; 10:00 ist belegt; 11:00 hat 30 Minuten Abstand → frei
    expect(zeiten.map((z) => z.start.toISOString())).toEqual(['2027-01-04T08:00:00.000Z', '2027-01-04T10:00:00.000Z']);
  });

  it('beachtet die Höchstzahl pro Tag und pro Woche', () => {
    const termin = { start: t('2027-01-05T15:00:00+01:00'), ende: t('2027-01-05T16:00:00+01:00') };
    expect(freieZeiten([person('a', { maxProWoche: 1, termine: [termin] })], 'online', WOCHE, JETZT, REGELN)).toEqual(
      [],
    );
    expect(
      freieZeiten([person('a', { maxProTag: 1, termine: [termin] })], 'online', WOCHE, JETZT, REGELN),
    ).toHaveLength(3);
  });

  it('unterscheidet online und vor Ort', () => {
    const nurOnline = person('a', {
      fenster: [{ start: t('2027-01-04T09:00:00+01:00'), ende: t('2027-01-04T10:00:00+01:00'), arten: ['online'] }],
    });
    expect(freieZeiten([nurOnline], 'vor_ort', WOCHE, JETZT, REGELN)).toEqual([]);
    expect(freieZeiten([nurOnline], 'online', WOCHE, JETZT, REGELN)).toHaveLength(1);
  });

  it('bietet nichts innerhalb des Vorlaufs an', () => {
    expect(freieZeiten([person('a')], 'online', WOCHE, t('2027-01-04T00:00:00+01:00'), REGELN)).toEqual([]);
  });

  it('teilt der Person mit weniger Terminen in der Woche zu', () => {
    const voll = person('a', {
      termine: [{ start: t('2027-01-06T09:00:00+01:00'), ende: t('2027-01-06T10:00:00+01:00') }],
    });
    const zeit = { start: t('2027-01-04T09:00:00+01:00'), ende: t('2027-01-04T09:50:00+01:00') };
    expect(teileZu([voll, person('b')], zeit, 'online', REGELN)).toBe('b');
    expect(teileZu([person('b'), person('a')], zeit, 'online', REGELN)).toBe('a');
    expect(teileZu([], zeit, 'online', REGELN)).toBeNull();
  });

  it('rechnet Wochen nach Berliner Zeit', () => {
    // Sonntag 23:30 Berlin gehört noch zur alten Woche
    expect(berlinerWoche(t('2027-01-10T23:30:00+01:00'))).toBe('2027-01-04');
    expect(berlinerWoche(t('2027-01-11T00:30:00+01:00'))).toBe('2027-01-11');
  });
});
