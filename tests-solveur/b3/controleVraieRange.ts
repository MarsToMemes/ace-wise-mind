// Lanceur du contrôle de la vraie range (D47) : npx vite-node --mode production tests-solveur/b3/controleVraieRange.ts [N]
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { initRanges } from "../b4/match";
import { init } from "../b4/joueur";
import { controleVraieRange } from "./vraieRange";

const cash = JSON.parse(readFileSync(join(resolve(process.cwd()), "public/solver/cash100.json"), "utf8"));
initRanges(cash); init(cash);
const n = Number(process.argv[2]) || 20;
const r = controleVraieRange(20261125, n);
const ok = r.filter(x => x.identique).length;
console.log(`vraie range = range suivie par l'exploiteur : ${ok} / ${r.length} situations (flop ${r.filter(x => x.street === "Flop").length}, turn ${r.filter(x => x.street === "Turn").length}) ; dernière décision ajoutée en ${Math.round(r.reduce((t, x) => t + x.ms, 0) / Math.max(1, r.length))} ms en moyenne`);
if (ok !== r.length) process.exitCode = 1;
