#!/bin/sh
# Baut die Website auf dem Server in zwei Fassungen und legt sie in einrichtung/website/ ab, wo Caddy sie ausliefert:
#   live     = wie im Repository eingestellt (also z. B. mit Wartungsmodus)
#   vorschau = vollständige Website mit echter Buchung, nur mit Passwort (vorschau.mentis.uno)
# Aufruf im Ordner einrichtung/: ./website-bauen.sh  ·  Mit --wenn-neu nur, wenn es neue Commits gibt (für den Timer).
set -eu
cd "$(dirname "$0")"
REPO=$(cd ../.. && pwd)

if [ "${1:-}" = "--wenn-neu" ]; then
  git -C "$REPO" fetch -q origin main
  if [ "$(git -C "$REPO" rev-parse HEAD)" = "$(git -C "$REPO" rev-parse origin/main)" ] && [ -d website/live ]; then
    exit 0
  fi
fi

git -C "$REPO" pull -q --ff-only
TERMINE=$(sed -n 's/^DOMAIN_TERMINE=//p' .env)
mkdir -p website

# Gebaut wird in einem Node-Container, damit auf dem Server selbst kein Node nötig ist.
docker run --rm -v "$REPO":/app -v "$(pwd)/website":/aus -w /app \
  -e ASTRO_TELEMETRY_DISABLED=1 -e BUCHUNG_API_VORSCHAU="https://$TERMINE" \
  node:22 sh -c '
    set -e
    npm ci --no-audit --no-fund --loglevel=error
    npm run build >/dev/null
    rm -rf /aus/live.neu && cp -r dist /aus/live.neu
    VORSCHAU=1 BUCHUNG_API="$BUCHUNG_API_VORSCHAU" npm run build >/dev/null
    rm -rf /aus/vorschau.neu && cp -r dist /aus/vorschau.neu
  '

# Erst austauschen, wenn beide Fassungen fertig gebaut sind
for FASSUNG in live vorschau; do
  rm -rf "website/$FASSUNG.alt"
  [ -d "website/$FASSUNG" ] && mv "website/$FASSUNG" "website/$FASSUNG.alt"
  mv "website/$FASSUNG.neu" "website/$FASSUNG"
  rm -rf "website/$FASSUNG.alt"
done
echo "✔ Website gebaut ($(git -C "$REPO" log -1 --format='%h %s'))"
