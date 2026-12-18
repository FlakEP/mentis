// Bedienung der Buchungsseite (src/components/seiten/Buchungsseite.astro): lädt freie Termine vom Buchungsdienst,
// lässt einen Termin wählen, prüft die Angaben und sendet die Buchung. Schnittstelle: buchungsdienst/API.md.
// Es wird nichts im Browser gespeichert; Daten gehen nur beim Absenden an den eigenen Buchungsdienst.

import {
  demoZeiten,
  kalendertag,
  nachTagen,
  plusTage,
  tagKurz,
  datumLang,
  terminLang,
  uhrzeit,
  wochenbeginn,
  type FreieZeit,
  type GespraechsArt,
} from "../lib/buchung";
import { alsZahl, formatiereBetrag } from "../lib/paket";

const TAGE = 7;
const EMAIL_MUSTER = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

type Texte = Record<
  | "laedt"
  | "keine"
  | "fehlerZeiten"
  | "woche"
  | "uhr"
  | "bitteWaehlen"
  | "nochOffen"
  | "sendet"
  | "absenden"
  | "vergeben"
  | "fehler"
  | "erfolg"
  | "fehlerName"
  | "fehlerEmail"
  | "fehlerEinwilligung",
  string
>;

function richteEin(formular: HTMLFormElement) {
  const api = formular.dataset.api ?? "";
  const demo = api === "demo";
  const sprache = formular.dataset.sprache === "en" ? "en" : "de";
  const texte = JSON.parse(formular.dataset.texte ?? "{}") as Texte;
  const preise = JSON.parse(formular.dataset.preise ?? "{}") as Record<
    GespraechsArt,
    string
  >;
  const $ = <T extends Element>(auswahl: string) =>
    formular.querySelector<T>(auswahl);

  const tageFeld = $<HTMLElement>("[data-tage]");
  const wochenTitel = $<HTMLElement>("[data-woche-titel]");
  const status = $<HTMLElement>("[data-zeiten-status]");
  const fehlerTermin = $<HTMLElement>("[data-fehler-termin]");
  const fehlerSenden = $<HTMLElement>("[data-fehler-senden]");
  const knopf = $<HTMLButtonElement>("[data-absenden]");
  const artNamen = $<HTMLTemplateElement>("template[data-art-titel]");

  // Mit JavaScript: Formular statt Ersatz zeigen
  formular.hidden = false;
  const ersatz = document.querySelector<HTMLElement>("[data-ersatz]");
  if (ersatz) ersatz.hidden = true;

  // Gesprächsart aus der Adresse übernehmen (?art=vor_ort), z. B. vom Paketrechner
  const artAusAdresse = new URLSearchParams(location.search).get("art");
  if (artAusAdresse === "online" || artAusAdresse === "vor_ort") {
    const feld = $<HTMLInputElement>(`[data-art][value="${artAusAdresse}"]`);
    if (feld) feld.checked = true;
  }

  const heute = kalendertag(new Date());
  let woche = wochenbeginn(heute);
  let gewaehlt: FreieZeit | null = null;
  let anfrage = 0;

  const art = (): GespraechsArt =>
    $<HTMLInputElement>("[data-art]:checked")?.value === "vor_ort"
      ? "vor_ort"
      : "online";

  const zeigeZusammenfassung = () => {
    const name =
      artNamen?.content.querySelector(`[data-art-name="${art()}"]`)
        ?.textContent ?? "";
    const zfArt = $<HTMLElement>("[data-zf-art]");
    if (zfArt) zfArt.textContent = name;
    const zfTermin = $<HTMLElement>("[data-zf-termin]");
    if (zfTermin)
      zfTermin.textContent = gewaehlt
        ? terminLang(gewaehlt.start, sprache)
        : texte.nochOffen;
    const zfPreis = $<HTMLElement>("[data-zf-preis]");
    const zahl = alsZahl(preise[art()] ?? "");
    if (zfPreis)
      zfPreis.textContent =
        zahl === null ? (preise[art()] ?? "") : formatiereBetrag(zahl, sprache);
  };

  const holeZeiten = async (von: string): Promise<FreieZeit[]> => {
    if (demo) return demoZeiten(von, TAGE, art());
    const adresse = `${api}/v1/zeiten?art=${art()}&von=${von}&tage=${TAGE}`;
    const antwort = await fetch(adresse, {
      headers: { Accept: "application/json" },
    });
    if (!antwort.ok)
      throw new Error(`Buchungsdienst antwortet mit ${antwort.status}`);
    const daten = (await antwort.json()) as { zeiten?: FreieZeit[] };
    return daten.zeiten ?? [];
  };

  const zeichneTage = (zeiten: FreieZeit[]) => {
    if (!tageFeld) return;
    tageFeld.replaceChildren();
    for (const tag of nachTagen(zeiten, woche, TAGE)) {
      const kasten = document.createElement("div");
      kasten.className = tag.zeiten.length ? "tag" : "tag tag--leer";
      kasten.setAttribute("role", "group");
      const titel = document.createElement("p");
      titel.className = "tag__titel";
      titel.id = `tag-${tag.datum}`;
      titel.textContent = tagKurz(tag.datum, sprache);
      kasten.setAttribute("aria-labelledby", titel.id);
      kasten.append(titel);
      const liste = document.createElement("div");
      liste.className = "tag__zeiten";
      for (const zeit of tag.zeiten) {
        const knopfZeit = document.createElement("button");
        knopfZeit.type = "button";
        knopfZeit.className = "zeit";
        knopfZeit.textContent = texte.uhr.replace(
          "{zeit}",
          uhrzeit(zeit.start, sprache),
        );
        knopfZeit.setAttribute(
          "aria-pressed",
          String(gewaehlt?.start === zeit.start),
        );
        knopfZeit.addEventListener("click", () => {
          gewaehlt = zeit;
          for (const anderer of tageFeld.querySelectorAll(".zeit"))
            anderer.setAttribute("aria-pressed", "false");
          knopfZeit.setAttribute("aria-pressed", "true");
          if (fehlerTermin) fehlerTermin.hidden = true;
          zeigeZusammenfassung();
        });
        liste.append(knopfZeit);
      }
      if (tag.zeiten.length === 0) {
        const strich = document.createElement("span");
        strich.textContent = "–";
        strich.setAttribute("aria-hidden", "true");
        liste.append(strich);
      }
      kasten.append(liste);
      tageFeld.append(kasten);
    }
  };

  const ladeWoche = async () => {
    const nummer = ++anfrage;
    const bis = plusTage(woche, TAGE - 1);
    if (wochenTitel)
      wochenTitel.textContent = texte.woche
        .replace("{von}", datumLang(woche, sprache))
        .replace("{bis}", datumLang(bis, sprache));
    const zurueck = $<HTMLButtonElement>('[data-woche="-1"]');
    if (zurueck) zurueck.disabled = woche <= wochenbeginn(heute);
    if (status) status.textContent = texte.laedt;
    try {
      const zeiten = await holeZeiten(woche);
      if (nummer !== anfrage) return; // inzwischen wurde eine andere Woche gewählt
      zeichneTage(zeiten);
      if (status) status.textContent = zeiten.length ? "" : texte.keine;
    } catch (fehler) {
      if (nummer !== anfrage) return;
      console.error(fehler);
      tageFeld?.replaceChildren();
      if (status) status.textContent = texte.fehlerZeiten;
    }
  };

  // Wochen blättern
  for (const schalter of formular.querySelectorAll<HTMLButtonElement>(
    "[data-woche]",
  )) {
    schalter.addEventListener("click", () => {
      woche = plusTage(woche, Number(schalter.dataset.woche) * TAGE);
      void ladeWoche();
    });
  }

  // Andere Gesprächsart: andere freie Zeiten, gewählter Termin wird verworfen
  for (const feld of formular.querySelectorAll<HTMLInputElement>(
    "[data-art]",
  )) {
    feld.addEventListener("change", () => {
      gewaehlt = null;
      zeigeZusammenfassung();
      void ladeWoche();
    });
  }

  const setzeFehler = (feld: HTMLInputElement | null, text: string) => {
    if (!feld) return true;
    const meldung = document.getElementById(`${feld.id}-fehler`);
    feld.setAttribute("aria-invalid", String(text !== ""));
    if (meldung) {
      meldung.textContent = text;
      meldung.hidden = text === "";
    }
    return text === "";
  };

  const pruefe = (): boolean => {
    const name = $<HTMLInputElement>("#buchung-name");
    const email = $<HTMLInputElement>("#buchung-email");
    const einwilligung = $<HTMLInputElement>("#buchung-einwilligung");
    const ergebnisse = [
      gewaehlt !== null,
      setzeFehler(name, name?.value.trim() ? "" : texte.fehlerName),
      setzeFehler(
        email,
        EMAIL_MUSTER.test(email?.value.trim() ?? "") ? "" : texte.fehlerEmail,
      ),
      setzeFehler(
        einwilligung,
        einwilligung?.checked ? "" : texte.fehlerEinwilligung,
      ),
    ];
    if (fehlerTermin) {
      fehlerTermin.textContent = texte.bitteWaehlen;
      fehlerTermin.hidden = gewaehlt !== null;
    }
    // Fokus auf die erste Stelle, die noch fehlt
    if (!ergebnisse[0])
      tageFeld?.querySelector<HTMLButtonElement>(".zeit")?.focus();
    else formular.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
    return ergebnisse.every(Boolean);
  };

  const sende = async (): Promise<"ok" | "vergeben" | "fehler"> => {
    const werte = new FormData(formular);
    if (demo) return "ok";
    const antwort = await fetch(`${api}/v1/buchungen`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({
        art: art(),
        start: gewaehlt?.start,
        name: String(werte.get("name") ?? "").trim(),
        email: String(werte.get("email") ?? "").trim(),
        telefon: String(werte.get("telefon") ?? "").trim(),
        nachricht: String(werte.get("nachricht") ?? "").trim(),
        einwilligung: werte.get("einwilligung") === "on",
        sprache,
        website: String(werte.get("website") ?? ""),
      }),
    });
    if (antwort.status === 409) return "vergeben";
    return antwort.ok ? "ok" : "fehler";
  };

  formular.addEventListener("submit", async (ereignis) => {
    ereignis.preventDefault();
    if (fehlerSenden) fehlerSenden.textContent = "";
    if (!pruefe() || !knopf) return;
    knopf.disabled = true;
    knopf.textContent = texte.sendet;
    let ergebnis: "ok" | "vergeben" | "fehler";
    try {
      ergebnis = await sende();
    } catch (fehler) {
      console.error(fehler);
      ergebnis = "fehler";
    }
    knopf.disabled = false;
    knopf.textContent = texte.absenden;

    if (ergebnis === "ok") {
      const erfolg = document.querySelector<HTMLElement>("[data-erfolg]");
      const text = erfolg?.querySelector<HTMLElement>("[data-erfolg-text]");
      const email = $<HTMLInputElement>("#buchung-email")?.value.trim() ?? "";
      if (text) text.textContent = texte.erfolg.replace("{email}", email);
      formular.hidden = true;
      if (erfolg) {
        erfolg.hidden = false;
        erfolg.focus();
      }
      return;
    }
    if (ergebnis === "vergeben") {
      gewaehlt = null;
      zeigeZusammenfassung();
      void ladeWoche();
    }
    if (fehlerSenden)
      fehlerSenden.textContent =
        ergebnis === "vergeben" ? texte.vergeben : texte.fehler;
  });

  zeigeZusammenfassung();
  void ladeWoche();
}

for (const formular of document.querySelectorAll<HTMLFormElement>(
  "form[data-buchung]",
))
  richteEin(formular);
