import { describe, it, expect } from "vitest";
import { exploitPlan, type PlanInput } from "@/engines/exploitPlan";
import { deriveLine, type VillainLine } from "@/engines/exploitEngine";
import { withDefaults, type Counters } from "@/engines/playerStats";
import type { PlayerAction } from "@/components/ActionMenu";

// D70 : « Action contre lui » — une action et une taille en bb, selon la situation et le profil.
const STATION = withDefaults({ hands: 60, vpipOpp: 60, vpip: 27, pfr: 4, limpOpp: 48, limp: 5, threeBetOpp: 18, threeBet: 0,
  cbetOpp: 8, cbet: 2, foldCbetOpp: 14, foldCbet: 3, wtsdOpp: 27, wtsd: 12, aggBets: 3, aggCalls: 19, postBets: 3, smallBets: 1 });
const FISH_AGRO = withDefaults({ hands: 60, vpipOpp: 60, vpip: 30, pfr: 11, limpOpp: 48, limp: 4, threeBetOpp: 18, threeBet: 1,
  cbetOpp: 12, cbet: 8, foldCbetOpp: 15, foldCbet: 4, wtsdOpp: 30, wtsd: 13, aggBets: 27, aggCalls: 9, postBets: 27, smallBets: 5 });
const REG = withDefaults({ hands: 60, vpipOpp: 60, vpip: 14, pfr: 11, limpOpp: 48, limp: 0, threeBetOpp: 18, threeBet: 2,
  cbetOpp: 10, cbet: 6, foldCbetOpp: 6, foldCbet: 3, wtsdOpp: 14, wtsd: 4, aggBets: 10, aggCalls: 5, postBets: 10, smallBets: 3 });
const with_ = (c: Counters, o: Partial<Counters>) => withDefaults({ ...c, ...o });

const line = (p: Partial<VillainLine> = {}): VillainLine => ({
  isPfr: false, limped: false, limpers: 0, checkedFlopAsPfr: false, bets: {}, cbetFlop: false, calledHeroCbet: false, ...p,
});
const inp = (counters: Counters, p: Partial<PlanInput> = {}): PlanInput => ({
  street: "Flop", heroStrength: "strong", heroInPosition: true, heroIsPfr: true, isBB: false,
  pot: 10, toCall: 0, stackLeft: 90, line: line(), counters, ...p,
});
const plan = (c: Counters, p: Partial<PlanInput> = {}) => exploitPlan(inp(c, p));

describe("préflop contre un fish", () => {
  const opened = (p: Partial<PlanInput> = {}) => ({ street: "Preflop" as const, heroIsPfr: false, pot: 4, toCall: 2.5, line: line({ isPfr: true, preRaises: 1, openToBB: 2.5 }), ...p });
  it("il ouvre à 2,5, main forte : 3-bet à 10 BB en position (4x), 12,5 BB hors de position (5x)", () => {
    expect(plan(STATION, opened())).toMatchObject({ verb: "3-BET", size: "10 BB" });
    expect(plan(STATION, opened({ heroInPosition: false }))).toMatchObject({ verb: "3-BET", size: "12,5 BB" });
  });
  it("main moyenne : paie en position ou en BB, couche-toi hors de position", () => {
    expect(plan(FISH_AGRO, opened({ heroStrength: "medium" }))!.verb).toBe("PAYE");
    expect(plan(FISH_AGRO, opened({ heroStrength: "medium", heroInPosition: false, isBB: true }))!.verb).toBe("PAYE");
    expect(plan(FISH_AGRO, opened({ heroStrength: "medium", heroInPosition: false }))!.verb).toBe("COUCHE");
  });
  it("il limpe : iso-raise à 6 BB (+1 par limpeur en plus) ; main faible : couche-toi", () => {
    const limp = { street: "Preflop" as const, heroIsPfr: false, pot: 2.5, toCall: 1, line: line({ limped: true, limpers: 1 }) };
    expect(plan(STATION, { ...limp, heroStrength: "medium" })).toMatchObject({ verb: "ISO-RAISE", size: "6 BB" });
    expect(plan(STATION, { ...limp, line: line({ limped: true, limpers: 2 }) })).toMatchObject({ size: "7 BB" });
    expect(plan(STATION, { ...limp, heroStrength: "weak" })!.verb).toBe("COUCHE");
  });
});

describe("c'est à toi de miser", () => {
  it("main forte contre un fish : mise 70 % (7 BB sur un pot de 10)", () => {
    expect(plan(FISH_AGRO, { stackLeft: 300 })).toMatchObject({ verb: "MISE", size: "70 % · 7 BB" });
  });
  it("main forte contre un payeur, tapis atteignable : mise le pot", () => {
    expect(plan(STATION, { stackLeft: 100 })).toMatchObject({ verb: "MISE", size: "le pot · 10 BB" });
    expect(plan(STATION, { stackLeft: 200 })).toMatchObject({ size: "70 % · 7 BB" });
  });
  it("main moyenne contre une Station (un payeur) : 66 %, et 50 % à la river sans calcul (D79 ; 33 % et 25 % avant)", () => {
    expect(plan(STATION, { heroStrength: "medium" })).toMatchObject({ verb: "MISE", size: "66 % · 6,6 BB" });
    expect(plan(STATION, { heroStrength: "medium", street: "River" })).toMatchObject({ size: "50 % · 5 BB" });
  });
  it("rien : check, pas de bluff ; contre un « Lâche sous pression » : bluff 50 %", () => {
    expect(plan(STATION, { heroStrength: "weak" })!.verb).toBe("CHECK");
    expect(plan(with_(FISH_AGRO, { bigBetFaced: 8, foldVsBig: 6 }), { heroStrength: "weak" })).toMatchObject({ verb: "MISE", size: "50 % · 5 BB" });
  });
});

describe("il mise dans toi", () => {
  const facing = (pct: number, p: Partial<PlanInput> = {}) => ({ toCall: (pct / 100) * 10, line: line({ bets: { Flop: [pct] } }), ...p });
  it("fish agressif, main moyenne : paie (laisse-le miser)", () => {
    expect(plan(FISH_AGRO, facing(75, { heroStrength: "medium" }))!.verb).toBe("PAYE");
  });
  it("fish passif qui mise gros (75 %) : couche ta main moyenne et ton overpair", () => {
    expect(plan(STATION, facing(75, { heroStrength: "medium" }))!.verb).toBe("COUCHE");
    expect(plan(STATION, facing(75, { heroStrength: "strong" }))!.verb).toBe("COUCHE");
  });
  it("fish passif qui mise petit (33 %), main moyenne : paie", () => {
    expect(plan(STATION, facing(33, { heroStrength: "medium" }))!.verb).toBe("PAYE");
  });
  it("main très forte : paie au flop, relance 3x au turn ou à la river", () => {
    expect(plan(FISH_AGRO, facing(50, { heroStrength: "nuts" }))!.verb).toBe("PAYE");
    expect(plan(FISH_AGRO, { heroStrength: "nuts", street: "River", toCall: 5, line: line({ bets: { River: [50] } }) })).toMatchObject({ verb: "RELANCE", size: "15 BB" });
  });
  it("donkeur au flop (tu as relancé préflop), main forte : relance 3x son donk", () => {
    const c = with_(STATION, { donkOpp: 10, donk: 4 });
    expect(plan(c, facing(50, { heroStrength: "strong" }))).toMatchObject({ verb: "RELANCE", size: "15 BB" });
  });
  it("main faible : couche-toi", () => {
    expect(plan(FISH_AGRO, facing(50, { heroStrength: "weak" }))!.verb).toBe("COUCHE");
  });
});

describe("pas d'action inventée", () => {
  it("contre un régulier : suis le cadre de gauche", () => {
    expect(plan(REG)).toMatchObject({ verb: "GTO" });
  });
  it("moins de 15 mains (profil inconnu) : rien", () => {
    expect(plan(withDefaults({ ...STATION, hands: 10 }))).toBeNull();
  });
  it("préflop sans ouverture ni limp de sa part : rien", () => {
    expect(plan(STATION, { street: "Preflop", heroIsPfr: false, toCall: 1, pot: 1.5 })).toBeNull();
  });
  it("deriveLine garde le montant de son ouverture", () => {
    const A = (seatIdx: number, type: PlayerAction["type"], amountBB = 0): PlayerAction => ({ seatIdx, street: "Preflop", type, amountBB });
    expect(deriveLine([A(0, "Raise", 3), A(1, "Fold")], 0, 2).line.openToBB).toBe(3);
  });
});
