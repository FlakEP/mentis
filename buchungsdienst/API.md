# Schnittstelle des Buchungsdienstes (Entwurf)

Die Buchungsseite der Website (`src/scripts/buchung.ts`) spricht mit dem eigenen Buchungsdienst über diese
Adressen. Der Dienst selbst steht in `buchungsdienst/src/`, die Einrichtung in `buchungsdienst/ANLEITUNG.md`.
Grundadresse: `BUCHUNG_API` in `src/config/buchung.ts`, z. B. `https://termine.mentis.uno`.

Alle Zeitpunkte sind ISO-8601 mit Zeitzone. Angezeigt wird immer in Europe/Berlin.
Der Dienst setzt CORS nur für `https://mentis.uno`, speichert keine IP-Adressen dauerhaft und loggt keine Inhalte.

## Freie Termine

`GET /v1/zeiten?art=online|vor_ort&von=JJJJ-MM-TT&tage=7`

```json
{ "zeiten": [{ "start": "2027-01-04T09:00:00+01:00", "ende": "2027-01-04T09:50:00+01:00" }] }
```

Der Dienst rechnet aus den freigegebenen Zeitfenstern aller Mitarbeitenden, den bestehenden Terminen und den
Höchstzahlen pro Tag und Woche, welche Zeiten noch frei sind. Wer den Termin übernimmt, verrät die Antwort nicht.
Zeiten weniger als 24 Stunden in der Zukunft werden nicht angeboten.

## Buchen

`POST /v1/buchungen`

```json
{
  "art": "online",
  "start": "2027-01-04T09:00:00+01:00",
  "name": "…",
  "email": "…",
  "telefon": "",
  "nachricht": "",
  "einwilligung": true,
  "sprache": "de",
  "website": ""
}
```

- `201` – Termin ist vorläufig reserviert. Der Dienst schickt eine E-Mail mit Bestätigungslink. Ohne Bestätigung
  innerhalb von 30 Minuten wird der Termin wieder frei (Schutz gegen falsche Buchungen).
- `409` – Termin ist inzwischen vergeben.
- `400` – Angaben fehlen oder sind ungültig. `website` ist ein Fangfeld: Ist es gefüllt, antwortet der Dienst mit
  `201`, bucht aber nichts.
- `429` – zu viele Versuche von derselben Stelle.

## Termin verwalten (Links aus der E-Mail)

Die Links führen auf eine Seite der Website (`/termin/#…` bzw. `/en/appointment/#…`). Der Schlüssel steht hinter `#`, damit er nicht in Server-Protokollen der Website landet. Die Seite spricht mit dem Dienst:

- `GET /v1/buchungen/{token}` – Art, Termin, Status, ob kostenfrei verschiebbar (bis 48 Stunden vorher); keine Kontaktdaten
- `POST /v1/buchungen/{token}/bestaetigen`
- `POST /v1/buchungen/{token}/absagen`
- `POST /v1/buchungen/{token}/verschieben` mit `{ "start": "…" }`
