# Découpage du MVP en lots

MVP (cadrage §7) : importer un MP3 pop/rock, obtenir en < 5 min la guitare isolée, la grille d'accords
et le motif rythmique, choisir l'un des 4 niveaux, jouer en boucle au ralenti.
Exigences : toutes les « Doit » de M1, M2, M3, M5, M6 + F-ARP-02 et F-ARP-03.

Chaque lot = une branche `lot/<n>-<nom>` = une pull request. Le contrat commun est
`docs/analysis-schema.md` ; aucun lot ne le modifie sans le signaler dans sa PR.

| Lot | Rôle | Branche | Répertoires | Exigences |
|---|---|---|---|---|
| 0. Fondations | Architecte / lead | `main` | racine, `docs/`, `fixtures/` | CLAUDE.md, contrat, licences, Makefile, Compose |
| 1. Moteur audio | Backend audio | `lot/1-moteur-audio` | `engine/guitarea/` (hors `levels/`), `engine/Dockerfile` | F-IMP-01/02/05, F-ANA-01/02/03/04/07/08, F-RYT-01, F-ARP-02 (motif), API |
| 2. Adaptation par niveau | Pédagogie | `lot/2-niveaux` | `engine/guitarea/levels/` | F-NIV-01..05, F-RYT-02 (données), F-ARP-02/03 (tablature) |
| 3. Interface | Frontend / UX | `lot/3-interface` | `web/`, `design-system/` | F-IMP-01/02, F-ANA-08, F-RYT-02/03, F-NIV-01/04/05, F-LEC-01..05, NF-04 |
| 4. Qualité | QA / tests | `lot/4-qualite` | `.github/`, `engine/bench/`, `web/e2e/` | CI, banc mir_eval, e2e Playwright, NF-02 mesuré |

## Ordre et dépendances
1. Lot 0 sur `main` (contrat figé).
2. Lots 1, 2, 3, 4 en parallèle, chacun contre le contrat et `fixtures/analysis.sample.json`.
3. Intégration : fusion 2 → 1 → 3 → 4, puis passe QA de bout en bout.

## Interfaces entre lots
- Lot 1 appelle `guitarea.levels.build_levels(doc: dict) -> dict` (fourni par le lot 2) pour remplir `levels`.
  Tant que le lot 2 n'est pas fusionné, le lot 1 renvoie `levels: {}`.
- Lot 3 lit uniquement l'API décrite dans le contrat ; en dev sans moteur, il charge la fixture (`VITE_USE_FIXTURE=1`).
- Lot 4 teste le moteur avec de l'audio synthétique généré (aucun fichier audio commité).

## Hors MVP (roadmap)
Structure fine (F-ANA-05), transcription MIDI complète (F-ANA-06), export PDF (F-LEC-06), test de niveau (F-NIV-06),
micro/accordeur, démo hébergée, Tauri.
