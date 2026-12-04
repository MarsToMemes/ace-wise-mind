import { describe, it, expect } from "vitest";
import { classify, profileText, secondaryTags, type Profile } from "@/engines/playerStats";
import { CAS, synth } from "@/test/profilsSynth";

// D68 — Profils des joueurs sur des stats synthétiques (base de non-régression). Remplace le test
// test-profils-joueurs.cjs décrit par Remi (fichier introuvable sur le Mac) : un cas par profil, à 6, 15 et 60 mains.
const prof = (k: string, n: number) => classify(synth(CAS[k], n)).profile;

describe("phase 0 : ce qui marche déjà ne bouge pas", () => {
  it.each<[string, number, Profile]>([
    ["A", 15, "FishLimper"], ["A", 60, "FishLimper"],
    ["B", 15, "Station"], ["B", 60, "Station"],
    ["D1", 15, "FishLimper"], ["D1", 60, "FishLimper"],
    ["F", 60, "TAG"], ["Nit", 15, "Nit"], ["Nit", 60, "Nit"], ["LAG", 60, "LAG"], ["Maniac", 60, "Maniac"],
  ])("cas %s à %i mains → %s", (k, n, p) => expect(prof(k, n)).toBe(p));
});

describe("phase 1 : pas d'étiquette ferme sous 15 mains", () => {
  it("sous 5 mains : Inconnu, sans tendance", () => {
    for (const k of Object.keys(CAS)) {
      const c = synth(CAS[k], 4);
      expect(classify(c).profile).toBe("Unknown");
      expect(profileText(c)).toBe("Inconnu (4 mains)");
    }
  });

  it.each(Object.keys(CAS))("cas %s à 6 mains : Inconnu, provisoire", k => {
    const r = classify(synth(CAS[k], 6));
    expect(r.profile).toBe("Unknown");
    expect(r.provisional).toBe(true);
  });

  it("de 5 à 14 mains : la tendance vue s'affiche (large ou serré, relance ou paie)", () => {
    expect(profileText(synth(CAS.Nit, 10))).toBe("Inconnu (10 mains) · plutôt serré");
    expect(profileText(synth(CAS.Maniac, 10))).toBe("Inconnu (10 mains) · plutôt large, relance beaucoup");
    expect(profileText(synth(CAS.D1, 10))).toBe("Inconnu (10 mains) · plutôt large, paie plus qu'il ne relance");
  });

  it.each(["F", "Nit", "LAG", "Maniac"])("cas %s : jamais Station, à 6, 15 ou 60 mains", k => {
    for (const n of [6, 15, 60]) expect(prof(k, n)).not.toBe("Station");
  });

  it("LAG à 15 mains : LAG (la case du milieu ne renvoie plus vers Station)", () => {
    expect(prof("LAG", 15)).toBe("LAG");
  });

  it("à partir de 15 mains : l'étiquette s'affiche, avec le nombre de mains", () => {
    expect(profileText(synth(CAS.Nit, 15))).toBe("Nit (serré) (15 mains)");
  });

  it("VPIP moyen sans preuve qu'il paie trop : Inconnu « entre deux profils », pas Station", () => {
    const c = synth({ vpip: .30, pfr: .12, limp: .05, tb: .04, cbet: .6, fcb: .45, wtsd: .28, bets: .4, calls: .4, small: .3 }, 40);
    expect(classify(c).profile).toBe("Unknown");
    expect(profileText(c)).toBe("Inconnu (40 mains) · entre deux profils");
  });

  it("VPIP moyen qui paie trop (fold au c-bet bas) : Station", () => {
    const c = synth({ vpip: .30, pfr: .10, limp: .05, tb: .04, cbet: .6, fcb: .15, wtsd: .40, bets: .2, calls: .6, small: .3 }, 40);
    expect(classify(c).profile).toBe("Station");
  });
});

describe("phase 3 : fish agressif et tags secondaires", () => {
  const tags = (k: string, n: number) => secondaryTags(synth(CAS[k], n)).map(t => t.id);

  it.each([15, 60])("E (fish agressif) à %i mains → Fish agressif", n => expect(prof("E", n)).toBe("FishAgressif"));

  it("C (fish donkeur) à 60 mains : Station + tag Donkeur ; à 15 mains, pas encore assez d'occasions", () => {
    expect(prof("C", 60)).toBe("Station");
    expect(tags("C", 60)).toContain("donkeur");
    expect(tags("C", 15)).not.toContain("donkeur");
  });

  it("D1 et D2 à 60 mains : tous deux Fish limpeur, mais D2 a Limp-relance et D1 Paie l'isolation", () => {
    expect([prof("D1", 60), prof("D2", 60)]).toEqual(["FishLimper", "FishLimper"]);
    expect(tags("D2", 60)).toContain("limpRelance");
    expect(tags("D1", 60)).toContain("limpCall");
    expect(tags("D1", 60)).not.toContain("limpRelance");
  });

  it("aucun autre cas ne devient Fish agressif (A, B, C, D1, D2, F, Nit, LAG, Maniac à 15 et 60 mains)", () => {
    for (const k of ["A", "B", "C", "D1", "D2", "F", "Nit", "LAG", "Maniac"]) for (const n of [15, 60]) expect(prof(k, n)).not.toBe("FishAgressif");
  });

  it("un Maniac reste Maniac (VPIP 45 % et plus, PFR 30 % et plus), même agressif à l'abattage", () => {
    expect(prof("Maniac", 60)).toBe("Maniac");
  });
});
