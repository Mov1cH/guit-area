# Guit Area

Outil **gratuit et open source** qui transforme un morceau que tu fournis en leçon de guitare :
il isole la guitare, détecte accords, tempo et rythmique, puis adapte le tout à 4 niveaux
(Débutant, Facile, Intermédiaire, Avancé). Tout tourne **sur ton ordinateur** : ton audio ne sort pas.

> Guit Area ne télécharge rien depuis YouTube, Spotify ou une autre plateforme. Utilise des fichiers
> que tu détiens légalement, pour ton usage personnel. Avec un lien YouTube, la vidéo joue dans le
> lecteur officiel et Guit Area écoute l'onglet pendant la lecture (Chrome ou Edge) : aucun audio
> n'est gardé, seulement la grille d'accords.

## Démarrer
```bash
make install   # venv Python 3.11 + dépendances front
make engine    # moteur sur http://localhost:8000
make web       # interface sur http://localhost:5173
# ou tout en Docker :
make dev
```
Séparation de pistes (Demucs) et transcription (Basic Pitch) : `make install-full` (voir ci-dessous).
Sans elles, le moteur fonctionne en mode dégradé : pas d'isolation de la guitare, analyse sur le mix,
pas de motif d'arpège.

## Installer sur Mac (pas à pas)
Testé pour macOS 13+ ; Apple Silicon (M1 à M4) recommandé : Demucs y tourne sur le GPU (Metal/MPS).

1. **Outils de base** (Terminal) : installer [Homebrew](https://brew.sh) puis
   ```bash
   xcode-select --install          # outils en ligne de commande (git, make)
   brew install python@3.11 ffmpeg node
   ```
2. **Récupérer le projet** puis, dans son dossier :
   ```bash
   make install-full
   ```
   Cela crée `engine/.venv`, installe PyTorch (roues officielles macOS, MPS inclus), Demucs, Basic Pitch,
   les dépendances de l'interface, puis télécharge les poids Demucs `htdemucs_6s` (~80 Mo, une seule fois,
   dans `~/.cache/torch/hub/checkpoints/`). Compter 5 à 10 minutes et ~3 Go.
3. **Vérifier** :
   ```bash
   engine/.venv/bin/python -m guitarea.models status
   ```
   On doit lire « poids présents » et « Périphérique de calcul : mps » (Apple Silicon) ou « cpu ».
4. **Lancer** dans deux terminaux : `make engine` puis `make web`, et ouvrir http://localhost:5173.

Bon à savoir :
- **Hors ligne / téléchargement bloqué** : `make models` (ou `python -m guitarea.models download`) affiche
  l'adresse du fichier de poids et le dossier où le copier à la main. Sans poids, l'analyse fonctionne sans
  séparation : rien n'est téléchargé en cachette pendant une analyse.
- **Choisir le périphérique** : `GUITAREA_DEVICE=cpu make engine` (ou `mps`, `cuda`). Par défaut :
  cuda > mps > cpu, avec repli automatique sur le CPU si le GPU échoue.
- **Mac Intel** : PyTorch ne publie plus de roues récentes pour Intel ; si l'installation échoue, installer
  `pip install "torch==2.2.2" "torchaudio==2.2.2" "numpy<2"` dans `engine/.venv` puis relancer
  `make install-full`. Le calcul se fait alors sur le CPU (plus lent : quelques minutes par morceau).
- Linux avec carte NVIDIA : `make install-full TORCH_INDEX=https://download.pytorch.org/whl/cu124`.

## Documentation
- `docs/lots.md` : découpage du MVP
- `docs/analysis-schema.md` : contrat moteur ↔ interface
- `CLAUDE.md` : règles de développement (design, tokens, conformité)

## Licence
AGPL-3.0. Licences des composants tiers : `NOTICE`.
