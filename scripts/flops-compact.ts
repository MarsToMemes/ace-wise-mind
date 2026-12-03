// Bibliothèque de flops (D66, phase 2) : convertit les fichiers bruts de scripts/flops_gtopen.py au format compact du site
// et vérifie chaque fichier produit (chaque décision, chaque main, sur le flop calculé et sur un flop recoloré).
// Un fichier <flop>.json.gz par flop calculé (compressé : le navigateur le décompresse, voir parseFlopBytes).
// Lancer depuis le dépôt : npx vite-node --mode production scripts/flops-compact.ts DOSSIER_BRUT public/flops/SPOT
import { readdirSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { gzipSync, gunzipSync } from "node:zlib";
import { join } from "node:path";
import { encodeFlop, flopStrategy, type CompactFlop, type RawFlop } from "../src/engines/flopLibrary";

const [, , inDir, outDir] = process.argv;
if (!inDir || !outDir) throw new Error("usage : flops-compact.ts DOSSIER_BRUT DOSSIER_SORTIE");
mkdirSync(outDir, { recursive: true });

const files = readdirSync(inDir).filter(f => /^[2-9TJQKA][cdhs]{1}[2-9TJQKA][cdhs][2-9TJQKA][cdhs]\.json$/.test(f));
const ROT: Record<string, string> = { c: "d", d: "h", h: "s", s: "c" }; // un autre échange de couleurs pour le test
const PERMS: Record<string, string>[] = [];
for (const a of "cdhs") for (const b of "cdhs") for (const c of "cdhs") for (const d of "cdhs")
  if (new Set([a, b, c, d]).size === 4) PERMS.push({ c: a, d: b, h: c, s: d });
const swapCards = (cs: string[], m: Record<string, string>) => cs.map(x => x[0] + m[x[1]]);
let raw = 0, out = 0, gz = 0, checked = 0, worst = 0, worstAt = "", missing = 0, asym = 0, asymAt = "";
const seen = new Set<string>();

for (const f of files) {
  const text = readFileSync(join(inDir, f), "utf8");
  const r = JSON.parse(text) as RawFlop;
  const enc = encodeFlop(r);
  if (seen.has(enc.b)) throw new Error(`deux fichiers pour le même flop calculé : ${enc.b}`);
  seen.add(enc.b);
  const json = JSON.stringify(enc);
  const packed = gzipSync(json, { level: 9 });
  const dst = join(outDir, `${enc.b}.json.gz`);
  writeFileSync(dst, packed);
  raw += text.length; out += json.length; gz += packed.length;
  // la vérification relit le fichier écrit, comme le fera le site
  const c = JSON.parse(gunzipSync(readFileSync(dst)).toString("utf8")) as CompactFlop;

  const board = r.board.match(/../g)!;
  const rotated = board.map(x => x[0] + ROT[x[1]]);
  const boardSet = [...board].sort().join();
  const syms = PERMS.filter(m => swapCards(board, m).sort().join() === boardSet);
  for (const n of r.nodes) {
    if (n.actions.length < 2) continue;
    const find = (cs: string[]) => n.hands[cs.join("")] ?? n.hands[[cs[1], cs[0]].join("")];
    for (const [combo, own] of Object.entries(n.hands)) {
      const hole = combo.match(/../g)!;
      // attendu : moyenne des mains jumelles présentes dans le fichier brut (calcul indépendant de encodeFlop)
      const twins = [...new Map(syms.map(m => { const t = swapCards(hole, m); return [[...t].sort().join(), find(t)]; })).values()]
        .filter((v): v is number[] => !!v);
      const probs = own.map((_, i) => twins.reduce((a, v) => a + v[i], 0) / twins.length);
      for (const t of twins) t.forEach((x, i) => { const d = Math.abs(x - own[i]); if (d > asym) { asym = d; asymAt = `${r.board} ${combo} ligne [${n.path}]`; } });
      for (const [b, h] of [[board, hole], [rotated, hole.map(x => x[0] + ROT[x[1]])]]) {
        const got = flopStrategy(c, b, h, n.path);
        if (!got) { missing++; continue; }
        probs.forEach((p, i) => {
          const d = Math.abs(got.probs[i] - p);
          if (d > worst) { worst = d; worstAt = `${r.board} ${combo} ligne [${n.path}] action ${i}`; }
        });
        checked++;
      }
    }
  }
}
writeFileSync(join(outDir, "index.json"), JSON.stringify({ v: 1, flops: [...seen].sort() }));
console.log(`${files.length} flops convertis, ${seen.size} flops calculés distincts`);
console.log(`taille : brut ${(raw / 1e6).toFixed(1)} Mo → compact ${(out / 1e6).toFixed(1)} Mo (compressé à l'envoi : ${(gz / 1e6).toFixed(1)} Mo), soit ${(out / files.length / 1e3).toFixed(0)} Ko par flop (${(gz / files.length / 1e3).toFixed(0)} Ko compressé)`);
console.log(`vérification : ${checked} stratégies relues, ${missing} introuvables, plus grand écart ${(worst * 100).toFixed(2)} point (${worstAt})`);
console.log(`pour information, plus grand écart du solveur entre deux mains jumelles : ${(asym * 100).toFixed(1)} points (${asymAt})`);
if (missing) process.exitCode = 1;
