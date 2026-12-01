import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { advisePostflop } from "@/engines/postflopAdvisor";
import { allInDefense, STRONG_SHARE } from "@/engines/allInDefense";
import { expandRange } from "@/engines/rangeVsRange";
import { parseRangeText } from "@/engines/myRanges";
import { CASH_RAKE } from "@/core/rake";
import { DecisionVerdict } from "@/components/DecisionVerdict";

// D48 — La défense minimale (D46) est un plancher : face à un tapis, on paie aussi une main qui reste rentable même
// contre le haut (20 %) de la range de départ de l'adversaire. Faille mesurée par l'analyse de B3 après D47 : avec ta
// vraie range, plus étroite et plus forte, le site se couchait avec des brelans, quintes et couleurs.
const R = (t: string, board: string[]) => expandRange(parseRangeText(t), board);
const flop = ["Ks", "9d", "4c"];
const WIDE = "22+,A2s+,K2s+,Q5s+,J7s+,T7s+,96s+,86s+,75s+,65s,54s,A2o+,K8o+,Q9o+,J9o+,T9o";
const STRONG = "KK,99,44,AA,AKs";                                              // une vraie range forte (après des mises)
const base = (over: Partial<Parameters<typeof advisePostflop>[0]>) => advisePostflop({
  street: "Flop", board: flop, hole: ["Kh", "7h"], heroRange: R(WIDE, flop), villainRange: R(WIDE, flop), villainStart: R(WIDE, flop),
  heroInPosition: true, heroIsPfr: true, potBB: 103, toCallBB: 97.5, heroStackBB: 97.5, opponents: 1,
  villainCheckedThisStreet: false, canRaise: false, rake: CASH_RAKE, ...over,
} as never);

describe("défense face à un tapis : la main très forte paie aussi (D48)", () => {
  it("T1 — brelan sous le haut de ta range (range forte), rentable contre le haut de sa range → payer", () => {
    const d = allInDefense(["4h", "4s"], R(STRONG, flop), flop, 103, 97.5, R(WIDE, flop));
    expect(STRONG_SHARE).toBe(0.3);   // 0,2 en D48, 0,3 depuis D63
    expect(d.inTop).toBe(false);
    expect(d.strong).toBe(true);
    expect(d.strongEquity!).toBeGreaterThan(d.price!);
    expect(d.call).toBe(true);
    const a = base({ hole: ["4h", "4s"], heroRange: R(STRONG, flop) });
    expect(a.action).toBe("call");
    expect(a.reasons[0]).toMatch(/plus fort/);
  });

  it("T2 — top pair moyenne sous le haut de ta range : pas rentable contre le haut de sa range → se coucher (inchangé)", () => {
    const a = base({});
    expect(a.defense?.inTop).toBe(false);
    expect(a.defense?.strong).toBe(false);
    expect(a.action).toBe("fold");
  });

  it("T3 — une main du haut de ta range paie toujours", () => {
    const a = base({ hole: ["9h", "9c"] });
    expect(a.defense?.inTop).toBe(true);
    expect(a.action).toBe("call");
  });

  it("T4 — garde-fou du solveur : il se couche avec une main très forte (hors du haut de ta range) → CALL", () => {
    const endgame = {
      status: "done", progress: 1, note: null, guard: null,
      result: { street: "River", actions: [{ kind: "fold", to: 0, label: "Fold", freq: 0.7, ev: 0 }, { kind: "call", to: 30, label: "Call 30", freq: 0.3, ev: 1 }], range: [], exploitPct: 0.2, iterations: 500, ms: 900, combos: [100, 100], heroInRange: true },
    } as never;
    const postflop = { action: "call", label: "Call 30 BB", verb: "CALL", allIn: true, pct: 100, mix: [], role: "showdown", reasons: [], plan: [], stats: { rangeEquity: 50, handEquity: 40, eqEdge: 0, nutEdge: 0, percentile: 70, spr: 0.5 },
      defense: { mdf: 0.5, percentile: 0.3, inTop: false, strong: true, strongEquity: 0.8, price: 0.33, call: true } } as never;
    render(<DecisionVerdict street="River" engine={{ equityPct: 40, reqEquity: 33, suggestedAction: "Call", texture: "Dry", sizing: null } as never} polar={null} pot={60} toCall={30} stack={30} solver={null} postflop={postflop} endgame={endgame} />);
    expect(screen.getByText("CALL")).toBeTruthy();
  });

  it("T5 — plancher : toute main payée par la défense minimale l'est encore ; sans range de départ adverse, rien ne change", () => {
    const hero = R(WIDE, flop);
    for (const c of hero.filter((_, i) => i % 7 === 0)) {
      const before = allInDefense(c.cards, hero, flop, 103, 97.5);
      const after = allInDefense(c.cards, hero, flop, 103, 97.5, R(WIDE, flop));
      expect(before.strong).toBeUndefined();
      expect(before.call).toBe(before.inTop);
      if (before.inTop) expect(after.call).toBe(true);
    }
  }, 60000);
});
