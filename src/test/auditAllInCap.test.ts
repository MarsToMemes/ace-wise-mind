import { describe, it, expect } from "vitest";
import { siteView, tableLabels } from "@/lib/siteView";
import { guardAction } from "@/lib/actionGuard";
import { potOdds } from "@/lib/pokerEngine";
import { interpretVoice } from "@/lib/voiceInput";
import type { PlayerAction } from "@/components/ActionMenu";
import type { LiveHand } from "@/lib/liveHand";

// Audit, bug 2 — le tapis d'un joueur à 30 bb était compté 97,5 bb dans la cote. Deux causes : la saisie (montant tapé,
// dictée) n'était pas plafonnée au tapis du joueur, et « à payer », le pot et les libellés de la table venaient des
// montants saisis bruts au lieu du moteur de règles. 6 joueurs, bouton siège 0 : SB 1, BB 2, UTG 3, MP 4, CO 5.
const A = (seatIdx: number, type: PlayerAction["type"], amountBB = 0): PlayerAction => ({ seatIdx, street: "Preflop", type, amountBB });
const live = (actions: PlayerAction[], stacks: number[], userIdx: number): LiveHand =>
  ({ tableSize: 6, dealerIdx: 0, userIdx, stacks, hole: ["Ah", "Kd"], board: [], actions, folded: Array(6).fill(false), shown: {} });
const view = (l: LiveHand) => siteView({ live: l, tracked: true, stack: 100, potTyped: 0, callTyped: 0 });
/** Saisie action par action, comme la page : chaque action passe par le contrôle commun. */
const enter = (stacks: number[], userIdx: number, actions: PlayerAction[]) =>
  actions.reduce<PlayerAction[]>((acc, a) => { const g = guardAction(live(acc, stacks, userIdx), a); return g.ok ? [...acc, g.action] : acc; }, []);

// UTG (30 bb) limpe, toi (MP) relances à 2,5, les autres se couchent, UTG fait tapis : pot 34, à payer 27,5
const S1 = [100, 100, 100, 30, 100, 100];
const PRE = [A(3, "Call", 1), A(4, "Raise", 2.5), A(5, "Fold"), A(0, "Fold"), A(1, "Fold"), A(2, "Fold")];

describe("tapis plafonné au tapis réel du joueur (audit, bug 2)", () => {
  it("saisie : un tapis à 100 bb d'UTG (30 bb) est enregistré à 30 ; ton call de 97,5 est ramené à 27,5", () => {
    const g = guardAction(live(PRE, S1, 4), A(3, "Raise", 100));
    expect(g.ok).toBe(true);
    expect(g.action).toEqual(A(3, "Raise", 30));
    expect(g.note).toMatch(/tapis/);
    const c = guardAction(live([...PRE, A(3, "Raise", 30)], S1, 4), A(4, "Call", 97.5));
    expect(c.action).toEqual(A(4, "Call", 27.5));
  });

  it("scénario de l'audit : à payer 27,5, pot 34, équité requise 27,5 / 61,5 ≈ 44,7 % — même avec 100 enregistré", () => {
    for (const shove of [30, 100]) {
      const v = view(live([...PRE, A(3, "Raise", shove)], S1, 4));
      expect(v.userToCall).toBe(27.5);
      expect(v.dynamicPot).toBe(34);
      expect(v.tablePot).toBe(34);
      expect(potOdds(v.userToCall, v.dynamicPot)!.reqEquity).toBeCloseTo(44.7, 0);
    }
  });

  it("l'Alpha Engine reçoit les montants plafonnés (pot 34, mise 27,5), pas les tapis de départ", () => {
    const v = view(live([...PRE, A(3, "Raise", 100)], S1, 4));
    expect(v.facingBet).toBe(true);
    expect({ pot: v.dynamicPot, bet: v.userToCall }).toEqual({ pot: 34, bet: 27.5 });
  });

  it("main en cours de saisie (UTG ouvre à 2,5, rien d'autre saisi, cartes pas encore choisies) : libellé 2,5 et pot 4, rien n'est rendu", () => {
    const l = { ...live([A(3, "Raise", 2.5)], Array(6).fill(100), 4), hole: [] };
    const v = view(l);
    expect(tableLabels(l.actions, v)[3]?.amountBB).toBe(2.5);
    expect(v.tablePot).toBe(4);
    expect(v.currentBet).toBe(2.5);
  });

  // UTG 80, MP 150, BTN 30 tous à tapis (CO, SB, BB couchés) : MP ne peut être payé que jusqu'à 80, le reste lui revient
  const S2 = [30, 100, 100, 80, 150, 100];
  const shoves = (amt: number[]) => [A(3, "Raise", amt[0]), A(4, "Raise", amt[1]), A(5, "Fold"), A(0, "Raise", amt[2]), A(1, "Fold"), A(2, "Fold")];
  it("UTG 80 / MP 150 / BTN 30 à tapis : libellés 80 / 80 / 30 et pot 191,5 (saisis 100 / 100 / 100 ou par le contrôle)", () => {
    const entered = enter(S2, 5, shoves([100, 150, 100]));
    expect(entered.find(a => a.seatIdx === 0)).toEqual(A(0, "Call", 30));   // tapis plus court que la mise : call à tapis
    for (const acts of [shoves([100, 100, 100]), entered]) {
      const v = view(live(acts, S2, 5));
      const lab = tableLabels(acts, v);
      expect([lab[3]?.amountBB, lab[4]?.amountBB, lab[0]?.amountBB]).toEqual([80, 80, 30]);
      expect(v.tablePot).toBe(191.5);
    }
  });

  it("dictée « UTG tapis, MP tapis, CO fold, bouton tapis… » : chaque tapis est celui du siège (80, 150, 30), libellés 80 / 80 / 30, pot 191,5", () => {
    const r = interpretVoice({ size: 6, dealerIdx: 0, userIdx: 5, actions: [], board: [], hole: [], folded: Array(6).fill(false),
      stack: 100, stacks: S2, blinds: true, startPot: 0 }, "UTG tapis, MP tapis, moi fold, bouton tapis, small fold, big fold");
    const tapis = r.actions.filter(a => a.type !== "Fold");
    expect(tapis.map(a => [a.seatIdx, a.amountBB])).toEqual([[3, 80], [4, 150], [0, 30]]);
    const acts = enter(S2, 5, r.actions);
    const v = view(live(acts, S2, 5));
    const lab = tableLabels(acts, v);
    expect([lab[3]?.amountBB, lab[4]?.amountBB, lab[0]?.amountBB]).toEqual([80, 80, 30]);
    expect(v.tablePot).toBe(191.5);
  });
});
