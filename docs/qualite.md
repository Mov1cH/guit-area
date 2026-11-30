# Qualité et tests

Stratégie de test de Guit Area (lot 4), d'après le cadrage §3 « Qualité et tests » et §7 (phases et critères de sortie).

## Stratégie

| Niveau | Outil | Ce qui est vérifié | Où |
|---|---|---|---|
| Unitaire moteur | pytest | modules du pipeline, schéma, API | `engine/tests/` (lots 1 et 2) |
| Banc de mesure | mir_eval | justesse de l'analyse sur un jeu annoté, temps d'analyse (NF-02) | `engine/bench/`, `engine/tests/test_bench*.py` |
| Unitaire interface | Vitest | composants, logique de lecture, types du contrat | `web/src/**` (lot 3) |
| Bout en bout | Playwright + axe-core | parcours accueil et Apprendre sur la démo, accessibilité (NF-04), mobile 375 px | `web/e2e/` |
| Statique | ruff, ESLint, tsc, actionlint | style, types, workflows | CI |

Principes :
- **Aucun audio commité.** Le jeu de référence est synthétisé à la demande, de façon déterministe (graine fixe), dans `data/bench/synth/` (gitignoré).
- **Le contrat fait foi.** Le banc lit le document d'analyse (`docs/analysis-schema.md`) renvoyé par `guitarea.pipeline.analyze_file`, les tests e2e n'utilisent que les `data-testid` du contrat agents.
- **Une baisse de plus de 2 points bloque la fusion** (cadrage §3) : le job `bench` échoue si une métrique surveillée descend de plus de 2 points sous `engine/bench/baseline.json`.
- Les traitements longs (Demucs, jeu complet) tournent en CI ou en local, jamais dans la boucle de conversation.

## Lancer chaque suite

Prérequis : `make install` (venv `engine/.venv` et `web/node_modules`).

```bash
# Moteur : lint + tests (dont les tests du banc, sans moteur grâce à un analyseur factice)
cd engine && .venv/bin/ruff check . && .venv/bin/pytest -q
.venv/bin/pytest -q tests/test_bench_synth.py tests/test_bench_run.py   # banc seul (~5 s)

# Banc de mesure (moteur du lot 1 requis)
make bench                                                  # jeu synthétique (30) + jeu réel s'il existe
cd engine && .venv/bin/python -m bench.run --only-synth --limit 10   # comme la CI
.venv/bin/python -m bench.run --only-real -v                # uniquement vos morceaux annotés
.venv/bin/python -m bench.synth --n 30                      # générer seulement l'audio + annotations

# Contrôle du banc sans moteur
.venv/bin/python -m bench.run --only-synth --analyzer bench.fake:perfect_analyzer   # 100 % attendu
.venv/bin/python -m bench.run --only-synth --analyzer bench.naive:naive_analyzer    # témoin librosa

# Interface
cd web && npm run lint && npm run typecheck && npm test -- --run && npm run build

# Bout en bout (construit en VITE_USE_FIXTURE=1 puis lance vite preview)
cd web && npx playwright install chromium && npx playwright test
npx playwright test e2e/a11y.spec.ts        # une seule suite
E2E_BASE_URL=http://127.0.0.1:5173 npx playwright test   # contre un serveur déjà lancé
```

Variables utiles : `GUITAREA_BENCH_CACHE` (cache synthétique), `GUITAREA_BENCH_REAL` (jeu réel),
`E2E_SKIP_BUILD=1` (ne pas reconstruire), `E2E_PORT`, `E2E_CHROMIUM_PATH` (Chromium déjà installé).

### Options de `python -m bench.run`

| Option | Effet |
|---|---|
| `--limit N` | N premiers morceaux de chaque jeu (le synthétique est stable : les 10 premiers sont toujours les mêmes) |
| `--only-synth` / `--only-real` | un seul jeu |
| `--separation auto\|on\|off` | `use_separation` passé au moteur (`auto` = Demucs s'il est installé) |
| `--json PATH` | résultats détaillés par morceau (défaut `data/bench/results/latest.json`) |
| `--baseline PATH`, `--tolerance 2` | référence et tolérance de la porte de régression |
| `--update-baseline` | réécrit la référence avec les résultats du run |
| `--max-sec-per-min S` | échoue si l'analyse dépasse S secondes par minute d'audio (NF-02 : 75) |
| `--analyzer module:fonction` | autre analyseur (défaut `guitarea.pipeline:analyze_file`) |

Codes de sortie : 0 OK, 1 régression ou budget NF-02 dépassé, 2 configuration (moteur introuvable, jeu vide).

## Métriques du banc

| Métrique | Calcul | Porte |
|---|---|---|
| `chords_majmin` | recouvrement pondéré par la durée (WCSR) mir_eval, vocabulaire maj/min | oui |
| `chords_sevenths` | idem, vocabulaire avec septièmes | oui |
| `beat_f` | F-mesure des temps (±70 ms, 5 premières secondes ignorées) | oui |
| `tempo_acc1` | % de morceaux à ±4 % du tempo ; `tempo_acc2` tolère ×2, ×3, ½, ⅓ | oui (acc1) |
| `tempo_err_pct` | erreur relative moyenne du tempo | non |
| `key_exact`, `key_mirex` | tonalité exacte ; score MIREX (quinte 0,5, relative 0,3, parallèle 0,2) | oui (mirex) |
| `sec_per_audio_min` | temps d'analyse / minute d'audio (NF-02) | non (sauf `--max-sec-per-min`) |

Un plantage de l'analyse compte 0 sur le morceau. Le temps NF-02 dépend de la machine : la CI (2 cœurs, sans GPU,
sans Demucs) le mesure à titre indicatif ; la vérification NF-02 se fait sur un CPU 4 cœurs avec
`--separation on --max-sec-per-min 75`.

## Jeu synthétique

`bench/synth.py` génère 30 morceaux de 20 à 40 s : tempos 70-160 BPM, mesures 4/4 et 3/4, 15 tonalités
(10 toniques, majeur et mineur), progressions maj/min/7/maj7/m7 ; guitare en Karplus-Strong (accords grattés, coups bas
et hauts), basse additive, batterie simple. Pour chaque morceau : `<id>.wav`, `<id>.lab` (accords Harte),
`<id>.beats` (temps et position dans la mesure), `<id>.json` (tout, dont tempo et tonalité). Changer le
générateur change `specHash` et invalide le cache ; il faut alors réinitialiser la référence.

Repères mesurés le 30/11/2026 sur le jeu complet : analyseur parfait 100 % partout ; témoin naïf librosa
(`bench.naive`) majmin 85,1 %, septièmes 57,1 %, temps F 98,2 %, tempo ±4 % 100 %, tonalité exacte 40 %.
Le jeu synthétique est plus facile que la vraie musique : il sert à détecter les régressions, pas à annoncer une
précision. La cible « accords ≥ 70 % majmin » se juge sur le jeu réel.

## Ajouter un morceau réel annoté

Le dossier `data/bench/real/` est gitignoré : rien n'y est publié. N'y placez que des morceaux que vous avez le
droit d'utiliser (achat personnel, enregistrement maison, titre sous licence libre).

1. Copier l'audio : `data/bench/real/mon-titre.mp3` (mp3, wav, flac, ogg, m4a, opus).
2. Annoter les accords dans `data/bench/real/mon-titre.lab`, format Isophonics / Harte, une ligne par accord :
   ```
   0.000000	1.250000	N
   1.250000	3.800000	E:min
   3.800000	6.300000	C:maj
   6.300000	8.800000	G:maj/3
   8.800000	11.300000	D:7
   ```
   Qualités usuelles : `maj`, `min`, `7`, `maj7`, `min7`, `dim`, `aug`, `sus2`, `sus4`, `hdim7` ; basse en degré
   (`/3`, `/5`, `/b7`). `N` = pas d'accord. Un label illisible est remplacé par `X` (ignoré). Les fichiers
   `.lab` des jeux Isophonics (Beatles, Queen, Carole King) s'utilisent tels quels, avec le même nom que l'audio.
3. Optionnel, temps : `mon-titre.beats` (ou `.beats.lab`), une ligne `temps [position]` par temps.
   Sans fichier de temps, la F-mesure n'est pas calculée pour ce morceau ; le tempo est alors déduit de `.json`.
4. Optionnel, tonalité : `mon-titre.key.lab` (Isophonics : `0.0 180.0 Key E:minor`) ou `mon-titre.json`
   `{"bpm": 120, "key": "E minor"}`.
5. Lancer `cd engine && .venv/bin/python -m bench.run --only-real -v`.

Astuce : Sonic Visualiser ou Audacity (pistes d'étiquettes, export texte) produisent ce format.
La référence `real:N` n'est pas commitée (elle dépend de vos fichiers) : utilisez `--baseline` vers un fichier
local, par exemple `--baseline ../data/bench/baseline-real.json --update-baseline`.

## Référence de régression

`engine/bench/baseline.json` contient une entrée par suite (`synth:10` pour la CI, `synth:30` pour `make bench`).
Les valeurs sont `null` tant que le moteur n'est pas intégré : pas de porte. Après intégration du lot 1 :

```bash
cd engine
.venv/bin/python -m bench.run --only-synth --limit 10 --separation off --update-baseline
.venv/bin/python -m bench.run --only-synth --separation off --update-baseline
git add bench/baseline.json   # dans la PR qui justifie le changement
```

Une amélioration se committe en mettant à jour la référence ; une baisse volontaire doit être justifiée dans la PR.

## CI (`.github/workflows/ci.yml`)

| Job | Quand | Contenu |
|---|---|---|
| `detect` | toujours | quels répertoires existent (`hashFiles`), `engine/**` modifié ? |
| `engine` | `engine/pyproject.toml` présent | Python 3.11, FFmpeg, `pip install -e "engine[dev]"`, ruff, pytest |
| `web` | `web/package.json` présent | Node 22, `npm ci`, lint, typecheck, vitest, build |
| `e2e` | `web/playwright.config.ts` et `web/e2e/*.spec.ts` présents, après `web` | Chromium, build `VITE_USE_FIXTURE=1`, `vite preview`, Playwright |
| `bench` | `engine/**` modifié, après `engine` | jeu synthétique `--limit 10` ; porte 2 points si `guitarea/pipeline` existe, sinon analyseur témoin sans porte |

Caches pip, npm et du jeu synthétique ; un seul run par branche ou PR (`concurrency`). Dépendances suivies par
Dependabot (pip, npm, actions).

## Critères de sortie

Cadrage §7 :

| Phase | Critère de sortie | Vérification |
|---|---|---|
| 0. Fondations | Banc de mesure qui tourne en CI | job `bench` vert |
| 1. Prototype d'analyse | Accords ≥ 70 % majmin ; titre de 4 min analysé en < 5 min sur CPU | `bench.run` sur le jeu réel (`chords_majmin`), `--max-sec-per-min 75` sur CPU 4 cœurs |
| 2. MVP apprentissage | 5 testeurs de niveaux différents jouent un morceau en entier | test utilisateur, hors CI |

MVP (docs/lots.md) prêt à fusionner quand :
- CI verte : `engine`, `web`, `e2e`, `bench` sans régression > 2 points ;
- e2e : import gardé par la déclaration d'usage personnel, refus des formats non audio, écran Apprendre complet
  (accord courant, niveaux 1-4 clavier et souris, Espace, boucle L, vitesse 50-100 %) ;
- NF-04 : 0 violation axe sérieuse ou critique sur l'accueil et l'écran Apprendre, navigation au clavier ;
  pas de défilement horizontal à 375 px ;
- NF-02 mesuré et consigné dans la PR d'intégration (s par minute d'audio, machine utilisée) ;
- passe QA manuelle de bout en bout sur un vrai MP3 pop/rock (import, guitare isolée, grille, rythmique, 4 niveaux,
  boucle au ralenti).
