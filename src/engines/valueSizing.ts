// Taille de value à la river (D75) : quand il checke, quelle mise rapporte le plus contre SA range ? Une grosse mise
// fait fuir les mains moyennes qui auraient payé une petite ; contre une range forte qui paie tout, on mise gros.
// Ne compte ni ses relances ni ses bluffs quand tu checkes : c'est un repère, le solveur reste prioritaire.
import { rank7 } from "@/engines/handEval7";
import { relStrength } from "@/engines/postflopRanges";
import type { Combo } from "@/engines/rangeVsRange";

/** Tailles testées, en % du pot. */
export const VALUE_SIZES = [25, 33, 50, 75, 100];

/**
 * Part du temps où une paire autre que la top paire paie, selon la taille (seuils annoncés en D75) : 25 % du pot ou
 * moins → toujours ; 33 % → 9 fois sur 10 ; 50 % → 7 sur 10 ; 75 % → 4 sur 10 ; au-delà → 15 sur 100.
 * Contre un payeur (D79) : toujours jusqu'à 50 % ; 75 % → 8 fois sur 10 ; au-delà → 6 sur 10.
 * Top paire et mieux paient toujours ; sans paire, jamais.
 */
export function otherPairCall(pct: number, payer = false): number {
  if (payer) return pct <= 50 ? 1 : pct <= 75 ? 0.8 : 0.6;
  return pct <= 25 ? 1 : pct <= 33 ? 0.9 : pct <= 50 ? 0.7 : pct <= 75 ? 0.4 : 0.15;
}

const R = "23456789TJQKA";
const rv = (c: string) => R.indexOf(c[0]);
function topPairPlus(cards: string[], board: string[]): boolean {
  const top = Math.max(...board.map(rv));
  if (cards[0][0] === cards[1][0]) return rv(cards[0]) > top;
  return cards.some(c => rv(c) === top);
}

function callShare(cards: string[], board: string[], pct: number, payer: boolean): number {
  const rel = relStrength(cards, board);
  if (rel >= 2 || (rel === 1 && topPairPlus(cards, board))) return 1;
  return rel === 1 ? otherPairCall(pct, payer) : 0;
}

export interface ValueSizingInput {
  /** Tes deux cartes. */
  hero: string[];
  /** Le board complet (5 cartes). */
  board: string[];
  /** Sa range à la river (tes cartes et le board sont retirés ici). */
  villain: Combo[];
  /** Pot avant ta mise (bb). */
  pot: number;
  /** C'est un payeur (D79) : ses paires moyennes paient plus souvent les grosses mises. */
  payer?: boolean;
}

export interface SizeOption {
  pct: number;
  betBB: number;
  /** Part de sa range qui paie (0 à 1). */
  callShare: number;
  /** Parmi ce qui paie, la part que tu bats (égalités pour moitié, 0 à 1). */
  winShare: number;
  /** Gain moyen de la mise par rapport à un check (bb). */
  ev: number;
}

export interface ValueSizingResult {
  options: SizeOption[];
  /** La taille qui rapporte le plus ; null : aucune ne gagne, checke. */
  best: SizeOption | null;
}

export function valueSizing(inp: ValueSizingInput): ValueSizingResult | null {
  const { hero, board, villain, pot } = inp;
  if (hero.length !== 2 || board.length !== 5 || !(pot > 0)) return null;
  const dead = new Set([...hero, ...board]);
  const live = villain.filter(c => c.w > 0 && !dead.has(c.cards[0]) && !dead.has(c.cards[1]) && c.cards[0] !== c.cards[1]);
  const total = live.reduce((t, c) => t + c.w, 0);
  if (total <= 0) return null;
  const me = rank7([...hero, ...board]);
  const vs = live.map(c => {
    const his = rank7([...c.cards, ...board]);
    return { c, res: his < me ? 1 : his > me ? -1 : 0 };
  });
  const options = VALUE_SIZES.map(pct => {
    const betBB = (pct / 100) * pot;
    let calls = 0, wins = 0, net = 0;
    for (const { c, res } of vs) {
      const cw = c.w * callShare(c.cards, board, pct, !!inp.payer);
      calls += cw;
      if (res === 1) wins += cw; else if (res === 0) wins += cw / 2;
      net += cw * res;
    }
    return { pct, betBB, callShare: calls / total, winShare: calls > 0 ? wins / calls : 0, ev: (betBB * net) / total || 0 };
  });
  const top = options.reduce((a, b) => (b.ev > a.ev ? b : a));
  return { options, best: top.ev > 0 ? top : null };
}
