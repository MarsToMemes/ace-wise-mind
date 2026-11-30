import { describe, it, expect, beforeEach } from "vitest";
import { render } from "@testing-library/react";
import { DecisionVerdict } from "@/components/DecisionVerdict";
import { recordDecision, loadDecisionLog, decisionLogJson, DECISION_LOG_KEY } from "@/lib/decisionLog";

// S1 — le moteur et sa raison sont affichés avec la décision ; le journal garde le dernier état de chaque décision.
const engine = { equityPct: 50, reqEquity: 30, suggestedAction: "Call", texture: "Dry", heroRA: "", villainRA: "", category: "Pair",
  score: 0, adjScore: 0, drawType: "None", outs: 0, potOdds: 0.3, decisionReason: "", sizing: null } as never;
const postflop = { action: "call", verb: "CALL", label: "Call 5 BB", pct: 100, mix: [{ label: "Call", pct: 100 }], role: "showdown",
  reasons: ["r"], plan: [], stats: { rangeEquity: 50, handEquity: 40, eqEdge: 0, nutEdge: 0, percentile: 60, spr: 3, required: 30 } } as never;
const result = { street: "River", actions: [{ kind: "call", to: 5, label: "Call 5 bb", freq: 0.8, ev: 1 }], range: [], exploitPct: 0.21,
  iterations: 450, ms: 1200, combos: [100, 100], heroInRange: true, tree: "river : mises 33, 75, 125 % du pot + tapis" } as never;
const show = (endgame: unknown) => render(<DecisionVerdict street="River" engine={engine} polar={null} pot={20} toCall={5} stack={80}
  postflop={postflop} endgame={endgame as never} />).getByTestId("decision-engine");

describe("affichage du moteur (S1)", () => {
  it("solveur : arbre, itérations, exploitabilité et temps", () => {
    const el = show({ status: "done", progress: 1, result, note: null });
    expect(el.dataset.engine).toBe("Solveur CFR");
    expect(el.textContent).toBe("Moteur : Solveur CFR · arbre : river : mises 33, 75, 125 % du pot + tapis · 450 itérations · exploitabilité 0,21 % du pot · 1,2 s");
  });
  it("conseiller à règles : conseil indicatif et code de non-déclenchement", () => {
    const el = show({ status: "idle", progress: 0, result: null, note: null, skip: "MULTIWAY" });
    expect([el.dataset.engine, el.dataset.skip]).toEqual(["Conseiller à règles", "MULTIWAY"]);
    expect(el.textContent).toBe("Moteur : Conseiller à règles · conseil indicatif · solveur CFR non utilisé : 3 joueurs ou plus, pas de solveur pour ce spot (MULTIWAY)");
  });
});

describe("journal des décisions (S1)", () => {
  beforeEach(() => localStorage.removeItem(DECISION_LOG_KEY));
  it("une décision garde son dernier état (calcul en cours, puis solveur) ; l'export compte par moteur et par code", () => {
    const base = { key: "main-1|turn", at: 1, street: "Turn", verb: "CALL", sizeLine: "Call 5 BB" };
    recordDecision({ ...base, engine: "Conseiller à règles", skip: "CALCUL_EN_COURS" });
    recordDecision({ ...base, at: 2, engine: "Solveur CFR", skip: null, solver: { iterations: 300, exploitPct: 0.4, ms: 9000, partial: false } });
    recordDecision({ key: "main-1|flop", at: 3, street: "Flop", verb: "CHECK", sizeLine: "Checker", engine: "Conseiller à règles", skip: "FLOP_NON_COUVERT" });
    const log = loadDecisionLog();
    expect(log.map(e => [e.key, e.engine])).toEqual([["main-1|flop", "Conseiller à règles"], ["main-1|turn", "Solveur CFR"]]);
    // ce qui était affiché avant le résultat final reste dans l'historique de la décision
    expect(log[1].history).toEqual([{ ms: 0, engine: "Conseiller à règles", skip: "CALCUL_EN_COURS" }, { ms: 1, engine: "Solveur CFR", skip: null }]);
    const j = JSON.parse(decisionLogJson());
    expect(j.decisions).toBe(2);
    expect(j.byEngine).toEqual({ "Conseiller à règles": 1, "Solveur CFR": 1 });
    expect(j.bySkip).toEqual({ FLOP_NON_COUVERT: 1, "—": 1 });
  });
});
