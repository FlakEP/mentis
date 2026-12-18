// Prüft, dass das Nervennetz stabil und vollständig erzeugt wird (src/lib/netz.ts).
import { describe, expect, it } from 'vitest';
import { erzeugeNetz } from './netz';

describe('erzeugeNetz', () => {
  it('liefert bei gleichem Startwert immer dasselbe Netz', () => {
    expect(erzeugeNetz()).toEqual(erzeugeNetz());
  });

  it('hat vier Wellen mit Linien und genug Knoten', () => {
    const netz = erzeugeNetz();
    expect(netz.wellen).toHaveLength(4);
    netz.wellen.forEach((welle) => expect(welle.startsWith('M')).toBe(true));
    const anzahl = netz.knoten.flat().length;
    expect(anzahl).toBeGreaterThan(120);
    expect(anzahl).toBeLessThan(260);
  });
});
