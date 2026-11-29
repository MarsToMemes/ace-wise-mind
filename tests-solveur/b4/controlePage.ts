// B4 — Contrôles du joueur construit sur la page (D47, 3d). Lancer :
//   npx vite-node --mode production tests-solveur/b4/controlePage.ts [donnes]
// 1) pot, à payer, tapis effectif, mise en cours, relance minimale : la page (siteView, sur la main traduite) = l'arbitre ;
// 2) le site contre lui-même : 0 exactement en duplicate.
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { deal, playGame, duplicate, initRanges, type Player } from "./match";
import { init, decide, pageState, selfRangeFull, selfRangeChained, riverMainPage, riverMainFast, type View } from "./joueurPage";

const cash = JSON.parse(readFileSync(join(resolve(process.cwd()), "public/solver/cash100.json"), "utf8"));
initRanges(cash); init(cash);
const N = Number(process.argv[2]) || 200;
const EPS = 0.011;
let checks = 0, bad = 0, decisions = 0;
const chain = { same: 0, diff: 0 }, river = { same: 0, diff: 0, out: 0 };
const ids = (cs: { cards: string[] }[]) => cs.filter(c => !c.cards.some(x => BOARD.includes(x))).map(c => c.cards.join("")).sort().join(","); let BOARD: string[] = [];
const fails: string[] = [];
const t0 = Date.now();
const time: Record<string, number> = {}, count: Record<string, number> = {};
const player: Player = {
  name: "site (page)",
  decide: (v: View) => {
    const { input } = pageState(v);
    const pairs: [string, number, number][] = [
      ["pot", input.dynamicPot, v.pot], ["à payer", input.userToCall, v.toCall], ["tapis effectif", input.effLeft, v.effRemaining],
      ["mise en cours", input.currentBet, v.currentBet],
      ["relance minimale", !v.legal.raise ? 0 : input.minRaiseTo ?? -1, v.legal.raise ? v.legal.raise.minTo : 0],
      ["mise ou relance permise", input.stakes?.canRaise === false ? 0 : 1, v.legal.raise || v.legal.bet ? 1 : 0],
    ];
    for (const [what, got, want] of pairs) {
      checks++;
      if (Math.abs(got - want) > EPS) { bad++; if (fails.length < 8) fails.push(`${v.street} ${what} : page ${got}, arbitre ${want} (${v.history.map(h => h.kind + h.to).join(" ")})`); }
    }
    decisions++;
    const t = performance.now();
    const c = decide(v);
    const ms = performance.now() - t;
    // 3) vraie range enchaînée (banc) = vraie range rejouée d'un coup (page), range et début de street
    if (k % 3 === 0) {
      BOARD = v.board; const a = selfRangeChained(v), b = selfRangeFull(v);
      if (a || b) { if (a && b && ids(a.range) === ids(b.range) && ids(a.streetStart) === ids(b.streetStart)) chain.same++; else { chain.diff++; if (fails.length < 8) fails.push(`${v.street} range enchaînée différente : range ${a?.range.length}/${b?.range.length} ${a && b && ids(a.range) === ids(b.range)} début ${a?.streetStart.length}/${b?.streetStart.length} ${a && b && ids(a.streetStart) === ids(b.streetStart)} (${v.history.map(h => h.who + h.kind + h.to).join(" ")}) incoh ${b?.inconsistent}`); } }
    }
    // 4) river : un seul calcul pour toute la range = solveEndgame avec ta main (action et montant)
    if (v.street === "River" && k % 2 === 0) {
      const f = riverMainFast(v), p = riverMainPage(v);
      if (!f) river.out++;
      else if (p && f.kind === p.kind && Math.abs(f.to - p.to) < 1e-9) river.same++;
      else { river.diff++; if (fails.length < 8) fails.push(`river ${v.board.join("")} ${v.hole.join("")} : ${f.kind} ${f.to} au lieu de ${p?.kind} ${p?.to}`); }
    }
    time[v.street] = (time[v.street] ?? 0) + ms; count[v.street] = (count[v.street] ?? 0) + 1;
    return c;
  },
};
let k = 0;
for (k = 0; k < N; k++) playGame(deal(20261129, k), [player, player], false);
console.log(`1) page = arbitre : ${checks - bad} / ${checks} vérifications sur ${decisions} décisions (${N} donnes) ; ${((Date.now() - t0) / 1000).toFixed(0)} s`);
fails.forEach(f => console.log("   " + f));
console.log(`3) vraie range enchaînée = rejouée d'un coup : ${chain.same} / ${chain.same + chain.diff}`);
console.log(`4) river, un seul calcul = solveEndgame : ${river.same} / ${river.same + river.diff} (main hors de sa range : ${river.out})`);
console.log("   temps moyen par décision : " + Object.keys(time).map(k => `${k} ${Math.round(time[k] / count[k])} ms (${count[k]})`).join(", "));
const t1 = Date.now();
let maxAbs = 0;
const M = Math.min(N, 40);
for (let k = 0; k < M; k++) maxAbs = Math.max(maxAbs, Math.abs(duplicate(deal(20261129, k), player, player, false).raw));
console.log(`2) site contre lui-même : écart maximal ${maxAbs} bb sur ${M} donnes ; ${((Date.now() - t1) / 1000).toFixed(0)} s`);
if (bad || maxAbs > 1e-9 || chain.diff || river.diff) process.exitCode = 1;
