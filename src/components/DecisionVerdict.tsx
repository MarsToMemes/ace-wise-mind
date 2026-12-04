import type { ExploitPlan } from "@/engines/exploitPlan";
import type { BlockerAdvice } from "@/lib/blockerAdvice";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Gavel, ArrowRight, Swords, Target } from "lucide-react";
import type { EngineResult } from "@/components/EngineReadout";
import type { PolarizationResult } from "@/engines/polarizationAssessor";
import type { PostflopAdvice } from "@/engines/postflopAdvisor";
import type { ExploitItem, Adjust } from "@/engines/exploitEngine";
import type { PlayerFile } from "@/lib/playersStore";
import { saveExploit } from "@/lib/exploitSettings";
import type { EndgameState } from "@/hooks/use-endgame-solve";
import type { EmptyNodeAdvice } from "@/engines/emptyNodeAdvice";
import type { Coverage } from "@/engines/solverSpots";
import type { RakeRule } from "@/core/rake";
import { verdictOf, type Verdict } from "@/lib/verdict";
import type { SpotSummary } from "@/lib/spotSummary";
import { SKIP_TEXT, type SkipCode } from "@/lib/decisionSource";
import { decisionLogJson } from "@/lib/decisionLog";
import { TARGET_PCT } from "@/engines/endgame/solve";

/** `guard` : le solveur voulait bluffer contre un récréatif ; on garde le conseil maison (texte de l'explication). */
export type EndgameView = EndgameState & { note: string | null; guard?: string | null;
  /** Pourquoi le solveur ne produit pas (ou pas encore) la décision : code posé là où il s'arrête (S1). */
  skip?: SkipCode | null;
  /** Résultat du solveur obtenu avec une entrée approchée (ex. ta range des règles de ligne) : l'écart, écrit (S3a). */
  approx?: string | null;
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
  /** Main limite des ouvertures cash (D64) : phrase affichée sous le conseil, l'action ne change pas. */
  borderline?: string;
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
  /** Action et taille conseillées contre lui (D70). */
  plan?: ExploitPlan | null;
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
  /** Décision déjà calculée par la page (lib/verdict.ts) ; sinon calculée ici avec les mêmes entrées. */
  verdict?: Verdict | null;
  /** Fiche commune de la situation (lib/spotSummary.ts) : équité et seuil, avec et sans rake. */
  spot?: SpotSummary | null;
  /** Ligne « Bloqueurs » (D73) : tes cartes en font-elles un bon bluff ? L'action ne change pas. */
  blockers?: BlockerAdvice | null;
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

/** Pourcentage arrondi à une décimale (la cote brute en a quatorze). */
const pct1 = (x: number) => Math.round(x * 10) / 10;
const pctFr = (x: number) => `${x.toFixed(1).replace(".", ",")} %`;
/** Seuil de la décision, avec sa convention de rake, et le même sans rake (audit, bug 3 : jamais de différence silencieuse). */
const requiredLine = (req: number, spot?: SpotSummary | null) =>
  `${pctFr(req)}${spot?.rakeLabel ? ` (rake ${spot.rakeLabel} compté)` : ""}${spot?.requiredNoRakePct != null && spot.rakeLabel ? ` · ${pctFr(spot.requiredNoRakePct)} sans rake` : ""}`;


const BLOCKER_TONE: Record<BlockerAdvice["tone"], string> = {
  bon: "border-emerald-500/40 text-emerald-300", mauvais: "border-destructive/40 text-destructive",
  neutre: "border-border text-muted-foreground", payeur: "border-amber-500/40 text-amber-300",
};

export const DecisionVerdict = ({ street, engine, done, polar, pot, toCall, stack, solver, postflop, endgame, exploit, format, onFormat, solverNote, rake, rangeSource, emptyNode, verdict, spot, blockers }: Props) => {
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
  // la décision principale (lib/verdict.ts) : celle que la page a calculée une fois pour tous les panneaux (audit, bug 3)
  const v = verdict ?? verdictOf({ street, engine, polar, pot, toCall, stack, solver, postflop, endgame, solverNote, emptyNode })!;
  const { source, sourceTone, sourceHint, verb, sizeLine, mix, reasons, plan, handLine, context, engine: eng, skip, indicative, solverInfo } = v;
  const fr2 = (x: number, d = 1) => x.toFixed(d).replace(".", ",");
  // le moteur qui a produit cette décision, et pourquoi pas le solveur CFR (S1)
  const engineLine = solverInfo
    ? `Moteur : Solveur CFR${solverInfo.players > 2 ? ` (multiway, ${solverInfo.players} joueurs, sans garantie d'équilibre)` : ""} · arbre : ${solverInfo.tree} · ${solverInfo.iterations} itérations · exploitabilité ${fr2(solverInfo.exploitPct, 2)} % du pot · ${fr2(solverInfo.ms / 1000)} s${solverInfo.partial ? " · premier résultat, calcul en cours" : ""}${!solverInfo.converged ? ` · non convergé : précision ${fr2(solverInfo.exploitPct, 2)} % du pot (visée ${fr2(TARGET_PCT, 1)} %), conseil indicatif` : ""}`
    : `Moteur : ${eng}${indicative ? " · conseil indicatif" : ""}${skip ? ` · solveur CFR non utilisé : ${SKIP_TEXT[skip]} (${skip})` : ""}`;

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

      <p data-testid="decision-engine" data-engine={eng} data-skip={skip ?? ""} className="text-[11px] text-muted-foreground leading-snug">{engineLine}</p>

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
          {street === "Preflop" && solver?.borderline && <p data-borderline="1" className="text-xs text-amber-200/90">{solver.borderline}</p>}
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
          {ex && ex.plan && (
            <div data-testid="exploit-plan" className="rounded-md border border-primary/40 bg-background/60 px-3 py-2">
              <p className="text-[10px] uppercase tracking-widest text-muted-foreground">Action contre lui</p>
              <p className="text-base font-semibold text-primary">
                {ex.plan.verb === "GTO" ? "Suis le cadre de gauche" : ex.plan.verb}{ex.plan.size ? ` ${ex.plan.size}` : ""}
              </p>
              <p className="text-xs text-muted-foreground">{ex.plan.why}</p>
            </div>
          )}
          {ex && !ex.plan && exAction && <p className="text-sm font-semibold text-primary">→ Exploit : {exAction}</p>}
          {ex && ex.items.length > 0 && (
            <details className="text-xs" open={!ex.plan}>
              <summary className="cursor-pointer text-muted-foreground">Pourquoi ({ex.items.length} conseil{ex.items.length > 1 ? "s" : ""})</summary>
              <ul className="space-y-1 mt-1">
                {ex.items.map(it => (
                  <li key={it.id}><span className="font-semibold">{it.title}</span> — <span className="text-primary">{it.advice}</span>
                    <span className="text-muted-foreground"> ({it.source}{it.weight < 1 ? `, poids ${Math.round(it.weight * 100)} %` : ""})</span></li>
                ))}
              </ul>
            </details>
          )}
          {ex && ex.items.length === 0 && <p className="text-xs text-muted-foreground">Aucun exploit ici. Associe les sièges à tes fiches (Ma table) pour des ajustements contre ce joueur.</p>}
          {!exploit.mode && <p className="text-xs text-muted-foreground">Mode exploit coupé : conseil GTO pur.</p>}
        </div>
      )}

      {/* Bloqueurs (D73) */}
      {blockers && (
        <p data-testid="blockers-line" className={`rounded-md border bg-background/60 px-3 py-2 text-xs leading-relaxed ${BLOCKER_TONE[blockers.tone]}`}>
          {blockers.text}
        </p>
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
        <button type="button" className="mt-2 underline text-muted-foreground hover:text-foreground"
          onClick={() => {
            const url = URL.createObjectURL(new Blob([decisionLogJson()], { type: "application/json" }));
            const a = document.createElement("a"); a.href = url; a.download = "journal-decisions.json"; a.click(); URL.revokeObjectURL(url);
          }}>
          Exporter le journal des décisions (moteur et raison de chaque décision)
        </button>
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
              <Detail label="Équité de ta main" value={pctFr(postflop.stats.handEquity)} />
              <Detail label="Avantage mains fortes" value={`${postflop.stats.nutEdge > 0 ? "+" : ""}${postflop.stats.nutEdge} pts`} />
              <Detail label="Place dans ta range" value={`top ${100 - postflop.stats.percentile} %`} />
              {postflop.stats.required != null && <Detail label="Équité requise" value={requiredLine(postflop.stats.required, spot)} />}
              <Detail label="SPR" value={`${postflop.stats.spr}`} />
            </>
          ) : (
            <>
              <Detail label="Équité (moteur)" value={spot?.equityPct != null ? pctFr(spot.equityPct) : `${Math.round(engine.equityPct)} %`} />
              <Detail label="Cote" value={spot?.requiredPct != null ? requiredLine(spot.requiredPct, spot) : engine.reqEquity ? `${pct1(engine.reqEquity)} %` : "—"} />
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
