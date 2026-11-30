import { describe, it, expect, beforeAll } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { setSolverBaseGame, type SolverGame } from "@/engines/solverSpots";
import { pastHeroNodes, type PageFixed } from "@/lib/selfRangePage";
import { postflopContext } from "@/lib/postflopContext";
import type { PlayerAction } from "@/components/ActionMenu";

// D62 — la défense minimale (D46) ne s'applique plus quand l'adversaire relance à tapis par-dessus ta propre mise sur la
// même street : ces relances sont presque toujours des mains fortes. Tu paies alors seulement si ta main reste rentable
// contre les 20 % les plus forts de sa range (D48). Cas réel (mains du 30 nov.) : K♦9♠ en BB, board K♠8♥2♠3♦Q♣, tu
// mises 19,5 à la river, UTG relance à tapis (il avait K♥Q♥) : la défense minimale disait CALL (75e centile, défendre 69 %).
const g = JSON.parse(readFileSync(join(process.cwd(), "public/solver/cash100.json"), "utf8")) as SolverGame;
beforeAll(() => setSolverBaseGame(g));
const A = (seatIdx: number, street: PlayerAction["street"], type: PlayerAction["type"], amountBB = 0): PlayerAction => ({ seatIdx, street, type, amountBB });
// bouton au siège 1 : SB 2, BB 3 (toi), UTG 4, MP 5, CO 0
const POS = ["CO", "BTN", "SB", "BB", "UTG", "MP"];
const PRE = [A(4, "Preflop", "Raise", 2.5), A(5, "Preflop", "Call", 2.5), A(0, "Preflop", "Call", 2.5), A(1, "Preflop", "Fold"), A(2, "Preflop", "Fold"),
  A(3, "Preflop", "Call", 1.5), A(3, "Flop", "Check"), A(4, "Flop", "Bet", 3.5), A(5, "Flop", "Call", 3.5), A(0, "Flop", "Fold"), A(3, "Flop", "Call", 3.5),
  A(3, "Turn", "Bet", 14), A(4, "Turn", "Call", 14), A(5, "Turn", "Fold")];
const BOARD = ["Ks", "8h", "2s", "3d", "Qc"];
/** Le conseil de la page à ta décision de la river (range des règles de ligne, comme pendant le calcul de ta vraie range). */
function adviceAt(river: PlayerAction[], hole: string[]) {
  const fixed: PageFixed = { positions: POS, tableSize: 6, userIdx: 3, position: "BB",
    exploit: { villainSeat: null, villainFile: null, realOpponents: 1 }, exploitMode: false, folded: Array(6).fill(false), analyzerMode: "cash" };
  const stacks = [100, 100, 100, 78.45, 100, 100];
  const live = { tableSize: 6, dealerIdx: 1, userIdx: 3, stacks, hole, board: BOARD, actions: [...PRE, ...river, A(3, "River", "Fold")], folded: Array(6).fill(false), shown: {} };
  const n = pastHeroNodes(live as never, fixed, { tracked: true, stack: 78.45, potTyped: 0, callTyped: 0 });
  return postflopContext({ ...n[n.length - 1].input, skipEndgame: true } as never)!.advice;
}

describe("défense minimale face à une relance à tapis par-dessus ta mise (D62)", () => {
  it("ta main K♦9♠ : tu mises, il relance à tapis → plus de défense minimale ; 0 % contre le haut de sa range → FOLD", () => {
    const a = adviceAt([A(3, "River", "Bet", 19.5), A(4, "River", "Raise", 78.5)], ["Kd", "9s"]);
    expect(a.verb).toBe("FOLD");
    expect(a.defense?.call).toBe(false);
    expect(a.reasons[0]).toMatch(/relance à tapis par-dessus ta mise/);
  });
  it("même ligne avec un brelan (8♦8♣) : rentable contre le haut de sa range → CALL", () => {
    const a = adviceAt([A(3, "River", "Bet", 19.5), A(4, "River", "Raise", 78.5)], ["8d", "8c"]);
    expect(a.defense?.strong).toBe(true);
    expect(a.verb).toBe("CALL");
  });
  it("tapis qui n'est pas une relance sur ta mise (tu checkes, il fait tapis) → la défense minimale s'applique toujours", () => {
    const a = adviceAt([A(3, "River", "Check"), A(4, "River", "Bet", 78.5)], ["Kd", "9s"]);
    expect(a.defense?.inTop).toBe(true);
    expect(a.defense?.call).toBe(true);
    expect(a.verb).toBe("CALL");
  });
});
