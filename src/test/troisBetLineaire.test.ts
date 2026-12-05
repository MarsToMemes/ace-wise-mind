import { describe, it, expect } from "vitest";
import { exploitPlan, type PlanInput } from "@/engines/exploitPlan";
import { runExploits, type ExploitContext, type VillainLine } from "@/engines/exploitEngine";
import { withDefaults, classify, estimate, type Counters } from "@/engines/playerStats";
import { linearThreeBet, threeBetMult, playersBehindPreflop, LINEAR_3BET } from "@/engines/linear3bet";
import type { PlayerAction } from "@/components/ActionMenu";

// D76 : contre un récréatif qui ouvre large, 3-bet aussi les mains moyennes jouables quand un régulier reste à parler
// (vidéo NL400 : V-10 assortis 3-bet à 3 fois une ouverture à 3,5 bb) ; jamais de 3-bet en bluff.
// Maniac : relance 36 % de ses mains (comme le récréatif de la vidéo, qui ouvre D-4 assortis)
const MANIAC = withDefaults({ hands: 100, vpipOpp: 100, vpip: 55, pfr: 40, limpOpp: 80, limp: 2, threeBetOpp: 30, threeBet: 6,
  cbetOpp: 20, cbet: 14, foldCbetOpp: 15, foldCbet: 4, wtsdOpp: 40, wtsd: 16, aggBets: 40, aggCalls: 12, postBets: 40, smallBets: 8 });
// fish agressif qui relance environ 21 % de ses mains
const FISH_21 = withDefaults({ hands: 100, vpipOpp: 100, vpip: 45, pfr: 22, limpOpp: 80, limp: 4, threeBetOpp: 30, threeBet: 2,
  cbetOpp: 20, cbet: 12, foldCbetOpp: 20, foldCbet: 6, wtsdOpp: 40, wtsd: 15, aggBets: 36, aggCalls: 12, postBets: 36, smallBets: 8 });
// fish agressif plus serré (relance environ 18 %)
const FISH_18 = withDefaults({ hands: 60, vpipOpp: 60, vpip: 30, pfr: 11, limpOpp: 48, limp: 4, threeBetOpp: 18, threeBet: 1,
  cbetOpp: 12, cbet: 8, foldCbetOpp: 15, foldCbet: 4, wtsdOpp: 30, wtsd: 13, aggBets: 27, aggCalls: 9, postBets: 27, smallBets: 5 });

const line = (p: Partial<VillainLine> = {}): VillainLine => ({
  isPfr: true, limped: false, limpers: 0, checkedFlopAsPfr: false, bets: {}, cbetFlop: false, calledHeroCbet: false, preRaises: 1, openToBB: 3.5, ...p,
});
const plan = (counters: Counters, p: Partial<PlanInput> = {}) => exploitPlan({
  street: "Preflop", heroStrength: "medium", heroInPosition: true, heroIsPfr: false, isBB: false, pot: 5, toCall: 3.5,
  line: line(), counters, hole: ["Jh", "Th"], regBehind: true, ...p,
});

describe("les profils d'exemple", () => {
  it("maniac à 36 % de relances, fish agressifs à 21 % et 18 %", () => {
    expect(classify(MANIAC).profile).toBe("Maniac");
    expect(estimate(MANIAC).pfr).toBeGreaterThan(0.35);
    expect(classify(FISH_21).profile).toBe("FishAgressif");
    expect(estimate(FISH_21).pfr).toBeGreaterThan(0.2);
    expect(estimate(FISH_18).pfr).toBeLessThan(0.2);
  });
});

describe("3-bet linéaire (le cas de la vidéo)", () => {
  it("il ouvre à 3,5 bb et relance 36 % de ses mains, tu as V♥10♥ en position, un régulier derrière : 3-BET 10,5 BB", () => {
    const r = plan(MANIAC)!;
    expect(r).toMatchObject({ verb: "3-BET", size: "10,5 BB" });
    expect(r.why).toMatch(/linéaire/);
  });
  it("aucun régulier derrière : PAYE, comme avant", () => {
    expect(plan(MANIAC, { regBehind: false })!.verb).toBe("PAYE");
  });
  it("hors de position : en SB, 3-bet (D78) ; en BB, paie", () => {
    // en SB, depuis D78 : « 3-bet ou couche-toi » (V-10 est dans le haut de sa range) → 3-BET
    expect(plan(MANIAC, { heroInPosition: false })!.verb).toBe("3-BET");
    expect(plan(MANIAC, { heroInPosition: false, isBB: true })!.verb).toBe("PAYE");
  });
  it("la main doit être dans le haut de sa range : à 21 % de relances, R-V passe, V-10 non", () => {
    expect(plan(FISH_21, { hole: ["Kd", "Jc"] })!.verb).toBe("3-BET");
    expect(plan(FISH_21)!.verb).toBe("PAYE");
  });
  it("il ouvre serré (18 %) : PAYE", () => {
    expect(plan(FISH_18, { hole: ["Kd", "Jc"] })!.verb).toBe("PAYE");
  });
  it("V-10 assortis classé « faible » par le site avant le flop : 3-bet quand même (c'est sa place dans sa range qui compte)", () => {
    expect(plan(MANIAC, { heroStrength: "weak" })).toMatchObject({ verb: "3-BET", size: "10,5 BB" });
  });
  it("main faible : toujours COUCHE, jamais de 3-bet en bluff", () => {
    expect(plan(MANIAC, { heroStrength: "weak", hole: ["7c", "2d"] })!.verb).toBe("COUCHE");
  });
});

describe("taille du 3-bet", () => {
  it("en position : 3 fois une ouverture de 3 bb et plus, 4 fois sinon ; hors de position : 5 fois", () => {
    expect(threeBetMult(true, 3.5)).toBe(3);
    expect(threeBetMult(true, 3)).toBe(3);
    expect(threeBetMult(true, 2.5)).toBe(4);
    expect(threeBetMult(false, 3.5)).toBe(5);
  });
  it("main forte en position contre une ouverture à 3,5 bb : 10,5 BB ; à 2,5 bb : 10 BB ; hors de position : 17,5 BB", () => {
    expect(plan(FISH_18, { heroStrength: "strong", hole: ["Ah", "Kh"] })).toMatchObject({ verb: "3-BET", size: "10,5 BB" });
    expect(plan(FISH_18, { heroStrength: "strong", hole: ["Ah", "Kh"], line: line({ openToBB: 2.5 }) })).toMatchObject({ size: "10 BB" });
    expect(plan(FISH_18, { heroStrength: "strong", hole: ["Ah", "Kh"], heroInPosition: false })).toMatchObject({ size: "17,5 BB" });
  });
});

describe("règle linéaire seule", () => {
  it("seuils : 20 % de relances au moins, main dans le haut de sa range (0,75 × ses relances)", () => {
    expect(LINEAR_3BET).toEqual({ minPfr: 0.2, rangeShare: 0.75, bigOpen: 3 });
    expect(linearThreeBet({ counters: MANIAC, hole: ["Jh", "Th"], heroInPosition: true, regBehind: true })).toBe(true);
    expect(linearThreeBet({ counters: MANIAC, hole: ["Jh", "Th"], heroInPosition: true, regBehind: undefined })).toBe(false);
  });
});

describe("le conseil « Pourquoi » (exploitEngine) dit la même chose", () => {
  const ctx = (counters: Counters, p: Partial<ExploitContext> = {}): ExploitContext => ({
    street: "Preflop", board: [], heroIsPfr: false, heroInPosition: true, opponentsInHand: 1, heroStrength: "medium",
    checkedToHero: false, line: line(), villain: { name: "Vilain", counters }, hole: ["Jh", "Th"], regBehind: true, ...p,
  });
  const item = (c: ExploitContext) => runExploits(c).items.find(i => i.id === "VKT-3betValue");
  it("3-bet linéaire (3x) avec la raison", () => {
    const it_ = item(ctx(MANIAC))!;
    expect(it_.adjust.action).toBe("3-bet linéaire (3x)");
    expect(it_.advice).toMatch(/régulier/);
  });
  it("V-10 assortis classé « faible » : 3-bet linéaire aussi", () => {
    expect(item(ctx(MANIAC, { heroStrength: "weak" }))!.adjust.action).toBe("3-bet linéaire (3x)");
  });
  it("sans régulier derrière : « pas de 3-bet en bluff », comme avant", () => {
    expect(item(ctx(MANIAC, { regBehind: false }))!.advice).toMatch(/pas de 3-bet en bluff/i);
  });
  it("main forte contre une ouverture à 3,5 bb en position : 3-bet value (3x)", () => {
    expect(item(ctx(FISH_18, { heroStrength: "strong", hole: ["Ah", "Kh"] }))!.adjust.action).toBe("3-bet value (3x)");
  });
});

describe("qui reste à parler avant le flop", () => {
  // table à 6 : 0 UTG, 1 MP, 2 CO, 3 BTN, 4 SB, 5 BB ; le récréatif ouvre au CO, tu es au BTN
  const labels = ["UTG", "MP", "CO", "BTN", "SB", "BB"];
  const A = (seatIdx: number, type: PlayerAction["type"], amountBB = 0): PlayerAction => ({ seatIdx, street: "Preflop", type, amountBB });
  it("au bouton après une ouverture du CO : SB et BB", () => {
    expect(playersBehindPreflop({ labels, userIdx: 3, actions: [A(0, "Fold"), A(1, "Fold"), A(2, "Raise", 3.5)] })).toEqual([4, 5]);
  });
  it("un joueur couché ou absent ne compte pas", () => {
    expect(playersBehindPreflop({ labels, userIdx: 3, actions: [A(2, "Raise", 3.5)], folded: [false, false, false, false, true, false] })).toEqual([5]);
    expect(playersBehindPreflop({ labels: ["UTG", "MP", "CO", "BTN", "", "BB"], userIdx: 3, actions: [] })).toEqual([5]);
  });
  it("au CO après une ouverture d'UTG : BTN, SB, BB", () => {
    expect(playersBehindPreflop({ labels, userIdx: 2, actions: [A(0, "Raise", 3), A(1, "Fold")] })).toEqual([3, 4, 5]);
  });
});
