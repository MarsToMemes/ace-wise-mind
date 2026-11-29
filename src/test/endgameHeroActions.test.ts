import { describe, it, expect } from "vitest";
import { solveEndgame } from "@/engines/endgame/solve";
import { expandRange } from "@/engines/rangeVsRange";
import { parseRangeText } from "@/engines/myRanges";
import { CASH_RAKE } from "@/core/rake";

// D47, étape 3c — Le solveur de fin de main rend aussi l'action principale de chaque main de ta range au point où tu
// joues : la page s'en sert pour rejouer tes décisions passées prises avec le solveur.
const board = ["Kh", "8d", "4c", "2s", "Jh"];
const R = (t: string) => expandRange(parseRangeText(t), board);
const inp = {
  street: "River" as const, board, startPot: 12, stack: 94, ranges: [R("22-99,A2s-AJs,K5s-KJs,QJs,JTs,T9s,98s,A8o-AJo,KTo-KJo"), R("88+,A9s+,KTs+,QJs,AJo+,KQo,65s")] as [ReturnType<typeof R>, ReturnType<typeof R>],
  hero: 0 as const, heroCards: ["Kd", "Td"] as [string, string], path: [], rake: CASH_RAKE, maxIter: 300, timeBudgetMs: 1e9,
};
const key = (a: string, b: string) => (a < b ? a + b : b + a);

describe("solveur : action principale de chaque main de ta range (D47, 3c)", () => {
  it("une action par main de ta range ; pour ta main, la plus jouée de ce qui est affiché", () => {
    const r = solveEndgame(inp)!;
    expect(r.heroActions).toBeDefined();
    expect(Object.keys(r.heroActions!).length).toBe(r.combos[0]);
    const shown = r.actions.reduce((b, x) => (x.freq > b.freq ? x : b));
    expect(r.heroActions![key("Kd", "Td")]).toBe(shown.kind);
  });

  it("le conseil affiché pour ta main ne change pas (mêmes fréquences, mêmes EV)", () => {
    const a = solveEndgame(inp)!, b = solveEndgame(inp)!;
    expect(b.actions).toEqual(a.actions);
    expect(b.exploitPct).toBe(a.exploitPct);
  });
});
