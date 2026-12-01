#!/usr/bin/env python3
"""Mains limites des ouvertures cash (D64) : mains où ouvrir et se coucher rapportent presque autant.

Usage :
  python3 scripts/limites_gtopen.py EV_DIR [--seuil 0.02] [--dst public/solver]

  EV_DIR  sorties de l'outil GTOpen « preflop_action_evs » (crates/solver/examples), une par spot d'ouverture :
          <id>-rfi-<chemin>.json, chemin = "" (UTG), "0" (MP), "0,0" (CO), "0,0,0" (BTN), "0,0,0,0" (SB),
          calculées sur la sauvegarde exacte de chaque table du site (mêmes fréquences, contrôlé ici).
          Exemple : preflop_action_evs saves/preflop/batch_cash100_leafnet_at35_blocking.gtop cash100-rfi-0.json "0"
  --seuil écart d'EV maximal, en bb, entre la meilleure façon de jouer la main et se coucher (0,02 par défaut)

Écrit <dst>/limites-cash.json :
  { "schema": 1, "seuilBB": 0.02, "tables": { "cash100": { "sha256": "<empreinte de cash100.json>",
      "spots": { "<ligne k>": { "A4s": 0.004, "33": -0.012 } } } } }
  valeur = EV(meilleure action jouée) − EV(se coucher), en bb (rake compris, modèle d'après-flop de GTOpen).
Le côté (bas de range / haut des folds) se lit dans la bibliothèque : main jouée au moins 50 % du temps ou non.

Refuse (code 1) un spot dont les fréquences diffèrent de la bibliothèque de plus d'un point : l'EV ne
correspondrait pas à la stratégie affichée sur le site.
"""
import argparse, glob, hashlib, json, os, re, sys

DST_DEFAULT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "public", "solver")
NAME = re.compile(r"^(cash\d+)-rfi-([0-9,]*)\.json$")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("ev_dir")
    ap.add_argument("--seuil", type=float, default=0.02)
    ap.add_argument("--dst", default=DST_DEFAULT)
    a = ap.parse_args()
    out, problems = {}, []
    for path in sorted(glob.glob(os.path.join(a.ev_dir, "*.json"))):
        m = NAME.match(os.path.basename(path))
        if not m:
            continue
        gid, chemin = m.group(1), m.group(2)
        table_path = os.path.join(a.dst, f"{gid}.json")
        raw = open(table_path, "rb").read()
        table = json.loads(raw)
        depth = len(chemin.split(",")) if chemin else 0
        if any(x != "0" for x in chemin.split(",") if chemin):
            problems.append(f"{gid} {chemin} : seuls les spots d'ouverture (tout le monde couché avant) sont pris")
            continue
        positions = table["positions"]
        k = ",".join(f"{p}:F" for p in positions[:depth])
        spot = next((s for s in table["spots"] if s["k"] == k), None)
        ev = json.load(open(path))
        if spot is None or spot["a"] != ev["actor"]:
            problems.append(f"{gid} [{k}] : spot absent de la bibliothèque ou mauvais joueur ({ev.get('actor')})")
            continue
        labels = [x["label"] for x in ev["hands"][0]["actions"]]
        if labels[0] != "Fold" or len(labels) != len(spot["acts"]):
            problems.append(f"{gid} [{k}] : actions {labels} au lieu de {spot['acts']}")
            continue
        hands = {}
        for h in ev["hands"]:
            name, acts = h["hand"], h["actions"]
            lib = spot["h"].get(name)
            if lib is None:
                continue
            if any(abs(round(x["frequency"] * 100) - lib[i]) > 1 for i, x in enumerate(acts)):
                problems.append(f"{gid} [{k}] {name} : fréquences {[round(x['frequency'] * 100) for x in acts]} ≠ bibliothèque {lib}")
                continue
            diff = max(x["ev_bb"] for x in acts[1:]) - acts[0]["ev_bb"]
            if abs(diff) < a.seuil:
                hands[name] = round(diff, 5)
        t = out.setdefault(gid, {"sha256": hashlib.sha256(raw).hexdigest(), "spots": {}})
        t["spots"][k] = dict(sorted(hands.items()))
    if problems:
        print("\n".join(problems))
        return 1
    res = {"schema": 1, "seuilBB": a.seuil,
           "definition": "EV(meilleure action jouée) − EV(se coucher), en bb, rake compris, modèle d'après-flop de GTOpen",
           "tables": dict(sorted(out.items()))}
    dst = os.path.join(a.dst, "limites-cash.json")
    with open(dst, "w") as f:
        json.dump(res, f, ensure_ascii=False, separators=(",", ":"))
    n = sum(len(h) for t in out.values() for h in t["spots"].values())
    print(f"{dst} : {len(out)} tables, {sum(len(t['spots']) for t in out.values())} spots, {n} mains limites")
    return 0


if __name__ == "__main__":
    sys.exit(main())
