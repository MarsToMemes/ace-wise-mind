import { describe, it, expect } from "vitest";
import { runExploits, type ExploitContext, type VillainLine } from "@/engines/exploitEngine";
import { withDefaults, effectiveFamily, hudTags, type Counters } from "@/engines/playerStats";
import { analyzeTable } from "@/engines/tableAnalyzer";
import type { ShowdownEvent } from "@/engines/showdown";

// D68, phase 4 : conseils (règles « Vidéo Kill Tilt » et tags), HUD et sélection de table.
const FISH_AGRO = withDefaults({ hands: 60, vpipOpp: 60, vpip: 30, pfr: 11, limpOpp: 48, limp: 4, threeBetOpp: 18, threeBet: 1,
  cbetOpp: 12, cbet: 8, foldCbetOpp: 15, foldCbet: 4, wtsdOpp: 30, wtsd: 13, aggBets: 27, aggCalls: 9, postBets: 27, smallBets: 5 });
const STATION = withDefaults({ hands: 60, vpipOpp: 60, vpip: 27, pfr: 4, limpOpp: 48, limp: 5, threeBetOpp: 18, threeBet: 0,
  cbetOpp: 8, cbet: 2, foldCbetOpp: 14, foldCbet: 3, wtsdOpp: 27, wtsd: 12, aggBets: 3, aggCalls: 19, postBets: 3, smallBets: 1 });
const LIMPER = withDefaults({ hands: 60, vpipOpp: 60, vpip: 33, pfr: 3, limpOpp: 48, limp: 22, threeBetOpp: 18, threeBet: 0,
  cbetOpp: 6, cbet: 2, foldCbetOpp: 16, foldCbet: 3, wtsdOpp: 33, wtsd: 15, aggBets: 3, aggCalls: 21, postBets: 3, smallBets: 1 });
const REG = withDefaults({ hands: 60, vpipOpp: 60, vpip: 14, pfr: 11, limpOpp: 48, limp: 0, threeBetOpp: 18, threeBet: 2,
  cbetOpp: 10, cbet: 6, foldCbetOpp: 6, foldCbet: 3, wtsdOpp: 14, wtsd: 4, aggBets: 10, aggCalls: 5, postBets: 10, smallBets: 3 });
const with_ = (c: Counters, o: Partial<Counters>) => withDefaults({ ...c, ...o });

const line = (p: Partial<VillainLine> = {}): VillainLine => ({
  isPfr: false, limped: false, limpers: 0, checkedFlopAsPfr: false, bets: {}, cbetFlop: false, calledHeroCbet: false, ...p,
});
const ctx = (counters: Counters, p: Partial<ExploitContext> = {}, shown: { events: ShowdownEvent[] }[] = []): ExploitContext => ({
  street: "Flop", board: ["Kd", "8s", "3c"], heroIsPfr: true, heroInPosition: true, opponentsInHand: 1,
  heroStrength: "medium", checkedToHero: true, line: line(), villain: { name: "Vilain", counters, shown }, ...p,
});
const item = (c: ExploitContext, id: string) => runExploits(c).items.find(i => i.id === id);

describe("profil Fish agressif", () => {
  it("conseil : payer plus large avec les mains d'abattage, piège possible, pas de gros bluff", () => {
    const it_ = item(ctx(FISH_AGRO), "P-FishAgressif")!;
    expect(it_.advice).toMatch(/abattage/);
    expect(it_.adjust.heroBluffMult).toBeLessThan(1);
    expect(it_.adjust.callThresholdDelta).toBeLessThan(0);
  });
});

describe("Vidéo Kill Tilt : contre un fish", () => {
  it("value plus grosse et plus fine, pas de bluff de frustration (quand tu mises)", () => {
    const it_ = item(ctx(LIMPER), "VKT-ValueFish")!;
    expect(it_.adjust.valueSizeTierDelta).toBeGreaterThanOrEqual(1);
    expect(it_.advice).toMatch(/frustration/);
  });
  it("pas contre un reg", () => {
    expect(item(ctx(REG), "VKT-ValueFish")).toBeUndefined();
  });
  it("un passif qui mise gros d'un coup a la main : couche l'overpair, pas de hero-call", () => {
    const c = ctx(STATION, { street: "Turn", board: ["Kd", "8s", "3c", "2h"], heroIsPfr: true, heroStrength: "strong", checkedToHero: false, line: line({ bets: { Turn: [80] } }) });
    const it_ = item(c, "VKT-PassifReveil")!;
    expect(it_.advice).toMatch(/overpair/);
    expect(it_.adjust.villainBluffDelta).toBeLessThan(0);
    expect(it_.adjust.callThresholdDelta).toBeGreaterThan(0);
  });
  it("pas sur une petite mise, ni contre un joueur agressif", () => {
    const base = { street: "Turn" as const, board: ["Kd", "8s", "3c", "2h"], checkedToHero: false };
    expect(item(ctx(STATION, { ...base, line: line({ bets: { Turn: [33] } }) }), "VKT-PassifReveil")).toBeUndefined();
    expect(item(ctx(FISH_AGRO, { ...base, line: line({ bets: { Turn: [80] } }) }), "VKT-PassifReveil")).toBeUndefined();
  });
});

describe("règles des tags", () => {
  it("Donkeur : face à son donk au flop, relance petit (3x)", () => {
    const c = ctx(with_(STATION, { donkOpp: 10, donk: 4 }), { checkedToHero: false, line: line({ bets: { Flop: [50] } }) });
    expect(item(c, "T-Donkeur")!.adjust.action).toBe("Raise (3x)");
    expect(item({ ...c, street: "Turn", board: ["Kd", "8s", "3c", "2h"], line: line({ bets: { Turn: [50] } }) }, "T-Donkeur")).toBeUndefined();
  });
  it("Limp-relance : quand il limpe, conseil de prudence", () => {
    const c = ctx(with_(LIMPER, { isoFaced: 8, limpRaise: 3, limpCall: 4 }), { street: "Preflop", board: [], line: line({ limped: true, limpers: 1 }) });
    expect(item(c, "T-LimpRelance")!.advice).toMatch(/prudence/i);
  });
  it("Ne lâche pas : bluffs réduits", () => {
    expect(item(ctx(with_(STATION, { bigBetFaced: 8, foldVsBig: 1 })), "T-NeLachePas")!.adjust.heroBluffMult).toBeLessThan(1);
  });
  it("Lâche sous pression : plus de c-bets quand tu es le relanceur", () => {
    expect(item(ctx(with_(REG, { bigBetFaced: 8, foldVsBig: 6 })), "T-LacheSousPression")!.adjust.cbetFreqDelta).toBeGreaterThan(0);
  });
  it("Piégeur : moins de bluffs derrière ses checks", () => {
    expect(item(ctx(with_(REG, { xrOpp: 10, checkRaise: 3 })), "T-Piegeur")!.adjust.heroBluffMult).toBeLessThan(1);
  });
  it("Mise gros = main forte : face à sa grosse mise, moins de bluffs chez lui", () => {
    const big = { events: [{ street: "River", act: "Bet", sizePct: 80, strength: "value" as const }] };
    const c = ctx(REG, { street: "River", board: ["Kd", "8s", "3c", "2h", "5d"], checkedToHero: false, line: line({ bets: { River: [80] } }) }, [big, big, big]);
    expect(item(c, "T-MiseForce")!.adjust.villainBluffDelta).toBeLessThan(0);
  });
});

describe("famille affichée (HUD, sélection de table) : d'accord avec le profil", () => {
  it("une calling station au VPIP moyen n'est plus affichée « régulier »", () => {
    const midStation = withDefaults({ hands: 40, vpipOpp: 40, vpip: 12, pfr: 4, limpOpp: 32, limp: 2, threeBetOpp: 12, threeBet: 0,
      cbetOpp: 4, cbet: 2, foldCbetOpp: 6, foldCbet: 1, wtsdOpp: 12, wtsd: 5, aggBets: 3, aggCalls: 8, postBets: 3, smallBets: 1 });
    expect(effectiveFamily(midStation)).toBe("recPassif");
  });
  it("fish agressif → récréatif agressif ; reg → inchangé", () => {
    expect(effectiveFamily(FISH_AGRO)).toBe("recAgressif");
    expect(effectiveFamily(REG)).toBe("regCompetent");
  });
  it("HUD : deux tags courts au plus", () => {
    const c = with_(STATION, { donkOpp: 10, donk: 4, bigBetFaced: 8, foldVsBig: 1, xrOpp: 10, checkRaise: 3 });
    expect(hudTags(c)).toEqual(["Donk", "Piège"]);
  });
});

describe("sélection de table avec les nouveaux profils", () => {
  it("une station au VPIP moyen à ta droite compte comme récréatif", () => {
    const midStation = withDefaults({ hands: 40, vpipOpp: 40, vpip: 12, pfr: 4, limpOpp: 32, limp: 2, threeBetOpp: 12, threeBet: 0,
      cbetOpp: 4, cbet: 2, foldCbetOpp: 6, foldCbet: 1, wtsdOpp: 12, wtsd: 5, aggBets: 3, aggCalls: 8, postBets: 3, smallBets: 1 });
    const a = analyzeTable(6, 3, { 2: { name: "Payeur", counters: midStation }, 0: { name: "R1", counters: REG }, 1: { name: "R2", counters: REG } });
    expect(a.grade).toBe("excellente");
  });
  it("le profil et les tags du récréatif sont écrits dans la raison", () => {
    const a = analyzeTable(6, 3, { 2: { name: "Donkor", counters: with_(STATION, { donkOpp: 10, donk: 4 }) } });
    expect(a.reasons.join(" ")).toMatch(/Calling station.*Donkeur/);
  });
});
