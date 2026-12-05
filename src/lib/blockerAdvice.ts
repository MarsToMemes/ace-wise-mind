// Ligne « Bloqueurs » de la Décision synthétique (D73, phase 2) : quand tu envisages un bluff (turn ou river, coup à
// deux, main faible ou tirage raté, personne n'a misé avant toi), tes cartes en font-elles un bon ou un mauvais bluff ?
// L'action du cadre de gauche ne change pas : c'est une explication.
import { bluffBlockers, callBlockers, type BlockerKind, type CallBlockerResult } from "@/engines/bluffBlockers";
import type { HeroStrength } from "@/engines/exploitEngine";
import { relStrength } from "@/engines/postflopRanges";
import type { Combo } from "@/engines/rangeVsRange";

export interface BlockerAdviceInput {
  street: "Preflop" | "Flop" | "Turn" | "River";
  heroStrength: HeroStrength | null | undefined;
  /** Adversaires encore dans le coup. */
  opponents: number;
  /** Ce que tu dois payer (0 : personne n'a misé avant toi). */
  toCall: number;
  hole: string[];
  board: string[];
  /** Sa range avant tes cartes (lib/postflopContext.ts, `blockerRange`). */
  villain: Combo[] | null | undefined;
  /** Taille du bluff envisagé, en % du pot. */
  betPct: number;
  /** Il paie trop (payeur) : pas de bluff, bloqueurs ou pas. */
  villainCallsTooMuch?: boolean;
}

export interface BlockerAdvice { tone: "bon" | "neutre" | "mauvais" | "payeur"; text: string }

const pct = (x: number) => `${Math.round(x * 100)} %`;
/** Combinaisons pondérées arrondies à l'unité (« 12 tirages ratés sur 37 », pas « 12,3 sur 37,2 »). */
const num = (x: number) => String(Math.max(Math.round(x), x > 0 ? 1 : 0));
const kindText = (k?: BlockerKind) => (k ? ` (${num(k.blocked)} ${k.kind} sur ${num(k.of)})` : "");

export function blockerAdvice(i: BlockerAdviceInput): BlockerAdvice | null {
  if (i.street !== "Turn" && i.street !== "River") return null;
  if (i.heroStrength !== "weak" && i.heroStrength !== "draw") return null;
  if (i.opponents !== 1 || i.toCall > 0 || !i.villain?.length) return null;
  // une paire à la river gagne parfois à l'abattage : ce n'est pas un bluff (correction de D73)
  if (i.street === "River" && i.hole.length === 2 && relStrength(i.hole, i.board) >= 1) return null;
  if (i.villainCallsTooMuch) return { tone: "payeur", text: "Bloqueurs : contre lui (il paie trop), pas de bluff, bloqueurs ou pas." };
  const r = bluffBlockers({ hero: i.hole, board: i.board, villain: i.villain, betPct: i.betPct });
  if (!r) return null;
  const pays = `Il paie ${pct(r.callAfter)} au lieu de ${pct(r.callBefore)} (mise de ${Math.round(i.betPct)} % du pot).`;
  if (r.verdict === "bon") {
    return { tone: "bon", text: `Bon bluff : tu lui retires ${pct(r.blockedCalls)} de ses mains qui paient${kindText(r.callKinds[0])} et ${pct(r.blockedFolds)} de celles qui se couchent. ${pays}` };
  }
  if (r.verdict === "mauvais") {
    return { tone: "mauvais", text: `Mauvais bluff : tu lui retires ${pct(r.blockedFolds)} de ses mains qui se couchent${kindText(r.foldKinds[0])} et ${pct(r.blockedCalls)} de celles qui paient. ${pays}` };
  }
  return { tone: "neutre", text: `Bloqueurs neutres : tes cartes changent peu sa range. ${pays}` };
}

// ——— D74 : « Bloqueurs pour payer » (river, face à sa mise) ———

export type CallBlockerAdviceInput = Omit<BlockerAdviceInput, "betPct" | "villainCallsTooMuch">;

/** Texte de la ligne à partir du calcul (aussi utilisé par le suivi de range). */
export function callBlockerText(r: CallBlockerResult): BlockerAdvice {
  const eq = `ton équité est de ${pct(r.equityAfter)} au lieu de ${pct(r.equityBefore)} si tes cartes ne retiraient rien.`;
  if (r.verdict === "mauvais") {
    return { tone: "mauvais", text: `Bloqueurs pour payer : mauvaise main, tu lui retires ${pct(r.blockedBluffs)} de ses bluffs${kindText(r.bluffKinds[0])} et ${pct(r.blockedValue)} de sa value : ${eq}` };
  }
  if (r.verdict === "bon") {
    return { tone: "bon", text: `Bloqueurs pour payer : bonne main, tu lui retires ${pct(r.blockedValue)} de sa value${kindText(r.valueKinds[0])} et ${pct(r.blockedBluffs)} de ses bluffs : ${eq}` };
  }
  return { tone: "neutre", text: `Bloqueurs pour payer : neutres, tes cartes retirent autant de ses bluffs que de sa value : ${eq}` };
}

/** Ligne de la Décision synthétique : river, face à sa mise, coup à deux, main moyenne ou forte (pas la quinte max). */
export function callBlockerAdvice(i: CallBlockerAdviceInput): BlockerAdvice | null {
  if (i.street !== "River" || i.opponents !== 1 || !(i.toCall > 0) || !i.villain?.length) return null;
  if (i.heroStrength !== "medium" && i.heroStrength !== "strong") return null;
  const r = callBlockers({ hero: i.hole, board: i.board, villain: i.villain });
  return r ? callBlockerText(r) : null;
}
