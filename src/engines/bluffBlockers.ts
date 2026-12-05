// Bloqueurs pour choisir ses bluffs (D73) et pour payer (D74, en fin de fichier) : un bon bluff retire à l'adversaire des mains qui paient (tes cartes ne
// peuvent plus être dans sa main) et lui laisse celles qui se couchent. Turn et river, coup à deux.
import { rank7, categoryOf } from "@/engines/handEval7";
import { relStrength } from "@/engines/postflopRanges";
import { detectDraws } from "@/lib/pokerEngine";
import type { Combo } from "@/engines/rangeVsRange";

export interface BlockerInput {
  /** Tes deux cartes. */
  hero: string[];
  /** Le board (4 cartes à la turn, 5 à la river). */
  board: string[];
  /** Sa range à ce moment, AVANT de retirer tes cartes (le board, lui, est déjà retiré). */
  villain: Combo[];
  /** Taille de la mise que tu envisages, en % du pot. */
  betPct: number;
}

export interface BlockerKind { kind: string; blocked: number; of: number }

export interface BlockerResult {
  /** Part de sa range qui paie, sans tenir compte de tes cartes, puis avec (0 à 1). */
  callBefore: number;
  callAfter: number;
  /** Part de ses mains qui paient que tes cartes lui retirent, et de celles qui se couchent (0 à 1). */
  blockedCalls: number;
  blockedFolds: number;
  verdict: "bon" | "neutre" | "mauvais";
  /** Familles de mains retirées (combinaisons pondérées), la plus touchée d'abord. */
  callKinds: BlockerKind[];
  foldKinds: BlockerKind[];
}

/** Écart (en part de mains retirées) au-delà duquel le bluff est bon ou mauvais : 5 points. */
export const BLOCKER_EDGE = 0.05;
/** River, paire autre que la top paire : paie toujours jusqu'à SMALL_BET % du pot, une fois sur deux jusqu'à BIG_BET %, jamais au-delà. */
export const SMALL_BET = 50;
export const BIG_BET = 75;
/** Turn : un tirage d'au moins DRAW_OUTS outs paie. */
export const DRAW_OUTS = 8;

const R = "23456789TJQKA";
const rv = (c: string) => R.indexOf(c[0]);

function topPairPlus(cards: string[], board: string[]): boolean {
  const top = Math.max(...board.map(rv));
  if (cards[0][0] === cards[1][0]) return rv(cards[0]) > top;
  return cards.some(c => rv(c) === top);
}

/** Part du temps où cette main paie ta mise (0 à 1). */
function callWeight(cards: string[], board: string[], betPct: number): number {
  const rel = relStrength(cards, board);
  if (rel >= 2) return 1;
  if (board.length === 4) return rel === 1 || detectDraws(cards, board).outs >= DRAW_OUTS ? 1 : 0;
  if (rel === 1) {
    if (topPairPlus(cards, board)) return 1;
    return betPct <= SMALL_BET ? 1 : betPct < BIG_BET ? 0.5 : 0;
  }
  return 0;
}

const MADE: Record<number, string> = { 1: "paires", 2: "deux paires", 3: "brelans", 4: "quintes", 5: "couleurs", 6: "fulls et mieux", 7: "fulls et mieux", 8: "fulls et mieux" };

function callKind(cards: string[], board: string[]): string {
  if (board.length === 4 && relStrength(cards, board) < 1) return "tirages";
  return MADE[categoryOf(rank7([...cards, ...board]))] ?? "paires";
}

function foldKind(cards: string[], board: string[]): string {
  const turn = board.slice(0, 4);
  if (board.length === 5 && detectDraws(cards, turn).outs >= DRAW_OUTS) return "tirages ratés";
  if (relStrength(cards, board) >= 1) return "petites paires";
  return "mains sans valeur";
}

function kinds(acc: Map<string, { blocked: number; of: number }>): BlockerKind[] {
  const r1 = (x: number) => Math.round(x * 10) / 10;
  return [...acc].filter(([, v]) => v.blocked > 0)
    .map(([kind, v]) => ({ kind, blocked: r1(v.blocked), of: r1(v.of) }))
    .sort((a, b) => b.blocked - a.blocked);
}

export function bluffBlockers(inp: BlockerInput): BlockerResult | null {
  const { hero, board, villain, betPct } = inp;
  if (hero.length !== 2 || (board.length !== 4 && board.length !== 5)) return null;
  const mine = new Set(hero);
  const deadBoard = new Set(board);
  let call = 0, fold = 0, callGone = 0, foldGone = 0;
  const ck = new Map<string, { blocked: number; of: number }>();
  const fk = new Map<string, { blocked: number; of: number }>();
  for (const c of villain) {
    if (!(c.w > 0) || deadBoard.has(c.cards[0]) || deadBoard.has(c.cards[1])) continue;
    const cw = c.w * callWeight(c.cards, board, betPct);
    const fw = c.w - cw;
    const gone = mine.has(c.cards[0]) || mine.has(c.cards[1]);
    call += cw; fold += fw;
    if (gone) { callGone += cw; foldGone += fw; }
    if (cw > 0) {
      const k = callKind(c.cards, board), a = ck.get(k) ?? { blocked: 0, of: 0 };
      a.of += cw; if (gone) a.blocked += cw; ck.set(k, a);
    }
    if (fw > 0) {
      const k = foldKind(c.cards, board), a = fk.get(k) ?? { blocked: 0, of: 0 };
      a.of += fw; if (gone) a.blocked += fw; fk.set(k, a);
    }
  }
  const total = call + fold;
  const left = total - callGone - foldGone;
  if (total <= 0 || left <= 0) return null;
  const blockedCalls = call > 0 ? callGone / call : 0;
  const blockedFolds = fold > 0 ? foldGone / fold : 0;
  const edge = blockedCalls - blockedFolds;
  return {
    callBefore: call / total,
    callAfter: (call - callGone) / left,
    blockedCalls, blockedFolds,
    verdict: edge >= BLOCKER_EDGE ? "bon" : edge <= -BLOCKER_EDGE ? "mauvais" : "neutre",
    callKinds: kinds(ck),
    foldKinds: kinds(fk),
  };
}

// ——— D74 : bloqueurs quand tu paies (river, face à sa mise) ———
// Une bonne main pour payer lui retire de la value (ses mains qui te battent) ; une mauvaise lui retire des bluffs
// (ses mains que tu bats). Le compte des combinaisons (D67) retire déjà tes cartes : ici, on explique l'effet.

export interface CallBlockerInput {
  /** Tes deux cartes. */
  hero: string[];
  /** Le board complet (5 cartes). */
  board: string[];
  /** Sa range de mise à la river, AVANT de retirer tes cartes (le board est déjà retiré). */
  villain: Combo[];
}

export interface CallBlockerResult {
  /** Part de sa value (mains qui te battent) et de ses bluffs (mains que tu bats) que tes cartes lui retirent (0 à 1). */
  blockedValue: number;
  blockedBluffs: number;
  /** Ton équité contre sa range si tes cartes ne retiraient rien, puis la vraie (égalités pour moitié, 0 à 1). */
  equityBefore: number;
  equityAfter: number;
  verdict: "bon" | "neutre" | "mauvais";
  valueKinds: BlockerKind[];
  bluffKinds: BlockerKind[];
}

export function callBlockers(inp: CallBlockerInput): CallBlockerResult | null {
  const { hero, board, villain } = inp;
  if (hero.length !== 2 || board.length !== 5) return null;
  const mine = new Set(hero);
  const deadBoard = new Set(board);
  const me = rank7([...hero, ...board]);
  let win = 0, lose = 0, tie = 0, winGone = 0, loseGone = 0, tieGone = 0;
  const vk = new Map<string, { blocked: number; of: number }>();
  const bk = new Map<string, { blocked: number; of: number }>();
  const add = (m: Map<string, { blocked: number; of: number }>, k: string, w: number, gone: boolean) => {
    const a = m.get(k) ?? { blocked: 0, of: 0 };
    a.of += w; if (gone) a.blocked += w; m.set(k, a);
  };
  for (const c of villain) {
    if (!(c.w > 0) || deadBoard.has(c.cards[0]) || deadBoard.has(c.cards[1]) || c.cards[0] === c.cards[1]) continue;
    const gone = mine.has(c.cards[0]) || mine.has(c.cards[1]);
    const his = rank7([...c.cards, ...board]);
    if (his > me) {
      lose += c.w; if (gone) loseGone += c.w;
      add(vk, MADE[categoryOf(his)] ?? "paires", c.w, gone);
    } else if (his < me) {
      win += c.w; if (gone) winGone += c.w;
      add(bk, foldKind(c.cards, board), c.w, gone);
    } else { tie += c.w; if (gone) tieGone += c.w; }
  }
  const total = win + lose + tie;
  const left = total - winGone - loseGone - tieGone;
  if (total <= 0 || left <= 0) return null;
  const blockedValue = lose > 0 ? loseGone / lose : 0;
  const blockedBluffs = win > 0 ? winGone / win : 0;
  const edge = blockedValue - blockedBluffs;
  return {
    blockedValue, blockedBluffs,
    equityBefore: (win + tie / 2) / total,
    equityAfter: (win - winGone + (tie - tieGone) / 2) / left,
    verdict: edge >= BLOCKER_EDGE ? "bon" : edge <= -BLOCKER_EDGE ? "mauvais" : "neutre",
    valueKinds: kinds(vk),
    bluffKinds: kinds(bk),
  };
}
