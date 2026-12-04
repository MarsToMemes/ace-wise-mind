import { describe, it, expect } from "vitest";
import { runExploits, deriveLine, type ExploitContext, type VillainLine } from "@/engines/exploitEngine";
import { withDefaults, type Counters } from "@/engines/playerStats";
import type { PlayerAction } from "@/components/ActionMenu";

// D69 : trois conseils de la vidéo Kill Tilt contre les fish (3-bet en value, « pot, pot, tapis », petite value river).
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
const ctx = (counters: Counters, p: Partial<ExploitContext> = {}): ExploitContext => ({
  street: "Flop", board: ["Kd", "8s", "3c"], heroIsPfr: true, heroInPosition: true, opponentsInHand: 1,
  heroStrength: "strong", checkedToHero: true, line: line(), villain: { name: "Vilain", counters }, ...p,
});
const item = (c: ExploitContext, id: string) => runExploits(c).items.find(i => i.id === id);

describe("3-bet en value seulement contre l'ouverture d'un fish", () => {
  const pre = (counters: Counters, p: Partial<ExploitContext> = {}) =>
    ctx(counters, { street: "Preflop", board: [], heroIsPfr: false, checkedToHero: false, line: line({ isPfr: true, preRaises: 1 }), ...p });

  it("main forte en position → 3-bet value 4x ; hors de position → 5x", () => {
    expect(item(pre(STATION), "VKT-3betValue")!.adjust.action).toBe("3-bet value (4x)");
    expect(item(pre(STATION, { heroInPosition: false }), "VKT-3betValue")!.adjust.action).toBe("3-bet value (5x)");
  });
  it("main moyenne → pas de 3-bet en bluff (paie ou couche-toi), sans action imposée", () => {
    const it_ = item(pre(FISH_AGRO, { heroStrength: "medium" }), "VKT-3betValue")!;
    expect(it_.advice).toMatch(/pas de 3-bet en bluff/i);
    expect(it_.adjust.action).toBeUndefined();
  });
  it("pas contre un reg, ni face à un 3-bet (déjà deux relances), ni quand c'est toi qui as relancé", () => {
    expect(item(pre(REG), "VKT-3betValue")).toBeUndefined();
    expect(item(pre(STATION, { line: line({ isPfr: true, preRaises: 2 }) }), "VKT-3betValue")).toBeUndefined();
    expect(item(pre(STATION, { heroIsPfr: true }), "VKT-3betValue")).toBeUndefined();
  });
  it("deriveLine compte les relances préflop", () => {
    const A = (seatIdx: number, type: PlayerAction["type"], amountBB = 0): PlayerAction => ({ seatIdx, street: "Preflop", type, amountBB });
    expect(deriveLine([A(0, "Raise", 2.5), A(1, "Fold")], 0, 2).line.preRaises).toBe(1);
    expect(deriveLine([A(0, "Raise", 2.5), A(2, "Raise", 9), A(0, "Raise", 22)], 0, 2).line.preRaises).toBe(3);
  });
});

describe("pot, pot, tapis contre un payeur avec une main très forte", () => {
  it("flop, 10 fois le pot derrière (3 mises du pot suffisent jusqu'à 13) → mise le pot", () => {
    const it_ = item(ctx(STATION, { spr: 10 }), "VKT-PotPotTapis")!;
    expect(it_.adjust.action).toBe("Mise le pot");
    expect(it_.adjust.valueSizeTierDelta).toBeGreaterThanOrEqual(2);
    expect(it_.advice).toMatch(/tapis/);
  });
  it("turn : jusqu'à 4 fois le pot ; river : jusqu'à 1 fois", () => {
    const turn = { street: "Turn" as const, board: ["Kd", "8s", "3c", "2h"] };
    expect(item(ctx(STATION, { ...turn, spr: 4 }), "VKT-PotPotTapis")).toBeDefined();
    expect(item(ctx(STATION, { ...turn, spr: 5 }), "VKT-PotPotTapis")).toBeUndefined();
    const river = { street: "River" as const, board: ["Kd", "8s", "3c", "2h", "5d"] };
    expect(item(ctx(STATION, { ...river, spr: 1 }), "VKT-PotPotTapis")).toBeDefined();
  });
  it("tapis trop profond (20 fois le pot au flop) ou rapport inconnu → rien", () => {
    expect(item(ctx(STATION, { spr: 20 }), "VKT-PotPotTapis")).toBeUndefined();
    expect(item(ctx(STATION, {}), "VKT-PotPotTapis")).toBeUndefined();
  });
  it("aussi contre un joueur tagué « Ne lâche pas »", () => {
    expect(item(ctx(with_(REG, { bigBetFaced: 8, foldVsBig: 1 }), { spr: 10 }), "VKT-PotPotTapis")).toBeDefined();
  });
  it("pas contre un reg ordinaire, un « Lâche sous pression », une main moyenne, ou face à une mise", () => {
    expect(item(ctx(REG, { spr: 10 }), "VKT-PotPotTapis")).toBeUndefined();
    expect(item(ctx(with_(STATION, { bigBetFaced: 8, foldVsBig: 6 }), { spr: 10 }), "VKT-PotPotTapis")).toBeUndefined();
    expect(item(ctx(STATION, { spr: 10, heroStrength: "medium" }), "VKT-PotPotTapis")).toBeUndefined();
    expect(item(ctx(STATION, { spr: 10, checkedToHero: false, line: line({ bets: { Flop: [50] } }) }), "VKT-PotPotTapis")).toBeUndefined();
  });
});

describe("petite value à la river contre un passif", () => {
  const river = (counters: Counters, p: Partial<ExploitContext> = {}) =>
    ctx(counters, { street: "River", board: ["Jd", "9s", "4d", "7d", "8c"], heroStrength: "medium", ...p });

  it("il checke, tu as une main moyenne → mise 25 %, couche-toi s'il relance", () => {
    const it_ = item(river(STATION), "VKT-ThinValueRiver")!;
    expect(it_.adjust.action).toBe("Mise 25 % (value fine)");
    expect(it_.advice).toMatch(/relance.*couche/);
  });
  it("pas avant la river, pas contre un joueur agressif, pas avec une main forte, pas s'il n'a pas checké", () => {
    expect(item(river(STATION, { street: "Turn", board: ["Jd", "9s", "4d", "7d"] }), "VKT-ThinValueRiver")).toBeUndefined();
    expect(item(river(FISH_AGRO), "VKT-ThinValueRiver")).toBeUndefined();
    expect(item(river(STATION, { heroStrength: "strong" }), "VKT-ThinValueRiver")).toBeUndefined();
    expect(item(river(STATION, { checkedToHero: false }), "VKT-ThinValueRiver")).toBeUndefined();
  });
});
