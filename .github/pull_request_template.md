## Résumé

<!-- Ce que change cette PR et pourquoi, en quelques lignes. Lot concerné (0 à 4). -->

## Exigences couvertes

<!-- IDs du cadrage : F-IMP-01, F-ANA-02, F-NIV-03, NF-02... Une ligne par exigence, avec « complète » ou « partielle ». -->

- 

## Contrat de données

- [ ] `docs/analysis-schema.md` inchangé
- [ ] ou modifié, avec `fixtures/analysis.sample.json`, `engine/guitarea/schema.py` et `web/src/lib/analysis.ts` mis à jour

## Tests

<!-- Commandes lancées et résultat réel. Indiquer ce qui n'a pas pu être testé. -->

- [ ] `make test-engine` (ruff + pytest)
- [ ] `make test-web` (lint, types, vitest)
- [ ] `cd web && npx playwright test` (e2e, `VITE_USE_FIXTURE=1`)
- [ ] `make bench` si le pipeline d'analyse change (baisse > 2 points = blocage)
- [ ] Vérification manuelle :

## Captures

<!-- Pour toute modification d'interface : captures 375 px et bureau, clair et sombre. Sinon « sans objet ». -->

## Licences ajoutées

<!-- Chaque nouvelle dépendance (pip, npm, modèle, police, action GitHub) avec sa licence, reportée dans NOTICE. -->

| Dépendance | Licence | Ajoutée à NOTICE |
|---|---|---|
| | | |

## Conformité

- [ ] Aucun fichier audio, poids de modèle ni `node_modules` commité
- [ ] Aucun import par lien de streaming (YouTube, Spotify...)
- [ ] Interface : tokens uniquement, icônes Lucide, check-list Pre-Delivery passée
