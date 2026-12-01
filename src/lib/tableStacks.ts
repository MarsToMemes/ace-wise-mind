// Tapis des joueurs suivis d'une main à l'autre à la même table (cash), gardés dans ce navigateur avec la table ;
// « Nouvelle table » les remet à 100 bb. Le règlement de chaque main (pots annexes, mise rendue, rake) est fait par
// le moteur de règles commun (lib/liveHand.ts → core/settle.ts). Le tapis effectif (toi contre le plus gros adversaire
// encore dans le coup) sert aux conseils.

export const STACKS_KEY = "ace.seatStacks";
export const DEFAULT_STACK = 100;

/** Tapis effectif : le plus petit entre toi et le plus gros adversaire encore dans le coup. */
export function effectiveStack(stacks: number[], hero: number, opponents: number[]): number {
  const mine = stacks[hero] ?? DEFAULT_STACK;
  const opp = opponents.map(s => stacks[s]).filter(x => Number.isFinite(x));
  return opp.length ? Math.min(mine, Math.max(...opp)) : mine;
}

export function loadStacks(size: number): number[] {
  try {
    const s = JSON.parse(localStorage.getItem(STACKS_KEY) || "null");
    if (s && Array.isArray(s.stacks) && s.stacks.length === size && s.stacks.every((x: unknown) => typeof x === "number" && x >= 0)) return [...s.stacks];
  } catch { /* stockage abîmé ou indisponible */ }
  return Array(size).fill(DEFAULT_STACK);
}

export function saveStacks(stacks: number[]) {
  try { localStorage.setItem(STACKS_KEY, JSON.stringify({ stacks })); } catch { /* stockage indisponible */ }
}

// ------------------------------------------------------------------ joueurs absents (D65)
const ABSENT_KEY = "ace.absentSeats";

/** Sièges absents gardés pour la table (même taille), sinon personne. */
export function loadAbsent(size: number): boolean[] {
  try {
    const a = JSON.parse(localStorage.getItem(ABSENT_KEY) ?? "null");
    if (Array.isArray(a) && a.length === size && a.every(x => typeof x === "boolean")) return a;
  } catch { /* stockage indisponible ou abîmé */ }
  return Array(size).fill(false);
}
export function saveAbsent(absent: boolean[]) {
  try { localStorage.setItem(ABSENT_KEY, JSON.stringify(absent)); } catch { /* stockage indisponible */ }
}

// ------------------------------------------------------------------ recave
const AUTO_REBUY_KEY = "ace.autoRebuy";

/** Recave : le siège remonte à 100 bb s'il est en dessous (un tapis au-dessus ne bouge pas). */
export function rebuy(stacks: number[], seat: number, to = DEFAULT_STACK): number[] {
  return stacks.map((s, i) => (i === seat && s < to ? to : s));
}

/**
 * Tapis corrigé à la main (D65) : tu tapes ce qui reste devant le joueur (comme sur la table de jeu) ; son tapis de
 * départ de la main devient ce restant plus ce qu'il a déjà misé dans la main (rien entre deux mains).
 */
export function setSeatRemaining(starts: number[], remaining: number[], seat: number, remainingBB: number): number[] {
  return starts.map((s, i) => (i === seat ? Math.round((Math.max(0, remainingBB) + Math.max(0, s - (remaining[i] ?? s))) * 100) / 100 : s));
}

/** Recave automatique au début d'une nouvelle main : ton tapis seulement, s'il est sous 100 bb. */
export function withAutoRebuy(stacks: number[], hero: number, on: boolean): number[] {
  return on && hero >= 0 ? rebuy(stacks, hero) : stacks;
}

export function loadAutoRebuy(): boolean {
  try { return localStorage.getItem(AUTO_REBUY_KEY) === "1"; } catch { return false; }
}

export function saveAutoRebuy(on: boolean) {
  try { localStorage.setItem(AUTO_REBUY_KEY, on ? "1" : "0"); } catch { /* stockage indisponible */ }
}
