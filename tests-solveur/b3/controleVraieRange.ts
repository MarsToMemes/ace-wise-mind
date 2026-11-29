// Lanceur du contrôle de la vraie range (D47) : npx vite-node --mode production tests-solveur/b3/controleVraieRange.ts [N]
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { initRanges } from "../b4/match";
import { init } from "../b4/joueurPage";
import { controleVraieRange } from "./vraieRange";

const cash = JSON.parse(readFileSync(join(resolve(process.cwd()), "public/solver/cash100.json"), "utf8"));
initRanges(cash); init(cash);
const n = Number(process.argv[2]) || 20;
const t0 = Date.now();
const { out: r, horsRange, vide } = controleVraieRange(20261125, n);
const ok = r.filter(x => x.identique).length, sizes = r.filter(x => x.tailles).length;
const by = (s: string) => r.filter(x => x.street === s).length;
console.log(`vraie range de la page = range suivie par l'exploiteur : ${ok} / ${r.length} situations (flop ${by("Flop")}, turn ${by("Turn")}, river ${by("River")}) ; plus large seulement de mains qui auraient misé une autre taille (montant ignoré, prévu) : ${sizes} ; main du site hors de la range suivie : ${horsRange} ; aucune main compatible : ${vide} ; ${Math.round((Date.now() - t0) / 1000)} s`);
r.filter(x => x.detail).forEach(x => console.log("   " + x.street + " : " + x.detail));
if (ok + sizes !== r.length || horsRange || vide) process.exitCode = 1;
