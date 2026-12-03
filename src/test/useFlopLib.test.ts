import { describe, it, expect, vi, afterEach } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import { gzipSync } from "node:zlib";
import { encodeFlop, type RawFlop } from "@/engines/flopLibrary";
import { useFlopLib } from "@/hooks/use-flop-lib";
import { trackPot } from "@/lib/potTracker";
import type { PlayerAction } from "@/components/ActionMenu";

// D66, phase 3 : pendant le chargement du fichier du flop, la page garde l'ancien conseil (FLOP_CHARGEMENT), puis
// la stratégie de la bibliothèque le remplace.
const A = (seatIdx: number, street: PlayerAction["street"], type: PlayerAction["type"], amountBB = 0): PlayerAction => ({ seatIdx, street, type, amountBB });
const ACTS = [A(0, "Preflop", "Fold"), A(1, "Preflop", "Fold"), A(2, "Preflop", "Fold"), A(3, "Preflop", "Raise", 2.5), A(4, "Preflop", "Fold"),
  A(5, "Preflop", "Call", 1.5), A(5, "Flop", "Check")];
const RAW: RawFlop = {
  spot: "btn_bb", board: "Kh7c2d", weight: 24, iterations: 80, exploit_pct: 0.87, seconds: 1, tree_nodes: 1,
  nodes: [
    { path: [], player: 0, actions: ["Check"], kinds: ["check"], pot: 5.5, hands: { "QhQd": [1] } },
    { path: [0], player: 1, actions: ["Check", "Bet 1.82 (33%)", "Bet 4.12 (75%)"], kinds: ["check", "bet", "bet"], pot: 5.5, hands: { "AsAd": [0.001, 0.452, 0.547] } },
  ],
};

afterEach(() => vi.unstubAllGlobals());

describe("useFlopLib", () => {
  it("chargement puis stratégie de ta main", async () => {
    let release!: () => void;
    const gate = new Promise<void>(r => { release = r; });
    const fetchMock = vi.fn(async (url: string) => {
      await gate;
      return new Response(new Uint8Array(gzipSync(JSON.stringify(encodeFlop(RAW)))), { status: 200 });
    });
    vi.stubGlobal("fetch", fetchMock);
    const steps = trackPot(ACTS, { blinds: { sbIdx: 4, bbIdx: 5 } }).steps;
    const { result } = renderHook(() => useFlopLib({ street: "Flop", analyzerMode: "cash", positions: ["UTG", "MP", "CO", "BTN", "SB", "BB"],
      userIdx: 3, steps, board: ["Kh", "7c", "2d"], hole: ["As", "Ad"], effStack: 100 }));
    expect(result.current?.skip).toBe("FLOP_CHARGEMENT");
    release();
    await waitFor(() => expect(result.current?.view).toBeTruthy());
    expect(fetchMock.mock.calls[0][0]).toBe("/flops/btn_bb/Kc7d2h.json.gz");
    expect(result.current?.hand).toBe("A♠A♦");
    expect(result.current?.view?.actions[2].freq).toBeCloseTo(0.547, 3);
  });
});
