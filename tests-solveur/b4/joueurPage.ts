// B3, B4 — Le joueur « site » construit sur les fonctions de la page (D47, étape 3d) : chaque vue du banc est traduite en
// main saisie sur la page (sièges, actions enregistrées comme le fait la table : un call = jetons ajoutés, une mise ou
// une relance = montant « à »), puis on appelle ce qu'appelle la page :
//  - siteView (pot, à payer, tapis effectif), postflopContext (conseil et entrée du solveur) ;
//  - ta vraie range (selfRangePage : tes décisions passées rejouées, même cœur que la page) en remplacement de la range
//    des règles de ligne, et ta range du début de la street pour le solveur ;
//  - river : solveur de fin de main (solveEndgame), action la plus jouée par ta main, garde-fou D46 de DecisionVerdict
//    (défense calculée par le conseiller sur ta vraie range) ; stratégie retenue pour les décisions suivantes
//    (rememberSolver), comme la page.
// Écart assumé (comme joueur.ts) : à la turn, la page lance aussi le solveur (jusqu'à 30 s) ; ici, le conseil maison.
// `init(cash, { selfRange: false })` rend la page d'avant D47 (range des règles de ligne), pour comparaison.
import type { PlayerAction } from "@/components/ActionMenu";
import type { LiveHand } from "@/lib/liveHand";
import { siteView } from "@/lib/siteView";
import { postflopContext, type PostflopContextInput } from "@/lib/postflopContext";
import { pastHeroNodes, selfRangeSync, selfStart, rememberSolver, nodeKey, type PageFixed, type PastNode } from "@/lib/selfRangePage";
import { solveEndgame, ENDGAME_LIMITS } from "@/engines/endgame/solve";
import { Solver } from "@/engines/endgame/cfr";
import { setSolverBaseGame } from "@/engines/solverSpots";
import { removeDead } from "@/engines/postflopRanges";
import type { Combo } from "@/engines/rangeVsRange";
import { riverChoice, choiceFromAdvice, type View, type Choice } from "./joueur";

export type { View, Choice };
let SELF = true;
export function init(cash100: unknown, opts: { selfRange?: boolean } = {}) {
  setSolverBaseGame(cash100 as never);
  SELF = opts.selfRange !== false;
}

// ------------------------------------------------------------------ vue du banc → main saisie sur la page
// table du banc : 6 sièges, bouton au siège 3 (UTG 0, MP 1, CO 2, BTN 3, SB 4, BB 5), 100 bb chacun
const SEAT: Record<string, number> = { UTG: 0, MP: 1, CO: 2, BTN: 3, SB: 4, BB: 5 };
const POS = ["UTG", "MP", "CO", "BTN", "SB", "BB"];
const BLIND = [0, 0, 0, 0, 0.5, 1];
const SV = { tracked: true, stack: 100, potTyped: 0, callTyped: 0 };
const r2 = (x: number) => Math.round(x * 100) / 100;

/** Sièges : relanceur, payeur, hors de position (parle en premier après le flop), en position. */
export function seatsOf(v: Pick<View, "pfrPos" | "callPos">) {
  const sp = SEAT[v.pfrPos], sc = SEAT[v.callPos];
  const order = (s: number) => (s - 4 + 6) % 6;
  const oop = order(sp) < order(sc) ? sp : sc;
  return { sp, sc, oop, ip: oop === sp ? sc : sp };
}

/** Actions saisies sur la page pour cette vue (préflop : ouverture à 2,5, call, les autres se couchent). */
export function pageActions(v: View): PlayerAction[] {
  const { sp, sc, oop, ip } = seatsOf(v);
  const out: PlayerAction[] = [];
  for (let s = 0; s < 6; s++) {
    out.push(s === sp ? { seatIdx: s, street: "Preflop", type: "Raise", amountBB: 2.5 }
      : s === sc ? { seatIdx: s, street: "Preflop", type: "Call", amountBB: r2(2.5 - BLIND[s]) }
        : { seatIdx: s, street: "Preflop", type: "Fold", amountBB: 0 });
  }
  let street = "", put: Record<number, number> = {};
  for (const h of v.history) {
    if (h.street !== street) { street = h.street; put = {}; }
    const seat = h.who === 0 ? oop : ip, before = put[seat] ?? 0;
    const type = ({ fold: "Fold", check: "Check", call: "Call", bet: "Bet", raise: "Raise" } as const)[h.kind];
    out.push({ seatIdx: seat, street: h.street, type, amountBB: h.kind === "call" ? r2(h.to - before) : h.kind === "bet" || h.kind === "raise" ? h.to : 0 });
    put[seat] = h.to;
  }
  return out;
}

interface PageState { live: LiveHand; fixed: PageFixed; input: PostflopContextInput }

function stateOfLive(live: LiveHand, fixed: PageFixed, street: string): PageState {
  const s = siteView({ live, ...SV } as never);
  const input = {
    ...fixed, currentStreet: street, hole: live.hole, board: live.board, actionHistory: live.actions,
    dynamicPot: s.dynamicPot, userToCall: s.userToCall, effStack: s.effStack, effLeft: s.effLeft, stakes: s.stakes,
    currentBet: s.currentBet, minRaiseTo: s.minRaiseTo, potState: s.potState, potOpts: s.potOpts, liveHand: live,
  } as PostflopContextInput;
  return { live, fixed, input };
}

const stateCache = new Map<string, PageState>();
const cap = <K, V>(m: Map<K, V>) => { if (m.size > 20000) m.clear(); };

/** La page au moment de cette vue (calculée une fois par situation ; seules tes cartes changent d'une main à l'autre). */
export function pageState(v: View): PageState {
  const k = JSON.stringify([v.pfrPos, v.callPos, v.me, v.street, v.board, v.history]);
  let st = stateCache.get(k);
  if (!st) {
    const { sp, sc, oop, ip } = seatsOf(v);
    const me = v.me === 0 ? oop : ip;
    const folded = POS.map((_, s) => s !== sp && s !== sc);
    const live = { tableSize: 6, dealerIdx: 3, userIdx: me, stacks: Array(6).fill(100), hole: v.hole, board: v.board, actions: pageActions(v), folded, shown: {} } as unknown as LiveHand;
    const fixed = {
      positions: POS, tableSize: 6, userIdx: me, position: POS[me],
      exploit: { villainSeat: -1, villainFile: undefined, realOpponents: 1 }, exploitMode: false, folded, analyzerMode: "cash",
    } as unknown as PageFixed;
    st = stateOfLive(live, fixed, v.street);
    cap(stateCache); stateCache.set(k, st);
  }
  return { live: { ...st.live, hole: v.hole }, fixed: st.fixed, input: { ...st.input, hole: v.hole, liveHand: { ...st.live, hole: v.hole } } };
}

// ------------------------------------------------------------------ vraie range (même cœur que la page)
const keyOf = (a: string, b: string) => (a < b ? a + b : b + a);
interface SelfAt { start: Combo[]; self: { range: Combo[]; streetStart: Combo[] } | null }
const selfCache = new Map<string, SelfAt>(), afterCache = new Map<string, Combo[]>(), startCache = new Map<string, Combo[]>();
const nodeId = (st: PageState) => nodeKey(st.input.currentStreet, st.input.board, st.input.actionHistory);
const pastId = (n: PastNode) => JSON.stringify([nodeKey(n.input.currentStreet, n.input.board, n.input.actionHistory), n.action.seatIdx, n.action.type, n.action.amountBB]);

const stateAt = (st: PageState, n: PastNode) => stateOfLive(n.input.liveHand, { ...st.fixed, exploit: n.input.exploit } as PageFixed, n.input.currentStreet);
const ORDER = ["Flop", "Turn", "River"];

/** Ta range de départ : celle de ta première décision du flop (selfStart, comme la page), une fois par main. */
function startOf(nodes: PastNode[]): Combo[] {
  const k = pastId(nodes[0]);
  let r = startCache.get(k);
  if (!r) { r = selfStart(nodes)!; cap(startCache); startCache.set(k, r); }
  return r;
}

/**
 * Ta vraie range juste après ta décision passée `i` : celle d'après la décision `i − 1` (même cache), puis cette
 * décision rejouée avec le même cœur que la page (selfRangeSync) — même résultat que tout rejouer d'un coup (vérifié par
 * controlePage). Elle ne dépend que de la main jusqu'à cette décision : partagée par toutes les situations qui suivent.
 */
function rangeAfter(st: PageState, nodes: PastNode[], i: number): Combo[] {
  const k = pastId(nodes[i]);
  const hit = afterCache.get(k);
  if (hit) return hit;
  const before = i === 0 ? startOf(nodes) : rangeAfter(st, nodes, i - 1);
  const n = nodes[i];
  // décision de la river : la page l'a prise avec le solveur et en garde la stratégie
  if (n.input.currentStreet === "River") {
    const r = riverNode(stateAt(st, n));
    if (r) rememberSolver(nodeKey("River", n.input.board, n.input.actionHistory), r.heroActions);
  }
  const out = selfRangeSync(before, [n]).range;
  cap(afterCache); afterCache.set(k, out);
  return out;
}

/** Ta range de départ et ta vraie range à ce nœud (elle ne dépend pas de tes cartes : calculée une fois par nœud). */
function selfAt(st: PageState): SelfAt {
  const k = nodeId(st);
  const hit = selfCache.get(k);
  if (hit) return hit;
  const nodes = SELF ? pastHeroNodes(st.live, st.fixed, SV) : [];
  let out: SelfAt;
  if (nodes.length) {
    const range = rangeAfter(st, nodes, nodes.length - 1);
    const j = nodes.findIndex(n => ORDER.indexOf(n.input.currentStreet) >= ORDER.indexOf(st.input.currentStreet));
    const streetStart = j < 0 ? range : j === 0 ? startOf(nodes) : rangeAfter(st, nodes, j - 1);
    out = { start: startOf(nodes), self: { range, streetStart } };
  } else out = { start: postflopContext({ ...st.input, skipEndgame: true })?.heroStart ?? [], self: null };
  cap(selfCache); selfCache.set(k, out);
  return out;
}

/** Même chose d'un seul tenant (contrôle du calcul enchaîné). */
export function selfRangeFull(v: View) {
  const st = pageState(v);
  const nodes = pastHeroNodes(st.live, st.fixed, SV);
  return nodes.length ? selfRangeSync(selfStart(nodes)!, nodes, v.street) : null;
}
export function selfRangeChained(v: View) { return selfAt(pageState(v)).self; }

/** Contexte de la page à ce nœud, avec ta vraie range (comme Index.tsx une fois le calcul fini). */
function ctxAt(st: PageState, hole = st.input.hole) {
  const { self } = selfAt(st);
  return postflopContext({ ...st.input, hole, heroRangeOverride: self ? self.range : null, heroRangeStreetStart: self ? self.streetStart : null, skipEndgame: false });
}

/** Ta vraie range à ce nœud (cartes du board retirées) : celle qu'utilise la page. */
export function myRange(v: View): Combo[] {
  const st = pageState(v), { start, self } = selfAt(st);
  return removeDead(self ? self.range : start, v.board);
}

/** Conseil de la page pour cette vue (avec ta vraie range). */
export const adviceAt = (v: View) => ctxAt(pageState(v))?.advice ?? null;

// ------------------------------------------------------------------ river : solveur de fin de main
interface RiverNode { actions: { kind: string; to: number }[]; pick: (h: [string, string]) => number | null; heroActions: Record<string, string> }
const riverCache = new Map<string, RiverNode | null>();

/**
 * Le solveur de la river à ce nœud, résolu une fois pour toute ta range (même jeu et même boucle que solveEndgame
 * quand ta main est dans ta range) : action la plus jouée par chaque main.
 */
function riverNode(st: PageState): RiverNode | null {
  const k = nodeId(st);
  if (riverCache.has(k)) return riverCache.get(k)!;
  const eg = ctxAt(st)?.endgame;
  let out: RiverNode | null = null;
  if (eg) {
    const hero = eg.hero, vil = (1 - hero) as 0 | 1;
    const s = new Solver({ street: eg.street, board: eg.board, startPot: eg.startPot, stack: eg.stack, ranges: eg.ranges, path: eg.path, rake: eg.rake } as never);
    const target = s.pathNode;
    if (target && target.player === hero && s.hs[vil].n) {
      const lim = ENDGAME_LIMITS.River, maxIter = lim.maxIter, goal = 0.3, chunk = 50, checkEvery = 50;
      while (s.iterations < maxIter) {
        const done = s.run(Math.min(chunk, maxIter - s.iterations), Infinity);
        if (done === 0) break;
        if (s.iterations % checkEvery === 0 && s.exploitabilityPct() <= goal) break;
      }
      const stg = s.averageStrategy(target), n = s.hs[hero].n, nA = target.actions.length;
      const inRange = new Set(eg.ranges[hero].filter(c => c.w > 0).map(c => keyOf(c.cards[0], c.cards[1])));
      const best = (hi: number) => { let b = 0; for (let a = 1; a < nA; a++) if (stg[a * n + hi] > stg[b * n + hi]) b = a; return b; };
      const heroActions: Record<string, string> = {};
      s.hs[hero].cards.forEach((c, hi) => { heroActions[keyOf(c[0], c[1])] = target.actions[best(hi)].kind; });
      out = {
        actions: target.actions.map(a => ({ kind: a.kind, to: a.to })), heroActions,
        pick: h => { const kk = keyOf(h[0], h[1]), hi = s.hs[hero].key.get(kk); return inRange.has(kk) && hi !== undefined ? best(hi) : null; },
      };
    }
  }
  cap(riverCache); riverCache.set(k, out);
  return out;
}

/** Payer face au tapis d'après la défense de la page (D48 : `call` ; avant D48 : le haut de ta range seulement). */
const callOf = (d?: { inTop: boolean; call?: boolean } | null) => (d ? d.call ?? d.inTop : undefined);

/** Garde-fou D46 de la page (DecisionVerdict) : le solveur se couche avec une main du haut de ta range → call. */
function guard(v: View, c: Choice, main: string, call: boolean | undefined, canCall: boolean): Choice {
  return main === "fold" && call && canCall ? { kind: "call", how: "garde-fou" } : c;
}

/**
 * Ce que ferait la page à la river avec chaque main de ta range, lu sur un seul calcul du solveur (B3) ; null pour une
 * main hors de ta range (le solveur l'ajouterait : autre jeu, à demander à decide).
 */
export function riverPolicy(v: View): ((h: [string, string]) => Choice | null) | null {
  const st = pageState(v), node = riverNode(st);
  if (!node) return null;
  const canCall = node.actions.some(a => a.kind === "call");
  return h => {
    const b = node.pick(h);
    if (b === null) return null;
    const best = node.actions[b];
    const c = riverChoice(v, best);
    if (best.kind !== "fold") return c;
    const adv = ctxAt(st, h)?.advice;
    return guard(v, c, best.kind, callOf(adv?.defense), canCall);
  };
}

/** La river comme sur la page : solveEndgame avec ta main (contrôle et mains hors de ta range). */
export const riverSolvePage = (eg: unknown) => solveEndgame({ ...(eg as object), timeBudgetMs: 1e9 } as never);

/** Action principale de la page à la river pour cette vue, calculée par solveEndgame (contrôle de riverNode). */
export function riverMainPage(v: View) {
  const eg = ctxAt(pageState(v))?.endgame;
  const res = eg ? riverSolvePage(eg) : null;
  return res ? res.actions.reduce((x, y) => (y.freq > x.freq ? y : x)) : null;
}
export function riverMainFast(v: View) {
  const node = riverNode(pageState(v)), b = node?.pick(v.hole);
  return node && b !== null && b !== undefined ? node.actions[b] : null;
}

export function decide(v: View): Choice {
  const st = pageState(v);
  const ctx = ctxAt(st);
  if (!ctx) return v.legal.check ? { kind: "check", how: "repli" } : { kind: "call", how: "repli" };
  if (v.street === "River" && ctx.endgame) {
    // ta main dans ta range : le jeu résolu une fois pour toute la range (même calcul que solveEndgame, vérifié par
    // controlePage) ; sinon, comme la page, solveEndgame avec ta main ajoutée avec un petit poids
    const node = riverNode(st), b = node?.pick(v.hole);
    if (node && b !== null && b !== undefined) {
      const main = node.actions[b];
      return guard(v, riverChoice(v, main), main.kind, callOf(ctx.advice.defense), node.actions.some(a => a.kind === "call"));
    }
    const res = riverSolvePage(ctx.endgame);
    if (res) {
      const main = res.actions.reduce((x, y) => (y.freq > x.freq ? y : x));
      return guard(v, riverChoice(v, main), main.kind, callOf(ctx.advice.defense), res.actions.some(a => a.kind === "call"));
    }
  }
  return choiceFromAdvice(v, ctx.advice as never);
}
