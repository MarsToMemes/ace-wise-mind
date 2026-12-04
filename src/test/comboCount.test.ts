import { describe, it, expect } from "vitest";
import { comboCount } from "@/engines/comboCount";
import { CASH_RAKE } from "@/core/rake";
import type { Combo } from "@/engines/rangeVsRange";

// D67, étape 1 : à la river, combien de mains de l'adversaire te battent, combien tu en bats, et combien de bluffs
// il lui faut au minimum pour que ton call soit rentable (méthode de la vidéo : compter les combinaisons).
// Coup de la vidéo : 9♥6♣3♠ K♣ A♥, toi avec 9♦8♦ (paire de 9), il mise 17 dans 23,5.
const BOARD = ["9h", "6c", "3s", "Kc", "Ah"];
const HERO = ["9d", "8d"];
const C = (a: string, b: string, w = 1): Combo => ({ cards: [a, b], w });
const base = { hero: HERO, board: BOARD, potBefore: 23.5, bet: 17 };

describe("comboCount : compter valeur et bluffs à la river", () => {
  it("le board compte : brelan de 6 et As-5 te battent, Dame-Valet raté est battu", () => {
    const r = comboCount({ ...base, villain: [C("6h", "6d"), C("As", "5d"), C("Qc", "Jc")] })!;
    expect(r.beatsYou).toBe(2);
    expect(r.youBeat).toBe(1);
    expect(r.ties).toBe(0);
  });

  it("même main que toi (9♠8♠) → égalité", () => {
    const r = comboCount({ ...base, villain: [C("9s", "8s")] })!;
    expect([r.beatsYou, r.youBeat, r.ties]).toEqual([0, 0, 1]);
  });

  it("équité nécessaire : 17 / 57,5 sans rake, 17 / (57,5 − 2,875) avec 5 % de rake (sous le plafond de 3 bb)", () => {
    expect(comboCount({ ...base, villain: [C("Qc", "Jc")] })!.required).toBeCloseTo(17 / 57.5, 4);
    expect(comboCount({ ...base, villain: [C("Qc", "Jc")], rake: CASH_RAKE })!.required).toBeCloseTo(17 / 54.625, 4);
  });

  it("gros pot : le rake s'arrête au plafond de 3 bb", () => {
    const r = comboCount({ ...base, potBefore: 100, bet: 50, villain: [C("Qc", "Jc")], rake: CASH_RAKE })!;
    expect(r.required).toBeCloseTo(50 / (200 - 3), 4);
  });

  it("bluffs nécessaires = valeur × e / (1 − e) : 109 de valeur → environ 46 sans rake (la vidéo arrondit à 47)", () => {
    const value = Array.from({ length: 109 }, () => C("6h", "6d"));
    const r = comboCount({ ...base, villain: value })!;
    const e = 17 / 57.5;
    expect(r.bluffsNeeded).toBeCloseTo((109 * e) / (1 - e), 3);
  });

  it("assez de bluffs → paie ; pas assez → couche-toi", () => {
    const value = [C("6h", "6d"), C("6h", "6s"), C("6d", "6s")];
    const many = comboCount({ ...base, villain: [...value, C("Qc", "Jc"), C("Qd", "Jd"), C("Qs", "Js")] })!;
    expect(many.equity).toBeCloseTo(0.5, 6);
    expect(many.verdict).toBe("call");
    const few = comboCount({ ...base, villain: [...value, C("Qc", "Jc")] })!;
    expect(few.equity).toBeCloseTo(0.25, 6);
    expect(few.verdict).toBe("fold");
  });

  it("à 2 points de l'équité nécessaire ou moins → limite", () => {
    // 3 de valeur, 1,3 de bluff : équité 1,3 / 4,3 = 30,2 %, nécessaire 29,6 %
    const r = comboCount({ ...base, villain: [C("6h", "6d"), C("6h", "6s"), C("6d", "6s"), C("Qc", "Jc", 1.3)] })!;
    expect(r.verdict).toBe("limite");
  });

  it("les poids comptent (une main jouée une fois sur deux = 0,5 combinaison)", () => {
    const r = comboCount({ ...base, villain: [C("6h", "6d", 0.5), C("Qc", "Jc", 0.25)] })!;
    expect(r.beatsYou).toBeCloseTo(0.5, 6);
    expect(r.youBeat).toBeCloseTo(0.25, 6);
  });

  it("cartes mortes : une main qui contient une carte du board ou de ta main est ignorée", () => {
    const r = comboCount({ ...base, villain: [C("Ah", "Ad"), C("9d", "9c"), C("Qc", "Jc")] })!;
    expect(r.beatsYou + r.youBeat + r.ties).toBe(1);
  });

  it("pas de compte hors de la river, sans range, ou sans mise", () => {
    expect(comboCount({ ...base, board: BOARD.slice(0, 4), villain: [C("Qc", "Jc")] })).toBeNull();
    expect(comboCount({ ...base, villain: [] })).toBeNull();
    expect(comboCount({ ...base, bet: 0, villain: [C("Qc", "Jc")] })).toBeNull();
  });
});
