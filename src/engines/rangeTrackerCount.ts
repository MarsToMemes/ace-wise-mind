// Suivi de range qui regarde le board (D67, étape 2) : la range d'ouverture de l'adversaire est dépliée en
// combinaisons, filtrée à chaque street selon ce que chaque main a touché, puis, à la river, chaque main est comparée
// à la tienne (elle te bat, tu la bats, égalité). Remplace le classement par la force préflop de rangeFilterEngine.
import { expandRange, type Combo } from "@/engines/rangeVsRange";
import { filterByLine, relStrength, type LineEvent } from "@/engines/postflopRanges";
import { rank7 } from "@/engines/handEval7";
import { detectDraws } from "@/lib/pokerEngine";
import type { RangeCombo } from "@/components/RangeGrid";

export type BluffLevel = "peu" | "normal" | "beaucoup";
/** Part de ses mains sans paire ni tirage qui misent, selon ce qu'on suppose de lui. */
export const BLUFF_MULT: Record<BluffLevel, number> = { peu: 0.25, normal: 0.5, beaucoup: 1 };
/** Autre paire que la top paire qui mise au flop ou à la turn. */
const MID_PAIR_BET = 0.6;
/** Petite paire (sous la top paire) qui mise gros à la river. */
const SMALL_PAIR_RIVER = 0.25;

export interface TrackerInput {
  /** Range d'ouverture de l'adversaire : poids de chaque main (0 à 1). */
  weights: Record<string, number>;
  board: string[];
  hole: string[];
  flop: "Bet" | "Check" | null;
  turn: "Bet" | "Check" | null;
  riverBet: boolean;
  /** L'adversaire parle après toi (son check est un check derrière). */
  villainIP: boolean;
  bluffs: BluffLevel;
}

const R = "23456789TJQKA";
const rv = (c: string) => R.indexOf(c[0]);

function topPairPlus(cards: string[], board: string[]): boolean {
  const top = Math.max(...board.map(rv));
  if (cards[0][0] === cards[1][0]) return rv(cards[0]) > top;
  return cards.some(c => rv(c) === top);
}

/** Mise au flop ou à la turn : top paire et mieux toujours, autre paire 6 fois sur 10, tirage (4 outs et plus) toujours, rien selon ses bluffs. */
function betWeight(cards: string[], board: string[], bluffs: BluffLevel): number {
  const rel = relStrength(cards, board);
  if (rel >= 2 || (rel === 1 && topPairPlus(cards, board))) return 1;
  if (rel === 1) return MID_PAIR_BET;
  if (detectDraws(cards, board).outs >= 4) return 1;
  return BLUFF_MULT[bluffs];
}

/** Mise à la river : top paire et mieux toujours, petite paire 1 fois sur 4, rien selon ses bluffs. */
function riverBetWeight(cards: string[], board: string[], bluffs: BluffLevel): number {
  const rel = relStrength(cards, board);
  if (rel >= 2) return 1;
  if (rel === 1) return topPairPlus(cards, board) ? 1 : SMALL_PAIR_RIVER;
  return BLUFF_MULT[bluffs];
}

export function trackerCombos(inp: TrackerInput): Combo[] {
  let c = expandRange(inp.weights, [...inp.hole, ...inp.board]);
  const street = (a: "Bet" | "Check" | null, n: number, st: "Flop" | "Turn") => {
    if (!a || inp.board.length < n) return;
    const b = inp.board.slice(0, n);
    if (a === "Bet") c = c.map(x => ({ cards: x.cards, w: x.w * betWeight(x.cards, b, inp.bluffs) }));
    else c = filterByLine(c, inp.board, [{ street: st, act: inp.villainIP ? "checkBack" : "checkFirst" } as LineEvent]);
  };
  street(inp.flop, 3, "Flop");
  street(inp.turn, 4, "Turn");
  if (inp.board.length === 5 && inp.riverBet) c = c.map(x => ({ cards: x.cards, w: x.w * riverBetWeight(x.cards, inp.board, inp.bluffs) }));
  return c.filter(x => x.w > 0.001);
}

const label = (cards: [string, string]) => {
  const [a, b] = rv(cards[0]) >= rv(cards[1]) ? cards : [cards[1], cards[0]];
  if (a[0] === b[0]) return a[0] + b[0];
  return a[0] + b[0] + (a[1] === b[1] ? "s" : "o");
};

/** Regroupe les combinaisons par case de la grille ; à la river, couleur selon ta main (te bat, tu bats, égalité). */
export function toGrid(combos: Combo[], hole: string[], board: string[]): RangeCombo[] {
  const vsHero = board.length === 5 && hole.length === 2;
  const mine = vsHero ? rank7([...hole, ...board]) : 0;
  const acc: Record<string, { w: number; n: number; beat: number; lose: number; tie: number }> = {};
  for (const c of combos) {
    const a = (acc[label(c.cards)] ??= { w: 0, n: 0, beat: 0, lose: 0, tie: 0 });
    a.w += c.w; a.n += 1;
    if (vsHero) {
      const his = rank7([...c.cards, ...board]);
      if (his > mine) a.beat += c.w; else if (his < mine) a.lose += c.w; else a.tie += c.w;
    }
  }
  return Object.entries(acc).map(([hand, a]) => ({
    hand,
    probability: Math.round((a.w / a.n) * 100),
    combos: Math.round(a.w * 10) / 10,
    category: !vsHero ? "medium" : a.beat >= a.lose && a.beat >= a.tie ? "value" : a.lose >= a.tie ? "bluff" : "medium",
  }));
}
