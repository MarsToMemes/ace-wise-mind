// Mains limites des ouvertures cash (D64) : ouvrir et se coucher y rapportent presque autant (écart d'EV sous le seuil,
// 0,02 bb). Les EV viennent de GTOpen, calculées sur la sauvegarde exacte de chaque table du site
// (scripts/limites_gtopen.py, fichier public/solver/limites-cash.json). Information seulement : le conseil ne change pas.
// Le côté se lit dans la bibliothèque : main ouverte au moins la moitié du temps → bas de range (on peut la retirer),
// sinon → haut des mains couchées (on peut l'ajouter).
import type { SolverSpot } from "@/engines/solverSpots";

export interface LimitsFile {
  schema: number;
  seuilBB: number;
  tables: Record<string, { sha256: string; spots: Record<string, Record<string, number>> }>;
}

export interface Borderline {
  side: "bas" | "haut";
  /** EV(meilleure action jouée) − EV(se coucher), en bb. */
  evBB: number;
  seuilBB: number;
}

export function borderlineOf(limits: LimitsFile | null | undefined, gameId: string, spot: SolverSpot, hand: string): Borderline | null {
  const ev = limits?.tables[gameId]?.spots[spot.k]?.[hand];
  const row = spot.h[hand];
  if (ev === undefined || !row) return null;
  const fold = spot.acts.indexOf("F");
  const played = 100 - (fold >= 0 ? row[fold] : 0);
  return { side: played >= 50 ? "bas" : "haut", evBB: ev, seuilBB: limits!.seuilBB };
}

const bb = (x: number) => String(x).replace(".", ",");

export function borderlineText(b: Borderline): string {
  const gap = `écart de moins de ${bb(b.seuilBB)} bb`;
  return b.side === "bas"
    ? `Main limite : bas de ta range d'ouverture (ouvrir rapporte presque autant que se coucher, ${gap}). Contre des blindes faibles ou trop serrées, garde-la ; contre des blindes agressives, tu peux la coucher.`
    : `Main limite : haut de tes mains couchées (ouvrir coûterait presque rien, ${gap}). Contre des blindes faibles ou trop serrées, tu peux l'ouvrir ; sinon, couche-la.`;
}
