import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { postflopContext, type PostflopContextInput } from "@/lib/postflopContext";
import { trackPot } from "@/lib/potTracker";
import type { PlayerAction } from "@/components/ActionMenu";

// D47, étape 3a — Le calcul de la décision après le flop sort de la page (postflopContext) : la page l'appelle, le banc
// et la vraie range pourront l'appeler aussi. Comportement inchangé (contrôlé par les captures de la page avant / après).
const positions = ["BTN", "SB", "BB", "UTG", "MP", "CO"];
const A = (seatIdx: number, street: PlayerAction["street"], type: PlayerAction["type"], amountBB = 0): PlayerAction => ({ seatIdx, street, type, amountBB } as PlayerAction);
const pre = [A(3, "Preflop", "Fold"), A(4, "Preflop", "Fold"), A(5, "Preflop", "Fold"), A(0, "Preflop", "Raise", 2.5), A(1, "Preflop", "Fold"), A(2, "Preflop", "Call", 2.5)];
const base = (actions: PlayerAction[], street: string, board: string[], toCall: number, pot: number): PostflopContextInput => {
  const potOpts = { startPot: 0, blinds: { sb: 0.5, bb: 1, sbSeat: 1, bbSeat: 2 } } as never;
  return {
    currentStreet: street, hole: ["Kh", "7h"], board, positions, tableSize: 6, userIdx: 0, position: "BTN",
    exploit: { villainSeat: null, villainFile: null, realOpponents: 1 }, exploitMode: false,
    actionHistory: actions, folded: [false, true, false, true, true, true], dynamicPot: pot, userToCall: toCall, effStack: 100, effLeft: 97.5,
    stakes: { canRaise: toCall < 97.5 }, currentBet: toCall, minRaiseTo: null, potState: trackPot(actions, potOpts), potOpts, analyzerMode: "cash",
    liveHand: { stacks: Array(6).fill(100) } as never,
  };
};

describe("postflopContext (D47, étape 3a)", () => {
  it("la page passe par postflopContext (plus de calcul en double dans Index.tsx)", () => {
    const page = readFileSync(join(process.cwd(), "src/pages/Index.tsx"), "utf8");
    expect(page).toMatch(/postflopContext\(\{/);
    expect(page).not.toMatch(/advisePostflop\(/);
  });

  it("rien avant le flop ; au flop, un conseil et la source des ranges", () => {
    expect(postflopContext(base(pre, "Preflop", [], 1, 1.5))).toBeNull();
    const r = postflopContext(base(pre, "Flop", ["Ks", "9d", "4c"], 0, 5.5))!;
    expect(r.advice.action).toBeTruthy();
    expect(r.endgame).toBeNull();
    expect(r.rangeSource).toBe("situations types");                 // sans bibliothèque chargée
  });

  it("face à un tapis en tête-à-tête au flop : la défense minimale décide (comme sur la page)", () => {
    const acts = [...pre, A(2, "Flop", "Raise", 97.5)];
    const r = postflopContext(base(acts, "Flop", ["Ks", "9d", "4c"], 97.5, 103))!;
    expect(r.advice.defense).toBeDefined();
    expect(r.advice.reasons[0]).toMatch(/défense minimale/);
  });
});
