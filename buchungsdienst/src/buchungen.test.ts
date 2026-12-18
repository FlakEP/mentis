// Tests für den Ablauf einer Buchung (src/buchungen.ts) mit einem Kalender im Arbeitsspeicher und erfundenen Daten.
import { describe, expect, it } from 'vitest';
import { Buchungsdienst, type Eingabe, type Einstellungen } from './buchungen.ts';
import {
  buchungAlsIcs,
  buchungAusIcs,
  vorkommen,
  type Buchung,
  type Kalender,
  type TerminEintrag,
} from './kalender.ts';
import { KonsolenPostausgang } from './mail.ts';
import { SpeicherImArbeitsspeicher } from './speicher.ts';
import { berlinerZeit, ueberschneiden, type Fenster, type Intervall } from './zeiten.ts';

/** Kalender im Arbeitsspeicher: Buchungen werden wie in Radicale als iCalendar-Text abgelegt. */
class TestKalender implements Kalender {
  fensterListe = new Map<string, (Fenster & { uid: string })[]>();
  eigene = new Map<string, TerminEintrag[]>();
  ics = new Map<string, string>();
  async fenster(m: string, z: Intervall) {
    return (this.fensterListe.get(m) ?? []).filter((f) => ueberschneiden(f, z));
  }
  async fensterMitUid(m: string, z: Intervall) {
    return this.fenster(m, z);
  }
  async termine(m: string, z: Intervall) {
    const gebucht = [...this.ics.entries()]
      .filter(([k]) => k.startsWith(`${m}/`))
      .flatMap(([, text]) => vorkommen(text, z).map((v) => ({ start: v.start, ende: v.ende, zaehlt: true })));
    return [...(this.eigene.get(m) ?? []), ...gebucht];
  }
  async buchung(m: string, uid: string) {
    const text = this.ics.get(`${m}/${uid}`);
    return text ? buchungAusIcs(text, m) : null;
  }
  async speichere(b: Buchung) {
    this.ics.set(`${b.mitarbeiter}/${b.uid}`, buchungAlsIcs(b));
  }
  async loesche(m: string, uid: string) {
    this.ics.delete(`${m}/${uid}`);
  }
  async legeFensterAn(m: string, f: Fenster) {
    const uid = `f${Math.random()}`;
    this.fensterListe.set(m, [...(this.fensterListe.get(m) ?? []), { ...f, uid }]);
    return uid;
  }
  async loescheFenster() {}
}

const EINSTELLUNGEN: Einstellungen = {
  regeln: { dauerMin: 50, rasterMin: 60, pufferMin: 10, vorlaufStunden: 24 },
  personen: [
    { id: 'person-a', email: 'a@example.org' },
    { id: 'person-b', email: 'b@example.org' },
  ],
  website: 'https://example.org',
  bestaetigenMinuten: 30,
  stornoStunden: 48,
  ort: {
    de: { online: 'Link folgt', vor_ort: 'Teststraße 1' },
    en: { online: 'Link to follow', vor_ort: 'Teststraße 1' },
  },
};

function aufbau(jetzt = new Date('2027-01-01T08:00:00Z')) {
  const kalender = new TestKalender();
  const fenster = {
    start: berlinerZeit('2027-01-04', '09:00'),
    ende: berlinerZeit('2027-01-04', '11:00'),
    arten: ['online', 'vor_ort'] as const,
  };
  kalender.fensterListe.set('person-a', [{ ...fenster, arten: [...fenster.arten], uid: 'fa' }]);
  kalender.fensterListe.set('person-b', [{ ...fenster, arten: [...fenster.arten], uid: 'fb' }]);
  const post = new KonsolenPostausgang();
  const uhr = { jetzt };
  const dienst = new Buchungsdienst(kalender, new SpeicherImArbeitsspeicher(), post, EINSTELLUNGEN, () => uhr.jetzt);
  return { kalender, post, dienst, uhr };
}

const eingabe = (start: string, extra: Partial<Eingabe> = {}): Eingabe => ({
  art: 'online',
  start,
  name: 'Erika Beispiel',
  email: 'erika@example.org',
  telefon: '',
  nachricht: '',
  einwilligung: true,
  sprache: 'de',
  website: '',
  ...extra,
});

/** Verwaltungslink aus der letzten E-Mail */
const tokenAus = (post: KonsolenPostausgang) => post.gesendet.at(-1)?.text.match(/#([\w-]+)/)?.[1] ?? '';

describe('Buchungsdienst', () => {
  it('bietet freie Zeiten an und bucht vorläufig mit Bestätigungslink', async () => {
    const { dienst, post } = aufbau();
    const zeiten = await dienst.freie('online', '2027-01-04', 7);
    expect(zeiten.map((z) => z.start)).toEqual(['2027-01-04T08:00:00.000Z', '2027-01-04T09:00:00.000Z']);
    expect(await dienst.buche(eingabe(zeiten[0]!.start))).toEqual({ ok: true, wert: undefined });
    expect(post.gesendet[0]?.an).toBe('erika@example.org');
    const token = tokenAus(post);
    expect((await dienst.lese(token))?.status).toBe('vorlaeufig');
  });

  it('gibt eine Zeit erst nach zwei Buchungen nicht mehr heraus (zwei Personen frei)', async () => {
    const { dienst } = aufbau();
    const start = '2027-01-04T08:00:00.000Z';
    await dienst.buche(eingabe(start));
    expect((await dienst.freie('online', '2027-01-04', 7)).map((z) => z.start)).toContain(start);
    await dienst.buche(eingabe(start, { email: 'max@example.org' }));
    expect((await dienst.freie('online', '2027-01-04', 7)).map((z) => z.start)).not.toContain(start);
    expect(await dienst.buche(eingabe(start, { email: 'dritte@example.org' }))).toEqual({
      ok: false,
      grund: 'vergeben',
    });
  });

  it('bestätigt, sagt kostenfrei ab und informiert die zuständige Person', async () => {
    const { dienst, post } = aufbau();
    await dienst.buche(eingabe('2027-01-04T08:00:00.000Z'));
    const token = tokenAus(post);
    expect((await dienst.bestaetige(token)).ok).toBe(true);
    expect(post.gesendet.map((n) => n.an)).toContain('a@example.org');
    expect((await dienst.lese(token))?.aenderbar).toBe(true);
    expect((await dienst.sageAb(token)).ok).toBe(true);
    expect(await dienst.lese(token)).toBeNull();
  });

  it('lehnt Absagen später als 48 Stunden vorher ab', async () => {
    const { dienst, post, uhr } = aufbau();
    await dienst.buche(eingabe('2027-01-04T08:00:00.000Z'));
    const token = tokenAus(post);
    await dienst.bestaetige(token);
    uhr.jetzt = new Date('2027-01-03T12:00:00Z');
    expect(await dienst.sageAb(token)).toEqual({ ok: false, grund: 'zu_spaet' });
  });

  it('räumt unbestätigte Buchungen nach Ablauf der Frist auf', async () => {
    const { dienst, post, uhr, kalender } = aufbau();
    await dienst.buche(eingabe('2027-01-04T08:00:00.000Z'));
    const token = tokenAus(post);
    uhr.jetzt = new Date('2027-01-01T08:31:00Z');
    expect(await dienst.lese(token)).toBeNull();
    expect(await dienst.raeumeAuf()).toBe(1);
    expect(kalender.ics.size).toBe(0);
  });

  it('verschiebt auf eine andere freie Zeit', async () => {
    const { dienst, post } = aufbau();
    await dienst.buche(eingabe('2027-01-04T08:00:00.000Z'));
    const token = tokenAus(post);
    await dienst.bestaetige(token);
    expect((await dienst.verschiebe(token, '2027-01-04T09:00:00.000Z')).ok).toBe(true);
    expect((await dienst.lese(token))?.start).toBe('2027-01-04T09:00:00.000Z');
  });

  it('weist ungültige Angaben ab und bucht beim Fangfeld nichts', async () => {
    const { dienst, kalender } = aufbau();
    expect(await dienst.buche(eingabe('2027-01-04T08:00:00.000Z', { email: 'keine-adresse' }))).toEqual({
      ok: false,
      grund: 'ungueltig',
    });
    expect(await dienst.buche(eingabe('2027-01-04T08:00:00.000Z', { einwilligung: false }))).toMatchObject({
      ok: false,
    });
    expect((await dienst.buche(eingabe('2027-01-04T08:00:00.000Z', { website: 'spam' }))).ok).toBe(true);
    expect(kalender.ics.size).toBe(0);
  });

  it('rechnet Berliner Uhrzeiten auch im Sommer richtig', () => {
    expect(berlinerZeit('2027-07-05', '09:30').toISOString()).toBe('2027-07-05T07:30:00.000Z');
    expect(berlinerZeit('2027-01-05', '09:30').toISOString()).toBe('2027-01-05T08:30:00.000Z');
  });
});
