// Contrôle commun de toute action saisie sur la table (clic, montant tapé, voix) avant qu'elle soit enregistrée : le
// moteur de règles (core/handState.ts, rejoué comme la page par lib/liveHand.ts) dit si elle est légale. Audit, bug 1 :
// une relance sous le minimum, ou une relance alors que les enchères ne sont pas rouvertes, est refusée.
import type { PlayerAction } from "@/components/ActionMenu";
import { replayLive, type LiveHand } from "@/lib/liveHand";

/** ok : l'action (éventuellement corrigée) peut être enregistrée ; sinon `reason` dit pourquoi elle est refusée. */
export interface GuardResult { ok: boolean; action: PlayerAction; reason?: string; note?: string }

/** Erreurs du moteur qui refusent l'action (les autres, ex. parole hors tour, restent des avertissements de la page). */
const REFUSE = new Set(["RAISE_BELOW_MIN", "RAISE_NOT_REOPENED", "BET_BELOW_MIN"]);
const EPS = 1e-6;

export function guardAction(h: LiveHand, a: PlayerAction): GuardResult {
  if (h.dealerIdx < 0 || a.type === "Fold" || a.type === "Check") return { ok: true, action: a };
  const before = replayLive(h).state;
  const seat = before.seats[a.seatIdx];
  if (!seat) return { ok: true, action: a };
  // un tapis (tout ce qui reste au joueur) est toujours permis, même sous la relance minimum
  const allInTo = seat.streetBB + seat.remainingBB;
  const allIn = (a.type === "Bet" || a.type === "Raise") && a.amountBB >= allInTo - EPS;
  const res = replayLive({ ...h, actions: [...h.actions, a] });
  const idx = res.state.history.lastIndexOf(a);
  const bad = res.errors.find(e => e.actionIdx === idx && REFUSE.has(e.code) && !(allIn && e.code !== "RAISE_NOT_REOPENED"));
  return bad ? { ok: false, action: a, reason: bad.message } : { ok: true, action: a };
}
