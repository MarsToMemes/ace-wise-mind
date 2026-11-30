import { describe, it, expect } from "vitest";
import { pastHeroNodes, type PageFixed } from "@/lib/selfRangePage";
import { postflopContext } from "@/lib/postflopContext";
import type { PlayerAction } from "@/components/ActionMenu";

// S6b — quand des joueurs se sont couchés et qu'il n'en reste que deux dans la main rejouée, le solveur tête-à-tête part
// (ranges mises à jour par la ligne de chacun), même si la page comptait plus d'adversaires (joueur marqué « Couché » sur
// la table sans action saisie) : avant, la page restait sur le conseiller (COMPTE_JOUEURS_DIVERGE).
const A = (seatIdx: number, street: PlayerAction["street"], type: PlayerAction["type"], amountBB = 0): PlayerAction => ({ seatIdx, street, type, amountBB });
const POS = ["BTN", "SB", "BB", "UTG", "MP", "CO"];
// UTG ouvre, CO paie, BB paie ; flop check partout ; à la turn le CO est marqué « Couché » sur la table (sans action)
const ACTS = [A(3, "Preflop", "Raise", 2.5), A(4, "Preflop", "Fold"), A(5, "Preflop", "Call", 2.5), A(0, "Preflop", "Fold"), A(1, "Preflop", "Fold"),
  A(2, "Preflop", "Call", 1.5), A(2, "Flop", "Check"), A(3, "Flop", "Check"), A(5, "Flop", "Check")];
function ctx(folded: boolean[], realOpponents: number) {
  const fixed: PageFixed = { positions: POS, tableSize: 6, userIdx: 2, position: "BB",
    exploit: { villainSeat: null, villainFile: null, realOpponents }, exploitMode: false, folded, analyzerMode: "cash" };
  const live = { tableSize: 6, dealerIdx: 0, userIdx: 2, stacks: Array(6).fill(100), hole: ["Ah", "Qd"], board: ["Ks", "9d", "4c", "7h"],
    actions: [...ACTS, A(2, "Turn", "Fold")], folded, shown: {} };
  const n = pastHeroNodes(live as never, fixed, { tracked: true, stack: 100, potTyped: 0, callTyped: 0 });
  const inp = n[n.length - 1].input;
  return postflopContext({ ...inp, folded, liveHand: { ...inp.liveHand, folded }, exploit: { ...inp.exploit, realOpponents }, skipEndgame: false } as never)!;
}

describe("du multiway au tête-à-tête (S6b)", () => {
  it("CO marqué couché : il reste toi et UTG → solveur tête-à-tête contre UTG", () => {
    const c = ctx([false, false, false, false, false, true], 2);
    expect(c.endgameSkip).toBeNull();
    expect(c.endgame).not.toBeNull();
    expect(c.endgame!.hero).toBe(0);   // la BB parle en premier
  });
  it("trois joueurs encore dans le coup → pas de solveur tête-à-tête (multiway)", () => {
    const c = ctx(Array(6).fill(false), 2);
    expect(c.endgame).toBeNull();
    expect(c.endgameSkip).toBe("MULTIWAY");
  });
});
