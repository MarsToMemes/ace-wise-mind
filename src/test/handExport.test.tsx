import { describe, it, expect, beforeEach, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { HandHistory } from "@/components/HandHistory";
import { saveHand, exportHands, type HandSnapshot } from "@/lib/handHistory";

// Export de l'historique des mains (fichier JSON) : toutes les mains gardées dans ce navigateur, telles qu'enregistrées
// (cartes, board, actions saisies, même incomplètes), pour les rejouer et les analyser hors du site.
const base: HandSnapshot = {
  tableSize: 6, dealerIdx: 3, userIdx: 3, hole: ["As", "Kd"], flop: ["Ks", "9d", "4c"], turn: "Qh", river: null,
  folded: Array(6).fill(false), stack: 100, pot: 10, call: 0,
  actions: [{ seatIdx: 0, street: "Preflop", type: "Raise", amountBB: 2.5 }, { seatIdx: 3, street: "Preflop", type: "Call", amountBB: 2.5 }],
  shown: {},
};

describe("export de l'historique des mains", () => {
  beforeEach(() => localStorage.clear());

  it("le fichier contient toutes les mains, avec leurs actions", () => {
    saveHand(base, { at: 1000 });
    saveHand({ ...base, hole: ["7h", "7c"], flop: [], turn: null, actions: [] }, { at: 2000 });
    const j = JSON.parse(exportHands());
    expect(j.version).toBe(1);
    expect(j.hands).toHaveLength(2);
    expect(j.hands[1].actions).toEqual(base.actions);
    expect(j.hands[1].turn).toBe("Qh");
  });

  it("bouton « Exporter les mains » dans le panneau Historique : télécharge le fichier", () => {
    saveHand(base, { at: 1000 });
    const click = vi.fn();
    const orig = HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click = click;
    URL.createObjectURL = vi.fn(() => "blob:x");
    URL.revokeObjectURL = vi.fn();
    render(<HandHistory onReview={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: /historique/i }));
    fireEvent.click(screen.getByRole("button", { name: /exporter les mains/i }));
    expect(click).toHaveBeenCalledTimes(1);
    HTMLAnchorElement.prototype.click = orig;
  });
});
