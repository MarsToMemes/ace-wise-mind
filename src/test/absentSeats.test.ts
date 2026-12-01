import { describe, it, expect } from "vitest";
import { buildHandState } from "@/core/handState";
import { seatLabel, tableLayout } from "@/components/PokerTable";
import { nextHandSeat } from "@/lib/tableSeat";
import { siteView } from "@/lib/siteView";
import type { PlayerAction } from "@/components/ActionMenu";

// D65 (2) — joueur absent : assis mais sans cartes. Pas de blinde, ne parle jamais, sauté par le bouton et les blindes ;
// les positions se comptent entre les joueurs présents (5 présents = comme une table à 5).
const A = (seatIdx: number, type: PlayerAction["type"], amountBB = 0, street: PlayerAction["street"] = "Preflop"): PlayerAction => ({ seatIdx, street, type, amountBB });
const absentAt = (...seats: number[]) => Array.from({ length: 6 }, (_, i) => seats.includes(i));
const hand = (over: Partial<Parameters<typeof buildHandState>[0]> = {}) =>
  buildHandState({ tableSize: 6, dealerIdx: 0, heroIdx: 4, stacksBB: 100, hole: ["As", "Kd"], board: [], actions: [], ...over });

describe("joueurs absents (D65)", () => {
  it("positions : le siège absent n'a pas de position, les autres se comptent comme à 5", () => {
    const abs = absentAt(1);
    expect(Array.from({ length: 6 }, (_, i) => seatLabel(i, 0, 6, abs))).toEqual(["BTN", "", "SB", "BB", "UTG", "CO"]);
    // sans absent : inchangé
    expect(Array.from({ length: 6 }, (_, i) => seatLabel(i, 0, 6, absentAt()))).toEqual(["BTN", "SB", "BB", "UTG", "MP", "CO"]);
    expect(tableLayout(6, 0, abs)).toMatchObject({ dealer: 0, sb: 2, bb: 3, present: 5 });
  });

  it("absent à la place de la petite blinde : les blindes passent aux joueurs suivants, il ne mise rien", () => {
    const st = hand({ absent: absentAt(1) }).state;
    expect(st.seats[1].investedBB).toBe(0);
    expect(st.seats[2].investedBB).toBe(0.5);
    expect(st.seats[3].investedBB).toBe(1);
    expect(st.pot).toBe(1.5);
    expect(st.toAct).toBe(4);
  });

  it("un absent ne peut pas agir et n'est jamais attendu", () => {
    const r = hand({ absent: absentAt(5), actions: [A(4, "Fold"), A(5, "Fold")] });
    expect(r.errors.map(e => e.code)).toContain("ACTOR_INACTIVE");
    expect(r.errors.find(e => e.code === "ACTOR_INACTIVE")!.message).toMatch(/absent/);
    const ok = hand({ absent: absentAt(5), actions: [A(4, "Fold")] }).state;
    expect(ok.toAct).toBe(0);  // après UTG (siège 4), le CO (siège 5) est absent : au bouton
  });

  it("deux joueurs présents seulement : règles du tête-à-tête (le bouton est petite blinde et parle en premier)", () => {
    const st = hand({ heroIdx: 3, absent: absentAt(1, 2, 4, 5) }).state;
    expect(st.seats[0].investedBB).toBe(0.5);
    expect(st.seats[3].investedBB).toBe(1);
    expect(st.toAct).toBe(0);
  });

  it("sans absent, l'état de la main est identique à aujourd'hui", () => {
    const acts = [A(3, "Raise", 2.5), A(4, "Call", 2.5), A(5, "Fold"), A(0, "Fold"), A(1, "Fold"), A(2, "Call", 1.5)];
    expect(hand({ absent: absentAt(), actions: acts })).toEqual(hand({ actions: acts }));
  });

  it("main suivante : le bouton saute les sièges absents", () => {
    expect(nextHandSeat({ size: 6, dealer: 0, user: 4 }, absentAt(1))).toMatchObject({ dealer: 2 });
    expect(nextHandSeat({ size: 6, dealer: 5, user: 4 }, absentAt(0, 1))).toMatchObject({ dealer: 2 });
    expect(nextHandSeat({ size: 6, dealer: 0, user: 4 })).toMatchObject({ dealer: 1 });
  });

  it("la page compte les bonnes blindes (pot et à payer)", () => {
    // toi au siège 2 : grosse blinde sans absent, petite blinde quand le siège 1 est absent (il te reste 0,5 à payer)
    const live = { tableSize: 6, dealerIdx: 0, userIdx: 2, stacks: Array(6).fill(100), hole: ["As", "Kd"], board: [], actions: [A(4, "Fold"), A(5, "Fold"), A(0, "Fold")],
      folded: Array(6).fill(false), shown: {}, absent: absentAt(1) };
    const v = siteView({ live, tracked: true, stack: 100, potTyped: 0, callTyped: 0 });
    expect(v.dynamicPot).toBe(1.5);
    expect(v.userToCall).toBe(0.5);
  });
});
