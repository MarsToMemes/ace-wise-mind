// Point d'entrée du solveur de fin de main : résout le sous-jeu de la street en cours,
// puis lit la stratégie de la main du héros au nœud où il doit jouer.

import type { Combo } from "@/engines/rangeVsRange";
import { relStrength } from "@/engines/postflopRanges";
import { detectDraws } from "@/lib/pokerEngine";
import { Solver, type SolverOptions, type ChanceDelegate } from "@/engines/endgame/cfr";
import type { RakeRule } from "@/core/rake";
import { treeLabel, type ActKind, type ActNode, type EndStreet, type PathAct, type Action, type Sizes } from "@/engines/endgame/tree";
import type { SkipCode } from "@/lib/decisionSource";

export interface EndgameInput {
  street: EndStreet;
  board: string[];
  startPot: number;
  stack: number;
  ranges: [Combo[], Combo[]];   // 0 = parle en premier, 1 = en position
  hero: 0 | 1;
  heroCards: [string, string];
  path: PathAct[];              // actions déjà jouées sur la street
  rake?: RakeRule | null;       // rake cash retiré du pot gagné (absent en tournoi)
  sizes?: Sizes;                // tailles de la street en cours (banc d'essai) ; absent : celles du site
  maxIter?: number;
  timeBudgetMs?: number;
  targetPct?: number;           // précision visée, % du pot
  onProgress?: (fraction: number) => void;
  /** Temps (ms) après lequel un premier résultat est envoyé si la précision visée n'est pas encore atteinte (D41). */
  firstResultMs?: number;
  /** Reçoit ce premier résultat ; le calcul continue jusqu'à la précision visée ou à la limite. */
  onPartial?: (r: EndgameResult) => void;
  /** Reçoit la raison précise quand le calcul ne rend rien (S1). */
  onSkip?: (code: SkipCode) => void;
}

/**
 * Limites du calcul (D41, D58). Turn : 30 s et 1 000 itérations au plus, sur tous les cœurs ; si la précision visée n'est
 * pas atteinte à 5 s, un premier conseil (précision affichée, « non convergé ») est affiché puis affiné. River : 3 s, 1 500 itérations (la précision visée est
 * atteinte bien avant).
 */
export const ENDGAME_LIMITS: Record<EndStreet, { budgetMs: number; maxIter: number; firstResultMs: number }> = {
  // premier résultat à 5 s (S4, D58 ; 15 s avant) : affiché avec sa précision et marqué « non convergé », il remplace
  // le conseiller à règles bien plus tôt (ordinateur : médiane 8,4 s, p90 16 s pour atteindre la précision visée)
  Turn: { budgetMs: 30000, maxIter: 1000, firstResultMs: 5000 },
  River: { budgetMs: 3000, maxIter: 1500, firstResultMs: Infinity },
};

/** Précision visée du solveur, en % du pot : en dessous, le résultat est final ; au-dessus, « non convergé » (S4). */
export const TARGET_PCT = 0.3;

export interface EndgameAction { kind: ActKind; to: number; label: string; freq: number; ev: number }
export interface EndgameRangeLine { label: string; freq: number; with: string[] }
export interface EndgameResult {
  street: EndStreet;
  actions: EndgameAction[];
  range: EndgameRangeLine[];
  exploitPct: number;
  iterations: number;
  ms: number;
  /** Mains calculées par joueur (2 en tête-à-tête, plus en multiway). */
  combos: number[];
  /** Joueurs dans le coup (absent : 2). */
  players?: number;
  /** Arbre de mises utilisé (S1), ex. « Mises 33, 75, 125 % du pot + tapis… ». */
  tree?: string;
  /** Perte moyenne de ta range en suivant la stratégie à ta décision (% du pot) : grande quand la ligne jouée est rare (D32). */
  localPct?: number;
  /** Rendu par la mémoire des spots (déjà calculé) : `ms` est alors le temps de relecture. */
  fromMemory?: boolean;
  heroInRange: boolean;
  /** Action principale (la plus jouée) de chaque main de ta range au point où tu joues (clé : les deux cartes triées).
   *  Sert à rejouer tes décisions passées prises avec le solveur (D47, étape 3c). */
  heroActions?: Record<string, ActKind>;
}

const fmt = (x: number) => (Math.round(x * 10) / 10).toString().replace(".", ",");

export function actionLabel(a: Action, n: ActNode): string {
  const put = a.to - n.s[n.player];
  if (a.kind === "check") return "Check";
  if (a.kind === "fold") return "Fold";
  if (a.kind === "call") return `Call ${fmt(put)} bb`;
  if (a.kind === "allin") return `Tapis ${fmt(put)} bb`;
  if (a.kind === "raise") return `Relance à ${fmt(a.to)} bb`;
  return `Mise ${Math.round((put / n.pot) * 100)} % = ${fmt(put)} bb`;
}

const keyOf = (a: string, b: string) => (a < b ? a + b : b + a);

/** Catégorie d'une main pour le résumé de la range (aussi utilisée par le solveur multiway). */
export function category(cards: [string, string], board: string[], street: EndStreet): string {
  const rel = relStrength(cards, board);
  if (rel >= 2) return "mains fortes";
  if (rel === 1) return "paires";
  if (street === "Turn" && detectDraws(cards, board).outs >= 8) return "tirages";
  return "pas de main";
}

/** Préparation commune (un cœur ou réparti) : ranges (ta main ajoutée si absente), solveur, nœud où tu joues. */
function prepare(inp: EndgameInput) {
  const hero = inp.hero, vil = (1 - hero) as 0 | 1;
  const ranges: [Combo[], Combo[]] = [inp.ranges[0], inp.ranges[1]];
  const hk = keyOf(inp.heroCards[0], inp.heroCards[1]);
  const heroInRange = ranges[hero].some(c => keyOf(c.cards[0], c.cards[1]) === hk && c.w > 0);
  if (!heroInRange) {
    const maxW = ranges[hero].reduce((m, c) => Math.max(m, c.w), 0) || 1;
    ranges[hero] = [...ranges[hero], { cards: inp.heroCards, w: maxW * 0.001 }];
  }
  const opts: SolverOptions = { street: inp.street, board: inp.board, startPot: inp.startPot, stack: inp.stack, ranges, path: inp.path, rake: inp.rake, sizes: inp.sizes };
  const s = new Solver(opts);
  const target = s.pathNode;
  const hi = s.hs[hero].key.get(hk);
  // raison précise quand le calcul ne peut rien rendre (S1)
  const fail: SkipCode | null = !target ? "LIGNE_HORS_ARBRE" : target.player !== hero ? "PAS_TON_TOUR"
    : hi === undefined ? "MAIN_HORS_JEU" : !s.hs[vil].n ? "RANGE_VIDE" : null;
  if (fail || !target || hi === undefined) return { fail: fail ?? "LIGNE_HORS_ARBRE" } as const;
  const lim = ENDGAME_LIMITS[inp.street];
  const maxIter = inp.maxIter ?? lim.maxIter;
  const budget = inp.timeBudgetMs ?? lim.budgetMs;
  const firstMs = inp.firstResultMs ?? lim.firstResultMs;
  const goal = inp.targetPct ?? TARGET_PCT;
  // la précision coûte deux parcours : on la mesure moins souvent à la turn
  const chunk = inp.street === "River" ? 50 : 10, checkEvery = 50;
  return { s, opts, hero, vil, hi, heroInRange, target, maxIter, budget, goal, chunk, checkEvery, firstMs };
}
type Prepared = Exclude<ReturnType<typeof prepare>, { fail: SkipCode }>;

/** Portée de chaque joueur jusqu'au nœud où tu joues (stratégies moyennes). */
function pathReach(p: Prepared): [Float32Array, Float32Array] {
  const { s, target } = p;
  const reach: [Float32Array, Float32Array] = [Float32Array.from(s.hs[0].weights), Float32Array.from(s.hs[1].weights)];
  let node = s.root as ActNode;
  while (node !== target && node.onPath !== undefined) {
    const a = node.onPath, st = s.averageStrategy(node), n = s.hs[node.player].n, r = reach[node.player];
    for (let h = 0; h < n; h++) r[h] *= st[a * n + h];
    node = node.children[a] as ActNode;
  }
  return reach;
}

/** Résultat affiché : actions de ta main (fréquence, EV) et jeu de toute ta range à ce nœud. */
function assemble(inp: EndgameInput, p: Prepared, reach: [Float32Array, Float32Array], childVals: Float32Array[], exploit: number, t0: number): EndgameResult {
  const { s, target, hero, vil, hi, heroInRange } = p;
  const n = s.hs[hero].n;
  const st = s.averageStrategy(target);
  const comp = s.compatibleWeights(hero, reach[vil])[hi];
  const actions: EndgameAction[] = target.actions.map((a, k) => {
    const v = childVals[k][hi];
    return { kind: a.kind, to: a.to, label: actionLabel(a, target), freq: st[k * n + hi], ev: comp > 0 ? v / comp + target.c[hero] : 0 };
  });

  // comment joue toute la range du héros ici
  const cats = s.hs[hero].cards.map(c => category(c, inp.board, inp.street));
  const hr = reach[hero];
  const totalReach = hr.reduce((t, x) => t + x, 0);
  const range: EndgameRangeLine[] = target.actions.map((a, k) => {
    const byCat = new Map<string, number>();
    let tot = 0;
    for (let h = 0; h < n; h++) {
      const x = hr[h] * st[k * n + h];
      tot += x;
      byCat.set(cats[h], (byCat.get(cats[h]) ?? 0) + x);
    }
    const withCats = [...byCat.entries()].filter(([, x]) => tot > 0 && x / tot >= 0.2).sort((p2, q) => q[1] - p2[1]).slice(0, 2).map(([c]) => c);
    return { label: actionLabel(a, target), freq: totalReach > 0 ? tot / totalReach : 0, with: withCats };
  });

  // action principale de chaque main de ta range (la première des plus jouées, comme pour ta main)
  const heroActions: Record<string, ActKind> = {};
  const nA = target.actions.length;
  s.hs[hero].cards.forEach((c, h) => {
    let b = 0;
    for (let k = 1; k < nA; k++) if (st[k * n + h] > st[b * n + h]) b = k;
    heroActions[keyOf(c[0], c[1])] = target.actions[b].kind;
  });
  return {
    street: inp.street, actions, range,
    exploitPct: exploit,
    iterations: s.iterations, ms: Date.now() - t0,
    combos: [s.hs[0].n, s.hs[1].n], heroInRange, heroActions, tree: treeLabel(inp.street, inp.sizes),
  };
}

const clock = () => (typeof performance !== "undefined" ? performance.now() : Date.now());

export function solveEndgame(inp: EndgameInput): EndgameResult | null {
  const t0 = Date.now();
  const p = prepare(inp);
  if ("fail" in p) { inp.onSkip?.(p.fail); return null; }
  const { s, maxIter, budget, goal, chunk, checkEvery, firstMs } = p;
  const deadline = clock() + budget;
  const result = (exploit: number) => {
    const reach = pathReach(p);
    return assemble(inp, p, reach, p.target.children.map(c => s.values(c, p.hero, reach[p.vil])), exploit, t0);
  };
  let sent = false;
  while (s.iterations < maxIter) {
    const done = s.run(Math.min(chunk, maxIter - s.iterations), deadline);
    inp.onProgress?.(Math.min(0.99, Math.max(s.iterations / maxIter, (Date.now() - t0) / budget)));
    if (done === 0) break;
    if (s.iterations % checkEvery === 0) {
      const e = s.exploitabilityPct();
      if (e <= goal) break;
      // premier conseil : la précision visée n'est pas atteinte à mi-chemin, le calcul continue
      if (!sent && inp.onPartial && Date.now() - t0 >= firstMs && s.iterations < maxIter) { sent = true; inp.onPartial(result(e)); }
    }
  }
  return result(s.exploitabilityPct());
}

/**
 * Même calcul, les cartes de river réparties sur des ouvriers (D41) : `start` reçoit les options du solveur (pour que
 * chaque ouvrier construise le même arbre) et rend la fonction qui leur demande les sous-arbres de river.
 * Mêmes opérations dans le même ordre que solveEndgame : même résultat au bit près, plus vite.
 */
export async function solveEndgameAsync(inp: EndgameInput, start: (o: SolverOptions) => Promise<ChanceDelegate>): Promise<EndgameResult | null> {
  const t0 = Date.now();
  const p = prepare(inp);
  if ("fail" in p) { inp.onSkip?.(p.fail); return null; }
  const { s, maxIter, budget, goal, chunk, checkEvery, firstMs } = p;
  const ask = await start(p.opts);
  const deadline = clock() + budget;
  const result = async (exploit: number) => {
    const reach = pathReach(p);
    const childVals: Float32Array[] = [];
    for (const c of p.target.children) childVals.push(await s.valuesAsync(c, p.hero, reach[p.vil], ask));
    return assemble(inp, p, reach, childVals, exploit, t0);
  };
  let sent = false;
  while (s.iterations < maxIter) {
    const done = await s.runAsync(Math.min(chunk, maxIter - s.iterations), deadline, ask);
    inp.onProgress?.(Math.min(0.99, Math.max(s.iterations / maxIter, (Date.now() - t0) / budget)));
    if (done === 0) break;
    if (s.iterations % checkEvery === 0) {
      const e = await s.exploitabilityPctAsync(ask);
      if (e <= goal) break;
      if (!sent && inp.onPartial && Date.now() - t0 >= firstMs && s.iterations < maxIter) { sent = true; inp.onPartial(await result(e)); }
    }
  }
  return result(await s.exploitabilityPctAsync(ask));
}
