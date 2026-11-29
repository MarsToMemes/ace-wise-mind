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
import { allInDefense, isTerminalCall } from "@/engines/allInDefense";

// ------------------------------------------------------------------ mémoire des décisions du solveur (étape 3c)
/** Clé d'un nœud de la main : street, board, actions saisies jusque-là. */
export const nodeKey = (street: string, board: string[], actions: PlayerAction[]) =>
  JSON.stringify([street, board, actions.map(a => [a.seatIdx, a.street, a.type, a.amountBB])]);
const solverMemory = new Map<string, Record<string, string>>();
/** Retient l'action principale du solveur pour chaque main de ta range à ce nœud (rendue par le solveur de fin de main). */
export function rememberSolver(key: string, heroActions: Record<string, string>) {
  solverMemory.set(key, heroActions);
  if (solverMemory.size > 200) solverMemory.delete(solverMemory.keys().next().value as string);
}
export const solverAt = (key: string) => solverMemory.get(key);
const ck = (a: string, b: string) => (a < b ? a + b : b + a);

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

/** Type d'une action du solveur de fin de main (fold, check, call, bet, raise, allin) face à ce que tu dois payer. */
export function solverKind(kind: string, toCallBB: number, canRaise?: boolean): ActKind {
  const facing = toCallBB > 0;
  if (kind === "allin") return facing ? (canRaise === false ? "call" : "raise") : "bet";
  if (kind === "fold") return facing ? "fold" : "check";
  if (kind === "check") return facing ? "call" : "check";
  return kind as ActKind;
}

/** Type d'une action saisie sur la table. */
export const actionKind = (a: PlayerAction): ActKind =>
  a.type === "Fold" ? "fold" : a.type === "Check" ? "check" : a.type === "Call" ? "call" : a.type === "Bet" ? "bet" : "raise";

const STREET_LEN: Record<string, number> = { Flop: 3, Turn: 4, River: 5 };

/** Ce qui ne dépend pas du moment de la main (positions, réglages d'exploit…), pris tel quel sur la page. */
export type PageFixed = Omit<PostflopContextInput, "currentStreet" | "hole" | "board" | "actionHistory" | "dynamicPot" | "userToCall" |
  "effStack" | "effLeft" | "stakes" | "currentBet" | "minRaiseTo" | "potState" | "potOpts" | "liveHand" | "heroRangeOverride" | "skipEndgame">;

export interface PastNode { index: number; action: PlayerAction; input: PostflopContextInput }

/** Tes décisions passées après le flop, avec l'entrée du conseil de la page juste avant chacune. */
export function pastHeroNodes(live: LiveHand, fixed: PageFixed, sv: { tracked: boolean; stack: number; potTyped: number | string; callTyped: number | string }): PastNode[] {
  const out: PastNode[] = [];
  live.actions.forEach((a, index) => {
    if (a.seatIdx !== live.userIdx || a.street === "Preflop") return;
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

/**
 * Ta range de départ pour toute la main : celle du moment de ta première décision du flop (cartes du flop retirées),
 * celle avec laquelle la page t'a conseillé à ce moment-là. Prise sur le board en cours, elle perdrait les mains qui
 * contiennent la turn ou la river : tes décisions passées seraient rejouées avec une autre range que sur le moment.
 */
export function selfStart(nodes: PastNode[]): Combo[] | null {
  return nodes.length ? postflopContext({ ...nodes[0].input, skipEndgame: true })?.heroStart ?? null : null;
}

export interface SelfRangeResult {
  range: Combo[];
  /** Ta vraie range au début de la street en cours (celle que reçoit le solveur, qui rejoue lui-même la street). */
  streetStart: Combo[];
  nodes: number;
  /** Décisions rejouées avec le solveur (sa stratégie gardée en mémoire), les autres avec le conseiller. */
  solverNodes: number;
  calls: number; inconsistent: number; heroInRange: boolean;
}

type SelfOpts = { yieldEvery?: number; cancelled?: () => boolean; onProgress?: (p: number) => void; currentStreet?: string };

/**
 * Cœur du calcul, commun à la page et au banc d'essai : rend la main (yield, part faite 0..1) toutes les `yieldEvery`
 * mains ; `cancelled` : arrêt si la main change (résultat null).
 */
function* selfRangeSteps(start: Combo[], nodes: PastNode[], opts: SelfOpts): Generator<number, SelfRangeResult | null, void> {
  const every = opts.yieldEvery ?? 6;
  let done = 0;
  const total = Math.max(1, nodes.length * start.length);
  // la stratégie de chaque nœud est calculée ici, main par main, pour pouvoir rendre la main au navigateur
  const tracker = new SelfRangeTracker<PastNode>(start, () => [], n => n.input.board);
  const ORDER = ["Flop", "Turn", "River"];
  let streetStart: Combo[] | null = null, solverNodes = 0;
  for (const node of nodes) {
    if (!streetStart && opts.currentStreet && ORDER.indexOf(node.input.currentStreet) >= ORDER.indexOf(opts.currentStreet)) streetStart = tracker.range;
    const alive = tracker.alive(node);
    const keys: string[] = [];
    // décision prise avec le solveur (sa stratégie est en mémoire) : son action principale, garde-fou D46 compris
    const memo = node.input.currentStreet !== "Flop" ? solverAt(nodeKey(node.input.currentStreet, node.input.board, node.input.actionHistory)) : undefined;
    if (memo) solverNodes++;
    const toCall = node.input.userToCall, canRaise = node.input.stakes?.canRaise;
    const terminal = isTerminalCall({ toCallBB: toCall, heroStackBB: node.input.effLeft, canRaise, opponents: 1 });
    for (let i = 0; i < alive.length; i++) {
      if (opts.cancelled?.()) return null;
      const h: [string, string] = [alive[i].cards[0], alive[i].cards[1]];
      const sk = memo?.[ck(h[0], h[1])];
      if (sk) {
        let k = solverKind(sk, toCall, canRaise);
        if (k === "fold" && terminal && allInDefense(h, tracker.range, node.input.board, node.input.dynamicPot, toCall).inTop) k = "call";
        keys.push(k);
      } else {
        const ctx = postflopContext({ ...node.input, hole: h, heroRangeOverride: tracker.range });
        keys.push(ctx ? adviceKind(ctx.advice, toCall, canRaise) : "");
      }
      if (++done % every === 0) yield done / total;
    }
    tracker.addKeys(node, actionKind(node.action), keys);
  }
  const hole = nodes[0]?.input.hole ?? [];
  const heroInRange = hole.length === 2 && tracker.range.some(c => ck(c.cards[0], c.cards[1]) === ck(hole[0], hole[1]));
  return { range: tracker.range, streetStart: streetStart ?? tracker.range, nodes: nodes.length, solverNodes, calls: tracker.calls, inconsistent: tracker.inconsistent, heroInRange };
}

/**
 * Vraie range après tes décisions passées, sur la page. `yieldEvery` : rend la main au navigateur toutes les N mains
 * (la page ne se fige pas) ; `cancelled` : arrêt si la main change ; `onProgress` : part faite (0..1).
 */
export async function selfRangeOnPage(start: Combo[], nodes: PastNode[], opts: SelfOpts = {}): Promise<SelfRangeResult | null> {
  const it = selfRangeSteps(start, nodes, opts);
  for (;;) {
    const s = it.next();
    if (s.done) { if (s.value) opts.onProgress?.(1); return s.value; }
    opts.onProgress?.(s.value as number);
    await new Promise<void>(r => setTimeout(r, 0));
  }
}

/** Même calcul, d'un seul tenant (banc d'essai : aucune page à garder réactive). */
export function selfRangeSync(start: Combo[], nodes: PastNode[], currentStreet?: string): SelfRangeResult {
  const it = selfRangeSteps(start, nodes, { currentStreet, yieldEvery: 1e9 });
  for (;;) { const s = it.next(); if (s.done) return s.value!; }
}
