import { describe, it, expect } from "vitest";
import { countAnalyzedHand, emptyCounters, addCounters, secondaryTags, hudTags, type Counters } from "@/engines/playerStats";
import type { PlayerAction } from "@/components/ActionMenu";

// D80, phase 1 : compteur « il mise quand on lui checke » (après le flop, quelqu'un a checké avant lui sur la street,
// personne n'a encore misé) et tag « Mise quand on checke » (55 % et plus sur 8 occasions et plus).
const A = (seatIdx: number, street: PlayerAction["street"], type: PlayerAction["type"], amountBB = 0): PlayerAction => ({ seatIdx, street, type, amountBB });
// Table à 6 : 0 UTG, 1 MP, 2 CO, 3 BTN, 4 SB, 5 BB ; la BB ouvre ? non : le CO relance, le BTN paie, la BB paie
const positions = { 0: "UTG", 1: "MP", 2: "CO", 3: "BTN", 4: "SB", 5: "BB" };
const PRE = [A(0, "Preflop", "Fold"), A(1, "Preflop", "Fold"), A(2, "Preflop", "Raise", 2.5), A(3, "Preflop", "Call", 2.5), A(4, "Preflop", "Fold"), A(5, "Preflop", "Call", 1.5)];
const count = (actions: PlayerAction[], boardCards = 3) => countAnalyzedHand({ positions, boardCards, actions, potStartBB: 1.5 });

describe("le compteur", () => {
  it("la BB et le CO checkent, le BTN mise : occasion et mise pour le BTN", () => {
    const r = count([...PRE, A(5, "Flop", "Check"), A(2, "Flop", "Check"), A(3, "Flop", "Bet", 4)]);
    expect(r[3]).toMatchObject({ stabOpp: 1, stab: 1 });
  });
  it("tout le monde checke : occasion sans mise pour le BTN", () => {
    const r = count([...PRE, A(5, "Flop", "Check"), A(2, "Flop", "Check"), A(3, "Flop", "Check")]);
    expect(r[3]).toMatchObject({ stabOpp: 1, stab: 0 });
  });
  it("personne n'a checké avant lui : pas d'occasion (la BB parle la première)", () => {
    const r = count([...PRE, A(5, "Flop", "Bet", 3)]);
    expect(r[5]).toMatchObject({ stabOpp: 0, stab: 0 });
  });
  it("le c-bet du relanceur préflop au flop ne compte pas (compteur de c-bet à part)", () => {
    const r = count([...PRE, A(5, "Flop", "Check"), A(2, "Flop", "Bet", 3)]);
    expect(r[2]).toMatchObject({ stabOpp: 0, stab: 0 });
  });
  it("à la turn, le relanceur qui mise après un check compte (ce n'est plus un c-bet)", () => {
    const r = count([...PRE, A(5, "Flop", "Check"), A(2, "Flop", "Check"), A(3, "Flop", "Check"),
      A(5, "Turn", "Check"), A(2, "Turn", "Bet", 3)], 4);
    expect(r[2]).toMatchObject({ stabOpp: 1, stab: 1 });
  });
  it("après une mise, plus d'occasion (c'est payer ou relancer)", () => {
    const r = count([...PRE, A(5, "Flop", "Check"), A(2, "Flop", "Bet", 3), A(3, "Flop", "Call", 3)]);
    expect(r[3]).toMatchObject({ stabOpp: 0 });
  });
});

describe("le tag « Mise quand on checke »", () => {
  const C = (o: Partial<Counters>): Counters => ({ ...emptyCounters(), hands: 60, ...o });
  const ids = (c: Counters) => secondaryTags(c).map(t => t.id);
  it("5 mises sur 8 occasions (62 %) : tag, avec le conseil et le détail", () => {
    const t = secondaryTags(C({ stabOpp: 8, stab: 5 })).find(x => x.id === "miseSurCheck")!;
    expect(t.label).toBe("Mise quand on checke");
    expect(t.advice).toMatch(/checke-lui/);
    expect(t.detail).toMatch(/5 sur 8/);
    expect(hudTags(C({ stabOpp: 8, stab: 5 }))).toContain("Mise si check");
  });
  it("4 sur 8 (50 %), ou 4 sur 6 (pas assez d'occasions) : pas de tag", () => {
    expect(ids(C({ stabOpp: 8, stab: 4 }))).not.toContain("miseSurCheck");
    expect(ids(C({ stabOpp: 6, stab: 4 }))).not.toContain("miseSurCheck");
  });
});

describe("anciennes fiches", () => {
  it("sans le compteur : lisibles, ajout sans NaN", () => {
    const old = { ...emptyCounters() } as Partial<Counters>;
    delete (old as Record<string, number>).stabOpp;
    delete (old as Record<string, number>).stab;
    const m = addCounters(old as Counters, { stabOpp: 1, stab: 1 });
    expect([m.stabOpp, m.stab]).toEqual([1, 1]);
    expect(secondaryTags(old)).toEqual([]);
  });
});
