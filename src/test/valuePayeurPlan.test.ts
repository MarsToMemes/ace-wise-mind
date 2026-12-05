import { describe, it, expect } from "vitest";
import { exploitPlan, type PlanInput } from "@/engines/exploitPlan";
import type { VillainLine } from "@/engines/exploitEngine";
import { withDefaults, type Counters } from "@/engines/playerStats";

// D79, phase 2 : « Action contre lui » mise plus gros avec une main moyenne contre un payeur : 66 % au flop et à la
// turn ; à la river, la taille calculée contre sa range (ou 50 % sans calcul, check si aucune mise ne rapporte).
const STATION = withDefaults({ hands: 60, vpipOpp: 60, vpip: 27, pfr: 4, limpOpp: 48, limp: 5, threeBetOpp: 18, threeBet: 0,
  cbetOpp: 8, cbet: 2, foldCbetOpp: 14, foldCbet: 3, wtsdOpp: 27, wtsd: 12, aggBets: 3, aggCalls: 19, postBets: 3, smallBets: 1 });
// fish agressif qui n'est pas un payeur (abattage bas, se couche souvent face aux grosses mises)
const FISH_NON_PAYEUR = withDefaults({ hands: 80, vpipOpp: 80, vpip: 36, pfr: 15, limpOpp: 60, limp: 4, threeBetOpp: 20, threeBet: 2,
  cbetOpp: 16, cbet: 11, foldCbetOpp: 20, foldCbet: 11, wtsdOpp: 40, wtsd: 13, aggBets: 36, aggCalls: 12, postBets: 36, smallBets: 6,
  bigBetFaced: 8, foldVsBig: 3 });

const line = (p: Partial<VillainLine> = {}): VillainLine => ({
  isPfr: false, limped: false, limpers: 0, checkedFlopAsPfr: false, bets: {}, cbetFlop: false, calledHeroCbet: false, ...p,
});
const plan = (c: Counters, p: Partial<PlanInput> = {}) => exploitPlan({
  street: "Turn", heroStrength: "medium", heroInPosition: true, heroIsPfr: true, isBB: false, pot: 10, toCall: 0, stackLeft: 90,
  line: line(), counters: c, ...p,
});

describe("main moyenne contre un payeur", () => {
  it("flop et turn : 66 % (6,6 BB sur un pot de 10)", () => {
    expect(plan(STATION)).toMatchObject({ verb: "MISE", size: "66 % · 6,6 BB" });
    expect(plan(STATION, { street: "Flop" })).toMatchObject({ size: "66 % · 6,6 BB" });
    expect(plan(STATION)!.why).toMatch(/paie/);
  });
  it("river : la taille calculée contre sa range (75 %)", () => {
    expect(plan(STATION, { street: "River", riverValuePct: 75 })).toMatchObject({ verb: "MISE", size: "75 % · 7,5 BB" });
  });
  it("river sans calcul : 50 %", () => {
    expect(plan(STATION, { street: "River" })).toMatchObject({ size: "50 % · 5 BB" });
  });
  it("river, le calcul dit qu'aucune mise ne rapporte : CHECK", () => {
    expect(plan(STATION, { street: "River", riverValuePct: null })!.verb).toBe("CHECK");
  });
});

describe("rien ne change ailleurs", () => {
  it("fish qui n'est pas payeur : 33 % puis 25 % à la river", () => {
    expect(plan(FISH_NON_PAYEUR)).toMatchObject({ size: "33 % · 3,3 BB" });
    expect(plan(FISH_NON_PAYEUR, { street: "River", riverValuePct: 75 })).toMatchObject({ size: "25 % · 2,5 BB" });
  });
  it("main forte contre un payeur : 70 %, ou le pot quand le tapis le permet", () => {
    expect(plan(STATION, { heroStrength: "strong", stackLeft: 300 })).toMatchObject({ size: "70 % · 7 BB" });
    expect(plan(STATION, { heroStrength: "strong", stackLeft: 30 })).toMatchObject({ size: "le pot · 10 BB" });
  });
});

describe("main forte à la river : la taille calculée contre sa range (extension demandée par Remi)", () => {
  it("contre un payeur : 50 % si le calcul trouve 50 %", () => {
    expect(plan(STATION, { street: "River", heroStrength: "strong", stackLeft: 300, riverValuePct: 50 })).toMatchObject({ verb: "MISE", size: "50 % · 5 BB" });
  });
  it("contre un fish qui n'est pas payeur aussi (75 %), et avec une main très forte", () => {
    expect(plan(FISH_NON_PAYEUR, { street: "River", heroStrength: "strong", stackLeft: 300, riverValuePct: 75 })).toMatchObject({ size: "75 % · 7,5 BB" });
    expect(plan(STATION, { street: "River", heroStrength: "nuts", stackLeft: 300, riverValuePct: 100 })).toMatchObject({ size: "100 % · 10 BB" });
  });
  it("le calcul dit qu'aucune mise ne rapporte : CHECK", () => {
    expect(plan(STATION, { street: "River", heroStrength: "strong", riverValuePct: null })!.verb).toBe("CHECK");
  });
  it("sans calcul : 70 % ou « pot, pot, tapis », comme avant ; au flop et à la turn, inchangé", () => {
    expect(plan(STATION, { street: "River", heroStrength: "strong", stackLeft: 300 })).toMatchObject({ size: "70 % · 7 BB" });
    expect(plan(STATION, { street: "River", heroStrength: "strong", stackLeft: 8 })).toMatchObject({ size: "le pot · 10 BB" });
    expect(plan(STATION, { heroStrength: "strong", stackLeft: 300, riverValuePct: 50 })).toMatchObject({ size: "70 % · 7 BB" });
  });
});
