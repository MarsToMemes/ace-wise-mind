// Ta vraie range sur la page (D47, étape 3b) : tes décisions passées de la main (flop, turn) rejouées pour chaque main
// de ta range de départ, avec le conseil de la page à ce moment-là (postflopContext) ; on garde les mains dont l'action
// principale conseillée a le même type que la tienne (check, mise, call, relance, fold — sans regarder le montant).
// À chaque décision passée, le conseil utilise ta vraie range de ce moment-là : l'ensemble reste cohérent.
// Hypothèse : tu joues comme le site te le conseille ; sinon ta main peut sortir de cette range (signalé).
import type { PlayerAction } from "@/components/ActionMenu";
import type { LiveHand } from "@/lib/liveHand";
import { siteView } from "@/lib/siteView";
import { postflopContext, type PostflopContextInput } from "@/lib/postflopContext";
import type { PostflopAdvice } from "@/engines/postflopAdvisor";
import { SelfRangeTracker } from "@/engines/selfRange";
import type { Combo } from "@/engines/rangeVsRange";

export type ActKind = "fold" | "check" | "call" | "bet" | "raise";

/** Type de l'action principale conseillée, face à ce que tu dois payer. */
export function adviceKind(a: PostflopAdvice, toCallBB: number, canRaise?: boolean): ActKind {
  const facing = toCallBB > 0;
  switch (a.action) {
    case "fold": return facing ? "fold" : "check";
    case "check": return facing ? "call" : "check";
    case "call": return facing ? "call" : "check";
    case "raise": case "checkRaise": return facing ? (canRaise === false ? "call" : "raise") : "check";
    case "jam": return facing ? (canRaise === false ? "call" : "raise") : "bet";
    default: return facing ? "call" : "bet";                 // mises : bet, overbet, donk, probe, delayed, block
  }
}

/** Type d'une action saisie sur la table. */
export const actionKind = (a: PlayerAction): ActKind =>
  a.type === "Fold" ? "fold" : a.type === "Check" ? "check" : a.type === "Call" ? "call" : a.type === "Bet" ? "bet" : "raise";

const STREET_LEN: Record<string, number> = { Flop: 3, Turn: 4, River: 5 };

/** Ce qui ne dépend pas du moment de la main (positions, réglages d'exploit…), pris tel quel sur la page. */
export type PageFixed = Omit<PostflopContextInput, "currentStreet" | "hole" | "board" | "actionHistory" | "dynamicPot" | "userToCall" |
  "effStack" | "effLeft" | "stakes" | "currentBet" | "minRaiseTo" | "potState" | "potOpts" | "liveHand" | "heroRangeOverride" | "skipEndgame">;

export interface PastNode { index: number; action: PlayerAction; input: PostflopContextInput }

/** Tes décisions passées après le flop (flop et turn), avec l'entrée du conseil de la page juste avant chacune. */
export function pastHeroNodes(live: LiveHand, fixed: PageFixed, sv: { tracked: boolean; stack: number; potTyped: number | string; callTyped: number | string }): PastNode[] {
  const out: PastNode[] = [];
  live.actions.forEach((a, index) => {
    if (a.seatIdx !== live.userIdx || (a.street !== "Flop" && a.street !== "Turn")) return;
    const board = live.board.slice(0, STREET_LEN[a.street]);
    if (board.length < STREET_LEN[a.street]) return;
    const liveK: LiveHand = { ...live, board, actions: live.actions.slice(0, index) };
    const v = siteView({ live: liveK, tracked: sv.tracked, stack: sv.stack, potTyped: sv.potTyped, callTyped: sv.callTyped } as never);
    // adversaires encore dans le coup à ce moment-là (approché : ceux qui ont agi sans se coucher)
    const inHand = new Set(liveK.actions.filter(x => x.seatIdx !== live.userIdx && !live.folded[x.seatIdx]).map(x => x.seatIdx));
    for (const x of liveK.actions) if (x.type === "Fold") inHand.delete(x.seatIdx);
    out.push({
      index, action: a,
      input: {
        ...fixed, exploit: { ...fixed.exploit, realOpponents: Math.max(1, inHand.size) },
        currentStreet: a.street, hole: live.hole, board, actionHistory: liveK.actions,
        dynamicPot: v.dynamicPot, userToCall: v.userToCall, effStack: v.effStack, effLeft: v.effLeft, stakes: v.stakes,
        currentBet: v.currentBet, minRaiseTo: v.minRaiseTo, potState: v.potState, potOpts: v.potOpts, liveHand: liveK, skipEndgame: true,
      },
    });
  });
  return out;
}

export interface SelfRangeResult { range: Combo[]; nodes: number; calls: number; inconsistent: number; heroInRange: boolean }

/**
 * Vraie range après tes décisions passées. `yieldEvery` : rend la main au navigateur toutes les N mains (la page ne se
 * fige pas) ; `cancelled` : arrêt si la main change ; `onProgress` : part faite (0..1).
 */
export async function selfRangeOnPage(start: Combo[], nodes: PastNode[], opts: { yieldEvery?: number; cancelled?: () => boolean; onProgress?: (p: number) => void } = {}): Promise<SelfRangeResult | null> {
  const every = opts.yieldEvery ?? 6;
  let done = 0;
  const total = Math.max(1, nodes.length * start.length);
  const pause = () => new Promise<void>(r => setTimeout(r, 0));
  // la stratégie de chaque nœud est calculée ici, main par main, pour pouvoir rendre la main au navigateur
  const tracker = new SelfRangeTracker<PastNode>(start, () => [], n => n.input.board);
  for (const node of nodes) {
    const alive = tracker.alive(node);
    const keys: string[] = [];
    for (let i = 0; i < alive.length; i++) {
      if (opts.cancelled?.()) return null;
      const ctx = postflopContext({ ...node.input, hole: [alive[i].cards[0], alive[i].cards[1]], heroRangeOverride: tracker.range });
      keys.push(ctx ? adviceKind(ctx.advice, node.input.userToCall, node.input.stakes?.canRaise) : "");
      if (++done % every === 0) { opts.onProgress?.(done / total); await pause(); }
    }
    tracker.addKeys(node, actionKind(node.action), keys);
  }
  const hk = (a: string, b: string) => (a < b ? a + b : b + a);
  const hole = nodes[0]?.input.hole ?? [];
  const heroInRange = hole.length === 2 && tracker.range.some(c => hk(c.cards[0], c.cards[1]) === hk(hole[0], hole[1]));
  opts.onProgress?.(1);
  return { range: tracker.range, nodes: nodes.length, calls: tracker.calls, inconsistent: tracker.inconsistent, heroInRange };
}
