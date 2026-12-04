// Compte des combinaisons à la river (D67) : face à une mise, combien de mains de l'adversaire te battent (sa
// « valeur »), combien tu en bats (ses « bluffs »), et combien de bluffs il lui faut au minimum pour que ton call
// soit rentable. C'est la méthode de la vidéo de Chichi : dessiner sa range, puis compter.
import { rank7 } from "@/engines/handEval7";
import { rakeOf, type RakeRule } from "@/core/rake";
import type { Combo } from "@/engines/rangeVsRange";

export interface ComboCountInput {
  /** Tes deux cartes. */
  hero: string[];
  /** Le board complet (5 cartes). */
  board: string[];
  /** Range de l'adversaire quand il mise (poids 0 à 1 : une main jouée une fois sur deux pèse 0,5). */
  villain: Combo[];
  /** Pot juste avant sa mise (bb). */
  potBefore: number;
  /** Sa mise, que tu dois payer (bb). */
  bet: number;
  /** Rake du cash ; absent : aucun. */
  rake?: RakeRule | null;
}

export interface ComboCountResult {
  /** Combinaisons (pondérées) qui te battent. */
  beatsYou: number;
  /** Combinaisons que tu bats. */
  youBeat: number;
  /** Égalités. */
  ties: number;
  /** Ta part de gains contre sa range (égalités comptées pour moitié), 0 à 1. */
  equity: number;
  /** Équité nécessaire pour payer, rake compris, 0 à 1. */
  required: number;
  /** Bluffs qu'il lui faut au minimum pour que ton call soit rentable. */
  bluffsNeeded: number;
  /** call : équité au moins 2 points au-dessus du nécessaire ; fold : 2 points en dessous ; limite entre les deux. */
  verdict: "call" | "fold" | "limite";
}

/** Marge autour de l'équité nécessaire pour dire « limite » (2 points). */
export const LIMITE = 0.02;

export function comboCount(inp: ComboCountInput): ComboCountResult | null {
  const { hero, board, villain, potBefore, bet } = inp;
  if (board.length !== 5 || hero.length !== 2 || !(bet > 0) || !(potBefore >= 0)) return null;
  const dead = new Set([...hero, ...board]);
  const mine = rank7([...hero, ...board]);
  let beatsYou = 0, youBeat = 0, ties = 0;
  for (const c of villain) {
    if (!(c.w > 0) || dead.has(c.cards[0]) || dead.has(c.cards[1]) || c.cards[0] === c.cards[1]) continue;
    const his = rank7([...c.cards, ...board]);
    if (his > mine) beatsYou += c.w;
    else if (his < mine) youBeat += c.w;
    else ties += c.w;
  }
  const total = beatsYou + youBeat + ties;
  if (total <= 0) return null;
  const finalPot = potBefore + 2 * bet;
  const required = bet / (finalPot - rakeOf(finalPot, inp.rake));
  const equity = (youBeat + ties / 2) / total;
  const bluffsNeeded = Math.max(0, (required * (beatsYou + ties) - ties / 2) / (1 - required));
  const verdict = equity >= required + LIMITE ? "call" : equity < required - LIMITE ? "fold" : "limite";
  return { beatsYou, youBeat, ties, equity, required, bluffsNeeded, verdict };
}
