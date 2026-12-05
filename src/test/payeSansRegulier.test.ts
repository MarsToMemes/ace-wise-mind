import { describe, it, expect } from "vitest";
import { exploitPlan, type PlanInput } from "@/engines/exploitPlan";
import { inOpenerRange } from "@/engines/linear3bet";
import type { VillainLine } from "@/engines/exploitEngine";
import { withDefaults, type Counters } from "@/engines/playerStats";

// D77 : contre un récréatif qui ouvre large, une main dans le haut de sa range n'est plus couchée quand aucun régulier
// ne suit : on paie en position ou en BB (même critère que D76, aucun nouveau seuil).
const MANIAC = withDefaults({ hands: 100, vpipOpp: 100, vpip: 55, pfr: 40, limpOpp: 80, limp: 2, threeBetOpp: 30, threeBet: 6,
  cbetOpp: 20, cbet: 14, foldCbetOpp: 15, foldCbet: 4, wtsdOpp: 40, wtsd: 16, aggBets: 40, aggCalls: 12, postBets: 40, smallBets: 8 });
const FISH_21 = withDefaults({ hands: 100, vpipOpp: 100, vpip: 45, pfr: 22, limpOpp: 80, limp: 4, threeBetOpp: 30, threeBet: 2,
  cbetOpp: 20, cbet: 12, foldCbetOpp: 20, foldCbet: 6, wtsdOpp: 40, wtsd: 15, aggBets: 36, aggCalls: 12, postBets: 36, smallBets: 8 });
const FISH_18 = withDefaults({ hands: 60, vpipOpp: 60, vpip: 30, pfr: 11, limpOpp: 48, limp: 4, threeBetOpp: 18, threeBet: 1,
  cbetOpp: 12, cbet: 8, foldCbetOpp: 15, foldCbet: 4, wtsdOpp: 30, wtsd: 13, aggBets: 27, aggCalls: 9, postBets: 27, smallBets: 5 });

const line = (p: Partial<VillainLine> = {}): VillainLine => ({
  isPfr: true, limped: false, limpers: 0, checkedFlopAsPfr: false, bets: {}, cbetFlop: false, calledHeroCbet: false, preRaises: 1, openToBB: 3.5, ...p,
});
// V♥10♥, classé « faible » par le site avant le flop
const plan = (counters: Counters, p: Partial<PlanInput> = {}) => exploitPlan({
  street: "Preflop", heroStrength: "weak", heroInPosition: true, heroIsPfr: false, isBB: false, pot: 5, toCall: 3.5,
  line: line(), counters, hole: ["Jh", "Th"], regBehind: false, ...p,
});

describe("aucun régulier derrière : paie au lieu de te coucher", () => {
  it("au bouton, un fish en BB : PAYE (avant : COUCHE)", () => {
    const r = plan(MANIAC)!;
    expect(r.verb).toBe("PAYE");
    expect(r.why).toMatch(/personne ne peut te relancer/);
  });
  it("aucune fiche derrière (régulier inconnu) : PAYE", () => {
    expect(plan(MANIAC, { regBehind: undefined })!.verb).toBe("PAYE");
  });
  it("en BB : PAYE (défends ta BB)", () => {
    const r = plan(MANIAC, { heroInPosition: false, isBB: true })!;
    expect(r.verb).toBe("PAYE");
    expect(r.why).toMatch(/BB/);
  });
});

describe("ce qui ne change pas", () => {
  it("en SB : 3-BET depuis D78 (« 3-bet ou couche-toi », plus de COUCHE avec une main dans le haut de sa range)", () => {
    expect(plan(MANIAC, { heroInPosition: false })!.verb).toBe("3-BET");
  });
  it("ouvreur à 21 % : V-10 n'est pas dans le haut de sa range : COUCHE ; ouvreur à 18 % : COUCHE", () => {
    expect(plan(FISH_21)!.verb).toBe("COUCHE");
    expect(plan(FISH_18)!.verb).toBe("COUCHE");
  });
  it("un régulier derrière : toujours 3-BET 10,5 BB (D76)", () => {
    expect(plan(MANIAC, { regBehind: true })).toMatchObject({ verb: "3-BET", size: "10,5 BB" });
  });
  it("7-2 : COUCHE", () => {
    expect(plan(MANIAC, { hole: ["7c", "2d"] })!.verb).toBe("COUCHE");
  });
});

describe("le critère seul", () => {
  it("récréatif qui relance 20 % et plus, main dans les meilleures 0,75 × ses relances", () => {
    expect(inOpenerRange({ counters: MANIAC, hole: ["Jh", "Th"] })).toBe(true);
    expect(inOpenerRange({ counters: FISH_21, hole: ["Jh", "Th"] })).toBe(false);
    expect(inOpenerRange({ counters: FISH_21, hole: ["Kd", "Jc"] })).toBe(true);
    expect(inOpenerRange({ counters: FISH_18, hole: ["Kd", "Jc"] })).toBe(false);
    expect(inOpenerRange({ counters: MANIAC, hole: [] })).toBe(false);
  });
});
