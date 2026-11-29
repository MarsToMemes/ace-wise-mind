import { Button } from "@/components/ui/button";
import { rebuy } from "@/lib/tableStacks";

interface Props {
  stacks: number[];
  /** Ordre d'affichage des sièges (comme sur la table). */
  order: number[];
  labelOf: (seat: number) => string;
  onChange: (stacks: number[]) => void;
  /** Recave automatique de ton tapis à chaque nouvelle main (case affichée si fournie). */
  autoRebuy?: boolean;
  onAutoRebuy?: (on: boolean) => void;
}

/** Tapis de chaque siège, suivis d'une main à l'autre ; ici on les corrige à la main (recave, chiffre exact du site). */
export function StacksPanel({ stacks, order, labelOf, onChange, autoRebuy, onAutoRebuy }: Props) {
  const set = (i: number, v: number) => onChange(stacks.map((s, k) => (k === i ? Math.max(0, v) : s)));
  return (
    <details className="mt-2 rounded-md border border-border/50 px-3 py-2 text-xs">
      <summary className="cursor-pointer text-muted-foreground">Tapis des joueurs (suivis d'une main à l'autre)</summary>
      <p className="mt-2 text-muted-foreground">
        Mis à jour à chaque nouvelle main : chacun perd ce qu'il a misé, le gagnant prend le pot (rake déduit). « Recaver » remet un joueur à 100 bb ; tu peux aussi recopier le chiffre exact.
      </p>
      <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3">
        {order.map(i => (
          <label key={i} className="block min-w-0 space-y-1">
            <span className="block truncate text-muted-foreground">{labelOf(i)}</span>
            <span className="flex items-center gap-1">
              <input type="number" inputMode="decimal" min={0} step={0.5} aria-label={labelOf(i)}
                value={Number.isFinite(stacks[i]) ? Math.round(stacks[i] * 10) / 10 : ""}
                onChange={e => { const v = parseFloat(e.target.value.replace(",", ".")); if (Number.isFinite(v)) set(i, v); }}
                className="h-8 w-full rounded-md border border-input bg-background px-2 text-xs tabular-nums" />
              <span className="text-muted-foreground">bb</span>
              {stacks[i] < 100 && (
                <button type="button" aria-label={`Recaver ${labelOf(i)}`} onClick={() => onChange(rebuy(stacks, i))}
                  className="shrink-0 rounded-md border border-primary/60 px-1.5 py-0.5 text-[11px] text-primary hover:bg-primary/10">
                  Recaver
                </button>
              )}
            </span>
          </label>
        ))}
      </div>
      {onAutoRebuy && (
        <label className="mt-3 flex items-start gap-2">
          <input type="checkbox" checked={!!autoRebuy} onChange={e => onAutoRebuy(e.target.checked)} className="mt-0.5 accent-[hsl(var(--primary))]" />
          <span>Recave automatique : au début de chaque main, ton tapis remonte à 100 bb s'il est en dessous</span>
        </label>
      )}
      <Button type="button" size="sm" variant="ghost" className="mt-2 text-xs" onClick={() => onChange(stacks.map(() => 100))}>Tous à 100 bb</Button>
    </details>
  );
}
