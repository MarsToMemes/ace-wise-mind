import { describe, it, expect } from "vitest";
import { render } from "@testing-library/react";
import { DecisionVerdict } from "@/components/DecisionVerdict";
import { blockerAdvice, type BlockerAdviceInput } from "@/lib/blockerAdvice";
import type { Combo } from "@/engines/rangeVsRange";

// D73, phase 2 : la ligne « Bloqueurs » de la Décision synthétique (turn et river, coup à deux, main faible ou tirage
// raté, personne n'a misé avant toi). L'action du cadre de gauche ne change pas.
const R = (...hands: [string, string][]): Combo[] => hands.map(cards => ({ cards, w: 1 }));
const board = ["Kh", "9h", "4h", "2c", "7d"];
const villain = R(["Ah", "Qh"], ["Ah", "Jh"], ["Ah", "Th"], ["Qh", "Jh"], ["Jh", "Th"], ["Ks", "Qs"], ["Kd", "Qd"], ["Kc", "Jc"],
  ["Qs", "Js"], ["Js", "Ts"], ["8s", "6s"]);
const base: BlockerAdviceInput = { street: "River", heroStrength: "weak", opponents: 1, toCall: 0, hole: ["Ah", "3s"], board, villain, betPct: 50 };

describe("quand la ligne apparaît", () => {
  it("river, main faible, coup à deux, personne n'a misé : bon bluff, avec les chiffres et l'exemple", () => {
    const a = blockerAdvice(base)!;
    expect(a.tone).toBe("bon");
    expect(a.text).toMatch(/^Bon bluff/);
    expect(a.text).toMatch(/38 % de ses mains qui paient/);
    expect(a.text).toMatch(/3 couleurs sur 5/);
    expect(a.text).toMatch(/Il paie 63 % au lieu de 73 %/);
  });
  it("tirage raté : la ligne apparaît aussi", () => {
    expect(blockerAdvice({ ...base, heroStrength: "draw" })).not.toBeNull();
  });
  it("mauvais bluff : on dit quelles mains qui se couchent tu lui retires", () => {
    const b = ["Kh", "Qd", "7c", "2s", "3h"];
    const v = R(["Jc", "Ts"], ["Js", "Tc"], ["Jd", "Tc"], ["Jc", "Td"], ["Jh", "Th"], ["Js", "Ts"], ["Ks", "Js"], ["Kd", "Jd"], ["7s", "7d"], ["Qs", "Qh"]);
    const a = blockerAdvice({ ...base, hole: ["Jc", "Tc"], board: b, villain: v })!;
    expect(a.tone).toBe("mauvais");
    expect(a.text).toMatch(/^Mauvais bluff.*4 tirages ratés sur 6/);
  });
  it("contre un payeur : pas de bluff, bloqueurs ou pas", () => {
    const a = blockerAdvice({ ...base, villainCallsTooMuch: true })!;
    expect(a.tone).toBe("payeur");
    expect(a.text).toMatch(/pas de bluff/i);
  });
});

describe("quand elle n'apparaît pas", () => {
  it.each<[string, Partial<BlockerAdviceInput>]>([
    ["au flop", { street: "Flop", board: board.slice(0, 3) }],
    ["main moyenne", { heroStrength: "medium" }],
    ["main forte", { heroStrength: "strong" }],
    ["face à une mise", { toCall: 5 }],
    ["coup à trois", { opponents: 2 }],
    ["sans range adverse", { villain: null }],
  ])("%s : rien", (_, o) => {
    expect(blockerAdvice({ ...base, ...o })).toBeNull();
  });
});

describe("affichage dans la Décision synthétique", () => {
  const engine = { equityPct: 50, reqEquity: 30, suggestedAction: "Check", texture: "Dry", heroRA: "", villainRA: "", category: "High",
    score: 0, adjScore: 0, drawType: "None", outs: 0, potOdds: 0.3, decisionReason: "", sizing: null } as never;
  const postflop = { action: "check", verb: "CHECK", label: "Checker", pct: 100, mix: [{ label: "Check", pct: 100 }], role: "showdown",
    reasons: ["r"], plan: [], stats: { rangeEquity: 50, handEquity: 10, eqEdge: 0, nutEdge: 0, percentile: 10, spr: 3, required: 30 } } as never;
  const show = (blockers: unknown) => render(<DecisionVerdict street="River" engine={engine} polar={null} pot={10} toCall={0} stack={90}
    postflop={postflop} blockers={blockers as never} />);

  it("la ligne s'affiche quand elle est donnée", () => {
    const r = show(blockerAdvice(base));
    expect(r.getByTestId("blockers-line").textContent).toMatch(/Bon bluff/);
  });
  it("sinon, rien", () => {
    expect(show(null).queryByTestId("blockers-line")).toBeNull();
  });
});
