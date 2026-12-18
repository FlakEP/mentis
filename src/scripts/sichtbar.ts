// Startet Animationen erst, wenn ein Element ins Bild scrollt: setzt dann die Klasse „an“ auf jedes
// Element mit dem Attribut data-sichtbar-animation. Ohne JavaScript oder bei „Bewegung reduzieren“
// bleibt alles im fertigen Zustand stehen. Eingebunden in src/layouts/Basis.astro.

const ruhig = window.matchMedia('(prefers-reduced-motion: reduce)');
const elemente = document.querySelectorAll<HTMLElement>('[data-sichtbar-animation]');

if (!ruhig.matches && 'IntersectionObserver' in window && elemente.length > 0) {
  const beobachter = new IntersectionObserver(
    (eintraege) => {
      for (const eintrag of eintraege) {
        if (!eintrag.isIntersecting) continue;
        eintrag.target.classList.add('an');
        beobachter.unobserve(eintrag.target);
      }
    },
    { threshold: 0.35 },
  );
  elemente.forEach((el) => beobachter.observe(el));
}
