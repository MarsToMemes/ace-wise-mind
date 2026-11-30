import { describe, it, expect } from "vitest";
import { pickEndgameView } from "@/lib/endgamePick";
import { verdictOf } from "@/lib/verdict";

// S3a — le solveur ne attend plus ta vraie range : il part tout de suite avec la range des règles de ligne (résultat
// étiqueté « Approximation », avec l'écart écrit), puis le calcul avec ta vraie range le remplace dès qu'il a un résultat.
const engine = { equityPct: 50, reqEquity: 30, suggestedAction: "Call", texture: "Dry", heroRA: "", villainRA: "", category: "Pair",
  score: 0, adjScore: 0, drawType: "None", outs: 0, potOdds: 0.3, decisionReason: "", sizing: null } as never;
const postflop = { action: "call", verb: "CALL", label: "Call 5 BB", pct: 100, mix: [{ label: "Call", pct: 100 }], role: "showdown",
  reasons: ["r"], plan: [], stats: { rangeEquity: 50, handEquity: 40, eqEdge: 0, nutEdge: 0, percentile: 60, spr: 3, required: 30 } } as never;
const res = (exploitPct: number) => ({ street: "River", actions: [{ kind: "call", to: 5, label: "Call 5 bb", freq: 1, ev: 1 }], range: [], exploitPct,
  iterations: 300, ms: 900, combos: [100, 100], heroInRange: true, tree: "river : …" }) as never;
const view = (o: Record<string, unknown>) => ({ status: "idle", progress: 0, result: null, note: null, skip: null, ...o }) as never;

describe("départ immédiat du solveur (S3a)", () => {
  it("ta vraie range en calcul, résultat avec la range des règles de ligne → Approximation, écart écrit", () => {
    const v = pickEndgameView(view({ skip: "ATTENTE_VRAIE_RANGE" }), view({ status: "done", result: res(0.2) }));
    const d = verdictOf({ street: "River", engine, polar: null, pot: 20, toCall: 5, stack: 80, postflop, endgame: v })!;
    expect([d.engine, d.skip, d.indicative]).toEqual(["Approximation", "ATTENTE_VRAIE_RANGE", true]);
    expect(d.solverInfo?.exploitPct).toBe(0.2);
    expect(d.reasons[0]).toMatch(/range des règles de ligne/);
  });
  it("le calcul avec ta vraie range a un résultat → Solveur CFR (le premier est remplacé)", () => {
    const v = pickEndgameView(view({ status: "done", result: res(0.1) }), view({ status: "done", result: res(0.2) }));
    const d = verdictOf({ street: "River", engine, polar: null, pot: 20, toCall: 5, stack: 80, postflop, endgame: v })!;
    expect([d.engine, d.skip, d.solverInfo?.exploitPct]).toEqual(["Solveur CFR", null, 0.1]);
  });
  it("le calcul avec ta vraie range tourne encore → le premier résultat reste affiché (Approximation)", () => {
    const v = pickEndgameView(view({ status: "running" }), view({ status: "done", result: res(0.2) }));
    expect(verdictOf({ street: "River", engine, polar: null, pot: 20, toCall: 5, stack: 80, postflop, endgame: v })!.engine).toBe("Approximation");
  });
  it("aucun résultat nulle part → le conseiller, avec la raison du calcul principal", () => {
    const v = pickEndgameView(view({ skip: "ATTENTE_VRAIE_RANGE" }), view({ status: "running" }));
    const d = verdictOf({ street: "River", engine, polar: null, pot: 20, toCall: 5, stack: 80, postflop, endgame: v })!;
    expect([d.engine, d.skip]).toEqual(["Conseiller à règles", "ATTENTE_VRAIE_RANGE"]);
  });
});
