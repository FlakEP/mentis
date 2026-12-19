// Einstellungen für die Online-Buchung des Erstgesprächs: Adresse des eigenen Buchungsdienstes.
// Benutzt von src/components/seiten/Buchungsseite.astro und src/scripts/buchung.ts.

/**
 * ÄNDERN (bei BUCHUNG_API_LIVE): Adresse des Buchungsdienstes, z. B. 'https://termine.mentis.uno' (ohne „/“ am Ende).
 * - Leer: Die Buchungsseite zeigt stattdessen den Hinweis und den Weg zum Kontaktformular.
 * - 'demo': Nur beim lokalen Ansehen (npm run dev) – erfundene freie Zeiten, es wird nichts gebucht.
 *   Im fertigen Build verhält sich 'demo' wie leer.
 */
const BUCHUNG_API_LIVE: string = '';

/** Die Vorschau (VORSCHAU=1) bekommt die Adresse beim Bauen über die Umgebungsvariable BUCHUNG_API. */
export const BUCHUNG_API: string = process.env.BUCHUNG_API ?? BUCHUNG_API_LIVE;

/** Wie viele Tage die Terminauswahl auf einmal zeigt (eine Woche, Montag bis Sonntag). */
export const TAGE_PRO_ANSICHT = 7;

/** Zeitzone, in der alle Termine angezeigt werden. */
export const ZEITZONE = 'Europe/Berlin';
