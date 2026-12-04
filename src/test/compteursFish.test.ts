import { describe, it, expect } from "vitest";
import { countAnalyzedHand, addCounters, emptyCounters, estimate, type Counters } from "@/engines/playerStats";
import { buildShowdownRecord, showdownInsights } from "@/engines/showdown";
import type { PlayerAction } from "@/components/ActionMenu";

// D68, phase 2 : nouveaux compteurs (donk, réaction du limpeur à l'isolation, 3-bet subi, check-raise, réaction
// aux grosses mises et aux barrels), et force des donks et des checks dans les mains montrées.
const A = (seatIdx: number, street: PlayerAction["street"], type: PlayerAction["type"], amountBB = 0): PlayerAction => ({ seatIdx, street, type, amountBB });
// Table à 6 : 0 UTG, 1 MP, 2 CO, 3 BTN, 4 SB, 5 BB
const positions = { 0: "UTG", 1: "MP", 2: "CO", 3: "BTN", 4: "SB", 5: "BB" };
const BTN_BB = [A(0, "Preflop", "Fold"), A(1, "Preflop", "Fold"), A(2, "Preflop", "Fold"), A(3, "Preflop", "Raise", 2.5), A(4, "Preflop", "Fold"), A(5, "Preflop", "Call", 1.5)];
const count = (actions: PlayerAction[], boardCards = 3) => countAnalyzedHand({ positions, boardCards, actions, potStartBB: 1.5 });

describe("donk : la BB mise au flop dans le relanceur préflop", () => {
  it("BB mise la première → occasion et donk", () => {
    const r = count([...BTN_BB, A(5, "Flop", "Bet", 3)]);
    expect(r[5]).toMatchObject({ donkOpp: 1, donk: 1 });
    expect(r[3]).toMatchObject({ donkOpp: 0, donk: 0 });
  });

  it("BB checke → occasion sans donk", () => {
    expect(count([...BTN_BB, A(5, "Flop", "Check"), A(3, "Flop", "Bet", 2)])[5]).toMatchObject({ donkOpp: 1, donk: 0 });
  });

  it("le relanceur a déjà parlé → plus d'occasion (sa mise suivie d'une relance n'est pas un donk)", () => {
    const acts = [A(0, "Preflop", "Fold"), A(1, "Preflop", "Fold"), A(2, "Preflop", "Raise", 2.5), A(3, "Preflop", "Call", 2.5), A(4, "Preflop", "Fold"), A(5, "Preflop", "Call", 1.5),
      A(5, "Flop", "Check"), A(2, "Flop", "Bet", 3), A(3, "Flop", "Raise", 9)];
    const r = count(acts);
    expect(r[5]).toMatchObject({ donkOpp: 1, donk: 0 });
    expect(r[3]).toMatchObject({ donkOpp: 0, donk: 0 });
  });

  it("pot limpé (pas de relanceur) → pas d'occasion", () => {
    const acts = [A(0, "Preflop", "Call", 1), A(1, "Preflop", "Fold"), A(2, "Preflop", "Fold"), A(3, "Preflop", "Fold"), A(4, "Preflop", "Fold"), A(5, "Preflop", "Check"),
      A(5, "Flop", "Bet", 1)];
    expect(count(acts)[5]).toMatchObject({ donkOpp: 0, donk: 0 });
  });
});

describe("limpeur face à une isolation", () => {
  const limpIso = (react: PlayerAction) => [A(0, "Preflop", "Call", 1), A(1, "Preflop", "Fold"), A(2, "Preflop", "Fold"), A(3, "Preflop", "Raise", 5),
    A(4, "Preflop", "Fold"), A(5, "Preflop", "Fold"), react];

  it("il relance → limp-relance", () => {
    expect(count(limpIso(A(0, "Preflop", "Raise", 15)), 0)[0]).toMatchObject({ isoFaced: 1, limpRaise: 1, limpCall: 0, limpFold: 0 });
  });
  it("il paie → limp-call", () => {
    expect(count(limpIso(A(0, "Preflop", "Call", 4)), 0)[0]).toMatchObject({ isoFaced: 1, limpRaise: 0, limpCall: 1, limpFold: 0 });
  });
  it("il se couche → limp-fold", () => {
    expect(count(limpIso(A(0, "Preflop", "Fold")), 0)[0]).toMatchObject({ isoFaced: 1, limpFold: 1 });
  });
  it("personne n'isole → pas d'occasion", () => {
    const acts = [A(0, "Preflop", "Call", 1), A(1, "Preflop", "Fold"), A(2, "Preflop", "Fold"), A(3, "Preflop", "Fold"), A(4, "Preflop", "Fold"), A(5, "Preflop", "Check")];
    expect(count(acts, 0)[0]).toMatchObject({ isoFaced: 0 });
  });
});

describe("3-bet subi par l'ouvreur", () => {
  it("le CO ouvre, le BTN 3-bet, le CO se couche", () => {
    const acts = [A(0, "Preflop", "Fold"), A(1, "Preflop", "Fold"), A(2, "Preflop", "Raise", 2.5), A(3, "Preflop", "Raise", 8), A(4, "Preflop", "Fold"), A(5, "Preflop", "Fold"), A(2, "Preflop", "Fold")];
    expect(count(acts, 0)[2]).toMatchObject({ threeBetFaced: 1, foldVs3bet: 1 });
  });
  it("il paie le 3-bet → occasion sans fold", () => {
    const acts = [A(0, "Preflop", "Fold"), A(1, "Preflop", "Fold"), A(2, "Preflop", "Raise", 2.5), A(3, "Preflop", "Raise", 8), A(4, "Preflop", "Fold"), A(5, "Preflop", "Fold"), A(2, "Preflop", "Call", 5.5)];
    expect(count(acts, 0)[2]).toMatchObject({ threeBetFaced: 1, foldVs3bet: 0 });
  });
});

describe("check-raise", () => {
  it("BB checke, le BTN mise, la BB relance", () => {
    expect(count([...BTN_BB, A(5, "Flop", "Check"), A(3, "Flop", "Bet", 2), A(5, "Flop", "Raise", 7)])[5]).toMatchObject({ xrOpp: 1, checkRaise: 1 });
  });
  it("BB checke puis paie → occasion sans check-raise", () => {
    expect(count([...BTN_BB, A(5, "Flop", "Check"), A(3, "Flop", "Bet", 2), A(5, "Flop", "Call", 2)])[5]).toMatchObject({ xrOpp: 1, checkRaise: 0 });
  });
});

describe("réaction sous pression", () => {
  it("grosse mise (73 % du pot) → il se couche", () => {
    expect(count([...BTN_BB, A(5, "Flop", "Check"), A(3, "Flop", "Bet", 4), A(5, "Flop", "Fold")])[5]).toMatchObject({ bigBetFaced: 1, foldVsBig: 1 });
  });
  it("petite mise (33 % du pot) → pas une grosse mise", () => {
    expect(count([...BTN_BB, A(5, "Flop", "Check"), A(3, "Flop", "Bet", 1.8), A(5, "Flop", "Fold")])[5]).toMatchObject({ bigBetFaced: 0, foldVsBig: 0 });
  });
  it("barrel au turn (le BTN remise après avoir misé au flop) → la BB se couche", () => {
    const acts = [...BTN_BB, A(5, "Flop", "Check"), A(3, "Flop", "Bet", 2), A(5, "Flop", "Call", 2), A(5, "Turn", "Check"), A(3, "Turn", "Bet", 5), A(5, "Turn", "Fold")];
    expect(count(acts, 4)[5]).toMatchObject({ barrelFaced: 1, foldVsBarrel: 1 });
  });
  it("mise au turn de quelqu'un qui n'a pas misé le flop → pas un barrel", () => {
    const acts = [...BTN_BB, A(5, "Flop", "Check"), A(3, "Flop", "Check"), A(5, "Turn", "Bet", 3), A(3, "Turn", "Fold")];
    expect(count(acts, 4)[3]).toMatchObject({ barrelFaced: 0 });
  });
});

describe("anciennes fiches joueurs (sans les nouveaux compteurs)", () => {
  it("restent lisibles : ajout et estimations sans NaN", () => {
    const old = { ...emptyCounters() } as Partial<Counters>;
    for (const k of ["donkOpp", "donk", "isoFaced", "limpRaise", "limpCall", "limpFold", "threeBetFaced", "foldVs3bet", "xrOpp", "checkRaise", "bigBetFaced", "foldVsBig", "barrelFaced", "foldVsBarrel"]) delete (old as Record<string, number>)[k];
    const merged = addCounters(old as Counters, { donkOpp: 1, donk: 1 });
    expect(merged.donk).toBe(1);
    expect(merged.limpRaise).toBe(0);
    const e = estimate(old as Counters);
    expect(Object.values(e).filter(v => typeof v === "number").every(v => Number.isFinite(v))).toBe(true);
  });
});

describe("mains montrées : force des donks et des checks", () => {
  it("donk marqué, avec sa force ; check enregistré avec sa force (piège possible)", () => {
    const acts = [...BTN_BB, A(5, "Flop", "Bet", 3), A(3, "Flop", "Call", 3), A(5, "Turn", "Check"), A(3, "Turn", "Check")];
    const rec = buildShowdownRecord(["7h", "2c"], 5, "BB", acts, ["Ks", "8d", "4c", "Qh", "Jd"], 1.5);
    const donk = rec.events.find(e => e.street === "Flop" && e.act === "Bet")!;
    expect(donk.donk).toBe(true);
    expect(donk.strength).toBe("bluff");
    const trap = buildShowdownRecord(["Kh", "Kd"], 5, "BB", acts, ["Ks", "8d", "4c", "Qh", "Jd"], 1.5);
    expect(trap.events.find(e => e.street === "Turn" && e.act === "Check")!.strength).toBe("value");
  });

  it("enseignements : donks montrés faibles ou forts, checks avec une main forte", () => {
    const acts = [...BTN_BB, A(5, "Flop", "Bet", 3), A(3, "Flop", "Call", 3), A(5, "Turn", "Check"), A(3, "Turn", "Check")];
    const board = ["Ks", "8d", "4c", "Qh", "Jd"];
    const ins = showdownInsights([
      buildShowdownRecord(["7h", "2c"], 5, "BB", acts, board, 1.5),
      buildShowdownRecord(["Kh", "Kd"], 5, "BB", acts, board, 1.5),
    ]);
    expect([ins.donks, ins.weakDonks]).toEqual([2, 1]);
    expect(ins.strongChecks).toBe(1);
  });
});
