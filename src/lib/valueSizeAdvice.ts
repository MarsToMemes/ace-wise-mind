// Ligne « Taille de value » de la Décision synthétique (D75, phase 2) : à la river, quand personne n'a misé avant toi,
// quelle taille rapporte le plus contre sa range (engines/valueSizing.ts). L'action du cadre de gauche ne change pas.
import { valueSizing } from "@/engines/valueSizing";
import type { HeroStrength } from "@/engines/exploitEngine";
import type { Combo } from "@/engines/rangeVsRange";
import type { BlockerAdvice } from "@/lib/blockerAdvice";

export interface ValueSizeAdviceInput {
  street: "Preflop" | "Flop" | "Turn" | "River";
  heroStrength: HeroStrength | null | undefined;
  opponents: number;
  toCall: number;
  hole: string[];
  board: string[];
  /** Sa range à la river (lib/postflopContext.ts, `blockerRange`). */
  villain: Combo[] | null | undefined;
  /** Pot avant ta mise (bb). */
  pot: number;
  /** C'est un payeur, d'après sa fiche (D79). */
  payer?: boolean;
}

const pct = (x: number) => `${Math.round(x * 100)} %`;
const bb = (x: number) => `${String(Math.round(x * 10) / 10).replace(".", ",")} bb`;
const ev = (x: number) => `${x >= 0 ? "+" : "−"}${Math.abs(x).toFixed(2).replace(".", ",")} bb`;

/** Une ligne de taille de value : on la reconnaît pour lui ajouter la mention quand le solveur a répondu. */
const VALUE_PREFIX = "Taille de value : ";
/** Quand le solveur a répondu, la ligne reste mais le dit : « Repère simple, le solveur prime ». Les autres lignes ne changent pas. */
export function withSolverNote(a: BlockerAdvice | null, solverAnswered: boolean): BlockerAdvice | null {
  if (!a || !solverAnswered || !a.text.startsWith(VALUE_PREFIX)) return a;
  return { ...a, text: `Repère simple, le solveur prime : ${a.text}` };
}

export function valueSizeAdvice(i: ValueSizeAdviceInput): BlockerAdvice | null {
  if (i.street !== "River" || i.opponents !== 1 || i.toCall > 0 || !i.villain?.length) return null;
  if (i.heroStrength !== "medium" && i.heroStrength !== "strong" && i.heroStrength !== "nuts") return null;
  const r = valueSizing({ hero: i.hole, board: i.board, villain: i.villain, pot: i.pot, payer: i.payer });
  if (!r) return null;
  if (!r.best) {
    return { tone: "neutre", text: "Taille de value : check. Contre sa range, aucune mise ne rapporte : ce qui paie te bat trop souvent, ou il ne paie avec rien." };
  }
  const b = r.best;
  const others = r.options.filter(o => o.pct !== b.pct).map(o => `${o.pct === 100 ? "le pot" : `${o.pct} %`} ${ev(o.ev)}`).join(", ");
  return {
    tone: "bon",
    text: `Taille de value : ${b.pct} % (${bb(b.betBB)}), gain moyen ${ev(b.ev)} : il paie ${pct(b.callShare)} du temps et tu bats ${pct(b.winShare)} de ce qui paie. Autres tailles : ${others}.${i.payer ? " Il paie beaucoup : ses paires moyennes paient aussi les grosses mises." : ""}`,
  };
}
