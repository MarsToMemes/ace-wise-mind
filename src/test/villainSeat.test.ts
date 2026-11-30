import { describe, it, expect } from "vitest";
import { pastHeroNodes, type PageFixed } from "@/lib/selfRangePage";
import { postflopContext } from "@/lib/postflopContext";
import type { PlayerAction } from "@/components/ActionMenu";

// S3b — l'adversaire du solveur tête-à-tête. Quand il n'a jamais misé ni relancé de la main, la page le cherchait parmi
// « le premier joueur qui a agi », sans écarter ceux qui s'étaient couchés : elle prenait par exemple UTG (couché au
// préflop) et croyait qu'un autre joueur agissait (AUTRES_JOUEURS_ACTIFS, 4,8 % des spots du corpus S2, D53).
const A = (seatIdx: number, street: PlayerAction["street"], type: PlayerAction["type"], amountBB = 0): PlayerAction => ({ seatIdx, street, type, amountBB });
const POS = ["BTN", "SB", "BB", "UTG", "MP", "CO"];
function contextAt(acts: PlayerAction[], board: string[], userIdx: number, hole = ["Ah", "Qd"]) {
  const street = (board.length === 4 ? "Turn" : "River") as PlayerAction["street"];
  const fixed: PageFixed = { positions: POS, tableSize: 6, userIdx, position: POS[userIdx],
    exploit: { villainSeat: null, villainFile: null, realOpponents: 1 }, exploitMode: false, folded: Array(6).fill(false), analyzerMode: "cash" };
  const live = { tableSize: 6, dealerIdx: 0, userIdx, stacks: Array(6).fill(100), hole, board, actions: [...acts, A(userIdx, street, "Fold")], folded: Array(6).fill(false), shown: {} };
  const n = pastHeroNodes(live as never, fixed, { tracked: true, stack: 100, potTyped: 0, callTyped: 0 });
  return postflopContext({ ...n[n.length - 1].input, skipEndgame: false } as never)!;
}
// UTG, MP, CO couchés ; BTN (toi) ouvre, SB couché, BB paie ; check partout ; river : BB checke, à toi
const LINE = [A(3, "Preflop", "Fold"), A(4, "Preflop", "Fold"), A(5, "Preflop", "Fold"), A(0, "Preflop", "Raise", 2.5), A(1, "Preflop", "Fold"),
  A(2, "Preflop", "Call", 1.5), A(2, "Flop", "Check"), A(0, "Flop", "Check"), A(2, "Turn", "Check"), A(0, "Turn", "Check"), A(2, "River", "Check")];

describe("adversaire du solveur tête-à-tête (S3b)", () => {
  it("adversaire qui n'a jamais misé (BB qui paie puis checke) : le solveur part, contre la BB", () => {
    const c = contextAt(LINE, ["Ks", "9d", "4c", "7h", "2s"], 0);
    expect(c.endgameSkip).toBeNull();
    expect(c.endgame).not.toBeNull();
    // la BB parle en premier après le flop : le solveur la met en joueur 0, toi en joueur 1
    expect(c.endgame!.hero).toBe(1);
    expect(c.endgame!.path).toEqual([{ player: 0, kind: "check", to: 0 }]);
  });
  it("même chose à la turn (BB checke, à toi)", () => {
    const c = contextAt(LINE.slice(0, 9), ["Ks", "9d", "4c", "7h"], 0);
    expect([c.endgameSkip, c.endgame?.hero]).toEqual([null, 1]);
  });
  it("relanceur préflop qui se couche ensuite (UTG ouvre, BTN 3-bet, UTG se couche) n'est pas pris pour l'adversaire", () => {
    const acts = [A(3, "Preflop", "Raise", 2.5), A(4, "Preflop", "Fold"), A(5, "Preflop", "Fold"), A(0, "Preflop", "Raise", 7.5), A(1, "Preflop", "Fold"),
      A(2, "Preflop", "Call", 6.5), A(3, "Preflop", "Fold"), A(2, "Flop", "Check"), A(0, "Flop", "Check"), A(2, "Turn", "Check")];
    const c = contextAt(acts, ["Ks", "9d", "4c", "7h"], 0);
    expect([c.endgameSkip, c.endgame?.hero]).toEqual([null, 1]);
  });
});
