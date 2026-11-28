import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Gavel, ArrowRight, Swords, Target } from "lucide-react";
import type { EngineResult } from "@/components/EngineReadout";
import type { PolarizationResult } from "@/engines/polarizationAssessor";
import type { PostflopAdvice } from "@/engines/postflopAdvisor";
import { ROLE_LABEL } from "@/engines/postflopAdvisor";
import type { ExploitItem, Adjust } from "@/engines/exploitEngine";
import type { PlayerFile } from "@/lib/playersStore";
import { saveExploit } from "@/lib/exploitSettings";
import type { EndgameState } from "@/hooks/use-endgame-solve";
import type { ActKind } from "@/engines/endgame/tree";
import { pickMain } from "@/engines/multiway/display";
import { EMPTY_NODE_LABEL, type EmptyNodeAdvice } from "@/engines/emptyNodeAdvice";
import { defenseText } from "@/engines/allInDefense";
import type { Coverage } from "@/engines/solverSpots";
import type { RakeRule } from "@/core/rake";

/** `guard` : le solveur voulait bluffer contre un récréatif ; on garde le conseil maison (texte de l'explication). */
export type EndgameView = EndgameState & { note: string | null; guard?: string | null;
  /** Solveur multiway en cours : précision de la meilleure stratégie (% du pot) et temps écoulé (étape A3). */
  live?: { pct: number; seconds: number } | null };

export interface SolverPreflop {
  act: string;
  pct: number;
  label: string;          // partie solveur, ex. « MTT · 20 bb »
  title?: string;         // « BB face à : tapis CO »
  hand?: string;          // « A8o »
  mix?: { label: string; pct: number }[];
  /** Fiabilité : ligne exacte, rapprochée ou rare (cash seulement). */
  coverage?: Coverage;
  /** Date de calcul de la table qui a répondu (« 22 nov. 2026 »). */
  version?: string;
}

export interface ExploitView {
  mode: boolean;
  items: ExploitItem[];
  adjust: Adjust;
  familyLabel?: string;
  villainName?: string;
  villainId: string;
  villainOptions: PlayerFile[];
  autoName?: string;
}

interface Props {
  /** Tu ne peux plus agir (main finie, couché, à tapis) : ce message remplace le conseil. */
  done?: string | null;
  street: "Preflop" | "Flop" | "Turn" | "River";
  engine: EngineResult | null;
  polar: PolarizationResult | null;
  pot: number;
  toCall: number;
  stack: number;
  solver?: SolverPreflop | null;
  postflop?: PostflopAdvice | null;
  endgame?: EndgameView;
  exploit?: ExploitView;
  format?: "mtt" | "cash";
  onFormat?: (f: "mtt" | "cash") => void;
  /** Remarque sur la couverture du solveur préflop (tapis hors des profondeurs calculées…). */
  solverNote?: string | null;
  /** Rake compté par les moteurs (cash) ; absent en tournoi. */
  rake?: RakeRule | null;
  /** D'où viennent les ranges après le flop (« ligne jouée · pot 4-betté », « situations types »). */
  rangeSource?: string | null;
  /** Nœud vide de la bibliothèque préflop (aucune solution) : étiquette, et décision par l'EV pour un call terminal. */
  emptyNode?: EmptyNodeAdvice | null;
}

const VERB_STYLE = (verb: string) =>
  /FOLD/.test(verb) ? "bg-destructive/15 text-destructive border-destructive/40"
  : /CHECK/.test(verb) && !/RAISE/.test(verb) ? "bg-muted text-muted-foreground border-border"
  : /CALL|LIMP/.test(verb) ? "bg-primary/15 text-primary border-primary/40"
  : /TAPIS|JAM/.test(verb) ? "bg-amber-500/15 text-amber-300 border-amber-500/40"
  : "bg-emerald-500/15 text-emerald-300 border-emerald-500/40";

const MIX_COLOR = (label: string) => {
  const m = label.match(/^Mise (\d+) %/);
  if (m) return +m[1] < 50 ? "#6ee7b7" : +m[1] <= 100 ? "#10b981" : "#047857";
  return /fold/i.test(label) ? "#5b6472" : /check/i.test(label) && !/raise/i.test(label) ? "#64748b" : /call|limp/i.test(label) ? "#3b82f6" : /tapis|all-in/i.test(label) ? "#e3b341" : /relance/i.test(label) ? "#f97316" : "#10b981";
};

const ENDGAME_VERB = (k: ActKind, label: string) =>
  k === "check" ? "CHECK" : k === "fold" ? "FOLD" : k === "call" ? "CALL" : k === "allin" ? "TAPIS" : k === "raise" ? "RELANCE"
  : +(label.match(/^Mise (\d+)/)?.[1] ?? 0) > 100 ? "OVERBET" : "MISE";
/** Pourcentage arrondi à une décimale (la cote brute en a quatorze). */
const pct1 = (x: number) => Math.round(x * 10) / 10;
const bb = (x: number) => `${x >= 0 ? "+" : ""}${(Math.round(x * 10) / 10).toString().replace(".", ",")} bb`;

const SOLVER_VERB = (a: string) =>
  a === "F" ? "FOLD" : a === "X" ? "CHECK" : a === "C" ? "CALL" : a === "L" ? "LIMP" : a.startsWith("A") ? "TAPIS" : a.startsWith("R") ? "RELANCE" : a;

export const DecisionVerdict = ({ street, engine, done, polar, pot, toCall, stack, solver, postflop, endgame, exploit, format, onFormat, solverNote, rake, rangeSource, emptyNode }: Props) => {
  if (!engine) {
    return (
      <Card className="glass-panel p-5 border-primary/30 text-center text-muted-foreground text-sm">
        Sélectionne tes cartes et ta position pour obtenir la décision synthétique.
      </Card>
    );
  }
  if (done) {
    return (
      <Card className="glass-panel p-5 border-primary/30 text-center text-muted-foreground text-sm" data-testid="decision-done">
        {done}
      </Card>
    );
  }

  const spr = pot > 0 ? stack / pot : 99;

  // ---------- la décision principale : solveur (préflop), conseiller (postflop) ou moteur de base
  let source = "Moteur de base";
  let sourceTone = "text-emerald-300 border-emerald-500/40";
  let sourceHint = "";
  let verb: string;
  let sizeLine = "";
  let mix: { label: string; pct: number }[] = [];
  let reasons: string[] = [];
  let plan: string[] = [];
  let handLine = "";
  let context = "";

  if (street === "Preflop" && solver) {
    const cov = solver.coverage;
    source = cov?.level === "rare" ? `Solveur · ligne rare · ${solver.label}`
      : cov?.level === "approx" ? `Solveur · approché · ${solver.label}` : `Solveur GTOpen · ${solver.label}`;
    sourceTone = cov?.level === "rare" ? "text-amber-300 border-amber-500/50"
      : cov?.level === "approx" ? "text-sky-300 border-sky-500/50" : "text-emerald-300 border-emerald-500/40";
    sourceHint = cov?.details.join(" ") ?? "";
    verb = SOLVER_VERB(solver.act);
    sizeLine = solver.act.startsWith("R") ? `Relance à ${solver.act.slice(1)} BB` : solver.act.startsWith("A") ? `Tapis ${stack} BB` : solver.act === "C" ? `Suivre ${toCall} BB` : verb === "FOLD" ? "Coucher" : verb === "CHECK" ? "Checker" : "";
    mix = solver.mix ?? [{ label: verb, pct: solver.pct }];
    context = [solver.title, solverNote].filter(Boolean).join(" · ");
    const tag = cov?.level === "rare" ? " · indicatif" : cov?.level === "approx" ? " · approché" : "";
    handLine = solver.hand ? `${solver.hand} : ${solver.pct} % ${verb.toLowerCase()}${tag}` : "";
    reasons = [
      ...(cov?.details.filter(d => d !== solverNote) ?? []),
      solver.pct < 100 ? "Stratégie mixte : le solveur alterne entre ces actions avec cette main." : "Le solveur joue cette main toujours de la même façon ici.",
    ];
  } else if ((street === "Turn" || street === "River") && (endgame?.status === "done" || endgame?.status === "running") && endgame.result && !endgame.guard) {
    const r = endgame.result;
    // multiway : la plus rentable si le calcul n'a pas fini de régler ta main (D32)
    const pick = r.players && r.players > 2 ? pickMain(r.actions, pot) : null;
    let main = pick ? pick.main : r.actions.reduce((b, a) => (a.freq > b.freq ? a : b), r.actions[0]);
    source = r.players && r.players > 2 ? `Solveur multiway (${r.players} joueurs)` : "Solveur de fin de main";
    // garde-fou « défense minimale » (D46) : face à un tapis en tête-à-tête, une main du haut de ta range ne se couche pas,
    // même si le solveur le fait avec les ranges qu'il prête à l'adversaire (faille mesurée par le banc B3)
    const defense = postflop?.defense;
    const guardCall = defense?.inTop && main.kind === "fold" && !(r.players && r.players > 2) ? r.actions.find(a => a.kind === "call") : undefined;
    if (guardCall && defense) {
      main = guardCall;
      source = "Solveur de fin de main · garde-fou";
    }
    verb = ENDGAME_VERB(main.kind, main.label);
    sizeLine = main.label;
    mix = r.actions.map(a => ({ label: a.label, pct: Math.round(a.freq * 100) })).filter(m => m.pct > 0);
    handLine = !postflop ? "" : postflop.defense ? `Ta main : ${Math.round(100 * postflop.defense.percentile)}e centile de ta range` : `Ta main : ${ROLE_LABEL[postflop.role]}`;
    reasons = [
      `Ce que rapporte chaque action avec ta main (se coucher = 0) : ${[...r.actions].sort((a, b) => b.ev - a.ev).map(a => `${a.label.replace(/ = .*/, "")} ${bb(a.ev)}`).join(" · ")}.`,
      `Toute ta range ici : ${r.range.filter(l => l.freq >= 0.02).map(l => `${l.label.replace(/ = .*/, "")} ${Math.round(l.freq * 100)} %${l.with.length ? ` (${l.with.join(", ")})` : ""}`).join(" · ")}.`,
    ];
    if (pick?.note) reasons.unshift(pick.note);
    if (guardCall && defense) reasons.unshift(`Garde-fou : le solveur se couche ici avec les ranges qu'il prête à l'adversaire. ${defenseText(defense)}`);
    if (pick?.close) reasons.push(pick.close);
    if (!r.heroInRange) reasons.push("Ta main n'est presque jamais dans ta range ici : le résultat est indicatif.");
  } else if (street !== "Preflop" && postflop) {
    source = "Conseiller postflop";
    verb = postflop.verb;
    sizeLine = postflop.label;
    mix = postflop.mix;
    reasons = postflop.reasons.slice(0, 3);
    if (endgame?.guard && (street === "Turn" || street === "River")) {
      source = "Conseiller postflop (garde-fou)";
      reasons = [endgame.guard, ...reasons.slice(0, 2)];
    }
    plan = postflop.plan;
    // face à un tapis : le rang de ta main dans ta range (c'est lui qui décide, D46), pas sa catégorie
    handLine = postflop.defense ? `Ta main : ${Math.round(100 * postflop.defense.percentile)}e centile de ta range` : `Ta main : ${ROLE_LABEL[postflop.role]}`;
  } else {
    // repli : moteur de base (sans position ou sans cartes adverses connues)
    if (street === "Preflop" && solverNote) { source = "Approximation · moteur de base"; context = solverNote; }
    let action: string = engine.suggestedAction;
    if (action === "Raise" && toCall <= 0) action = "Bet";
    if ((action === "Bet" || action === "Raise") && stack <= 15 && spr < 2.5) action = "Jam";
    verb = action === "Jam" ? "TAPIS" : action === "Bet" ? "MISE" : action === "Raise" ? "RELANCE" : action.toUpperCase();
    const sz = engine.sizing;
    sizeLine = action === "Jam" ? `All-in ${stack} BB`
      : action === "Call" ? `Suivre ${toCall} BB`
      : action === "Fold" ? "Coucher" : action === "Check" ? "Checker"
      : sz && (sz.heroAction === "Bet" || sz.heroAction === "Raise") ? `${sz.heroAction === "Raise" ? "Relancer" : "Miser"} ${sz.amountBB} BB (${sz.pctMin}–${sz.pctMax} % du pot)`
      : polar && polar.sizing.action === "BET" ? `${polar.sizing.label}` : "—";
    mix = [{ label: verb, pct: 100 }];
    reasons = [`Équité ${Math.round(engine.equityPct)} %${engine.reqEquity ? ` vs cote ${pct1(engine.reqEquity)} %` : ""} · board ${engine.texture}.`];
    if (street !== "Preflop") reasons.push("Place le bouton et ton siège sur la table pour un conseil plus précis (ranges et position).");
    if (street === "Preflop" && emptyNode) {
      // nœud vide : jamais présenté comme du GTO (problème 2e)
      source = EMPTY_NODE_LABEL;
      sourceTone = "text-amber-300 border-amber-500/50";
      context = emptyNode.line;
      const why = "Le solveur n'arrive jamais à cette ligne : aucune solution calculée ici.";
      if (emptyNode.scope === "call-terminal" && emptyNode.ev !== undefined) {
        const f1 = (x: number) => x.toFixed(1).replace(".", ",");
        reasons = [
          `Payer ce tapis rapporte ${emptyNode.ev >= 0 ? "+" : ""}${f1(emptyNode.ev)} bb (se coucher = 0) : équité ${f1(100 * emptyNode.equity!)} % contre la range de tapis de ${emptyNode.shover} (bibliothèque du solveur), il en faut ${f1(100 * emptyNode.required!)} % (rake compris).`,
          why,
        ];
      } else reasons.push(why);
    }
  }

  const ex = exploit?.mode ? exploit : undefined;
  const exAction = ex?.adjust.action ?? (street === "Preflop" && ex?.adjust.isoSizeBB ? `Iso-raise ~${ex.adjust.isoSizeBB} bb` : undefined);

  return (
    <Card data-dock-card className="glass-panel p-5 border-primary/40 space-y-4">
      {/* En-tête */}
      <div data-dock-extra="2" data-dock-area="head" className="flex items-center justify-between flex-wrap gap-2">
        <div className="flex items-center gap-2 flex-wrap">
          <Gavel className="w-4 h-4 text-primary" />
          <span className="text-xs uppercase tracking-widest text-muted-foreground">Décision synthétique</span>
          <Badge variant="outline" className="text-[10px] uppercase">{street}</Badge>
          <Badge variant="outline" title={sourceHint || undefined} className={`text-[10px] ${sourceTone}`}>{source}</Badge>
          {endgame?.status === "running" && endgame.live !== undefined && (street === "Turn" || street === "River") && (
            <span className="text-[10px] text-muted-foreground tabular-nums">
              {endgame.live ? `Solveur multiway : précision ${endgame.live.pct.toFixed(endgame.live.pct < 1 ? 2 : 1).replace(".", ",")} % du pot · ${Math.round(endgame.live.seconds)} s` : "Solveur multiway : démarrage…"}
            </span>
          )}
          {endgame?.status === "running" && endgame.live === undefined && (street === "Turn" || street === "River") && (
            <span className="flex items-center gap-1.5 text-[10px] text-muted-foreground">
              {endgame.result
                ? `Solveur : premier conseil (précision ${endgame.result.exploitPct.toFixed(2).replace(".", ",")} % du pot), affinage en cours`
                : `Solveur : calcul ${Math.round(endgame.progress * 100)} %`}
              <span className="w-14 h-1 rounded-full bg-border overflow-hidden"><span className="block h-full bg-primary transition-[width]" style={{ width: `${Math.round(endgame.progress * 100)}%` }} /></span>
            </span>
          )}
        </div>
        <div className="flex items-center gap-2 text-[11px] text-muted-foreground font-mono">
          <span>pot {pot} BB · tapis effectif {stack} BB · SPR {spr === 99 ? "∞" : spr.toFixed(1)}</span>
          {street === "Preflop" && onFormat && (
            <span className="flex rounded-md border border-border overflow-hidden font-sans">
              {(["mtt", "cash"] as const).map(f => (
                <button key={f} type="button" onClick={() => onFormat(f)}
                  className={`px-2 py-0.5 ${format === f ? "bg-primary text-primary-foreground" : "hover:bg-secondary"}`}>
                  {f === "mtt" ? "Tournoi" : "Cash"}
                </button>
              ))}
            </span>
          )}
        </div>
      </div>

      {context && <p data-dock-extra="2" data-dock-area="context" className="text-sm text-muted-foreground">{context}</p>}

      {/* Action + taille */}
      <div data-dock-area="action" className="grid sm:grid-cols-[auto,1fr] gap-4 items-center">
        <div className={`rounded-xl border px-5 py-4 text-center min-w-[150px] ${VERB_STYLE(verb)}`}>
          <div className="text-[10px] uppercase tracking-widest opacity-70">Action</div>
          <div className="display text-2xl sm:text-3xl leading-tight mt-1">{verb}</div>
        </div>
        <div className="space-y-2">
          <div className="text-base font-semibold">{sizeLine}</div>
          {handLine && <div className="text-sm text-primary">{handLine}</div>}
          {mix.length > 1 && (
            <div data-dock-extra="2" className="space-y-2">
              <div className="flex h-2.5 rounded-full overflow-hidden">
                {mix.filter(m => m.pct > 0).map(m => <div key={m.label} style={{ width: `${m.pct}%`, background: MIX_COLOR(m.label) }} />)}
              </div>
              <p className="text-[11px] text-muted-foreground">{mix.filter(m => m.pct > 0).map(m => `${m.label} ${m.pct} %`).join(" · ")}</p>
            </div>
          )}
        </div>
      </div>

      {/* Pourquoi */}
      {reasons.length > 0 && (
        <ul data-dock-extra="1" data-dock-area="why" className="space-y-1 text-sm text-foreground/85">
          {reasons.map(r => <li key={r} className="flex gap-1.5"><ArrowRight className="w-3.5 h-3.5 mt-1 text-primary flex-shrink-0" />{r}</li>)}
        </ul>
      )}

      {/* Exploits contre l'adversaire */}
      {exploit && (
        <div data-dock-extra="1" data-dock-area="exploit" className="rounded-lg border border-primary/30 bg-primary/5 p-3 space-y-2">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <Swords className="w-4 h-4 text-primary" />
            <span className="font-semibold">Contre</span>
            <select value={exploit.villainId} onChange={e => saveExploit({ villainId: e.target.value })}
              className="h-7 rounded-md border border-input bg-background px-2 text-xs max-w-[220px]">
              <option value="">{exploit.autoName ? `Auto : ${exploit.autoName}` : "Auto (dernier à miser)"}</option>
              {exploit.villainOptions.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
            {exploit.familyLabel && <Badge variant="outline" className="text-[10px]">{exploit.familyLabel}</Badge>}
            <label className="ml-auto flex items-center gap-1.5">
              <Switch checked={exploit.mode} onCheckedChange={v => saveExploit({ mode: v })} />
              <span className="text-muted-foreground">{exploit.mode ? "exploit" : "GTO pur"}</span>
            </label>
          </div>
          {ex && exAction && <p className="text-sm font-semibold text-primary">→ Exploit : {exAction}</p>}
          {ex && ex.items.length > 0 && (
            <ul className="space-y-1 text-xs">
              {ex.items.slice(0, 4).map(it => (
                <li key={it.id}><span className="font-semibold">{it.title}</span> — <span className="text-primary">{it.advice}</span>
                  <span className="text-muted-foreground"> ({it.source}{it.weight < 1 ? `, poids ${Math.round(it.weight * 100)} %` : ""})</span></li>
              ))}
            </ul>
          )}
          {ex && ex.items.length === 0 && <p className="text-xs text-muted-foreground">Aucun exploit ici. Associe les sièges à tes fiches (Ma table) pour des ajustements contre ce joueur.</p>}
          {!exploit.mode && <p className="text-xs text-muted-foreground">Mode exploit coupé : conseil GTO pur.</p>}
        </div>
      )}

      {/* Plan */}
      {plan.length > 0 && (
        <div data-dock-extra="1" data-dock-area="plan" className="text-sm">
          <span className="text-xs uppercase tracking-wider text-muted-foreground flex items-center gap-1"><Target className="w-3.5 h-3.5" />Ensuite</span>
          <ul className="mt-1 space-y-0.5">{plan.map(p => <li key={p}>• {p}</li>)}</ul>
        </div>
      )}

      {/* Détails */}
      <details data-dock-extra="1" data-dock-area="details" className="rounded-md border border-border/50 px-3 py-2 text-xs">
        <summary className="cursor-pointer text-muted-foreground">Détails du calcul</summary>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mt-2">
          {street === "Preflop" && solver?.version && <Detail label="Table préflop" value={`${solver.label} · calculée le ${solver.version}`} />}
          {rangeSource && street !== "Preflop" && <Detail label="Ranges d'entrée" value={rangeSource} />}
          {rake && <Detail label="Rake compté" value={`${String(rake.pct).replace(".", ",")} %${rake.capBB != null ? ` · max ${String(rake.capBB).replace(".", ",")} bb` : ""}`} />}
          {source.startsWith("Solveur") && street !== "Preflop" && endgame?.result && (
            <>
              <Detail label="Précision solveur" value={`${endgame.result.exploitPct.toFixed(2).replace(".", ",")} % du pot`} />
              {endgame.result.localPct != null && <Detail label="Précision à ta décision" value={`${endgame.result.localPct.toFixed(2).replace(".", ",")} % du pot`} />}
              <Detail label="Itérations" value={`${endgame.result.iterations}`} />
              <Detail label="Mains calculées" value={endgame.result.combos.length > 2 ? endgame.result.combos.join(" / ") : `${endgame.result.combos[0]} vs ${endgame.result.combos[1]}`} />
              <Detail label="Temps" value={`${(endgame.result.ms / 1000).toFixed(1).replace(".", ",")} s${endgame.result.fromMemory ? " · déjà calculé" : ""}`} />
              {postflop && <Detail label="Règles maison" value={postflop.label} />}
            </>
          )}
          {postflop && street !== "Preflop" ? (
            <>
              <Detail label="Équité de ta range" value={`${postflop.stats.rangeEquity} %`} />
              <Detail label="Équité de ta main" value={`${postflop.stats.handEquity} %`} />
              <Detail label="Avantage mains fortes" value={`${postflop.stats.nutEdge > 0 ? "+" : ""}${postflop.stats.nutEdge} pts`} />
              <Detail label="Place dans ta range" value={`top ${100 - postflop.stats.percentile} %`} />
              {postflop.stats.required != null && <Detail label="Équité requise" value={`${postflop.stats.required} %`} />}
              <Detail label="SPR" value={`${postflop.stats.spr}`} />
            </>
          ) : (
            <>
              <Detail label="Équité (moteur)" value={`${Math.round(engine.equityPct)} %`} />
              <Detail label="Cote" value={engine.reqEquity ? `${pct1(engine.reqEquity)} %` : "—"} />
              <Detail label="Range H" value={`${engine.heroRA}`} />
              <Detail label="Range V" value={`${engine.villainRA}`} />
            </>
          )}
        </div>
        <p className="mt-2 text-muted-foreground">
          {street === "Preflop" ? "Préflop : stratégie calculée par GTOpen (sans ICM)."
            : street === "Flop" ? "Flop : principes GTO calculés à la volée (ranges filtrées selon les actions), pas un solveur."
            : endgame?.result?.players && endgame.result.players > 2 ? ""
            : "Turn et river : solveur de fin de main (CFR, comme la résolution de sous-jeu de Libratus) sur les ranges filtrées selon les actions. Mises testées : 33, 75, 125 % et tapis (river après la turn : 50, 100 % et tapis), plus la vraie mise jouée. Gain = jetons gagnés en moyenne à partir de maintenant."}
        </p>
        {street === "Turn" && endgame?.result?.players && endgame.result.players > 2 && (
          <p className="mt-1 text-muted-foreground">Turn à {endgame.result.players} joueurs : solveur multiway, méthode « turn seule » (comme Pluribus) : les mises de la turn sont calculées (50 et 100 % du pot, relance au pot, tapis, plus la vraie mise jouée), puis chacun va à l'abattage en moyenne sur les rivers possibles. Mesurée contre le vrai jeu turn + river : perte moyenne sous 0,2 % du pot sur les turns types testées. Calculé dans ton navigateur sur tous les cœurs (≈ 1 min) ; une situation déjà calculée revient tout de suite.</p>
        )}
        {street === "River" && endgame?.result?.players && endgame.result.players > 2 && (
          <p className="mt-1 text-muted-foreground">River à {endgame.result.players} joueurs : solveur multiway exact (CFR, aucune approximation des cartes) sur les ranges de la ligne jouée. Mises testées : 33, 75, 125 % du pot, relance au pot et tapis, plus la vraie mise jouée. Calculé dans ton navigateur ; une situation déjà calculée revient tout de suite.</p>
        )}
        {endgame?.note && <p className="mt-1 text-muted-foreground">{endgame.note}</p>}
        {endgame?.status === "none" && <p className="mt-1 text-muted-foreground">Solveur de fin de main : ce n'est pas à toi de jouer dans cette situation.</p>}
        {endgame?.status === "error" && <p className="mt-1 text-destructive">Solveur de fin de main : erreur de calcul, conseil maison affiché.</p>}
      </details>
    </Card>
  );
};

const Detail = ({ label, value }: { label: string; value: string }) => (
  <div className="rounded-md bg-secondary/30 border border-border/40 px-2 py-1.5">
    <div className="text-[9px] uppercase tracking-wider text-muted-foreground">{label}</div>
    <div className="font-mono text-sm">{value}</div>
  </div>
);
