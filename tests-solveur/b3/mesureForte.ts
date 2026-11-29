// B3 — Mesure avant le correctif « main très forte » (D48, étape 1) : pour chaque tapis du flop et de la turn de
// l'analyse B3, équité de la main du site contre le haut de la range préflop de l'exploiteur (5, 10, 20 % les plus forts
// sur le board, sans les filtres de la ligne). La règle étudiée : payer aussi quand cette équité ≥ la cote du call.
// Lancer : npx vite-node --mode production tests-solveur/b3/mesureForte.ts tests-solveur/rapports/…-analyse-b3.json
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { setSolverBaseGame } from "@/engines/solverSpots";
import { getRange } from "@/engines/matchupRanges";
import { expandRange } from "@/engines/rangeVsRange";
import { rank7, categoryOf } from "@/engines/handEval7";
import { DECK } from "../outils/hasard";
import { CATS, type RangePropre } from "./analyse";

const root = resolve(process.cwd());
setSolverBaseGame(JSON.parse(readFileSync(join(root, "public/solver/cash100.json"), "utf8")));
const file = process.argv[2];
const DEALS = Number(process.env.B3_DEALS ?? 400);
const { propre } = JSON.parse(readFileSync(file, "utf8")) as { propre: RangePropre[] };
const SLICES = [0.05, 0.1, 0.2];

/** Le haut de la range (part `x` du poids), classé par force à l'abattage sur le board actuel. */
function topSlice(slot: string, board: string[], hole: string[], x: number) {
  const dead = new Set([...board, ...hole]);
  const r = expandRange(getRange(slot).weights, []).filter(c => !dead.has(c.cards[0]) && !dead.has(c.cards[1]) && c.w > 0)
    .map(c => ({ ...c, s: rank7([...c.cards, ...board]) })).sort((a, b) => b.s - a.s);
  const tot = r.reduce((t, c) => t + c.w, 0);
  const out: typeof r = [];
  let acc = 0;
  for (const c of r) { if (acc >= x * tot) break; out.push(c); acc += c.w; }
  return out;
}

/** Équité exacte de `hole` contre ces mains (toutes les fins de board). */
function equityVs(hole: string[], board: string[], vs: { cards: string[]; w: number }[]) {
  const used = new Set([...hole, ...board]);
  const rest = DECK.filter(c => !used.has(c));
  const runs: string[][] = board.length === 5 ? [[]] : board.length === 4 ? rest.map(c => [c]) : rest.flatMap((a, i) => rest.slice(i + 1).map(b => [a, b]));
  let win = 0, tot = 0;
  for (const v of vs) {
    for (const run of runs) {
      if (run.includes(v.cards[0]) || run.includes(v.cards[1])) continue;
      const b = [...board, ...run], me = rank7([...hole, ...b]), op = rank7([...v.cards, ...b]);
      win += v.w * (me > op ? 1 : me === op ? 0.5 : 0); tot += v.w;
    }
  }
  return tot > 0 ? win / tot : 0;
}

const bb100 = (x: number) => (x / (2 * DEALS)) * 100;
const pc = (x: number) => `${Math.round(100 * x)} %`;
const f1 = (x: number) => x.toFixed(1).replace(".", ",");
const t0 = Date.now();
const rows = propre.map(p => {
  const price = p.toCall / (p.pot + p.toCall);
  const gain = p.part * (p.pot + p.toCall) - p.toCall;   // payer plutôt que se coucher, contre la vraie main
  const eq = SLICES.map(x => equityVs(p.hole, p.board, topSlice(p.villainSlot, p.board, p.hole, x)));
  return { p, price, gain, eq, cat: CATS[categoryOf(rank7([...p.hole, ...p.board]))] };
});
console.log("# Mesure « main très forte » face aux tapis (flop, turn)\n");
console.log(`${rows.length} tapis (${file}), ${rows.filter(r => r.p.act === "fold").length} couchés ; calcul ${Math.round((Date.now() - t0) / 1000)} s.\n`);
SLICES.forEach((x, i) => {
  const added = rows.filter(r => r.p.act === "fold" && r.eq[i] >= r.price);
  console.log(`## Haut ${pc(x)} de la range de l'exploiteur : ${added.length} mains couchées seraient payées, gain ${f1(bb100(added.reduce((t, r) => t + r.gain, 0)))} bb/100\n`);
  console.log("| Main du site | Couchées | Payées en plus | Part réelle des payées | Prix moyen | Gagnantes | Gain (bb/100) | Restent couchées : part réelle |\n|---|---|---|---|---|---|---|---|");
  for (const cat of CATS) {
    const f = rows.filter(r => r.p.act === "fold" && r.cat === cat);
    if (!f.length) continue;
    const a = f.filter(r => r.eq[i] >= r.price), k = f.filter(r => r.eq[i] < r.price);
    const mean = (xs: number[]) => (xs.length ? xs.reduce((s, y) => s + y, 0) / xs.length : NaN);
    console.log(`| ${cat} | ${f.length} | ${a.length} | ${a.length ? pc(mean(a.map(r => r.p.part))) : "—"} | ${pc(mean(f.map(r => r.price)))} | ${a.filter(r => r.gain > 0).length} / ${a.length} | ${f1(bb100(a.reduce((t, r) => t + r.gain, 0)))} | ${k.length ? pc(mean(k.map(r => r.p.part))) : "—"} |`);
  }
  console.log("");
});
