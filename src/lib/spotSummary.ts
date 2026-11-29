// La fiche commune de la situation (audit, bug 3) : action, taille, équité et seuil de la décision synthétique, que lisent
// le HUD, la lecture moteur, l'Alpha Engine et le calculateur d'EV. Un seul calcul, une seule terminologie : un panneau qui
// garde sa propre convention (seuil sans rake de l'Alpha Engine) l'écrit, avec la valeur de la décision à côté.
import type { EngineResult } from "@/components/EngineReadout";
import type { PostflopAdvice } from "@/engines/postflopAdvisor";
import type { EmptyNodeAdvice } from "@/engines/emptyNodeAdvice";
import { rakeOf, type RakeRule } from "@/core/rake";
import type { Verdict } from "@/lib/verdict";

export interface SpotSummary {
  street: "Preflop" | "Flop" | "Turn" | "River";
  /** Action de la décision synthétique (« CHECK-RAISE », « CALL »…) et sa taille (« Check-raise à 10.5 BB… »). */
  verb: string;
  sizeLine: string;
  source: string;
  /** Première raison donnée par la décision synthétique. */
  reason: string | null;
  /** Équité de ta main (%), celle sur laquelle la décision s'appuie ; null si elle n'en donne pas. */
  equityPct: number | null;
  /** Équité requise pour payer (%), avec le rake compté par la décision ; null sans mise à payer. */
  requiredPct: number | null;
  /** La même sans rake : à payer / (pot + à payer). */
  requiredNoRakePct: number | null;
  /** Rake compté (« 5 %, max 3 bb ») ; null sans rake (tournoi). */
  rakeLabel: string | null;
  /** Tu fais face à une mise : pot avant cette mise et sa taille (entrée de l'Alpha Engine). */
  facing: boolean;
  potBeforeBet: number;
  bet: number;
}

export interface SpotInput {
  street: SpotSummary["street"];
  verdict: Verdict;
  postflop?: PostflopAdvice | null;
  engine: EngineResult | null;
  emptyNode?: EmptyNodeAdvice | null;
  /** Pot que tu joues (mise à payer comprise) et montant à payer, ceux de la page (lib/siteView.ts). */
  pot: number;
  toCall: number;
  rake?: RakeRule | null;
}

const r1 = (x: number) => Math.round(x * 10) / 10;
const r2 = (x: number) => Math.round(x * 100) / 100;
const fr = (x: number) => String(x).replace(".", ",");

/** Équité requise pour payer, rake de la table retiré du pot gagné (même formule que le conseiller et le solveur). */
export function requiredEquity(potBB: number, callBB: number, rake?: RakeRule | null): number {
  const finalPot = potBB + callBB;
  return callBB / (finalPot - rakeOf(finalPot, rake));
}

export function spotSummary({ street, verdict, postflop, engine, emptyNode, pot, toCall, rake }: SpotInput): SpotSummary {
  const facing = toCall > 0;
  let equityPct: number | null = null;
  let requiredPct: number | null = null;
  if (street !== "Preflop" && postflop) {
    equityPct = postflop.stats.handEquity;
    requiredPct = postflop.stats.required ?? (facing ? r1(100 * requiredEquity(pot, toCall, rake)) : null);
  } else if (street === "Preflop" && emptyNode?.scope === "call-terminal" && emptyNode.equity != null) {
    equityPct = r1(100 * emptyNode.equity);
    requiredPct = emptyNode.required != null ? r1(100 * emptyNode.required) : null;
  } else if (engine) {
    equityPct = r1(engine.equityPct);
    requiredPct = facing ? r1(100 * requiredEquity(pot, toCall, rake)) : null;
  }
  return {
    street, verb: verdict.verb, sizeLine: verdict.sizeLine, source: verdict.source, reason: verdict.reasons[0] ?? null,
    equityPct, requiredPct,
    requiredNoRakePct: facing ? r1((100 * toCall) / (pot + toCall)) : null,
    rakeLabel: rake ? `${fr(rake.pct)} %${rake.capBB != null ? `, max ${fr(rake.capBB)} bb` : ""}` : null,
    facing, potBeforeBet: facing ? r2(pot - toCall) : pot, bet: facing ? toCall : 0,
  };
}
