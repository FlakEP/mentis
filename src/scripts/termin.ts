// Bedienung der Seite „Ihr Termin“ (src/components/seiten/Terminseite.astro): liest den Schlüssel hinter „#“,
// fragt den Termin beim Buchungsdienst ab und schickt Bestätigung, Absage oder Verschiebung.
// Der Schlüssel bleibt im Browser und geht nur an den Buchungsdienst; nichts wird gespeichert.

import { terminLang, type FreieZeit, type GespraechsArt } from '../lib/buchung';
import { richteTerminwahlEin, type TerminwahlTexte } from './terminwahl';

interface Termin {
  art: GespraechsArt;
  start: string;
  status: 'vorlaeufig' | 'bestaetigt';
  aenderbar: boolean;
}

interface Texte extends TerminwahlTexte {
  art: Record<GespraechsArt, string>;
  status: Record<Termin['status'], string>;
  bestaetigtText: string;
  abgesagtText: string;
  verschobenText: string;
  zuSpaet: string;
  fehler: string;
}

function richteEin(bereich: HTMLElement) {
  const api = bereich.dataset.api ?? '';
  const sprache = bereich.dataset.sprache === 'en' ? 'en' : 'de';
  const texte = JSON.parse(bereich.dataset.texte ?? '{}') as Texte;
  const $ = <T extends HTMLElement>(name: string) => bereich.querySelector<T>(`[data-${name}]`);
  const meldung = $('meldung');
  const token = location.hash.slice(1);
  const adresse = `${api}/v1/buchungen/${encodeURIComponent(token)}`;
  let termin: Termin | null = null;
  let neueZeit: FreieZeit | null = null;

  const melde = (text: string) => {
    if (meldung) meldung.textContent = text;
  };
  const zeige = (name: string, sichtbar: boolean) => {
    const element = $(name);
    if (element) element.hidden = !sichtbar;
  };

  const zeichne = () => {
    if (!termin) {
      zeige('karte', false);
      zeige('verschieben-bereich', false);
      zeige('unbekannt', true);
      return;
    }
    zeige('karte', true);
    const status = $('status');
    if (status) status.textContent = texte.status[termin.status];
    const art = $('art');
    if (art) art.textContent = texte.art[termin.art];
    const zeit = $('zeit');
    if (zeit) zeit.textContent = terminLang(termin.start, sprache);
    const vorlaeufig = termin.status === 'vorlaeufig';
    zeige('bestaetigen', vorlaeufig);
    zeige('verschieben', termin.aenderbar);
    zeige('absagen', termin.aenderbar || vorlaeufig);
    zeige('zu-spaet', !termin.aenderbar && !vorlaeufig);
  };

  const lade = async () => {
    if (api === 'demo') {
      termin = {
        art: 'online',
        start: new Date(Date.now() + 5 * 864e5).toISOString(),
        status: 'vorlaeufig',
        aenderbar: true,
      };
    } else if (!api || token.length < 20) {
      termin = null;
    } else {
      const antwort = await fetch(adresse, { headers: { Accept: 'application/json' } });
      termin = antwort.ok ? ((await antwort.json()) as Termin) : null;
    }
    melde('');
    zeichne();
  };

  const aktion = async (pfad: string, daten?: object): Promise<'ok' | 'zu_spaet' | 'fehler'> => {
    if (api === 'demo') return 'ok';
    try {
      const antwort = await fetch(`${adresse}/${pfad}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify(daten ?? {}),
      });
      if (antwort.ok) return 'ok';
      const fehler = ((await antwort.json().catch(() => ({}))) as { fehler?: string }).fehler;
      return fehler === 'zu_spaet' ? 'zu_spaet' : 'fehler';
    } catch {
      return 'fehler';
    }
  };

  const nachAktion = async (ergebnis: 'ok' | 'zu_spaet' | 'fehler', erfolg: string) => {
    if (ergebnis !== 'ok') return melde(ergebnis === 'zu_spaet' ? texte.zuSpaet : texte.fehler);
    await lade();
    melde(erfolg);
    meldung?.focus();
  };

  $('bestaetigen')?.addEventListener('click', async () =>
    nachAktion(await aktion('bestaetigen'), texte.bestaetigtText),
  );
  $('absagen')?.addEventListener('click', () => zeige('absagen-frage', true));
  $('absagen-ja')?.addEventListener('click', async () => {
    const ergebnis = await aktion('absagen');
    zeige('absagen-frage', false);
    if (ergebnis === 'ok') {
      termin = null;
      zeige('karte', false);
      zeige('verschieben-bereich', false);
      melde(texte.abgesagtText);
      meldung?.focus();
    } else melde(ergebnis === 'zu_spaet' ? texte.zuSpaet : texte.fehler);
  });

  let terminwahl: ReturnType<typeof richteTerminwahlEin> | null = null;
  const knopfVerschieben = $<HTMLButtonElement>('verschieben-ja');
  $('verschieben')?.addEventListener('click', () => {
    zeige('verschieben-bereich', true);
    terminwahl ??= richteTerminwahlEin($('verschieben-bereich') ?? bereich, {
      api,
      sprache,
      texte,
      art: () => termin?.art ?? 'online',
      beimWaehlen: (zeit) => {
        neueZeit = zeit;
        if (knopfVerschieben) knopfVerschieben.disabled = zeit === null;
      },
    });
  });
  knopfVerschieben?.addEventListener('click', async () => {
    if (!neueZeit) return;
    const ergebnis = await aktion('verschieben', { start: neueZeit.start });
    if (ergebnis === 'ok') zeige('verschieben-bereich', false);
    await nachAktion(ergebnis, texte.verschobenText);
  });

  meldung?.setAttribute('tabindex', '-1');
  void lade();
}

for (const bereich of document.querySelectorAll<HTMLElement>('[data-termin]')) richteEin(bereich);
