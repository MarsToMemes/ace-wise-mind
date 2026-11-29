import { describe, it, expect } from "vitest";
import { SelfRangeTracker, selfRange } from "@/engines/selfRange";
import { expandRange } from "@/engines/rangeVsRange";
import { parseRangeText } from "@/engines/myRanges";

// D47 — Ta vraie range : ta range de départ, puis chacune de tes décisions passées rejouée pour chaque main (on garde
// les mains avec lesquelles tu aurais fait exactement ce que tu as fait). Ce que l'exploiteur du banc B3 suit.
type V = { board: string[]; street: string };
const flop = ["Ks", "9d", "4c"], turn = [...flop, "7h"];
const start = expandRange(parseRangeText("AA,KK,QQ,AK,KQs,98s,76s,54s"), []);
// une stratégie jouet : au flop, mise avec une paire ou mieux (sinon check) ; à la turn, mise avec deux paires ou mieux
const pairOrBetter = (h: string[], b: string[]) => new Set([...h, ...b].map(c => c[0])).size < h.length + b.length;
const policy = (v: V, hands: [string, string][]) => hands.map(h => {
  const strong = v.street === "Flop" ? pairOrBetter(h, v.board) : h[0][0] === h[1][0] && v.board.some(c => c[0] === h[0][0]);
  return strong ? "bet" : "check";
});

describe("vraie range (D47)", () => {
  it("garde exactement les mains qui auraient fait les actions jouées, cartes du board retirées", () => {
    const t = new SelfRangeTracker<V>(start, policy, v => v.board);
    const r1 = t.add({ board: flop, street: "Flop" }, "check");
    expect(r1.every(c => !policy({ board: flop, street: "Flop" }, [c.cards]).includes("bet"))).toBe(true);
    expect(r1.some(c => c.cards.join("").includes("K"))).toBe(false);      // toute main avec un roi a une paire : misée
    expect(r1.length).toBeGreaterThan(0);
    for (const c of r1) expect(c.cards.some(x => flop.includes(x))).toBe(false);
  });

  it("au fil de la main (une décision de plus à la fois) = tout recalculer depuis le départ", () => {
    const past = [{ view: { board: flop, street: "Flop" }, key: "bet" }, { view: { board: turn, street: "Turn" }, key: "check" }];
    const t = new SelfRangeTracker<V>(start, policy, v => v.board);
    for (const p of past) t.add(p.view, p.key);
    expect(t.range).toEqual(selfRange(start, past, policy, v => v.board));
    expect(t.calls).toBeGreaterThan(0);
  });

  it("aucune main ne fait l'action jouée (stratégie qui a changé) : la range précédente est gardée, et c'est signalé", () => {
    const t = new SelfRangeTracker<V>(start, () => [], v => v.board);
    const before = t.range.length;
    const r = t.add({ board: flop, street: "Flop" }, "raise:999");
    expect(r.length).toBe(before - start.filter(c => c.cards.some(x => flop.includes(x))).length);
    expect(t.inconsistent).toBe(1);
  });
});
