import { describe, it, expect } from "vitest";
import { bluffBlockers } from "@/engines/bluffBlockers";
import type { Combo } from "@/engines/rangeVsRange";

// D73, phase 1 : un bon bluff retire à l'adversaire des mains qui paient, et lui laisse celles qui se couchent.
const R = (...hands: [string, string][]): Combo[] => hands.map(cards => ({ cards, w: 1 }));

describe("bon bluff : tu retires ses mains qui paient", () => {
  // river avec trois cœurs ; sa range : 5 couleurs et 3 top paires (paient), 3 mains sans paire (se couchent)
  const board = ["Kh", "9h", "4h", "2c", "7d"];
  const villain = R(["Ah", "Qh"], ["Ah", "Jh"], ["Ah", "Th"], ["Qh", "Jh"], ["Jh", "Th"],
    ["Ks", "Qs"], ["Kd", "Qd"], ["Kc", "Jc"],
    ["Qs", "Js"], ["Js", "Ts"], ["8s", "6s"]);

  it("l'as de cœur lui retire 3 de ses 5 couleurs : bon bluff, il paie moins souvent", () => {
    const r = bluffBlockers({ hero: ["Ah", "3s"], board, villain, betPct: 75 })!;
    expect(r.verdict).toBe("bon");
    expect(r.callBefore).toBeCloseTo(8 / 11, 3);
    expect(r.callAfter).toBeCloseTo(5 / 8, 3);
    expect(r.blockedCalls).toBeCloseTo(3 / 8, 3);
    expect(r.blockedFolds).toBe(0);
    expect(r.callKinds[0]).toMatchObject({ kind: "couleurs", blocked: 3, of: 5 });
  });
});

describe("mauvais bluff : tu retires ses mains qui se couchent", () => {
  // river K-Q-7-2-3 : ses V-10 (tirage quinte ouvert à la turn) ont raté et se couchent
  const board = ["Kh", "Qd", "7c", "2s", "3h"];
  const villain = R(["Jc", "Ts"], ["Js", "Tc"], ["Jd", "Tc"], ["Jc", "Td"], ["Jh", "Th"], ["Js", "Ts"],
    ["Ks", "Js"], ["Kd", "Jd"], ["7s", "7d"], ["Qs", "Qh"]);

  it("V-10 lui retire 4 de ses 6 quintes ratées : mauvais bluff", () => {
    const r = bluffBlockers({ hero: ["Jc", "Tc"], board, villain, betPct: 75 })!;
    expect(r.verdict).toBe("mauvais");
    expect(r.blockedCalls).toBe(0);
    expect(r.blockedFolds).toBeCloseTo(4 / 6, 3);
    expect(r.foldKinds[0].kind).toBe("tirages ratés");
  });
});

describe("neutre", () => {
  it("une main qui ne retire rien : neutre, il paie aussi souvent", () => {
    const board = ["Kh", "9h", "4h", "2c", "7d"];
    const villain = R(["Ah", "Qh"], ["Ks", "Qs"], ["Qs", "Js"], ["8s", "6s"]);
    const r = bluffBlockers({ hero: ["5c", "3d"], board, villain, betPct: 50 })!;
    expect(r.verdict).toBe("neutre");
    expect(r.callAfter).toBeCloseTo(r.callBefore, 6);
  });
});

describe("ce qui paie dépend de la taille de ta mise (river)", () => {
  // une paire moyenne (le 9) et une main sans paire
  const board = ["Kh", "9h", "4h", "2c", "7d"];
  const villain = R(["9s", "8s"], ["6s", "5s"]);
  it.each([[33, 0.5], [60, 0.25], [75, 0]])("mise de %i %% : il paie %f du temps", (pct, share) => {
    expect(bluffBlockers({ hero: ["Qc", "3d"], board, villain, betPct: pct })!.callBefore).toBeCloseTo(share, 6);
  });
  it("top paire et mieux paient toujours, même contre une grosse mise", () => {
    expect(bluffBlockers({ hero: ["Qc", "3d"], board, villain: R(["Ks", "5s"]), betPct: 150 })!.callBefore).toBe(1);
  });
});

describe("à la turn", () => {
  it("un tirage de 8 outs et plus paie, une main sans rien se couche", () => {
    const r = bluffBlockers({ hero: ["Qc", "3d"], board: ["Kh", "9h", "4c", "2d"], villain: R(["Qh", "Jh"], ["8s", "6s"]), betPct: 66 })!;
    expect(r.callBefore).toBeCloseTo(0.5, 6);
  });
});

describe("pas de résultat", () => {
  it("au flop, sans tes deux cartes, ou sans range", () => {
    expect(bluffBlockers({ hero: ["Ah", "3s"], board: ["Kh", "9h", "4h"], villain: R(["Ks", "Qs"]), betPct: 50 })).toBeNull();
    expect(bluffBlockers({ hero: ["Ah"], board: ["Kh", "9h", "4h", "2c"], villain: R(["Ks", "Qs"]), betPct: 50 })).toBeNull();
    expect(bluffBlockers({ hero: ["Ah", "3s"], board: ["Kh", "9h", "4h", "2c"], villain: [], betPct: 50 })).toBeNull();
  });
});
