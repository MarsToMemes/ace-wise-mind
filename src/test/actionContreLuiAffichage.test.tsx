import { describe, it, expect } from "vitest";
import { render } from "@testing-library/react";
import { DecisionVerdict } from "@/components/DecisionVerdict";
import { NEUTRAL } from "@/engines/exploitEngine";

// D70 : l'encadré « Contre » affiche l'action contre lui en tête, et tous les conseils repliés dessous.
const engine = { equityPct: 50, reqEquity: 30, suggestedAction: "Call", texture: "Dry", heroRA: "", villainRA: "", category: "Pair",
  score: 0, adjScore: 0, drawType: "None", outs: 0, potOdds: 0.3, decisionReason: "", sizing: null } as never;
const postflop = { action: "check", verb: "CHECK", label: "Checker", pct: 100, mix: [{ label: "Check", pct: 100 }], role: "showdown",
  reasons: ["r"], plan: [], stats: { rangeEquity: 50, handEquity: 40, eqEdge: 0, nutEdge: 0, percentile: 60, spr: 3, required: 30 } } as never;
const items = Array.from({ length: 6 }, (_, i) => ({ id: `X${i}`, kind: "profile" as const, title: `Conseil ${i}`, advice: "a", why: "w", source: "s", weight: 1, adjust: {} }));
const show = (plan: unknown) => render(<DecisionVerdict street="Flop" engine={engine} polar={null} pot={10} toCall={0} stack={90} postflop={postflop}
  exploit={{ mode: true, items, adjust: NEUTRAL, villainId: "", villainOptions: [], plan: plan as never }} />);

describe("encadré « Contre » avec l'action contre lui", () => {
  it("affiche le verbe, la taille et la raison, puis les 6 conseils (plus de limite à 4)", () => {
    const r = show({ verb: "MISE", size: "70 % · 7 BB", why: "Value grosse : il paie avec trop de mains." });
    expect(r.getByTestId("exploit-plan").textContent).toContain("MISE 70 % · 7 BB");
    expect(r.getByText(/Pourquoi \(6 conseils\)/)).toBeTruthy();
    expect(r.getAllByText(/^Conseil \d$/).length).toBe(6);
  });
  it("contre un régulier : « Suis le cadre de gauche »", () => {
    expect(show({ verb: "GTO", why: "C'est un régulier." }).getByTestId("exploit-plan").textContent).toContain("Suis le cadre de gauche");
  });
  it("sans action calculée : pas de cadre d'action", () => {
    expect(show(null).queryByTestId("exploit-plan")).toBeNull();
  });
});
