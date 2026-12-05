import { describe, it, expect } from "vitest";
import { blockerAdvice } from "@/lib/blockerAdvice";
import type { Combo } from "@/engines/rangeVsRange";

// D73, correction : la ligne « Bloqueurs » pour bluffer ne s'affiche pas à la river quand ta main a une paire (elle
// gagne parfois à l'abattage : ce n'est pas un bluff), même si le site la classe « faible ».
const R = (...hands: [string, string][]): Combo[] => hands.map(cards => ({ cards, w: 1 }));
const board = ["Qh", "Td", "6c", "3c", "Ks"];
const villain = R(["Th", "9h"], ["Jh", "8h"], ["9s", "8s"], ["Kc", "9c"]);
const base = { street: "River" as const, heroStrength: "weak" as const, opponents: 1, toCall: 0, board, villain, betPct: 50 };

describe("pas de ligne bluff avec une paire à la river", () => {
  it("D♣9♣ (deuxième paire) : rien", () => {
    expect(blockerAdvice({ ...base, hole: ["Qc", "9c"] })).toBeNull();
  });
  it("A♣5♦ (rien) : la ligne reste", () => {
    expect(blockerAdvice({ ...base, hole: ["Ac", "5d"] })).not.toBeNull();
  });
  it("à la turn, une paire avec un tirage reste un candidat (inchangé)", () => {
    expect(blockerAdvice({ ...base, street: "Turn", board: board.slice(0, 4), hole: ["Qc", "9c"], heroStrength: "draw" })).not.toBeNull();
  });
});
