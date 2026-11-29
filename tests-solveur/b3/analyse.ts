// B3 — Analyse de la faille : on rejoue les donnes de B3 (exploiteur contre site, mêmes graines, mêmes parties) avec
// un journal tenu par l'analyste, qui voit les deux mains (l'exploiteur, lui, ne voit toujours que la sienne).
//  1) d'où vient le gain : chaque partie est rangée par sa fin (le site se couche, l'exploiteur se couche, abattage),
//     la street et la dernière mise de l'exploiteur ; contribution = (gain de l'exploiteur − gain du site) / 2 ;
//  2) les réponses du site aux mises de l'exploiteur : prix (part de pot qu'il faut pour payer), part de pot réelle
//     de la main du site contre la main que l'exploiteur avait vraiment, et ce que payer aurait rapporté de plus que se
//     coucher. Face à un tapis (plus aucune décision ensuite), c'est exact ; en moyenne sur beaucoup de mains, c'est la
//     perte réelle de chaque choix contre la façon de jouer de l'exploiteur ;
//  3) ce que le conseiller croyait : son équité contre la range qu'il prête à l'exploiteur (modèle du banc, sans
//     resserrement), et celle du conseil de la page (range resserrée par la taille de la mise, ta vraie range — D47).
import { rank7, categoryOf } from "@/engines/handEval7";
import { deal, playGame, type Player } from "../b4/match";
import { adviceFor } from "../b4/joueur";
import { decide, adviceAt, myRange, type View, type Choice } from "../b4/joueurPage";
import { handPercentile } from "@/engines/postflopRanges";
import { slotsFor } from "@/engines/matchupRanges";
import { minimumDefense } from "@/engines/allInDefense";
import { makeLBR, newStats, sharesVs } from "./lbr";
import { sitePolicy, type Hole } from "./politique";

export const CATS = ["hauteur", "paire", "deux paires", "brelan", "quinte", "couleur", "full", "carré", "quinte flush"];

export interface Reponse {
  street: string; taille: string; act: string; allIn: boolean; prix: number; part: number; gainPayer: number;
  cat: string; modele: number; modelePage: number; actPage: string; pot: number; toCall: number;
}
export interface Partie { contrib: number; fin: string; street: string; derniere: string }
/** Face à un tapis (flop, turn) : défense prévue (défense minimale sur la range que le site s'attribue) et défense réelle
 *  (part de sa vraie range — celle que l'exploiteur suit en rejouant sa stratégie — qui est dans ce « haut de range »). */
export interface RangePropre { hole: string[]; board: string[]; lbrHole: string[]; villainSlot: string; pot: number; toCall: number; act: string; part: number; street: string; mdf: number; defenseReelle: number; vraieMasse: number; vraieCombos: number; modeleCombos: number; centileMoyen: number; mainCentileModele: number; mainCentileVrai: number }

export function analyseDeals(seed: number, ks: number[]) {
  const parties: Partie[] = [], reponses: Reponse[] = [], propre: RangePropre[] = [];
  const stats = newStats();
  for (const k of ks) {
    const d = deal(seed, k);
    for (const lbrFirst of [true, false]) {
      const lbr = makeLBR("exploiteur", sitePolicy, stats);
      let lbrHole: Hole = ["", ""], lastLbr: { label: string; street: string; allIn: boolean } | null = null;
      let last = { who: "", kind: "", street: "" }, lastAggr = "aucune";
      const lbrW: Player = {
        name: "exploiteur",
        begin: (role, info) => { lbrHole = info.hole; lastLbr = null; lbr.begin!(role, info); },
        observe: (v, ch) => lbr.observe!(v, ch),
        decide: (v, r, ctx) => {
          const c = lbr.decide(v, r, ctx);
          const aggr = c.kind === "bet" || c.kind === "raise";
          const max = v.legal.raise?.maxTo ?? (v.legal.bet ? v.legal.bet.max + v.myStreet : 0);
          const allIn = aggr && Math.abs((c.to ?? 0) - max) < 1e-9;
          const frac = aggr ? ((c.to ?? 0) - v.myStreet) / Math.max(1e-9, v.pot + v.toCall) : 0;
          lastLbr = aggr ? { label: allIn ? "tapis" : frac > 0.75 ? "pot" : "moitié du pot", street: v.street, allIn } : null;
          if (lastLbr) lastAggr = `${lastLbr.label} (${v.street.toLowerCase()})`;
          last = { who: "exploiteur", kind: c.kind, street: v.street };
          return c;
        },
      };
      const siteW: Player = {
        name: "site",
        decide: (v: View): Choice => {
          const c = decide(v);
          if (lastLbr && v.toCall > 0 && lastLbr.street === v.street) {
            const part = sharesVs(v.hole, v.board, [lbrHole])[0];
            const adv = v.street === "River" ? null : adviceFor(v, false), advP = v.street === "River" ? null : adviceAt(v);
            if (lastLbr.allIn && v.street !== "River") {
              // la range que le site s'attribue (sa vraie range, D47) contre celle que suit l'exploiteur
              const model = myRange(v);
              const vraie = lbr.peek().filter(x => !x.h.some(c => v.board.includes(c)));
              const mdf = minimumDefense(v.pot, v.toCall);
              let top = 0, tot = 0, cs = 0;
              for (const x of vraie) { const p = handPercentile(x.h, model, v.board); tot += x.w; cs += x.w * p; if (p >= 1 - mdf) top += x.w; }
              const mineVrai = (() => { const me = handPercentile(v.hole, vraie.map(x => ({ cards: x.h, w: x.w })), v.board); return me; })();
              propre.push({ hole: v.hole, board: v.board, lbrHole, villainSlot: v.pfr === v.me ? slotsFor(v.pfrPos, v.callPos, "srp").caller : slotsFor(v.pfrPos, v.callPos, "srp").pfr, pot: v.pot, toCall: v.toCall, act: c.kind, part, street: v.street, mdf, defenseReelle: tot > 0 ? top / tot : 0, vraieMasse: tot, vraieCombos: vraie.length, modeleCombos: model.length, centileMoyen: tot > 0 ? cs / tot : 0, mainCentileModele: handPercentile(v.hole, model, v.board), mainCentileVrai: mineVrai });
            }
            reponses.push({
              street: v.street, taille: lastLbr.label, act: c.kind, allIn: lastLbr.allIn || v.toCall >= v.remaining - 1e-9,
              prix: v.toCall / (v.pot + v.toCall), part, gainPayer: part * (v.pot + v.toCall) - v.toCall,
              cat: CATS[categoryOf(rank7([...v.hole, ...v.board]))],
              modele: adv ? adv.stats.handEquity / 100 : NaN, modelePage: advP ? advP.stats.handEquity / 100 : NaN,
              actPage: advP ? (advP.action as string) : "", pot: v.pot, toCall: v.toCall,
            });
          }
          lastLbr = null;
          last = { who: "site", kind: c.kind, street: v.street };
          return c;
        },
      };
      const g = playGame(d, lbrFirst ? [lbrW, siteW] : [siteW, lbrW], false);
      const [nl, ns] = lbrFirst ? [g.net[0], g.net[1]] : [g.net[1], g.net[0]];
      const fin = last.kind === "fold" ? (last.who === "site" ? "le site se couche" : "l'exploiteur se couche") : "abattage";
      parties.push({ contrib: (nl - ns) / 2, fin, street: last.street, derniere: lastAggr });
    }
  }
  return { parties, reponses, propre };
}
