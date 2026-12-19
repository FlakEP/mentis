#!/bin/sh
# Legt für eine Person die beiden Kalender „verfuegbar“ und „termine“ in Radicale an.
# Aufruf auf dem Server im Ordner einrichtung/:  ./kalender-anlegen.sh henrik
# Fragt nach dem Passwort dieser Person (aus radicale/benutzer). Mehrfaches Aufrufen schadet nicht.
set -eu
PERSON="$1"
# Nur die Kalender-Adresse aus .env lesen (die Datei enthält Werte mit Leerzeichen, darum nicht „source“)
DOMAIN_KALENDER=$(sed -n 's/^DOMAIN_KALENDER=//p' .env)
printf 'Passwort für %s: ' "$PERSON"; stty -echo; read -r PASSWORT; stty echo; echo
for KALENDER in verfuegbar termine; do
  NAME=$( [ "$KALENDER" = verfuegbar ] && echo "Verfügbar für Erstgespräche" || echo "Termine" )
  STATUS=$(curl -s -o /dev/null -w '%{http_code}' -u "$PERSON:$PASSWORT" -X MKCALENDAR \
    -H 'Content-Type: application/xml' \
    --data "<?xml version=\"1.0\"?><c:mkcalendar xmlns:d=\"DAV:\" xmlns:c=\"urn:ietf:params:xml:ns:caldav\"><d:set><d:prop><d:displayname>$NAME</d:displayname></d:prop></d:set></c:mkcalendar>" \
    "https://$DOMAIN_KALENDER/$PERSON/$KALENDER/")
  case "$STATUS" in
    201) echo "✔ $KALENDER angelegt" ;;
    405) echo "✔ $KALENDER gab es schon" ;;
    *) echo "✘ $KALENDER: Fehler $STATUS"; exit 1 ;;
  esac
done
