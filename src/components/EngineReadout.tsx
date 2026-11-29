import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { TrendingUp, TrendingDown, Minus, Target, Layers, Flame, Percent } from "lucide-react";
import { useI18n } from "@/lib/i18n";
import type { SpotSummary } from "@/lib/spotSummary";
import type { SizingOutput, HandClassification } from "@/lib/pokerEngine";
import type { RangeReadout } from "@/lib/rangeInference";

export interface EngineResult {
  category: string;
  score: number;
  adjScore: number;
  drawType: string;
  outs: number;
  equityPct: number;
  texture: "Dry" | "Semi-wet" | "Wet";
  heroRA: string;
  villainRA: string;
  potOdds: number | null;
  reqEquity: number | null;
  suggestedAction: "Raise" | "Call" | "Check" | "Fold";
  decisionReason: string;
  sizing: SizingOutput;
  rangeReadout?: RangeReadout;
  handClass?: HandClassification;
}

const textureStyles: Record<string, string> = {
  Dry: "bg-muted text-muted-foreground",
  "Semi-wet": "bg-warning/15 text-[hsl(var(--warning))]",
  Wet: "bg-destructive/15 text-destructive",
};

const pctFr = (x: number) => `${x.toFixed(1).replace(".", ",")} %`;

/**
 * `spot` (lib/spotSummary.ts) : l'équité et le seuil affichés sont ceux de la décision synthétique, avec la convention de
 * rake écrite (audit, bug 3) ; sans lui, l'estimation du moteur de base (règle de 4 et 2, cote sans rake).
 */
export const EngineReadout = ({ result, spot }: { result: EngineResult | null; spot?: SpotSummary | null }) => {
  const { t } = useI18n();
  if (!result) return (
    <Card className="glass-panel p-6 text-center text-muted-foreground">
      <Layers className="w-10 h-10 mx-auto mb-3 opacity-40" />
      <p>{t("engine.empty")}</p>
    </Card>
  );

  return (
    <div className="space-y-4">
      {result.rangeReadout && result.rangeReadout.opponents.length > 0 && (
        <Card className="glass-panel p-5">
          <div className="flex items-center justify-between mb-2">
            <div className="flex items-center gap-2 text-xs uppercase tracking-wider text-muted-foreground">
              <TrendingUp className="w-3.5 h-3.5" /> {t("engine.opponentRange")}
            </div>
            <div className="flex gap-1.5 flex-wrap justify-end">
              <Badge variant="outline" className="text-xs">{result.rangeReadout.dominantRangeType}</Badge>
              <Badge variant="outline" className="text-xs">~{result.rangeReadout.aggregateStrength}/100</Badge>
              <Badge variant="outline" className="text-xs">{t("engine.bluff")} {(result.rangeReadout.aggregateBluffFreq * 100).toFixed(0)}%</Badge>
            </div>
          </div>
          <ul className="text-xs text-muted-foreground space-y-1 mt-2">
            {result.rangeReadout.opponents.map(o => (
              <li key={o.seatIdx}>
                <span className="text-foreground font-medium">{o.position || `${t("engine.seat")} ${o.seatIdx + 1}`}</span>
                : {o.estimatedStrength}/100 · {o.rangeType} · {t("engine.bluff").toLowerCase()} {(o.bluffFrequency * 100).toFixed(0)}%
              </li>
            ))}
          </ul>
        </Card>
      )}

      <div className="grid grid-cols-2 gap-3">
        <Card className="glass-panel p-4">
          <div className="flex items-center gap-2 text-xs uppercase tracking-wider text-muted-foreground mb-1">
            <Target className="w-3.5 h-3.5" /> {t("engine.draw")}
          </div>
          <p className="font-semibold">{result.drawType}</p>
          {result.outs > 0 && <p className="text-xs text-muted-foreground mt-1">~{result.outs} {t("engine.outs")}</p>}
        </Card>

        <Card className="glass-panel p-4">
          <div className="flex items-center gap-2 text-xs uppercase tracking-wider text-muted-foreground mb-1">
            <Flame className="w-3.5 h-3.5" /> {t("engine.texture")}
          </div>
          <Badge variant="outline" className={textureStyles[result.texture]}>{t(`texture.${result.texture}`)}</Badge>
        </Card>

        <Card className="glass-panel p-4">
          <div className="flex items-center gap-2 text-xs uppercase tracking-wider text-muted-foreground mb-1">
            <TrendingUp className="w-3.5 h-3.5" /> {t("engine.heroRange")}
          </div>
          <p className="font-semibold">{result.heroRA}</p>
        </Card>

        <Card className="glass-panel p-4">
          <div className="flex items-center gap-2 text-xs uppercase tracking-wider text-muted-foreground mb-1">
            <TrendingDown className="w-3.5 h-3.5" /> {t("engine.villainRange")}
          </div>
          <p className="font-semibold">{result.villainRA}</p>
        </Card>

        {spot && spot.equityPct != null ? (
          <Card className="glass-panel p-4 col-span-2" data-testid="readout-spot">
            <div className="flex items-center gap-2 text-xs uppercase tracking-wider text-muted-foreground mb-1">
              <Percent className="w-3.5 h-3.5" /> Équité de ta main · seuil pour payer
            </div>
            <div className="flex justify-between items-center gap-2">
              <p className="font-semibold text-lg text-primary">{pctFr(spot.equityPct)}</p>
              {spot.requiredPct != null && (
                <p className="text-xs text-muted-foreground text-right">
                  il en faut {pctFr(spot.requiredPct)}{spot.rakeLabel ? ` (rake ${spot.rakeLabel} compté)` : ""}
                  {spot.rakeLabel && spot.requiredNoRakePct != null ? ` · ${pctFr(spot.requiredNoRakePct)} sans rake` : ""}
                </p>
              )}
            </div>
            <p className="text-[11px] text-muted-foreground mt-1">Mêmes chiffres que la décision synthétique ({spot.source}).</p>
          </Card>
        ) : result.equityPct > 0 && (
          <Card className="glass-panel p-4 col-span-2">
            <div className="flex items-center gap-2 text-xs uppercase tracking-wider text-muted-foreground mb-1">
              <Percent className="w-3.5 h-3.5" /> {t("engine.equity")}
            </div>
            <div className="flex justify-between items-center">
              <p className="font-semibold text-lg text-primary">{result.equityPct.toFixed(0)}%</p>
              <p className="text-xs text-muted-foreground">{t("engine.equityRule")}</p>
            </div>
          </Card>
        )}

        {!(spot && spot.equityPct != null) && result.potOdds !== null && (
          <Card className="glass-panel p-4 col-span-2">
            <div className="flex items-center gap-2 text-xs uppercase tracking-wider text-muted-foreground mb-1">
              <Minus className="w-3.5 h-3.5" /> {t("engine.potOdds")}
            </div>
            <div className="flex justify-between items-center">
              <p className="font-semibold">{(result.potOdds * 100).toFixed(1)}%</p>
              <p className="text-sm text-muted-foreground">{t("engine.needEquity", { n: result.reqEquity?.toFixed(1) ?? "0" })}</p>
            </div>
            {result.equityPct > 0 && result.reqEquity !== null && (
              <p className={`text-xs mt-2 font-semibold ${result.equityPct >= result.reqEquity ? "text-[hsl(var(--success))]" : "text-destructive"}`}>
                {result.equityPct >= result.reqEquity ? "✓" : "✗"} {t("engine.equityVsOdds", { eq: result.equityPct.toFixed(0), need: result.reqEquity.toFixed(0) })}
              </p>
            )}
          </Card>
        )}
      </div>
    </div>
  );
};
