// B3 — Contrôle de la vraie range (D47) : sur les parties de B3, à chaque décision du site (flop, turn, river), la range
// que le site se donne (calculée par la page : ses décisions passées rejouées main par main, b4/joueurPage.ts) doit être
// celle que l'exploiteur suit en observant le site. Lancer : npx vite-node --mode production tests-solveur/b3/controleVraieRange.ts [N]
import { deal, playGame, type Player } from "../b4/match";
import { decide, myRange, riverPolicy, type View } from "../b4/joueurPage";
import { makeLBR, newStats } from "./lbr";
import { sitePolicy } from "./politique";

export function controleVraieRange(seed: number, situations: number) {
  const out: { street: string; identique: boolean; tailles: boolean; mains: number; ms: number; detail?: string }[] = [];
  const stats = newStats();
  for (let k = 0; k < 2000 && out.length < situations; k++) {
    const d = deal(seed, k);
    for (const lbrFirst of [true, false]) {
      if (out.length >= situations) break;
      const lbr = makeLBR("exploiteur", sitePolicy, stats);
      const lbrHole = lbrFirst ? d.pfrCards : d.callCards;
      let prevRiver: View | null = null;
      const siteW: Player = {
        name: "site",
        decide: (v: View) => {
          if (v.history.some(h => h.who === v.me) && out.length < situations) {
            const t0 = performance.now();
            // l'exploiteur retire aussi ses propres cartes : on compare sur ce qu'il peut voir
            const mine = myRange(v).filter(x => !x.cards.some(c => lbrHole.includes(c))).map(x => x.cards.join(""));
            const ms = performance.now() - t0;
            const lb = new Set(lbr.peek().filter(x => !x.h.some(c => v.board.includes(c))).map(x => x.h.join("")));
            const same = mine.length === lb.size && mine.every(h => lb.has(h));
            const extra = mine.filter(h => !lb.has(h)), missing = [...lb].filter(h => !mine.includes(h));
            // mains en trop : ce qu'elles auraient joué à ta décision précédente de la river (si c'en était une)
            const pol = !same && prevRiver ? riverPolicy(prevRiver) : null;
            // écart prévu (D47) : la vraie range compare le type d'action, pas le montant ; une main qui aurait misé une
            // autre taille reste dans la range du site, l'exploiteur (qui voit les montants exacts) l'enlève
            const lastBet = [...v.history].reverse().find(h => h.who === v.me && h.street === "River" && h.kind === "bet");
            const tailles = !same && missing.length === 0 && !!pol && !!lastBet && extra.every(h => { const c = pol([h.slice(0, 2), h.slice(2)]); return c?.kind === "bet" && Math.abs((c.to ?? 0) - lastBet.to) > 1e-9; });
            const why = pol ? extra.slice(0, 6).map(h => { const c = pol([h.slice(0, 2), h.slice(2)]); return `${h}→${c ? c.kind + (c.to ?? "") : "?"}`; }).join(" ") : "";
            out.push({ street: v.street, identique: same, tailles, mains: lb.size, ms, detail: same ? undefined : `${why} ; donne ${k}, ${v.board.join("")}, ${v.history.map(h => h.who + h.kind + h.to).join(" ")} ; site ${mine.length}, exploiteur ${lb.size} ; en trop ${extra.slice(0, 6).join(" ")} ; manquantes ${missing.slice(0, 6).join(" ")}` });
          }
          if (v.street === "River") prevRiver = v;
          return decide(v);
        },
      };
      playGame(d, lbrFirst ? [lbr, siteW] : [siteW, lbr], false);
    }
  }
  return { out, horsRange: stats.horsRange, vide: stats.vide };
}
