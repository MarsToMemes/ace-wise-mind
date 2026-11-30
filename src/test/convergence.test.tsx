import { describe, it, expect } from "vitest";
import { render } from "@testing-library/react";
import { verdictOf } from "@/lib/verdict";
import { DecisionVerdict } from "@/components/DecisionVerdict";
import { TARGET_PCT } from "@/engines/endgame/solve";

// S4 — un résultat du solveur qui n'atteint pas la précision visée n'est jamais présenté comme final : il est marqué
// « non convergé » avec sa précision mesurée, et compte comme conseil indicatif.
const engine = { equityPct: 50, reqEquity: 30, suggestedAction: "Call", texture: "Dry", heroRA: "", villainRA: "", category: "Pair",
  score: 0, adjScore: 0, drawType: "None", outs: 0, potOdds: 0.3, decisionReason: "", sizing: null } as never;
const postflop = { action: "call", verb: "CALL", label: "Call 5 BB", pct: 100, mix: [{ label: "Call", pct: 100 }], role: "showdown",
  reasons: ["r"], plan: [], stats: { rangeEquity: 50, handEquity: 40, eqEdge: 0, nutEdge: 0, percentile: 60, spr: 3, required: 30 } } as never;
const res = (exploitPct: number) => ({ street: "Turn", actions: [{ kind: "call", to: 5, label: "Call 5 bb", freq: 1, ev: 1 }], range: [], exploitPct,
  iterations: 1000, ms: 30000, combos: [300, 300], heroInRange: true, tree: "turn : …" }) as never;
const show = (exploitPct: number, status = "done") => {
  const endgame = { status, progress: 1, result: res(exploitPct), note: null } as never;
  return { v: verdictOf({ street: "Turn", engine, polar: null, pot: 20, toCall: 5, stack: 80, postflop, endgame })!,
    line: render(<DecisionVerdict street="Turn" engine={engine} polar={null} pot={20} toCall={5} stack={80} postflop={postflop} endgame={endgame} />).getByTestId("decision-engine").textContent };
};

describe("résultat non convergé (S4)", () => {
  it(`précision visée ${TARGET_PCT} % atteinte → résultat final`, () => {
    const { v, line } = show(0.25);
    expect([v.engine, v.indicative, v.solverInfo?.converged]).toEqual(["Solveur CFR", false, true]);
    expect(line).not.toMatch(/non convergé/);
  });
  it("calcul fini sans atteindre la précision visée → « non convergé », précision affichée, conseil indicatif", () => {
    const { v, line } = show(0.9);
    expect([v.engine, v.indicative, v.solverInfo?.converged]).toEqual(["Solveur CFR", true, false]);
    expect(line).toMatch(/non convergé : précision 0,90 % du pot \(visée 0,3 %\)/);
  });
  it("premier résultat pendant le calcul → partiel et non convergé", () => {
    const { v, line } = show(0.9, "running");
    expect([v.solverInfo?.partial, v.indicative]).toEqual([true, true]);
    expect(line).toMatch(/premier résultat, calcul en cours/);
  });
});
