import { describe, it, expect } from "vitest";
import { isBoardNuts } from "@/engines/postflopAdvisor";

// S6d — « haut de ta range » n'est pas « les nuts ». Le conseiller disait « Tu as les nuts » pour toute main du haut de
// ta range (93e centile et plus) ; il ne le dit plus que si aucune main ne bat la tienne sur ce board.
describe("les nuts, au sens strict (S6d)", () => {
  it("quinte flush royale au board → nuts", () => {
    expect(isBoardNuts(["As", "Ks"], ["Qs", "Js", "Ts", "2d", "3c"])).toBe(true);
  });
  it("brelan max sur un board à trois piques : battu par une couleur → pas les nuts", () => {
    expect(isBoardNuts(["Kh", "Kd"], ["Ks", "9s", "4s"])).toBe(false);
  });
  it("couleur max (as de pique) sur board non pairé sans quinte flush possible → nuts", () => {
    expect(isBoardNuts(["As", "2s"], ["Ks", "9s", "4s", "7d", "Jc"])).toBe(true);
  });
  it("brelan max sur board sec arc-en-ciel → nuts au flop", () => {
    expect(isBoardNuts(["Kh", "Kd"], ["Ks", "9c", "4d"])).toBe(true);
  });
});
