import { describe, it, expect } from "vitest";
import { valueSizing, VALUE_SIZES } from "@/engines/valueSizing";
import type { Combo } from "@/engines/rangeVsRange";

// D75, phase 1 : à la river, quand il checke, quelle taille de value rapporte le plus contre sa range (short Kill Tilt :
// miser petit contre une range faible, qui ne paierait jamais gros).
const R = (...hands: [string, string][]): Combo[] => hands.map(cards => ({ cards, w: 1 }));
// D♥ 10♦ 6♣ 3♣ R♠ ; tu as D♠6♦ (deux paires), pot de 10 bb
const board = ["Qh", "Td", "6c", "3c", "Ks"];
const hero = ["Qs", "6d"];
const ev = (r: ReturnType<typeof valueSizing>, pct: number) => r!.options.find(o => o.pct === pct)!.ev;

describe("tailles testées", () => {
  it("25, 33, 50, 75 et 100 % du pot", () => {
    expect(VALUE_SIZES).toEqual([25, 33, 50, 75, 100]);
  });
});

describe("range faible (le cas de la vidéo) : une mise moyenne ou petite", () => {
  // 5 paires moyennes (10 et 3), 1 roi, 1 R-D qui te bat, 3 mains sans paire
  const villain = R(["Th", "9h"], ["Ts", "9s"], ["Tc", "8c"], ["As", "3s"], ["5d", "3d"],
    ["Kc", "9c"], ["Kd", "Qd"], ["Jh", "8h"], ["9s", "8s"], ["7h", "5h"]);
  const r = valueSizing({ hero, board, villain, pot: 10 });

  it("la meilleure taille est 50 % ou moins, et le pot rapporte bien moins", () => {
    expect(r!.best).not.toBeNull();
    expect(r!.best!.pct).toBeLessThanOrEqual(50);
    expect(ev(r, 100)).toBeLessThan(r!.best!.ev / 2);
  });
  it("gain moyen à 50 % : 1,75 bb (5 paires × 70 % qui paient, + le roi, − R-D, sur 10 mains, mise de 5 bb)", () => {
    expect(ev(r, 50)).toBeCloseTo(1.75, 6);
  });
  it("part qui paie et part que tu bats parmi ce qui paie", () => {
    const o = r!.options.find(x => x.pct === 50)!;
    expect(o.callShare).toBeCloseTo(5.5 / 10, 6);
    expect(o.winShare).toBeCloseTo(4.5 / 5.5, 6);
  });
});

describe("range forte qui paie tout : la plus grosse mise", () => {
  it("8 rois qui paient toujours (tu les bats) et 1 R-D : 100 %", () => {
    const villain = R(["Kc", "9c"], ["Kh", "9h"], ["Kd", "9d"], ["Kc", "8c"], ["Kh", "8h"], ["Kd", "8d"], ["Kc", "7c"], ["Kh", "7h"], ["Kd", "Qd"]);
    expect(valueSizing({ hero, board, villain, pot: 10 })!.best!.pct).toBe(100);
  });
});

describe("check", () => {
  it("il n'a que des mains sans paire : aucune mise ne gagne", () => {
    const r = valueSizing({ hero, board, villain: R(["Jh", "8h"], ["9s", "8s"], ["7h", "5h"], ["5s", "4s"]), pot: 10 })!;
    expect(r.best).toBeNull();
    expect(r.options.every(o => o.ev === 0)).toBe(true);
  });
  it("beaucoup de ses mains qui paient te battent : check", () => {
    const villain = R(["Kd", "Qd"], ["Kc", "Qc"], ["Kh", "Qc"], ["Tc", "Th"], ["Ah", "Jh"], ["Ac", "Jd"], ["Ts", "9s"], ["As", "3s"]);
    expect(valueSizing({ hero, board, villain, pot: 10 })!.best).toBeNull();
  });
});

describe("pas de résultat", () => {
  it("avant la river, sans tes deux cartes, sans range ou sans pot", () => {
    const v = R(["Th", "9h"]);
    expect(valueSizing({ hero, board: board.slice(0, 4), villain: v, pot: 10 })).toBeNull();
    expect(valueSizing({ hero: ["Qs"], board, villain: v, pot: 10 })).toBeNull();
    expect(valueSizing({ hero, board, villain: [], pot: 10 })).toBeNull();
    expect(valueSizing({ hero, board, villain: v, pot: 0 })).toBeNull();
  });
});
