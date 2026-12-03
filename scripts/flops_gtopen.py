#!/usr/bin/env python3
"""Bibliothèque de flops (D66, essai) : résout une liste de flops avec le serveur GTOpen local et garde, pour chaque
décision du flop, la stratégie de chaque main (combo). Reprend là où il s'est arrêté (un fichier par flop).

Usage :
  python3 scripts/flops_gtopen.py SPOT OUT_DIR FLOPS_JSON [--target 1.0] [--max-iter 1500] [--max-s 420] [--only N]
                                  [--api http://127.0.0.1:3738/api] [--reverse]

  Plusieurs calculs en parallèle (un serveur GTOpen chacun) : chaque flop est réservé par un fichier <flop>.json.prise
  créé avant le calcul ; un flop déjà fait ou réservé est sauté. --reverse prend la liste par la fin.

  SPOT        situation : « btn_bb », « co_bb » ou « sb_bb » (relance simple contre la BB, 100 bb, rake 5 % plafonné à 3 bb)
  OUT_DIR     dossier de sortie : <flop>.json par flop, plus journal.txt
  FLOPS_JSON  liste [[flop, poids], ...] (exemple GTOpen list_flops 184)

Ranges : celles de la bibliothèque préflop du site (public/solver/cash100.json) : BTN = ouverture, BB = call face au
BTN. Arbre : BB checke au flop (pas de mise d'ouverture), BTN mise 33 ou 75 % ; relances à 60 % ; turn et river : mise
75 %, relance 60 % ; tapis quand une mise dépasse 85 % du tapis.
"""
import argparse, json, os, sys, time, urllib.request

API = "http://127.0.0.1:3737/api"
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
SUITS = "shdc"


def combos(cls):
    a, b = cls[0], cls[1]
    if len(cls) == 2:
        return [a + s1 + a + s2 for i, s1 in enumerate(SUITS) for s2 in SUITS[i + 1:]]
    if cls[2] == "s":
        return [a + s + b + s for s in SUITS]
    return [a + s1 + b + s2 for s1 in SUITS for s2 in SUITS if s1 != s2]


def class_freq(lib, k, act):
    s = next(x for x in lib["spots"] if x["k"] == k)
    i = s["acts"].index(act)
    return {h: row[i] / 100 for h, row in s["h"].items()}


def range_text(w):
    return ",".join(f"{c}:{v:.4f}" for cls, v in sorted(w.items()) if v > 0.001 for c in combos(cls))


def spot_open_bb(lib, before):
    """Ouverture à 2,5 bb (joueurs avant : `before`), tout le monde se couche, la BB paie. Même arbre pour chaque place."""
    later = {"bet": "75", "raise": "60", "donk": ""}
    seat = {"UTG:F,MP:F,CO:F": "BTN", "UTG:F,MP:F": "CO"}[before]
    after = {"BTN": ",SB:F", "CO": ",BTN:F,SB:F"}[seat]
    return {"range_oop": range_text(class_freq(lib, f"{before},{seat}:R2.5{after}", "C")),
            "range_ip": range_text(class_freq(lib, before, "R2.5")),
            "starting_pot": 5.5, "effective_stack": 97.5, "rake_pct": 5, "rake_cap": 3, "add_allin": False,
            "oop": [{"bet": "", "raise": "60", "donk": ""}, later, later],
            "ip": [{"bet": "33 75", "raise": "60", "donk": ""}, later, later]}


def spot_btn_bb(lib):
    return spot_open_bb(lib, "UTG:F,MP:F,CO:F")


def spot_co_bb(lib):
    return spot_open_bb(lib, "UTG:F,MP:F")


def spot_sb_bb(lib):
    """La SB ouvre à 2,5 bb, la BB paie. La SB (relanceur, hors de position) peut miser 33 ou 75 % au flop ; la BB,
    en position, aussi après un check. Pot 5 bb (pas d'argent mort)."""
    later = {"bet": "75", "raise": "60", "donk": ""}
    flop = {"bet": "33 75", "raise": "60", "donk": ""}
    sb = "UTG:F,MP:F,CO:F,BTN:F"
    return {"range_oop": range_text(class_freq(lib, sb, "R2.5")),
            "range_ip": range_text(class_freq(lib, sb + ",SB:R2.5", "C")),
            "starting_pot": 5.0, "effective_stack": 97.5, "rake_pct": 5, "rake_cap": 3, "add_allin": False,
            "oop": [flop, later, later], "ip": [flop, later, later]}


SPOTS = {"btn_bb": spot_btn_bb, "co_bb": spot_co_bb, "sb_bb": spot_sb_bb}


def call(method, path, body=None, timeout=900):
    req = urllib.request.Request(API + path, data=json.dumps(body).encode() if body is not None else None, method=method,
                                 headers={"content-type": "application/json"})
    return json.load(urllib.request.urlopen(req, timeout=timeout))


def flop_nodes(path=(), out=None):
    """Toutes les décisions du flop : stratégie de chaque main du joueur qui parle."""
    out = [] if out is None else out
    v = call("POST", "/node", {"path": [{"type": "action", "index": i} for i in path]})
    if v.get("node_type") != "action" or v.get("street") != 0:
        return out
    p = v["player"]
    hands = {h["combo"]: [round(x, 3) for x in h["strategy"]] for h in v["players"][p]["hands"] if (h.get("reach") or 0) > 1e-4 and h.get("strategy")}
    out.append({"path": list(path), "player": p, "actions": [a["label"] for a in v["actions"]],
                "kinds": [a["kind"] for a in v["actions"]], "pot": v["pot"], "hands": hands})
    for i, a in enumerate(v["actions"]):
        if a["kind"] in ("fold", "call"):
            continue                  # fin de la main ou fin du flop
        flop_nodes(path + (i,), out)
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("spot"); ap.add_argument("out"); ap.add_argument("flops")
    ap.add_argument("--target", type=float, default=1.0)
    ap.add_argument("--max-iter", type=int, default=1500)
    ap.add_argument("--max-s", type=float, default=420)
    ap.add_argument("--only", type=int, default=0)
    ap.add_argument("--api", default="")
    ap.add_argument("--reverse", action="store_true")
    a = ap.parse_args()
    if a.api:
        global API
        API = a.api.rstrip("/")
    lib = json.load(open(os.path.join(ROOT, "public/solver/cash100.json")))
    base = SPOTS[a.spot](lib)
    os.makedirs(a.out, exist_ok=True)
    flops = json.load(open(a.flops))
    if a.only:
        flops = flops[:a.only]
    order = list(enumerate(flops, 1))
    if a.reverse:
        order.reverse()
    log = open(os.path.join(a.out, "journal.txt"), "a")
    for n, (board, weight) in order:
        dst = os.path.join(a.out, f"{board}.json")
        if os.path.exists(dst):
            continue
        try:
            os.close(os.open(dst + ".prise", os.O_CREAT | os.O_EXCL | os.O_WRONLY))
        except FileExistsError:
            continue                  # un autre calcul s'en occupe
        t0 = time.time()
        info = call("POST", "/spot", {**base, "board": board})
        call("POST", "/solve", {"max_iterations": a.max_iter, "target_exploit_pct": a.target, "check_every": 10})
        while True:
            time.sleep(2)
            st = call("GET", "/status")
            if st.get("state") != "running":
                break
            if time.time() - t0 > a.max_s:
                call("POST", "/stop", {})
                while call("GET", "/status").get("state") == "running":
                    time.sleep(1)
                st = call("GET", "/status")
                break
        nodes = flop_nodes()
        res = {"spot": a.spot, "board": board, "weight": weight, "iterations": st.get("iteration"),
               "exploit_pct": round(st.get("exploit_pct") or 0, 3), "seconds": round(time.time() - t0, 1),
               "tree_nodes": info.get("nodes"), "nodes": nodes}
        with open(dst + ".tmp", "w") as f:
            json.dump(res, f, separators=(",", ":"))
        os.replace(dst + ".tmp", dst)
        os.remove(dst + ".prise")
        line = f"{n}/{len(flops)} {board} : {res['exploit_pct']} % du pot, {res['iterations']} itérations, {res['seconds']} s, {len(nodes)} décisions"
        print(line, flush=True); log.write(line + "\n"); log.flush()


if __name__ == "__main__":
    sys.exit(main())
