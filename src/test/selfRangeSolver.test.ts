import { describe, it, expect } from "vitest";
import { pastHeroNodes, selfRangeOnPage, rememberSolver, nodeKey, type PageFixed } from "@/lib/selfRangePage";
import { postflopContext } from "@/lib/postflopContext";
import { allInDefense } from "@/engines/allInDefense";
import type { PlayerAction } from "@/components/ActionMenu";
import type { LiveHand } from "@/lib/liveHand";

// D47, étape 3c — Le solveur reçoit ta vraie range du début de la street ; tes décisions passées prises avec le solveur
// sont rejouées avec sa stratégie gardée en mémoire (garde-fou D46 compris), sinon avec le conseiller.
const A = (seatIdx: number, street: PlayerAction["street"], type: PlayerAction["type"], amountBB = 0): PlayerAction => ({ seatIdx, street, type, amountBB } as PlayerAction);
const pre = [A(3, "Preflop", "Fold"), A(4, "Preflop", "Fold"), A(5, "Preflop", "Fold"), A(0, "Preflop", "Raise", 2.5), A(1, "Preflop", "Fold"), A(2, "Preflop", "Call", 2.5)];
const fixed: PageFixed = {
  positions: ["BTN", "SB", "BB", "UTG", "MP", "CO"], tableSize: 6, userIdx: 0, position: "BTN",
  exploit: { villainSeat: null, villainFile: null, realOpponents: 1 }, exploitMode: false, folded: Array(6).fill(false), analyzerMode: "cash",
};
const sv = { tracked: true, stack: 100, potTyped: 0, callTyped: 0 };
const live = (acts: PlayerAction[], board: string[], hole = ["Kh", "7h"]): LiveHand =>
  ({ tableSize: 6, dealerIdx: 0, userIdx: 0, stacks: Array(6).fill(100), hole, board, actions: acts, folded: Array(6).fill(false), shown: {} } as never);

describe("solveur et vraie range (D47, étape 3c)", () => {
  it("le solveur reçoit ta vraie range du début de la street, pas celle des règles de ligne", () => {
    // turn : la BB mise, à toi (le solveur de fin de main est demandé)
    const acts = [...pre, A(2, "Flop", "Check"), A(0, "Flop", "Check"), A(2, "Turn", "Bet", 4)];
    const l = live(acts, ["Ks", "9d", "4c", "7s"]);
    const input = { ...fixed, ...pastHeroNodes(l, fixed, sv)[0].input, currentStreet: "Turn", board: l.board, actionHistory: acts, skipEndgame: false };
    const plain = postflopContext(input as never)!;
    const mine = plain.heroStart.slice(0, 40);
    const withSelf = postflopContext({ ...input, heroRangeStreetStart: mine } as never)!;
    expect(withSelf.endgame).not.toBeNull();
    const heroRange = withSelf.endgame!.ranges[withSelf.endgame!.hero];
    expect(heroRange.length).toBeLessThanOrEqual(mine.length);
    expect(heroRange.every(c => mine.some(m => m.cards.join("") === c.cards.join("")))).toBe(true);
  });

  it("décision passée prise avec le solveur : sa stratégie en mémoire est suivie, garde-fou D46 compris", async () => {
    // turn : la BB fait tapis, tu paies ; le solveur avait dit « fold » pour toutes les mains : le garde-fou fait payer le haut de ta range
    const acts = [...pre, A(2, "Flop", "Check"), A(0, "Flop", "Check"), A(2, "Turn", "Raise", 97.5), A(0, "Turn", "Call", 97.5)];
    const l = live(acts, ["Ks", "9d", "4c", "7s", "2h"], ["9h", "9c"]);
    const nodes = pastHeroNodes(l, fixed, sv);
    const turn = nodes.find(n => n.input.currentStreet === "Turn")!;
    const start = postflopContext({ ...nodes[0].input, skipEndgame: true })!.heroStart;
    // la range au moment de la turn (après le check du flop), pour remplir la mémoire comme l'aurait fait le solveur
    const before = (await selfRangeOnPage(start, nodes.slice(0, 1)))!.range;
    const allFold: Record<string, string> = {};
    for (const c of before) allFold[c.cards[0] < c.cards[1] ? c.cards[0] + c.cards[1] : c.cards[1] + c.cards[0]] = "fold";
    rememberSolver(nodeKey("Turn", turn.input.board, turn.input.actionHistory), allFold);
    const r = (await selfRangeOnPage(start, nodes, { currentStreet: "River" }))!;
    expect(r.solverNodes).toBe(1);
    expect(r.range.length).toBeGreaterThan(0);
    for (const c of r.range) expect(allInDefense(c.cards, before, turn.input.board, turn.input.dynamicPot, turn.input.userToCall).inTop).toBe(true);
    // range du début de la river : celle d'après ta décision de la turn (la river elle-même n'a pas encore de décision à toi)
    expect(r.streetStart).toEqual(r.range);
  }, 120000);

  it("sans stratégie du solveur en mémoire, la décision est rejouée avec le conseiller (et compte comme telle)", async () => {
    const acts = [...pre, A(2, "Flop", "Check"), A(0, "Flop", "Check"), A(2, "Turn", "Check"), A(0, "Turn", "Check")];
    const l = live(acts, ["Ks", "9d", "4c", "8s", "2h"]);
    const nodes = pastHeroNodes(l, fixed, sv);
    const start = postflopContext({ ...nodes[0].input, skipEndgame: true })!.heroStart;
    const r = (await selfRangeOnPage(start, nodes, { currentStreet: "River" }))!;
    expect(r.nodes).toBe(2);
    expect(r.solverNodes).toBe(0);
  }, 120000);
});
