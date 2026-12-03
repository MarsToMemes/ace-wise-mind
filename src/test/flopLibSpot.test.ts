import { describe, it, expect } from "vitest";
import { encodeFlop, type RawFlop } from "@/engines/flopLibrary";
import { flopLibQuery, flopLibAdvice, type FlopLibInput } from "@/lib/flopLibSpot";
import { trackPot } from "@/lib/potTracker";
import type { PlayerAction } from "@/components/ActionMenu";

// Table à 6 : 0 UTG, 1 MP, 2 CO, 3 BTN, 4 SB, 5 BB
const POS = ["UTG", "MP", "CO", "BTN", "SB", "BB"];
const A = (seatIdx: number, street: PlayerAction["street"], type: PlayerAction["type"], amountBB = 0): PlayerAction => ({ seatIdx, street, type, amountBB });
const BTN_OPEN: PlayerAction[] = [A(0, "Preflop", "Fold"), A(1, "Preflop", "Fold"), A(2, "Preflop", "Fold"), A(3, "Preflop", "Raise", 2.5), A(4, "Preflop", "Fold"), A(5, "Preflop", "Call", 1.5)];
const CO_OPEN: PlayerAction[] = [A(0, "Preflop", "Fold"), A(1, "Preflop", "Fold"), A(2, "Preflop", "Raise", 2.5), A(3, "Preflop", "Fold"), A(4, "Preflop", "Fold"), A(5, "Preflop", "Call", 1.5)];
const BOARD = ["Kh", "7c", "2d"];

function input(actions: PlayerAction[], o: Partial<FlopLibInput> = {}): FlopLibInput {
  const steps = trackPot(actions, { blinds: { sbIdx: 4, bbIdx: 5 } }).steps;
  return { street: "Flop", analyzerMode: "cash", positions: POS, userIdx: 3, steps, board: BOARD, hole: ["As", "Ad"], effStack: 100, ...o };
}

// Arbre BTN contre BB sur le modèle des fichiers GTOpen (pot 5,5 bb au flop)
const RAW: RawFlop = {
  spot: "btn_bb", board: "Kh7c2d", weight: 24, iterations: 80, exploit_pct: 0.87, seconds: 1, tree_nodes: 1,
  nodes: [
    { path: [], player: 0, actions: ["Check"], kinds: ["check"], pot: 5.5, hands: { "QhQd": [1] } },
    { path: [0], player: 1, actions: ["Check", "Bet 1.82 (33%)", "Bet 4.12 (75%)"], kinds: ["check", "bet", "bet"], pot: 5.5,
      hands: { "AsAd": [0.001, 0.452, 0.547] } },
    { path: [0, 1], player: 0, actions: ["Fold", "Call", "Raise 7.29"], kinds: ["fold", "call", "raise"], pot: 7.32,
      hands: { "QhQd": [0, 0.8, 0.2] } },
    { path: [0, 1, 2], player: 1, actions: ["Fold", "Call", "Raise 19.34"], kinds: ["fold", "call", "raise"], pot: 14.61,
      hands: { "AsAd": [0, 0.3, 0.7] } },
    { path: [0, 2], player: 0, actions: ["Fold", "Call", "Raise 12.38"], kinds: ["fold", "call", "raise"], pot: 9.62,
      hands: { "QhQd": [0.1, 0.9, 0] } },
  ],
};
const FILE = encodeFlop(RAW);

describe("flopLibQuery : la main correspond-elle à un spot calculé ?", () => {
  it("BTN contre BB, 100 bb, toi au BTN : spot btn_bb, tu es en position (joueur 1)", () => {
    const r = flopLibQuery(input([...BTN_OPEN, A(5, "Flop", "Check")]));
    expect(r.skip).toBeNull();
    expect(r.query).toMatchObject({ spot: "btn_bb", side: 1, spotName: "BTN contre BB" });
  });

  it("CO contre BB, toi en BB : spot co_bb, tu es hors de position (joueur 0)", () => {
    const r = flopLibQuery(input(CO_OPEN, { userIdx: 5, hole: ["Qh", "Qd"] }));
    expect(r.query).toMatchObject({ spot: "co_bb", side: 0 });
  });

  it("ouverture à 3 bb : gardée, avec une remarque (calculé avec 2,5 bb)", () => {
    const open3 = BTN_OPEN.map(a => (a.type === "Raise" ? { ...a, amountBB: 3 } : a.type === "Call" ? { ...a, amountBB: 2 } : a));
    const r = flopLibQuery(input(open3));
    expect(r.query?.notes.join(" ")).toMatch(/3 bb.*2,5 bb/);
  });

  it.each([
    ["3-bet préflop", [A(0, "Preflop", "Fold"), A(1, "Preflop", "Fold"), A(2, "Preflop", "Fold"), A(3, "Preflop", "Raise", 2.5), A(4, "Preflop", "Fold"), A(5, "Preflop", "Raise", 11), A(3, "Preflop", "Call", 8.5)]],
    ["pot à 3 joueurs", [A(0, "Preflop", "Fold"), A(1, "Preflop", "Fold"), A(2, "Preflop", "Fold"), A(3, "Preflop", "Raise", 2.5), A(4, "Preflop", "Call", 2), A(5, "Preflop", "Call", 1.5)]],
    ["limp", [A(0, "Preflop", "Call", 1), A(1, "Preflop", "Fold"), A(2, "Preflop", "Fold"), A(3, "Preflop", "Raise", 3.5), A(4, "Preflop", "Fold"), A(5, "Preflop", "Call", 2.5), A(0, "Preflop", "Fold")]],
    ["SB contre BB (pas encore calculé)", [A(0, "Preflop", "Fold"), A(1, "Preflop", "Fold"), A(2, "Preflop", "Fold"), A(3, "Preflop", "Fold"), A(4, "Preflop", "Raise", 2.5), A(5, "Preflop", "Call", 1.5)]],
  ])("%s → pas de bibliothèque (FLOP_HORS_BIBLIOTHEQUE)", (_, acts) => {
    const r = flopLibQuery(input(acts as PlayerAction[], { userIdx: 5, hole: ["Qh", "Qd"] }));
    expect(r.query).toBeNull();
    expect(r.skip).toBe("FLOP_HORS_BIBLIOTHEQUE");
  });

  it("tapis de 40 bb → pas de bibliothèque (calculée à 100 bb)", () => {
    const r = flopLibQuery(input(BTN_OPEN, { effStack: 40 }));
    expect(r.skip).toBe("FLOP_HORS_BIBLIOTHEQUE");
    expect(r.why).toMatch(/100 bb/);
  });

  it("hors du flop ou en tournoi → rien du tout", () => {
    expect(flopLibQuery(input(BTN_OPEN, { street: "Turn" })).skip).toBeNull();
    expect(flopLibQuery(input(BTN_OPEN, { street: "Turn" })).query).toBeNull();
    expect(flopLibQuery(input(BTN_OPEN, { analyzerMode: "tournament" })).query).toBeNull();
  });
});

describe("flopLibAdvice : suivre la ligne du flop dans l'arbre calculé", () => {
  const advice = (acts: PlayerAction[], o: Partial<FlopLibInput> = {}) => flopLibAdvice(flopLibQuery(input(acts, o)).query!, FILE);

  it("check de la BB → ta décision au BTN, avec la stratégie de A♠A♦", () => {
    const r = advice([...BTN_OPEN, A(5, "Flop", "Check")]);
    expect(r.skip).toBeNull();
    expect(r.view!.actions.map(a => a.label)).toEqual(["Check", "Mise 33 % (1,8 BB)", "Mise 75 % (4,1 BB)"]);
    expect(r.view!.actions.map(a => a.kind)).toEqual(["check", "bet", "bet"]);
    expect(r.view!.actions[2].freq).toBeCloseTo(0.547, 3);
    expect(r.view!.notes).toEqual([]);
  });

  it("check-raise suivi jusqu'à ta décision (BTN mise 33 %, BB relance)", () => {
    const r = advice([...BTN_OPEN, A(5, "Flop", "Check"), A(3, "Flop", "Bet", 1.8), A(5, "Flop", "Raise", 7.3)]);
    expect(r.view!.actions.map(a => a.label)).toEqual(["Fold", "Call", "Relance à 19,3 BB"]);
    expect(r.view!.actions[2].freq).toBeCloseTo(0.7, 3);
  });

  it("ta décision en BB face à une mise de 50 % : rapprochée de 33 % ou 75 %, et la carte le dit", () => {
    const r = advice([...CO_OPEN, A(5, "Flop", "Check"), A(2, "Flop", "Bet", 2.75)], { userIdx: 5, hole: ["Qh", "Qd"] });
    expect(r.skip).toBeNull();
    expect(r.view!.notes.join(" ")).toMatch(/50 %.*(33|75) %/);
  });

  it("mise de 75 % (4,1 bb) : pas de remarque", () => {
    const r = advice([...BTN_OPEN, A(5, "Flop", "Check"), A(3, "Flop", "Bet", 4.1)], { userIdx: 5, hole: ["Qh", "Qd"] });
    expect(r.view!.actions.map(a => a.kind)).toEqual(["fold", "call", "raise"]);
    expect(r.view!.actions[1].freq).toBeCloseTo(0.9, 3);
    expect(r.view!.notes).toEqual([]);
  });

  it("donk de la BB (absente de l'arbre) → LIGNE_HORS_ARBRE", () => {
    expect(advice([...BTN_OPEN, A(5, "Flop", "Bet", 2)]).skip).toBe("LIGNE_HORS_ARBRE");
  });

  it("ce n'est pas à toi de parler → PAS_TON_TOUR", () => {
    expect(advice(BTN_OPEN).skip).toBe("PAS_TON_TOUR");
  });

  it("ta main absente de la range calculée à cet endroit → FLOP_MAIN_HORS_RANGE", () => {
    expect(advice([...BTN_OPEN, A(5, "Flop", "Check")], { hole: ["7h", "2s"] }).skip).toBe("FLOP_MAIN_HORS_RANGE");
  });
});
