import { describe, it, expect } from "vitest";
import { exploitPlan, type PlanInput } from "@/engines/exploitPlan";
import { runExploits, type ExploitContext, type VillainLine } from "@/engines/exploitEngine";
import { withDefaults, type Counters } from "@/engines/playerStats";

// D78 : depuis la petite blinde, contre un récréatif qui ouvre large, « 3-bet ou couche-toi » : une main dans le haut de
// sa range est 3-bettée (5 fois son ouverture) au lieu d'être couchée ; aucun nouveau seuil (critère de D76 et D77).
const MANIAC = withDefaults({ hands: 100, vpipOpp: 100, vpip: 55, pfr: 40, limpOpp: 80, limp: 2, threeBetOpp: 30, threeBet: 6,
  cbetOpp: 20, cbet: 14, foldCbetOpp: 15, foldCbet: 4, wtsdOpp: 40, wtsd: 16, aggBets: 40, aggCalls: 12, postBets: 40, smallBets: 8 });
const FISH_21 = withDefaults({ hands: 100, vpipOpp: 100, vpip: 45, pfr: 22, limpOpp: 80, limp: 4, threeBetOpp: 30, threeBet: 2,
  cbetOpp: 20, cbet: 12, foldCbetOpp: 20, foldCbet: 6, wtsdOpp: 40, wtsd: 15, aggBets: 36, aggCalls: 12, postBets: 36, smallBets: 8 });
const FISH_18 = withDefaults({ hands: 60, vpipOpp: 60, vpip: 30, pfr: 11, limpOpp: 48, limp: 4, threeBetOpp: 18, threeBet: 1,
  cbetOpp: 12, cbet: 8, foldCbetOpp: 15, foldCbet: 4, wtsdOpp: 30, wtsd: 13, aggBets: 27, aggCalls: 9, postBets: 27, smallBets: 5 });

const line = (p: Partial<VillainLine> = {}): VillainLine => ({
  isPfr: true, limped: false, limpers: 0, checkedFlopAsPfr: false, bets: {}, cbetFlop: false, calledHeroCbet: false, preRaises: 1, openToBB: 3.5, ...p,
});
// toi en SB (hors de position, pas en BB), V♥10♥ classé « faible » par le site
const sb = (counters: Counters, p: Partial<PlanInput> = {}) => exploitPlan({
  street: "Preflop", heroStrength: "weak", heroInPosition: false, heroIsPfr: false, isBB: false, pot: 5, toCall: 3,
  line: line(), counters, hole: ["Jh", "Th"], regBehind: false, ...p,
});

describe("SB : 3-bet ou couche-toi", () => {
  it("maniac qui ouvre à 3,5 bb, V♥10♥ : 3-BET 17,5 BB (5 fois), avec la raison", () => {
    const r = sb(MANIAC)!;
    expect(r).toMatchObject({ verb: "3-BET", size: "17,5 BB" });
    expect(r.why).toMatch(/SB/);
    expect(r.why).toMatch(/couche-toi/);
  });
  it("aussi avec un régulier en BB", () => {
    expect(sb(MANIAC, { regBehind: true })!.verb).toBe("3-BET");
  });
  it("fish à 21 % de relances : R-V 3-bet, V-10 couché (hors du haut de sa range)", () => {
    expect(sb(FISH_21, { hole: ["Kd", "Jc"], heroStrength: "medium" })!.verb).toBe("3-BET");
    expect(sb(FISH_21)!.verb).toBe("COUCHE");
  });
  it("7-2, ou ouverture à 18 % : COUCHE", () => {
    expect(sb(MANIAC, { hole: ["7c", "2d"] })!.verb).toBe("COUCHE");
    expect(sb(FISH_18, { hole: ["Kd", "Jc"], heroStrength: "medium" })!.verb).toBe("COUCHE");
  });
  it("main forte : 3-bet value 5 fois (inchangé)", () => {
    expect(sb(FISH_18, { heroStrength: "strong", hole: ["Ah", "Kh"] })).toMatchObject({ verb: "3-BET", size: "17,5 BB" });
  });
});

describe("ailleurs, rien ne change", () => {
  it("en BB : PAYE (D77)", () => {
    expect(sb(MANIAC, { isBB: true })!.verb).toBe("PAYE");
  });
  it("au bouton avec un régulier derrière : 3-BET 10,5 BB (D76) ; sans régulier : PAYE (D77)", () => {
    expect(sb(MANIAC, { heroInPosition: true, regBehind: true })).toMatchObject({ verb: "3-BET", size: "10,5 BB" });
    expect(sb(MANIAC, { heroInPosition: true })!.verb).toBe("PAYE");
  });
});

describe("le conseil « Pourquoi » (exploitEngine)", () => {
  const ctx = (counters: Counters, p: Partial<ExploitContext> = {}): ExploitContext => ({
    street: "Preflop", board: [], heroIsPfr: false, heroInPosition: false, opponentsInHand: 1, heroStrength: "weak",
    checkedToHero: false, line: line(), villain: { name: "Vilain", counters }, hole: ["Jh", "Th"], regBehind: false, isBB: false, ...p,
  });
  const item = (c: ExploitContext) => runExploits(c).items.find(i => i.id === "VKT-3betValue");
  it("en SB : « 3-bet linéaire (5x) », 3-bet ou couche-toi", () => {
    const it_ = item(ctx(MANIAC))!;
    expect(it_.adjust.action).toBe("3-bet linéaire (5x)");
    expect(it_.advice).toMatch(/couche-toi/);
  });
  it("sans savoir si tu es en BB : l'ancien conseil", () => {
    expect(item(ctx(MANIAC, { isBB: undefined }))!.advice).toMatch(/pas de 3-bet en bluff/i);
  });
  it("en BB : pas de 3-bet linéaire", () => {
    expect(item(ctx(MANIAC, { isBB: true }))!.adjust.action).toBeUndefined();
  });
});
