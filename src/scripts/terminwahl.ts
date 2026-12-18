// Wochenweise Auswahl freier Termine (Blättern, Tage mit Uhrzeit-Knöpfen). Benutzt von src/scripts/buchung.ts
// (Buchungsseite) und src/scripts/termin.ts (Termin verschieben). Erwartet im Bereich die Elemente
// [data-woche="-1"], [data-woche="1"], [data-woche-titel], [data-tage] und [data-zeiten-status].

import {
  datumLang,
  demoZeiten,
  kalendertag,
  nachTagen,
  plusTage,
  tagKurz,
  uhrzeit,
  wochenbeginn,
  type FreieZeit,
  type GespraechsArt,
} from '../lib/buchung';

export const TAGE = 7;

export interface TerminwahlTexte {
  laedt: string;
  keine: string;
  fehlerZeiten: string;
  woche: string;
  uhr: string;
}

export interface Terminwahl {
  gewaehlt(): FreieZeit | null;
  /** Neu laden, z. B. nach Wechsel der Gesprächsart; verwirft die Auswahl */
  neuLaden(): void;
  /** Erster Uhrzeit-Knopf (für den Fokus bei fehlender Auswahl) */
  ersterKnopf(): HTMLButtonElement | null;
}

export function richteTerminwahlEin(
  bereich: HTMLElement,
  optionen: {
    api: string;
    sprache: 'de' | 'en';
    texte: TerminwahlTexte;
    art: () => GespraechsArt;
    beimWaehlen: (zeit: FreieZeit | null) => void;
  },
): Terminwahl {
  const { api, sprache, texte } = optionen;
  const $ = <T extends Element>(auswahl: string) => bereich.querySelector<T>(auswahl);
  const tageFeld = $<HTMLElement>('[data-tage]');
  const titel = $<HTMLElement>('[data-woche-titel]');
  const status = $<HTMLElement>('[data-zeiten-status]');
  const heute = kalendertag(new Date());
  let woche = wochenbeginn(heute);
  let gewaehlt: FreieZeit | null = null;
  let anfrage = 0;

  const holeZeiten = async (von: string): Promise<FreieZeit[]> => {
    if (api === 'demo') return demoZeiten(von, TAGE, optionen.art());
    const antwort = await fetch(`${api}/v1/zeiten?art=${optionen.art()}&von=${von}&tage=${TAGE}`, {
      headers: { Accept: 'application/json' },
    });
    if (!antwort.ok) throw new Error(`Buchungsdienst antwortet mit ${antwort.status}`);
    return ((await antwort.json()) as { zeiten?: FreieZeit[] }).zeiten ?? [];
  };

  const waehle = (zeit: FreieZeit | null) => {
    gewaehlt = zeit;
    for (const knopf of tageFeld?.querySelectorAll<HTMLButtonElement>('.zeit') ?? [])
      knopf.setAttribute('aria-pressed', String(knopf.dataset.start === zeit?.start));
    optionen.beimWaehlen(zeit);
  };

  const zeichne = (zeiten: FreieZeit[]) => {
    if (!tageFeld) return;
    tageFeld.replaceChildren();
    for (const tag of nachTagen(zeiten, woche, TAGE)) {
      const kasten = document.createElement('div');
      kasten.className = tag.zeiten.length ? 'tag' : 'tag tag--leer';
      kasten.setAttribute('role', 'group');
      const kopf = document.createElement('p');
      kopf.className = 'tag__titel';
      kopf.id = `tag-${tag.datum}`;
      kopf.textContent = tagKurz(tag.datum, sprache);
      kasten.setAttribute('aria-labelledby', kopf.id);
      const liste = document.createElement('div');
      liste.className = 'tag__zeiten';
      for (const zeit of tag.zeiten) {
        const knopf = document.createElement('button');
        knopf.type = 'button';
        knopf.className = 'zeit';
        knopf.dataset.start = zeit.start;
        knopf.textContent = texte.uhr.replace('{zeit}', uhrzeit(zeit.start, sprache));
        knopf.setAttribute('aria-pressed', String(gewaehlt?.start === zeit.start));
        knopf.addEventListener('click', () => waehle(zeit));
        liste.append(knopf);
      }
      if (tag.zeiten.length === 0) {
        const strich = document.createElement('span');
        strich.textContent = '–';
        strich.setAttribute('aria-hidden', 'true');
        liste.append(strich);
      }
      kasten.append(kopf, liste);
      tageFeld.append(kasten);
    }
  };

  const lade = async () => {
    const nummer = ++anfrage;
    if (titel)
      titel.textContent = texte.woche
        .replace('{von}', datumLang(woche, sprache))
        .replace('{bis}', datumLang(plusTage(woche, TAGE - 1), sprache));
    const zurueck = $<HTMLButtonElement>('[data-woche="-1"]');
    if (zurueck) zurueck.disabled = woche <= wochenbeginn(heute);
    if (status) status.textContent = texte.laedt;
    try {
      const zeiten = await holeZeiten(woche);
      if (nummer !== anfrage) return; // inzwischen wurde eine andere Woche gewählt
      zeichne(zeiten);
      if (status) status.textContent = zeiten.length ? '' : texte.keine;
    } catch (fehler) {
      if (nummer !== anfrage) return;
      console.error(fehler);
      tageFeld?.replaceChildren();
      if (status) status.textContent = texte.fehlerZeiten;
    }
  };

  for (const schalter of bereich.querySelectorAll<HTMLButtonElement>('[data-woche]')) {
    schalter.addEventListener('click', () => {
      woche = plusTage(woche, Number(schalter.dataset.woche) * TAGE);
      void lade();
    });
  }

  void lade();
  return {
    gewaehlt: () => gewaehlt,
    neuLaden: () => {
      waehle(null);
      void lade();
    },
    ersterKnopf: () => tageFeld?.querySelector<HTMLButtonElement>('.zeit') ?? null,
  };
}
