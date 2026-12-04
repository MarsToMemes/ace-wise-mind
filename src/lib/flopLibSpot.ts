// Bibliothèque de flops dans la Décision synthétique (D66, phase 3) : la main jouée correspond-elle à un spot calculé
// (relance simple du BTN ou du CO, la BB seule à payer, 100 bb), et où en est-on dans l'arbre calculé au flop ?
import type { PotStep } from "@/lib/potTracker";
import type { SkipCode } from "@/lib/decisionSource";
import { flopStrategy, type CompactFlop } from "@/engines/flopLibrary";

export type FlopLibSpotId = "btn_bb" | "co_bb";

/** Spots calculés et rangés dans public/flops (SB contre BB s'ajoutera ici quand il sera fini). */
const SPOTS: Record<string, { id: FlopLibSpotId; name: string; ranges: string }> = {
  BTN: { id: "btn_bb", name: "BTN contre BB", ranges: "le BTN ouvre 43 % des mains, la BB paie avec 26 %" },
  CO: { id: "co_bb", name: "CO contre BB", ranges: "le CO ouvre 27 % des mains, la BB paie avec 19 %" },
};
const OPEN = 2.5;           // ouverture calculée (bb)
const DEPTH = 100;          // profondeur calculée (bb)
const DEPTH_RANGE = [75, 125] as const;

export interface FlopLibInput {
  street: string;
  analyzerMode: string;
  /** Position de chaque siège (« » si le bouton n'est pas placé). */
  positions: string[];
  userIdx: number;
  /** Actions de la main avec le pot juste avant chacune (lib/potTracker). */
  steps: PotStep[];
  board: string[];
  hole: string[];
  effStack: number;
}

export interface FlopLibQuery {
  spot: FlopLibSpotId;
  spotName: string;
  ranges: string;
  /** 0 = hors de position (BB), 1 = en position (relanceur). */
  side: 0 | 1;
  board: string[];
  hole: string[];
  /** Actions du flop : joueur de l'arbre, type, montant (« jusqu'à » pour mise et relance), pot juste avant. */
  flop: { player: 0 | 1; type: string; amountBB: number; potBefore: number }[];
  /** Tapis restant derrière au début du flop. */
  stackAtFlop: number;
  notes: string[];
}

export interface FlopLibView {
  spotName: string;
  ranges: string;
  actions: { label: string; kind: string; freq: number }[];
  /** Précision du flop calculé, % du pot. */
  exploitPct: number;
  /** Écarts entre la main jouée et le calcul (ouverture, tailles rapprochées). */
  notes: string[];
}

const fmt = (x: number) => String(Math.round(x * 10) / 10).replace(".", ",");
/** Pas de requête. `gap` : ce qui manque à la bibliothèque, en court, pour l'onglet « À calculer » (D72). */
const none = (skip: SkipCode | null, why: string | null = null, gap?: string) => ({ query: null, skip, why, ...(gap ? { gap } : {}) });

/** La main correspond-elle à un spot de la bibliothèque ? Hors du flop ou hors cash : ni requête ni raison. */
export function flopLibQuery(inp: FlopLibInput): { query: FlopLibQuery | null; skip: SkipCode | null; why: string | null; gap?: string } {
  if (inp.street !== "Flop" || inp.analyzerMode !== "cash" || inp.board.length !== 3 || inp.hole.length !== 2 || inp.userIdx < 0) return none(null);
  const pos = (seat: number) => inp.positions[seat] ?? "";
  const pre = inp.steps.filter(s => s.action.street === "Preflop").map(s => s.action);
  const raises = pre.filter(a => a.type === "Raise" || a.type === "Bet");
  if (raises.length !== 1) {
    return none("FLOP_HORS_BIBLIOTHEQUE", "Bibliothèque de flops : seulement les pots relancés une fois (pas de 3-bet).",
      raises.length === 0 ? "pot limpé : pas calculé" : "pot 3-bet : pas calculé");
  }
  const raiseAt = pre.indexOf(raises[0]);
  const opener = raises[0].seatIdx;
  if (pre.slice(0, raiseAt).some(a => a.type !== "Fold")) return none("FLOP_HORS_BIBLIOTHEQUE", "Bibliothèque de flops : pas de limp avant la relance.", "limp puis relance : pas calculé");
  const callers = [...new Set(pre.slice(raiseAt + 1).filter(a => a.type !== "Fold").map(a => a.seatIdx))];
  const pairGap = callers.length > 1 ? "plusieurs joueurs payent la relance : pas calculé"
    : `${pos(opener) || "ce joueur"} relance, ${pos(callers[0]) || "un joueur"} paye : pas encore calculé`;
  const spot = SPOTS[pos(opener)];
  if (!spot) return none("FLOP_HORS_BIBLIOTHEQUE", `Bibliothèque de flops : ${pos(opener) || "ce joueur"} contre BB n'est pas encore calculé (BTN et CO contre BB seulement).`, pairGap);
  const bb = callers[0];
  if (callers.length !== 1 || pos(bb) !== "BB" || pre.slice(raiseAt + 1).some(a => a.seatIdx === bb && a.type !== "Call")) {
    return none("FLOP_HORS_BIBLIOTHEQUE", "Bibliothèque de flops : seulement quand la BB est seule à payer la relance.", pairGap);
  }
  if (inp.userIdx !== opener && inp.userIdx !== bb) return none(null);
  if (inp.effStack < DEPTH_RANGE[0] || inp.effStack >= DEPTH_RANGE[1]) {
    return none("FLOP_HORS_BIBLIOTHEQUE", `Bibliothèque de flops : calculée à ${DEPTH} bb (tapis effectif : ${fmt(inp.effStack)} bb).`,
      `${spot.name}, tapis de ${Math.round(inp.effStack / 10) * 10} bb : calculé à ${DEPTH} bb`);
  }
  const flopSteps = inp.steps.filter(s => s.action.street === "Flop");
  if (flopSteps.some(s => s.action.seatIdx !== opener && s.action.seatIdx !== bb)) {
    return none("FLOP_HORS_BIBLIOTHEQUE", "Bibliothèque de flops : un autre joueur agit au flop.", "plusieurs joueurs au flop : pas calculé");
  }
  const openTo = raises[0].amountBB || 0;
  const notes = Math.abs(openTo - OPEN) > 0.05 ? [`Ouverture à ${fmt(openTo)} bb : la bibliothèque est calculée avec une ouverture à 2,5 bb.`] : [];
  return {
    query: {
      spot: spot.id, spotName: spot.name, ranges: spot.ranges, side: inp.userIdx === opener ? 1 : 0, board: inp.board, hole: inp.hole,
      flop: flopSteps.map(s => ({ player: s.action.seatIdx === opener ? 1 : 0, type: s.action.type, amountBB: s.action.amountBB || 0, potBefore: s.potBefore })),
      stackAtFlop: inp.effStack - openTo, notes,
    },
    skip: null, why: null,
  };
}

/** Libellé français d'une action de l'arbre (« Bet 1.82 (33%) » → « Mise 33 % (1,8 BB) »). */
export function flopActionLabel(label: string, kind: string): string {
  if (kind === "check") return "Check";
  if (kind === "fold") return "Fold";
  if (kind === "call") return "Call";
  if (kind === "bet") {
    const m = label.match(/Bet ([\d.]+) \((\d+)%\)/);
    return m ? `Mise ${m[2]} % (${fmt(+m[1])} BB)` : label;
  }
  const allin = label.match(/All-in ([\d.]+)/);
  if (allin) return `Tapis (${fmt(+allin[1])} BB)`;
  const m = label.match(/Raise ([\d.]+)/);
  return m ? `Relance à ${fmt(+m[1])} BB` : label;
}

const amountOf = (label: string) => +(label.match(/([\d.]+)/)?.[1] ?? 0);

/**
 * Suit les actions du flop dans l'arbre calculé jusqu'à ta décision, puis lit la stratégie de ta main. Une mise ou une
 * relance d'une autre taille prend la taille calculée la plus proche (en part du pot), avec une remarque.
 */
export function flopLibAdvice(q: FlopLibQuery, file: CompactFlop): { view: FlopLibView | null; skip: SkipCode | null; why: string | null; gap?: string } {
  const notes = [...q.notes];
  const path: number[] = [];
  const nodeAt = (p: number[]) => file.n.find(n => n.p.length === p.length && n.p.every((x, i) => x === p[i]));
  const off = (why: string) => ({ view: null, skip: "LIGNE_HORS_ARBRE" as SkipCode, why: `Bibliothèque de flops : ${why}`,
    gap: `${q.spotName} : ligne jouée hors de l'arbre calculé` });
  for (const a of q.flop) {
    const node = nodeAt(path);
    if (!node || node.w !== a.player) return off("la ligne jouée au flop n'est pas dans l'arbre calculé (ex. la BB mise la première).");
    const idxOf = (k: string) => node.k.findIndex(x => x === k);
    let i = -1;
    if (a.type === "Check") i = idxOf("check");
    else if (a.type === "Call") i = idxOf("call");
    else if (a.type === "Fold") i = idxOf("fold");
    else if (a.type === "Bet" && idxOf("bet") >= 0) {
      const real = a.potBefore > 0 ? (100 * a.amountBB) / a.potBefore : 0;
      let best = -1, bestPct = 0;
      node.a.forEach((l, j) => {
        if (node.k[j] !== "bet") return;
        const pct = +(l.match(/\((\d+)%\)/)?.[1] ?? 0);
        if (best < 0 || Math.abs(pct - real) < Math.abs(bestPct - real)) { best = j; bestPct = pct; }
      });
      i = best;
      if (Math.abs(bestPct - real) > 5) notes.push(`Mise de ${Math.round(real)} % du pot rapprochée de la mise calculée de ${bestPct} %.`);
    } else if (a.type === "Raise" || (a.type === "Bet" && idxOf("raise") >= 0)) {
      const raises = node.a.map((l, j) => ({ l, j })).filter(x => node.k[x.j] === "raise");
      const jam = raises.find(x => /All-in/.test(x.l));
      const plain = raises.find(x => !/All-in/.test(x.l));
      const pick = a.amountBB >= 0.85 * q.stackAtFlop ? jam ?? plain : plain ?? jam;
      if (pick) {
        i = pick.j;
        const tree = amountOf(pick.l) / node.pot, real = a.potBefore > 0 ? a.amountBB / a.potBefore : 0;
        if (!/All-in/.test(pick.l) && Math.abs(real - tree) > 0.25 * tree) {
          notes.push(`Relance à ${fmt(a.amountBB)} bb rapprochée de la relance calculée (${fmt(amountOf(pick.l))} bb).`);
        }
      }
    }
    if (i < 0) return off("cette action n'est pas dans l'arbre calculé à cet endroit.");
    path.push(i);
  }
  const node = nodeAt(path);
  if (!node || node.w !== q.side) return { view: null, skip: "PAS_TON_TOUR", why: null };
  const strat = flopStrategy(file, q.board, q.hole, path);
  if (!strat) {
    return { view: null, skip: "FLOP_MAIN_HORS_RANGE", why: "Bibliothèque de flops : ta main n'est presque jamais dans ta range à cet endroit (d'après la bibliothèque préflop) : conseil à règles." };
  }
  return {
    view: {
      spotName: q.spotName, ranges: q.ranges, exploitPct: file.e, notes,
      actions: strat.actions.map((l, j) => ({ label: flopActionLabel(l, strat.kinds[j]), kind: strat.kinds[j], freq: strat.probs[j] })),
    },
    skip: null, why: null,
  };
}
