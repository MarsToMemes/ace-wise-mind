import { describe, it, expect } from "vitest";
import { render } from "@testing-library/react";
import { DecisionVerdict } from "@/components/DecisionVerdict";
import { valueSizeAdvice, withSolverNote, type ValueSizeAdviceInput } from "@/lib/valueSizeAdvice";
import type { Combo } from "@/engines/rangeVsRange";

// D75, phase 2 : ligne « Taille de value » de la Décision synthétique (river, il a checké ou c'est à toi de parler,
// coup à deux, main moyenne, forte ou très forte). L'action du cadre de gauche ne change pas.
const R = (...hands: [string, string][]): Combo[] => hands.map(cards => ({ cards, w: 1 }));
const board = ["Qh", "Td", "6c", "3c", "Ks"];
const weak = R(["Th", "9h"], ["Ts", "9s"], ["Tc", "8c"], ["As", "3s"], ["5d", "3d"], ["Kc", "9c"], ["Kd", "Qd"], ["Jh", "8h"], ["9s", "8s"], ["7h", "5h"]);
const base: ValueSizeAdviceInput = { street: "River", heroStrength: "strong", opponents: 1, toCall: 0, hole: ["Qs", "6d"], board, villain: weak, pot: 10 };

describe("la ligne « Taille de value »", () => {
  it("donne la meilleure taille en % et en bb, le gain moyen, et ce qui paie", () => {
    const a = valueSizeAdvice(base)!;
    expect(a.tone).toBe("bon");
    expect(a.text).toMatch(/^Taille de value : 50 % \(5 bb\), gain moyen \+1,75 bb/);
    expect(a.text).toMatch(/il paie 55 % du temps et tu bats 82 % de ce qui paie/);
  });
  it("cite les autres tailles pour comparer, dont le pot", () => {
    expect(valueSizeAdvice(base)!.text).toMatch(/le pot \+0,75 bb/);
  });
  it("aucune mise ne gagne : check", () => {
    const a = valueSizeAdvice({ ...base, villain: R(["Jh", "8h"], ["9s", "8s"], ["7h", "5h"]) })!;
    expect(a.tone).toBe("neutre");
    expect(a.text).toMatch(/^Taille de value : check/);
  });
  it("main moyenne et main très forte aussi", () => {
    expect(valueSizeAdvice({ ...base, heroStrength: "medium" })).not.toBeNull();
    expect(valueSizeAdvice({ ...base, heroStrength: "nuts" })).not.toBeNull();
  });
  it.each<[string, Partial<ValueSizeAdviceInput>]>([
    ["à la turn", { street: "Turn", board: board.slice(0, 4) }],
    ["face à une mise", { toCall: 5 }],
    ["coup à trois", { opponents: 2 }],
    ["main faible", { heroStrength: "weak" }],
    ["tirage raté", { heroStrength: "draw" }],
    ["sans range adverse", { villain: null }],
    ["sans pot", { pot: 0 }],
  ])("%s : rien", (_, o) => {
    expect(valueSizeAdvice({ ...base, ...o })).toBeNull();
  });
});

describe("affichage", () => {
  const engine = { equityPct: 80, reqEquity: 0, suggestedAction: "Bet", texture: "Dry", heroRA: "", villainRA: "", category: "TwoPair",
    score: 0, adjScore: 0, drawType: "None", outs: 0, potOdds: 0, decisionReason: "", sizing: null } as never;
  const postflop = { action: "bet", verb: "MISE", label: "Miser", pct: 100, mix: [{ label: "Mise 50 %", pct: 100 }], role: "value",
    reasons: ["r"], plan: [], stats: { rangeEquity: 50, handEquity: 80, eqEdge: 0, nutEdge: 0, percentile: 90, spr: 3, required: null } } as never;
  it("la ligne s'affiche à la place prévue", () => {
    const r = render(<DecisionVerdict street="River" engine={engine} polar={null} pot={10} toCall={0} stack={90} postflop={postflop}
      blockers={valueSizeAdvice(base)} />);
    expect(r.getByTestId("blockers-line").textContent).toMatch(/^Taille de value : 50 %/);
  });
});

describe("quand le solveur a répondu : la ligne reste, avec la mention", () => {
  it("« Repère simple, le solveur prime » devant la taille de value", () => {
    const a = withSolverNote(valueSizeAdvice(base), true)!;
    expect(a.text).toMatch(/^Repère simple, le solveur prime : Taille de value : 50 %/);
  });
  it("sans solveur : pas de mention", () => {
    expect(withSolverNote(valueSizeAdvice(base), false)!.text).toMatch(/^Taille de value/);
  });
  it("les lignes des bloqueurs ne reçoivent pas la mention", () => {
    const blk = { tone: "bon" as const, text: "Bon bluff : …" };
    expect(withSolverNote(blk, true)!.text).toBe("Bon bluff : …");
    expect(withSolverNote(null, true)).toBeNull();
  });
});
