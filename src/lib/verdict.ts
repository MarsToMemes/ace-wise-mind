// La décision synthétique (action, taille, source, raisons) calculée hors du composant, pour que tous les panneaux
// lisent la même (audit, bug 3) : DecisionVerdict l'affiche, et lib/spotSummary.ts en tire la fiche des autres panneaux.
// Sorti tel quel de components/DecisionVerdict.tsx : aucun changement de calcul.
import type { EngineResult } from "@/components/EngineReadout";
import type { PolarizationResult } from "@/engines/polarizationAssessor";
import type { PostflopAdvice } from "@/engines/postflopAdvisor";
import { ROLE_LABEL } from "@/engines/postflopAdvisor";
import type { ActKind } from "@/engines/endgame/tree";
import { pickMain } from "@/engines/multiway/display";
import { EMPTY_NODE_LABEL, type EmptyNodeAdvice } from "@/engines/emptyNodeAdvice";
import { defenseText } from "@/engines/allInDefense";
import type { EndgameView, SolverPreflop } from "@/components/DecisionVerdict";
import type { EngineLabel, SkipCode, SolverInfo } from "@/lib/decisionSource";
import { TARGET_PCT } from "@/engines/endgame/solve";
import type { FlopLibView } from "@/lib/flopLibSpot";

/** Bibliothèque de flops (D66) telle que la page la lit : la stratégie, ou pourquoi elle ne répond pas. */
export interface FlopLibEntry {
  view: FlopLibView | null;
  skip: SkipCode | null;
  why: string | null;
  /** Ta main, écrite pour la carte (« A♠A♦ »). */
  hand?: string;
  /** Ce qui manque à la bibliothèque, en court, pour l'onglet « À calculer » (D72). */
  gap?: string;
}

export interface VerdictInput {
  street: "Preflop" | "Flop" | "Turn" | "River";
  engine: EngineResult | null;
  polar: PolarizationResult | null;
  pot: number;
  toCall: number;
  stack: number;
  solver?: SolverPreflop | null;
  postflop?: PostflopAdvice | null;
  endgame?: EndgameView;
  solverNote?: string | null;
  emptyNode?: EmptyNodeAdvice | null;
  /** Bibliothèque de flops (D66) : au flop, passe avant le conseiller à règles quand elle répond. */
  flopLib?: FlopLibEntry | null;
}

export interface Verdict {
  source: string;
  sourceTone: string;
  sourceHint: string;
  verb: string;
  sizeLine: string;
  mix: { label: string; pct: number }[];
  reasons: string[];
  plan: string[];
  handLine: string;
  context: string;
  /** Moteur qui a produit la décision, posé par la branche de code exécutée (S1). */
  engine: EngineLabel;
  /** Hors solveur CFR : pourquoi il n'a pas produit la décision (code précis) ; null quand c'est lui. */
  skip: SkipCode | null;
  /** Conseil indicatif (règles, moteur de base, approximation). */
  indicative: boolean;
  /** Ce que le solveur a calculé (arbre, itérations, exploitabilité, temps), quand c'est lui. */
  solverInfo: SolverInfo | null;
}

const ENDGAME_VERB = (k: ActKind, label: string) =>
  k === "check" ? "CHECK" : k === "fold" ? "FOLD" : k === "call" ? "CALL" : k === "allin" ? "TAPIS" : k === "raise" ? "RELANCE"
  : +(label.match(/^Mise (\d+)/)?.[1] ?? 0) > 100 ? "OVERBET" : "MISE";
/** Pourcentage arrondi à une décimale (la cote brute en a quatorze). */
const pct1 = (x: number) => Math.round(x * 10) / 10;
const bb = (x: number) => `${x >= 0 ? "+" : ""}${(Math.round(x * 10) / 10).toString().replace(".", ",")} bb`;
const FLOP_VERB = (kind: string, label: string) =>
  kind === "check" ? "CHECK" : kind === "fold" ? "FOLD" : kind === "call" ? "CALL" : kind === "bet" ? "MISE" : /^Tapis/.test(label) ? "TAPIS" : "RELANCE";
const fr2 = (x: number) => x.toFixed(2).replace(".", ",");
const SOLVER_VERB = (a: string) =>
  a === "F" ? "FOLD" : a === "X" ? "CHECK" : a === "C" ? "CALL" : a === "L" ? "LIMP" : a.startsWith("A") ? "TAPIS" : a.startsWith("R") ? "RELANCE" : a;

/** La décision principale : solveur (préflop), solveur de fin de main, conseiller (postflop) ou moteur de base. null sans cartes. */
export function verdictOf({ street, engine, polar, pot, toCall, stack, solver, postflop, endgame, solverNote, emptyNode, flopLib }: VerdictInput): Verdict | null {
  if (!engine) return null;
  const spr = pot > 0 ? stack / pot : 99;
  // ---------- la décision principale : solveur (préflop), conseiller (postflop) ou moteur de base
  let source = "Moteur de base";
  let sourceTone = "text-emerald-300 border-emerald-500/40";
  let sourceHint = "";
  let verb: string;
  let sizeLine = "";
  let mix: { label: string; pct: number }[] = [];
  let reasons: string[] = [];
  let plan: string[] = [];
  let handLine = "";
  let context = "";
  let eng: EngineLabel = "Moteur de base";
  let skip: SkipCode | null = null;
  let solverInfo: SolverInfo | null = null;

  if (street === "Preflop" && solver) {
    const cov = solver.coverage;
    eng = cov?.level === "approx" ? "Approximation" : "Bibliothèque préflop";
    skip = "PREFLOP_BIBLIOTHEQUE";
    source = cov?.level === "rare" ? `Solveur · ligne rare · ${solver.label}`
      : cov?.level === "approx" ? `Solveur · approché · ${solver.label}` : `Solveur GTOpen · ${solver.label}`;
    sourceTone = cov?.level === "rare" ? "text-amber-300 border-amber-500/50"
      : cov?.level === "approx" ? "text-sky-300 border-sky-500/50" : "text-emerald-300 border-emerald-500/40";
    sourceHint = cov?.details.join(" ") ?? "";
    verb = SOLVER_VERB(solver.act);
    sizeLine = solver.act.startsWith("R") ? `Relance à ${solver.act.slice(1)} BB` : solver.act.startsWith("A") ? `Tapis ${stack} BB` : solver.act === "C" ? `Suivre ${toCall} BB` : verb === "FOLD" ? "Coucher" : verb === "CHECK" ? "Checker" : "";
    mix = solver.mix ?? [{ label: verb, pct: solver.pct }];
    context = [solver.title, solverNote].filter(Boolean).join(" · ");
    const tag = cov?.level === "rare" ? " · indicatif" : cov?.level === "approx" ? " · approché" : "";
    handLine = solver.hand ? `${solver.hand} : ${solver.pct} % ${verb.toLowerCase()}${tag}` : "";
    reasons = [
      ...(cov?.details.filter(d => d !== solverNote) ?? []),
      solver.pct < 100 ? "Stratégie mixte : le solveur alterne entre ces actions avec cette main." : "Le solveur joue cette main toujours de la même façon ici.",
    ];
  } else if ((street === "Turn" || street === "River") && (endgame?.status === "done" || endgame?.status === "running") && endgame.result && !endgame.guard) {
    const r = endgame.result;
    // résultat du solveur sur une entrée approchée (S3a) : approximation, jamais présentée comme la solution
    eng = endgame.approx ? "Approximation" : "Solveur CFR";
    if (endgame.approx) skip = endgame.skip ?? "ATTENTE_VRAIE_RANGE";
    solverInfo = { tree: r.tree ?? (r.players && r.players > 2 ? "arbre multiway du spot" : "arbre du site"), iterations: r.iterations,
      exploitPct: r.exploitPct, ms: r.ms, partial: endgame.status === "running", converged: r.exploitPct <= TARGET_PCT, players: r.players ?? 2 };
    // multiway : la plus rentable si le calcul n'a pas fini de régler ta main (D32)
    const pick = r.players && r.players > 2 ? pickMain(r.actions, pot) : null;
    let main = pick ? pick.main : r.actions.reduce((b, a) => (a.freq > b.freq ? a : b), r.actions[0]);
    source = r.players && r.players > 2 ? `Solveur multiway (${r.players} joueurs)` : "Solveur de fin de main";
    // garde-fou « défense minimale » (D46) : face à un tapis en tête-à-tête, une main du haut de ta range ne se couche pas,
    // même si le solveur le fait avec les ranges qu'il prête à l'adversaire (faille mesurée par le banc B3)
    const defense = postflop?.defense;
    const guardCall = defense?.call && main.kind === "fold" && !(r.players && r.players > 2) ? r.actions.find(a => a.kind === "call") : undefined;
    if (guardCall && defense) {
      main = guardCall;
      source = "Solveur de fin de main · garde-fou";
    }
    verb = ENDGAME_VERB(main.kind, main.label);
    sizeLine = main.label;
    mix = r.actions.map(a => ({ label: a.label, pct: Math.round(a.freq * 100) })).filter(m => m.pct > 0);
    handLine = !postflop ? "" : postflop.defense ? `Ta main : ${Math.round(100 * postflop.defense.percentile)}e centile de ta range` : `Ta main : ${ROLE_LABEL[postflop.role]}`;
    reasons = [
      `Ce que rapporte chaque action avec ta main (se coucher = 0) : ${[...r.actions].sort((a, b) => b.ev - a.ev).map(a => `${a.label.replace(/ = .*/, "")} ${bb(a.ev)}`).join(" · ")}.`,
      `Toute ta range ici : ${r.range.filter(l => l.freq >= 0.02).map(l => `${l.label.replace(/ = .*/, "")} ${Math.round(l.freq * 100)} %${l.with.length ? ` (${l.with.join(", ")})` : ""}`).join(" · ")}.`,
    ];
    if (pick?.note) reasons.unshift(pick.note);
    if (endgame.approx) { reasons.unshift(endgame.approx); source = `${source} · approché`; }
    if (guardCall && defense) reasons.unshift(`Garde-fou : le solveur se couche ici avec les ranges qu'il prête à l'adversaire. ${defenseText(defense)}`);
    if (pick?.close) reasons.push(pick.close);
    if (!r.heroInRange) reasons.push("Ta main n'est presque jamais dans ta range ici : le résultat est indicatif.");
  } else if (street === "Flop" && flopLib?.view) {
    // bibliothèque de flops (D66) : stratégie de GTOpen calculée à l'avance pour ce flop
    const fl = flopLib.view;
    eng = "Bibliothèque de flops";
    skip = "FLOP_BIBLIOTHEQUE";
    source = `Bibliothèque de flops · ${fl.spotName} · 100 bb${fl.notes.length ? " · approché" : ""}`;
    if (fl.notes.length) sourceTone = "text-sky-300 border-sky-500/50";
    const main = fl.actions.reduce((b, a) => (a.freq > b.freq ? a : b), fl.actions[0]);
    verb = FLOP_VERB(main.kind, main.label);
    sizeLine = main.label;
    mix = fl.actions.map(a => ({ label: a.label, pct: Math.round(a.freq * 100) })).filter(m => m.pct > 0);
    const mainPct = Math.round(main.freq * 100);
    handLine = flopLib.hand ? `${flopLib.hand} : ${mainPct} % ${main.label.replace(/ \(.*\)$/, "").toLowerCase()}` : "";
    reasons = [
      ...fl.notes,
      `Stratégie du solveur GTOpen pour ce flop, calculée à l'avance (précision ${fr2(fl.exploitPct)} % du pot).`,
      `Ranges de départ : bibliothèque préflop du site (${fl.ranges}), pas celles de ton adversaire.`,
      mainPct < 100 ? "Stratégie mixte : le solveur alterne entre ces actions avec cette main." : "Le solveur joue cette main toujours de la même façon ici.",
    ];
  } else if (street !== "Preflop" && postflop) {
    source = "Conseiller postflop";
    eng = "Conseiller à règles";
    // pourquoi le solveur n'a pas produit cette décision : code posé là où il s'est arrêté (S1)
    skip = street === "Flop" ? flopLib?.skip ?? "FLOP_NON_COUVERT"
      : endgame?.guard ? "GARDE_FOU"
      : endgame?.skip ? endgame.skip
      : endgame?.status === "running" ? "CALCUL_EN_COURS"
      : endgame?.status === "error" ? "ERREUR_CALCUL"
      : "SOLVEUR_NON_DEMANDE";
    verb = postflop.verb;
    sizeLine = postflop.label;
    mix = postflop.mix;
    reasons = postflop.reasons.slice(0, 3);
    if (endgame?.guard && (street === "Turn" || street === "River")) {
      source = "Conseiller postflop (garde-fou)";
      reasons = [endgame.guard, ...reasons.slice(0, 2)];
    }
    if (street === "Flop" && flopLib?.why) reasons = [flopLib.why, ...reasons.slice(0, 2)];
    plan = postflop.plan;
    // face à un tapis : le rang de ta main dans ta range (c'est lui qui décide, D46), pas sa catégorie
    handLine = postflop.defense ? `Ta main : ${Math.round(100 * postflop.defense.percentile)}e centile de ta range` : `Ta main : ${ROLE_LABEL[postflop.role]}`;
  } else {
    // repli : moteur de base (sans position ou sans cartes adverses connues)
    eng = street === "Preflop" && (solverNote || emptyNode) ? "Approximation" : "Moteur de base";
    skip = street === "Preflop" ? "PREFLOP_HORS_BIBLIOTHEQUE" : "SANS_POSITION";
    if (street === "Preflop" && solverNote) { source = "Approximation · moteur de base"; context = solverNote; }
    let action: string = engine.suggestedAction;
    if (action === "Raise" && toCall <= 0) action = "Bet";
    if ((action === "Bet" || action === "Raise") && stack <= 15 && spr < 2.5) action = "Jam";
    verb = action === "Jam" ? "TAPIS" : action === "Bet" ? "MISE" : action === "Raise" ? "RELANCE" : action.toUpperCase();
    const sz = engine.sizing;
    sizeLine = action === "Jam" ? `All-in ${stack} BB`
      : action === "Call" ? `Suivre ${toCall} BB`
      : action === "Fold" ? "Coucher" : action === "Check" ? "Checker"
      : sz && (sz.heroAction === "Bet" || sz.heroAction === "Raise") ? `${sz.heroAction === "Raise" ? "Relancer" : "Miser"} ${sz.amountBB} BB (${sz.pctMin}–${sz.pctMax} % du pot)`
      : polar && polar.sizing.action === "BET" ? `${polar.sizing.label}` : "—";
    mix = [{ label: verb, pct: 100 }];
    reasons = [`Équité ${Math.round(engine.equityPct)} %${engine.reqEquity ? ` vs cote ${pct1(engine.reqEquity)} %` : ""} · board ${engine.texture}.`];
    if (street !== "Preflop") reasons.push("Place le bouton et ton siège sur la table pour un conseil plus précis (ranges et position).");
    if (street === "Preflop" && emptyNode) {
      // nœud vide : jamais présenté comme du GTO (problème 2e)
      source = EMPTY_NODE_LABEL;
      sourceTone = "text-amber-300 border-amber-500/50";
      context = emptyNode.line;
      const why = "Le solveur n'arrive jamais à cette ligne : aucune solution calculée ici.";
      if (emptyNode.scope === "call-terminal" && emptyNode.ev !== undefined) {
        const f1 = (x: number) => x.toFixed(1).replace(".", ",");
        reasons = [
          `Payer ce tapis rapporte ${emptyNode.ev >= 0 ? "+" : ""}${f1(emptyNode.ev)} bb (se coucher = 0) : équité ${f1(100 * emptyNode.equity!)} % contre la range de tapis de ${emptyNode.shover} (bibliothèque du solveur), il en faut ${f1(100 * emptyNode.required!)} % (rake compris).`,
          why,
        ];
      } else reasons.push(why);
    }
  }
  return { source, sourceTone, sourceHint, verb, sizeLine, mix, reasons, plan, handLine, context,
    engine: eng, skip, solverInfo,
    // conseil indicatif : tout sauf une solution finale (solveur convergé, calcul fini) ou la bibliothèque préflop
    indicative: eng === "Solveur CFR" ? !(solverInfo && solverInfo.converged && !solverInfo.partial)
      : eng === "Bibliothèque de flops" ? !!flopLib?.view?.notes.length : eng !== "Bibliothèque préflop" };
}
