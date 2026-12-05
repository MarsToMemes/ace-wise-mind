import { describe, it, expect } from "vitest";
import { valueSizing, otherPairCall } from "@/engines/valueSizing";
import { valueSizeAdvice } from "@/lib/valueSizeAdvice";
import { isPayer } from "@/engines/exploitPlan";
import { withDefaults } from "@/engines/playerStats";
import type { Combo } from "@/engines/rangeVsRange";

// D79, phase 1 : contre un payeur, ses paires moyennes paient plus souvent les grosses mises ; la meilleure taille de
// value monte d'elle-même (short Kill Tilt : value à outrance contre un joueur collant).
const R = (...hands: [string, string][]): Combo[] => hands.map(cards => ({ cards, w: 1 }));
const board = ["Qh", "Td", "6c", "3c", "Ks"];
const hero = ["Qs", "6d"];
const weak = R(["Th", "9h"], ["Ts", "9s"], ["Tc", "8c"], ["As", "3s"], ["5d", "3d"],
  ["Kc", "9c"], ["Kd", "Qd"], ["Jh", "8h"], ["9s", "8s"], ["7h", "5h"]);

describe("comment paie une paire moyenne", () => {
  it("joueur normal : inchangé (1 ; 0,9 ; 0,7 ; 0,4 ; 0,15)", () => {
    expect([25, 33, 50, 75, 100].map(p => otherPairCall(p))).toEqual([1, 0.9, 0.7, 0.4, 0.15]);
  });
  it("payeur : toujours jusqu'à 50 %, 8 fois sur 10 à 75 %, 6 fois sur 10 au pot", () => {
    expect([25, 33, 50, 75, 100].map(p => otherPairCall(p, true))).toEqual([1, 1, 1, 0.8, 0.6]);
  });
});

describe("la meilleure taille monte contre un payeur", () => {
  it("range faible : 50 % contre un joueur normal, 75 % et plus contre un payeur", () => {
    expect(valueSizing({ hero, board, villain: weak, pot: 10 })!.best!.pct).toBe(50);
    expect(valueSizing({ hero, board, villain: weak, pot: 10, payer: true })!.best!.pct).toBeGreaterThanOrEqual(75);
  });
  it("range sans paire : toujours check, payeur ou non", () => {
    const air = R(["Jh", "8h"], ["9s", "8s"], ["7h", "5h"]);
    expect(valueSizing({ hero, board, villain: air, pot: 10, payer: true })!.best).toBeNull();
  });
});

describe("la ligne « Taille de value » le dit", () => {
  it("contre un payeur : « (il paie beaucoup) » et la taille plus grosse", () => {
    const a = valueSizeAdvice({ street: "River", heroStrength: "strong", opponents: 1, toCall: 0, hole: hero, board, villain: weak, pot: 10, payer: true })!;
    expect(a.text).toMatch(/^Taille de value : 75 %/);
    expect(a.text).toMatch(/il paie beaucoup/i);
  });
});

describe("qui est un payeur", () => {
  it("une Station est un payeur ; un régulier serré ne l'est pas", () => {
    const station = withDefaults({ hands: 60, vpipOpp: 60, vpip: 27, pfr: 4, limpOpp: 48, limp: 5, threeBetOpp: 18, threeBet: 0,
      cbetOpp: 8, cbet: 2, foldCbetOpp: 14, foldCbet: 3, wtsdOpp: 27, wtsd: 12, aggBets: 3, aggCalls: 19, postBets: 3, smallBets: 1 });
    const nonPayeur = withDefaults({ hands: 60, vpipOpp: 60, vpip: 14, pfr: 11, limpOpp: 48, limp: 0, threeBetOpp: 18, threeBet: 2,
      cbetOpp: 10, cbet: 6, foldCbetOpp: 6, foldCbet: 3, wtsdOpp: 14, wtsd: 4, aggBets: 10, aggCalls: 5, postBets: 10, smallBets: 3 });
    expect(isPayer(station)).toBe(true);
    expect(isPayer(nonPayeur)).toBe(false);
  });
});
