// Contrôle commun de toute action saisie sur la table (clic, montant tapé, voix) avant qu'elle soit enregistrée : le
// moteur de règles (core/handState.ts, rejoué comme la page par lib/liveHand.ts) dit si elle est légale. Audit, bug 1 :
// une relance sous le minimum, ou une relance alors que les enchères ne sont pas rouvertes, est refusée. Bug 2 : un montant
// est ramené au tapis du joueur (mise, relance) ou à ce qu'il doit (call) ; un tapis plus court que la mise est un call.
import type { PlayerAction } from "@/components/ActionMenu";
import { replayLive, type LiveHand } from "@/lib/liveHand";

/** ok : l'action (éventuellement corrigée) peut être enregistrée ; sinon `reason` dit pourquoi elle est refusée. */
export interface GuardResult { ok: boolean; action: PlayerAction; reason?: string; note?: string }

/** Erreurs du moteur qui refusent l'action (les autres, ex. parole hors tour, restent des avertissements de la page). */
const REFUSE = new Set(["RAISE_BELOW_MIN", "RAISE_NOT_REOPENED", "BET_BELOW_MIN"]);
const EPS = 1e-6;
const r2 = (x: number) => Math.round(x * 100) / 100;
const fmt = (x: number) => String(r2(x)).replace(".", ",");

export function guardAction(h: LiveHand, a: PlayerAction): GuardResult {
  if (h.dealerIdx < 0 || a.type === "Fold" || a.type === "Check") return { ok: true, action: a };
  const before = replayLive(h).state;
  const seat = before.seats[a.seatIdx];
  if (!seat) return { ok: true, action: a };
  // un tapis (tout ce qui reste au joueur) est toujours permis, même sous la relance minimum
  const allInTo = r2(seat.streetBB + seat.remainingBB);
  const toCall = r2(Math.min(Math.max(0, before.currentBet - seat.streetBB), seat.remainingBB));
  let note: string | undefined;
  // audit, bug 2 : jamais plus que le tapis du joueur
  if (a.type === "Call" && Math.abs(a.amountBB - toCall) > 0.011 && toCall > EPS) {
    note = `Call de ${fmt(a.amountBB)} bb compté ${fmt(toCall)} bb${toCall >= seat.remainingBB - EPS ? " (tapis)" : ""}.`;
    a = { ...a, amountBB: toCall };
  } else if ((a.type === "Bet" || a.type === "Raise") && a.amountBB > allInTo + EPS) {
    note = `${fmt(a.amountBB)} bb : plus que son tapis, compté tapis à ${fmt(allInTo)} bb.`;
    a = { ...a, amountBB: allInTo };
  }
  const allIn = (a.type === "Bet" || a.type === "Raise") && a.amountBB >= allInTo - EPS;
  // tapis plus court que la mise à payer : c'est un call à tapis, pas une relance
  if (allIn && before.currentBet > EPS && allInTo <= before.currentBet + EPS) {
    note = `Tapis de ${fmt(allInTo)} bb, plus court que la mise (${fmt(before.currentBet)} bb) : compté comme un call à tapis.`;
    a = { ...a, type: "Call", amountBB: r2(seat.remainingBB) };
  }
  const res = replayLive({ ...h, actions: [...h.actions, a] });
  const idx = res.state.history.lastIndexOf(a);
  const bad = res.errors.find(e => e.actionIdx === idx && REFUSE.has(e.code) && !(allIn && e.code !== "RAISE_NOT_REOPENED"));
  return bad ? { ok: false, action: a, reason: bad.message } : note ? { ok: true, action: a, note } : { ok: true, action: a };
}
