# Décisions de conception — moteur cash multiway 100 bb

Chaque choix tranché est noté ici : la décision, sa raison, les alternatives écartées et les tests qui la vérifient.
Une décision « provisoire » attend une confirmation ; une décision « ouverte » n'est pas encore prise.

Format : **D-numéro — titre** · statut · date.

---

## D1 — Un seul moteur de règles pour la main · adoptée · 2026-11-23

**Décision.** `src/core/handState.ts` (rejouer la main, actions légales, pots) et `src/core/settle.ts` (régler la main)
sont la seule source de vérité sur l'état d'une main : sièges, tapis, contributions par street, pots, qui doit parler,
actions légales, règlement. Les panneaux du site (décision, détails du calcul, tapis suivis) devront tous le lire.

**Raison.** Le site tient aujourd'hui plusieurs états parallèles (folds saisis contre bouton « Couché », pot calculé
contre champs « pot » et « à payer », trois modèles de ranges), source de conseils contradictoires. `handState.ts`
existait déjà (lot 1, 25 tests, 15 mains d'exemple) et reproduisait exactement la fixture du cahier des charges.

**Alternatives écartées.** Réécrire un moteur neuf (perte des tests existants, risque de régression) ; étendre
`lib/potTracker.ts` (ne connaît ni les tapis, ni les all-in, ni les pots annexes).

**Conséquence.** `lib/potTracker.ts` et le règlement de `lib/tableStacks.ts` seront remplacés par le moteur, panneau
par panneau, avec un aperçu à chaque fois.

---

## D2 — Réouverture des enchères après un all-in court (règle A) · adoptée · 2026-11-23

**Décision.** La réouverture est suivie **par joueur** :
- un joueur qui n'a pas encore parlé sur le tour d'enchères peut toujours relancer ;
- un joueur qui a déjà parlé ne peut relancer que si la mise a augmenté, **depuis sa dernière action**, d'au moins une
  relance complète (la taille de relance complète en vigueur quand il a parlé) ;
- les all-in courts successifs **s'additionnent** pour atteindre ce seuil ;
- sinon il ne peut que payer ou se coucher. Une relance saisie dans ce cas est l'erreur `RAISE_NOT_REOPENED`.

**Raison.** C'est la règle du no-limit appliquée par les salles et les sites (règles TDA) ; elle empêche un joueur de
profiter d'un all-in court pour relancer à nouveau une action qu'il a déjà close.

**Alternatives écartées.** Réouverture globale dès qu'un all-in dépasse la mise (comportement d'avant, faux) ; ne
jamais additionner les all-in courts (plus simple, mais rarement la règle appliquée).

**Tests.** `src/test/reopening.test.ts` (7 cas, dont +3 puis +7 qui rouvre et +3 puis +5 qui ne rouvre pas).

---

## D3 — Relance minimale après un all-in court · adoptée · 2026-11-23

**Décision.** La relance minimale reste calculée sur la **dernière relance complète** : un all-in court ne change pas
la taille de relance de référence. Relance minimale « à » = mise en cours + dernière relance complète.

**Raison.** Règle standard du no-limit ; cohérente avec D2.

**Tests.** `reopening.test.ts` (BTN relance à 10, SB à tapis à 13 : la BB peut relancer à 22 au moins).

---

## D4 — Pots principaux, annexes et mise rendue · adoptée · 2026-11-23

**Décision.** Le moteur découpe le pot **à tout moment** de la main (`HandState.pots`) par niveaux de mise :
- chaque pot : montant, joueurs éligibles, nature (`main`, `side`, `refund`) ;
- l'argent des joueurs couchés (« argent mort ») reste dans les pots auxquels il a contribué ;
- éligibles : les joueurs non couchés qui ont couvert ce niveau ; tant que les enchères sont ouvertes, un joueur qui
  peut encore parler est éligible à tout (il peut encore payer) ; un joueur à tapis seulement à ce qu'il a couvert ;
- **mise rendue** (`refund`) : la partie d'une mise que personne n'a payée ; elle revient à son auteur ;
- deux niveaux consécutifs aux mêmes éligibles sont fusionnés en un seul pot.

**Raison.** Le cahier des charges exige les pots annexes et la mise rendue ; la version précédente ne calculait les pots
annexes qu'en fin de main et marquait la situation « non prise en charge ».

**Tests.** `src/test/pots.test.ts` (30/80/150 → 90 + 100 contestés, 70 rendus ; fold général → 2,5 gagnés, 1,5 rendus ;
all-in court qui paie → 27 + 7 rendus ; pot unique en cours de main ; tapis au préflop puis mises au flop), invariant
« la somme des pots fait le pot » dans `checkInvariants`.

---

## D5 — Rake (règle B) · provisoire · 2026-11-23

**Décision.**
- Paramètres par défaut : **5 % plafonné à 3 bb, pas de rake si le flop n'est pas vu** (`CASH_RAKE`, `src/core/rake.ts`).
  C'est la convention affichée par le conseiller actuel du site et utilisée pour calculer la table préflop cash 100 bb ;
  **ce n'est pas le rake vérifié des tables Betclic** : à confirmer, et il reste réglable (`RakeRule`).
- Avec plusieurs pots : le rake est calculé sur le **total des pots contestés**, avec le plafond appliqué **une seule
  fois**, puis réparti **au prorata** de chaque pot.
- La **mise rendue n'est jamais rakée**.
- Option `noFlopNoDrop: false` : rake même sans flop.

**Alternatives écartées.** Tout le rake pris dans le pot principal (pénalise les petits tapis ; pratique non documentée
de façon uniforme par les salles) ; plafond appliqué pot par pot (dépasserait le plafond annoncé).

**À confirmer.** Le pourcentage et le plafond réels de Betclic à la limite jouée.

**Tests.** `src/test/settle.test.ts` (3 bb sur 190 : 1,42 et 1,58 ; 0 sur les 70 rendus ; pas de rake sans flop).

---

## D6 — Partage d'un pot à égalité · adoptée · 2026-11-23

**Décision.** Un pot partagé est divisé **exactement** entre les gagnants (montants en bb, décimales gardées).

**Raison.** Le site compte en blindes, pas en jetons : il n'y a pas de « jeton impair » à attribuer.

**Limite connue.** Dans une vraie salle, le jeton impair va au premier joueur à gauche du bouton ; l'écart est d'au plus
un jeton et n'a pas d'effet sur les conseils.

---

## D7 — Gagnant inconnu à l'abattage · adoptée · 2026-11-23

**Décision.** `settleHand` attribue un pot quand son gagnant est connu : un seul éligible, ou les mains de tous les
éligibles connues (force fournie). Sinon le pot reste **« à attribuer »** (`unresolved`) ; le site demandera le gagnant
pot par pot. Des gagnants peuvent être imposés pour chaque pot (choix du joueur), prioritaires sur les forces de main.

**Raison.** Le site ne voit pas toujours les cartes adverses ; mieux vaut demander que deviner.

**Tests.** `settle.test.ts` (pots à attribuer quand une main manque ; gagnants imposés).

---

## D8 — Conservation des jetons, vérifiée en continu · adoptée · 2026-11-23

**Décision.** Toute modification du moteur doit garder vrai, sur un échantillon reproductible de mains aléatoires
(2 à 6 joueurs, tapis différents, actions légales tirées par le moteur) : aucune erreur, invariants respectés, gains +
rake = pot, tapis après + rake = tapis avant, aucun tapis négatif, rake au plus 3 bb.

**Tests.** `src/test/settleFuzz.test.ts` (500 mains ; couverture constatée : 206 mains à pots annexes, 364 avec mise
rendue, 360 abattages).

---

## D9 — Distribution des mains adverses (phase 2) · proposée · 2026-11-23

**Proposition.** Si chaque joueur agit selon ses seules cartes et l'historique public, la distribution jointe exacte
des mains encore dans le coup est :

> P(mains de tous | historique, board) ∝ Π_joueurs P(ligne jouée | sa main) × 1[aucune carte partagée entre eux ni avec le board]

Les corrélations entre adversaires ne viennent alors que des **bloqueurs**. Le moteur représentera cette distribution
exactement (pas de tirage séquentiel biaisé).

**Alternative écartée.** Tirer une main par adversaire, l'un après l'autre, en rejetant les cartes déjà prises
(`handEquityMulti` actuel) : approximation non pondérée de la distribution jointe.

**À confirmer.** Toute autre forme de corrélation (adversaires qui s'adaptent l'un à l'autre) est une hypothèse de
modèle différente, à écrire explicitement avant d'être utilisée.

---

## D10 — Usage : étude après coup ou réponse instantanée · ouverte

Deux architectures possibles (voir le rapport de phase 0) ; le code reste structuré pour ne fermer aucune des deux :
moteur de règles commun, format de solution versionné (hypothèses, abstraction, métriques et leur nature), et deux
fournisseurs interchangeables (calcul à la demande ou lecture de solutions précalculées). **À trancher par l'utilisateur.**

---

## D11 — Métriques de qualité : deux familles jamais mélangées · adoptée · 2026-11-23

**Décision.** Les rapports séparent toujours :
1. les **mesures exactes dans un jeu réduit fini** (meilleures réponses exactes, NashConv = somme des gains de déviation
   de chaque joueur) : preuves valables **uniquement** pour ce jeu réduit ;
2. les **bornes et comparaisons** : meilleures réponses approchées (borne inférieure de l'exploitabilité) et winrates
   version contre version (progrès relatif, pas une preuve de proximité d'un équilibre).

Chaque solution est versionnée avec ses hypothèses (ranges, tailles, rake, profondeur d'arbre) et la nature de chaque
métrique. Au-delà de deux joueurs, aucune garantie de convergence n'est supposée : toute affirmation de force est
adossée à une mesure.

---

## D12 — Algorithme du solveur multiway : CFR+ à mises à jour alternées · adoptée · 2026-11-23

**Décision.** `src/engines/multiway/cfr.ts` : CFR+ (regrets positifs gardés, moyenne pondérée par l'itération), un
parcours par joueur à chaque itération. **La stratégie reste fixe pendant tout le parcours** : les regrets d'un
ensemble d'information visité plusieurs fois (plusieurs distributions de cartes) sont cumulés puis appliqués à la fin.

**Raison.** Méthode standard, simple, vérifiable. La première version mettait les regrets à jour à la première visite :
sur le Kuhn à 2 joueurs, la NashConv stagnait à 0,0022 après 20 000 itérations ; corrigée, 0,000013.

**Limite assumée.** Au-delà de 2 joueurs, CFR n'est **pas garanti** de converger vers un équilibre : la qualité se
mesure (D11, D13), elle ne se suppose pas.

**Alternatives écartées pour l'instant.** CFR échantillonné (Monte-Carlo) : utile pour les gros arbres (étapes 4 à 6),
inutile et moins précis sur les petits jeux de validation.

## D13 — Meilleure réponse exacte et NashConv · adoptée · 2026-11-23

**Décision.** `src/engines/multiway/bestResponse.ts` : pour chaque joueur, les autres fixés, la meilleure réponse est
choisie par **ensemble d'information** (le joueur ne voit pas les cartes adverses), en pesant chaque nœud par la
probabilité d'y arriver due au hasard et aux autres joueurs ; NashConv = somme sur les joueurs du gain de la meilleure
réponse moins la valeur actuelle. Mesure exacte dans le jeu fini décrit, rien de plus (D11).

**Tests.** Petit jeu à information cachée fait à la main (valeurs 0,4 et 0,2 calculées à la main), NashConv nulle à
l'équilibre connu.

## D14 — Seuils de validation de l'étape 1 · proposés · 2026-11-23

| Jeu | Critère dur | Constaté |
|---|---|---|
| Kuhn à 2 joueurs | valeur du joueur 1 à ±0,001 de −1/18 ; NashConv < 0,001 jeton par main | −0,05556 ; 0,000013 (20 000 itérations) |
| Kuhn à 3 joueurs | NashConv < 0,001 jeton par main | 0,0000018 (5 000 itérations) ; 0,00000036 (20 000). Comparaisons : J1 ne mise jamais en premier ; J2 = −1,000/48 ; J1 et J3 expliqués par un même β = 0,14 |
| River à 3 miniature (60 distributions) | NashConv < 0,1 % du pot (0,03 bb), en baisse avec les itérations | tapis égaux, rake cash : 0,00005 bb (5 000 itérations) ✓ ; tapis court 15, sans rake : 0,00001 ✓ ; **tapis court 15 + rake : ne converge pas** (voir D15) ✗ |

Les propriétés publiées de l'équilibre (Kuhn à 2 : mise du valet à α ≤ 1/3, du roi à 3α, check de la dame ; Kuhn à
3 : joueur 1 qui checke, valeur −1/48 du joueur 2) sont des **comparaisons**, pas des critères durs : un équilibre
trouvé peut être hors de la famille publiée.

## D15 — Non-convergence constatée : tapis court + rake, à 3 joueurs · constat · 2026-11-23

**Constat.** River à 3 miniature avec tapis 15 / 100 / 100 et rake cash : la NashConv exacte oscille au lieu de
baisser (CFR+ : 0,006 à 1 000 itérations, 0,036 à 5 000, 0,017 à 20 000 ; CFR classique : entre 0,02 et 0,05). Le
même jeu **sans rake** converge (0,00000 à 20 000), et **tapis égaux avec rake** aussi (0,00005).

**Lecture.** Le rake dépend du déroulé de la main : le jeu n'est plus à somme constante. À 3 joueurs, CFR n'a alors
aucune garantie et peut tourner en rond ; c'est ce qu'on observe. Ce n'est pas un défaut du code (même jeu sans rake :
convergence parfaite).

**Conséquence.** Dans cette configuration, aucune stratégie n'est présentée comme un équilibre ; on ne publie que la
mesure (NashConv, ici 0,02 à 0,16 % du pot). Pistes à évaluer plus tard, chacune mesurée : autres variantes (CFR
escompté, moyennes différentes), plus d'itérations avec arrêt sur la meilleure NashConv, ou un rake traité à part.

**Autre limite notée.** Une situation que la stratégie n'atteint jamais (ex. J2 après une mise de J0 payée par J1,
alors que J1 ne paie jamais) garde une stratégie peu entraînée : sans effet sur la NashConv, mais à ne pas lire comme un
conseil.

## D16 — River à 3 « par vecteurs de mains » · retenu · 2026-11-23

**Choix.** Étape 2 : un seul arbre d'enchères public ; à chaque nœud, une stratégie par main du joueur qui parle ; aux
fins de main, valeur exacte sur la distribution jointe (D9 : produit des poids, aucune carte partagée), en bouclant
sur les paires de mains adverses compatibles. CFR+ alterné comme en D12. Règles d'enchères : plusieurs tailles de
mise (fraction du pot), relance au pot, tapis, nombre maximal de mises et relances par street, réouverture suivie par
joueur (règle A), pots annexes, mise rendue et rake au prorata via le moteur de règles (D4-D5).

**Pourquoi.** L'arbre explicite de l'étape 1 crée un nœud par distribution de mains : il grossit trop vite dès que les
ranges dépassent quelques mains. Ici, l'arbre ne dépend que des enchères ; les mains sont des vecteurs.

**Preuve d'équivalence.** Sur la river miniature, le nouveau solveur donne les mêmes ensembles d'information, les mêmes
valeurs (à 10⁻⁸ près) avec une stratégie uniforme, et sa stratégie, rejouée dans l'arbre explicite de l'étape 1, y
donne la même valeur et la même NashConv (src/test/multiway2a.test.ts). Sur un arbre riche (3 tailles, relance, tapis,
tapis 40/100/100, rake), on vérifie sur toutes les fins de main et toutes les distributions que les gains ne créent
pas de jetons et que le rake ne dépasse pas le plafond.

**Écartés.** Échantillonnage (Monte-Carlo CFR) : plus rapide par itération, mais mesure bruitée ; on garde l'exact tant
que le temps le permet. Calcul accéléré des fins de main par tri des forces (comme à 2 joueurs) : à faire plus tard
si la mesure montre que c'est le goulot, avec le même test d'équivalence.

## D17 — Calcul rapide des fins de main à 3 joueurs · retenu · 2026-11-23

**Choix.** Pour une main x du joueur i, toute fin de main s'écrit comme une combinaison de sommes F(x ; Sa, Sb) sur les
mains des deux adversaires, chacune prise parmi « toutes », « plus faibles que x » ou « pas plus fortes que x » (la part
de pot en cas d'égalité à trois vaut ⅓·LL + ⅙·(EL + LE) + ⅓·EE). Chaque F se calcule en O(52) par main grâce à
l'inclusion-exclusion sur les cartes partagées, en parcourant les mains par force croissante. Le solveur choisit seul :
calcul exact « toutes les combinaisons » quand les ranges sont minuscules (moins de 150 paires d'adversaires), calcul
rapide sinon.

**Preuve.** Sur 3 boards (pairé, full au board, quinte et couleur possibles), plus de 300 fins de main par board et des
probabilités tirées au hasard, le calcul rapide égale le calcul exact à 10⁻⁷ près (src/test/multiway2b.test.ts). Avec
CFR, les deux atteignent la même précision (les stratégies peuvent différer : avec des regrets à égalité à zéro, un
écart de 10⁻¹³ suffit à changer la stratégie du moment).

**Mesuré (arbre riche + rake, pot 30 bb, 1 000 itérations).** 40 mains : 37 s (131 s avant) ; 100 mains : 81 s ;
200 mains : 150 s ; 400 mains : 317 s, NashConv 0,027 bb (sous le seuil de 0,03 bb).

**Écartés.** Échantillonnage Monte-Carlo (mesure bruitée) ; un calcul « par tri » sans inclusion-exclusion (faux dès
que des cartes sont partagées).

## D18 — Discounted CFR pour le solveur multiway · retenu (validé par l'utilisateur) · 2026-11-23

**Quoi.** Option `algo: "dcfr"` de VRiver3 : Discounted CFR (thèse de N. Brown, §3.1) avec α = 1,5, β = 0, γ = 2,
exactement comme le solveur tête-à-tête (src/engines/endgame/cfr.ts). Testé dans src/test/multiway2c.test.ts.

**Mesuré (NashConv en bb, pot 30 bb, seuil 0,03 bb).**

| Situation | Itérations | CFR+ | DCFR |
|---|---|---|---|
| Micro, tapis égaux, rake | 200 | 0,0054 | 0,0023 |
| Micro, tapis 15/100/100 + rake (cas D15) | 2 000 / 5 000 / 20 000 | 0,0153 / 0,0185 / 0,0100 | 0,00007 / 0,00045 / 0,00034 |
| Arbre riche, tapis égaux | 500 | 0,035 | 0,011 |
| Arbre riche, 40/100/100 + rake | 500 / 2 000 | 0,036 / 0,0027 | 0,0081 / 0,0086 |
| 100 mains, arbre riche + rake | 500 / 1 000 | 0,059 / 0,020 | 0,026 / 0,0084 |

**Lecture.** DCFR atteint le seuil environ deux fois plus tôt sur tous les cas, et rend le cas D15 (tapis court +
rake) 30 à 50 fois plus précis, sans le faire converger proprement pour autant : la NashConv remonte un peu après
2 000 itérations (0,00007 → 0,00045). Sur de longs calculs, DCFR n'est pas toujours meilleur (cas 40/100/100 à 2 000
itérations). Conforme à la thèse : DCFR est le plus utile entre 100 et 1 000 itérations, la zone qu'on utilise.

**Décision.** DCFR est le calcul par défaut ; CFR+ reste disponible (`algo: "cfr+"`). La méthode `solve(n, every)`
mesure la NashConv exacte toutes les `every` itérations et garde la stratégie la meilleure (la thèse le fait quand la
convergence est bruitée) : on ne publie jamais moins bien que le meilleur point atteint. Coût des contrôles : environ
2 % du temps de calcul. Mesuré : tapis 15/100/100 + rake, 0,00034 bb en fin de calcul mais 0,00007 bb gardé (atteint
à 2 000 itérations) ; arbre riche 40/100/100 + rake, 0,0086 en fin, 0,0046 gardé ; 100 mains, la dernière est la
meilleure (0,0084).

**Écartés.** Garder CFR+ (deux fois plus lent pour la même précision) ; Linear CFR (meilleur avec échantillonnage
Monte-Carlo, qu'on n'utilise pas) ; mesurer à chaque itération (trop cher).

## D19 — River à 3 sur de vraies ranges, sans abstraction des combos · retenu · 2026-11-23

**Choix.** `riverSpot3` (src/engines/multiway/riverSpot3.ts) construit le spot : ranges préflop de la ligne jouée
(lineRanges sur la table du site), étendues en combos hors cartes du board, resserrées au flop et à la turn par les
filtres du site (filterByLine), joueurs rangés dans l'ordre de parole après le flop, rake cash. Tests :
src/test/multiway2d.test.ts.

**Mesuré.** CO ouvre, BTN et BB paient, board Kh 9d 4c 7s 2h : 864 / 335 / 50 combos (BB / CO / BTN).
Tout checké, pot 8 bb : NashConv 0,88 % du pot à 250 itérations, 0,29 % à 500, **0,10 % à 1 000 (≈ 5 min)**,
0,04 % à 2 000 (≈ 10 min), en baisse régulière.

**Abstraction écartée.** Retirer les combos de poids faible (sous 10 % ou 25 % du plus gros poids) ne retire que 0 à
14 % du poids, mais change le résultat bien au-delà du bruit du calcul : fréquence de mise de la BB 5,6 % → 9,2 %
(seuil 25 %) ; écart de valeur jusqu'à 0,39 bb (pot 8) et 2,3 bb (pot 17,6, ligne c-bet payée). Ces combos rares
comptent (bloqueurs, mains qui paient). L'option `minWeight` reste pour les tests mais vaut 0 par défaut.

**Limites connues.** (1) Les filtres du flop et de la turn sont des règles pensées pour le tête-à-tête : à 3, c'est
une approximation. Pluribus déduit les ranges de la street suivante de la stratégie calculée (règle de Bayes) : à
faire quand le solveur de turn existera (étape 4). (2) 5 minutes pour 0,1 % du pot : trop lent pour un conseil en
direct, assez pour un banc d'essai ou un calcul hors ligne. Pistes mesurables : ignorer les mains de probabilité
nulle (Pluribus : ×4), mettre en cache les spots déjà résolus.

## D20 — Accélérations du solveur river à 3, calcul réparti sur plusieurs cœurs · retenu · 2026-11-24

**Demande.** Une river à 3 sur de vraies ranges doit se résoudre en 20 à 30 secondes au plus (au lieu de 5 minutes),
« comme Pluribus ».

**Ce qui a été fait, et la preuve de chaque étape.**
1. Réécriture du parcours sans tableaux intermédiaires et saut des fins de main qu'un adversaire n'atteint jamais :
   mêmes opérations, **mêmes résultats au bit près** (référence figée, src/test/multiway2e.test.ts). 9,1 s → 5,2 s pour
   30 itérations sur un cœur.
2. Fins de main : par terme, sommes par carte V, U, D tenues à jour à chaque main ajoutée pendant le balayage ; il ne
   reste qu'une boucle de 52 cartes par main. 5,2 s → 3,5 s. Juste par rapport au calcul exact (multiway2b). L'ordre
   des additions change (écart ~1e-13 en relatif), ce qui suffit à faire diverger la trajectoire de CFR : mesuré,
   l'ancien calcul perturbé de 1e-12 finit lui-même entre 0,0072 et 0,0090 à 400 itérations ; le nouveau, 0,0085. Le
   test exige donc la même précision (marge ×1,3), pas les mêmes bits.
3. Calcul réparti (src/engines/multiway/vparallel.ts) : le haut de l'arbre reste sur le fil principal, les sous-arbres
   vont aux ouvriers, qui gardent leurs regrets. Mêmes opérations dans le même ordre : **mêmes résultats au bit près**
   que le calcul d'un seul tenant (testé avec des ouvriers simulés). Dans le navigateur : Web Workers ; sous Node :
   worker_threads.

**Mesuré de bout en bout** (CO ouvre, BTN et BB paient, board Kh 9d 4c 7s 2h, tout checké ; 864/335/50 combos ;
objectif 0,1 % du pot) : **10 cœurs (M5) : 26 s** (1 000 itérations, 0,088 % du pot) ; **4 cœurs : 47 s**.
Avant : environ 5 minutes. Sur un ordinateur à 4 cœurs, l'objectif de 30 s n'est pas tenu.

**Ignorer les mains impossibles.** Le gain ×4 cité par Pluribus vient des mains couchées au préflop : nos ranges les
excluent déjà (lineRanges). Les mains de poids nul en cours de calcul sont sautées dans les fins de main.

**Écartés.** Retirer les combos de faible poids (D19 : fausse le résultat). Mises à jour simultanées des 3 joueurs
(plus parallèles, mais convergence moins bonne et résultats différents du calcul validé). Réseaux de neurones (GPU).

## D21 — Mémoire des spots déjà calculés · retenu · 2026-11-24

**Choix.** src/engines/multiway/spotCache.ts. Empreinte du spot (board, ranges et poids, pot, tapis, tailles, rake,
méthode). Si la mémoire a déjà ce spot à la précision demandée : réponse immédiate (mesuré : 0 à 1 ms). Sinon, si elle
l'a moins précis : le calcul reprend là où il s'était arrêté (regrets et moyennes gardés), avec exactement les mêmes
chiffres qu'un calcul jamais interrompu (testé, calcul simple et réparti). On garde la meilleure stratégie mesurée.
Mémoire vive limitée aux 20 derniers spots utilisés.

**À faire plus tard (avec accord).** Garder la mémoire entre deux visites du site (stockage du navigateur) : un spot
réel pèse plusieurs mégaoctets, il faudra le compresser et en limiter le nombre.

## D22 — Arbre d'enchères de la river pour 2 à 6 joueurs · retenu (menu de mises : à décider) · 2026-11-24

**Choix.** src/engines/multiway/betTree.ts : l'arbre du solveur à 3 joueurs, généralisé à n joueurs, mêmes règles
(tailles en fraction du pot, relance au pot, tapis, plafond de mises, réouverture par joueur, pots annexes, mise
rendue, rake au prorata). Tests (src/test/multiway3a.test.ts) : à 3 joueurs, exactement l'arbre actuel ; de 4 à 6
joueurs, aucun jeton créé ni perdu et rake au plus le plafond sur toutes les fins de main et tous les classements ;
gains identiques à ceux du moteur de règles du site (5 joueurs, tapis 100/12/45/100/30) ; règle de réouverture ;
recoupement avec l'arbre explicite à 4 joueurs (mêmes décisions, mêmes gains pour chaque distribution).

**Taille de l'arbre (pot 8, tapis 97,5)** — fins de main :

| Menu | 3 j | 4 j | 5 j | 6 j |
|---|---|---|---|---|
| Complet (⅓, ¾, 1¼ pot + relance + tapis, 3 relances) | 517 | 3 401 | 18 941 | 95 893 |
| Pluribus (½, 1 pot + relance + tapis, 2 relances) | 157 | 705 | 2 841 | 10 705 |
| Réduit (¾ pot + relance + tapis, 2 relances) | 85 | 369 | 1 461 | 5 449 |
| Minimal (¾ pot + tapis, 1 mise) | 25 | 65 | 161 | 385 |

Repère : 517 fins de main à 3 joueurs = 26 s sur 10 cœurs (D20). À décider avec l'utilisateur après la mesure des
temps (3d) : quel menu à partir de 4 joueurs. Proposition : celui de Pluribus.

## D23 — Fins de main à n joueurs : approximation « adversaires indépendants » · mesurée, insuffisante seule · 2026-11-24

**Quoi.** src/engines/multiway/nTerminal.ts. `exactCfvN` : toutes les combinaisons compatibles (référence, lente :
O(N^(n−1)) par main). `indepCfvN` : cartes de ta main et du board retirées des ranges adverses, adversaires supposés
indépendants entre eux ; O(n²) par main. Tests (src/test/multiway3b.test.ts) : l'approché est exact quand les
adversaires ne peuvent pas partager de carte, et à 2 joueurs ; le calcul exact à n joueurs égale celui du solveur à 3.

**Mesuré.**
- Ranges réduites aux combos les plus lourds (paires et As, beaucoup de cartes partagées) : écart moyen 32 % à 4
  joueurs, 124 % à 5. Cas défavorable, peu représentatif.
- Ranges complètes, valeur exacte estimée par tirage (sans partage de carte), abattage à n : le gain moyen sachant ta
  main est bien estimé (écart 0,03 à 0,06 bb sur un pot de 9,5 bb, de 3 à 5 joueurs), mais la probabilité d'arriver
  dans la situation est surestimée de 11 % (3 joueurs), 28 % (4), 52 % (5).
- **Qualité du jeu à 3 joueurs** (vrai spot D19, jugée avec le calcul exact) : stratégie calculée avec
  l'approximation, NashConv 1,05 % du pot à 500 itérations et **0,85 % à 1 000** (plafonne), contre 0,24 % et
  **0,088 %** avec le calcul exact. Valeur de chaque joueur très proche (écart ≤ 0,014 bb). Plus rapide : 41 s contre
  99 s sur un cœur.

**Lecture.** Seule, l'approximation plafonne à environ 10 fois l'objectif de précision (0,1 % du pot) dès 3 joueurs,
et l'erreur de masse grandit avec le nombre de joueurs. Pistes, à mesurer de la même façon (stratégie jugée avec le
calcul exact à 3 joueurs) : (A) correction de la masse par paires d'adversaires (probabilité que chaque paire ne
partage aucune carte, calculable exactement en O(52) par main) ; (C) tirage des mains adverses à chaque itération
(Monte-Carlo, exact en moyenne, comme les solveurs de Pluribus). Décision à prendre avec l'utilisateur.

**Piste A mesurée (2026-11-24) : correction par paires d'adversaires.** `pairMass` (masse exacte d'une paire, testée
contre l'énumération) et `indepCfvN(…, pairs = true)` (mode `terminal: "pair"`). Erreur sur la probabilité des
situations, ranges complètes, tirage exact : 3 joueurs +12 % → 0,6 % (bruit du tirage) ; 4 joueurs +39 % → 0,8 % ;
5 joueurs +109 % → 1,6 % ; 6 joueurs +280 % → 8 %. **Mais la qualité du jeu à 3 joueurs ne bouge pas** : NashConv
exacte 0,968 % du pot à 500 itérations, 0,853 % à 1 000 (sans correction : 1,05 % et 0,85 %), et le calcul est deux
fois plus lent (76 s contre 41 s sur un cœur). Lecture : à 3 joueurs, la masse est exacte avec la correction ; le
plafond vient donc du lien entre cartes bloquées et force des mains (le gain moyen sachant ta main), que
l'indépendance ne capte pas. **Piste A écartée comme solution** ; le code reste pour les mesures.

## D24 — Piste C : tirage des mains adverses (Monte-Carlo) · mesurée, insuffisante pour un calcul en direct · 2026-11-24

**Quoi.** src/engines/multiway/vmc.ts : à chaque parcours, K jeux de mains adverses tirés selon leurs poids, sans carte
partagée ; le joueur qui apprend garde le vecteur de toutes ses mains. Tests (src/test/multiway3c.test.ts) : sans biais
(moyenne des tirages proportionnelle à la valeur exacte, 4 joueurs), aucune carte partagée, reproductible.
Vérification du code : après une itération, regrets du tirage (K = 200 000) proportionnels aux regrets exacts
(rapport constant 125 à 0,5 % près).

**Mesuré.** Vrai spot à 3 joueurs (D19), stratégie jugée avec le calcul exact : 64 tirages + DCFR, 2,06 % du pot à
1 000 itérations et 1,17 % à 4 000 (6 min sur un cœur) ; Linear CFR moins bon. Petit spot (15 mains par joueur,
pot 20) : calcul exact 0,014 à 400 itérations ; tirages fixes, plafond 0,76 (4 096 tirages) et 0,38 (20 000) ; tirages
renouvelés, 0,42 à 0,82 selon la graine. L'erreur ne baisse qu'avec la racine du nombre de tirages : il en faudrait
des millions pour 0,1 % du pot. Pluribus s'en accommode parce qu'il calcule pendant des jours, ce qui n'est pas notre cas.

**Lecture.** Exact en moyenne mais trop bruité pour 30 secondes. Moins bon que l'approximation « indépendants »
(0,85 % du pot à 1 000 itérations en 41 s). Piste possible, à mesurer : ne tirer que n−2 adversaires et calculer le
dernier exactement (masses par force et par carte, comme à 2 joueurs) — bruit bien plus faible, coût O(K·N) par fin
de main. Décision à prendre avec l'utilisateur.

## D25 — Solveur EXACT de la river à n joueurs (4, 5, 6) · retenu (demande de l'utilisateur) · 2026-11-24

**Demande.** « Le solveur exact au-delà de 3 joueurs, même s'il faut des millions de calculs. » Ni approximation (D23)
ni tirage (D24).

**Méthode.** src/engines/multiway/nExact.ts : pour le joueur qui apprend, deux adversaires (les deux plus grosses
ranges) sont calculés par la méthode rapide du solveur à 3 joueurs, généralisée (part de pot selon le nombre d'ex
aequo parmi les joueurs énumérés : ⅟(1+c), ⅟(2+c), ⅟(3+c)) ; tous les autres adversaires sont énumérés main par main
(toutes les combinaisons sans carte partagée, pondérées par leurs probabilités). Exact : testé contre l'énumération
complète à 4 et 5 joueurs (pots annexes, égalités), égal au calcul rapide à 3 joueurs. Solveur
src/engines/multiway/vriverN.ts (DCFR, même méthode que vriver3) : à 3 joueurs mêmes valeurs et NashConv que vriver3
pour une même stratégie ; à 4 joueurs valeurs et NashConv identiques à l'arbre explicite. Calcul réparti et mémoire
des spots : mêmes résultats au bit près (tests src/test/multiway3d.test.ts).

**Coût.** Proportionnel au produit des ranges énumérées : 4 joueurs = une range énumérée (la plus petite), 5 joueurs =
deux, 6 joueurs = trois. Vrai spot à 4 joueurs (CO ouvre, BTN, SB, BB paient ; 183/762/335/50 combos ; menu Pluribus,
705 fins de main) : 9,2 s par itération sur un cœur.
**Mesuré de bout en bout (10 cœurs, M5).** NashConv (exacte) en % du pot : 8,66 % à 100 itérations, 0,75 % à 400,
0,17 % à 1 000, **0,091 % à 1 400 itérations, en 26,5 minutes** ; baisse régulière à chaque contrôle. Objectif de
0,1 % du pot atteint, sans approximation. Rappel : au-delà de 2 joueurs, aucune garantie théorique de convergence ;
c'est la mesure qui fait foi.

**À venir.** 5 et 6 joueurs : même solveur, mais deux puis trois ranges énumérées ; coût à mesurer, probablement des
heures puis des jours par spot. Pistes d'accélération à mesurer : ne recalculer, d'une main énumérée à l'autre, que
les mains adverses qui partagent ses cartes ; choisir les ranges énumérées qui minimisent le coût.

**Accélération (2026-11-24).** Par terme, table M[c][e] = Σd Pb[c,d]·Pa[e,d] tenue à jour à chaque main ajoutée : plus
de boucle de 52 cartes par main du joueur qui apprend (utilisée quand il a plus de 120 mains). Un oubli dans la
première version (mise à jour manquante d'un côté) a été attrapé par un test exerçant ce chemin ; test ajouté qui le
force sur tous les types de pots à 4 et 5 joueurs, contre l'énumération complète.

**Coût mesuré, vrais spots (menu Pluribus, ranges de la ligne, tout checké, 10 cœurs) :**
- 4 joueurs (SB/BB/CO/BTN, 183/762/335/50 combos, 705 fins) : 3,3 s par itération au départ ; calcul complet 26 min.
- 5 joueurs (SB/BB/UTG/MP/BTN, 275/763/275/60/6, 2 841 fins) : 254 s par itération au départ (les suivantes sont plus
  rapides : stratégies plus tranchées) → **de l'ordre de 1 à 4 jours** pour 1 400 itérations.
- 6 joueurs (564/826/275/60/3/52, 9 937 fins) : borne haute 25 000 min par itération sur un cœur → **des mois** :
  hors de portée de cette machine avec cette méthode.

**Pistes pour 5 et 6 joueurs (à décider avec l'utilisateur).** (1) Lancer le calcul à 5 joueurs en tâche de fond
(jours, Mac allumé). (2) Méthode rapide exacte pour TROIS adversaires à la fois (inclusion-exclusion à trois mains) :
diviserait le coût par la taille d'une range (×50 à ×800), effort important et résultat incertain. (3) Menu de mises
plus petit à partir de 5 joueurs (161 et 385 fins au lieu de 2 841 et 9 937). (4) Calcul dans le cloud : payant,
interdit sans accord écrit.

**Piste « trois adversaires à la fois » étudiée puis écartée (2026-11-24).** Calcul : l'inclusion-exclusion à trois
mains fait apparaître des contractions de tables 52×52 dépendant de la main x (retrait de ses cartes), pour chacune
des 27 combinaisons de seuils « plus faibles / égales / toutes » des trois adversaires : au moins 27 × 2 704
opérations par main. Mesuré : borne basse 38 ms par appel (800 mains), contre 1 ms par main énumérée avec la méthode
actuelle (deux adversaires libres de 760 et 560 mains). Elle ne paie que si la range qu'elle évite d'énumérer dépasse
~40 combos (borne basse ; plutôt 100 à 400 en pratique) ; dans les vrais spots multiway, les ranges énumérées sont
justement les petites (3, 6, 52, 60). Gain au mieux ×1,6 à 5 et 6 joueurs. **L'estimation « ×50 à ×800 » annoncée
avant cette étude était fausse.** Restent pour 5 et 6 joueurs exacts : calcul long (5 joueurs : 1 à 4 jours sur cette
machine) ; 6 joueurs hors de portée ici (des mois) ; calcul dans le cloud seulement avec accord écrit (payant).

## D26 — Calcul réparti par fin de main, au fil de l'eau · retenu · 2026-11-24

**Constat.** À 5 joueurs, le découpage par sous-arbres (D20) mettait 1 137 des 2 841 fins de main sur un même ouvrier
(la ligne « tout le monde checke » n'était pas coupée) : un seul cœur travaillait. **Choix.** `VRiverNTerminalParallel`
: le fil principal parcourt tout l'arbre et garde tous les regrets ; chaque fin de main de chaque parcours est confiée
aux ouvriers, par petits paquets repris au fil de l'eau (les cœurs rapides en font plus). Mêmes opérations dans le même
ordre : mêmes résultats au bit près que le calcul d'un seul tenant (testé à 4 et 5 joueurs). Tableaux de travail
réutilisés d'un appel à l'autre (moins de mémoire à nettoyer).

**Mesuré (vrai spot à 4 joueurs, 4 itérations après mise en route).** 1 cœur 65 s ; 4 ouvriers 29 s ; 6 ouvriers 25 s ;
10 ouvriers 25 s. Le gain plafonne vers ×2,6 sur cette puce (4 cœurs rapides, 6 cœurs économes, fréquence qui baisse
quand tous travaillent) : la limite est matérielle. Conséquence : 5 joueurs estimé à **3 à 10 jours** sur cette machine
(au lieu de 1 à 4), les itérations suivantes étant plus rapides que les premières.

## D27 — Étape A1 : du spot saisi sur le site au spot river multiway (2 à 4 joueurs) · retenu · 2026-11-24

**Contexte.** Décision de l'utilisateur : arrêter le calcul à 5 joueurs et concentrer l'effort sur les mains à 2, 3 et
4 joueurs (river, puis turn et flop). Première brique : construire, à partir de la main saisie, le spot que le solveur
exact calcule.

**Choix.** `riverSpotFromHand` (handSpot.ts) :
- **Joueurs, pot, tapis** : la main est rejouée jusqu'à la fin de la turn par le moteur de règles du site (`replayLive`).
  Chaque joueur garde **ce qu'il a vraiment mis** (`invested0`) ; l'argent des joueurs couchés reste au pot **à son
  niveau** (`dead`, sièges couchés fictifs pour les pots annexes) ; un joueur déjà à tapis reste dans le coup sans
  parler. Avant, l'arbre supposait des mises égales (pot ÷ n), ce qui faussait les pots annexes.
- **Ordre de parole** : SB, BB, UTG… BTN (distance au bouton), comme sur une vraie table.
- **Ranges** : ligne préflop jouée (`lineRanges`), puis le filtre de chaque street (`filterByLine`) ; un check qui
  ferme la street est un « check derrière ». Mêmes règles que le conseil tête-à-tête. Si ta main n'est pas dans ta
  range, elle est ajoutée avec un petit poids et c'est signalé.
- **Actions déjà jouées sur la river** : insérées dans l'arbre avec leur **vraie taille** (`path`) ; une taille à 5 %
  du pot près d'une taille de l'arbre lui est rattachée, un tapis au tapis. Le solveur calcule toute la river depuis
  son début (les ranges se resserrent par la stratégie elle-même, règle de Bayes), et on lit ta décision au nœud atteint.
- **Menus** : complet (33 / 75 / 125 %, relance au pot, tapis, 3 agressions) à 2 et 3 joueurs ; celui de Pluribus
  (50 / 100 %, relance au pot, tapis, 2 agressions) à 4 joueurs (D22).
- **Refus clairs** : pas encore la river, plus de 4 joueurs, ce n'est pas à toi de parler, action impossible.
- **Un seul arbre** : le moteur rapide à 3 joueurs utilise désormais l'arbre de betTree.ts au lieu de sa copie (mêmes
  gains que le moteur général, testé) ; l'empreinte de la mémoire des spots tient compte des trois nouveaux champs.

**Écarté.** Arrondir la vraie taille à la plus proche de l'arbre (erreur de prix pouvant dépasser 20 % du pot) ;
partir des ranges resserrées par les actions de la river (double comptage : la stratégie calculée les resserre déjà) ;
garder deux constructeurs d'arbre (risque de divergence, déjà constatée : 14 fins de main contre 19 sur un spot à tapis
court et argent mort).

**Tests.** multiwayA1.test.ts (10 tests) : gains contre le moteur de règles du site (70 cas), vraie taille insérée,
rattachement, chemin impossible, mains réelles à 3 et 4 joueurs, tapis court, refus, moteur rapide = moteur général,
empreintes distinctes. Toute la suite multiway passe (références au bit près comprises).

## D28 — Étape A2 : calcul multiway dans le navigateur, au fil de l'eau · retenu · 2026-11-24

**Choix.**
- **Au fil de l'eau** (`liveSolve.ts`) : le calcul avance par morceaux de `every` itérations (50 à 2-3 joueurs, 10 à 4) ;
  après chaque morceau, la précision (NashConv) est mesurée, la meilleure stratégie gardée, le conseil de ta main envoyé
  à l'écran et l'état sauvé. Arrêt à 0,1 % du pot, à 60 s, ou sur demande. Mêmes opérations, même ordre : même résultat
  au bit près qu'un calcul d'un seul tenant, avec ou sans ouvriers, à 3 et 4 joueurs ; un calcul interrompu puis repris
  donne le même résultat qu'un calcul jamais interrompu (testé).
- **Web Workers** (`chefWorker.ts`, `coreWorker.ts`, `liveClient.ts`, `portPool.ts`) : la page crée un chef (qui mène
  le calcul) et des ouvriers (un par cœur moins un, 8 au plus), reliés deux à deux par des canaux de messages. La page
  ne calcule rien : elle ne se fige jamais. Écarté : le chef dans la page (le parcours de l'arbre et les regrets du haut
  de l'arbre la figeraient) ; des ouvriers créés par le chef (Workers dans un Worker, moins bien pris en charge).
- **Mémoire qui survit au rechargement** (`idbStore.ts`, IndexedDB) : 20 derniers spots, ≈ 6 Mo chacun à 3 joueurs
  (état du calcul 4,3 Mo + meilleure stratégie 2,1 Mo). Toute erreur (navigation privée, quota) la rend inopérante
  sans casser le calcul.
- **Rien de chargé d'interface dans les Workers** : le découpage en pots sort de handState.ts (qui importe le composant
  PokerTable.tsx) vers `core/pots.ts`, réexporté par handState (le site ne change pas). Un test vérifie qu'aucun .tsx
  n'est chargé par le chef ni les ouvriers. Défaut trouvé dans l'aperçu : « window is not defined » dans le Worker.
- **Correction** : à 4 joueurs, la mesure de précision du calcul réparti additionnait dans un autre ordre que le calcul
  d'un seul tenant (dernier chiffre différent ; stratégies identiques).

**Mesuré (8 ouvriers, Mac M5, board K♥9♦4♣7♠2♥, rake cash).**

| Spot | Mains calculées | Précision atteinte | Temps |
|---|---|---|---|
| 2 joueurs (CO mise 6 bb, BTN avec K♣Q♣) | 335 / 51 | 0,086 % du pot | ≈ 1 s |
| 3 joueurs (CO mise 12 bb, BTN avec A♥K♦), Node | 864 / 335 / 51 | 0,095 % | 18 s |
| 3 joueurs, même spot, **dans le navigateur** | idem | 0,09 % | **14,8 s** (premier conseil à 2 s) |
| 3 joueurs, rechargé depuis la mémoire | idem | 0,09 % | 0,2 s |
| 4 joueurs (QQ en SB, checks jusqu'à la river) | 184 / 762 / 335 / 50 | **33 %** du pot | 127 s (limite) |

**Mains rares retirées (méthode Pluribus) : écarté à 2 et 3 joueurs.** Gain de 1 à 2 s seulement, pour un conseil
qui bouge : écart moyen sur tes mains 0,9 / 2,9 / 5,2 points aux seuils 2 / 5 / 10 %, pire écart 8 à 21 points.
L'option (`minWeight`) reste disponible, désactivée.

**4 joueurs : le calcul exact en direct n'est pas utilisable.** Une itération coûte ≈ 4 s (0,03 s à 3 joueurs) ; après
2 min, la précision est de 33 % du pot (21 % et 29 % en retirant les mains sous 5 et 10 %). Le conseil affiché à ce
stade n'est pas fiable. Il faut une autre approche (arbre plus petit, à mesurer) avant de l'afficher sur le site.

## D29 — Étape A3 : le solveur multiway dans la Décision synthétique (river à 3 joueurs) · retenu · 2026-11-24

**Choix.**
- **Quel solveur** (`route.ts`) : tête-à-tête → le solveur de fin de main actuel (turn et river, inchangé) ; river à 3
  joueurs → le solveur multiway exact ; turn à 3 joueurs, 4 joueurs et plus, pas de ranges de la ligne (tournoi) ou
  refus de A1 → conseil maison avec la raison écrite. Pas à toi de parler → rien à calculer.
- **Affichage** : même forme que le solveur tête-à-tête (`EndgameResult`) : action conseillée et fréquences, ce que
  rapporte chaque action avec ta main (se coucher = 0), toute ta range ici par catégorie ; en détail : précision,
  itérations, mains calculées par joueur, temps (« déjà calculé » quand la mémoire le rend). Badge « Solveur multiway
  (3 joueurs) ».
- **Pendant le calcul** : le conseil maison reste affiché ; l'en-tête montre la précision qui s'affine (« Solveur
  multiway : précision 5,6 % du pot · 2 s »). Le conseil du solveur remplace le conseil maison à 0,1 % du pot ; si les
  60 s passent au-dessus de 1 % du pot, le conseil maison reste, avec la précision atteinte.
- **Ce que rapporte chaque action** (`nodeValues.ts`) : probabilités d'arrivée des adversaires le long de la ligne,
  valeur exacte de chaque action dans son sous-arbre, divisée par la masse des mains adverses compatibles ; plus ce que
  tu as déjà mis (se coucher = 0). Une passe de plus à la fin du calcul (≈ 1 s).
- **Pas de garde-fou contre les bluffs à 3 joueurs** : il est fait pour un seul adversaire dont on a la fiche.

**Écarté.** Remplacer le solveur tête-à-tête par le moteur multiway (il marche, il couvre la turn ; rien à gagner
maintenant). Afficher le conseil du solveur dès le premier contrôle (6 % du pot à 2 s : pas fiable).

**Tests.** multiwayA3.test.ts (7 tests) : valeur de chaque action égale au calcul complet sur toutes les distributions
de mains ; traduction (montants, 100 %, se coucher = 0, range) ; choix du solveur (2 joueurs, river à 3, turn à 3,
4 joueurs, mode tournoi, pas à toi de parler). Suite complète du site : 541 tests.

**Aperçu (site lancé depuis la copie de travail, main rouverte depuis l'historique).** CO ouvre, BTN et BB paient, BB
checke la river, CO mise 10 bb, toi au BTN avec Q♣Q♦ : conseil maison (call / fold) et « précision 5,6 % du pot · 2 s »
pendant le calcul, puis « Solveur multiway (3 joueurs) » : fold (call −4,6 bb, relance −5,1 bb, tapis −5,6 bb),
précision 0,09 % du pot en 15,7 s ; même spot rouvert : rendu par la mémoire.

## D30 — Turn à 3 joueurs : méthode « turn seule » mesurée contre le vrai jeu turn + river · mesures · 2026-11-24

**Le calcul exact turn + river ne tient pas dans un navigateur.** Turn type à 3 (K♥9♦4♣7♠, CO ouvre, BTN et BB paient,
checks au flop) : 886 / 339 / 50 mains ; 112 à 358 lignes de mise de la turn vont à la river, chacune suivie de 48
rivers : 5 000 à 17 000 parties de river à garder en mémoire (1,6 à 5 Go), 80 à 260 s par itération complète.

**Méthode testée : « turn seule »** (profondeur limitée, comme Pluribus) : CFR sur les mises de la turn ; au bout de la
turn, abattage moyen sur toutes les rivers (`vturn.ts`, feuilles « showdown »). Référence : le vrai jeu turn + river
(`vturn.ts`, feuilles « exact », chaque river avec ses mises), résolu hors navigateur. Un joueur couché à la turn garde
ses cartes dans le paquet (joueurs « déjà couchés » dans l'arbre de mises, `out`).

**Mesure** (ranges réduites aux 120 mains les plus fréquentes, turn 50 / 100 % + tapis, river 66 % + tapis, référence
à 0,17-0,19 % du pot) : ce que coûte, dans le vrai jeu, de suivre le conseil « turn seule » au nœud de la décision.

| Décision | Perte moyenne | Pire main | Même action principale |
|---|---|---|---|
| BB parle en premier (K♥9♦4♣7♠ et J♠T♠5♦8♣) | 0 bb | 0 | 100 % (check) |
| BTN face à une mise de 50 % de CO (sans relance) | 0,008 bb (0,10 % du pot) | 0,37 bb | 74 % |
| CO décide de miser après le check de la BB | 0,013 bb (0,16 %) | 0,27 bb | 86 % |
| BTN décide de miser après deux checks (J♠T♠5♦8♣) | 0,013 bb (0,17 %) | 1,02 bb | 62 % |
| BTN face à une mise de 50 %, relance possible | non mesurable : CO ne mise jamais 50 % ici (0,00 %) | — | — |

**Vitesse** (vraies ranges 886 / 339 / 50, BTN face à une mise avec relance possible, 1 cœur, contrôles de précision
toutes les 25 itérations compris) : 1 % du pot en 478 s (48 rivers) ou 200 s (16 rivers tirées par itération) ; 0,5 %
en 622 s ou 327 s. Avec des ranges réduites, le tirage ralentissait au contraire. Calcul réparti pas encore écrit :
gain attendu ×3 à ×6 (non mesuré).

**Limite trouvée (vaut aussi pour la river en ligne).** Quand la ligne jouée n'arrive presque jamais dans le jeu
calculé (une mise qu'aucune main ne fait), résoudre depuis le début de la street ne dit rien de fiable à ce nœud : la
stratégie n'y apprend rien (ici, la référence perdait 0,35 bb par main à ce nœud, sans bouger d'une itération à
l'autre). Il faut le détecter (probabilité d'arriver au nœud) et le dire, ou résoudre à partir du nœud.

## D31 — La turn « turn seule » sur tous les cœurs · retenu · 2026-11-24

Demande de l'utilisateur : utiliser tous les cœurs de la machine. `vturnParallel.ts` : le fil principal parcourt l'arbre
de la turn et garde les regrets ; la valeur « abattage » de chaque fin de turn (moyenne sur les rivers) est calculée
par les ouvriers, par petits paquets repris au fil de l'eau. Mêmes résultats au bit près que le calcul d'un seul
tenant (ouvriers simulés et vrais canaux de messages, testé).

**Mesuré** (vraies ranges 886 / 339 / 50, BTN face à une mise de 50 % avec relance possible, chef + 9 ouvriers, Mac M5,
contrôles de précision toutes les 25 itérations compris) :

| Rivers par itération | 1 % du pot | 0,5 % du pot |
|---|---|---|
| 16 tirées | 54 s (1 cœur : 200 s) | 90 s (1 cœur : 327 s) |
| 48 (toutes) | 128 s (1 cœur : 478 s) | 165 s (1 cœur : 622 s) |

Gain ≈ ×3,7 (plafond matériel de cette puce, D26). Avec les vraies ranges, tirer 16 rivers par itération est le bon
réglage (avec des ranges réduites, le tirage ralentissait : D30).

## D32 — Turn à 3 joueurs dans la Décision synthétique, et garde-fou des lignes rares · retenu · 2026-11-24

**Choix.**
- **Turn à 3 joueurs** (`turnSpotFromHand`, `route.ts`) : spot construit à partir de la main saisie comme à la river
  (D27), ranges de la ligne préflop puis du flop ; menu de la turn 50 / 100 % du pot, relance au pot, tapis (celui
  qui a été mesuré, D30). Calcul « turn seule » au fil de l'eau sur tous les cœurs, 16 rivers tirées par itération,
  mémoire des spots (le tirage des rivers est sauvé avec l'état : un calcul repris tire les mêmes rivers). Temps
  maximum 90 s (60 s à la river) ; un contrôle toutes les 25 itérations pour afficher vite la précision.
- **Précision à ta décision** (`localPct`), à la turn et à la river : ce que perd en moyenne ta range au nœud où tu
  joues en suivant la stratégie, par rapport à la meilleure action. Au-delà de 1 % du pot, la ligne jouée est jugée
  rare (le calcul n'y apprend rien, D30) : conseil maison, avec la raison.
- **Action mise en avant** (`display.ts`, multiway seulement) : la plus jouée, sauf si elle rapporte nettement moins
  que la meilleure (plus de 0,1 bb ou 0,5 % du pot) : le calcul n'a pas fini de régler ta main, la plus rentable est
  mise en avant avec l'explication ; « presque indifférent » quand les deux meilleures se valent.

**Aperçu** (site local, CO ouvre, BTN et BB paient, checks au flop ; turn : BB checke, CO mise 4 bb dans 12 ; BTN avec
J♣T♣) : précision 9,2 % du pot à 17 s, 0,98 % à 52 s, 0,48 % à 90 s ; premier affichage « Tapis 65 % » alors que la
relance rapportait plus (+0,8 contre +0,5 bb) : d'où l'action mise en avant. Calcul repris : 0,26 % du pot, précision
à ta décision 0,11 %, tapis 91 % et le plus rentable (+1,3 bb), en 98 s.

**Écarté.** Une turn à 4 joueurs et plus (non mesurée) ; le calcul exact turn + river dans le navigateur (D30).

## D33 — Tables cash préflop à 20, 30, 50, 75 et 150 bb, et table la plus proche du tapis · retenu · 2026-11-25

**Demande.** « Calculer les tables à 20, 30, 50, 75 et 150 bb avec GTOpen en préflop pour agrandir la bibliothèque du
solveur, avec les 10 cœurs. »

**Calcul.** Même jeu que la table 100 bb (6-max, ouverture 2,5 bb, 3-bet ×3, 4-bet ×2,3, tapis au-delà de 35 % du
tapis, rake 5 % plafonné à 3 bb, pas de rake sans flop) ; seul le tapis change. Deux serveurs GTOpen en parallèle
(un serveur n'occupe qu'environ 4,6 cœurs : à deux, 9,7 cœurs). Export complet, sans élagage, comme cash100.

| Tapis | Modèle d'après-flop | Itérations | Écart (bb par main) | Lignes |
|---|---|---|---|---|
| 20 bb | balanced | 100 | 0,0024 (visé 0,003) | 290 |
| 30 bb | balanced | 200 | 0,0019 | 837 |
| 50 bb | leafnet v2 | 1 022 | 0,0065 (arrêt à 2 h 30) | 1 919 |
| 75 bb | leafnet v2 | 1 383 | 0,0064 (arrêt à 4 h) | 1 919 |
| 150 bb | leafnet v2 | 1 898 | 0,0038 (arrêt à 7 h) | 2 625 |

**Modèle à 20 et 30 bb : balanced (choix de l'utilisateur).** Leafnet a été appris sur des flops à 100 bb. Face à
l'ouverture du BTN, il fait jeter à la BB 61 % de ses mains à 100 bb, 66 % à 30 bb et 70 % à 20 bb : la défense se
resserre quand le tapis raccourcit, à l'inverse du sens attendu (moins de jeu après le flop, l'équité de la BB se
réalise mieux). Balanced suit ce sens : 49 %, 45 %, 40 %. Les deux modèles diffèrent de 7 points de fréquence en
moyenne à 20 et 30 bb. Conséquence assumée : une marche entre 30 bb (balanced) et 50 bb (leafnet) ; à 100 bb, les
deux modèles diffèrent déjà de 12 points sur ce spot.

**Choix de la table.** La table la plus proche du tapis effectif, si l'écart ne dépasse pas 25 % du tapis de cette
table (62 bb → table 50 bb, 40 bb → 50 bb, 125 bb → 100 bb, à égalité la moins profonde) ; le conseil dit alors
« Conseil calculé à N bb ». Au-delà (12 bb, 200 bb) : pas de conseil solveur, avec un message. Les ranges du site
(lignes préflop, c-bet, Mes ranges, multiway) viennent de la même table, ou de la plus proche hors tolérance.
L'ancienne tolérance fixe de 10 bb autour de 100 bb laissait des trous entre les nouvelles tables (62 bb).

**Aperçu** (site local, BB avec Q♠8♦, BTN ouvre à 2,5 bb) : « Solveur GTOpen · Cash · 30 bb », Q8o : 100 % call ;
même main au tapis 100 bb : « Cash · 100 bb », 100 % fold.

**Écarté.** Leafnet à 20 et 30 bb (sens de la défense de la BB inversé) ; prolonger 50 et 75 bb jusqu'à 0,003
(2 à 3 h de plus, possible plus tard) ; une tolérance fixe en bb (trous entre tables) ; garder la table 100 bb pour
les ranges à tous les tapis.

**Incident.** La première nuit de calcul a été perdue : sur batterie, le Mac s'est mis en veille forcée à 1 %
(`caffeinate` n'empêche pas la veille quand la batterie est vide). Les tables à 150 et 75 bb ont été recalculées.

## D34 — Banc de test du moteur de table (partie A) · retenu · 2026-11-25

**Demande.** Un banc automatique, séparé du code du site, qui dit si le moteur de table est juste (A) avant toute
mesure de la stratégie (B). Commande : `npm run test:solveur` (rapport daté dans `tests-solveur/rapports/`, non suivi
par git) ; `npm run test:solveur -- rejouer GRAINE MAIN` rejoue une main.

**Choix.**
- **Arbitre indépendant** (`tests-solveur/oracle/`) : règles et évaluateur de mains réécrits sans aucun import du site
  (vérifié à chaque lancement), montants en centièmes de bb. Règles écrites en tête du fichier ; deux points tranchés
  à part : BB à tapis pour moins d'une blinde → on paie la blinde entière (règle TDA) ; pas de relance quand tous les
  autres sont à tapis. Les écarts du site sur ces deux points sont rangés en « convention » (à trancher), pas en bug.
- **Saisie comme la table du site** : un call enregistre le montant affiché par le menu, le bouton « Tapis » le
  montant de la page. C'est ce qui fait apparaître le pot faux (241,5 au lieu de 191,5).
- **Extraction sans changement de calcul** (accord de l'utilisateur) : le pot, le montant à payer et le tapis effectif
  de la page (`lib/siteView.ts`, ex-`pages/Index.tsx`) et les bornes du menu (`actionBounds`, ex-`ActionMenu.tsx`).
- Valeurs propres au héros (à payer, pot jouable, tapis effectif) comparées à son tour seulement : entre-temps, la page
  suppose couchés ceux qui n'ont pas encore parlé (convention de saisie, D1).
- Conseillers : seule la légalité est contrôlée (action permise, montant dans le tapis, rien quand tu ne peux plus agir).

**Premiers résultats** (graine 20261125, 20 000 mains, 154 008 actions) : aucun écart du moteur de règles ni du
règlement des pots ; 8 bugs classés (pot de la table avec un call à tapis, relance minimale du menu, conseils après la
fin de la main, relance conseillée impossible ou trop petite, mise de 0,5 bb) ; 3 cas figés sur 12 réussis.

**Écarté.** Comparer au moteur lui-même (l'ancien `settleFuzz` ne le faisait que contre lui) ; recopier les formules de
la page dans le banc (elles auraient pu diverger du site sans le voir).

## D35 — Corrections des bugs trouvés par le banc (A3 : 12 / 12) · retenu · 2026-11-25

**Demande.** « Oui, corrige-les » (bugs 1 à 6 du rapport du banc, D34). Les deux conventions (BB à tapis pour moins
d'une blinde, relance face à des joueurs tous à tapis) restent à trancher.

**Corrections.**
1. **Pot avec un call à tapis** : le menu propose un « à payer » plafonné au tapis du siège (`menuToCall`) ; le pot de
   la table vient du moteur de règles quand toute la main est saisie (`siteView.tablePot`), ce qui corrige aussi les
   mains déjà enregistrées avec la mise entière. Écarté : corriger seulement le menu (les anciennes saisies resteraient
   fausses), ou seulement le pot (le siège afficherait toujours la mise entière).
2. **Relance minimale du menu** : mise en cours + plus grande relance de la street, d'après le moteur de règles
   (`siteView.minRaiseTo`) ; l'ancienne approximation (2 × la mise) ne sert plus que sans bouton placé.
3. **Pas de conseil quand tu ne peux plus agir** : main finie (river close, tout le monde couché, plus personne pour
   payer), tu t'es couché ou tu es à tapis → la décision synthétique affiche la raison (`siteView.done`). Calculé sur les
   seules actions saisies : un joueur qui n'a pas encore parlé n'est pas couché d'office (sinon « main terminée » dès
   qu'UTG ouvre).
4. **Conseil préflop** : `canRaise` ; une main de relance paie quand plus aucune relance n'est possible.
5. **Relance conseillée** : relance « à » = max(3 × la mise de l'adversaire, relance minimale) au lieu de 3 × le montant à
   payer (entrées `betLevel`, `minRaiseTo`).
6. **Mise minimale** : jamais sous 1 bb ; le libellé donne la part du pot vraiment misée ; tapis = ce qu'il te reste au
   centième (plus d'arrondi à la demi-bb au-dessus du tapis) ; un « block bet » qui met l'adversaire à tapis s'appelle
   « Tapis ».

**Mesures.** Banc : A1 28 / 28, A3 12 / 12 ; A2 sur 20 000 mains (graines 20261125 et 7) : 0 écart du moteur, de la
page et des conseils ; il ne reste que les deux conventions. Suite du site : 601 tests (6 ajoutés, `siteView.test.ts`).
Aperçu (site local, tapis 80 / 150 / 30) : pot 191,5 bb.

**Reste.** La dictée enregistre « Tapis 100 » sans regarder les tapis saisis (étiquettes des sièges) ; l'historique ne
garde qu'un tapis pour tous (main revue).

## D36 — Banc, partie A4 : équité multiway sans biais · mesures · 2026-11-25

**Méthode.** Référence exacte (`tests-solveur/oracle/equite.ts`) : toutes les combinaisons de mains adverses compatibles,
pondérées (distribution jointe de D9), et tous les boards restants, avec l'évaluateur de l'arbitre. Site :
`handEquityMulti` (conseiller postflop) sur 20 graines × 4 000 tirages, dans plusieurs ordres d'adversaires ;
erreur d'échantillonnage = écart-type des graines / √20 ; biais si |écart| ≥ 4 erreurs types.

**Résultats** (`npm run test:solveur`, section A4) : 3 cas sur 16 sans biais détectable.
- Cas connu à 3 joueurs : 75,2 % ou 50,0 % selon l'ordre, pour 66,67 % exacts.
- Cas où les adversaires se gênent beaucoup : jusqu'à 42 points d'écart entre deux ordres.
- Ranges réalistes (top 8 à 40 %) : biais de 0,5 à 0,9 point (z de 5 à 12), sans écart détectable à la river à 3 joueurs.
- Évaluateur : `rank7` d'accord avec l'arbitre sur 20 000 abattages ; celui du moteur de base (`evaluateBest` +
  `tieScore`, `evaluateHandVsRange`) se trompe dans 5,46 % des cas.

**Cause et corrections proposées (non appliquées).** Tirage des mains adverses l'une après l'autre (D9 l'annonçait) →
tirer toute la combinaison d'un coup et la rejeter en entier en cas de carte partagée. Moteur de base → `rank7`, partage
des égalités entre les seuls joueurs à égalité, simulations abandonnées non comptées.
## D37 — Tables cash 50 et 75 bb prolongées jusqu'à l'écart visé · retenu · 2026-11-25

**Demande.** « Prolonge 50 et 75 bb cette nuit », puis « Oui, mets-les ».

**Calcul.** Reprise des sauvegardes GTOpen (DCFR continue où il s'était arrêté, `gtopen-batch/run_resume.py`), un
serveur par table : 50 bb de 1 022 à 1 472 itérations (+52 min), écart 0,0065 → 0,00297 ; 75 bb de 1 383 à
2 183 itérations (+88 min), écart 0,0064 → 0,00298. Export complet (1 919 lignes chacune). Mises en service par
`npm run promote` (anciennes tables archivées dans `solver-archive/`, remise en service possible avec `rollback`).

**Comparaison aux tables remplacées.** Aucune ligne gagnée ni perdue ; action principale changée pour 0,4 % (50 bb)
et 0,5 % (75 bb) des mains ; les gros écarts de fréquence sont tous dans des pots 4-bettés multiway (lignes rares,
peu entraînées par le calcul court). Cinq des six tables cash sont maintenant à l'écart visé ; seule 150 bb reste au-dessus (0,0038).

## D38 — Équité multiway corrigée (A4 : 16 / 16 et 8 / 8 sans biais) · retenu · 2026-11-25

**Demande.** « Oui, corrige-les » (les deux bugs mesurés en D36).

**Corrections.**
- `handEquityMulti` (conseiller postflop) : toute la combinaison de mains adverses est tirée d'un coup, chaque main selon
  son poids, et rejetée en entier dès que deux mains partagent une carte (jusqu'à 1 000 essais ; sinon le tirage ne
  compte pas). C'est la distribution jointe exacte de D9. Écarté : garder le tirage main par main en mélangeant l'ordre
  des adversaires à chaque tirage (le biais se moyenne mais la distribution reste fausse).
- `evaluateHandVsRange` (moteur de base) : abattage avec `rank7` (l'ancien départage par l'ordre des 5 cartes se
  trompait dans 5,46 % des abattages) ; égalité partagée entre les seuls joueurs à égalité ; seules les simulations
  menées à bout comptent ; même tirage joint. Nouvelle entrée facultative `combos` (mains adverses données directement)
  pour le banc de test.

**Mesures après correction** (banc, A4, 20 graines × 4 000 tirages par ordre) : conseiller 16 / 16 cas sans biais
détectable (cas connu : 66,77 % et 66,52 % pour 66,67 % exacts) ; moteur de base 8 / 8 (66,74 % et 66,57 %) ; écart
entre ordres au plus 0,5 point, dans l'erreur d'échantillonnage. Suite du site : 604 tests (3 ajoutés, `equityOrder.test.ts`).

**Conséquence.** Les équités affichées et les seuils du conseiller changent légèrement dans les pots à plusieurs
adversaires (moins d'un point sur des ranges réalistes, beaucoup plus quand les ranges se gênent).

## D39 — Banc, partie B1 : petits jeux à solution connue · mesures · 2026-11-25

**Méthode.** Jeux écrits à part (`tests-solveur/oracle/jeux.ts` : Kuhn, Leduc) et meilleures réponses exactes écrites
à part (`tests-solveur/oracle/meilleureReponse.ts` : jeu explicite par ensembles d'information ; river en tête-à-tête
avec ses propres gains, retraits de cartes et abattage, sur l'arbre de mises du solveur mesuré). Exploitabilité et
valeur du jeu après 10, 30, 100, 300, 1 000 et 3 000 itérations.

**Choix.** Le solveur de la décision synthétique en tête-à-tête (`endgame/cfr.ts`) ne joue que le hold'em : Kuhn lui est
donné déguisé en river (trois mains TT < QQ < KK, une mise de la taille du pot de départ), ce qui reproduit exactement
le jeu. Leduc (deux tours, carte commune) ne se déguise pas : il est joué par le CFR générique du site
(`multiway/cfr.ts`), qui ne sert pas à la décision synthétique. Écarté : installer OpenSpiel (dépendance Python) ; les
valeurs de référence publiées suffisent (Kuhn −1/18, Leduc ≈ −0,0856).

**Résultats** (5 / 5 convergent) : à 3 000 itérations, Kuhn 0,00004 jeton par main (valeur −0,0556), Leduc 0,00009
(valeur −0,0856), Kuhn par le solveur de fin de main 0,004 % du pot (valeur exactement −1/18), river polarisée 0,006 %
(IP paie 50,0 %, bluffs 33,3 % : la théorie), petite river avec le menu complet 0,0002 %. L'exploitabilité indépendante
et celle que mesure le site sont égales à 5 décimales.

**Limites.** Rien sur les vrais spots, le préflop (GTOpen), le conseiller maison ni le multiway : B2 à B5.

## D40 — Banc, partie B2 : tête-à-tête réel, turn et river · mesures · 2026-11-26

**Méthode.** 12 spots (8 river, 4 turn ; boards secs, mouillés, pairés, à couleur, pots 3-bettés ; ranges plausibles
de 50 à 310 mains par joueur ; rake cash). Stratégie affichée = solveur de fin de main avec la boucle d'arrêt de la
décision synthétique (0,3 % du pot visé ; 1 500 itérations / 3 s à la river, 500 / 15 s à la turn), recopiée et
contrôlée contre `solveEndgame` (mêmes itérations, même précision, à la variation du temps près). Exploitabilité exacte
écrite à part (`tests-solveur/oracle/hu.ts` : abattage trié, retraits de cartes, rake, turn avec les 44 rivers) ;
solveur de référence CFR+ écrit à part, même arbre (2 000 itérations river, 400 turn).

**Résultats** (Mac sur secteur, éveillé) : river 8 / 8 sous 0,3 % (0,08 à 0,30 %, soit 0,02 à 0,06 bb) ; turn 1 / 4 :
T1 0,66 %, T2 0,68 %, T3 0,95 % (arrêts sur la limite de 15 s, ≈ 125-133 itérations, ranges de 240 à 300 mains),
T4 (pot 3-betté, 50-60 mains) 0,13 %. L'exploitabilité indépendante et celle du site sont égales (3 décimales) ; la
valeur du jeu du site et de la référence diffèrent de 0,02 bb au plus ; à la première décision, les fréquences diffèrent
de quelques points (8 points au plus, R8), pour des EV par action proches.

**Conclusion.** La mesure passée (« sous 0,3 % du pot ») tient à la river ; pas à la turn avec des ranges de taille
réelle, où la limite de temps arrête le calcul à 0,7 à 1 % du pot (0,08 à 0,11 bb par main dans ces spots). Correction
possible (non appliquée) : plus de temps à la turn, calcul sur tous les cœurs, ou afficher la précision atteinte.

**Limites.** Spots choisis à la main, ranges plausibles et non celles que la page déduit ; référence non poussée à zéro
(0,27 à 0,40 % à la turn) ; flop non résolu par le site ; temps dépendants de la machine (une première passe faite
pendant la veille du Mac sur batterie a été jetée).

## D41 — Solveur de fin de main à la turn sur tous les cœurs, 30 s avec un premier conseil à 15 s · retenu · 2026-11-26

**Demande.** « Corrige la turn » (B2, D40 : la limite de 15 s arrêtait la turn à 0,66-0,95 % du pot), « sur 10 cœurs ».

**Choix.** Les 48 cartes de river sont réparties entre des ouvriers (Web Workers, un par cœur moins un, 8 au plus) ;
le chef garde la turn. Le parcours de l'arbre est écrit une seule fois (`gen`, générateur) : à un nœud de hasard, il
demande les valeurs des 48 sous-arbres de river, que le pilote calcule lui-même (`walk`, un cœur) ou fait calculer par
les ouvriers (`walkAsync`). Toutes les demandes d'un parcours partent ensemble (ce qui arrive à une river ne dépend que
des stratégies au-dessus), et le chef additionne dans l'ordre des cartes : même résultat au bit près qu'un calcul sur un
cœur (testé : stratégies, précision, fréquences et EV identiques). Écarté : copier la logique du parcours pour la
version répartie (risque d'écart), ou répartir par nœud de la turn (trop peu de nœuds).

**Mesures.** Hors navigateur (fils Node, même code) : 95 → 28 ms par itération à la turn avec 8 ouvriers (×3,4,
plafond de ce Mac, D31). B2 : T1 0,246 % en 9,6 s, T2 0,292 % en 7,5 s, T3 0,246 % en 12 s, T4 0,129 % (avant : 0,66 /
0,68 / 0,95 / 0,13 %). Site local, vraie main à la turn (ranges de la page : 394 contre 514 mains, plus grandes que
celles de B2), navigateur affiché : 228 itérations en 15,4 s, 0,67 % du pot (masqué : 196 itérations, 0,82 %).

**Ranges allégées : écarté (mesuré).** Les ranges de la page sont larges et à poids presque égaux : retirer les mains
pesant moins de 1, 2, 5 ou 10 % de la plus fréquente n'en retire que 0, 3, 6 ou 14 sur 908 (main d'exemple) ; aucun
gain de vitesse.

**Limites (choix de l'utilisateur : « 30 s progressif »).** Turn : 30 s et 1 000 itérations au plus (avant : 15 s et
500) ; si la précision visée (0,3 % du pot) n'est pas atteinte à 15 s, un premier conseil s'affiche (« premier conseil
(précision x %), affinage en cours ») puis est remplacé par le conseil final. River inchangée (3 s, 1 500 itérations).
Une seule source pour ces limites : `ENDGAME_LIMITS` (solve.ts), reprise par le banc B2.

**Aperçu** (site local, 9♥9♣ en BB, turn K♠9♦4♣7♥, 394 contre 514 mains, 8 ouvriers) : premier conseil à ≈ 15 s,
précision 0,60 % ; conseil final 0,25 % du pot, 449 itérations, 30,4 s (Check, fréquences affinées : check 36 → 43 %).
Sans ouvriers ni affinage, la même main s'arrêtait vers 1,5-2 % (estimation) ; avec ouvriers et 15 s : 0,67 %.

## D42 — Banc, partie B4 : matchs en duplicate · mesures · 2026-11-26

**Méthode.** Joueur « site » à partir du flop en tête-à-tête (`tests-solveur/b4/joueur.ts`) : conseiller maison au flop
et à la turn, solveur de fin de main à la river (réglages du site, action la plus jouée par ta main), ranges de la ligne
jouée (pot simple, 6 paires de positions), rake cash dans les calculs. Le même fichier est empaqueté (esbuild) avec le
code actuel et avec celui du 24 nov. (`f85a236`, extrait de git dans un dossier temporaire puis supprimé). Mains jouées
et contrôlées par l'arbitre (A1) ; chaque donne jouée deux fois, places échangées ; score = (gain de A − gain de B) / 2
sans rake (les blindes des joueurs couchés s'annulent : une version contre elle-même donne exactement 0, contrôlé) ;
correction de la chance façon AIVAT, partielle (cartes du board) ; 9 fils de calcul.

**Choix.** Turn jouée par le conseiller maison (le solveur prend jusqu'à 30 s par décision : impossible sur des milliers
de mains) ; action principale plutôt que stratégie mixte (c'est ce que la page affiche). AIVAT complète écartée : elle
demande la probabilité de chaque décision des deux joueurs, que le conseiller maison ne donne pas.

**Résultats** (graine 20261126, 3 000 donnes = 6 000 mains par match, bb/100, intervalle à 95 %, corrigé de la chance) :
actuelle contre ancienne −2,8 ± 3,3 (pas de différence démontrée) ; contre « toujours call » +289,9 ± 34,5 ; contre
« serré » +25,5 ± 33,1 (pas de différence démontrée) ; contre « agressif » +614,7 ± 72,6. Aucune action refusée par
l'arbitre, aucun repli (146 173 décisions). La correction de la chance ne retire que 7 à 24 % de la variance ; pour
±5 bb/100, il faudrait ≈ 2 600 mains entre versions, ≈ 260 000 à 1 300 000 contre les profils simples.

**Lecture.** Les corrections de D35 et D38 ne montrent pas de gain mesurable en tête-à-tête contre l'ancienne version
(elles changent surtout des cas rares) ; le site bat nettement les profils qui paient tout ou misent tout le temps ; contre
un profil serré, 6 000 mains ne suffisent pas pour conclure.

## D43 — Banc, partie B3 : exploiteur (Local Best Response), borne basse · 2026-11-26

**Méthode.** `tests-solveur/b3/` : un exploiteur (Lisý et Bowling, arXiv 1612.07547) joue en duplicate contre le joueur
« site » de B4 (et contre deux profils simples), sur les donnes de B4, arbitre A1, 9 fils de calcul. Il connaît la
stratégie de la cible (une fonction : vue → choix de chaque main), jamais ses cartes. Range suivie : range préflop de la
place de la cible, filtrée après chaque décision de la cible (mains qui auraient fait exactement ce choix ; le conseiller
maison est déterministe, graine fixe : filtre exact). À chaque décision : valeur de chaque action en supposant la main
finie en check jusqu'à l'abattage ; pour une mise (moitié du pot, pot, tapis), réponse de la cible lue main par main.
Contrôles : sur Kuhn, Leduc et les 8 rivers de B2, sa valeur exacte ne dépasse jamais la meilleure réponse exacte ; la
vraie main de la cible reste toujours dans la range suivie ; la river du site lue pour toute la range en un seul calcul
donne, main par main, le même choix que `decide`.

**Choix.**
- Lu comme une borne basse, jamais comme une note : l'exploiteur est une stratégie réelle, donc ce qu'il gagne, la
  meilleure réponse le gagne au moins. En duplicate (les deux places), la valeur du jeu est nulle : son gain moyen est
  une borne basse de l'exploitabilité de la stratégie jouée.
- Part de pot contre les seules mains qui paient (l'article prend toute la range) : plus juste, et toute règle reste une
  stratégie valable, donc la borne reste valable. Une relance de la cible est comptée comme un call dans ses calculs.
- Tailles moitié du pot, pot, tapis (proche du « FC + ½P + P + tapis » de l'article) : plus de tailles rendent chaque
  décision plus lente (une lecture de toute la range de la cible par taille).
- River du site résolue une fois pour toute la range (même boucle que `solveEndgame`) au lieu d'une fois par main
  (0,4 s × 500 mains) ; une main absente de la range du solveur (qui changerait le jeu) est demandée à `decide`.
- Écartés : la meilleure réponse exacte sur flop-turn-river (arbre bien trop gros) ; l'exploiteur contre le solveur de
  turn de 30 s (des heures par main) ; le préflop.

**Résultats** (graine 20261125, rapport 2026-11-26-2004 ; bb/100, intervalle à 95 %, corrigé de la chance) :
contrôles 24 / 24 (Kuhn, Leduc) et 32 / 32 (rivers de B2) sous la meilleure réponse exacte ; river lue en un seul calcul :
81 mains sur 81 identiques à `decide`. Exploiteur contre le site : **+664 ± 148** sur 800 mains (au moins 516 bb/100) ;
contre « toujours call » +2 568 ± 366 ; contre « serré » +291 ± 109 (400 mains chacun). Vraie main de la cible hors de
la range suivie : 0 sur 3 361 décisions observées ; aucune action refusée par l'arbitre. Contre le site, l'exploiteur fait
tapis 355 fois et le site se couche 72 % du temps. Sur les rivers de B2, contre le solveur seul, il ne trouve que 0 à
0,3 jeton par main (parfois moins que la stratégie elle-même) : la faille est au flop et à la turn, jouées par le conseiller
maison dans ce banc.

## D44 — Banc, partie B5 : multiway (3 à 6 joueurs) · 2026-11-26

**Ces résultats ne prouvent pas un équilibre multiway** : au-delà de deux joueurs, aucun équilibre n'est garanti et
l'exploitabilité n'a pas de définition simple ; elle n'est pas calculée.

**Méthode.** `tests-solveur/b5/`.
- Moteur et équité : rappel de la partie A du même lancement (A1, A2 de 2 à 6 joueurs, A3, A4 de 3 à 6 joueurs).
- Le solveur multiway compte juste (`sommeNulle.ts`) : sur 3 rivers (à 3 et 4 joueurs, avec et sans argent mort, avec
  et sans rake), la somme des gains attendus de tous les joueurs vaut l'argent mort (sans rake) ou reste entre l'argent
  mort moins le plafond et l'argent mort (avec rake), pour la stratégie uniforme et pour la stratégie calculée.
- Matchs (`joueur.ts`, `match.ts`) : joueur « site » à partir du flop = conseiller maison avec tous les adversaires
  encore en jeu, ranges construites comme la page (`Index.tsx`, postflopCtx) ; empaqueté avec le code actuel et avec
  `f85a236`. Préflop fixé (une ouverture à 2,5 bb, les autres de la ligne paient) ; arbitre A1, 6 sièges, 100 bb ;
  duplicate tournant (la version testée prend chaque place de la ligne) ; score = son gain − somme des gains de la
  ligne / n (argent mort des blindes partagé : une version contre elle-même donne 0, contrôlé) ; à chaque main, somme
  des gains des 6 sièges = 0 au millionième de centime près et refus de l'arbitre comptés. Premier lancement : 106 mains
  « fausses » à un écart de 1e-13 centime : un pot partagé en trois (blinde morte de 0,5 bb) n'a pas un nombre entier de
  centimes, l'arbitre le partage exactement en virgule flottante ; ce n'était pas une erreur de compte, le contrôle
  exigeait une égalité exacte.

**Choix.**
- Conseiller maison partout : à 3 joueurs, la page passe turn et river au solveur multiway (60 à 90 s par décision),
  impossible sur des milliers de mains ; à 4 joueurs et plus, la page fait déjà comme ici.
- Cartes tirées dans les ranges de la ligne de la table du solveur (celles que la page utilise) ; la ligne à 6 (tout le
  monde paie l'ouverture d'UTG) est « rare » dans la table (ranges de 1 ou 2 mains pour certains) : cartes tirées dans
  « ouverture » et « call face à l'ouverture » (pas de vraies ranges de surcall).
- Pas de correction de la chance : la partielle de B4 réduisait peu la variance, et à n joueurs elle demande l'équité
  jointe de toutes les mains à chaque carte.
- Écartés : NashConv sur les vrais spots (définie, mais ne dit pas si la stratégie est bonne à plusieurs, D11) ; matchs
  avec le solveur multiway (trop lents) ; tables à 5 joueurs (même code, une ligne de plus à choisir).

**Résultats** (graine 20261125, rapport 2026-11-26-2114 ; 2 000 donnes par match, bb/100, intervalle à 95 %, sans
correction de la chance). Solveur multiway : somme des gains juste 12 / 12. Actuelle contre elle-même : 0 à 3, 4 et
6 joueurs. Somme des gains des 6 sièges : 0 sur 104 000 mains ; aucune action refusée par l'arbitre sur 1 237 077
décisions, aucun repli. Contre l'ancienne version (f85a236) : −6,1 ± 8,6 (3 joueurs), −12,5 ± 12,7 (4), −7,8 ± 15,8 (6),
pas de différence démontrée. Contre « toujours call » : +1 030 ± 69, +1 821 ± 107, +3 463 ± 139. Contre « agressif » :
+1 650 ± 144, +2 075 ± 163, +2 648 ± 176. Contre « serré » : +20,9 ± 55,2 (pas de différence démontrée), +76,3 ± 59,3,
+317,2 ± 92,7. Partie A du même lancement : A1 28 / 28, A2 20 000 mains (2 à 6 joueurs, environ 4 000 chacun), 0 écart
moteur, page ou conseil ; A3 12 / 12 ; A4 16 / 16 et 8 / 8.

## D45 — Range Explorer branché sur la bibliothèque, nœuds vides du préflop · retenu · 2026-11-26

**Problème 1 (Explorer).** Cause : l'onglet Open affichait des tables écrites en dur (`positionRangeCatalog.ts` ;
scénario BTN 100 bb de `scenarioRanges.ts`) — UTG 10,2 / MP 14,4 / CO 21,5 / SB 25,9 % — qui servaient aussi de range
de secours au conseiller. Choix : une seule fonction d'accès, `getOpenRange(position)` (solverSpots.ts), lue par
`solverRangeForSlot`, la range de secours de `matchupRanges` et l'Explorer (`lib/explorerOpen.ts`) ; tables d'ouverture
supprimées ; main mixte comptée à sa fréquence ; % = combos pondérés sur 1 326. Sans bibliothèque chargée, plus
d'ouverture inventée (range vide, source « estimée »). La bibliothèque n'est pas modifiée : la main 22 en MP vaut 101 %
(arrondi à l'export ; 1 323 lignes sur 86 306 dans la table 100 bb) et l'Explorer l'affiche telle quelle (choix validé :
écart nul avec la bibliothèque plutôt qu'une ligne remise à 100 % qui différerait du conseil préflop). SB : 46,8 %.
Écartés : remettre chaque ligne à 100 % ; garder la table en dur comme secours.

**Problème 2 (nœuds vides).** 91 nœuds sur 1 919 sans aucune main : la stratégie du solveur n'y arrive jamais (par
ex. le BTN ne relance jamais à 17,2 après avoir payé). Les 91 sont des calls terminaux en tête-à-tête face à un tapis.
Cause du FOLD affiché à côté de 68 % d'équité : la décision du moteur de base venait d'une règle de catégorie (« main
moyenne face à une relance : fold ») qui ignore l'équité, et l'équité était calculée contre une range de profil
(« range d'ouverture forte »), pas contre la range de tapis. Choix : pour un call terminal en tête-à-tête dont la
range de tapis est connue de la bibliothèque (70 nœuds sur 91), équité ET décision depuis cette range et les mêmes
montants : EV(call) = équité × (pot final − rake) − ce que tu paies (part éligible, égalités pour moitié) ; payer si
EV > 0. Équité : tirage préflop à graine fixe, 20 000 tirages (≈ 22 ms, ±0,4 point). Tous les nœuds vides portent
« Pas de solution pour cette ligne · conseil indicatif ». Hors périmètre (21 nœuds : la range de tapis vient elle-même
d'une ligne jamais jouée), le conseil du moteur de base reste, avec l'étiquette. Mesures : AKo BTN 40,8 % pour 41,4 %
requis, EV −1,1 bb → fold ; AKo SB 46,7 % pour 41,5 %, EV +10,3 bb → call (avant : fold).
Écartés : la règle « équité > cote donc pas de fold » hors de ce périmètre (l'équité brute n'est pas l'EV).

## D46 — Défense minimale face à un tapis (faille du banc B3) · retenu · 2026-11-27

**Constat (analyse de B3).** L'exploiteur gagnait surtout par ses tapis : au flop et à la turn, le site payait trop
(équité estimée ≈ 60-65 % contre la range qu'il prête à l'adversaire, ≈ 22-34 % contre les vrais tapis) ; à la river, le
solveur se couchait 95 % du temps face aux tapis (part réelle des mains couchées ≈ 62 %) : les filtres de ligne retirent
presque tout l'air de la range adverse (un call le garde à 12 %), le solveur la croit donc très forte. Cause commune :
les ranges adverses viennent de règles fixes sur la ligne jouée, qu'un adversaire qui les connaît exploite.

**Choix.** Face à un tapis en tête-à-tête (payer clôt les enchères), la décision ne dépend plus de la range prêtée :
on paie avec la meilleure part de sa range, et seulement elle ; cette part vaut pot d'avant la mise / pot avec la mise
(défense minimale : ≈ 5 % face à un tapis de 17 × le pot au flop, ≈ 33 % face à 2 × le pot à la river). Classement : force
à l'abattage sur le board actuel, dans ta range (`allInDefense.ts`). Conseiller (flop, turn, river sans solveur) : la règle
remplace la comparaison équité / cote. Solveur de fin de main (turn, river) : garde-fou dans la décision synthétique — si
le solveur se couche avec une main du haut de la range, CALL, avec l'explication ; dans l'autre sens, le solveur n'est
pas modifié. Banc : le joueur « site » resserre aussi la range adverse selon la mise de la street, comme la page, et
applique le garde-fou (lecture de toute la range comprise, contrôlée main par main).

**Limites.** Juste quand l'adversaire peut bluffer de façon équilibrée ; contre quelqu'un qui ne bluffe jamais, on paie
encore trop (prix de l'inexploitabilité dans les deux sens). Les tirages sont classés par leur force actuelle (un gros
tirage face à un tapis au flop est donc couché) ; à plusieurs, la règle ne s'applique pas.

**Écartés.** Assouplir les filtres de ligne (garder plus d'air) : coefficients réglés à la main, nouveau point faible pour
un exploiteur. Classer par l'équité contre la range prêtée : c'est justement ce modèle qui était exploité.

**Mesures** (graine 20261125, mêmes donnes ; rapport 2026-11-27-1316 ; bb/100, intervalle à 95 %, corrigé de la chance).
Exploiteur contre le site, joueur du banc mis à niveau : avant **+580 ± 130**, après **+467 ± 117** (−113, soit −19 % ;
les intervalles se recouvrent : baisse probable, pas démontrée). Il a changé de jeu : 400 tapis (298 avant), auxquels le
site se couche 96 % du temps — la défense minimale face à un tapis de 17 × le pot ne paie que ≈ 5 % de la range, et un
tapis qui a de l'équité quand il est payé reste rentable contre elle. B4 : actuelle contre l'ancienne −14,1 ± 17,5 (pas
de différence démontrée), contre « toujours call » +289,9 ± 34,5, « serré » +60,0 ± 29,8 (gagne ; +25,5 ± 33,1 avant),
« agressif » +571,7 ± 66,5. B2 12 / 12, B1 5 / 5, A1 28 / 28, A2 sans écart, A3 12 / 12, A4 16 / 16 et 8 / 8, B5 sans
écart de compte. River lue en un seul calcul, garde-fou compris : 72 mains sur 72 identiques à `decide`.

## D47 — Ta vraie range : tes décisions passées rejouées (faille du banc B3, suite) · retenu · 2026-11-29

**Constat (analyse de B3 après D46).** Face aux tapis du flop et de la turn, la défense minimale prévoyait de payer
5,5 % (flop) et 8,9 % (turn) de ta range, mais seulement 1,7 % et 5,0 % de ta vraie range étaient payés. Cause : la range
que le site te prêtait venait des règles de ligne (check, mise, call) ; elle gardait des mains fortes que ta stratégie
aurait misées, donc absentes de ta vraie range, et le « haut de ta range » était calculé sur des mains que tu n'avais pas.

**Choix.** Ta range est recalculée comme le ferait un adversaire qui connaît ta stratégie : ta range de départ (celle de
la ligne préflop, au moment de ta première décision du flop), puis chacune de tes décisions passées de la main rejouée
pour chaque main avec le conseil de la page à ce moment-là ; on garde les mains dont l'action principale conseillée a le
même type que la tienne (check, mise, call, relance, fold). Décision passée prise avec le solveur de fin de main : sa
stratégie gardée en mémoire est rejouée, garde-fou D46 compris. Cette range remplace celle des règles de ligne pour le
conseil, la défense minimale et le solveur (ta range du début de la street). Calcul par morceaux dans le navigateur
(médiane 1,4 s, au plus 4,3 s mesurés), la page reste réactive ; la note « ta range : … » dit combien de décisions ont été
rejouées et prévient si tu as joué autrement que le conseil (ta main sort alors de la range : range approchée).
Fichiers : `engines/selfRange.ts` (filtre), `lib/selfRangePage.ts` (rejeu sur la page, cœur commun page et banc),
`lib/postflopContext.ts` (conseil et entrée du solveur sortis de la page, sans changement de calcul),
`hooks/use-self-range.ts`.

**Correction trouvée en route (3d).** La range de départ était prise sur le board en cours : à la river, ta décision du
flop était rejouée sans les mains contenant la turn ou la river, donc avec une autre range que sur le moment (7 situations
sur 17 différentes au contrôle du banc). Elle est maintenant celle de ta première décision du flop (`selfStart`).

**Limites.** Hypothèse : tu joues comme le site te le conseille. Le montant n'est pas comparé (tes montants tapés ne
tombent presque jamais sur les tailles du solveur) : quand le solveur propose plusieurs tailles, ta range garde aussi les
mains qui auraient misé une autre taille (1 situation sur 20 au contrôle, 4 mains de trop). À la turn, le banc joue le
conseiller maison là où la page lance le solveur (même écart qu'avant). Le solveur multiway et le joueur du banc B5
reçoivent encore l'ancienne range.

**Écartés.** Resserrer les règles de ligne à la main (coefficients, nouveau point faible). Rejouer avec le solveur à
chaque décision passée (30 s par décision). Comparer aussi le montant (ta range se viderait au moindre montant différent).

**Banc.** Le joueur « site » de B3 et B4 est maintenant construit sur les fonctions de la page (`tests-solveur/b4/joueurPage.ts`) :
chaque situation est saisie comme sur la table, puis siteView, postflopContext, ta vraie range, solveur à la river et
garde-fou. Contrôles (`controlePage.ts`, `controleVraieRange.ts`) : pot, à payer, tapis effectif, mise en cours et
relance minimale de la page = l'arbitre (378 / 378) ; vraie range de la page = range suivie par l'exploiteur (19 / 20, la
dernière plus large seulement de mains qui auraient misé une autre taille) ; river lue en un seul calcul = solveEndgame
(7 / 7) ; vraie range calculée pas à pas = rejouée d'un coup (17 / 17) ; le site contre lui-même = 0.

**Mesures** (graine 20261125, mêmes donnes ; rapport 2026-11-29-1018 ; bb/100, intervalle à 95 %, corrigé de la chance).
Exploiteur contre le site : après D46 **+467 ± 117**, après D47 **+424 ± 118** (−43 ; les intervalles se recouvrent :
baisse non démontrée). L'exploiteur fait moins souvent tapis (189 fois contre 400) ; le site paie 14 % de ces tapis
(4 % avant) et se couche 86 % du temps (96 %). Analyse (rapport 2026-11-29-1315-analyse-b3) : face aux tapis, défense
prévue / défense réelle au flop 7 % / 6 % (5,5 % / 1,7 % avant D47), à la turn 15 % / 13 % (8,9 % / 5,0 %) — l'écart
visé est presque refermé.

**Nouvelle faille révélée.** La défense minimale (D46) paie exactement le haut de ta range, et seulement lui. Avec ta vraie
range, plus étroite et plus forte, ce haut ne contient plus toutes tes mains fortes : face aux tapis du flop et de la
turn, le site s'est couché avec 11 brelans, 2 quintes et 1 couleur (part de pot réelle ≈ 97 %), perte ≈ 184 bb/100 sur
le total de l'exploiteur. Non corrigé ici (à décider : la défense minimale est un minimum, payer aussi au-delà quand la
main est très forte). Vraie main du site hors de la range suivie : 0 sur 1 901. B4 : la page avec ta vraie range contre la même sans
(range des règles de ligne), 1 000 donnes : −22,7 ± 48,2 (pas de différence démontrée). B1 5 / 5, A1 28 / 28, A2 sans
écart (2 000 mains), A3 12 / 12, A4 16 / 16 et 8 / 8, contrôles de l'exploiteur 24 / 24 et 32 / 32, river lue en un seul
calcul 90 / 90.

## D48 — Face à un tapis, la main très forte paie aussi (faille du banc B3, suite) · retenu · 2026-11-29

**Constat (analyse de B3 après D47).** La défense minimale (D46) paie exactement le haut de ta range, et seulement lui.
Avec ta vraie range (D47), plus étroite et plus forte, ce haut ne contient plus toutes tes mains fortes : face aux tapis
du flop et de la turn, le site s'est couché avec 11 brelans, 2 quintes et 1 couleur (part de pot réelle ≈ 97 %).

**Mesure avant de corriger** (`tests-solveur/b3/mesureForte.ts`, analyse 2026-11-29-1421, 199 tapis dont 182 couchés).
Règle étudiée : payer aussi quand l'équité exacte de ta main contre le haut de la range de départ de l'adversaire est au
moins égale à la cote du call. Selon la taille de ce haut : 5 % → 7 mains payées en plus, +90,1 bb/100 ; 10 % → 14,
+183,8 ; 20 % → 23, +264,2 (11 brelans, 2 quintes, 1 couleur, 3 deux paires, 6 paires de part réelle moyenne 76 %). Les
mains payées en plus ont toutes gagné à payer, aux trois tailles. Choix de l'utilisateur : 20 %.

**Choix.** La défense minimale devient un plancher. Face à un tapis, on paie si la main est dans le haut de ta range
(D46, inchangé) **ou** si son équité exacte (toutes les fins de board) contre les 20 % les plus forts de la range de
départ de l'adversaire est au moins égale au prix du call (à payer / (pot + à payer)). Range de départ de l'adversaire :
celle de sa ligne préflop, sans les filtres de ses actions postflop (une ligne inhabituelle ne doit pas la vider), moins
les cartes mortes ; « les plus forts » = classés par force à l'abattage sur le board actuel, jusqu'à 20 % du poids. Même
règle dans le garde-fou du solveur et dans le rejeu de ta vraie range. Le texte de la défense le dit : « elle reste
rentable même contre les 20 % les plus forts de sa range (X % d'équité, il en faut Y %) : tu paies ». Fichiers :
`engines/allInDefense.ts` (`STRONG_SHARE`, `topOfRange`, `exactEquity`), `engines/postflopAdvisor.ts`,
`lib/postflopContext.ts`, `components/DecisionVerdict.tsx`, `lib/selfRangePage.ts`.

**Limites.** Un adversaire qui ne fait tapis qu'avec le haut de sa range battrait les paires payées par cette règle
(elles ne sont rentables que contre ses 20 % les plus forts). Le haut de range ne tient pas compte de ses actions
postflop. Le calcul exact ajoute du temps face à un tapis au flop (toutes les fins de board).

**Écartés.** Payer toujours avec brelan ou mieux (règle par catégorie : ignore la cote et les boards dangereux). Équité
contre la range que le site prête à l'adversaire après ses actions (trop étroite ou vide après une ligne rare : c'est ce
qui faisait coucher les brelans). Élargir la défense minimale (paierait aussi des mains faibles, sans viser les fortes).
Haut de 5 % ou 10 % (moins de gain mesuré, aucune main perdante en plus à 20 %).

**Tests.** `src/test/allInDefenseStrong.test.tsx` (T1–T5) : brelan hors du haut de ta range forte → payer ; top pair
moyenne → toujours se coucher ; haut de ta range → payer ; garde-fou du solveur → CALL ; plancher : toute main payée par
D46 l'est encore, et sans range de départ adverse rien ne change.

**Mesures** (graine 20261125, mêmes donnes ; rapport 2026-11-29-1453 ; bb/100, intervalle à 95 %, corrigé de la chance).
Exploiteur contre le site : après D47 **+424 ± 118**, après D48 **+353 ± 111** (−71 ; les intervalles se recouvrent :
baisse non démontrée). B4 : la page après D48 contre la même avant (98a7b8e, joueur de la page des deux côtés), 1 000
donnes : **+9,3 ± 19,4** (pas de différence démontrée). Analyse (rapport 2026-11-29-2006-analyse-b3, sans correction de la
chance) : total de l'exploiteur 494,3 → 410,8 ; perte du site sur ses couchés face aux tapis : flop 269,5 → 78,2,
turn 378,3 → 217,3 ; plus aucun brelan, quinte ni couleur couché face à un tapis (restent hauteur, paire et deux paires,
part réelle moyenne 25 %, 38 %, 37 %). Défense prévue / réelle : flop 6 % / 6 %, turn 13 % / 16 %. B1 5 / 5, A1 28 / 28,
A2 sans écart (2 000 mains), A3 12 / 12, A4 16 / 16 et 8 / 8, contrôles de l'exploiteur 24 / 24 et 32 / 32.

## D49 — Toute saisie passe par le moteur de règles : relance minimum (audit, bug 1) · retenu · 2026-11-29

**Constat (audit de 64 mains).** Après une ouverture à 2,5 bb, une relance à 3 bb était acceptée (minimum légal : 4 bb).
Le moteur de règles la signalait déjà (`RAISE_BELOW_MIN`), mais la saisie ne le consultait pas : le montant tapé dans le
menu d'action était envoyé tel quel (seul le curseur respectait le minimum) et la dictée n'avait pas de minimum.

**Choix.** Un contrôle unique (`lib/actionGuard.ts`) par lequel passent toutes les saisies de la table cash (clic,
montant tapé, dictée) avant d'être enregistrées : il rejoue la main avec l'action (comme la page, `lib/liveHand.ts`) et
refuse une relance sous le minimum, une mise sous 1 bb, ou une relance alors que les enchères ne sont pas rouvertes ; le
message du moteur est affiché. Dans le menu, un montant tapé sous le minimum (et qui n'est pas un tapis) désactive le
bouton et affiche « Relance minimum : 4 bb (ou tapis à … bb) ». Un tapis reste toujours permis, même sous le minimum ;
il ne rouvre pas les enchères pour qui a déjà parlé (règle A, D2).

**Écartés.** Corriger d'office 3 en 4 bb (l'utilisateur ne voit pas que sa saisie a changé). Contrôler seulement dans le
menu (la dictée passait à côté). Réécrire les règles dans le menu (deux copies des règles qui finiraient par diverger).

**Limites.** La table du mode tournoi (`TournamentPanel`) a sa propre saisie, non concernée par l'audit : pas encore
reliée à ce contrôle.

**Tests.** `src/test/auditMinRaise.test.tsx` : 3 bb refusé, 4 bb accepté, tapis court à 3 bb légal (UTG ne peut plus que
payer 0,5 ou se coucher, le CO peut relancer à 4,5 au minimum, pas à 4), menu d'action. Avant : 3 échecs sur 4 ; après :
4 / 4 ; suite complète 665 / 665.

## D50 — Tapis plafonné au tapis réel du joueur, partout (audit, bug 2) · retenu · 2026-11-29

**Constat (audit).** UTG configuré à 30 bb part à tapis ; le conseiller affichait « Call 97,5 BB » et une équité requise
de 75,9 % au lieu de ~44,7 %. Deux causes : (1) à la saisie, un montant tapé ou dicté n'était pas plafonné au tapis du
joueur (la dictée prenait le même tapis, 100 bb, pour tous ; le bouton « Tapis », lui, plafonnait déjà) ; (2) dans la
page, « à payer », la mise la plus haute et les libellés de la table venaient des montants saisis bruts, alors que le
moteur de règles, lui, plafonnait déjà (le pot de 34 bb était juste, pas le call de 97,5).

**Choix.** (1) Le contrôle commun des saisies (D49) ramène une mise ou une relance au tapis du joueur, un call à ce qu'il
doit vraiment (jamais plus que son tapis), et compte un tapis plus court que la mise à payer comme un call à tapis (le
moteur refusait une « relance » sous la mise en cours) ; la correction est affichée. (2) Quand la main est saisie dès le
préflop, la page prend au moteur (`lib/heroStakes.ts`) : à payer, pot, mises de la street par siège et libellés, sans la
part d'une mise que personne ne peut payer (elle revient à son auteur : MP à 150 bb face à 80 et 30 ne met en jeu que
80). Le conseiller, l'Alpha Engine et les autres panneaux reçoivent ces montants (pot et « à payer » de `lib/siteView.ts`).

**Rake.** Le seuil de 27,5 / 61,5 = 44,7 % de l'audit est sans rake ; la page compte le rake de la table (5 % plafonné à
3 bb, le pot verra le flop) : 27,5 / (61,5 − 3) = 47,0 %. Les deux conventions sont affichées par le correctif du bug 3.

**Limites.** Main saisie à partir du flop (pot tapé à la main) : calcul inchangé. Un call enregistré trop gros avant ce
correctif est affiché au plus au total de la street du joueur (ex. 30 au lieu de 27,5). Table du mode tournoi : non reliée.

**Écartés.** Corriger seulement l'affichage (la main enregistrée resterait fausse pour la suite). Refuser un tapis tapé
trop gros (c'est l'intention du joueur : il est à tapis).

**Tests.** `src/test/auditAllInCap.test.ts` : tapis d'UTG ramené à 30 et call ramené à 27,5 ; à payer 27,5, pot 34,
44,7 % sans rake (même avec 100 enregistré) ; montants reçus par l'Alpha Engine ; UTG 80 / MP 150 / BTN 30 : libellés
80 / 80 / 30 et pot 191,5. Avant : 4 échecs sur 4 ; après : 4 / 4 ; suite complète 669 / 669.

**Corrigé à la validation dans la page (commit suivant).** (1) La part rendue d'une mise était calculée sur la main
rejouée par `liveHand`, qui couche d'office les joueurs sans action saisie : pendant la saisie (UTG ouvre à 2,5, rien
d'autre, cartes pas encore choisies), la table affichait « Relancer 1 » et un pot de 2,5. Elle est maintenant calculée
sur les seules actions saisies (moteur de règles, enchères ouvertes tant que quelqu'un doit parler). (2) La dictée prenait
encore le même tapis pour tous (« MP tapis » compté 100 au lieu de 150) : elle reçoit le tapis de chaque siège. Tests
ajoutés au même fichier (avant : 1 échec chacun ; après : 6 / 6 ; suite complète 675 / 675).

## D51 — Une seule fiche de la situation pour tous les panneaux (audit, bug 3) · retenu · 2026-11-29

**Constat (audit).** AA sur K♦7♣2♠, BB contre UTG qui mise 3,5 : la décision synthétique proposait « Check-raise à
10,5 BB » (équité 81,9 %, il en faut 29,5 % rake compté), le Cash HUD « 3-bet » avec l'explication préflop (« open-raise
unopened, 3-bet versus a raise »), la lecture moteur 88 % / 28,0 % (ancien calcul, sans rake) et l'Alpha Engine « mise
39 % du pot, MDF 72 % ». Causes : le HUD appelait toujours son moteur préflop, même au flop ; la lecture moteur gardait
son ancienne estimation ; l'Alpha Engine recevait le pot de la page, qui contient déjà la mise adverse (3,5 dans 9 au
lieu de 3,5 dans 5,5 : 64 % du pot, MDF 61 %), et donnait α comme équité pour payer.

**Choix.** La décision synthétique est calculée une fois par la page (`lib/verdict.ts`, sorti tel quel de
`DecisionVerdict.tsx`, aucun changement de calcul) et résumée dans une fiche commune (`lib/spotSummary.ts`) : action,
taille, source, première raison, équité de ta main, équité requise avec le rake de la décision et sans rake, pot avant
la mise et mise. Cette fiche alimente la décision synthétique, le Cash HUD (préflop et après : son action et sa taille,
plus jamais « 3-bet » ni d'explication préflop après le flop ; ses indicateurs préflop restent au préflop), la lecture
moteur (même équité, même seuil), l'Alpha Engine (pot avant la mise ; équité pour payer = mise / (pot + 2 × mise), et le
seuil de la décision avec le rake écrit à côté) et le calculateur d'EV (même équité par défaut). Chaque seuil affiché
écrit sa convention : « 29,5 % (rake 5 %, max 3 bb compté) · 28,0 % sans rake ».

**Écartés.** Faire calculer au HUD son propre conseil postflop (un troisième avis). Supprimer le HUD après le flop (il
garde la position, la profondeur et le nombre de joueurs). Aligner tout le monde sur le seuil sans rake (le conseiller et
le solveur comptent le rake de la table : c'est le vrai prix).

**Limites.** L'Alpha Engine reste un outil de calcul libre : si tu changes son pot ou sa mise, la ligne de la décision
synthétique disparaît (elle ne vaut que pour la situation de la table). Au préflop, l'équité affichée hors nœud vide reste
celle du moteur de base (le solveur préflop ne donne pas d'équité).

**Tests.** `src/test/auditPanels.test.tsx` : la fiche reprend l'action, la taille, l'équité et le seuil du conseiller ;
HUD au flop sans « 3-bet » ni texte préflop ; décision, lecture moteur et Alpha Engine avec les mêmes chiffres et la
convention de rake ; HUD préflop aligné sur le solveur. Avant : 3 échecs sur 4 ; après : 4 / 4 ; suite complète 673 / 673. Contrôle du banc après D50 (page = arbitre, 200 donnes) : 7 499 / 7 500, le seul écart (relance minimum de la river non plafonnée au tapis dans `siteView.minRaiseTo`) existait avant ces correctifs.

## D52 — Chaque décision dit quel moteur l'a produite, et pourquoi pas le solveur (turn/river, S1) · retenu · 2026-11-30

**Constat (bilan du 30 nov., site en direct).** Sur 219 décisions turn/river, une seule venait du solveur CFR
tête-à-tête ; rien n'indiquait pourquoi les autres venaient du conseiller à règles.

**Choix.** L'étiquette du moteur (« Solveur CFR », « Bibliothèque préflop », « Conseiller à règles », « Moteur de base »,
« Approximation ») est posée par la branche de `lib/verdict.ts` qui calcule la décision. Hors solveur CFR, un code précis
(`lib/decisionSource.ts`) vient de l'endroit où le solveur s'arrête : le contexte de la page (`postflopContext.ts` :
multiway, comptes de joueurs divergents, pas d'adversaire, autre joueur actif, tapis ou pot nul, attente de ta vraie
range), le calcul (`solve.ts` : ligne hors arbre, pas ton tour, range vide, main hors jeu ; transmis par le calcul en
arrière-plan), ou l'état du calcul (en cours, erreur, garde-fou). La décision affiche une ligne « Moteur : … » : pour le
solveur, l'arbre de mises, les itérations, l'exploitabilité (% du pot), le temps et « premier résultat » s'il est
partiel ; sinon « conseil indicatif » et la raison. Un journal (`lib/decisionLog.ts`, dans ce navigateur, export JSON
depuis « Détails du calcul ») garde pour chaque décision son dernier état et l'historique de ce qui a été affiché avant.

**Ce que S1 montre déjà (une main, site local, Mac saturé par la simulation).** À la river, la décision reste 8,6 s au
conseiller à règles (`ATTENTE_VRAIE_RANGE`, puis `CALCUL_EN_COURS` 0,6 s) avant le solveur (100 itérations, 0,29 % du
pot, 0,1 s). Hypothèse à mesurer en S2 : une lecture faite dans ces premières secondes voit le conseiller.

**Écartés.** Déduire l'étiquette du texte affiché (fragile, et pas le chemin réel). Un texte libre pour la raison (pas
mesurable). Ne garder que l'état final dans le journal (il cacherait ce qui était affiché au moment de la lecture).

**Tests.** `engineLabel.test.ts` : chaque chemin de la décision forcé (12 cas), chaque code du calcul (4) et du contexte
(7), la règle de la raison retenue (5). `engineDisplay.test.tsx` : affichage et journal. `engineCorpus.test.ts` : 323
décisions rejouées par les fonctions de la page (préflop 105, flop 95, turn 67, river 56), 100 % étiquetées, aucune
décision hors solveur sans code ; le solveur y est préparé pour de vrai mais limité à 1 itération (étiquettes seulement).
Avant : 25 échecs sur 27 (tests écrits avant le code) ; après : 33 / 33. Suite complète 707 / 708 : l'échec restant
(`endgame.test.ts`, petite turn, délai de 5 s dépassé à 6,4 s) vient de la charge du Mac pendant la simulation ; le moteur
de calcul qu'il teste n'a pas été modifié, à relancer machine libre.

## D53 — Taux de déclenchement du solveur tête-à-tête, mesuré (S2, aucune correction) · mesure · 2026-11-30

**Corpus** (`tests-solveur/s2/corpus.ts`, rapport `tests-solveur/rapports/20261130-…-s2-declenchement-fusion.md`). 1 204
spots tête-à-tête retenus (520 turn, 684 river ; 10 graines) : lignes préflop de la bibliothèque cash 100 bb tirées selon
leur fréquence (60 lignes : ouvertures payées, 3-bets, 4-bets, limps), ta main tirée dans ta range de la ligne, flops
secs, mouillés, appariés, monochromes à parts égales, mises de 33, 50, 75, 100 % et tapis, toi en position ou non. Chaque
spot passe par les fonctions de la page (siteView, ta vraie range rejouée, postflopContext) puis par la préparation du
solveur (arbre, ranges, nœud où tu joues). 19 spots générés sans décision possible (les deux joueurs déjà à tapis) sont
exclus : artefact du générateur.

**Résultat.** Le solveur part sur **95,2 %** des spots (turn 94,6 %, river 95,6 %). Une seule cause pour les 4,8 %
restants : `AUTRES_JOUEURS_ACTIFS` (58 spots), toujours quand l'adversaire n'a jamais misé ni relancé de la main ; la page
le cherche alors parmi « le premier joueur qui a agi » sans écarter ceux qui se sont couchés par une action, prend par
exemple UTG couché, et croit qu'un autre joueur agit (en position quand personne n'a misé : 77 % seulement). Textures :
94,4 à 96,3 % ; face à une mise : 100 %.

**Le temps, cause principale probable du 1 sur 219 en direct.** Avant de partir, le solveur attend ta vraie range
(tes décisions passées rejouées) : p50 7,3 s, p90 16,5 s, p99 26,6 s à la turn ; p50 10,6 s, p90 22,0 s, p99 31,9 s à
la river (Mac chargé : majoré). Pendant ce temps la page affiche le conseiller à règles ; s'y ajoute le calcul du
solveur (river 3 s au plus, turn premier résultat jusqu'à 15 s). Une décision lue dans les premières secondes voit
donc presque toujours le conseiller.

**Non mesuré ici.** La part tête-à-tête / multiway de tes vraies mains à la turn et à la river (il faut tes mains :
pas d'export de l'historique dans le site). Les temps machine libre et sur téléphone (S4). La qualité des solutions
(S5). Dans ce corpus, ta main n'est dans ta vraie range que dans 33 % des spots, parce que les actions postflop y sont
tirées au hasard au lieu de suivre le conseil (la page approche alors ta range) : en jeu réel, bien plus souvent.

## D54 — Le solveur ne attend plus ta vraie range (S3a) · retenu · 2026-11-30

**Constat (S2).** Avant de partir, le solveur attendait le calcul de ta vraie range : médiane 7 à 11 s, jusqu'à 32 s
sur Mac chargé ; la page affichait le conseiller à règles pendant tout ce temps.

**Choix.** Deux calculs du solveur : un premier, lancé tout de suite avec ta range des règles de ligne, et le principal,
avec ta vraie range dès qu'elle est prête (`lib/endgamePick.ts`, `pages/Index.tsx`). Tant que le principal n'a pas de
résultat, la décision lit le premier, étiquetée « Approximation » avec l'écart écrit (« premier calcul avec ta range des
règles de ligne… ») et le code `ATTENTE_VRAIE_RANGE` puis `CALCUL_EN_COURS` ; jamais présentée comme la solution. Le
premier calcul est gardé tant que le principal n'a rien, et arrêté s'il n'a lui-même rien quand le principal démarre
(pas deux calculs lourds en même temps).

**Mesuré dans la page (site local, Mac libre).** River : solveur approché à 0,8 s, solveur avec ta vraie range à 3,7 s
(avant : conseiller jusqu'à la fin du calcul de ta vraie range). Turn : ta vraie range prête à 1,8 s, avant le premier
calcul ; c'est alors le temps du solveur lui-même qui domine (premier résultat à 17,8 s, réglé à 15 s) : traité en S4.

**Écartés.** Ne plus utiliser ta vraie range (on perdrait D47). Afficher le premier calcul comme la solution (faux).
Faire tourner les deux calculs jusqu'au bout (deux fois plus de calcul à la turn).

**Tests.** `src/test/earlySolve.test.ts` (4) : premier résultat → Approximation avec l'écart ; résultat principal →
Solveur CFR ; principal en cours → le premier reste ; aucun résultat → conseiller avec la raison. Avant : 2 échecs sur
4 ; après : 4 / 4 ; suite complète 712 / 712.

## D55 — L'adversaire du solveur n'est jamais un joueur couché (S3b) · retenu · 2026-11-30

**Constat (S2, D53).** 4,8 % des spots tête-à-tête ne déclenchaient pas le solveur (`AUTRES_JOUEURS_ACTIFS`), tous
quand l'adversaire n'avait jamais misé ni relancé : la page le cherchait parmi « le premier joueur qui a agi » sans écarter
ceux qui s'étaient couchés par une action, prenait par exemple UTG couché au préflop, et voyait l'adversaire réel agir
comme « un autre joueur ».

**Choix.** `postflopContext.ts` écarte les joueurs couchés (action « fold » ou bouton « Couché ») de toute la recherche
de l'adversaire : adversaire de la fiche joueur, dernier à avoir misé, premier encore en jeu.

**Tests.** `src/test/villainSeat.test.ts` : BB qui paie puis checke (river et turn), relanceur préflop qui se couche
ensuite. Avant : 3 échecs sur 3 ; après : 3 / 3. Corpus S2 rejoué : voir D56.

## D56 — S3 validé sur le corpus S2 rejoué : le solveur part sur 100 % des spots tête-à-tête · mesure · 2026-11-30

**Mêmes spots que S2** (mêmes graines ; rapport `20261130-1102-s2-declenchement-fusion.md`). Turn : 492 / 520 avant, **520 / 520** après.
River : 492 / 517 avant (11 spots sans décision exclus, artefact du générateur), **517 / 517** après. Aucune cause de
non-déclenchement restante sur ce corpus.

**Départ immédiat (S3a).** Le premier calcul (ta range des règles de ligne, étiqueté « Approximation ») est prêt à partir
après le contexte et la préparation : turn p50 1,9 s, p90 4,3 s, p99 7,3 s ; river p50 60 ms, p90 124 ms, p99 252 ms —
au lieu d'attendre ta vraie range (même rejeu : turn p50 12,4 s, p90 29,2 s ; river p50 20,2 s, p90 40,2 s ; temps
majorés : 16 processus sur 10 cœurs). Le calcul du solveur lui-même vient ensuite (S4).

**Conditions.** Les 8 processus river ont démarré avant le correctif S6b (qui ne concerne que les pots à 3 joueurs ou
plus) ; les tranches turn après, mais ce chemin n'est pas emprunté en tête-à-tête. Le corpus ne couvre que le
tête-à-tête ; la part du multiway dans tes vraies mains reste à mesurer (il faut tes mains).

## D57 — Banc A2 : pot affiché hors mise rendue, comme la page depuis D50 · retenu · 2026-11-30

**Constat (contrôle de non-régression de S3).** A2 (20 000 mains, page comparée à un arbitre indépendant) signalait
6 887 écarts « pot affiché sur la table », tous du même type : l'arbitre comptait dans le pot affiché la part d'une mise
que personne ne peut payer (ex. relance à 9 face à un tapis plus court : 24 au lieu de 23). Depuis D50 (audit, bug 2),
la page la rend à son auteur une fois les enchères fermées, comme le demandait l'audit (UTG 80 / MP 150 / BTN 30 :
pot 191,5). Pas une régression de S3 : deux conventions différentes depuis D50, que le banc n'avait pas encore revues.

**Choix.** L'arbitre (`tests-solveur/a2/fuzz.ts`) applique la même règle, à partir de ses propres pots (`refund`) : enchères
de la street fermées, la part rendue n'est plus dans le pot affiché ; tant qu'on peut encore la payer, elle y est.
C'est un changement de convention de l'arbitre, annoncé ici, pas un seuil assoupli.

**Mesure.** Partie A sur le code de S3 : A2 20 000 mains, écarts moteur 0, abattage 0, page 0 (6 887 avant
l'alignement), conseil 0 ; 5 250 écarts de convention connus (même famille qu'avant, ~566 pour 2 000 mains) ; A1 28 / 28,
A3 12 / 12, A4 16 / 16 et 8 / 8, B1 5 / 5. Suite complète 715 / 715.

## D58 — Temps du solveur mesuré (ordinateur, téléphone émulé), premier résultat à 5 s, résultat non convergé marqué (S4) · retenu · 2026-11-30

**Mesures** (`tests-solveur/s4/mesure.ts`, entrées exactes de la page sur des spots du corpus S2, un spot à la fois
comme sur le site, limites du site ; rapports `…-s4-ordinateur-8-ouvriers` et `…-s4-telephone-emule-…`).

| Réglage | Rue | Spots | p50 | p90 | p99 | Précision visée (0,3 % du pot) atteinte | Exploitabilité p50 / max |
|---|---|---|---|---|---|---|---|
| Ordinateur, 8 ouvriers | Turn | 70 | 8,4 s | 16,0 s | 29,2 s | 100 % | 0,24 / 0,30 % |
| Ordinateur | River | 158 | < 0,1 s | 0,1 s | 0,3 s | 100 % | 0,20 / 0,30 % |
| Téléphone émulé (2 ouvriers, cœurs lents du Mac) | Turn | 30 | 30,8 s | 31,8 s | 32,3 s | 43 % | 0,69 / 6,4 % |
| Téléphone émulé | River | 60 | 0,3 s | 0,8 s | 1,2 s | 100 % | 0,18 / 0,30 % |

« Téléphone émulé » : processus limité aux cœurs d'efficacité du Mac (`taskpolicy -c background`) avec 2 ouvriers ;
pas un vrai téléphone ni un bridage mesuré, ordre de grandeur seulement. Budget par rue : river 3 s (largement tenu
partout), turn 30 s (tenu sur ordinateur ; sur téléphone, plus de la moitié des spots s'arrêtent à la limite sans
atteindre la précision visée).

**Choix.** (1) Un résultat qui n'atteint pas la précision visée n'est jamais présenté comme final : la ligne du moteur
écrit « non convergé : précision X % du pot (visée 0,3 %), conseil indicatif » (`verdict.ts` : `converged`,
`indicative`). (2) Seuil changé, annoncé : à la turn, le premier résultat est affiché à **5 s** au lieu de 15 s
(`ENDGAME_LIMITS.Turn.firstResultMs`), avec sa précision et la mention « premier résultat, calcul en cours » ; le test
de D41 qui fixait 15 s est mis à jour. Raison : avec 15 s, la page montrait le conseiller à règles jusqu'à 17 s sur
ordinateur dès que la précision n'était pas atteinte ; les courbes donnent ~1 % du pot à 100 itérations (atteintes en
quelques secondes sur ordinateur). Les deux mesures ci-dessus ont été faites avec l'ancien seuil.

**Proposé, pas déployé.** Garder en mémoire (navigateur, entre les sessions) les spots déjà résolus ; précalcul hors
ligne seulement pour une poignée de spots très fréquents (le nombre de boards × lignes rend un précalcul général
irréaliste). Le calcul se fait déjà hors du fil principal (Web Workers, D41).

**Tests.** `src/test/convergence.test.tsx` (3) : convergé → final ; fini sans précision → « non convergé », indicatif ;
premier résultat → partiel. Avant : 3 échecs sur 3 ; après : 3 / 3. `endgameParallel.test.ts` : nouveau seuil.

## D59 — Qualité du solveur de fin de main, mesurée (S5) · mesure · 2026-11-30

**Jeux à solution connue** (banc B1, rapport 2026-11-30-1205) : 5 / 5 convergent. Kuhn joué par le solveur de fin de
main du site (DCFR) et deux rivers polarisées : exploitabilité exacte qui baisse et égale à celle que mesure le site ;
Kuhn et Leduc par le CFR générique du site (CFR+) : valeur de Kuhn −0,0556 retrouvée. Leduc n'est pas jouable par le
solveur de fin de main (fait pour le hold'em), seulement par le CFR générique : limite écrite.

**Sur les spots réalistes du corpus S2** (rapport `…-s4-ordinateur-8-ouvriers`, 228 spots, entrées exactes de la page) :
exploitabilité mesurée par le solveur — turn p50 0,24, p90 0,29, p99 0,30, max 0,30 % du pot ; river p50 0,20, p90
0,28, p99 0,30, max 0,30. **Recalcul indépendant** de la meilleure réponse (`tests-solveur/oracle/hu.ts`, code séparé,
même arbre, mêmes stratégies) sur 118 spots (110 river, 8 turn) : aucun écart à 0,001 point de % du pot près.
**Convergence** (p50) : turn 2,82 % à 50 itérations, 1,07 % à 100, 0,34 % à 200, 0,08 % à 400 ; river 0,46 % à 50,
0,12 % à 100, 0,02 % à 400, 0,00 % à 1 500. **Cohérence** : fréquences de ta main qui somment à 1 et EV finies, 228 / 228.

**Ce que le solveur apporte** : sur les mêmes spots, l'action du conseiller à règles perd en moyenne **2,17 ± 0,95 bb**
(9,4 ± 3,9 % du pot) par rapport à la meilleure action de la solution (turn 1,26 ± 0,63 bb ; river 2,58 ± 1,34 bb) ; il
choisit la meilleure action dans 56,6 % des cas. Sur téléphone émulé (solutions moins convergées à la turn) : turn
1,09 ± 0,72 bb.

**Limites.** Une faible exploitabilité dans un arbre de mises limité ne prouve pas que chaque fréquence est le GTO du jeu
complet. La perte du conseiller est mesurée dans l'arbre et avec les ranges du solveur : un écart à cette solution, pas
une perte contre un adversaire réel. Une erreur de range de la page se répercute dans la solution.

## D60 — Multiway : du multiway au tête-à-tête quand il ne reste que deux joueurs ; ce qui est réaliste au-delà (S6) · retenu · 2026-11-30

**(a) Étiquetage.** Depuis S1 (D52), toute décision multiway sans solution est « Conseiller à règles · conseil
indicatif » avec le code `MULTIWAY` ; le solveur multiway exact (river à 3 joueurs, D29) et la turn « turn seule »
(D30-D32) sont étiquetés « Solveur CFR (multiway, N joueurs, sans garantie d'équilibre) ». Aucune mention d'un jeu
« quasi parfait » en multiway.

**(b) Retour au tête-à-tête (codé).** Quand la main rejouée (couchés compris, bouton « Couché » de la table aussi) n'a
plus que deux joueurs, le solveur tête-à-tête part avec les ranges de la ligne de chacun, même si le compte de la page
voyait plus d'adversaires (`postflopContext.ts`) ; avant, la page restait sur le conseiller (`COMPTE_JOUEURS_DIVERGE`).
Tests : `src/test/multiwayToHeadsUp.test.ts` (avant 1 échec sur 2, après 2 / 2) ; le test S1 de ce cas décrit le
nouveau comportement.

**(c) Arbre à 3 joueurs calculé hors ligne : chiffré, pas construit.** Mesures déjà faites (D30) : le jeu exact turn +
river à 3 joueurs ne tient pas dans un navigateur (1,6 à 5 Go, 80 à 260 s par itération complète) ; hors ligne, une
seule turn à 1-2 tailles demanderait des heures par spot, pour une poignée de spots seulement (boards × lignes × ranges).
Évaluation possible seulement par parties simulées avec intervalles de confiance (banc B5), jamais par une preuve
d'optimalité : il n'existe pas d'équilibre garanti ni de mesure d'exploitabilité utilisable à 3 joueurs et plus.
Couverture attendue : à mesurer sur tes vraies mains (journal des décisions, D52) — l'export « À calculer » du 30 nov.
donne 4 mains multiway à la turn ou à la river pour 28 mains arrivées au flop.

**(d) Biais du conseiller multiway.** Le tirage des mains adverses était déjà corrigé (D38 : équité multiway sans biais,
banc A4 16 / 16 et 8 / 8). La confusion « haut de range » / « nuts » est corrigée dans le texte : D61.

## D61 — « Haut de ta range » n'est pas « les nuts » (S6d) · retenu · 2026-11-30

**Constat.** Le conseiller classe « nuts » toute main du haut de ta range (93e centile et plus, main forte) et
expliquait « Tu as les nuts » — faux en particulier en multiway, où le haut de ta range est souvent battu.

**Choix.** Le texte ne dit « Tu as les nuts » que si aucune autre main de deux cartes ne bat la tienne sur ce board
(`isBoardNuts`, `postflopAdvisor.ts`) ; sinon « Ta main est dans le haut de ta range (Xe centile), sans être les nuts ».
La stratégie (rôle de la main, actions) n'est pas changée : la changer demanderait une mesure au banc multiway (B5).

**Tests.** `src/test/nutsWording.test.ts` (4) : quinte flush royale, brelan max battu par une couleur possible, couleur
max sans quinte flush possible, brelan max sur board sec. Avant (fonction vide) : 3 échecs sur 4 ; après : 4 / 4.

## D62 — Pas de défense minimale face à une relance à tapis par-dessus ta mise · retenu · 2026-11-30

**Constat (tes mains du 30 nov.).** K♦9♠ en BB, board K♠8♥2♠3♦Q♣ : tu mises 19,5 à la river, UTG relance à tapis
(il avait K♥Q♥). Pendant le calcul de ta vraie range, la défense minimale (D46), avec la range des règles de ligne,
disait CALL (« défendre 69 % ; ta main au 75e centile ») alors que K9 avait 0 % contre les 20 % les plus forts de sa
range ; le solveur disait FOLD (100 % avec ta vraie range, 71 % avec la range des règles de ligne), mais le garde-fou
D46 transformait ce FOLD en CALL. Cause de fond : la défense minimale suppose un adversaire qui bluffe à la fréquence
d'équilibre (réglée contre l'exploiteur du banc) ; une relance à tapis par-dessus ta mise, en jeu réel, est presque
toujours une main forte.

**Choix (option retenue par Remi : « pas sur les relances »).** Quand tu as misé ou relancé sur la street et que
l'adversaire relance à tapis, la défense minimale ne s'applique pas : tu paies seulement si ta main reste rentable
contre les 20 % les plus forts de sa range de départ (D48). Le garde-fou du solveur et le rejeu de ta vraie range
suivent la même règle (ils lisent `defense.call`). Face à un tapis qui n'est pas une relance sur ta mise (tu checkes,
il fait tapis), rien ne change.

**Tests.** `src/test/raiseJamDefense.test.ts` : ta main K9 → FOLD avec la raison écrite ; même ligne avec un brelan →
CALL ; tu checkes et il fait tapis → défense minimale inchangée. Avant : 1 échec sur 3 (K9 : CALL) ; après : 3 / 3.

**Banc** (rapport 2026-11-30-1256, graine 20261125, simulation de nuit en pause). Exploiteur B3 contre le site, 400
donnes : **+360,7 ± 118,1** bb/100 (avant D62, D48 : +353,2 ± 110,6) — l'exploiteur, qui peut relancer à tapis avec
n'importe quoi par-dessus les mises du site, ne gagne pas plus : écart dans la marge. B4 (1 000 donnes, places échangées,
corrigé de la chance) : contre la version d'avant (bb40506) **−6,0 ± 17,8** ; contre le profil « serré » **+32,8 ± 56,2** :
pas de différence démontrée (la situation est rare dans ces parties). Contrôles : B1 5 / 5, A1 28 / 28, A2 2 000 mains
sans écart moteur, page ni conseil, A3 12 / 12, A4 16 / 16 et 8 / 8, exploiteur 24 / 24 et 32 / 32.

**Lecture.** Pas de coût mesurable contre l'exploiteur ; pas de gain mesurable au banc non plus (trop peu de relances à
tapis sur la mise du site pour le mesurer) ; le cas réel est corrigé. Limite : le profil « serré » est une caricature ;
un adversaire réel qui relancerait à tapis en bluff plus souvent qu'à l'équilibre te ferait coucher trop souvent ici.

## D63 — Face à un tapis sans mise de ta part, test des mains fortes à 30 % · retenu · 2026-12-01

**Constat (analyse B3 du 1er déc., rapport 2026-12-01-0812-analyse-b3).** Face aux tapis du flop et de la turn, le site
se couche 9 fois sur 10 ; ses couchés face à un tapis de turn coûtent 522 bb/100 (part réelle moyenne 58 %, prix 47 %).
Les 3 « brelans » couchés, rejoués un par un, ne sont pas des bugs : JJ sur 8♠9♠T♦J♠ (relance à tapis sur la mise du
site, 22 % contre le haut de sa range, où sont les quintes), A♦J♥ sur 4♦4♠4♣ et A♥J♦ sur 4♥T♣T♥T♠ (brelan au board).

**Mesure avant de corriger** (`tests-solveur/b3/mesureTapis.ts`, 309 tapis, 279 couchés). Gain contre la vraie main de
l'exploiteur, et risque = les mêmes calls contre un joueur qui ne pousserait que ses 20 % les plus forts (bb/100) :
A, suivre l'équité affichée par la page (marge 0 / 3 / 5 points) : +168 / +168 / +160, risque −294 / −214 / −182, et
perte au flop même contre l'exploiteur ; B, test des mains fortes élargi à 30 / 40 / 50 % : 9 / 24 / 36 mains payées en
plus, +56 / +101 / +108, risque −17 / −87 / −146 ; C (A marge 3 et 50 %) : +114, risque −127.

**Choix (Remi : « 30 % sans ta mise »).** Face à un tapis, on paie aussi si l'équité exacte contre les 30 % les plus forts
de sa range de départ (20 % avant) est au moins le prix du call. Face à une relance à tapis par-dessus ta mise (D62), le
test reste à 20 % (`STRONG_SHARE_RERAISE`) : avec 30 % partout, ta main K♦9♠ du 30 nov. repassait en CALL (28 % contre
ses 30 % les plus forts, prix 23 %), et le rejeu des 9 mains en plus a montré que la plupart étaient des relances à
tapis sur la mise du site. Le texte de la défense donne la part utilisée. Fichiers : `engines/allInDefense.ts`.

**Écartés.** A (le modèle de range prêtée exploité avant D46 ; risque élevé). B à 40 ou 50 % (risque nettement plus
élevé pour un gain incertain). 30 % partout (défait D62 sur le cas réel).

**Tests.** `src/test/shoveDefense30.test.ts` : A♠J♣ sur A♦4♣T♠ et K♥Q♠ sur 7♠3♠K♣6♥ après ton check → CALL ; K♥Q♠ face à
une relance à tapis sur ta mise → FOLD (20 %) ; brelan au board et petite paire → FOLD. Avant : 3 échecs sur 6 ; après :
6 / 6. `raiseJamDefense.test.ts` (K♦9♠ → FOLD) passe. Suite complète : 735 / 735.

**Limites.** Le gain attendu est petit (environ +5 à +20 bb/100 contre l'exploiteur une fois les relances sur ta mise
exclues), sous la marge du banc B3 (±90) : le banc pourra vérifier que rien ne se dégrade, pas démontrer le gain.
L'exploiteur s'adaptera à la règle ; les chiffres viennent de ses parties actuelles.

## D64 — Mains limites des ouvertures cash · retenu · 2026-12-01

**Origine.** Webinaire Kill Tilt sur les ranges préflop (déc. 2026) : partir de la range théorique, repérer le bas de
range qu'on peut retirer et le haut des mains couchées qu'on peut ajouter, puis s'adapter aux blindes. Le site affichait
déjà les fréquences mixtes du solveur, mais pas ces mains, souvent jouées à 100 % ou 0 % et pourtant presque neutres.

**Mesure (phase 0).** GTOpen calcule l'EV de chaque action pour chaque main (`diagnostic_action_evs`, exemple
`preflop_action_evs`) à partir d'une sauvegarde, sans recalculer. Les 6 tables cash du site ont leur sauvegarde exacte
(0 écart de fréquence sur 169 mains) ; 1,5 s par spot. Mains à moins de 0,02 bb d'écart entre la meilleure action jouée et
se coucher, par position : 2 à 7 de chaque côté à 20–30 bb, 7 à 28 à 50–150 bb (0,05 bb : jusqu'à 57, trop large).

**Choix (Remi : seuil 0,02 bb, ouvertures d'abord).** `public/solver/limites-cash.json` (nouveau fichier, produit par
`scripts/limites_gtopen.py` ; la bibliothèque n'est pas modifiée) : pour les 5 spots d'ouverture (tout le monde couché
avant) de chaque table cash, l'écart d'EV des mains limites, et l'empreinte de la table d'origine. Côté lu dans la
bibliothèque : main ouverte au moins la moitié du temps → « bas de ta range d'ouverture », sinon « haut de tes mains
couchées ». Une phrase sous le conseil préflop et dans la décision synthétique dit comment s'adapter (blindes faibles ou
trop serrées : garder ou ajouter ; blindes agressives : retirer). **L'action conseillée ne change pas.** Fichiers :
`lib/borderline.ts`, `engines/solverSpots.ts` (`loadSolverLimits`), `components/SolverAdviceBox.tsx`,
`components/DecisionVerdict.tsx`.

**Écartés.** Mains mixtes seulement (4 à 13 par position, déjà affichées). Seuil 0,05 bb (trop de mains). Modifier
l'action selon le profil des blindes : étape séparée, à mesurer au banc.

**Tests.** `src/test/borderline.test.tsx` : le fichier correspond aux tables (empreinte sha256, spots, mains, écart sous
le seuil) ; A4s UTG 100 bb → bas de range, 22 → haut des folds, AA, 72o, spot non couvert → rien ; texte ; affichage dans la
décision synthétique ; remontée par le conseil préflop ; même verdict avec ou sans la phrase pour les 30 × 169 mains.
Avant : module absent ; après : 7 / 7. Suite complète 742 / 742. Aperçu local : A♠4♠ et 2♠2♥ UTG, phrase affichée, aucune
erreur de console.

**Limites.** Les EV dépendent du modèle d'après-flop de GTOpen : un écart de 0,02 bb est sous sa précision, d'où
« presque neutre ». Si une table est recalculée, le test d'empreinte échoue : il faut régénérer le fichier. Spots
couverts : ouvertures seulement (pas encore face à une ouverture ou à un 3-bet).

## D65 — Tapis corrigé sur la table, joueurs absents · retenu · 2026-12-01

**Demande (Remi).** À une table déjà ouverte, les tapis ne sont pas tous à 100 bb ; et un joueur peut être assis mais
absent (il ne reçoit pas de cartes).

**1. Tapis.** Le panneau « Tapis des joueurs » existait, replié sous la table. Ajout d'un mode « Tapis » dans la barre de
la table (seulement quand la table suit les tapis) : tu touches un siège, tu tapes ce qui reste devant lui, comme sur la
table de jeu ; son tapis de départ devient ce restant plus ce qu'il a déjà misé dans la main (`lib/tableStacks.ts`,
`setSeatRemaining`). Écarté : saisir le tapis de départ (ce n'est pas ce que tu vois à l'écran en cours de main).

**2. Absents.** Mode « Absent » : un siège touché devient absent, et le reste de main en main jusqu'au prochain toucher
(gardé dans le navigateur, effacé en changeant de table ou de nombre de sièges). Un absent ne paie pas de blinde, ne
parle jamais et compte comme couché ; le bouton et les blindes le sautent (bouton sur le premier présent à partir du
siège du bouton) ; avec deux présents, règles du tête-à-tête. Les positions se comptent entre les présents, avec les
noms d'une table de cette taille (5 présents = comme le choix « 5-max ») : la bibliothèque préflop les lit comme
aujourd'hui pour une table à 5. Tu ne peux pas te mettre absent, et il faut au moins deux présents. Les mains
enregistrées gardent leurs absents. Fichiers : `components/PokerTable.tsx` (`tableLayout`, `seatLabel`),
`core/handState.ts` (entrée `absent`), `lib/liveHand.ts`, `lib/siteView.ts`, `lib/tableSeat.ts`, `lib/voiceInput.ts`,
`lib/handHistory.ts`, `pages/Index.tsx`. Écartés : marquer l'absent « Couché » à chaque main (faux quand il serait en
blinde) ; règle du « bouton mort » des casinos (les salles en ligne déplacent le bouton sur un joueur présent).

**Tests.** `tableStackEdit.test.tsx` (4) et `absentSeats.test.ts` (7), écrits avant le code et vus en échec : saisie et
conversion du tapis, positions sans l'absent, blindes déplacées, absent qui ne peut pas agir, tête-à-tête, bouton qui
saute les absents, pot et à payer de la page ; sans absent, état de la main identique. `absentSeatsTable.test.tsx` (2),
écrit après le code : bouton « Absent » et siège marqué ABSENT. Suite complète : 753 / 753 avant ce dernier fichier ; ensuite, les tests
lourds du solveur (endgame, multiway) dépassent leur temps quand toute la suite tourne d'un bloc, et passent tous lancés
seuls, avec ou sans ces changements (problème de charge déjà connu). Aperçu local : siège 2 absent →
siège 3 petite blinde, toi grosse blinde, pot 1,5 ; tapis du CO corrigé à 87,5 ; aucune erreur de console.

**Limites.** La table du mode tournoi n'a pas les absents. Un absent déclaré en cours de main change les positions de la
main en cours.

---

## D66 — Bibliothèque de flops (BTN contre BB, CO contre BB, SB contre BB) · provisoire · 2026-12-03

**Demande (Remi).** Avoir au flop la stratégie d'un solveur pour les pots à deux joueurs les plus fréquents, sans
calcul pendant la main.

**1. Calcul (hors site).** GTOpen, sur le Mac, deux calculs en même temps (`scripts/flops_gtopen.py`). Les 22 100 flops
se ramènent à 1 755 en échangeant les couleurs ; chacun est calculé jusqu'à 1 % du pot. Ranges de départ : celles de
la bibliothèque préflop du site (`public/solver/cash100.json`, non modifiée). 100 bb (97,5 bb derrière), rake 5 %
plafonné à 3 bb. Arbre : BTN ou CO contre BB (pot 5,5 bb) : la BB checke, le relanceur mise 33 ou 75 % ; SB contre BB
(pot 5 bb) : la SB peut miser 33 ou 75 %, la BB aussi après un check ; relances à 60 % ; turn et river : mise 75 %,
relance 60 %. Seule la stratégie du flop est gardée (pas de turn ni de river, pas d'EV).
Résultats : BTN contre BB complet (pire flop 1,06 % du pot, 62 h de calcul) ; CO contre BB complet (médiane 0,90 %,
pire 1,00 %, 43 h) ; SB contre BB lancé le 03/12 à 22 h 32.
Écartés : des ranges d'adversaires réels (le suivi des joueurs voit trop peu de mains, et chaque range demande tout le
calcul) ; garder la turn et la river (taille multipliée).

**2. Seuil annoncé.** SB contre BB : arbre presque deux fois plus gros (2,0 millions de nœuds contre 1,1), donc 15 min au
plus par flop au lieu de 7 ; précision visée inchangée (1 % du pot).

**3. Format du site (phase 2).** `src/engines/flopLibrary.ts` : `canonFlop` (flop calculé + échange de couleurs),
`encodeFlop` (format compact), `flopStrategy` (stratégie d'une main à une décision du flop), `loadFlop` (un fichier
par flop, chargé seulement quand la main en a besoin). Conversion : `scripts/flops-compact.ts`. Fréquences au
millième ; la dernière action est le reste. Les mains jumelles (même main à un échange près des couleurs absentes du
board, ex. A♥8♦ et A♠8♦ sur A♣2♣2♦) reçoivent la moyenne de leurs stratégies : le solveur les laisse différer, jusqu'à
50 points sur des décisions très rares (face à un tapis), et la réponse ne doit pas dépendre de la couleur.
Écartés : stocker au centième (écart jusqu'à 1 point) ; recoloriser au moment de lire sans fichier canonique (deux
échanges de couleurs à faire sur le site au lieu d'un).

**Tests.** `flopLibrary.test.ts` (11), écrits avant le code et vus en échec : 22 100 flops → 1 755 (4, 12 ou 24 flops
chacun), clé indépendante de l'ordre et des couleurs, échange de couleurs correct, aller-retour au format compact à
0,1 point, flop recoloré = même stratégie, mains jumelles moyennées, main ou ligne absente → rien, mauvais flop refusé, fichier relu compressé ou en clair.
Conversion vérifiée sur tous les fichiers : BTN contre BB 16,4 millions de stratégies relues, CO contre BB 11,4
millions, aucune introuvable, plus grand écart 0,2 point (arrondis des fichiers bruts au millième).

**4. Fichiers compressés (choix de Remi).** `public/flops/<spot>/<flop>.json.gz` : 18 Mo pour BTN contre BB et 13 Mo
pour CO contre BB, au lieu de 65 et 46 Mo en clair ; environ 10 Ko chargés par main. `parseFlopBytes` décompresse dans
le navigateur, ou lit le fichier en clair quand l'hébergeur l'a déjà décompressé en route (c'est le cas du serveur de
développement, qui l'envoie avec « Content-Encoding: gzip »). Écartés : les fichiers en clair (dépôt GitHub trois fois
plus lourd, pour toujours) ; un hébergement hors du dépôt (compte et mise en ligne à créer).
Vérifié dans le navigateur local : K♥7♣2♦ chargé en 16 ms, A♠A♦ au BTN : 33 % 45 %, 75 % 55 % ; spot absent → rien,
sans erreur de console ; construction du site réussie.

**5. Affichage (phase 3, aperçu validé par Remi).** Au flop, la Décision synthétique prend la bibliothèque de flops
avant le conseiller à règles (`lib/verdict.ts`, moteur « Bibliothèque de flops », code `FLOP_BIBLIOTHEQUE`) :
l'action la plus fréquente, la répartition, la précision du flop et l'origine des ranges. `lib/flopLibSpot.ts` :
`flopLibQuery` reconnaît le spot (cash, une seule relance préflop du BTN ou du CO, la BB seule à payer, tapis effectif
de 75 à 125 bb, aucun autre joueur au flop) ; `flopLibAdvice` suit les actions du flop dans l'arbre calculé. Une mise
d'une autre taille prend la mise calculée la plus proche en part du pot (remarque au-delà de 5 points d'écart), une
relance prend la relance calculée (ou le tapis au-delà de 85 % du tapis restant), remarque au-delà de 25 % d'écart ;
une ouverture autre que 2,5 bb est signalée. Avec une remarque, la source dit « approché » et le conseil est indicatif.
Sinon, conseiller à règles comme avant, avec la raison écrite : `FLOP_HORS_BIBLIOTHEQUE` (3-bet, limp, pot à 3, autre
place, autre profondeur, fichier absent), `LIGNE_HORS_ARBRE` (ex. la BB mise la première), `FLOP_MAIN_HORS_RANGE`,
`FLOP_CHARGEMENT` (fichier en route), `PAS_TON_TOUR`. `hooks/use-flop-lib.ts` charge le fichier ; la page
(`pages/Index.tsx`) le passe à `verdictOf`. Écartés : faire attendre la carte pendant le chargement (le conseil à
règles reste affiché quelques millisecondes) ; refuser les tailles non calculées (presque toutes les mains réelles
seraient exclues) ; garder la bibliothèque en position seulement (la BB a aussi ses décisions dans l'arbre).
Tests : `flopLibSpot.test.ts` (16) et `flopLibVerdict.test.ts` (7), écrits avant le code et vus en échec ;
`useFlopLib.test.ts` (1, chargement puis stratégie), écrit après le code. Les 6 fichiers lourds du solveur (endgame,
multiway) dépassent leur temps pendant le calcul de SB contre BB (problème de charge connu) ; les autres : 780 réussis.
Essai sur le site local : BTN, A♠A♦, check de la BB sur K♥7♣2♦ → MISE 75 % (4,1 BB), 45 % mise 33 % · 55 % mise 75 %.

**Ouvert.** Limite de taille de Lovable inconnue (vue à la publication). SB contre BB à convertir et à ajouter dans
`SPOTS` (`lib/flopLibSpot.ts`) quand il sera fini.

## D67 — Compte des combinaisons à la river (valeur contre bluffs) · retenu (étapes 1 et 2) · 2026-12-04

**Pourquoi.** Vérification demandée par Remi après la vidéo de Chichi sur l'analyse d'une main (dessiner la range,
puis compter ses mains de valeur et ses bluffs et les comparer à la cote). Le panneau « suivi de range »
(`components/RangeTrackerPanel.tsx`) affiche déjà « valeur contre bluff », mais `categorizeRiverRange`
(`engines/rangeFilterEngine.ts`) range les mains selon leur force avant le flop, sans regarder le board ni ta main :
sur 9♥6♣3♠ K♣ A♥, le brelan de 6 y passe pour une main moyenne et Dame-Valet raté pour une bonne main. Les filtres du
flop et de la turn du panneau ont le même défaut. Les chiffres affichés sont donc faux.

**Étape 1 (calcul seul, validée par Remi).** `engines/comboCount.ts`, `comboCount` : à la river, chaque combinaison
de la range adverse est comparée à ta main sur le board (`rank7`) : elle te bat (sa valeur), tu la bats (son bluff)
ou égalité. Les poids comptent (une main jouée une fois sur deux = 0,5) ; une main qui contient une carte morte est
ignorée. Équité nécessaire = mise / (pot final − rake), comme le conseiller (`engines/postflopAdvisor.ts`), rake cash
5 % plafonné à 3 bb ; bluffs nécessaires = (e × (valeur + égalités) − égalités / 2) / (1 − e), soit valeur × e / (1 − e)
sans égalité (109 de valeur face à 17 dans 23,5 → 46 sans rake, la vidéo arrondit à 47). Verdict : « paie » à 2 points
ou plus au-dessus de l'équité nécessaire, « couche-toi » à 2 points ou plus en dessous, « limite » entre les deux
(**seuil annoncé : 2 points**). Pas de compte hors de la river, sans range ou sans mise.
Écartés : la force des mains par catégories (`strengthAt` : valeur, moyenne, bluff), qui ne dit pas si la main bat
la tienne ; le filtre `filterByBet`, qui ramène les bluffs à la proportion théorique et rendrait le compte toujours
« équilibré ».
Tests : `src/test/comboCount.test.ts` (11), écrits avant le code et vus en échec ; un test corrigé (le rake de 5 % de
57,5 bb fait 2,875 bb, sous le plafond, et non 3 bb : erreur du test, pas du code). Suite complète : les 6 tests lourds
du solveur dépassent leur temps pendant le calcul de SB contre BB ; relancés seuls, ils passent.

**Étape 2 (panneau, aperçu validé par Remi).** `engines/rangeTrackerCount.ts` : `trackerCombos` déplie la range
d'ouverture de l'adversaire en combinaisons (sans les cartes mortes), puis la filtre selon le board :
- mise au flop ou à la turn : top paire et mieux 1, autre paire 0,6, tirage de 4 outs et plus 1 (bluffs naturels), main
  sans rien selon ses bluffs ;
- check : filtre du site (`filterByLine` : check derrière ou check en premier, selon sa position) ;
- mise à la river : top paire et mieux 1, petite paire 0,25, main sans rien selon ses bluffs ;
- ses bluffs, réglés dans le panneau : peu 0,25, normal 0,5 (par défaut), beaucoup 1.
**Seuils annoncés : 0,6, 0,25, et 0,25 / 0,5 / 1.** `toGrid` regroupe par case de la grille ; à la river, chaque case
est colorée selon ta main (te bat, tu bats, égalité). `components/RangeTrackerPanel.tsx` : range d'ouverture du site
(`getRange("open:POS")`, la bibliothèque préflop, ou « Mes ranges » si Remi l'a modifiée), recalculée quand la
bibliothèque arrive (événement `ace:myRanges`) ; encadré du compte (verdict, combinaisons, équité nécessaire, bluffs
nécessaires, hypothèses) ; rake du cash passé par la page, aucun en tournoi. Légende de la grille en français
(`components/RangeGrid.tsx`, utilisée seulement par ce panneau). L'analyse de bluff existante (« Bluff Detection »)
reste à côté, inchangée.
Coup de la vidéo (BTN mise flop, turn, puis 17 dans 23,5 ; 31,1 % nécessaires) : peu → couche-toi (24 %), normal →
limite (32,5 %), beaucoup → paie (42,6 %), comme la vidéo.
Écartés : la liste d'ouverture écrite en dur du panneau (`rangeFilterEngine`, trop étroite : sans Dame-10 ni Valet-10
dépareillés, le verdict était « couche-toi » quel que soit le réglage) ; `filterByLine` pour les mises (main sans rien
réduite de moitié à chaque street, quel que soit l'adversaire) ; un compte « équilibré » (`filterByBet`).
Les anciennes fonctions de `rangeFilterEngine` (filtres et classement par force préflop) ne sont plus utilisées ;
laissées en place (pas de suppression en masse).
Tests : `src/test/rangeTrackerCount.test.ts` (9), écrits avant le code et vus en échec ; un test corrigé (il utilisait
A♦9♦ alors que le 9♦ est ta carte). Suite complète : 802 réussis, 7 tests lourds du solveur en dépassement de temps
pendant le calcul de SB contre BB ; relancés seuls, ils passent. Site local : page chargée sans erreur de console,
panneau affiché ; la main complète a été vérifiée sur l'aperçu, pas sur la page principale.

**À venir.** Étape 3, à décider : le compte dans la Décision synthétique à la river, avec un filtre « population »
qui ne limite pas les bluffs.

## D68 — Profils des joueurs : fish, limpeurs, tags secondaires · retenu (phases 0 à 4) · 2026-12-04

**Pourquoi.** Cahier des charges de Remi après la vidéo « Kill Tilt » : le classifieur (`classify`,
`engines/playerStats.ts`, `gi` dans le site publié) donne une seule étiquette parmi 7 et se trompe sur plusieurs
profils. Le test d'origine (`test-profils-joueurs.cjs`, `engine-extrait-du-site.cjs`) est introuvable sur le Mac : il est
refait en vitest avec des profils synthétiques équivalents (`src/test/profilsJoueurs.test.ts`).

**Phase 0 (base de non-régression).** Un cas par profil (A fish récréatif, B fish passif, C donkeur, D1 limpe et paie,
D2 limpe et relance, E fish agressif, F reg, Nit, LAG, Maniac) à 6, 15 et 60 mains. Figés car déjà justes : A et D1 →
FishLimper, B → Station (15 et 60 mains), F → TAG (60), Nit (15 et 60), LAG et Maniac (60). C, D2 et E : tests à venir
(phases 2 et 3).

**Phase 1 (pas d'étiquette ferme sur peu de mains).** Cause trouvée : les moyennes de la population vers lesquelles
les stats sont lissées (VPIP 32 %, PFR 14 %) tombaient d'elles-mêmes dans la case « Station » (VPIP entre 26 et 35 %,
PFR sous 20 %). Renforcer le lissage aurait donc aggravé le problème (alternative écartée).
- Sous 15 mains (**seuil annoncé : `FIRM_LABEL_HANDS` = 15**), `classify` renvoie « Inconnu » (toujours provisoire) ;
  `profileText` affiche « Inconnu (n mains) » et, de 5 à 14 mains, la tendance vue sur les taux bruts : « plutôt
  large » (VPIP 40 % et plus), « plutôt serré » (20 % et moins), « relance beaucoup » (PFR/VPIP 60 % et plus) ou
  « paie plus qu'il ne relance » (25 % et moins), à partir de 2 mains jouées. Sous 5 mains : « Inconnu (n mains) ».
- Case du VPIP moyen (26 à 35 %) : LAG si PFR 20 % et plus **ou PFR/VPIP 55 % et plus** ; Station seulement s'il montre
  qu'il paie trop (fold au c-bet sous 40 % sur 5 occasions ou plus, ou abattage 36 % et plus sur 5 occasions ou plus) ;
  sinon « Inconnu · entre deux profils ».
- Affichage : fiche joueur (« Style détaillé : … ») et liste du suivi de range passent par `profileText`. La famille
  (récréatif ou régulier) du HUD et de la sélection de table ne change pas.
- Conséquence : les règles de profil (P-Station, P-Nit, P-Maniac, V7) ne s'appliquent plus entre 5 et 14 mains, où elles
  pesaient 0,3 et partaient souvent d'une étiquette fausse.
- Reste tel quel : le reg (F) à 15 mains sort encore « Nit » (son VPIP lissé est à 25 %), comme avant.
Résultats avant → après (synthétiques) : LAG 15 mains Station → LAG ; TAG, Nit, LAG, Maniac à 6 mains Station, Station,
Station, LAG (provisoires) → Inconnu avec tendance ; VPIP moyen 30 % sans preuve, 40 mains : Station → Inconnu.
Tests : `profilsJoueurs.test.ts` (11 cas figés + 19 de la phase 1, écrits avant le code et vus en échec) ; les anciens
tests de profils (`playerStats`, `exploitEngine`, `tableAnalyzer`) passent sans changement. Suite complète : 835 réussis ;
les tests lourds du solveur dépassent leur temps pendant le calcul de SB contre BB et passent relancés seuls.
Aperçu (copie isolée, fiches d'exemple) montré à Remi avant le commit.

**Phase 2 (nouveaux compteurs).** `engines/playerStats.ts`, `countAnalyzedHand` compte, pour chaque adversaire de la
main saisie :
- **donk** (`donkOpp`, `donk`) : au flop, avant que le relanceur préflop parle et sans mise avant lui, il mise ;
- **limpeur face à une isolation** (`isoFaced`, `limpRaise`, `limpCall`, `limpFold`) : sa première réaction quand une
  relance suit son limp ;
- **3-bet subi** (`threeBetFaced`, `foldVs3bet`) : l'ouvreur face à une relance ;
- **check-raise** (`xrOpp`, `checkRaise`) : il a checké puis fait face à une mise dans la même street ;
- **grosse mise subie** (`bigBetFaced`, `foldVsBig`) : mise ou relance d'au moins 2/3 du pot (**seuil annoncé :
  `BIG_BET` = 0,66**, pot lu par `trackPot`) ;
- **barrel subi** (`barrelFaced`, `foldVsBarrel`) : mise au turn ou à la river de celui qui a misé la street d'avant.
Chaque situation compte au plus une fois par main. Les anciennes fiches restent lisibles : `withDefaults` complète les
compteurs absents à 0 (au chargement, déjà fait par `loadPlayers`, et dans `addCounters`).
Mains montrées (`engines/showdown.ts`) : un donk est marqué (`donk`) et un check après le flop reçoit la force de la
main ; `showdownInsights` compte les donks montrés, ceux faits sans main forte (`weakDonks`) et les checks avec une main
forte (`strongChecks`, piège ou slowplay). La cohérence mise et force existait déjà (grosses mises river montrées).
Rien n'est encore affiché ni utilisé pour le profil : ce sera la phase 3. Le suivi rapide (boutons pendant le jeu) ne
compte pas encore ces situations.
Vérification sur les vraies mains de Remi (385 mains, exports gardés en local, script hors du dépôt), adversaires
seulement : donk 17 sur 88 occasions ; isolation 29 (relance 2, call 19, fold 8) ; 3-bet subi 38 (fold 17) ;
check-raise 9 sur 79 ; grosse mise subie 100 (fold 58) ; barrel subi 38 (fold 14) ; 71 mains montrées : 5 donks (2 sans
main forte), 16 checks avec une main forte. Tous les compteurs montent.
Tests : `src/test/compteursFish.test.ts` (19), écrits avant le code et vus en échec. Suite complète : 854 réussis ; les
tests lourds du solveur dépassent leur temps pendant le calcul de SB contre BB et passent relancés seuls.

**Phase 3 (profil Fish agressif et tags secondaires).** Une seule étiquette principale en plus, « Fish agressif »
(`FishAgressif`) ; le reste devient des tags secondaires, affichés en plus de l'étiquette (choix proposé et accepté par
Remi, pour ne pas multiplier les étiquettes).
- **Fish agressif** (`classify`, juste après Maniac) : VPIP 35 % et plus, facteur d'agression 2,2 et plus, abattage
  **32 % et plus**, PFR entre 30 et 60 % du VPIP. Seuils annoncés ; l'abattage est pris un peu au-dessus de la moyenne
  (30 %) et non à 36 %, sinon le cas E à 15 mains (33 % estimé) restait Station. Compté parmi les récréatifs et les
  payeurs larges des règles (`exploitEngine.ts`) ; « LAG » pour l'analyse de bluff du suivi de range.
- **Tags** (`secondaryTags`, compteurs de la phase 2 et mains montrées), seuils annoncés :
  - Donkeur : donk 25 % et plus sur 8 occasions et plus (détail : donks montrés sans main forte) ;
  - Limp-relance : relance 20 % et plus de 5 isolations et plus (D2) ; sinon Paie l'isolation : paie 60 % et plus (D1) ;
  - Piégeur : check-raise 15 % et plus sur 8 occasions et plus, ou 2 checks montrés avec une main forte ;
  - Lâche sous pression : fold 60 % et plus face aux grosses mises (6 et plus), ou 65 % et plus face au 3-bet (5 et
    plus), ou 55 % et plus face aux barrels (5 et plus) ; sinon Ne lâche pas : fold 25 % ou moins face aux grosses
    mises (6 et plus) ;
  - Mise gros = main forte : 3 grosses mises montrées et plus (2/3 du pot et plus, toutes streets), 80 % et plus avec
    une main forte ; sinon Mise gros sans main : 2 et plus, la moitié et plus sans main forte.
  Chaque tag a son conseil en français. Rien n'est encore affiché : ce sera la phase 4 (aperçu d'abord).
Résultats (synthétiques) à 6 / 15 / 60 mains : A FishLimper ; B Station ; C Station, + Donkeur à 60 mains (à 15 mains,
4 occasions seulement) ; D1 FishLimper + Paie l'isolation (60) ; D2 FishLimper + Limp-relance (60) ; E Fish agressif
(15 et 60, avant : Station) ; F Nit puis TAG ; Nit ; LAG ; Maniac LAG puis Maniac ; tous « Inconnu » à 6 mains.
Tests : `profilsJoueurs.test.ts` (cas A à G complétés) et `tagsJoueurs.test.ts` (14), écrits avant le code et vus en
échec. Suite complète : 877 réussis ; 2 tests lourds du solveur en dépassement de temps pendant le calcul de SB contre
BB, qui passent relancés seuls.

**Phase 4 (conseils, HUD, sélection de table).**
- Règles (`engines/exploitEngine.ts`, mode exploit, pondérées par la confiance de la fiche) :
  - `P-FishAgressif` : paie plus large avec tes mains d'abattage, méfie-toi d'un piège, pas de gros bluffs ;
  - `VKT-ValueFish` (fish limpeur ou agressif, quand tu mises) : value plus grosse et plus fine, pas de bluff de
    frustration (la Station a déjà `P-Station`) ;
  - `VKT-PassifReveil` : un passif (Station, Fish limpeur, ou agression 1,2 ou moins sur 6 actions et plus) qui mise
    2/3 du pot et plus → couche l'overpair, pas de hero-call (bluffs estimés −20 points, équité requise +8) ;
  - une règle par tag, seulement là où elle sert : `T-Donkeur` (face à son donk au flop quand tu as relancé : relance
    3x), `T-LimpRelance` et `T-LimpCall` (quand il limpe), `T-Piegeur` (quand il checke vers toi), `T-LacheSousPression`
    et `T-NeLachePas` (quand tu mises), `T-MiseForce` et `T-MiseSansForce` (face à sa grosse mise).
- Famille affichée d'accord avec le profil (`effectiveFamily`) : un payeur ou un fish au VPIP moyen n'est plus rangé
  parmi les réguliers (la famille se calcule à part et ne regardait que le VPIP). Utilisée par le HUD, la fiche, la
  sélection de table, l'étiquette du mode exploit et le garde-fou anti-bluff du solveur de fin de main (le solveur
  lui-même n'est pas modifié).
- HUD : les deux premiers tags en version courte (« Donk », « Limp-R », « Piège », « Lâche », « Collant »…).
- Fiche joueur : encadré « Ses tendances repérées » (tag, conseil, détail chiffré).
- Sélection de table (`engines/tableAnalyzer.ts`) : un récréatif se reconnaît par la famille affichée ; la raison donne
  son profil et ses tags (ex. « Donkor (Calling station, Donkeur) est juste à ta droite »). Règles inchangées : un fish
  à ta droite, sinon deux récréatifs, une table de réguliers est à quitter.
- Écarté : remplacer la famille par le profil partout (la famille reste la lecture simple « récréatif ou régulier » du
  HUD et de la sélection de table).
Tests : `src/test/conseilsFish.test.ts` (16), écrits avant le code et vus en échec ; un test corrigé (le reg d'exemple
est « régulier compétent », pas « nit »). Suite complète : 888 réussis ; les tests lourds du solveur dépassent leur
temps pendant le calcul de SB contre BB et passent relancés seuls. Aperçu (copie isolée, joueurs d'exemple) montré à
Remi avant le commit.

**Correction (famille d'un LAG large).** Constat en passant les mains de Remi dans le classificateur : un joueur à VPIP
38 %, PFR 25 %, agression 1,8 avait le profil « LAG » mais la famille « Récréatif passif », car la famille (`familyOf`)
range parmi les récréatifs tout VPIP de 35 % et plus, et parmi les passifs toute agression sous 2,2 (sauf 3-bet 9 % et
plus ou VPIP 45 % et plus avec beaucoup de relances). `effectiveFamily` : un **LAG ferme est toujours un régulier
agressif** ; un TAG ou un Nit que la famille rangeait parmi les récréatifs redevient régulier compétent ou régulier serré ;
sinon rien ne change (fish, moins de 15 mains). Conséquences : HUD et fiche (« Reg agro »), sélection de table (un LAG
à ta droite n'est plus un fish), garde-fou anti-bluff (ne bloque plus les bluffs contre un LAG).
Écartés : changer les seuils de `familyOf` (deux règles à garder d'accord au lieu d'une) ; faire suivre le profil à la
famille dans tous les cas (un TAG que la famille voit « régulier agressif » à cause de son 3-bet garde cette nuance).
Tests : `src/test/familleLag.test.ts` (9), écrits avant le code et vus en échec ; un test corrigé pour suivre le plan (le
LAG synthétique était déjà dans une famille de régulier). Profils d'exemple sortis dans `src/test/profilsSynth.ts`.
Suite complète : 896 réussis ; tests lourds du solveur en dépassement de temps pendant le calcul de SB contre BB, qui
passent relancés seuls. Aperçu (copie isolée) montré à Remi avant le commit.

## D69 — Trois conseils de la vidéo Kill Tilt contre les fish · retenu · 2026-12-04

**Pourquoi.** Relecture complète de la vidéo « Le conseil n°1 pour instantanément doubler vos gains en Cash Game »
(Kill Tilt et ShiShi), source des règles D68 : presque tout y était déjà, sauf trois conseils précis. Règles ajoutées à
`engines/exploitEngine.ts` (mode exploit, contre un joueur fiché, pondérées par la confiance de la fiche). Un fish, ici :
profil Station, Fish limpeur ou Fish agressif.
- **`VKT-3betValue`** (préflop) : un fish a ouvert (une seule relance, comptée par `deriveLine` dans `preRaises`) et tu
  n'es pas le relanceur. Main forte : action « 3-bet value », **4 fois son ouverture en position, 5 fois hors de
  position** (seuils annoncés ; la vidéo dit seulement « gros »). Sinon : « pas de 3-bet en bluff, paie ou couche-toi »
  (bluffs du héros à 0 en préflop).
- **`VKT-PotPotTapis`** (après le flop) : main très forte, c'est à toi de miser, joueur payeur (Station, tag « Ne lâche
  pas », ou abattage 38 % et plus sur 5 occasions et plus), pas tagué « Lâche sous pression » ; le tapis restant doit
  pouvoir partir en misant le pot à chaque street : **au plus 13 fois le pot au flop, 4 au turn, 1 à la river**
  (`spr`, tapis effectif restant / pot, donné par la page). Action « Mise le pot », taille de value +2 crans.
- **`VKT-ThinValueRiver`** : à la river, un passif (Station, Fish limpeur, ou agression 1,2 ou moins) checke vers toi et
  ta main est moyenne. Action « **Mise 25 %** (value fine) » ; « s'il relance, couche-toi ».
Écartés : « bluffer une main sans blocker parce que sa range est large » (contredit le reste de la vidéo : un fish ne se
couche pas) ; « pot, pot, tapis » avec une simple top paire (risqué contre un fish dont les grosses mises sont fortes ;
la règle demande une main forte et un payeur repéré).
Limite : « main moyenne » est la catégorie du site, sans savoir si la main bat vraiment sa range.
Tests : `src/test/reglesFishVideo.test.ts` (11), écrits avant le code et vus en échec. Suite complète : 911 réussis ;
tests lourds du solveur en dépassement de temps pendant le calcul de SB contre BB, qui passent relancés seuls. Aperçu
(copie isolée, contre une calling station d'exemple) montré à Remi avant le commit.

## D70 — « Action contre lui » dans l'encadré « Contre » · retenu · 2026-12-04

**Pourquoi.** Demande de Remi : l'encadré « Contre … exploit » donnait des notes (titre, conseil, source) mais pas une
action claire. `engines/exploitPlan.ts`, `exploitPlan` : une action et une taille en bb selon la street, ta situation (à
toi de miser ou face à sa mise), ta main (catégorie du site : très forte, forte, moyenne, tirage, faible) et son profil
et ses tags. Calculée par la page (`pages/Index.tsx`) et affichée en tête de l'encadré (« ACTION CONTRE LUI · MISE 70 %
· 7 BB » et sa raison) ; les conseils passent dessous, repliés dans « Pourquoi (n conseils) », tous affichés (avant :
4 au plus). Le cadre de gauche ne change pas.
- Contre un fish (Station, Fish limpeur, Fish agressif ; Maniac traité comme un fish agressif) :
  - préflop, il ouvre : main forte → 3-bet 4x en position, 5x hors de position (son ouverture, `openToBB` lu par
    `deriveLine`) ; main moyenne → paie en position ou en BB, sinon couche ; main faible → couche ;
  - préflop, il limpe : iso-raise 6 bb + 1 par limpeur en plus ; main faible → couche ;
  - à toi de miser : main forte → 70 % du pot, ou le pot si « pot, pot, tapis » s'applique (D69) ; main moyenne → 33 %
    (25 % à la river) ; tirage ou rien → check, sauf contre un « Lâche sous pression » → 50 % ;
  - face à sa mise : donk au flop d'un « Donkeur » et main forte → relance 3x ; main très forte → paie au flop, relance
    3x au turn et à la river ; passif qui mise 2/3 du pot ou plus → couche (overpair comprise) ; « Mise gros = main
    forte » face à une grosse mise → couche ; main faible → couche ; tirage → paie si la cote le permet ; sinon paie.
- Contre un régulier (Nit, TAG, LAG) : « Suis le cadre de gauche » (pas d'ajustement fort inventé).
- Sans fiche, ou profil inconnu (moins de 15 mains), ou préflop sans ouverture ni limp de sa part : pas d'action.
**Seuils annoncés (`PLAN_SIZES`) : value 70 %, value fine 33 % (25 % river), bluff 50 %, relance 3x, iso 6 bb, 3-bet 4x
et 5x.** Points de départ, non validés.
Écartés : changer l'action du cadre de gauche (elle reste celle du moteur : bibliothèque, solveur ou conseiller) ;
inventer des ajustements contre un régulier.
Tests : `src/test/actionContreLui.test.ts` (17), écrits avant le code et vus en échec (un test corrigé : le fish agressif
d'exemple compte comme payeur, abattage 40 %, d'où un tapis de 300 bb pour tester la mise de 70 %) ;
`src/test/actionContreLuiAffichage.test.tsx` (3), écrit après le code. Suite complète : 925 réussis ; tests lourds du
solveur en dépassement de temps pendant le calcul de SB contre BB (`endgame` passe avec un délai de 30 s, et échoue
aussi sans ces changements). Aperçu (copie isolée, 4 situations contre un fish agressif) montré à Remi avant le commit.

## D71 — Historique des mains : 2 000 mains, jamais perdues faute de place, rappel d'export · retenu · 2026-12-04

**Pourquoi.** Remi a vu l'historique bloqué à 500 mains : au-delà, la plus ancienne était effacée sans prévenir, et si
la place du navigateur manquait, l'écriture échouait en silence (la main jouée n'était pas enregistrée du tout).
`lib/handHistory.ts` :
- **Seuil annoncé : `HISTORY_MAX` passe de 500 à 2 000 mains.** Une main pèse environ 1,15 Ko (mesuré sur ses
  exports : 385 mains pour 446 Ko), soit environ 2,3 Mo ; le navigateur accepte environ 5 Mo par site.
- Place pleine : `write` retire les plus anciennes, un dixième à la fois, jusqu'à ce que la liste rentre ; la main
  qu'on vient de jouer est toujours gardée.
- Rappel : `markExported` note la date de l'export (clé `ace.handHistory.exportedAt`), `historyStatus` compte les mains
  pas encore exportées et signale « presque plein » à 80 %. Le panneau Historique l'affiche au-dessus du bouton
  « Exporter les mains » (en ambre quand c'est presque plein). **Seuil annoncé : un message toutes les 200 mains pas
  exportées (`EXPORT_STEP`)**, à la fin d'une main.
- `worthSaving` : une main sans aucune action saisie (deux cartes seulement) n'est plus gardée ; 71 des 878 mains
  exportées par Remi étaient dans ce cas. Ses lacunes ne sont plus notées non plus (aucune décision saisie).
- L'export reste complet (mains non finies comprises) : c'est l'analyse qui les écarte.
Écartés : stockage IndexedDB (sans limite pratique, mais réécriture plus large du stockage) ; export automatique
(un navigateur ne peut pas écrire un fichier sans clic) ; envoyer les mains sur un serveur (aucun compte, rien n'est
envoyé). Fusion des exports en un seul fichier : faite hors du site, sur le Mac de Remi, par un script local (ses mains
ne vont pas dans le dépôt).
Tests : `src/test/historiquePlus.test.tsx` (8), écrits avant le code et vus en échec ; `handHistory.test.ts` : le test
de la limite écrit d'un coup un historique plein (2 000 enregistrements un par un seraient trop lents). Tests de
l'historique, de l'export, des lacunes : 48 réussis ; types vérifiés. Aperçu (copie isolée, 1 640 mains d'exemple)
montré à Remi.

## D72 — « À calculer » : lacunes du flop précises, plus rien quand la bibliothèque répond · retenu · 2026-12-04

**Pourquoi.** Défaut repéré dans le bilan des mains de Remi : au flop, l'onglet « À calculer » notait « Flop : pas de
solveur, conseil maison » dès qu'un conseil était affiché, même quand la bibliothèque de flops (D66, BTN et CO contre BB)
venait de répondre. `gapsOf` ne recevait pas la réponse de la bibliothèque. 223 lacunes « flop » dans l'export du 4/12.
- `lib/flopLibSpot.ts` : chaque refus de la bibliothèque porte une étiquette courte `gap` (« pot 3-bet », « pot limpé »,
  « limp puis relance », « plusieurs joueurs payent la relance », « UTG relance, BB paye : pas encore calculé »,
  « BTN contre BB, tapis de 250 bb : calculé à 100 bb » arrondi à la dizaine, « ligne jouée hors de l'arbre calculé ») ;
  les raisons longues (`why`) et les codes (`skip`) ne changent pas. `hooks/use-flop-lib.ts` la transmet (et « flop
  absent de la bibliothèque » si le fichier manque).
- `lib/gapLog.ts` : `gapsOf` reçoit `flopLib` (répondu, en chargement, étiquette). Répondu → aucune lacune ; étiquette →
  « Flop : <étiquette> » ; en chargement, ou ta main hors de la range calculée, ou pas ton tour → rien ; sans information
  → l'ancien message.
Écartés : effacer d'office les anciennes lacunes « Flop : pas de solveur » (certaines étaient justes, le site ne peut pas
les trier après coup ; Remi les efface d'un clic, son export en garde une copie) ; noter une lacune quand ta main est
hors de la range calculée (calculer davantage n'y changerait rien).
Aperçu sur les vraies mains de Remi (235 flops où il était encore dans le coup, script local, rien dans le dépôt) :
19 flops calculés (13 BTN contre BB, 6 CO contre BB) qui ne sont plus comptés ; en tête de ce qui manque : pot 3-bet
(51), pot limpé (46), plusieurs joueurs qui payent (26), limp puis relance (21), SB contre BB (13, en cours de calcul).
Tests : `src/test/lacunesFlop.test.ts` (10), écrits avant le code et vus en échec (8 sur 10) ; tests de la bibliothèque
de flops et des lacunes : 68 réussis ; types et lint vérifiés.

## D73 — Bloqueurs pour choisir ses bluffs · phases 1 et 2 · retenu · 2026-12-04

**Pourquoi.** Idée de la vidéo Kill Tilt du Main Event des KTPS (5-bet avec un as en bloqueur, bluff avec des cartes qui
retirent les tirages, call avec le 9♠ qui retire des couleurs). Un bon bluff retire à l'adversaire des mains qui
paient et lui laisse celles qui se couchent.
`engines/bluffBlockers.ts`, `bluffBlockers({ hero, board, villain, betPct })` : sur la range de l'adversaire AVANT tes
cartes (turn ou river), chaque main reçoit une part de call ; on compte ce que tes cartes retirent.
- **Seuils annoncés.** River : top paire et mieux paient toujours ; autre paire : toujours jusqu'à 50 % du pot
  (`SMALL_BET`), une fois sur deux jusqu'à 75 % (`BIG_BET`), jamais au-delà ; pas de paire : se couche. Turn : une
  paire et mieux, ou un tirage de 8 outs et plus (`DRAW_OUTS`), paient. Verdict « bon » si tu retires au moins
  5 points (`BLOCKER_EDGE`) de plus de mains qui paient que de mains qui se couchent, « mauvais » à l'inverse,
  « neutre » entre les deux.
- Résultat : part de sa range qui paie sans et avec tes cartes, part retirée de ses calls et de ses folds, familles
  touchées (couleurs, quintes, brelans, deux paires, paires ; tirages ratés, petites paires, mains sans valeur).
Écartés : recalculer l'équité ou résoudre le spot (le solveur de turn et de river tient déjà compte de tes cartes) ;
noter selon la seule présence d'un as (le verdict dépend de la range : sur K♥9♥4♥-2♣-7♦, contre une BB qui a payé
flop et turn, l'as de cœur retire surtout ses tirages couleur ratés, qui se couchent, et sort « mauvais »).
Tests : `src/test/bloqueurs.test.ts` (9), écrits avant le code et vus en échec (module absent) ; un test corrigé
avant le code (la range d'exemple des V-10 ne contenait presque pas le V♣ ni le 10♣ du héros). Tests voisins (compte
des combinaisons, suivi de range) : 28 réussis ; types et lint vérifiés. Rien n'est affiché pour l'instant (phase 2).
**Phase 2 (affichage).** `lib/blockerAdvice.ts`, `blockerAdvice` : une ligne « Bloqueurs » dans la Décision
synthétique (`components/DecisionVerdict.tsx`, data-testid `blockers-line`), seulement à la turn et à la river, en
tête-à-tête, avec une main faible ou un tirage (raté), quand personne n'a misé avant toi. Taille de bluff supposée :
celle de « Action contre lui » (`PLAN_SIZES.bluff`, 50 % du pot). Texte : verdict, part retirée de ses calls et de ses
folds, famille la plus touchée (combinaisons arrondies à l'unité), « il paie X % au lieu de Y % ». Contre un récréatif
passif (famille `recPassif`) : « pas de bluff, bloqueurs ou pas ». Sa range sans tes cartes vient de
`lib/postflopContext.ts` (`blockerRange` : même filtre de ligne que sa range, sans retirer tes cartes). L'action du
cadre de gauche ne change pas.
Tests : `src/test/bloqueursAffichage.test.tsx` (13), écrits avant le code et vus en échec (module absent). Tests du
panneau, du contexte après le flop et des bloqueurs : 24 fichiers, 126 réussis ; types et lint vérifiés. Aperçu (copie
isolée, trois mains rejouées depuis l'historique sur K♥9♥4♥-2♣-7♦, BB qui checke la river) : A♥3♠ « mauvais bluff »
(12 tirages ratés sur 37 retirés), Q♠V♣ « mauvais bluff », A♣2♦ (paire de 2, main moyenne) sans ligne. Les combinaisons
étaient d'abord affichées avec une décimale (« 12,3 sur 37,2 ») : arrondies à l'unité après l'aperçu.
**Correction (2026-12-05).** À la river, la ligne bluff ne s'affiche plus quand ta main a une paire (`relStrength` ≥ 1) :
elle gagne parfois à l'abattage, ce n'est pas un bluff. Vu à l'aperçu de D75 : D♣9♣ (deuxième paire, classée « faible »
par le site) recevait « Bon bluff ». À la turn, rien ne change (une paire avec un tirage reste un candidat). Test :
`src/test/bloqueursPaire.test.ts` (3), écrit avant la correction et vu en échec (1 sur 3).

## D74 — Bloqueurs quand tu paies (river) · phases 1 et 2 · retenu · 2026-12-05

**Pourquoi.** Short Kill Tilt (« call non linéaire ») : face à un tapis à la river sur R-D-x, coucher R-10 avec un pique,
qui retire à l'adversaire ses bluffs (A-10, V-10, tirages pique ratés), et payer plutôt R-7. Miroir de D73.
`engines/bluffBlockers.ts`, `callBlockers({ hero, board, villain })` : sur sa range de mise à la river AVANT tes cartes,
chaque main est de la value si elle te bat, un bluff si tu la bats ; on compte ce que tes cartes lui retirent.
- Résultat : part retirée de sa value et de ses bluffs, ton équité sans l'effet de tes cartes puis la vraie (égalités
  pour moitié), familles touchées (value : paires, deux paires, brelans… ; bluffs : tirages ratés, petites paires, mains
  sans valeur).
- **Seuil annoncé** : même écart que D73 (`BLOCKER_EDGE`, 5 points). « Bon » pour payer si tu retires au moins 5 points
  de plus de sa value que de ses bluffs, « mauvais » à l'inverse, « neutre » entre les deux. River seulement.
- Le compte des combinaisons (D67) retire déjà tes cartes : son verdict ne change pas ; ce calcul explique l'effet.
Écartés : changer le verdict du compte ou l'action (déjà justes) ; la turn (payer y dépend aussi des cartes à venir).
Essai sur la range du suivi de range (BTN 43 %, mise flop, turn et river, bluffs « normal », R♦D♠4♠-2♥-5♣) : R♥10♠
« neutre » (20 % de ses bluffs, 23 % de sa value : dans ce modèle, ses mises river comptent aussi des petites paires que
le 10 retire), R♥7♥ « bon » (équité 42 % → 47 %). Le verdict dépend de la range supposée, comme en D73 ; dans la range
polarisée de la vidéo (tapis), R-10 sort « mauvais ».
Tests : `src/test/bloqueursCall.test.ts` (5), écrits avant le code et vus en échec ; un test corrigé après le code
(les 2 mains fortes retirées par R♥7♥ sont dans deux familles, une paire meilleure et deux paires, pas une seule).
Tests des bloqueurs et du compte des combinaisons : 36 réussis ; types et lint vérifiés. Rien n'est affiché (phase 2).
**Phase 2 (affichage).** `lib/blockerAdvice.ts` : `callBlockerText` (texte : verdict, part retirée de ses bluffs et de
sa value, famille la plus touchée, « ton équité est de X % au lieu de Y % si tes cartes ne retiraient rien ») et
`callBlockerAdvice` (Décision synthétique, même emplacement que la ligne bluff de D73, data-testid `blockers-line`) :
river, face à sa mise, tête-à-tête, main moyenne ou forte (pas la main très forte, qui paie toujours). La page
(`pages/Index.tsx`) choisit : mise à payer → bloqueurs pour payer, sinon → bloqueurs pour bluffer (D73, inchangés).
Sa range de mise sans tes cartes : `postflopContext.blockerRange` (D73, déjà filtrée par sa mise de la street).
Suivi de range (`components/RangeTrackerPanel.tsx`) : sous le « Compte des combinaisons », la même ligne
(data-testid `call-blockers-line`), calculée sur la même range sans tes cartes (`trackerCombos` avec `hole: []`).
Le verdict du compte et l'action ne changent pas.
Tests : `src/test/bloqueursCallAffichage.test.tsx` (12), écrits avant le code et vus en échec ; le test du suivi de
range corrigé après le code (en test, la bibliothèque préflop n'est pas chargée et la range d'ouverture était vide :
range du BTN donnée par « Mes ranges »). Tests des panneaux, du contexte après le flop, du compte et des bloqueurs :
29 fichiers, 164 réussis ; types et lint vérifiés. Aperçu (copie isolée, deux mains rejouées depuis l'historique : BB
face au BTN qui mise 20 bb à la river sur R♦D♠4♠-2♥-5♣) : solveur « CALL 20 bb » ; R♥10♠ « bonne main » (20 % de sa
value retirée, 4 deux paires sur 19 ; 14 % de ses bluffs), R♥7♥ « bonne main » (22 % de sa value, 4 % de ses bluffs,
équité 46 % → 51 %). Avec la range de la ligne jouée (bibliothèque préflop, mise de 50 % du pot), le roi retire surtout
ses R-D : R-10 n'y sort pas « mauvais » comme dans la range polarisée de la vidéo.

## D75 — Taille de value à la river selon ce qu'il peut payer · phases 1 et 2 · retenu · 2026-12-05

**Pourquoi.** Short Kill Tilt (Expresso, 9 bb) : à la river, contre une range faible qui ne paierait jamais gros, une
petite mise rapporte plus qu'une grosse. « Action contre lui » (D70) mise 70 % avec une main forte contre un fish, sans
regarder ce qu'il peut payer.
`engines/valueSizing.ts`, `valueSizing({ hero, board, villain, pot })` : pour chaque taille testée, part de sa range
qui paie, part de ce qui paie que tu bats, et gain moyen par rapport à un check : mise × (ce qui paie et que tu bats −
ce qui paie et te bat) / toute sa range. La meilleure taille si son gain est positif, sinon « check ».
- **Seuils annoncés.** Tailles testées : 25, 33, 50, 75 et 100 % du pot (`VALUE_SIZES`). Qui paie : top paire et mieux
  toujours ; autre paire selon la taille (`otherPairCall`) : 25 % et moins → toujours, 33 % → 0,9, 50 % → 0,7, 75 % →
  0,4, au-delà → 0,15 ; sans paire, jamais.
- Différence voulue avec les bloqueurs (D73, D74) : ils gardent la règle en marches (paire moyenne payée jusqu'à 50 %,
  une fois sur deux jusqu'à 75 %) ; ils ne comparent pas des tailles entre elles. Choisir une taille demande une
  réponse plus progressive de la paire moyenne, sinon toutes les tailles jusqu'à 50 % se valent.
Écartés : compter ses relances et ses bluffs quand tu checkes (repère simple ; le solveur de river les compte) ; la
turn (les cartes à venir comptent) ; changer « Action contre lui » maintenant (phase 3, à part).
Essai (BB qui défend 35 %, check-call flop, check-check turn, check river ; D♥10♦6♣-3♣-R♠, pot 10 bb) : brelan de 6 →
75 % (+3,39 bb) ; D-6 deux paires → 50 % (+2,35) ; AA → 50 % ; R-V top paire → 50 % (+1,62, le pot perd −0,41) ;
D-9 deuxième paire → 25 % à peine positif (+0,05), presque un check.
Tests : `src/test/tailleValue.test.ts` (8), écrits avant le code et vus en échec (module absent) ; types et lint
vérifiés. Rien n'est affiché (phase 2).
**Phase 2 (affichage).** `lib/valueSizeAdvice.ts`, `valueSizeAdvice` : ligne « Taille de value » à la place des
bloqueurs dans la Décision synthétique, à la river, en tête-à-tête, personne n'a misé avant toi, main moyenne, forte
ou très forte (avec une main faible ou un tirage, la ligne bluff de D73). Texte : meilleure taille en % et en bb, gain
moyen, part qui paie et part que tu bats parmi ce qui paie, puis les autres tailles ; « check » si aucune ne gagne.
**Choix de Remi : quand le solveur a répondu, la ligne reste avec la mention « Repère simple, le solveur prime »**
(`withSolverNote`). Vu à l'aperçu : brelan de 6 sur D♥10♦6♣-3♣-R♠, le solveur dit OVERBET et la ligne 50 % (+2,26 bb,
75 % +2,24, le pot +1,70) : la ligne ne compte ni ses relances ni la stratégie de toute ta range.
Écarté (proposé par moi, non retenu par Remi) : n'afficher la ligne que sans solveur, pour ne jamais montrer deux
réponses différentes.
Tests : `src/test/tailleValueAffichage.test.tsx` (17), écrits avant le code et vus en échec (module absent, puis la
mention absente). Tests des panneaux, du contexte, du compte, des bloqueurs et des tailles : 34 fichiers, 217 réussis ;
types et lint vérifiés (les 2 erreurs de lint de `pages/Index.tsx` existaient avant). Aperçu (copie isolée, trois mains
rejouées) : brelan → 50 % avec la mention ; D-6 deux paires → 50 % (le pot −0,23 bb) ; D-9 → plus de ligne bluff.

## D76 — 3-bet linéaire contre un récréatif qui ouvre large · phases 1 et 2 · retenu · 2026-12-05

**Pourquoi.** Short NL400 (récréatif qui ouvre à 3,5 bb avec D-4 assortis, réguliers à gauche du héros) : V-10 assortis
3-betté à 3 fois l'ouverture au lieu de payer, pour ne pas laisser un régulier relancer derrière. Pas de contradiction
avec D69 (« pas de 3-bet en bluff contre un fish ») : contre une ouverture aussi large, V-10 est une main de value, et
la vidéo ne 3-bet jamais une main poubelle. D69 jugeait « main forte » dans l'absolu, sans regarder la largeur de
l'ouverture ni qui reste à parler.
`engines/linear3bet.ts` :
- `linearThreeBet` : 3-bet au lieu de payer une main moyenne si tu es en position, qu'un régulier reste à parler
  derrière toi (`regBehind`, calculé par la page en phase 2 ; inconnu : non), que l'ouvreur est un récréatif (Station,
  Fish limpeur, Fish agressif, Maniac) qui relance au moins 20 % de ses mains (estimation de sa fiche), et que ta main
  est dans les meilleures `0,75 × ses relances` du classement préflop du site.
- `threeBetMult` : 3 fois une ouverture de 3 bb et plus en position, 4 fois sinon, 5 fois hors de position (remplace
  `PLAN_SIZES.threeBetIP` et `threeBetOOP`, retirés).
- `playersBehindPreflop` : sièges qui restent à parler après toi avant le flop (ni couchés, ni absents).
- « Action contre lui » (`exploitPlan`) et le conseil « Pourquoi » (`VKT-3betValue` de `exploitEngine`) utilisent les
  deux : « 3-BET 10,5 BB » et « 3-bet linéaire (3x) ». Le conseil `VKT-3betValue` vaut aussi contre un Maniac (D70 le
  traitait déjà comme un fish). Main faible : toujours couchée, jamais de 3-bet en bluff.
- **Seuils annoncés, changés par rapport au plan montré à Remi** : le plan disait « main dans le top 15 % » ; le
  classement du site (équité contre une main au hasard) met V-10 assortis au 42ᵉ rang, hors du top 15 % et du top 20 %.
  Seuil relatif retenu : `0,75 × ses relances` (36 % de relances → top 27 %, V-10 assortis dedans ; 21 % → top 16 %,
  R-V oui, V-10 non). Relances minimum : 20 %. Ouverture « chère » : 3 bb et plus.
Écartés : 3-better toutes les mains moyennes contre tout fish (D69 reste vrai quand des récréatifs suivent ou hors de
position) ; un seuil fixe en top % (ne suit pas la largeur de son ouverture).
Tests : `src/test/troisBetLineaire.test.ts` (16), écrits avant le code et vus en échec (module absent). Tests des règles
d'exploit, d'« Action contre lui » et de son affichage : 6 fichiers, 75 réussis (les tailles 4x et 5x de D69 et D70
restent vraies avec une ouverture à 2,5 bb) ; types et lint vérifiés. Rien n'est branché dans la page (phase 2).
**Phase 2 (page).** `pages/Index.tsx` : avant le flop, la page calcule les sièges qui restent à parler
(`playersBehindPreflop`, positions de `seatLabel`, couchés exclus) et s'il y a un régulier parmi eux
(`regularBehind` : fiche assise au siège dans « Ma table », famille Reg, Nit ou Reg agro, **profil établi : 15 mains et
plus** ; une fiche presque vide, ramenée à la moyenne de la population, sortait « régulier » : vu par le test, corrigé
avant le branchement). Ta main et ce drapeau vont à `runExploits` et à `exploitPlan`.
**Correction vue à l'aperçu** : avant le flop, le site classe V♥10♥ « faible » (catégorie du moteur) ; « Action contre
lui » répondait « COUCHE » avant de regarder la règle linéaire. La règle linéaire passe désormais avant « main faible » :
c'est la place de ta main dans sa range (`0,75 × ses relances`) qui décide ; une vraie main faible (7-2) reste couchée.
Tests : `src/test/troisBetLineaireTable.test.ts` (2), écrits avant le code et vus en échec ; 2 tests ajoutés à
`troisBetLineaire.test.ts` (V-10 classé « faible ») vus en échec avant la correction. Tests des règles d'exploit, des
fiches, des panneaux et de la page : 30 fichiers, 259 réussis ; types vérifiés ; lint inchangé (2 erreurs anciennes de
`pages/Index.tsx`). Aperçu (copie isolée, main rejouée : maniac au CO qui ouvre à 3,5 bb, toi au bouton avec V♥10♥) :
régulier en BB → « 3-BET 10,5 BB, 3-bet linéaire… environ 36 % de ses mains » ; fish en BB → « COUCHE ».
Point ouvert : sans régulier derrière, V-10 assortis en position contre une ouverture aussi large est couché (« main trop
faible »), comportement de D70 inchangé ici ; le même critère (place dans sa range) pourrait le faire payer.

## D77 — Payer au lieu de se coucher quand aucun régulier ne suit · retenu · 2026-12-05

**Pourquoi.** Point ouvert de D76 : contre un récréatif qui ouvre très large, « Action contre lui » couchait V-10 assortis
au bouton quand aucun régulier ne restait à parler (« main trop faible », catégorie du moteur avant le flop). Sans
régulier derrière, pas de squeeze à craindre : la main, dans le haut de sa range, se paie en position, et d'autres
récréatifs peuvent entrer dans le coup.
`engines/linear3bet.ts` : `inOpenerRange` (récréatif, 20 % de relances et plus, main dans les meilleures 0,75 × ses
relances) est sorti de `linearThreeBet`, qui l'utilise toujours (en position, un régulier derrière).
`engines/exploitPlan.ts` : une main classée « faible » mais dans `inOpenerRange` est **payée** en position ou en BB
(« personne ne peut te relancer derrière » ; « défends ta BB ») au lieu d'être couchée. **Aucun nouveau seuil**.
Inchangé : un régulier derrière en position → 3-BET (D76) ; main forte → 3-bet value ; une vraie main faible (7-2), une
ouverture sous 20 % ou une main hors du haut de sa range → COUCHE ; la petite blinde → COUCHE (point suivant, à part).
Le conseil D69 de « Pourquoi » dit déjà « paie ou couche-toi » sans action imposée : pas de changement.
Tests : `src/test/payeSansRegulier.test.ts` (8), écrits avant le code et vus en échec (4 sur 8 : les nouveaux cas et le
critère seul). Tests des règles d'exploit, des fiches, des panneaux et de la page : 31 fichiers, 267 réussis ; types et
lint vérifiés. Aperçu (copie isolée, même main que D76 : maniac au CO qui ouvre à 3,5 bb, V♥10♥ au bouton, fish en BB) :
« PAYE, il ouvre large (environ 36 % de ses mains) et personne ne peut te relancer derrière : paie et joue-le en
position » (avant : COUCHE).

## D78 — Petite blinde : « 3-bet ou couche-toi » contre un récréatif qui ouvre large · retenu · 2026-12-05

**Pourquoi.** Dernier point de la liste ouverte après D76 : en SB, payer l'ouverture d'un récréatif est la pire option
(hors de position tout le coup, la BB parle encore derrière et peut squeezer ou entrer). « Action contre lui »
couchait en SB toute main non forte, même dans le haut de sa range.
`engines/exploitPlan.ts` : hors de position et pas en BB (donc en SB), une main dans `inOpenerRange` (critère de D76 et
D77 : récréatif, 20 % de relances et plus, main dans les meilleures 0,75 × ses relances) est **3-bettée à 5 fois son
ouverture** (`threeBetMult` hors de position), avec la raison « depuis la SB, 3-bet ou couche-toi ». **Aucun nouveau
seuil.** `engines/exploitEngine.ts` : `ExploitContext.isBB` (donné par la page : position du héros « BB ») ; le conseil
D69 dit la même chose (« 3-bet linéaire (5x) ») ; sans `isBB`, l'ancien conseil reste.
Inchangé : main forte en SB → 3-bet value 5x ; main hors du haut de sa range, vraie main faible, ouverture sous 20 % →
COUCHE ; BB → PAYE (D77) ; en position → 3-BET avec un régulier derrière (D76), PAYE sinon (D77).
Deux anciens tests mis à jour, voulus : `payeSansRegulier.test.ts` (« en SB : COUCHE ») et `troisBetLineaire.test.ts`
(« hors de position : comme avant ») décrivaient le COUCHE en SB que D78 remplace ; ils attendent maintenant « 3-BET ».
Tests : `src/test/sb3betOuCouche.test.ts` (10), écrits avant le code et vus en échec (4 sur 10 : les nouveaux cas).
Tests des règles d'exploit, des fiches, des panneaux et de la page : 32 fichiers, 277 réussis ; types et lint vérifiés.
Aperçu (copie isolée, main rejouée : maniac au bouton qui ouvre à 3,5 bb, toi en SB avec V♥10♥, régulier en BB) :
« Action contre lui » → « 3-BET 17,5 BB, depuis la SB, 3-bet ou couche-toi… » ; le conseil « Pourquoi » dit la même chose.

## D79 — Tailles de value contre un payeur · phases 1 et 2 · retenu · 2026-12-05

**Pourquoi.** Short Kill Tilt (Winamax Series, top paire D-10 misée sur trois streets contre un joueur collant, payée à
la river par A-7) : contre un payeur, on mise fin et large, et plus gros. La « Taille de value » (D75) supposait que
tout le monde paie pareil (phase 3 de D75, mise de côté).
`engines/valueSizing.ts` : `valueSizing({ …, payer })` et `otherPairCall(pct, payer)`. **Seuils annoncés** : contre un
payeur, une paire autre que la top paire paie toujours jusqu'à 50 % du pot, 8 fois sur 10 à 75 %, 6 fois sur 10 au-delà
(joueur normal inchangé : 1 ; 0,9 ; 0,7 ; 0,4 ; 0,15). Top paire et mieux toujours ; sans paire, jamais.
`engines/exploitPlan.ts` : `isPayer` (profil Station, tag « Ne lâche pas », ou abattage 38 % et plus sur 5 occasions et
plus : la définition de D69, désormais partagée). `lib/valueSizeAdvice.ts` : la ligne « Taille de value » prend le
modèle payeur quand la fiche de l'adversaire est celle d'un payeur, et ajoute « Il paie beaucoup : ses paires moyennes
paient aussi les grosses mises. » (`pages/Index.tsx`).
Essai (même range que D75 : BB qui défend 35 %, check-call flop, check-check turn, check river ; D♥10♦6♣-3♣-R♠, pot
10 bb) : D-6 deux paires 50 % → **100 %** (+2,35 → +4,12 bb) ; R-V top paire 50 % → **75 %** ; AA 50 % → 75 % ;
brelan de 6 75 % → 100 % ; D-9 deuxième paire 25 % → 50 % (presque nul dans les deux cas).
Écarté pour l'instant : retirer plus de mains fortes de la range d'un passif qui ne fait que checker et payer (filtre de
range commun à tout le site, solveur compris) ; à traiter à part.
Tests : `src/test/valuePayeur.test.ts` (6), écrits avant le code et vus en échec (4 sur 6) ; deux erreurs de mon test
corrigées après le code : la ligne écrit « Il paie beaucoup » (majuscule) ; le « non payeur » d'exemple était classé
Station par le site (il se couche rarement aux c-bets), remplacé par un régulier serré. Tests des tailles, des règles
d'exploit et de la page : 34 fichiers, 291 réussis ; types et lint vérifiés. « Action contre lui » ne change pas encore
(phase 2).
**Phase 2 (« Action contre lui »).** `engines/exploitPlan.ts` : main **moyenne** contre un payeur : **66 %** au flop et à
la turn (`PLAN_SIZES.payerThin`, seuil annoncé) ; à la river, la taille calculée contre sa range (`riverValuePct`,
modèle payeur), **50 %** sans calcul (`PLAN_SIZES.payerRiver`), CHECK si le calcul dit qu'aucune mise ne rapporte.
Contre un fish qui n'est pas un payeur : 33 % puis 25 %, inchangé ; main forte : 70 % ou « pot, pot, tapis », inchangé.
`pages/Index.tsx` : le plan reçoit la taille river calculée (`exploitPlanShown`, même range que la ligne « Taille de
value », `postflopContext.blockerRange`).
Ancien test mis à jour, voulu : `actionContreLui.test.ts` (« main moyenne : 33 % (25 % à la river) » contre une
Station, qui est un payeur) attend maintenant 66 % et 50 %.
Constat de l'aperçu : le classement du moteur (`lib/pokerEngine.ts`, non modifié) met souvent une top paire en
tête-à-tête dans « forte » (board sec, ou équité ≥ 65 %), et D-9-8-7 avec D-10 dans « tirage » ; la nouvelle règle
« main moyenne » joue donc surtout avec des paires plus faibles ou sur des boards humides. Avec la top paire D♠5♣
(D♥V♥9♣-2♠-4♦ et D♥9♦3♣-2♠-7♥, Station en BB qui checke la river), « Action contre lui » reste « MISE 70 % » (main
forte), alors que la ligne « Taille de value » trouve 50 % meilleur (+2,23 bb contre +1,76 à 75 %) : écart signalé à Remi.
Tests : `src/test/valuePayeurPlan.test.ts` (6), écrits avant le code et vus en échec (4 sur 6). Tests des tailles, des
règles d'exploit et de la page : 35 fichiers, 297 réussis ; types vérifiés ; lint inchangé (2 erreurs anciennes de
`pages/Index.tsx`).
**Extension demandée par Remi après l'aperçu.** À la river, quand la page fournit la taille calculée
(`riverValuePct`), une main **forte ou très forte** contre un fish la prend aussi (payeur : modèle payeur ; sinon :
modèle normal de D75), au lieu des 70 % fixes ou de « pot, pot, tapis » ; CHECK si aucune mise ne rapporte. Sans calcul,
et au flop et à la turn : inchangé. La main moyenne contre un fish qui n'est pas payeur garde la value fine de D69 (25 %)
même si la ligne « Taille de value » calcule autre chose : écart restant, signalé.
Tests : 4 de plus dans `valuePayeurPlan.test.ts` (10 au total), écrits avant le code et vus en échec (3 sur 4). Tests
des tailles, des règles d'exploit et de la page : 35 fichiers, 301 réussis ; types vérifiés ; lint inchangé. Aperçu
(D♠5♣ sur D♥V♥9♣-2♠-4♦, Station en BB qui checke la river) : « Action contre lui » « MISE 50 % · 10,8 BB, taille calculée
contre sa range » et la ligne « Taille de value : 50 % » disent la même chose ; à la turn, « MISE 70 % » inchangé.

## D80 — « Mise quand on checke » : compteur, tag, puis check pour induire · phases 1 et 2 · retenu · 2026-12-05

**Pourquoi.** Short Kill Tilt (Winamax Series, R-D contre un joueur très collant) : flop misé en value, turn et river
checkées pour laisser l'adversaire miser, puis tapis à la river, payé par une paire de 5. Contre un joueur qui mise dès
qu'on lui checke, checker une main forte rapporte plus que miser ; contre une Station passive, l'inverse (D79). Le site
ne comptait pas les mises faites quand on checke.
`engines/playerStats.ts` :
- compteurs `stabOpp` / `stab` (une occasion par main, comme les autres) : après le flop, quelqu'un a checké avant lui
  sur la street et personne n'a encore misé ; son c-bet au flop (relanceur préflop) exclu, compté par `cbetOpp` ; à la
  turn et à la river, la mise du relanceur après un check compte. Anciennes fiches : 0.
- tag `miseSurCheck` « Mise quand on checke » (HUD : « Mise si check ») : **seuils annoncés, 55 % et plus sur
  8 occasions et plus** ; conseil : « avec une main forte hors de position, checke-lui pour le laisser miser, puis
  relance ».
Mesure sur les mains de Remi (878 mains exportées, script local, rien dans le dépôt) : ses adversaires misent
**35 %** du temps quand on leur checke (75 sur 213 occasions), Remi 45 % (30 sur 67). Le seuil de 55 % repère donc des
joueurs nettement plus agressifs que la moyenne de ses tables.
Tests : `src/test/miseSurCheck.test.ts` (9), écrits avant le code et vus en échec (7 sur 9 ; les 2 autres décrivaient
« pas de tag » et les anciennes fiches). Tests des fiches, des tags, des profils, des conseils d'exploit et de la table :
21 fichiers, 232 réussis ; types et lint vérifiés. Aucun conseil ne change (phase 2 : « Action contre lui »).
**Phase 2 (« Action contre lui »).** `engines/exploitPlan.ts` : contre un joueur tagué `miseSurCheck`, avec une main
forte ou très forte, **hors de position**, à la **turn ou à la river** : « CHECK, pour le laisser miser, puis relance sa
mise (ou paie s'il mise très gros) ». Cette règle passe avant la taille calculée de la river (D79) et « pot, pot,
tapis ». Inchangé : le flop (value, comme dans la vidéo) ; en position (il a déjà checké) ; joueur non tagué ; main
moyenne. Face à sa mise ensuite : règles de D70 (main très forte : relance 3x à la turn et à la river).
Tests : `src/test/miseSurCheckPlan.test.ts` (7), écrits avant le code et vus en échec (2 sur 7 : les nouveaux cas ;
les autres décrivaient ce qui ne change pas). Tests des fiches, des tags, des conseils d'exploit, des panneaux et de la
page : 38 fichiers, 321 réussis ; types et lint vérifiés. Aperçu (copie isolée, main rejouée : toi au CO avec R♥D♣,
joueur tagué au bouton qui a payé le c-bet sur D♦5♠2♥, turn 9♣) : « Action contre lui » « CHECK, il mise dès qu'on lui
checke… » ; HUD de la table : « Récré agro · 80 · Mise si check ».
