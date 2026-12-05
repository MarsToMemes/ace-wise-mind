// 3-bet linéaire contre un récréatif qui ouvre large (D76) : avec une main moyenne jouable, en position, quand un
// régulier reste à parler, on relance au lieu de payer (il pourrait relancer par-dessus) ; jamais de 3-bet en bluff.
// Et la taille d'un 3-bet contre lui : 3 fois une ouverture déjà chère, 4 fois sinon, 5 fois hors de position.
import { classify, effectiveFamily, estimate, type Counters } from "@/engines/playerStats";
import { topPercentRange } from "@/engines/preflopEquity";
import type { PlayerAction } from "@/components/ActionMenu";

/**
 * Seuils annoncés (D76) : il relance au moins 20 % de ses mains (estimation de sa fiche) ; ta main est dans les
 * meilleures 0,75 × ses relances (36 % de relances → top 27 %, où entre V-10 assortis) ; une ouverture de 3 bb et plus
 * est « chère ».
 */
export const LINEAR_3BET = { minPfr: 0.2, rangeShare: 0.75, bigOpen: 3 };

const RECREATIONAL = ["Station", "FishLimper", "FishAgressif", "Maniac"];
const R = "23456789TJQKA";

/** « JTs », « KJo », « 99 ». */
export function handLabel(hole: string[]): string {
  const [a, b] = R.indexOf(hole[0][0]) >= R.indexOf(hole[1][0]) ? hole : [hole[1], hole[0]];
  if (a[0] === b[0]) return a[0] + b[0];
  return a[0] + b[0] + (a[1] === b[1] ? "s" : "o");
}

/** Multiplicateur du 3-bet : 3 fois une ouverture de 3 bb et plus en position, 4 fois sinon ; 5 fois hors de position. */
export function threeBetMult(inPosition: boolean, openToBB = 2.5): number {
  if (!inPosition) return 5;
  return openToBB >= LINEAR_3BET.bigOpen ? 3 : 4;
}

export interface LinearInput {
  counters: Counters;
  hole?: string[];
  heroInPosition: boolean;
  /** Un régulier reste à parler derrière toi (calculé par la page) ; inconnu : non. */
  regBehind?: boolean;
}

/**
 * Ta main est-elle dans le haut de la range d'ouverture d'un récréatif qui ouvre large ? (récréatif, 20 % de relances et
 * plus, main dans les meilleures 0,75 × ses relances). Sert au 3-bet linéaire (D76) et au call sans régulier (D77).
 */
export function inOpenerRange(i: { counters: Counters; hole?: string[] }): boolean {
  if (!i.hole || i.hole.length !== 2) return false;
  if (!RECREATIONAL.includes(classify(i.counters).profile)) return false;
  const pfr = estimate(i.counters).pfr;
  if (pfr < LINEAR_3BET.minPfr) return false;
  return handLabel(i.hole) in topPercentRange(pfr * 100 * LINEAR_3BET.rangeShare);
}

/** Faut-il 3-better (au lieu de payer) cette main moyenne contre son ouverture ? En position, un régulier derrière. */
export function linearThreeBet(i: LinearInput): boolean {
  return i.heroInPosition && i.regBehind === true && inOpenerRange(i);
}

/** Ordre de parole avant le flop. */
const ORDER = ["UTG", "UTG+1", "UTG+2", "LJ", "MP", "HJ", "CO", "BTN", "SB", "BB"];

/** Sièges qui restent à parler après toi avant le flop (ni couchés, ni absents), dans l'ordre de parole. */
export function playersBehindPreflop(i: { labels: string[]; userIdx: number; actions: PlayerAction[]; folded?: boolean[] }): number[] {
  const me = ORDER.indexOf(i.labels[i.userIdx] ?? "");
  if (me < 0) return [];
  const gone = new Set(i.actions.filter(a => a.street === "Preflop" && a.type === "Fold").map(a => a.seatIdx));
  i.folded?.forEach((f, k) => { if (f) gone.add(k); });
  return i.labels.map((l, seat) => ({ seat, o: ORDER.indexOf(l) }))
    .filter(x => x.o > me && !gone.has(x.seat))
    .sort((a, b) => a.o - b.o)
    .map(x => x.seat);
}

const REGULARS = ["regCompetent", "regSerre", "regAgressif"];

/**
 * Un régulier (d'après sa fiche assise à ce siège, dans « Ma table ») reste-t-il à parler parmi ces sièges ? Il faut un
 * profil établi (15 mains et plus) : une fiche presque vide, ramenée à la moyenne de la population, n'en est pas un.
 */
export function regularBehind(seats: number[], seatPlayers: Record<number, string>, files: Record<string, { counters: Counters }>): boolean {
  return seats.some(seat => {
    const f = seatPlayers[seat] ? files[seatPlayers[seat]] : undefined;
    return !!f && classify(f.counters).profile !== "Unknown" && REGULARS.includes(effectiveFamily(f.counters));
  });
}
