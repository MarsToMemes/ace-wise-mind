import { describe, it, expect } from "vitest";
import { verdictOf, type VerdictInput } from "@/lib/verdict";
import { solveEndgame, type EndgameInput } from "@/engines/endgame/solve";
import { expandRange } from "@/engines/rangeVsRange";
import { parseRangeText } from "@/engines/myRanges";
import { solverSkipOf, type SkipCode } from "@/lib/decisionSource";

// S1 — chaque décision porte le moteur qui l'a réellement produite et, hors solveur CFR, le code précis de son
// non-déclenchement. Chaque chemin de lib/verdict.ts est forcé ici ; les codes viennent de l'endroit où le solveur s'arrête.
const engine = { equityPct: 50, reqEquity: 30, suggestedAction: "Call", texture: "Dry", heroRA: "", villainRA: "", category: "Pair",
  score: 0, adjScore: 0, drawType: "None", outs: 0, potOdds: 0.3, decisionReason: "", sizing: null } as never;
const postflop = { action: "call", verb: "CALL", label: "Call 5 BB", pct: 100, mix: [{ label: "Call", pct: 100 }], role: "showdown",
  reasons: ["r"], plan: [], stats: { rangeEquity: 50, handEquity: 40, eqEdge: 0, nutEdge: 0, percentile: 60, spr: 3, required: 30 } } as never;
const result = { street: "River", actions: [{ kind: "call", to: 5, label: "Call 5 bb", freq: 0.8, ev: 1 }, { kind: "fold", to: 0, label: "Fold", freq: 0.2, ev: 0 }],
  range: [], exploitPct: 0.21, iterations: 450, ms: 1200, combos: [100, 100], heroInRange: true, tree: "Mises 33, 75, 125 % du pot + tapis" } as never;
const base = (o: Partial<VerdictInput>): VerdictInput => ({ street: "River", engine, polar: null, pot: 20, toCall: 5, stack: 80, ...o });
const eg = (status: string, o: Record<string, unknown> = {}) => ({ status, progress: 0, result: null, note: null, ...o }) as never;

describe("étiquette du moteur, chemin par chemin (S1)", () => {
  it("préflop, bibliothèque, ligne exacte → Bibliothèque préflop", () => {
    const v = verdictOf(base({ street: "Preflop", solver: { act: "C", pct: 100, label: "Cash · 100 bb", coverage: { level: "exact", details: [] } } }))!;
    expect([v.engine, v.skip]).toEqual(["Bibliothèque préflop", "PREFLOP_BIBLIOTHEQUE"]);
  });
  it("préflop, bibliothèque, ligne rapprochée → Approximation", () => {
    const v = verdictOf(base({ street: "Preflop", solver: { act: "C", pct: 100, label: "Cash · 100 bb", coverage: { level: "approx", details: ["taille rapprochée"] } } }))!;
    expect([v.engine, v.skip, v.indicative]).toEqual(["Approximation", "PREFLOP_BIBLIOTHEQUE", true]);
  });
  it("préflop sans bibliothèque : nœud vide → Approximation ; sinon Moteur de base", () => {
    const empty = { scope: "info", line: "ligne", label: "x" } as never;
    expect(verdictOf(base({ street: "Preflop", emptyNode: empty }))!.engine).toBe("Approximation");
    const v = verdictOf(base({ street: "Preflop" }))!;
    expect([v.engine, v.skip, v.indicative]).toEqual(["Moteur de base", "PREFLOP_HORS_BIBLIOTHEQUE", true]);
  });
  it("turn/river, solveur fini → Solveur CFR, avec arbre, itérations, exploitabilité et temps", () => {
    const v = verdictOf(base({ postflop, endgame: eg("done", { result }) }))!;
    expect([v.engine, v.skip, v.indicative]).toEqual(["Solveur CFR", null, false]);
    expect(v.solverInfo).toEqual({ tree: "Mises 33, 75, 125 % du pot + tapis", iterations: 450, exploitPct: 0.21, ms: 1200, partial: false, converged: true, players: 2 });
  });
  it("turn, premier résultat pendant le calcul → Solveur CFR marqué partiel", () => {
    const v = verdictOf(base({ street: "Turn", postflop, endgame: eg("running", { result }) }))!;
    expect([v.engine, v.solverInfo?.partial]).toEqual(["Solveur CFR", true]);
  });
  const rules = (endgame: unknown, street: VerdictInput["street"] = "River") => verdictOf(base({ street, postflop, endgame: endgame as never }))!;
  it.each<[string, SkipCode, unknown]>([
    ["calcul en cours, pas de résultat", "CALCUL_EN_COURS", eg("running")],
    ["erreur du calcul", "ERREUR_CALCUL", eg("error")],
    ["garde-fou anti-bluff", "GARDE_FOU", eg("done", { result, guard: "Garde-fou : …" })],
    ["solveur sans résultat, raison donnée par le calcul", "LIGNE_HORS_ARBRE", eg("none", { skip: "LIGNE_HORS_ARBRE" })],
    ["pas d'entrée du solveur, raison donnée par le contexte", "MULTIWAY", eg("idle", { skip: "MULTIWAY" })],
  ])("conseiller à règles (%s) → code %s", (_n, code, endgame) => {
    const v = rules(endgame);
    expect([v.engine, v.skip, v.indicative]).toEqual(["Conseiller à règles", code, true]);
  });
  it("flop → Conseiller à règles, FLOP_NON_COUVERT", () => {
    expect([rules(eg("idle"), "Flop").engine, rules(eg("idle"), "Flop").skip]).toEqual(["Conseiller à règles", "FLOP_NON_COUVERT"]);
  });
  it("après le flop sans conseiller (positions non placées) → Moteur de base, SANS_POSITION", () => {
    const v = verdictOf(base({ street: "Turn" }))!;
    expect([v.engine, v.skip]).toEqual(["Moteur de base", "SANS_POSITION"]);
  });
});

// Le calcul dit pourquoi il ne rend rien (au lieu d'un simple null)
const R = (t: string, board: string[]) => expandRange(parseRangeText(t), board);
const RIVER = ["Ks", "9d", "4c", "7s", "2h"];
const riverInput = (o: Partial<EndgameInput>): EndgameInput => ({
  street: "River", board: RIVER, startPot: 10, stack: 90, ranges: [R("AA,KK,QQ,JJ,TT,AKs", RIVER), R("AA,KK,QQ,JJ,TT,AKs", RIVER)],
  hero: 0, heroCards: ["Qh", "Qc"], path: [], maxIter: 20, ...o,
});
const skipOf = (inp: EndgameInput) => { let code: SkipCode | null = null; const r = solveEndgame({ ...inp, onSkip: c => { code = c; } }); return { r, code }; };

describe("codes de non-déclenchement du solveur (S1)", () => {
  it("chemin normal : un résultat, aucun code", () => {
    const { r, code } = skipOf(riverInput({}));
    expect(r).not.toBeNull();
    expect(code).toBeNull();
  });
  it.each<[string, SkipCode, Partial<EndgameInput>]>([
    ["action incohérente (call alors que rien n'est misé)", "LIGNE_HORS_ARBRE", { path: [{ player: 0, kind: "call" }] }],
    ["c'est à l'adversaire de parler", "PAS_TON_TOUR", { path: [{ player: 0, kind: "check" }] }],
    ["range adverse vide", "RANGE_VIDE", { ranges: [R("AA,KK,QQ,JJ,TT,AKs", RIVER), []] }],
    ["ta main touche le board", "MAIN_HORS_JEU", { heroCards: ["Ks", "Qc"] }],
  ])("%s → %s", (_n, expected, o) => {
    const { r, code } = skipOf(riverInput(o));
    expect(r).toBeNull();
    expect(code).toBe(expected);
  });
});

// Codes posés par le contexte de la page (lib/postflopContext.ts), à partir d'une vraie situation de la page
import { pastHeroNodes, type PageFixed } from "@/lib/selfRangePage";
import { postflopContext } from "@/lib/postflopContext";
import type { PlayerAction } from "@/components/ActionMenu";

const A = (seatIdx: number, street: PlayerAction["street"], type: PlayerAction["type"], amountBB = 0): PlayerAction => ({ seatIdx, street, type, amountBB });
const POS = ["BTN", "SB", "BB", "UTG", "MP", "CO"];
const fixedOf = (userIdx: number): PageFixed => ({ positions: POS, tableSize: 6, userIdx, position: POS[userIdx],
  exploit: { villainSeat: null, villainFile: null, realOpponents: 1 }, exploitMode: false, folded: Array(6).fill(false), analyzerMode: "cash" });
/** Entrée de la page au moment où tu (BB, siège 2) dois jouer, après `acts` (une décision fictive à toi en fin d'historique). */
function pageInput(acts: PlayerAction[], board: string[], userIdx = 2) {
  const street = (board.length === 4 ? "Turn" : "River") as PlayerAction["street"];
  const live = { tableSize: 6, dealerIdx: 0, userIdx, stacks: Array(6).fill(100), hole: ["Ah", "Qd"], board, actions: [...acts, A(userIdx, street, "Fold")], folded: Array(6).fill(false), shown: {} };
  const n = pastHeroNodes(live as never, fixedOf(userIdx), { tracked: true, stack: 100, potTyped: 0, callTyped: 0 });
  // l'entrée des décisions passées saute le solveur : ici, la décision en cours le demande
  return { ...n[n.length - 1].input, skipEndgame: false };
}
const TURN = ["Ks", "9d", "4c", "7h"];
// UTG ouvre, BB paie ; flop check-check ; turn : à toi (BB) de parler
const HU = [A(3, "Preflop", "Raise", 2.5), A(4, "Preflop", "Fold"), A(5, "Preflop", "Fold"), A(0, "Preflop", "Fold"), A(1, "Preflop", "Fold"),
  A(2, "Preflop", "Call", 1.5), A(2, "Flop", "Check"), A(3, "Flop", "Check")];
// UTG ouvre, CO et BTN paient, BB paie : 4 joueurs au flop
const MW = [A(3, "Preflop", "Raise", 2.5), A(4, "Preflop", "Fold"), A(5, "Preflop", "Call", 2.5), A(0, "Preflop", "Call", 2.5), A(1, "Preflop", "Fold"),
  A(2, "Preflop", "Call", 1.5), A(2, "Flop", "Check"), A(3, "Flop", "Check"), A(5, "Flop", "Check"), A(0, "Flop", "Check")];

describe("codes posés par le contexte de la page (S1)", () => {
  it("tête-à-tête à la turn, à toi : entrée du solveur, aucun code", () => {
    const c = postflopContext(pageInput(HU, TURN) as never)!;
    expect(c.endgame).not.toBeNull();
    expect(c.endgameSkip).toBeNull();
  });
  it("la page attend ta vraie range → ATTENTE_VRAIE_RANGE", () => {
    const c = postflopContext({ ...pageInput(HU, TURN), skipEndgame: true, skipReason: "ATTENTE_VRAIE_RANGE" } as never)!;
    expect([c.endgame, c.endgameSkip]).toEqual([null, "ATTENTE_VRAIE_RANGE"]);
  });
  it("4 joueurs à la turn → MULTIWAY", () => {
    const inp = pageInput(MW, TURN);
    const c = postflopContext({ ...inp, exploit: { ...inp.exploit, realOpponents: 3 } } as never)!;
    expect([c.endgame, c.multiway, c.endgameSkip]).toEqual([null, null, "MULTIWAY"]);
  });
  it("la page compte 2 adversaires, la main rejouée un seul → tête-à-tête : le solveur part (S6b, D58 ; avant : COMPTE_JOUEURS_DIVERGE)", () => {
    const inp = pageInput(HU, TURN);
    const c = postflopContext({ ...inp, exploit: { ...inp.exploit, realOpponents: 2 } } as never)!;
    expect(c.endgame).not.toBeNull();
    expect(c.endgameSkip).toBeNull();
  });
  it("un seul adversaire compté mais aucun identifié (aucune action adverse saisie) → PAS_D_ADVERSAIRE", () => {
    const inp = pageInput(HU, TURN);
    const c = postflopContext({ ...inp, actionHistory: inp.actionHistory.filter(a => a.seatIdx === 2) } as never)!;
    expect([c.endgame, c.endgameSkip]).toEqual([null, "PAS_D_ADVERSAIRE"]);
  });
  it("un autre joueur agit sur la street → AUTRES_JOUEURS_ACTIFS", () => {
    const inp = pageInput(HU, TURN);
    const c = postflopContext({ ...inp, actionHistory: [...inp.actionHistory, A(5, "Turn", "Check")] } as never)!;
    expect([c.endgame, c.endgameSkip]).toEqual([null, "AUTRES_JOUEURS_ACTIFS"]);
  });
  it("tapis effectif épuisé → TAPIS_OU_POT_NUL", () => {
    const inp = pageInput(HU, TURN);
    const c = postflopContext({ ...inp, effStack: 2.5 } as never)!;
    expect([c.endgame, c.endgameSkip]).toEqual([null, "TAPIS_OU_POT_NUL"]);
  });
});

describe("raison retenue par la page pour le solveur (S1)", () => {
  it.each<[string, Parameters<typeof solverSkipOf>[0], SkipCode | null]>([
    ["raison du contexte d'abord", { contextSkip: "MULTIWAY", requested: false, status: "idle", hasResult: false }, "MULTIWAY"],
    ["raison du calcul", { contextSkip: null, requested: true, status: "none", calcSkip: "RANGE_VIDE", hasResult: false }, "RANGE_VIDE"],
    ["demandé, pas encore démarré", { contextSkip: null, requested: true, status: "idle", hasResult: false }, "CALCUL_EN_COURS"],
    ["demandé, en calcul", { contextSkip: null, requested: true, status: "running", hasResult: false }, "CALCUL_EN_COURS"],
    ["résultat là : pas de raison", { contextSkip: null, requested: true, status: "done", hasResult: true }, null],
  ])("%s", (_n, o, expected) => expect(solverSkipOf(o)).toBe(expected));
});
