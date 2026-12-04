import { describe, it, expect } from "vitest";
import { trackerCombos, toGrid, type TrackerInput } from "@/engines/rangeTrackerCount";
import { comboCount } from "@/engines/comboCount";

// D67, étape 2 : le suivi de range regarde le board. Coup de la vidéo : 9♥6♣3♠ K♣ A♥, toi avec 9♦8♦.
const BOARD = ["9h", "6c", "3s", "Kc", "Ah"];
const HOLE = ["9d", "8d"];
const inp = (o: Partial<TrackerInput>): TrackerInput => ({
  weights: {}, board: BOARD, hole: HOLE, flop: null, turn: null, riverBet: false, villainIP: true, bluffs: "normal", ...o,
});
const wOf = (combos: { cards: [string, string]; w: number }[], a: string, b: string) =>
  combos.find(c => (c.cards[0] === a && c.cards[1] === b) || (c.cards[0] === b && c.cards[1] === a))?.w ?? 0;

describe("trackerCombos : la range filtrée selon le board", () => {
  it("dépliée en combinaisons, sans les cartes mortes (board et ta main)", () => {
    const c = trackerCombos(inp({ weights: { AA: 1, "98s": 1 } }));
    expect(c.filter(x => x.cards[0][0] === "A" && x.cards[1][0] === "A").length).toBe(3); // A♥ au board
    expect(wOf(c, "9d", "8d")).toBe(0);                                                       // ta main
    expect(c.filter(x => x.cards[0][0] === "9").length).toBe(2);                             // 9♣8♣, 9♠8♠
  });

  it("le poids préflop compte (main ouverte une fois sur deux)", () => {
    const c = trackerCombos(inp({ weights: { QJo: 0.5 } }));
    expect(c.every(x => x.w === 0.5)).toBe(true);
  });

  it("mise au flop (9♥6♣3♠) : top paire et brelan gardés, paire du milieu 6 fois sur 10", () => {
    const c = trackerCombos(inp({ board: BOARD.slice(0, 3), weights: { A9s: 1, "66": 1, "76s": 1 }, flop: "Bet" }));
    expect(wOf(c, "As", "9s")).toBe(1);                  // top paire (9♦ est dans ta main)
    expect(wOf(c, "6h", "6d")).toBe(1);                  // brelan
    expect(wOf(c, "7d", "6d")).toBeCloseTo(0.6, 6);      // paire de 6, sous le 9
  });

  it("mise au flop : petite paire 0,6, tirage 1, rien = réglage des bluffs", () => {
    const flop = BOARD.slice(0, 3);
    const c = (bluffs: TrackerInput["bluffs"]) =>
      trackerCombos(inp({ board: flop, weights: { "77": 1, "54s": 1, AQo: 1 }, flop: "Bet", bluffs }));
    expect(wOf(c("normal"), "7h", "7d")).toBeCloseTo(0.6, 6);   // paire sous le 9
    expect(wOf(c("normal"), "5d", "4d")).toBe(1);               // tirage quinte (3-6 + 4-5)
    expect(wOf(c("peu"), "Ad", "Qc")).toBeCloseTo(0.25, 6);
    expect(wOf(c("normal"), "Ad", "Qc")).toBeCloseTo(0.5, 6);
    expect(wOf(c("beaucoup"), "Ad", "Qc")).toBe(1);
  });

  it("check au flop : filtre du site (mains fortes réduites quand il checke derrière)", () => {
    const c = trackerCombos(inp({ board: BOARD.slice(0, 3), weights: { "66": 1, AQo: 1 }, flop: "Check", villainIP: true }));
    expect(wOf(c, "6h", "6d")).toBeCloseTo(0.25, 6);
    expect(wOf(c, "Ad", "Qc")).toBe(1);
  });

  it("mise à la river : top paire et mieux 1, petite paire 1 fois sur 4, rien selon ses bluffs", () => {
    const c = (bluffs: TrackerInput["bluffs"]) =>
      trackerCombos(inp({ weights: { A5o: 1, "66": 1, "77": 1, QJo: 1 }, riverBet: true, bluffs }));
    expect(wOf(c("normal"), "As", "5d")).toBe(1);               // paire d'As (A♥ au board)
    expect(wOf(c("normal"), "6h", "6d")).toBe(1);               // brelan
    expect(wOf(c("normal"), "7h", "7d")).toBeCloseTo(0.25, 6);  // paire de 7
    expect(wOf(c("peu"), "Qd", "Jc")).toBeCloseTo(0.25, 6);
    expect(wOf(c("beaucoup"), "Qd", "Jc")).toBe(1);
  });

  it("toute la ligne de la vidéo avec le réglage « beaucoup » : plus de bluffs que nécessaire → paie", () => {
    const weights = { AA: 1, KK: 1, "66": 1, "33": 1, AKo: 1, A9s: 1, K9s: 1, QJo: 1, QTo: 1, JTo: 1, "87s": 1, "54s": 1 };
    const c = trackerCombos(inp({ weights, flop: "Bet", turn: "Bet", riverBet: true, bluffs: "beaucoup" }));
    const r = comboCount({ hero: HOLE, board: BOARD, villain: c, potBefore: 23.5, bet: 17 })!;
    expect(r.youBeat).toBeGreaterThan(r.bluffsNeeded);
    expect(r.verdict).toBe("call");
  });
});

describe("toGrid : la grille colorée selon ta main", () => {
  it("à la river : te bat = value, tu bats = bluff, égalité = medium ; poids et nombre de combinaisons", () => {
    const c = trackerCombos(inp({ weights: { "66": 1, QJo: 0.5, "98s": 1 } }));
    const g = Object.fromEntries(toGrid(c, HOLE, BOARD).map(x => [x.hand, x]));
    expect(g["66"].category).toBe("value");
    expect(g["QJo"].category).toBe("bluff");
    expect(g["98s"].category).toBe("medium");
    expect(g["QJo"].probability).toBe(50);
    expect(g["QJo"].combos).toBe(6);
    expect(g["66"].combos).toBe(3);
  });

  it("avant la river : pas de comparaison avec ta main", () => {
    const c = trackerCombos(inp({ board: BOARD.slice(0, 4), weights: { "66": 1 } }));
    expect(toGrid(c, HOLE, BOARD.slice(0, 4))[0].category).toBe("medium");
  });
});
