// Erzeugt das schematische Nervennetz in Gehirnform (Knoten und Verbindungen) für die Grafik
// „Aufmerksamkeit hat viele Verbindungen“ und die ruhigen Netz-Dekos in Seitenkopf und Footer.
// Läuft beim Bauen der Website (kein JavaScript im Browser). Benutzt von src/components/GehirnNetz.astro.

export interface Punkt {
  x: number;
  y: number;
}

export interface Netz {
  /** Umriss des Gehirns als geschlossener Pfad */
  umriss: string;
  /** Angedeutete Furchen (Sylvische Furche, Zentralfurche, Grenze zum Kleinhirn) */
  furchen: string;
  /** Verbindungen in vier Wellen (von der Mitte nach außen), je ein Pfad */
  wellen: string[];
  /** Knoten in vier Gruppen passend zu den Wellen */
  knoten: { x: number; y: number; r: number }[][];
  /** Der hervorgehobene Knoten in der Mitte (gelber Punkt im Sucher) */
  mitte: Punkt;
}

/** Umriss in Seitenansicht (Stirn links): Großhirn, Kleinhirn, Hirnstamm. Raster ca. 600 × 460. */
const UMRISS: [number, number][] = [
  [95, 300], [62, 245], [62, 175], [95, 112], [155, 66], [235, 40], [325, 32], [410, 46], [480, 80],
  [532, 135], [560, 198], [560, 255], [538, 292], [512, 305], [528, 338], [512, 374], [466, 392],
  [414, 384], [388, 360], [372, 368], [364, 428], [334, 434], [328, 382], [304, 342], [242, 336],
  [172, 330], [122, 320],
];

/** Kleiner, fester Zufallsgenerator, damit das Netz bei jedem Bauen gleich aussieht. */
function zufall(startwert: number) {
  let a = startwert >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function innen(x: number, y: number): boolean {
  let drin = false;
  for (let i = 0, j = UMRISS.length - 1; i < UMRISS.length; j = i++) {
    const [x1, y1] = UMRISS[i]!;
    const [x2, y2] = UMRISS[j]!;
    if (y1 > y !== y2 > y && x < ((x2 - x1) * (y - y1)) / (y2 - y1) + x1) drin = !drin;
  }
  return drin;
}

const abstand = (p: Punkt, q: Punkt) => Math.hypot(p.x - q.x, p.y - q.y);
const r0 = (v: number) => Math.round(v);

/**
 * ÄNDERN: `mindestabstand` kleiner = mehr, feinere Knoten; `startwert` ändern = anderes, gleich dichtes Netz.
 */
export function erzeugeNetz({ startwert = 7, mindestabstand = 23 } = {}): Netz {
  const zz = zufall(startwert);
  const punkte: Punkt[] = [];
  for (let versuch = 0; versuch < 20000; versuch++) {
    const p = { x: 55 + zz() * 510, y: 28 + zz() * 412 };
    if (innen(p.x, p.y) && punkte.every((q) => abstand(p, q) > mindestabstand)) punkte.push(p);
  }

  const kanten = new Map<string, [number, number]>();
  punkte.forEach((p, i) => {
    const nachbarn = punkte
      .map((q, j) => ({ j, d: abstand(p, q) }))
      .filter((n) => n.j !== i)
      .sort((a, b) => a.d - b.d)
      .slice(0, 4);
    const anzahl = zz() < 0.6 ? 2 : 3;
    for (const n of nachbarn.slice(0, anzahl)) {
      if (n.d < 52) kanten.set([i, n.j].sort((a, b) => a - b).join('-'), [i, n.j]);
    }
  });

  const ziel = { x: 300, y: 190 };
  const mitteIndex = punkte.reduce((best, p, i) => (abstand(p, ziel) < abstand(punkte[best]!, ziel) ? i : best), 0);
  const mitte = punkte[mitteIndex]!;
  const naehe = (i: number) => abstand(punkte[i]!, mitte);

  const sortiert = [...kanten.values()].sort((a, b) => Math.min(naehe(a[0]), naehe(a[1])) - Math.min(naehe(b[0]), naehe(b[1])));
  const segmente = sortiert.map(([a, b]) => {
    // Jede Linie wächst von der Mitte weg
    const [von, nach] = naehe(b) < naehe(a) ? [punkte[b]!, punkte[a]!] : [punkte[a]!, punkte[b]!];
    return `M${r0(von.x)} ${r0(von.y)}L${r0(nach.x)} ${r0(nach.y)}`;
  });
  const viertel = (liste: string[], k: number) => liste.slice((k * liste.length) / 4, ((k + 1) * liste.length) / 4);
  const wellen = [0, 1, 2, 3].map((k) => viertel(segmente, k).join(''));

  const grad = new Map<number, number>();
  for (const [a, b] of kanten.values()) {
    grad.set(a, (grad.get(a) ?? 0) + 1);
    grad.set(b, (grad.get(b) ?? 0) + 1);
  }
  const reihenfolge = punkte.map((_, i) => i).filter((i) => i !== mitteIndex).sort((a, b) => naehe(a) - naehe(b));
  const knoten = [0, 1, 2, 3].map((k) =>
    reihenfolge
      .slice((k * reihenfolge.length) / 4, ((k + 1) * reihenfolge.length) / 4)
      .map((i) => ({ x: r0(punkte[i]!.x), y: r0(punkte[i]!.y), r: (grad.get(i) ?? 0) >= 4 ? 3.6 : 2.4 })),
  );

  return {
    umriss: `M${UMRISS.map(([x, y]) => `${x} ${y}`).join('L')}Z`,
    furchen: 'M150 262C220 240 300 228 392 196M318 36C326 90 330 140 342 190M392 352C440 330 490 322 520 318',
    wellen,
    knoten,
    mitte: { x: r0(mitte.x), y: r0(mitte.y) },
  };
}
