// Tests für die Hilfsfunktionen der Terminauswahl (src/lib/buchung.ts). Aufruf über „npm run check“.
import { describe, expect, it } from "vitest";
import {
  demoZeiten,
  kalendertag,
  nachTagen,
  plusTage,
  uhrzeit,
  wochenbeginn,
} from "./buchung";

describe("Terminauswahl", () => {
  it("findet den Montag einer Woche", () => {
    expect(wochenbeginn("2027-01-07")).toBe("2027-01-04"); // Donnerstag → Montag
    expect(wochenbeginn("2027-01-10")).toBe("2027-01-04"); // Sonntag gehört zur selben Woche
    expect(wochenbeginn("2027-01-04")).toBe("2027-01-04");
  });

  it("rechnet über Monats- und Jahresgrenzen", () => {
    expect(plusTage("2026-12-28", 7)).toBe("2027-01-04");
  });

  it("ordnet Zeiten dem Berliner Kalendertag zu", () => {
    // 23:30 UTC ist in Berlin schon der nächste Tag
    expect(kalendertag(new Date("2027-01-04T23:30:00Z"))).toBe("2027-01-05");
    const tage = nachTagen(
      [
        {
          start: "2027-01-05T10:00:00+01:00",
          ende: "2027-01-05T10:50:00+01:00",
        },
        {
          start: "2027-01-05T09:00:00+01:00",
          ende: "2027-01-05T09:50:00+01:00",
        },
      ],
      "2027-01-04",
      7,
    );
    expect(tage).toHaveLength(7);
    expect(tage[1]?.zeiten.map((z) => uhrzeit(z.start, "de"))).toEqual([
      "09:00",
      "10:00",
    ]);
  });

  it("erfindet für die Vorschau nur Werktage in der Zukunft", () => {
    const zeiten = demoZeiten(
      "2027-01-04",
      7,
      "online",
      new Date("2027-01-01T00:00:00Z"),
    );
    expect(zeiten.length).toBeGreaterThan(0);
    for (const z of zeiten)
      expect([1, 2, 3, 4, 5]).toContain(new Date(z.start).getUTCDay());
  });
});
