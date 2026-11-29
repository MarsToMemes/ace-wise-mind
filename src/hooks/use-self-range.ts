import { useEffect, useState } from "react";
import { selfRangeOnPage, type PastNode, type SelfRangeResult } from "@/lib/selfRangePage";
import type { Combo } from "@/engines/rangeVsRange";

export interface SelfRangeState { status: "idle" | "running" | "done"; progress: number; result: SelfRangeResult | null }

// résultats déjà calculés (même main, mêmes actions) : la page ne refait pas le calcul à chaque affichage
const cache = new Map<string, SelfRangeResult>();

/** Ta vraie range (D47, étape 3b), calculée par morceaux sans figer la page ; recommencée si la main change. */
export function useSelfRange(start: Combo[] | null, nodes: PastNode[] | null, key: string, currentStreet?: string): SelfRangeState {
  const [state, setState] = useState<SelfRangeState>({ status: "idle", progress: 0, result: null });
  useEffect(() => {
    if (!start || !nodes || !nodes.length || !key) { setState({ status: "idle", progress: 0, result: null }); return; }
    const hit = cache.get(key);
    if (hit) { setState({ status: "done", progress: 1, result: hit }); return; }
    let stop = false, last = 0;
    setState({ status: "running", progress: 0, result: null });
    // l'avancement redessine toute la page : au plus une mise à jour toutes les 300 ms
    const onProgress = (p: number) => {
      const now = Date.now();
      if (stop || now - last < 300) return;
      last = now;
      setState(s => ({ ...s, progress: p }));
    };
    selfRangeOnPage(start, nodes, { cancelled: () => stop, onProgress, currentStreet })
      .then(r => {
        if (stop || !r) return;
        cache.set(key, r);
        if (cache.size > 50) cache.delete(cache.keys().next().value as string);
        setState({ status: "done", progress: 1, result: r });
      })
      .catch(() => { if (!stop) setState({ status: "idle", progress: 0, result: null }); });
    return () => { stop = true; };
    // la clé résume la main (cartes, board, actions, range de départ)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return state;
}
