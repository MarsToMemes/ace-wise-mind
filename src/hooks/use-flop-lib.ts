// Bibliothèque de flops (D66, phase 3) : charge le fichier du flop quand la main correspond à un spot calculé, et donne
// à la Décision synthétique la stratégie de ta main, ou la raison pour laquelle la bibliothèque ne répond pas.
import { useEffect, useMemo, useState } from "react";
import { loadFlop, type CompactFlop } from "@/engines/flopLibrary";
import { flopLibQuery, flopLibAdvice, type FlopLibInput } from "@/lib/flopLibSpot";
import type { FlopLibEntry } from "@/lib/verdict";

const SUIT: Record<string, string> = { s: "♠", h: "♥", d: "♦", c: "♣" };
const pretty = (cards: string[]) => cards.map(c => c[0].replace("T", "10") + (SUIT[c[1]] ?? c[1])).join("");

export function useFlopLib(inp: FlopLibInput): FlopLibEntry | null {
  const key = JSON.stringify([inp.street, inp.analyzerMode, inp.positions, inp.userIdx, inp.board, inp.hole, inp.effStack,
    inp.steps.map(s => [s.action.seatIdx, s.action.street, s.action.type, s.action.amountBB, s.potBefore])]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const q = useMemo(() => flopLibQuery(inp), [key]);
  const fileKey = q.query ? `${q.query.spot}|${q.query.board.join("")}` : "";
  const [loaded, setLoaded] = useState<{ key: string; file: CompactFlop | null } | null>(null);
  useEffect(() => {
    if (!q.query) return;
    let live = true;
    loadFlop(q.query.spot, q.query.board).then(file => { if (live) setLoaded({ key: fileKey, file }); });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fileKey]);
  return useMemo(() => {
    if (!q.query) return q.skip ? { view: null, skip: q.skip, why: q.why, ...(q.gap ? { gap: q.gap } : {}) } : null;
    if (!loaded || loaded.key !== fileKey) return { view: null, skip: "FLOP_CHARGEMENT", why: null };
    if (!loaded.file) {
      return { view: null, skip: "FLOP_HORS_BIBLIOTHEQUE", why: "Bibliothèque de flops : fichier de ce flop introuvable.", gap: `${q.query.spotName} : flop absent de la bibliothèque` };
    }
    return { ...flopLibAdvice(q.query, loaded.file), hand: pretty(q.query.hole) };
  }, [q, loaded, fileKey]);
}
