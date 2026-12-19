# Buchungsdienst einrichten

Diese Anleitung führt Schritt für Schritt vom gemieteten Server bis zur ersten Buchung. Rechne mit ein bis zwei
Stunden. Wo etwas eingetippt wird, steht es in einem grauen Kasten.

## Was hier läuft

- **Radicale**: der Kalenderserver. Jede Person hat zwei Kalender. In „verfuegbar“ stehen die freigegebenen
  Zeitfenster, in „termine“ alle Termine, auch selbst eingetragene. Beide lassen sich in jeder Kalender-App
  abonnieren (iPhone, Android mit DAVx⁵, Thunderbird, macOS).
- **Buchungsdienst**: rechnet freie Zeiten aus, bucht, verschickt E-Mails und bietet den Mitarbeitendenbereich
  unter `https://termine.mentis.uno/intern`.
- **Caddy**: sorgt für HTTPS.

Seit Dezember 2026 liefert derselbe Server auch die Website aus (mentis.uno und die passwortgeschützte Vorschau
vorschau.mentis.uno), siehe Abschnitt „Website auf dem Server“.

## 1. Server mieten

1. Bei einem Anbieter mit Rechenzentrum in Deutschland einen kleinen Cloud-Server mieten, z. B. bei
   Hetzner („Cost-Optimized“, kleinster Typ reicht). Standort Deutschland, Betriebssystem **Ubuntu 24.04**.
2. Beim Anlegen einen SSH-Schlüssel hinterlegen statt eines Passworts.
3. In der Verwaltungsoberfläche den **Vertrag zur Auftragsverarbeitung (AVV)** abschließen. Das ist nötig, weil
   auf dem Server Namen und E-Mail-Adressen von Patientinnen und Patienten liegen.
4. Optional, aber empfohlen: die automatischen Sicherungen des Anbieters einschalten (kostet einen kleinen Aufpreis).

## 2. Adressen einrichten

Beim Anbieter der Domain mentis.uno zwei Einträge vom Typ **A** anlegen, beide mit der IP-Adresse des Servers:

- `termine` → IP-Adresse des Servers
- `kalender` → IP-Adresse des Servers

## 3. Server vorbereiten

Mit dem Server verbinden (Terminal bzw. PowerShell):

```
ssh root@IP-ADRESSE
```

Dann nacheinander:

```
apt update && apt upgrade -y
curl -fsSL https://get.docker.com | sh
ufw allow OpenSSH && ufw allow 80 && ufw allow 443 && ufw --force enable
git clone https://github.com/FlakEP/mentis.git
cd mentis/buchungsdienst/einrichtung
cp .env.example .env
nano .env
```

In `.env` die E-Mail-Adressen bei `MITARBEITENDE` eintragen und für `RADICALE_PASSWORT` ein langes, zufälliges
Passwort wählen. Speichern mit Strg+O, Enter, Strg+X.

## 4. Benutzer für die Kalender anlegen

Für jede Person und für den Dienst selbst ein Passwort festlegen (die Namen müssen zu `MITARBEITENDE` passen):

```
docker run --rm httpd:2-alpine htpasswd -nbB henrik 'PASSWORT-HENRIK' >> radicale/benutzer
docker run --rm httpd:2-alpine htpasswd -nbB lennard 'PASSWORT-LENNARD' >> radicale/benutzer
docker run --rm httpd:2-alpine htpasswd -nbB buchungsdienst 'WIE-RADICALE_PASSWORT-IN-.env' >> radicale/benutzer
```

Die Datei `radicale/benutzer` bleibt nur auf dem Server (sie wird nie ins Repository hochgeladen).

## 5. E-Mail-Versand

Zoho Mail Free kann keine E-Mails über SMTP verschicken. Vor dem Livegang auf **Zoho Mail Lite** wechseln, in Zoho
ein **App-Passwort** für anfragen@mentis.uno erzeugen und in `.env` bei `SMTP_PASSWORT` eintragen.
Ohne SMTP-Angaben läuft der Dienst zum Testen weiter, verschickt aber keine E-Mails.

## 6. Starten

```
docker compose up -d --build
./kalender-anlegen.sh henrik
./kalender-anlegen.sh lennard
```

Prüfen: `https://termine.mentis.uno/gesund` zeigt `{"ok":true}`.

## 7. Kalender in der Kalender-App

Konto vom Typ **CalDAV** hinzufügen:

- Server: `kalender.mentis.uno`
- Benutzername und Passwort aus Schritt 4

Auf dem iPhone: Einstellungen → Kalender → Accounts → Account hinzufügen → Andere → CalDAV-Account.
Danach erscheinen „Verfügbar für Erstgespräche“ und „Termine“. Neue Buchungen tauchen in „Termine“ auf.

## 8. Zeitfenster freigeben

Unter `https://termine.mentis.uno/intern` mit Benutzername und Passwort anmelden. Dort:

- Zeitfenster anlegen (Datum, von, bis, online und/oder vor Ort, auf Wunsch wöchentlich wiederholt)
- Höchstzahlen pro Tag und pro Woche setzen. Gezählt werden **alle** Termine im Kalender „Termine“.

Alternativ lassen sich Zeitfenster direkt in der Kalender-App im Kalender „Verfügbar für Erstgespräche“ eintragen,
auch als Serie. Steht im Titel „online“ oder „vor Ort“, gilt das Fenster nur dafür, sonst für beides.
Ganztägige Einträge im Kalender „Termine“ (z. B. Urlaub) sperren den Tag.

## 9. Website verbinden

In `src/config/buchung.ts` eintragen:

```
const BUCHUNG_API_LIVE: string = 'https://termine.mentis.uno';
```

Erst einschalten, wenn die Antwort der Kammer da ist und die Rechtstexte angepasst sind.

## Website auf dem Server

Caddy liefert die fertig gebaute Website aus. `website-bauen.sh` baut sie in zwei Fassungen nach `einrichtung/website/`:

- **live** für `mentis.uno` (genau wie im Repository eingestellt, also auch mit Wartungsmodus)
- **vorschau** für `vorschau.mentis.uno`: die vollständige Website ohne Wartungsmodus und mit echter Buchung,
  geschützt mit Benutzername `vorschau` und Passwort. Suchmaschinen werden ausgesperrt.

Einmalig einrichten (im Ordner `einrichtung`):

1. Bei Cloudflare einen **A**-Eintrag `vorschau` → IP-Adresse des Servers anlegen (graue Wolke, ohne Proxy).
2. Zugang zur Vorschau anlegen (das Passwort landet in `~/zugangsdaten.txt`):
   ```
   PW=$(tr -dc 'A-Za-z0-9' </dev/urandom | head -c 20)
   printf 'basic_auth {\n\tvorschau %s\n}\n' "$(docker run --rm caddy:2-alpine caddy hash-password --plaintext "$PW")" > vorschau-zugang.caddy
   printf 'vorschau: %s\n' "$PW" >> ~/zugangsdaten.txt; unset PW
   ```
   Wichtig: Diese Datei muss vor dem nächsten `docker compose up` existieren, sonst startet Caddy nicht.
3. Solange getestet wird, Buchungen von der Vorschau aus erlauben (die Links in den E-Mails führen dann auch dorthin):
   ```
   sed -i 's|^WEBSITE=.*|WEBSITE=https://vorschau.mentis.uno|' .env
   ```
4. Bauen, Caddy neu starten und den automatischen Neubau einschalten:
   ```
   ./website-bauen.sh
   docker compose up -d --force-recreate
   cp systemd/website-bauen.* /etc/systemd/system/ && systemctl daemon-reload && systemctl enable --now website-bauen.timer
   ```
   Danach prüft der Server alle fünf Minuten, ob es neue Commits in `main` gibt, und baut die Website dann neu.
5. Wenn die Vorschau passt: bei Cloudflare die Einträge für `mentis.uno` und `www` auf **A** → IP-Adresse des
   Servers ändern (graue Wolke). Die Einträge für E-Mail (MX, TXT) nicht anfassen. Danach die Site bei statichost.eu
   löschen.
6. In Forminit `vorschau.mentis.uno` bei den erlaubten Domains ergänzen, damit das Kontaktformular in der Vorschau geht.

**Livegang:** `WEBSITE=https://mentis.uno` in `.env` zurücksetzen und `docker compose up -d --force-recreate`, dann
in der Website den Wartungsmodus ausschalten und `BUCHUNG_API_LIVE` setzen (Abschnitt 9).

Von Hand neu bauen: `./website-bauen.sh` · Letzte automatische Läufe ansehen: `journalctl -u website-bauen -n 20`

## Pflege

- Aktualisieren: im Ordner `mentis/buchungsdienst/einrichtung` `git pull && docker compose up -d --build`
- Protokoll ansehen: `docker compose logs --tail 50 dienst` (enthält keine Namen oder Inhalte)
- Unbestätigte Buchungen werden nach 30 Minuten automatisch wieder frei.

## Noch offen

- Den Link zum Videogespräch (z. B. RED connect) verschickt ihr vorerst selbst. Die Bestätigung sagt
  „Den Link erhalten Sie vorab per E-Mail“.
