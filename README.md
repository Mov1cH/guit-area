# Guit Area

Outil **gratuit et open source** qui transforme un morceau que tu fournis en leçon de guitare :
il isole la guitare, détecte accords, tempo et rythmique, puis adapte le tout à 4 niveaux
(Débutant, Facile, Intermédiaire, Avancé). Tout tourne **sur ton ordinateur** : ton audio ne sort pas.

> Guit Area n'importe aucun lien YouTube, Spotify ou autre plateforme. Utilise uniquement des
> fichiers que tu détiens légalement, pour ton usage personnel.

## Démarrer
```bash
make install   # venv Python 3.11 + dépendances front
make engine    # moteur sur http://localhost:8000
make web       # interface sur http://localhost:5173
# ou tout en Docker :
make dev
```
Séparation de pistes (Demucs) : `pip install -e "engine[separation]"`. Sans elle, le moteur fonctionne
en mode dégradé (pas d'isolation de la guitare).

## Documentation
- `docs/lots.md` : découpage du MVP
- `docs/analysis-schema.md` : contrat moteur ↔ interface
- `CLAUDE.md` : règles de développement (design, tokens, conformité)

## Licence
AGPL-3.0. Licences des composants tiers : `NOTICE`.
