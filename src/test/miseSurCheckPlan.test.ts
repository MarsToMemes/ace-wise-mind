import { describe, it, expect } from "vitest";
import { exploitPlan, type PlanInput } from "@/engines/exploitPlan";
import type { VillainLine } from "@/engines/exploitEngine";
import { withDefaults, secondaryTags, type Counters } from "@/engines/playerStats";

// D80, phase 2 : contre un joueur tagué « Mise quand on checke », main forte hors de position, turn ou river :
// « CHECK, pour le laisser miser, puis relance » au lieu de miser.
const BASE = { hands: 80, vpipOpp: 80, vpip: 36, pfr: 15, limpOpp: 60, limp: 4, threeBetOpp: 20, threeBet: 2,
  cbetOpp: 16, cbet: 11, foldCbetOpp: 20, foldCbet: 6, wtsdOpp: 40, wtsd: 16, aggBets: 36, aggCalls: 12, postBets: 36, smallBets: 6 };
const TAGUE = withDefaults({ ...BASE, stabOpp: 10, stab: 7 });
const NON_TAGUE = withDefaults({ ...BASE, stabOpp: 10, stab: 3 });

const line = (p: Partial<VillainLine> = {}): VillainLine => ({
  isPfr: false, limped: false, limpers: 0, checkedFlopAsPfr: false, bets: {}, cbetFlop: false, calledHeroCbet: true, ...p,
});
const plan = (c: Counters, p: Partial<PlanInput> = {}) => exploitPlan({
  street: "Turn", heroStrength: "strong", heroInPosition: false, heroIsPfr: true, isBB: false, pot: 10, toCall: 0, stackLeft: 300,
  line: line(), counters: c, ...p,
});

describe("les fiches d'exemple", () => {
  it("7 sur 10 : tagué ; 3 sur 10 : non", () => {
    expect(secondaryTags(TAGUE).map(t => t.id)).toContain("miseSurCheck");
    expect(secondaryTags(NON_TAGUE).map(t => t.id)).not.toContain("miseSurCheck");
  });
});

describe("check pour le laisser miser", () => {
  it("turn, main forte, hors de position : CHECK, avec la raison", () => {
    const r = plan(TAGUE)!;
    expect(r.verb).toBe("CHECK");
    expect(r.why).toMatch(/laisser miser/);
    expect(r.why).toMatch(/relance/);
  });
  it("river aussi, même quand la taille calculée est fournie ; main très forte aussi", () => {
    expect(plan(TAGUE, { street: "River", riverValuePct: 75 })!.verb).toBe("CHECK");
    expect(plan(TAGUE, { heroStrength: "nuts" })!.verb).toBe("CHECK");
  });
});

describe("ce qui ne change pas", () => {
  it("au flop : on mise en value (comme dans la vidéo)", () => {
    expect(plan(TAGUE, { street: "Flop" })!.verb).toBe("MISE");
  });
  it("en position (il a déjà checké) : on mise", () => {
    expect(plan(TAGUE, { heroInPosition: true })!.verb).toBe("MISE");
  });
  it("joueur non tagué : on mise", () => {
    expect(plan(NON_TAGUE)!.verb).toBe("MISE");
  });
  it("main moyenne : pas de check d'induction (règles de value inchangées)", () => {
    expect(plan(TAGUE, { heroStrength: "medium" })!.verb).toBe("MISE");
  });
});
