// S4 et S5 — Temps de calcul et qualité du solveur de fin de main sur les spots réalistes du corpus S2 (entrées exactes de
// la page, gardées par `DUMP=1 tests-solveur/s2/corpus.ts`). Pour chaque spot : le calcul tel que le site le fait
// (solve.ts, mêmes limites, à la turn les rivers réparties sur des ouvriers comme les Web Workers du site), son temps, le
// moment du premier résultat, ses itérations et son exploitabilité ; sur un échantillon, la même exploitabilité recalculée
// par un code indépendant (tests-solveur/oracle/hu.ts) et la courbe de convergence ; et la perte d'EV du conseiller à règles
// sur le même spot (EV de son action, lue dans la solution du solveur, contre la meilleure action).
// Lancer : ENTREES=a.json[,b.json] OUVRIERS=8 [INDEP=100] [COURBES=10] [MAX_TURN=150] [MAX_RIVER=150] [ETIQUETTE=…]
//          npx vite-node --mode production tests-solveur/s4/mesure.ts
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { Solver } from "@/engines/endgame/cfr";
import { solveEndgame, solveEndgameAsync, ENDGAME_LIMITS, type EndgameInput, type EndgameResult } from "@/engines/endgame/solve";
import { startCores, riverCards } from "@/engines/endgame/parallel";
import { nodePool } from "../b2/ouvriers";
import { HU, type HNode, type HUSpec } from "../oracle/hu";

interface Entry { street: "Turn" | "River"; line: string; texture: string; input: EndgameInput; advice: { action: string; verb: string; label: string; sizeBB?: number } }
const files = (process.env.ENTREES ?? "").split(",").filter(Boolean);
const all: Entry[] = files.flatMap(f => JSON.parse(readFileSync(f, "utf8")) as Entry[]);
const W = Number(process.env.OUVRIERS ?? 8);
const N_INDEP = Number(process.env.INDEP ?? 0), N_CURVE = Number(process.env.COURBES ?? 0);
// la turn coûte bien plus cher à recalculer sur un cœur : réglages à part
const N_INDEP_T = Number(process.env.INDEP_TURN ?? 0), N_CURVE_T = Number(process.env.COURBES_TURN ?? 0);
const pick = (st: string, n: number) => all.filter(e => e.street === st).slice(0, n);
const entries = [...pick("Turn", Number(process.env.MAX_TURN ?? 1e9)), ...pick("River", Number(process.env.MAX_RIVER ?? 1e9))];
const LABEL = process.env.ETIQUETTE ?? `${W} ouvriers à la turn`;

const keyOf = (a: string, b: string) => (a < b ? a + b : b + a);
/** Les ranges telles que solve.ts les prépare (ta main ajoutée, poids minime, si elle n'y est pas). */
function prepared(inp: EndgameInput): [EndgameInput["ranges"][0], EndgameInput["ranges"][1]] {
  const r: [typeof inp.ranges[0], typeof inp.ranges[1]] = [inp.ranges[0], inp.ranges[1]];
  const hk = keyOf(inp.heroCards[0], inp.heroCards[1]);
  if (!r[inp.hero].some(c => keyOf(c.cards[0], c.cards[1]) === hk && c.w > 0)) {
    const maxW = r[inp.hero].reduce((m, c) => Math.max(m, c.w), 0) || 1;
    r[inp.hero] = [...r[inp.hero], { cards: inp.heroCards, w: maxW * 0.001 }];
  }
  return r;
}
const toH = (n: unknown): HNode => {
  const x = n as { t: string; id: number; player: 0 | 1; children: unknown[]; c: [number, number]; folder: 0 | 1; cards: string[] };
  if (x.t === "act") return { t: "act", id: x.id, player: x.player, c: x.c, children: x.children.map(toH) };
  if (x.t === "fold") return { t: "fold", folder: x.folder, c: x.c };
  if (x.t === "show") return { t: "show", c: x.c };
  return { t: "chance", cards: x.cards, children: x.children.map(toH) };
};
/** Exploitabilité recalculée par un code indépendant du solveur, sur le même arbre, après le même nombre d'itérations. */
function independent(inp: EndgameInput, iterations: number): number {
  const s = new Solver({ street: inp.street, board: inp.board, startPot: inp.startPot, stack: inp.stack, ranges: prepared(inp), path: inp.path, rake: inp.rake, sizes: inp.sizes });
  s.run(iterations);
  const spec: HUSpec = { root: toH(s.root), board: inp.board, startPot: inp.startPot, rake: inp.rake ? { pct: inp.rake.pct, cap: inp.rake.capBB } : { pct: 0, cap: null },
    hands: [s.hs[0].cards, s.hs[1].cards], weights: [s.hs[0].weights, s.hs[1].weights] };
  const byId = new Map(s.nodes.map(n => [n.id, n]));
  const m = new HU(spec).exploitability(id => s.averageStrategy(byId.get(id)!));
  return (100 * m.expl) / inp.startPot;
}
/** Courbe de convergence : exploitabilité (% du pot) toutes les 50 itérations, jusqu'à la limite d'itérations du site. */
function curve(inp: EndgameInput): { it: number; pct: number; ms: number }[] {
  const s = new Solver({ street: inp.street, board: inp.board, startPot: inp.startPot, stack: inp.stack, ranges: prepared(inp), path: inp.path, rake: inp.rake, sizes: inp.sizes });
  const out: { it: number; pct: number; ms: number }[] = [];
  const t0 = performance.now(), max = Math.min(ENDGAME_LIMITS[inp.street].maxIter, inp.street === "Turn" ? 400 : 1500);
  while (s.iterations < max) { s.run(50); out.push({ it: s.iterations, pct: s.exploitabilityPct(), ms: performance.now() - t0 }); }
  return out;
}
/** L'action du conseiller dans les actions du solveur (même type ; pour une mise, la taille la plus proche). */
function mapAdvice(adv: Entry["advice"], r: EndgameResult) {
  const kind = adv.action === "jam" ? "allin" : adv.action === "checkRaise" ? "raise"
    : ["bet", "overbet", "donk", "probe", "delayed", "block"].includes(adv.action) ? "bet" : adv.action;
  const same = r.actions.filter(a => a.kind === kind || (kind === "allin" && a.kind !== "fold" && a.kind !== "check" && a.kind !== "call" && a.to === Math.max(...r.actions.map(x => x.to)))
    || ((kind === "bet" || kind === "raise") && (a.kind === "bet" || a.kind === "raise" || a.kind === "allin")));
  if (!same.length) return null;
  if (kind === "bet" || kind === "raise") return same.reduce((b, a) => (Math.abs(a.to - (adv.sizeBB ?? 0)) < Math.abs(b.to - (adv.sizeBB ?? 0)) ? a : b));
  return same[0];
}

interface Out { street: string; line: string; texture: string; ms: number; firstMs: number | null; iterations: number; exploitPct: number; converged: boolean;
  freqSum: number; evOk: boolean; potAtNode: number; advice: string; adviceEv: number | null; bestEv: number; lossBB: number | null; lossPctPot: number | null;
  indepPct?: number; curve?: { it: number; pct: number; ms: number }[] }

const pool = W > 0 ? await nodePool(W) : null;
const out: Out[] = [];
const t0 = Date.now();
for (const [i, e] of entries.entries()) {
  const inp = e.input;
  const start = performance.now();
  let firstMs: number | null = null;
  const onPartial = () => { firstMs ??= performance.now() - start; };
  const r = inp.street === "Turn" && pool
    ? await solveEndgameAsync({ ...inp, onPartial }, o => startCores(pool, o, riverCards(o)))
    : solveEndgame({ ...inp, onPartial });
  if (!r) continue;
  const ms = performance.now() - start;
  const bestEv = Math.max(...r.actions.map(a => a.ev));
  const m = mapAdvice(e.advice, r);
  // pot au nœud où tu joues : pot de départ + ce que chacun a mis sur la street (le dernier « to » de chaque joueur)
  const put = [0, 0];
  for (const p of inp.path) if (p.to != null && p.kind !== "fold") put[p.player] = Math.max(put[p.player], p.to);
  const potAtNode = inp.startPot + put[0] + put[1];
  const o: Out = { street: inp.street, line: e.line, texture: e.texture, ms, firstMs, iterations: r.iterations, exploitPct: r.exploitPct, converged: r.exploitPct <= 0.3,
    freqSum: r.actions.reduce((t, a) => t + a.freq, 0), evOk: r.actions.every(a => Number.isFinite(a.ev)), potAtNode,
    advice: e.advice.label, adviceEv: m ? m.ev : null, bestEv, lossBB: m ? bestEv - m.ev : null, lossPctPot: m ? (100 * (bestEv - m.ev)) / potAtNode : null };
  const nI = inp.street === "Turn" ? N_INDEP_T : N_INDEP, nC = inp.street === "Turn" ? N_CURVE_T : N_CURVE;
  if (out.filter(x => x.indepPct !== undefined && x.street === inp.street).length < nI) o.indepPct = independent(inp, r.iterations);
  if (out.filter(x => x.curve && x.street === inp.street).length < nC) o.curve = curve(inp);
  out.push(o);
  if ((i + 1) % 10 === 0) console.log(`${i + 1} / ${entries.length} spots, ${Math.round((Date.now() - t0) / 1000)} s`);
}
pool?.kill();

// ---------------------------------------------------------------- rapport
const q = (xs: number[], p: number) => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[Math.min(s.length - 1, Math.floor(p * s.length))] : NaN; };
const f = (x: number, d = 1) => (Number.isFinite(x) ? x.toFixed(d).replace(".", ",") : "—");
const sec = (x: number) => `${f(x / 1000)} s`;
const mean = (xs: number[]) => xs.reduce((t, x) => t + x, 0) / (xs.length || 1);
const ci = (xs: number[]) => { const m = mean(xs); const sd = Math.sqrt(mean(xs.map(x => (x - m) ** 2))); return 1.96 * sd / Math.sqrt(xs.length || 1); };
const L: string[] = [`# S4 / S5 — Temps et qualité du solveur de fin de main (${LABEL})`, "",
  `${out.length} spots du corpus S2 (entrées exactes de la page), calcul ${Math.round((Date.now() - t0) / 1000)} s. Limites du site : river ${ENDGAME_LIMITS.River.budgetMs / 1000} s / ${ENDGAME_LIMITS.River.maxIter} itérations ; turn ${ENDGAME_LIMITS.Turn.budgetMs / 1000} s / ${ENDGAME_LIMITS.Turn.maxIter} itérations, premier résultat à ${ENDGAME_LIMITS.Turn.firstResultMs / 1000} s ; précision visée 0,3 % du pot.`, "",
  "## Temps de calcul", "", "| Rue | Spots | p50 | p90 | p99 | Premier résultat (turn) p50 | p90 | Précision visée atteinte |", "|---|---|---|---|---|---|---|---|"];
for (const st of ["Turn", "River"]) {
  const R = out.filter(x => x.street === st); if (!R.length) continue;
  const F = R.filter(x => x.firstMs != null).map(x => x.firstMs!);
  L.push(`| ${st} | ${R.length} | ${sec(q(R.map(x => x.ms), 0.5))} | ${sec(q(R.map(x => x.ms), 0.9))} | ${sec(q(R.map(x => x.ms), 0.99))} | ${F.length ? sec(q(F, 0.5)) : "—"} | ${F.length ? sec(q(F, 0.9)) : "—"} | ${f(100 * R.filter(x => x.converged).length / R.length)} % |`);
}
L.push("", "## Exploitabilité (% du pot, mesure du solveur)", "", "| Rue | Spots | Itérations p50 | Exploitabilité p50 | p90 | p99 | max |", "|---|---|---|---|---|---|---|");
for (const st of ["Turn", "River"]) {
  const R = out.filter(x => x.street === st); if (!R.length) continue;
  const E = R.map(x => x.exploitPct);
  L.push(`| ${st} | ${R.length} | ${q(R.map(x => x.iterations), 0.5)} | ${f(q(E, 0.5), 2)} | ${f(q(E, 0.9), 2)} | ${f(q(E, 0.99), 2)} | ${f(Math.max(...E), 2)} |`);
}
const I = out.filter(x => x.indepPct !== undefined);
if (I.length) {
  const d = I.map(x => Math.abs(x.indepPct! - x.exploitPct));
  L.push("", `## Recalcul indépendant de la meilleure réponse (${I.length} spots)`, "",
    `Code séparé (tests-solveur/oracle/hu.ts) sur le même arbre et les mêmes stratégies moyennes : écart absolu médian ${f(q(d, 0.5), 3)} point, p90 ${f(q(d, 0.9), 3)}, max ${f(Math.max(...d), 3)} point de % du pot.${Math.max(...d) > 0.05 ? " **Écart au-delà de 0,05 point : à examiner.**" : " Concordance."}`);
}
const C = out.filter(x => x.curve);
if (C.length) {
  L.push("", "## Convergence (exploitabilité selon les itérations, médiane des spots)", "", "| Rue | Itérations | Exploitabilité p50 | p90 |", "|---|---|---|---|");
  for (const st of ["Turn", "River"]) {
    const R = C.filter(x => x.street === st); if (!R.length) continue;
    for (const it of [50, 100, 200, 400, 800, 1500]) {
      const v = R.map(x => x.curve!.find(c => c.it === it)?.pct).filter((x): x is number => x != null);
      if (v.length) L.push(`| ${st} | ${it} | ${f(q(v, 0.5), 2)} | ${f(q(v, 0.9), 2)} |`);
    }
  }
}
L.push("", "## Cohérence des résultats", "",
  `Fréquences de ta main qui somment à 1 (à 0,001 près) : ${out.filter(x => Math.abs(x.freqSum - 1) < 1e-3).length} / ${out.length} ; EV finies : ${out.filter(x => x.evOk).length} / ${out.length}.`);
const LOSS = out.filter(x => x.lossBB != null);
L.push("", "## Conseiller à règles contre solveur, même spot (perte d'EV de l'action du conseiller)", "",
  "EV de chaque action pour ta main, lue dans la solution du solveur ; perte = meilleure EV − EV de l'action conseillée (taille la plus proche pour une mise). ± = intervalle de confiance à 95 %.", "",
  "| Rue | Spots comparés | Perte moyenne (bb) | Perte moyenne (% du pot) | Même action que la meilleure |", "|---|---|---|---|---|");
for (const st of ["Turn", "River", "Tout"]) {
  const R = LOSS.filter(x => st === "Tout" || x.street === st); if (!R.length) continue;
  const bb = R.map(x => x.lossBB!), pp = R.map(x => x.lossPctPot!);
  L.push(`| ${st} | ${R.length} | ${f(mean(bb), 2)} ± ${f(ci(bb), 2)} | ${f(mean(pp), 1)} ± ${f(ci(pp), 1)} | ${f(100 * R.filter(x => x.lossBB! < 1e-6).length / R.length)} % |`);
}
L.push("", "## Limites", "",
  "- Une faible exploitabilité dans un arbre de mises limité ne prouve pas que chaque fréquence est le GTO du jeu complet (autres tailles, autres streets).",
  "- La perte du conseiller est mesurée dans l'arbre du solveur et avec ses ranges : c'est un écart à cette solution, pas une perte contre un adversaire réel.",
  "- Les ranges sont celles que la page donne au solveur (lignes de la bibliothèque, ta vraie range rejouée) : une erreur de range se répercute dans la solution.");
const stamp = new Date().toISOString().slice(0, 16).replace(/[-:T]/g, "").replace(/^(\d{8})(\d{4})$/, "$1-$2");
const base = join(process.cwd(), `tests-solveur/rapports/${stamp}-s4-${(process.env.ETIQUETTE ?? `w${W}`).replace(/[^a-z0-9]+/gi, "-").toLowerCase()}`);
writeFileSync(base + ".md", L.join("\n"));
writeFileSync(base + ".json", JSON.stringify(out));
console.log(L.join("\n"));
console.log(`Rapport : ${base}.md`);
