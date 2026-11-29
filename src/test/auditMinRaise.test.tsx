import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { I18nProvider } from "@/lib/i18n";
import { ActionMenu, type PlayerAction } from "@/components/ActionMenu";
import { guardAction } from "@/lib/actionGuard";
import type { LiveHand } from "@/lib/liveHand";

// le curseur (Radix) mesure sa taille : jsdom n'a pas ResizeObserver
globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} } as never;

// Audit, bug 1 — relance minimum illégale acceptée. Après une ouverture à 2,5 bb (relance de 1,5 au-dessus de la BB),
// le minimum légal est 4 bb. Toute saisie (clic, montant tapé, voix) passe par le même contrôle (lib/actionGuard.ts),
// qui demande au moteur de règles (core/handState.ts) si l'action est légale.
const A = (seatIdx: number, type: PlayerAction["type"], amountBB = 0): PlayerAction => ({ seatIdx, street: "Preflop", type, amountBB });
// 6 joueurs, bouton siège 0 : SB 1, BB 2, UTG 3, MP 4, CO 5
const hand = (actions: PlayerAction[], stacks = Array(6).fill(100)): LiveHand => ({
  tableSize: 6, dealerIdx: 0, userIdx: 4, stacks, hole: [], board: [], actions, folded: Array(6).fill(false), shown: {},
});

describe("relance minimum (audit, bug 1)", () => {
  it("relance à 3 bb après une ouverture à 2,5 bb : refusée", () => {
    const g = guardAction(hand([A(3, "Raise", 2.5)]), A(4, "Raise", 3));
    expect(g.ok).toBe(false);
    if (!g.ok) expect(g.reason).toMatch(/au moins 4 bb/);
  });

  it("relance à 4 bb après une ouverture à 2,5 bb : acceptée", () => {
    const g = guardAction(hand([A(3, "Raise", 2.5)]), A(4, "Raise", 4));
    expect(g).toEqual({ ok: true, action: A(4, "Raise", 4) });
  });

  // Comportement choisi (règle A, docs/DECISIONS.md D2) : un tapis plus court que la relance minimum reste légal ; il ne
  // rouvre pas les enchères pour qui a déjà parlé (UTG ne peut plus que payer ou se coucher), mais un joueur qui n'a pas
  // encore parlé (le CO) peut relancer, au minimum à 3 + 1,5 = 4,5 bb.
  it("tapis court (3 bb) sous la relance minimum : légal, et ne rouvre pas les enchères pour UTG", () => {
    const stacks = [100, 100, 100, 100, 3, 100];
    const open = [A(3, "Raise", 2.5)];
    expect(guardAction(hand(open, stacks), A(4, "Raise", 3))).toEqual({ ok: true, action: A(4, "Raise", 3) });
    const shoved = [...open, A(4, "Raise", 3)];
    expect(guardAction(hand(shoved, stacks), A(5, "Raise", 4)).ok).toBe(false);
    expect(guardAction(hand(shoved, stacks), A(5, "Raise", 4.5)).ok).toBe(true);
    const back = [...shoved, A(5, "Fold"), A(0, "Fold"), A(1, "Fold"), A(2, "Fold")];
    const reraise = guardAction(hand(back, stacks), A(3, "Raise", 6));
    expect(reraise.ok).toBe(false);
    if (!reraise.ok) expect(reraise.reason).toMatch(/Payer ou se coucher/);
    expect(guardAction(hand(back, stacks), A(3, "Call", 0.5)).ok).toBe(true);
  });

  it("menu d'action : 3 bb tapés face à 2,5 → bouton désactivé et minimum affiché ; 4 bb → relance envoyée", () => {
    const onAction = vi.fn();
    render(<I18nProvider><div style={{ position: "relative" }}>
      <ActionMenu open onOpenChange={() => {}} anchor={{ x: 50, y: 50 }} currentBet={2.5} betLevel={2.5} defaultRaise={7.5}
        minRaiseTo={4} stackBB={100} potBB={4} street="Preflop" onAction={onAction} />
    </div></I18nProvider>);
    const input = screen.getByRole("textbox");
    fireEvent.change(input, { target: { value: "3" } });
    const btn = screen.getByRole("button", { name: /^(Raise|Relancer) 3$/ });
    expect((btn as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText(/Relance minimum : 4 bb/)).toBeTruthy();
    fireEvent.click(btn);
    expect(onAction).not.toHaveBeenCalled();
    fireEvent.change(input, { target: { value: "4" } });
    fireEvent.click(screen.getByRole("button", { name: /^(Raise|Relancer) 4$/ }));
    expect(onAction).toHaveBeenCalledWith({ type: "Raise", amountBB: 4 });
  });
});
