import { describe, it, expect } from "vitest";
import { callBlockers } from "@/engines/bluffBlockers";
import type { Combo } from "@/engines/rangeVsRange";

// D74, phase 1 : face à sa mise à la river, une bonne main pour payer lui retire de la value ; une mauvaise lui retire
// des bluffs (short Kill Tilt : coucher R-10 avec un pique, payer R-7).
const R = (...hands: [string, string][]): Combo[] => hands.map(cards => ({ cards, w: 1 }));

// R♦ D♠ 4♠ 2♥ 5♣ : il fait tapis avec 8 mains qui battent top paire (AK, RD, RV, brelans) et 10 bluffs (A-10, V-10,
// tirages pique ratés).
const board = ["Kd", "Qs", "4s", "2h", "5c"];
const value = R(["Ah", "Kc"], ["Ac", "Kh"], ["Kc", "Qh"], ["Kh", "Qc"], ["Qh", "Qd"], ["4h", "4d"], ["2c", "2d"], ["Kc", "Jc"]);
const bluffs = R(["Ah", "Ts"], ["Ac", "Ts"], ["Ah", "Th"], ["Ac", "Tc"], ["Jd", "Ts"], ["Jh", "Th"], ["Jc", "Tc"], ["As", "Js"], ["9s", "8s"], ["Ts", "9s"]);
const villain = [...value, ...bluffs];

describe("mauvaise main pour payer : tu lui retires des bluffs", () => {
  it("R♥10♠ lui retire 4 bluffs sur 10 et 2 mains fortes sur 8 : mauvaise, et ton équité baisse", () => {
    const r = callBlockers({ hero: ["Kh", "Ts"], board, villain })!;
    expect(r.verdict).toBe("mauvais");
    expect(r.blockedBluffs).toBeCloseTo(0.4, 3);
    expect(r.blockedValue).toBeCloseTo(0.25, 3);
    expect(r.equityBefore).toBeCloseTo(10 / 18, 3);
    expect(r.equityAfter).toBeCloseTo(6 / 12, 3);
  });
  it("on dit quels bluffs tu lui retires", () => {
    const r = callBlockers({ hero: ["Kh", "Ts"], board, villain })!;
    const kinds = r.bluffKinds.map(k => k.kind);
    expect(kinds).toContain("tirages ratés");
    expect(r.bluffKinds.reduce((t, k) => t + k.blocked, 0)).toBe(4);
  });
});

describe("bonne main pour payer : tu lui retires de la value", () => {
  it("R♥7♥ ne lui retire que des mains fortes (2 sur 8) : bonne, et ton équité monte", () => {
    const r = callBlockers({ hero: ["Kh", "7h"], board, villain })!;
    expect(r.verdict).toBe("bon");
    expect(r.blockedBluffs).toBe(0);
    expect(r.equityAfter).toBeGreaterThan(r.equityBefore);
    // A♣R♥ (une paire meilleure) et R♥D♣ (deux paires) : deux familles, une main chacune
    expect(r.valueKinds.reduce((t, k) => t + k.blocked, 0)).toBe(2);
    expect(r.valueKinds.map(k => k.kind).sort()).toEqual(["deux paires", "paires"]);
  });
});

describe("neutre", () => {
  it("une main qui ne retire rien : neutre, même équité sans et avec l'effet de tes cartes", () => {
    const r = callBlockers({ hero: ["6d", "6c"], board, villain })!;
    expect(r.verdict).toBe("neutre");
    expect(r.equityAfter).toBeCloseTo(r.equityBefore, 6);
  });
});

describe("pas de résultat", () => {
  it("avant la river, sans tes deux cartes, ou sans range", () => {
    expect(callBlockers({ hero: ["Kh", "Ts"], board: board.slice(0, 4), villain })).toBeNull();
    expect(callBlockers({ hero: ["Kh"], board, villain })).toBeNull();
    expect(callBlockers({ hero: ["Kh", "Ts"], board, villain: [] })).toBeNull();
  });
});
