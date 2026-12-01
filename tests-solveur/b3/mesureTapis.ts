// B3 — Mesure avant le correctif « couché face à un tapis avec assez d'équité » (D63, étape 1). Pour chaque tapis du
// flop et de la turn de l'analyse B3, trois règles de call en plus de la règle actuelle (D46 + D48 + D62) :
//  A) l'équité affichée par la page (contre la range qu'elle prête, resserrée par la mise) ≥ le prix + une marge ;
//  B) l'équité contre le haut (30, 40, 50 %) de la range préflop de l'exploiteur ≥ le prix (D48 élargi ; 20 % aujourd'hui) ;
//  C) A (marge 3 points) et l'équité contre le haut 50 % ≥ le prix.
// Pour chaque règle : mains payées en plus, gain contre l'exploiteur (sa vraie main) et risque : ce que ces calls
// rapporteraient contre un joueur qui ne pousserait que ses 20 % les plus forts.
// Lancer : npx vite-node --mode production tests-solveur/b3/mesureTapis.ts tests-solveur/rapports/…-analyse-b3.json
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { setSolverBaseGame } from "@/engines/solverSpots";
import { getRange } from "@/engines/matchupRanges";
import { expandRange } from "@/engines/rangeVsRange";
import { rank7, categoryOf } from "@/engines/handEval7";
import { DECK } from "../outils/hasard";
import { CATS, type RangePropre, type Reponse } from "./analyse";

const root = resolve(process.cwd());
setSolverBaseGame(JSON.parse(readFileSync(join(root, "public/solver/cash100.json"), "utf8")));
const file = process.argv[2];
const DEALS = Number(process.env.B3_DEALS ?? 600);
const { propre, reponses } = JSON.parse(readFileSync(file, "utf8")) as { propre: RangePropre[]; reponses: Reponse[] };

// les réponses aux tapis du flop et de la turn sont écrites dans le même ordre que `propre` (analyse.ts) : on les apparie
const rep = reponses.filter(r => r.taille === "tapis" && r.street !== "River");
if (rep.length !== propre.length || rep.some((r, i) => r.act !== propre[i].act || Math.abs(r.pot - propre[i].pot) > 1e-9 || Math.abs(r.toCall - propre[i].toCall) > 1e-9))
  throw new Error(`appariement impossible : ${rep.length} réponses, ${propre.length} tapis`);

/** Équité exacte de `hole` contre chaque main de la range préflop de `slot`, triée de la plus forte à la plus faible sur le board. */
function perCombo(slot: string, board: string[], hole: string[]) {
  const dead = new Set([...board, ...hole]);
  const r = expandRange(getRange(slot).weights, []).filter(c => !dead.has(c.cards[0]) && !dead.has(c.cards[1]) && c.w > 0)
    .map(c => ({ ...c, s: rank7([...c.cards, ...board]) })).sort((a, b) => b.s - a.s);
  const rest = DECK.filter(c => !dead.has(c));
  const runs: string[][] = board.length === 5 ? [[]] : board.length === 4 ? rest.map(c => [c]) : rest.flatMap((a, i) => rest.slice(i + 1).map(b => [a, b]));
  return r.map(v => {
    let win = 0, n = 0;
    for (const run of runs) {
      if (run.includes(v.cards[0]) || run.includes(v.cards[1])) continue;
      const b = [...board, ...run], me = rank7([...hole, ...b]), op = rank7([...v.cards, ...b]);
      win += me > op ? 1 : me === op ? 0.5 : 0; n++;
    }
    return { w: v.w, eq: n ? win / n : 0 };
  });
}
/** Équité contre le haut (part `x` du poids) : même découpe que topOfRange (allInDefense.ts). */
function topEq(pc: { w: number; eq: number }[], x: number) {
  const tot = pc.reduce((t, c) => t + c.w, 0);
  let acc = 0, win = 0;
  for (const c of pc) { if (acc >= x * tot) break; acc += c.w; win += c.w * c.eq; }
  return acc > 0 ? win / acc : 0;
}

const t0 = Date.now();
const rows = propre.map((p, i) => {
  const pc = perCombo(p.villainSlot, p.board, p.hole);
  const price = p.toCall / (p.pot + p.toCall);
  const val = (eq: number) => eq * (p.pot + p.toCall) - p.toCall;   // payer plutôt que se coucher, à cette équité
  const e = { 20: topEq(pc, 0.2), 30: topEq(pc, 0.3), 40: topEq(pc, 0.4), 50: topEq(pc, 0.5) };
  return { p, price, gain: val(p.part), risque: val(e[20]), e, page: rep[i].modelePage, cat: CATS[categoryOf(rank7([...p.hole, ...p.board]))] };
});
type Row = (typeof rows)[number];
const bb100 = (x: number) => (x / (2 * DEALS)) * 100;
const pc = (x: number) => `${Math.round(100 * x)} %`;
const f1 = (x: number) => x.toFixed(1).replace(".", ",");
const folds = rows.filter(r => r.p.act === "fold");
const RULES: [string, (r: Row) => boolean][] = [
  ["A, marge 0 point", r => r.page >= r.price],
  ["A, marge 3 points", r => r.page >= r.price + 0.03],
  ["A, marge 5 points", r => r.page >= r.price + 0.05],
  ["B, haut 30 %", r => r.e[30] >= r.price],
  ["B, haut 40 %", r => r.e[40] >= r.price],
  ["B, haut 50 %", r => r.e[50] >= r.price],
  ["C, A marge 3 et haut 50 %", r => r.page >= r.price + 0.03 && r.e[50] >= r.price],
];
console.log("# Mesure « couché face à un tapis » (flop, turn)\n");
console.log(`${rows.length} tapis, ${folds.length} couchés, ${rows.length - folds.length} payés (${file}) ; calcul ${Math.round((Date.now() - t0) / 1000)} s.\n`);
console.log("« Gain » : contre la vraie main de l'exploiteur. « Risque » : les mêmes calls contre un joueur qui ne pousserait que ses 20 % les plus forts (négatif = perte).\n");
console.log("| Règle | Payées en plus | Gagnantes | Gain (bb/100) | Risque (bb/100) | paire | deux paires | hauteur | brelan et mieux |\n|---|---|---|---|---|---|---|---|---|");
for (const [name, f] of RULES) {
  const a = folds.filter(f), n = (c: (r: Row) => boolean) => a.filter(c).length;
  console.log(`| ${name} | ${a.length} | ${a.filter(r => r.gain > 0).length} | ${f1(bb100(a.reduce((t, r) => t + r.gain, 0)))} | ${f1(bb100(a.reduce((t, r) => t + r.risque, 0)))} | ${n(r => r.cat === "paire")} | ${n(r => r.cat === "deux paires")} | ${n(r => r.cat === "hauteur")} | ${n(r => CATS.indexOf(r.cat) >= 3)} |`);
}
// par street, pour la règle la plus large de chaque famille
console.log("\n| Règle | Street | Payées en plus | Gain (bb/100) | Risque (bb/100) |\n|---|---|---|---|---|");
for (const [name, f] of RULES) for (const st of ["Flop", "Turn"]) {
  const a = folds.filter(r => r.p.street === st && f(r));
  console.log(`| ${name} | ${st} | ${a.length} | ${f1(bb100(a.reduce((t, r) => t + r.gain, 0)))} | ${f1(bb100(a.reduce((t, r) => t + r.risque, 0)))} |`);
}
// contrôle : les calls déjà joués, que la règle actuelle garde
const calls = rows.filter(r => r.p.act !== "fold");
console.log(`\nCalls déjà joués face aux tapis : ${calls.length}, gain ${f1(bb100(calls.reduce((t, r) => t + r.gain, 0)))} bb/100, risque ${f1(bb100(calls.reduce((t, r) => t + r.risque, 0)))} bb/100.`);
// les 3 « brelans » rejoués
for (const r of folds.filter(r => CATS.indexOf(r.cat) >= 3))
  console.log(`- ${r.p.hole.join("")} sur ${r.p.board.join(" ")} : prix ${pc(r.price)}, page ${pc(r.page)}, haut 20/30/40/50 % : ${[20, 30, 40, 50].map(k => pc(r.e[k as 20])).join(" / ")}, part réelle ${pc(r.p.part)}`);
