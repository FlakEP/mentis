// Bedienung des Paketrechners (src/components/PaketRechner.astro): liest die Auswahl aus dem Formular,
// rechnet mit src/lib/paket.ts und aktualisiert Haken, Statuszeilen und Paketpreis.
// Die Auswahl lebt nur in diesem Skript: kein Speichern, kein Senden, keine Ereignisse an Dritte.

import {
  alsZahl,
  bausteinZustaende,
  formatiereBetrag,
  paketpreis,
  type Auswahl,
  type PaketRechnung,
} from "../lib/paket";

function richteEin(bereich: HTMLElement) {
  const rechnung = JSON.parse(
    bereich.dataset.rechnung ?? "{}",
  ) as PaketRechnung;
  const sprache = bereich.dataset.sprache === "en" ? "en" : "de";
  const vorlage = bereich.querySelector<HTMLTemplateElement>(
    "template[data-texte]",
  );
  const text = (schluessel: string) =>
    vorlage?.content
      .querySelector(`[data-text="${schluessel}"]`)
      ?.textContent?.trim() ?? "";
  const betrag = (preis: string) => {
    const zahl = alsZahl(preis);
    return zahl === null ? null : formatiereBetrag(zahl, sprache);
  };

  // Teile, die nur mit JavaScript funktionieren, jetzt zeigen
  for (const element of bereich.querySelectorAll<HTMLElement>(
    "[data-nur-mit-js]",
  ))
    element.hidden = false;

  const leseAuswahl = (): Auswahl => {
    const erst = bereich.querySelector<HTMLInputElement>(
      "[data-erstgespraech]:checked",
    );
    return {
      erstgespraech: erst?.value === "vor_ort" ? "vor_ort" : "online",
      vorbefunde: [
        ...bereich.querySelectorAll<HTMLInputElement>(
          "[data-vorbefund]:checked",
        ),
      ]
        .filter((feld) => feld.value === "ja")
        .map((feld) => feld.dataset.vorbefund ?? ""),
      zusaetzlich: [
        ...bereich.querySelectorAll<HTMLInputElement>("[data-zusatz]:checked"),
      ].map((feld) => feld.value),
    };
  };

  const aktualisiere = () => {
    const auswahl = leseAuswahl();
    const zustaende = bausteinZustaende(rechnung, auswahl);

    for (const zustand of zustaende) {
      const zeile = bereich.querySelector<HTMLElement>(
        `[data-baustein="${zustand.id}"]`,
      );
      if (!zeile) continue;
      const kaestchen = zeile.querySelector<HTMLInputElement>("[data-zusatz]");
      const haken = zeile.querySelector<HTMLElement>("[data-haken]");
      const status = zeile.querySelector<HTMLElement>("[data-status]");
      zeile.dataset.enthalten = String(zustand.enthalten);
      if (kaestchen) {
        kaestchen.hidden = !zustand.waehlbar;
        kaestchen.disabled = !zustand.waehlbar;
      }
      if (haken) haken.hidden = zustand.waehlbar;
      if (status) {
        const art = zeile.dataset.art;
        status.textContent = zustand.entfaellt
          ? text("entfaellt")
          : art === "fest"
            ? text("enthalten")
            : art === "empfohlen"
              ? text("empfohlen")
              : text("zusaetzlich");
      }
    }

    // Hinweis zum Vorbefund ein- oder ausblenden
    for (const hinweis of bereich.querySelectorAll<HTMLElement>(
      "[data-vorbefund-hinweis]",
    )) {
      hinweis.hidden = !auswahl.vorbefunde.includes(
        hinweis.dataset.vorbefundHinweis ?? "",
      );
    }

    // Paketpreis und Preis des Erstgesprächs
    const gesamt = paketpreis(rechnung, auswahl);
    const gesamtFeld = bereich.querySelector<HTMLElement>("[data-gesamt]");
    if (gesamtFeld) {
      gesamtFeld.textContent =
        gesamt === null
          ? text("gesamt_offen")
          : formatiereBetrag(gesamt, sprache);
      gesamtFeld.toggleAttribute("data-offen", gesamt === null);
    }
    const buchen = bereich.querySelector<HTMLAnchorElement>("[data-buchen]");
    if (buchen) {
      const adresse = new URL(buchen.href, location.href);
      adresse.searchParams.set("art", auswahl.erstgespraech);
      buchen.href = adresse.pathname + adresse.search;
    }
    const erstFeld = bereich.querySelector<HTMLElement>("[data-erst-preis]");
    const erstBetrag = betrag(rechnung.erstgespraech[auswahl.erstgespraech]);
    // Platzhalter bleiben wie gebaut stehen (nur im Entwurf sichtbar); echte Preise werden ersetzt
    if (erstFeld && erstBetrag !== null) erstFeld.textContent = erstBetrag;
    else if (erstFeld)
      erstFeld.textContent = rechnung.erstgespraech[auswahl.erstgespraech];
  };

  // Kästchen der wählbaren Bausteine sind ohne JavaScript versteckt; Startzustand jetzt herstellen
  for (const kaestchen of bereich.querySelectorAll<HTMLInputElement>(
    "[data-zusatz]",
  ))
    kaestchen.checked = false;
  bereich.addEventListener("change", aktualisiere);
  aktualisiere();
}

for (const bereich of document.querySelectorAll<HTMLElement>(
  "[data-paketrechner]",
))
  richteEin(bereich);
