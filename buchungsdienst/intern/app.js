// Bedienung des Mitarbeitendenbereichs (index.html): Woche laden, Zeitfenster anlegen und löschen, Höchstzahlen speichern.
// Spricht nur mit /intern/api/… desselben Dienstes. Der Browser fragt beim ersten Aufruf nach Benutzername und Passwort.

const $ = (id) => document.getElementById(id);
const tagFormat = new Intl.DateTimeFormat('de-DE', {
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  timeZone: 'UTC',
});
const datumFormat = new Intl.DateTimeFormat('de-DE', { dateStyle: 'long', timeZone: 'UTC' });
const uhr = new Intl.DateTimeFormat('de-DE', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Berlin' });
const berlinerTag = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Berlin' });

const plusTage = (datum, n) => {
  const d = new Date(`${datum}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
const montag = (datum) => plusTage(datum, -((new Date(`${datum}T12:00:00Z`).getUTCDay() + 6) % 7));

let woche = montag(berlinerTag.format(new Date()));

async function api(pfad, optionen = {}) {
  const antwort = await fetch(`/intern/api${pfad}`, {
    ...optionen,
    headers: { 'Content-Type': 'application/json', ...(optionen.headers ?? {}) },
  });
  if (!antwort.ok) throw new Error(`Fehler ${antwort.status}`);
  return antwort.status === 204 ? null : antwort.json();
}

const ARTEN = { online: 'online', vor_ort: 'vor Ort' };

function zeichne(daten) {
  $('person').textContent = `Angemeldet: ${daten.person}`;
  $('woche-titel').textContent =
    `${datumFormat.format(new Date(`${woche}T12:00:00Z`))} bis ${datumFormat.format(new Date(`${plusTage(woche, 6)}T12:00:00Z`))}`;
  const liste = $('tage');
  liste.replaceChildren();
  for (let i = 0; i < 7; i++) {
    const datum = plusTage(woche, i);
    const li = document.createElement('li');
    li.className = 'tag';
    const titel = document.createElement('h3');
    titel.textContent = tagFormat.format(new Date(`${datum}T12:00:00Z`));
    const eintraege = document.createElement('ul');
    const amTag = (x) => berlinerTag.format(new Date(x.start)) === datum;
    for (const f of daten.fenster.filter(amTag)) {
      const e = document.createElement('li');
      e.className = 'fenster';
      e.textContent = `${uhr.format(new Date(f.start))}–${uhr.format(new Date(f.ende))} · ${f.arten.map((a) => ARTEN[a]).join(' + ')}`;
      const loeschen = document.createElement('button');
      loeschen.type = 'button';
      loeschen.className = 'leise-knopf';
      loeschen.textContent = 'Entfernen';
      loeschen.setAttribute('aria-label', `Zeitfenster ${e.textContent} entfernen`);
      loeschen.addEventListener('click', async () => {
        loeschen.disabled = true;
        await api(`/fenster/${encodeURIComponent(f.uid)}`, { method: 'DELETE' }).catch(() => {});
        await lade();
      });
      e.append(loeschen);
      eintraege.append(e);
    }
    for (const t of daten.termine.filter(amTag)) {
      const e = document.createElement('li');
      e.className = 'belegt';
      e.textContent = t.zaehlt
        ? `${uhr.format(new Date(t.start))}–${uhr.format(new Date(t.ende))} belegt`
        : 'ganztägig belegt';
      eintraege.append(e);
    }
    if (!eintraege.children.length) {
      const e = document.createElement('li');
      e.className = 'leer';
      e.textContent = '–';
      eintraege.append(e);
    }
    li.append(titel, eintraege);
    liste.append(li);
  }
  $('grenzen').maxProTag.value = daten.grenzen.maxProTag ?? '';
  $('grenzen').maxProWoche.value = daten.grenzen.maxProWoche ?? '';
}

async function lade() {
  try {
    zeichne(await api(`/woche?von=${woche}`));
  } catch (fehler) {
    $('woche-titel').textContent = 'Die Woche konnte nicht geladen werden. Bitte Seite neu laden und anmelden.';
  }
}

$('zurueck').addEventListener('click', () => {
  woche = plusTage(woche, -7);
  lade();
});
$('vor').addEventListener('click', () => {
  woche = plusTage(woche, 7);
  lade();
});

$('neu').addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = e.currentTarget;
  const arten = ['online', 'vor_ort'].filter((a) => f[a].checked);
  const meldung = $('neu-meldung');
  if (!arten.length) {
    meldung.textContent = 'Bitte mindestens eine Gesprächsart wählen.';
    return;
  }
  if (f.von.value >= f.bis.value) {
    meldung.textContent = '„bis“ muss nach „von“ liegen.';
    return;
  }
  try {
    for (let w = 0; w < Number(f.wochen.value); w++) {
      await api('/fenster', {
        method: 'POST',
        body: JSON.stringify({ datum: plusTage(f.datum.value, 7 * w), von: f.von.value, bis: f.bis.value, arten }),
      });
    }
    meldung.textContent = 'Freigegeben.';
    woche = montag(f.datum.value);
    await lade();
  } catch {
    meldung.textContent = 'Das hat nicht geklappt. Bitte Eingaben prüfen.';
  }
});

$('grenzen').addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = e.currentTarget;
  try {
    await api('/grenzen', {
      method: 'PUT',
      body: JSON.stringify({ maxProTag: f.maxProTag.value, maxProWoche: f.maxProWoche.value }),
    });
    $('grenzen-meldung').textContent = 'Gespeichert.';
  } catch {
    $('grenzen-meldung').textContent = 'Das hat nicht geklappt.';
  }
});

$('neu').datum.value = berlinerTag.format(new Date());
lade();
