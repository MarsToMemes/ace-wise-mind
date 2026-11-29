import { describe, it, expect } from "vitest";
import { pastHeroNodes, selfRangeOnPage, selfRangeSync, selfStart, adviceKind, actionKind, type PageFixed } from "@/lib/selfRangePage";
import { postflopContext } from "@/lib/postflopContext";
import type { PlayerAction } from "@/components/ActionMenu";
import type { LiveHand } from "@/lib/liveHand";

// D47, étape 3b — Ta vraie range sur la page : tes décisions passées (flop, turn) rejouées avec le conseil de la page.
const A = (seatIdx: number, street: PlayerAction["street"], type: PlayerAction["type"], amountBB = 0): PlayerAction => ({ seatIdx, street, type, amountBB } as PlayerAction);
// BTN (toi, siège 0) ouvre, la BB paie ; flop K♠9♦4♣ : la BB checke, tu checkes ; turn 7♠ : la BB mise 4
const actions = [A(3, "Preflop", "Fold"), A(4, "Preflop", "Fold"), A(5, "Preflop", "Fold"), A(0, "Preflop", "Raise", 2.5), A(1, "Preflop", "Fold"), A(2, "Preflop", "Call", 2.5),
  A(2, "Flop", "Check"), A(0, "Flop", "Check"), A(2, "Turn", "Bet", 4)];
const live = (hole: string[], acts = actions, board = ["Ks", "9d", "4c", "7s"]): LiveHand =>
  ({ tableSize: 6, dealerIdx: 0, userIdx: 0, stacks: Array(6).fill(100), hole, board, actions: acts, folded: Array(6).fill(false), shown: {} } as never);
const fixed: PageFixed = {
  positions: ["BTN", "SB", "BB", "UTG", "MP", "CO"], tableSize: 6, userIdx: 0, position: "BTN",
  exploit: { villainSeat: null, villainFile: null, realOpponents: 1 }, exploitMode: false, folded: Array(6).fill(false), analyzerMode: "cash",
};
const sv = { tracked: true, stack: 100, potTyped: 0, callTyped: 0 };

describe("vraie range sur la page (D47, étape 3b)", () => {
  it("type d'action : conseil et action saisie comparés par leur type (check, mise, call, relance, fold)", () => {
    const adv = (action: string) => ({ action } as never);
    expect(adviceKind(adv("fold"), 0)).toBe("check");
    expect(adviceKind(adv("fold"), 3)).toBe("fold");
    expect(adviceKind(adv("block"), 0)).toBe("bet");
    expect(adviceKind(adv("raise"), 3)).toBe("raise");
    expect(adviceKind(adv("jam"), 3, false)).toBe("call");
    expect(actionKind(A(0, "Flop", "Raise", 9))).toBe("raise");
  });

  it("tes décisions passées : seulement les tiennes, après le flop ; aucune à ta première décision du flop", () => {
    expect(pastHeroNodes(live(["Kh", "7h"]), fixed, sv).map(n => [n.action.street, n.action.type])).toEqual([["Flop", "Check"]]);
    expect(pastHeroNodes(live(["Kh", "7h"], actions.slice(0, 7), ["Ks", "9d", "4c"]), fixed, sv)).toEqual([]);
  });

  it("garde exactement les mains avec lesquelles le conseil aurait checké ce flop ; ta main hors range est signalée", async () => {
    const l = live(["Kh", "7h"]);
    const ctx = postflopContext({ ...pastHeroNodes(l, fixed, sv)[0].input, skipEndgame: true })!;
    const nodes = pastHeroNodes(l, fixed, sv);
    let ticks = 0;
    const r = (await selfRangeOnPage(ctx.heroStart, nodes, { onProgress: () => { ticks++; } }))!;
    expect(r.nodes).toBe(1);
    expect(r.range.length).toBeGreaterThan(0);
    expect(r.range.length).toBeLessThan(ctx.heroStart.filter(c => !c.cards.some(x => ["Ks", "9d", "4c"].includes(x))).length);
    // chaque main gardée : le conseil de la page à ce moment-là (avec la range de départ) est bien « check »
    for (const c of r.range.slice(0, 25)) {
      const a = postflopContext({ ...nodes[0].input, hole: c.cards, heroRangeOverride: ctx.heroStart })!.advice;
      expect(adviceKind(a, 0)).toBe("check");
    }
    // K7 sur K94 : le conseil misait (80 %) ; l'avoir checké sort ta main de la range, et c'est signalé
    expect(r.heroInRange).toBe(false);
    expect(ticks).toBeGreaterThan(3);                                   // calcul rendu au navigateur par morceaux
  }, 60000);

  it("le calcul s'arrête si la main change", async () => {
    const l = live(["Kh", "7h"]);
    const nodes = pastHeroNodes(l, fixed, sv);
    const start = postflopContext({ ...nodes[0].input, skipEndgame: true })!.heroStart;
    let stop = false;
    const p = selfRangeOnPage(start, nodes, { cancelled: () => stop, onProgress: () => { stop = true; } });
    expect(await p).toBeNull();
  }, 60000);

  it("version synchrone (banc d'essai) : même cœur, même range que la page", async () => {
    const l = live(["Kh", "7h"]);
    const nodes = pastHeroNodes(l, fixed, sv);
    const start = postflopContext({ ...nodes[0].input, skipEndgame: true })!.heroStart;
    const a = (await selfRangeOnPage(start, nodes, { currentStreet: "Turn" }))!;
    const b = selfRangeSync(start, nodes, "Turn");
    expect(b).toEqual(a);
  }, 60000);

  it("ta range de départ est celle du flop : ta décision du flop est rejouée de la même façon à la turn et à la river", () => {
    // flop check-check, turn check-check, river : la décision du flop rejouée à la turn puis à la river
    const acts = [...actions.slice(0, 8), A(2, "Turn", "Check"), A(0, "Turn", "Check"), A(2, "River", "Bet", 3)];
    const atTurn = pastHeroNodes(live(["Kh", "7h"], acts.slice(0, 9), ["Ks", "9d", "4c", "7s"]), fixed, sv);
    const atRiver = pastHeroNodes(live(["Kh", "7h"], acts, ["Ks", "9d", "4c", "7s", "2h"]), fixed, sv);
    const ids = (cs: { cards: string[] }[]) => cs.map(c => c.cards.join("")).sort();
    expect(ids(selfStart(atRiver)!)).toEqual(ids(selfStart(atTurn)!));
    const flopTurn = selfRangeSync(selfStart(atTurn)!, atTurn.slice(0, 1)).range;
    const flopRiver = selfRangeSync(selfStart(atRiver)!, atRiver.slice(0, 1)).range;
    expect(ids(flopRiver)).toEqual(ids(flopTurn));
    // au flop (aucune décision passée), la page conseillait avec cette même range de départ
    const flopCtx = postflopContext({ ...atTurn[0].input, skipEndgame: true })!;
    expect(ids(selfStart(atTurn)!)).toEqual(ids(flopCtx.heroStart));
  }, 60000);
});
