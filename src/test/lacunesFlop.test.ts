import { describe, it, expect } from "vitest";
import { encodeFlop, type RawFlop } from "@/engines/flopLibrary";
import { flopLibQuery, flopLibAdvice, type FlopLibInput } from "@/lib/flopLibSpot";
import { gapsOf } from "@/lib/gapLog";
import { trackPot } from "@/lib/potTracker";
import type { PlayerAction } from "@/components/ActionMenu";

// D72 : l'onglet « À calculer » ne note plus « Flop : pas de solveur » quand la bibliothèque de flops a répondu, et
// dit précisément ce qui manque quand elle ne répond pas.
// Table à 6 : 0 UTG, 1 MP, 2 CO, 3 BTN, 4 SB, 5 BB
const POS = ["UTG", "MP", "CO", "BTN", "SB", "BB"];
const A = (seatIdx: number, street: PlayerAction["street"], type: PlayerAction["type"], amountBB = 0): PlayerAction => ({ seatIdx, street, type, amountBB });
const F = (s: number) => A(s, "Preflop", "Fold");
const input = (actions: PlayerAction[], o: Partial<FlopLibInput> = {}): FlopLibInput => ({
  street: "Flop", analyzerMode: "cash", positions: POS, userIdx: 5, steps: trackPot(actions, { blinds: { sbIdx: 4, bbIdx: 5 } }).steps,
  board: ["Kh", "7c", "2d"], hole: ["Qh", "Qd"], effStack: 100, ...o,
});
const gapOf = (actions: PlayerAction[], o: Partial<FlopLibInput> = {}) => flopLibQuery(input(actions, o)).gap;

describe("étiquette de ce qui manque (bibliothèque de flops)", () => {
  it("spot calculé : pas d'étiquette", () => {
    expect(gapOf([F(0), F(1), F(2), A(3, "Preflop", "Raise", 2.5), F(4), A(5, "Preflop", "Call", 1.5)])).toBeUndefined();
  });
  it("UTG relance, BB paye : pas encore calculé", () => {
    expect(gapOf([A(0, "Preflop", "Raise", 2.5), F(1), F(2), F(3), F(4), A(5, "Preflop", "Call", 1.5)])).toBe("UTG relance, BB paye : pas encore calculé");
  });
  it("BTN relance, SB paye : pas encore calculé", () => {
    expect(gapOf([F(0), F(1), F(2), A(3, "Preflop", "Raise", 2.5), A(4, "Preflop", "Call", 2), F(5)], { userIdx: 4 }))
      .toBe("BTN relance, SB paye : pas encore calculé");
  });
  it("pot 3-bet, pot limpé, limp puis relance, plusieurs joueurs qui payent", () => {
    expect(gapOf([F(0), F(1), F(2), A(3, "Preflop", "Raise", 2.5), F(4), A(5, "Preflop", "Raise", 11), A(3, "Preflop", "Call", 8.5)]))
      .toBe("pot 3-bet : pas calculé");
    expect(gapOf([A(0, "Preflop", "Call", 1), F(1), F(2), F(3), F(4), A(5, "Preflop", "Check")])).toBe("pot limpé : pas calculé");
    expect(gapOf([A(0, "Preflop", "Call", 1), F(1), F(2), A(3, "Preflop", "Raise", 3.5), F(4), A(5, "Preflop", "Call", 2.5), F(0)]))
      .toBe("limp puis relance : pas calculé");
    expect(gapOf([F(0), F(1), F(2), A(3, "Preflop", "Raise", 2.5), A(4, "Preflop", "Call", 2), A(5, "Preflop", "Call", 1.5)]))
      .toBe("plusieurs joueurs payent la relance : pas calculé");
  });
  it("tapis hors de la profondeur calculée : arrondi à la dizaine (une seule ligne par profondeur)", () => {
    const acts = [F(0), F(1), F(2), A(3, "Preflop", "Raise", 2.5), F(4), A(5, "Preflop", "Call", 1.5)];
    expect(gapOf(acts, { effStack: 248.5 })).toBe("BTN contre BB, tapis de 250 bb : calculé à 100 bb");
    expect(gapOf(acts, { effStack: 251 })).toBe("BTN contre BB, tapis de 250 bb : calculé à 100 bb");
  });
  it("ligne jouée hors de l'arbre calculé", () => {
    const RAW: RawFlop = {
      spot: "btn_bb", board: "Kh7c2d", weight: 24, iterations: 80, exploit_pct: 0.87, seconds: 1, tree_nodes: 1,
      nodes: [{ path: [], player: 0, actions: ["Check"], kinds: ["check"], pot: 5.5, hands: { QhQd: [1] } }],
    };
    const q = flopLibQuery(input([F(0), F(1), F(2), A(3, "Preflop", "Raise", 2.5), F(4), A(5, "Preflop", "Call", 1.5), A(5, "Flop", "Bet", 3)], { userIdx: 3, hole: ["As", "Ad"] })).query!;
    expect(flopLibAdvice(q, encodeFlop(RAW)).gap).toBe("BTN contre BB : ligne jouée hors de l'arbre calculé");
  });
});

describe("gapsOf au flop", () => {
  const base = { street: "Flop" as const, hasHand: true, stackBB: 100, depthOk: true, postflop: true };
  it("la bibliothèque a répondu : aucune lacune", () => {
    expect(gapsOf({ ...base, flopLib: { answered: true } })).toEqual([]);
  });
  it("elle n'a pas répondu : la lacune précise", () => {
    expect(gapsOf({ ...base, flopLib: { answered: false, gap: "UTG relance, BB paye : pas encore calculé" } })).toEqual([
      { key: "flop|UTG relance, BB paye : pas encore calculé", kind: "flop", label: "Flop : UTG relance, BB paye : pas encore calculé" },
    ]);
  });
  it("fichier en chargement, ou ta main hors de la range calculée : aucune lacune", () => {
    expect(gapsOf({ ...base, flopLib: { answered: false, loading: true } })).toEqual([]);
    expect(gapsOf({ ...base, flopLib: { answered: false } })).toEqual([]);
  });
  it("sans information de la bibliothèque : l'ancien message", () => {
    expect(gapsOf(base)).toEqual([{ key: "flop", kind: "flop", label: "Flop : pas de solveur, conseil maison" }]);
  });
});
