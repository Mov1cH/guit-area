# guitarea.levels : adaptation par niveau (lot 2)

Moteur de règles **déterministe** (aucune IA générative, bibliothèque standard uniquement) qui réécrit
un document d'analyse en 4 niveaux. `build_levels(doc)` renvoie `{beginner, easy, intermediate, advanced}`
au format `Level` de `docs/analysis-schema.md`. La fonction est pure (le document n'est pas modifié) et prend
environ 20 ms pour 4 min de morceau. `transpose_level(level, n, doc=None)` couvre F-NIV-05 : transposition
absolue de -6 à +6 et capodastre recalculé ; sans `doc`, les arpèges sont vidés (avertissement `arpeggios_need_doc`).

## Grille appliquée (cadrage §4)

| | Débutant | Facile | Intermédiaire | Avancé |
|---|---|---|---|---|
| Accords | C A G E D Am Em Dm | + 7e ouverts (A7, D7, E7, G7, B7, C7, Am7, Em7, Dm7, Bm7, maj7 ouverts) ; Fmaj7 au lieu de F | + barrés E/A, sus2/sus4/7sus4, add9 | tout, renversements |
| Plafond de difficulté | 3 | 5 | 7 | aucun |
| Changements | ≤ 1 par mesure | ≤ 2 par mesure | calés sur la noire | comme détecté |
| Rythmique | noires, tout en bas | croches B/H, temps toujours joués | sans doubles croches (syncopes, accents, étouffés gardés) | complet (subdivision 16 seulement s'il y a des doubles croches) |
| Arpège | basse t.1 + accord gratté t.3 | basse + 3 cordes aiguës | motif détecté (p-i-m-a par défaut) | idem, forme réelle |
| Tempo | 60 % | 75 % | 90 % | 100 % |
| Capo (coût par case) | toujours cherché (0,25) | 0,5 | optionnel (1,5) | aucun : l'original n'est pas connu |

## Pipeline des accords (`harmony.py`, `build.py`)
1. `theory.parse_chord` normalise en (fondamentale, qualité, extensions, basse). Un symbole illisible devient `N`,
   avec l'avertissement `unparsed_chords`.
2. La qualité est réduite par `spec.QUALITY_CHAIN` : maj7/add9 deviennent majeur, m7 mineur, 9/11/13 passent par 7
   puis majeur, dim devient mineur, aug majeur. La basse n'est gardée qu'au niveau Avancé.
3. `choose_capo` : pour chaque capo de 0 à 7, coût = Σ difficulté des formes des accords distincts, plus les
   pénalités (substitution +4, réduction supplémentaire +1, capo, transposition 4 + |t|). La tonalité d'origine
   est imposée (transpose = 0) pour jouer avec l'enregistrement.
4. Un accord hors vocabulaire est remplacé par le plus proche. Critères, dans l'ordre : notes communes, même
   fondamentale, relatif, même fonction tonale, diatonique, puis forme la plus facile. Exemples : Bm devient D
   (Débutant) ou Bm7 (Facile).
5. Fusion : chaque case de la grille (mesure, demi-mesure ou temps, d'après `tempo.downbeats`/`beats`) reçoit
   l'accord dominant, puis les cases identiques sont fusionnées. Sans grille : pas de fusion, avertissement `no_beat_grid`.
6. Formes : un Viterbi minimise Σ difficulté + 0,5 × doigts à déplacer.
7. Écart : si plus de 20 % des temps ont une similarité cosinus < 0,5 entre les gabarits de chroma, le niveau
   reçoit l'avertissement `very_simplified`.

Formes à vide (`N`) : `symbol = "N"`, `shape = null`.

## Score de difficulté (`shapes.difficulty`, de 1 à 10)
Le score part du nombre de doigts distincts. On ajoute ensuite :
- +3 pour un barré, ou +1 pour un petit barré non déclaré ;
- +1 par case d'écart au-delà de 3 ;
- +1 si la forme commence à la 7e case ou plus haut ;
- +2 si une corde étouffée se trouve entre deux cordes jouées.

Exemples : C ouvert = 3, F barré = 7. Transition entre deux formes = nombre de doigts à poser ailleurs.

## Données versionnées (`data/`)
- `chord_shapes.json` (372 formes) : 49 formes ouvertes écrites à la main et des gabarits mobiles déclinés sur
  12 fondamentales (barrés E/A, puissance, dim, dim7, m7b5, aug, 6, m6, 9, m9, maj9, 13, add9).
- `strum_patterns.json` : 40 motifs nommés en français (« Folk de base : B B H H B H »). Le nom retenu est celui
  du motif le plus proche (distance de Hamming sur la grille de doubles croches, même signature).
  Convention du balancier (contrat) : pas pair = D, impair = U ; chaque motif est écrit dans la plus petite
  subdivision qui le représente (8 sans double croche). Pour comparer, un motif en croches est réécrit en
  doubles selon la même convention (le « et » devient D).

**Ces fichiers sont générés : ne pas les éditer à la main.** Pour ajouter une forme :
1. Ajouter une ligne `("Symbole", frets, doigts)` à `OPEN_SHAPES`, ou un gabarit à `MOVABLE_TEMPLATES`,
   dans `tools/generate_data.py`. Convention : index 0 = Mi grave, -1 = corde non jouée, doigts 0 à 4.
2. Depuis `engine/`, lancer `.venv/bin/python -m guitarea.levels.tools.generate_data`. Le script vérifie que la
   forme ne joue que des notes de l'accord avec la fondamentale à la basse, puis calcule le score.
3. Une nouvelle forme ouverte n'entre au vocabulaire Débutant ou Facile que si `spec.LevelSpec.allows` l'autorise.
4. Lancer `.venv/bin/pytest -q tests/levels`.

## Hors MVP / limites
- L'arpège note à note issu de la transcription MIDI (`midiRef`) n'est pas utilisé : Avancé applique le motif sur la forme réelle.
- Le capodastre « selon l'original » est inconnu : il vaut 0 au niveau Avancé.
- Un renversement est obtenu en déplaçant la basse sur les cordes 6, 5 ou 4. S'il est injouable, l'accord perd sa basse.
- Une section sans motif rythmique détecté reçoit un motif générique en Débutant et Facile, et aucun motif au-delà.
