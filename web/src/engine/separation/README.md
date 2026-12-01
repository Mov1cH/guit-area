# Séparation des sources dans le navigateur (optionnelle)

Module `web/src/engine/separation/` : HTDemucs exporté en ONNX, exécuté par onnxruntime-web
(WebGPU si disponible, sinon WASM) dans le Web Worker d'analyse. Sans modèle en cache, l'analyse
se fait sur le mélange (`meta.backends.separation = "none"`), comme le moteur Python sans Demucs.

## Réglages (variables Vite, à la construction)

| Variable | Rôle |
| --- | --- |
| `VITE_SEPARATION_MODEL_URL` | URL du fichier `.onnx`. Absente : séparation indisponible. |
| `VITE_SEPARATION_MODEL_SIZE_MB` | Taille affichée avant consentement (aucune requête avant l'accord). |
| `VITE_SEPARATION_SOURCES` | Ordre des pistes en sortie (défaut `drums,bass,other,vocals,guitar,piano`, htdemucs_6s ; `drums,bass,other,vocals` pour htdemucs 4 pistes). |
| `VITE_ORT_WASM_PATH` | Dossier même origine des `.wasm` d'onnxruntime-web, si Vite ne les sert pas à côté du bundle. |

## Consentement et réseau

- `separationSupport()` (client.ts) ne fait aucune requête.
- Le modèle n'est téléchargé que par `downloadModel(url, onProgress, signal)`, à appeler après
  l'accord explicite de l'utilisateur (taille affichée). Il est rangé dans Cache Storage
  (`guitarea-models-v1`) ; `deleteCachedModel` le retire.
- Pendant l'analyse, le worker lit le modèle **uniquement** dans le cache (`loadCachedModel`).

## Hébergement du modèle (COOP / COEP)

Le site est servi avec `Cross-Origin-Opener-Policy: same-origin` et
`Cross-Origin-Embedder-Policy: require-corp` (WASM multi-fil). L'hôte du modèle doit donc :

- répondre en CORS : `Access-Control-Allow-Origin: <origine du site>` (ou `*`), y compris aux
  requêtes `HEAD` si `fetchModelSize` est utilisé, et exposer `Content-Length`
  (`Access-Control-Expose-Headers: Content-Length`) pour afficher la progression ;
- ou, à défaut de CORS, envoyer `Cross-Origin-Resource-Policy: cross-origin` (le `fetch` est fait
  en mode `cors`, donc CORS reste la voie à privilégier).
- Le plus simple : servir le modèle depuis la même origine que le site.

## Contrat d'E/S attendu du modèle ONNX

Le STFT n'est pas exportable depuis PyTorch : il est fait en TypeScript (`spectro.ts`, à
l'identique de `HTDemucs._spec/_ispec`, torch.stft `normalized=True`, `center=True`, pad
`reflect`, dernière case de fréquence retirée, 2 trames retirées de chaque côté).

- Entrées (reconnues par leur rang) : signal `[1, 2, 343980]` (rang 3) et spectre CaC
  `[1, 4, 2048, 336]` (rang 4, canaux `[g.re, g.im, d.re, d.im]`).
- Sorties : branche temporelle `[1, S, 2, 343980]` (rang 4) et branche spectrale CaC
  `[1, S, 4, 2048, 336]` (rang 5). Piste = iSTFT(branche spectrale) + branche temporelle.
- La normalisation interne de HTDemucs (moyenne / écart-type du spectre et du signal) doit être
  **dans le graphe** ; la normalisation de `apply.py` (mélange mono) est faite ici.
- Segments de 7,8 s à 44,1 kHz, recouvrement 0,25, poids triangulaires, `shifts = 0`.

## Ce qui est vérifié

- Tests (`separation.test.ts`) avec `fixtures/fake-htdemucs.onnx`, faux modèle sans poids
  (généré par `fixtures/make_fake_models.py`, paquet Python `onnx`) : chaque piste = moitié
  signal / 6 + moitié spectre / 6. La somme des pistes reconstruit le mélange (erreur < 3e-3),
  ce qui valide STFT/iSTFT, découpage, recouvrement, (dé)normalisation et l'exécution
  onnxruntime-web en WASM (Node, un fil).
- Repli sans modèle en cache, annulation, détection des E/S.

## Export du vrai modèle

`make export-model` (après `make install-full`) exporte htdemucs_6s au contrat ci-dessus avec
`engine/tools/export_htdemucs_onnx.py`, vérifie l'ONNX contre PyTorch, et le publie sur Hugging Face
si `HF_REPO` est donné (jeton `HF_TOKEN`). Vérifié le 01/12/2026 avec l'architecture htdemucs_6s et des
poids aléatoires (poids officiels inaccessibles depuis le conteneur) : écart ONNX/PyTorch 1,4e-4,
fichier de 112 Mo, chargement et séparation dans onnxruntime-web WASM sans opérateur manquant,
≈ 3 s de calcul par seconde d'audio sur un seul fil (Node).

## Ce qui reste à valider (réseau vers Hugging Face bloqué ici)

1. Un vrai htdemucs / htdemucs_6s converti en ONNX avec ce contrat d'E/S (par ex. en exportant
   `HTDemucs.forward` sans `_spec/_ispec`) : noms, rangs, ordre des pistes, normalisation
   incluse dans le graphe, longueur fixe 343 980 ; comparer les pistes à `demucs` Python
   (SDR) sur un extrait.
2. Les opérateurs du graphe réel sur WebGPU (certains peuvent retomber sur le CPU) et la
   mémoire (≈ 300 Mo de poids fp32 pour htdemucs_6s ; une version fp16 ou quantifiée est à
   évaluer).
3. Les temps réels : non mesurés sans modèle. Ordre de grandeur attendu : plusieurs minutes en
   WASM pour 4 min d'audio, nettement moins en WebGPU.
4. Le service des `.wasm` d'onnxruntime-web par Vite en production (ou `VITE_ORT_WASM_PATH`),
   et le multi-fil WASM sous COOP/COEP dans un vrai navigateur.
5. Les pistes sont rendues en WAV 16 bits (pas d'Opus dans le navigateur) : ≈ 42 Mo par piste
   stéréo pour 4 min.
