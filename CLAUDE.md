# Guit Area
Outil gratuit d'apprentissage de la guitare. Cadrage complet : https://claude.ai/artifact/MSWwMeww5iwfk1Md4mohve
Découpage du MVP en lots : docs/lots.md. Contrat de données : docs/analysis-schema.md.

## Stack
React 18 + TS + Vite + Tailwind + shadcn/ui (front, `web/`) ;
Python 3.11 + FastAPI + Demucs + madmom + Basic Pitch (moteur, `engine/`).

## Design (obligatoire)
- Lire design-system/guit-area/MASTER.md avant tout travail d'interface.
- Skills : ui-ux-pro-max (direction, revue UX), ui-styling (composants),
  design-system (tokens), brand (textes), design (logo, icônes).
- Aucune valeur brute de couleur ou d'espacement : variables de tokens uniquement
  (source de vérité : web/src/styles/tokens.css).
- Icônes Lucide uniquement, jamais d'emoji. Check-list Pre-Delivery avant de livrer un écran.

## Conformité (obligatoire)
- Aucun téléchargement ni import de fichier depuis YouTube/Spotify/streaming, pas de yt-dlp ni de proxy.
  Seule exception (décision du 01/12/2026) : l'écoute de l'onglet pendant la lecture dans le lecteur
  YouTube officiel (docs/plan-import-youtube.md §3.3). Décision du porteur (01/12/2026, site à usage personnel) :
  séparation des pistes autorisée sur cette capture, pistes gardées dans le navigateur uniquement.
- Déclaration d'usage personnel avant chaque analyse. Audio traité en local.
- Toute nouvelle dépendance : licence ajoutée dans NOTICE.

## Tokens (obligatoire)
- Lire par plage, chercher avec Grep, ne pas relire après édition.
- Ignorer : *.wav *.mp3 *.opus models/ stems/ node_modules/ dist/
- Pas de sous-agent sans demande. Diffs plutôt que réécritures.
- Relancer seulement les tests en échec ; suite complète avant fusion.
- Réponses : résultat + fichiers + prochaine étape.

## Commandes
make dev | make test | make bench (jeu de référence accords)
