// Erzeugt die Vorschaubilder für geteilte Links (public/og-image.png und public/og-image-en.png, je 1200 × 630):
// Waldgrüner Hintergrund, Sucher-Rahmen, Logo mittig, Leitsatz darunter. Aufruf: „npm run og-bild“ (nur nötig, wenn sich Logo oder Leitsatz ändern).
// Braucht einen installierten Chrome/Chromium-Browser. Pfad bei Bedarf über die Umgebungsvariable CHROMIUM_PFAD angeben.

import { readFileSync } from 'node:fs';
import { chromium } from 'playwright-core';
import { parse } from 'yaml';

const ui = parse(readFileSync('inhalte/ui.yaml', 'utf8'));
// Schrift direkt einbetten (eine leere Browserseite darf keine lokalen Dateien nachladen)
const schrift = `data:font/woff2;base64,${readFileSync(
  'node_modules/@fontsource-variable/archivo/files/archivo-latin-wdth-normal.woff2',
).toString('base64')}`;

// Farben wie in src/styles/tokens.css
const FARBEN = { wald800: '#0b2a23', textHell: '#c9d8d1', sucher: '#8fc1ae', punkt: '#f4c542' };

/** Sucher-Ecken (wie das Logo), als großer Rahmen um die Bildmitte. */
const ecken = (x, y, b, h, l) =>
  `<path d="M${x} ${y + l}V${y}h${l}M${x + b - l} ${y}h${l}v${l}M${x + b} ${y + h - l}v${l}h${-l}M${x + l} ${y + h}h${-l}v${-l}" fill="none" stroke="${FARBEN.sucher}" stroke-width="3"/>`;

function seite(sprache) {
  const logo = readFileSync(`logo/logo-mentis-uno-${sprache}-negativ.svg`, 'utf8');
  const leitsatz = ui.marke.leitsatz[sprache];
  return `<!doctype html><html><head><meta charset="utf-8"><style>
    @font-face { font-family: 'Archivo'; font-weight: 100 900; font-stretch: 62% 125%; src: url('${schrift}') format('woff2'); }
    html, body { margin: 0; width: 1200px; height: 630px; overflow: hidden; background: ${FARBEN.wald800}; }
    .deko { position: absolute; inset: 0; }
    .mitte { position: absolute; inset: 0; display: grid; place-content: center; justify-items: center; gap: 44px; }
    .mitte svg { width: 640px; height: auto; }
    p { margin: 0; font-family: 'Archivo', sans-serif; font-weight: 500; font-stretch: 110%; font-size: 34px; color: ${FARBEN.textHell}; }
  </style></head><body>
    <svg class="deko" viewBox="0 0 1200 630">${ecken(150, 110, 900, 410, 56)}<circle cx="1050" cy="520" r="9" fill="${FARBEN.punkt}"/></svg>
    <div class="mitte">${logo}<p>${leitsatz}</p></div>
  </body></html>`;
}

const browser = await chromium.launch(
  process.env.CHROMIUM_PFAD ? { executablePath: process.env.CHROMIUM_PFAD } : { channel: 'chrome' },
);
const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
for (const [sprache, datei] of [
  ['de', 'public/og-image.png'],
  ['en', 'public/og-image-en.png'],
]) {
  await page.setContent(seite(sprache), { waitUntil: 'load' });
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: datei });
  console.log(`✔ ${datei}`);
}
await browser.close();
