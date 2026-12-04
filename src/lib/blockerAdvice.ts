// Ligne « Bloqueurs » de la Décision synthétique (D73, phase 2) : quand tu envisages un bluff (turn ou river, coup à
// deux, main faible ou tirage raté, personne n'a misé avant toi), tes cartes en font-elles un bon ou un mauvais bluff ?
// L'action du cadre de gauche ne change pas : c'est une explication.
import { bluffBlockers, type BlockerKind } from "@/engines/bluffBlockers";
import type { HeroStrength } from "@/engines/exploitEngine";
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
