import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { I18nProvider } from "@/lib/i18n";
import { PokerTable } from "@/components/PokerTable";

// D65 (2) — table : mode « Absent », siège absent grisé et sans position.
const base = {
  size: 6 as const, dealerIdx: 0, userIdx: 4, mode: "absent" as const, folded: Array(6).fill(false),
  streetContribs: Array(6).fill(0), lastActions: Array(6).fill(null), currentBet: 1, defaultRaise: 2.5,
  onSeatClick: () => {}, onPlayerAction: () => {}, onModeChange: () => {}, onSizeChange: () => {},
};
const renderTable = (p: Partial<React.ComponentProps<typeof PokerTable>> = {}) =>
  render(<I18nProvider><PokerTable {...base} {...p} /></I18nProvider>);

describe("table : joueurs absents (D65)", () => {
  it("le bouton « Absent » n'apparaît que si la table suit les absents", () => {
    renderTable({ mode: "user" });
    expect(screen.queryByRole("button", { name: "Absent" })).toBeNull();
    const onModeChange = vi.fn();
    renderTable({ mode: "user", absent: Array(6).fill(false), onModeChange });
    fireEvent.click(screen.getByRole("button", { name: "Absent" }));
    expect(onModeChange).toHaveBeenCalledWith("absent");
  });

  it("un siège absent est marqué ABSENT, sans position ; les autres sont recomptés ; un clic le signale à la page", () => {
    const onSeatClick = vi.fn();
    const absent = [false, true, false, false, false, false];
    renderTable({ absent, onSeatClick });
    expect(screen.getByText("ABSENT")).toBeTruthy();
    expect(screen.getByRole("button", { name: /^Siège \d+ SB$/ })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^Siège \d+ MP$/ })).toBeNull();
    fireEvent.click(screen.getByText("ABSENT").closest("button")!);
    expect(onSeatClick).toHaveBeenCalledWith(1);
  });
});
