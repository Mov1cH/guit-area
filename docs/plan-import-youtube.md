# Plan : utiliser une musique YouTube à partir de son lien

Statut : **D-YT1 validée le 01/12/2026** (écoute d'onglet, avec les 6 garde-fous). Lots 9a et 9b codés, avec une première version de la leçon synchronisée (9c).
Contexte : site 100 % navigateur, hébergé sur Vercel (guit-area.vercel.app), 100 % gratuit.
Règles actuelles concernées : `CLAUDE.md` (« Aucun import par lien YouTube/Spotify/streaming, pas de yt-dlp »)
et l'encart du `README.md`. Les phases 2 et 3 ci-dessous exigent de modifier ces règles, donc une décision explicite.

---

## 1. En bref

On **ne télécharge jamais** l'audio d'une vidéo YouTube : c'est interdit par les conditions de YouTube,
juridiquement risqué et techniquement bloqué. Le lien sert à autre chose :

| Phase | Ce que fait le lien | Risque juridique | Effort |
|---|---|---|---|
| 1. Fiche du morceau | Titre, artiste, vignette, liens vers des grilles d'accords publiques, rappel de l'import local | Nul | Faible |
| 2. Écoute de l'onglet | La vidéo joue dans le lecteur YouTube officiel intégré ; Guit Area **écoute** le son de l'onglet pendant la lecture, l'analyse en direct, ne garde que les accords et le tempo | Modéré (zone grise, voir §3.3) | Moyen |
| 3. Leçon synchronisée | La leçon se joue avec le lecteur YouTube (ralenti, boucles), la grille défile en phase | Faible (usage normal du lecteur) | Moyen |
| Repli | Micro du téléphone ou de l'ordinateur pendant la lecture, quand la capture d'onglet n'existe pas | Faible | Faible |

Recommandation : livrer la **phase 1** tout de suite (aucun risque), puis décider en connaissance de cause
pour les phases 2 et 3 (décision D-YT1, §7).

---

## 2. Ce que l'utilisateur vivra (phases 1 à 3)

1. Il colle `https://www.youtube.com/watch?v=…` (ou `youtu.be/…`, `music.youtube.com/…`, `/shorts/…`).
2. Guit Area affiche la fiche : vignette, titre, chaîne, durée.
3. Deux choix :
   - **« J'ai le fichier »** : renvoie vers l'import local existant (meilleure qualité, séparation de la guitare possible).
   - **« Écouter la vidéo »** (Chrome/Edge sur ordinateur) : le lecteur YouTube s'affiche dans la page,
     le navigateur demande l'autorisation de partager l'audio de l'onglet, la vidéo joue en entier,
     la grille d'accords se remplit pendant l'écoute.
4. À la fin : la leçon s'ouvre avec le lecteur YouTube comme source sonore (vitesse 0,25× à 2×, boucles),
   les 4 niveaux et la rythmique comme aujourd'hui. Pas de pistes séparées dans ce mode.
5. La prochaine fois qu'il colle le même lien, l'analyse revient instantanément (cache local, sans audio).

---

## 3. Juridique : ce qui est interdit, ce qui est gris

> Ceci n'est pas un avis d'avocat. Les points marqués « à vérifier » doivent l'être sur les textes à jour.

### 3.1 Télécharger l'audio : interdit, à écarter
- **Conditions d'utilisation de YouTube** : interdiction de télécharger un contenu sauf si YouTube fournit
  un bouton de téléchargement, et de contourner les mesures techniques du service.
- **Droit français** : la copie privée (art. L122-5 CPI) suppose une source licite et ne couvre pas un service
  qui fabrique la copie pour l'utilisateur ; le contournement d'une mesure technique de protection est
  sanctionné (art. L335-3-1 CPI). Les signatures chiffrées des flux YouTube ont été jugées « mesure technique
  efficace » en Allemagne (affaire youtube-dl / Uberspace, 2024, à vérifier).
- **Historique** : fermeture des sites de conversion (YouTube-mp3.org en 2017), retrait temporaire de
  youtube-dl sur GitHub en 2020 à la demande de la RIAA.
- Conséquence pour un projet public sur Vercel : risque de retrait du site, de suspension du compte Vercel
  et du dépôt GitHub. Incompatible avec le cadrage.

### 3.2 Afficher des informations sur le morceau : sans risque
Titre, chaîne, vignette (via oEmbed, sans clé) et liens sortants vers des sites de grilles d'accords :
usage prévu par YouTube. On **ne copie pas** le contenu des sites d'accords (leurs conditions interdisent
le moissonnage) ; on ouvre un lien de recherche dans un nouvel onglet.

### 3.3 Écouter l'onglet pendant la lecture : zone grise, à décider
Arguments pour :
- le son vient du lecteur officiel, la vidéo est réellement vue (vues et publicités comptées pour l'artiste) ;
- aucune protection n'est contournée : c'est une fonction standard du navigateur (`getDisplayMedia`),
  déclenchée et autorisée par l'utilisateur à chaque fois ;
- l'audio reste en mémoire, n'est jamais enregistré, exporté ni envoyé ; seul le résultat est gardé
  (accords, tempo, tonalité : des informations musicales, pas l'œuvre enregistrée).

Arguments contre :
- les conditions de YouTube interdisent de « reproduire » un contenu hors des usages prévus ; une capture,
  même éphémère, est une reproduction temporaire ;
- les règles développeurs des services API YouTube (qui s'appliquent dès qu'on intègre le lecteur IFrame)
  interdisent de séparer ou d'isoler la piste audio d'un contenu (à vérifier sur le texte à jour) ;
- si Guit Area en fait une fonction phare « colle ton lien YouTube », YouTube peut y voir un contournement.

Mesures qui réduisent le risque (toutes obligatoires si la phase 2 est retenue) :
1. **Pas de séparation de sources sur l'audio capté** (pas de Demucs) : on n'isole pas la guitare, on analyse le mélange.
2. **Aucune donnée audio persistée** : ni fichier, ni IndexedDB, ni Cache Storage ; seul le document d'analyse est mis en cache.
3. **Aucun export** d'audio ni de pistes en mode YouTube ; le lecteur YouTube reste visible et lit la vidéo à vitesse normale pendant l'écoute.
4. **Déclaration d'usage personnel** avant chaque écoute (comme pour l'import local).
5. **Interrupteur** (`VITE_FEATURE_YT_CAPTURE`) pour couper la fonction sans redéployer le reste si YouTube le demande.
6. Formulation neutre : « Écouter la vidéo pendant qu'elle joue », jamais « importer » ni « télécharger ».

---

## 4. Blocages techniques (pourquoi le « simple » ne marche pas)

| Approche | Blocage |
|---|---|
| `fetch` du flux depuis le navigateur | CORS : `googlevideo.com` et `youtube.com` refusent les requêtes d'un autre site. |
| Lire l'audio du lecteur intégré (Web Audio) | Le lecteur est une iframe d'un autre domaine : impossible de brancher un `MediaElementSource` dessus. |
| Retrouver l'URL du flux | URL signées et chiffrées (signature + paramètre `n` qui change souvent), jeton « PO token » exigé depuis 2024, liées à l'IP. Casse toutes les quelques semaines. |
| Fonction Vercel avec yt-dlp | Interdit (§3.1), IP de centre de données bloquées par YouTube (« confirmez que vous n'êtes pas un robot »), durée et bande passante des fonctions gratuites limitées. |
| Proxys publics (Invidious, Piped, Cobalt…) | Même problème juridique, instables, et un tiers voit ce que l'utilisateur écoute. |

**Ce qui marche** : la capture de l'onglet (`navigator.mediaDevices.getDisplayMedia({ audio: true, video: true, preferCurrentTab: true })`)
récupère tout le son de l'onglet, y compris celui de l'iframe YouTube.

Limites de la capture d'onglet :
- **Navigateurs** : Chrome et Edge sur ordinateur (case « Partager aussi l'audio de l'onglet »). Firefox ne
  capte pas l'audio d'un onglet ; Safari et les mobiles non plus. Repli : le micro (§5.4).
- **Temps réel** : un morceau de 4 min demande 4 min d'écoute. On en profite : la grille se remplit en direct.
- **Qualité** : flux Opus ~130 kb/s, largement suffisant pour accords, tempo et tonalité.
- **Publicités** : une pub avant la vidéo pollue l'analyse. On ne lance la capture qu'à l'état `PLAYING`
  de la vidéo, et on met en pause la capture si l'état change (pub en cours de vidéo, buffering).
- **Le navigateur affiche une vidéo de l'onglet** (obligatoire pour `getDisplayMedia`) : on coupe la piste vidéo aussitôt.

---

## 5. Architecture proposée

### 5.1 Phase 1 : fiche à partir du lien (zéro risque)
- `web/src/features/youtube/parseUrl.ts` : extrait l'identifiant (11 caractères) de toutes les formes d'URL ; refuse les listes de lecture et les liens non YouTube.
- Métadonnées : `https://www.youtube.com/oembed?url=…&format=json` (sans clé). Si le CORS bloque depuis le navigateur,
  petite fonction Vercel `api/yt-meta.ts` qui ne relaie **que** l'oEmbed (titre, auteur, vignette). Aucune autre requête vers YouTube.
- Optionnel : durée et catégorie via l'API YouTube Data v3 (`videos.list`, 1 unité ; quota gratuit de 10 000 unités/jour),
  clé stockée en variable d'environnement Vercel, jamais dans le front.
- Liens sortants « Chercher la grille sur… » (recherche par « artiste titre ») vers 2 ou 3 sites d'accords, sans moissonnage.
- Bouton « J'ai le fichier » qui ouvre l'import local avec le titre pré-rempli.

### 5.2 Phase 2 : écoute de l'onglet
```
Lecteur YouTube IFrame (officiel, visible)
        │ son de l'onglet
getDisplayMedia (autorisation utilisateur)
        │ MediaStream audio
AudioWorklet « capture » ──► tampon Float32 en mémoire (mono, 22,05 kHz)
        │ blocs de ~10 s
Web Worker existant (web/src/engine/analyze.ts)
        │ analyse progressive : accords, tempo, tonalité
Document d'analyse (docs/analysis-schema.md)  ──► cache IndexedDB par videoId (pas d'audio)
```
- Nouveau point d'entrée `web/src/engine/capture.ts` : `analyzeFromStream(stream, player, onProgress, signal)`,
  qui réutilise `analyzeAudio` sans le décodage de fichier ni le SHA-256.
- Horodatage : au démarrage de chaque bloc, on lit `player.getCurrentTime()` ; les temps du document sont donc ceux de la vidéo.
  Si l'utilisateur avance ou recule dans la vidéo, on coupe le bloc et on recolle à la bonne position.
- Analyse finale sur le tampon complet à la fin de la vidéo, puis **libération immédiate du tampon**.
- Séparation de sources : désactivée à l’origine (§3.3, mesure 1). Levée le 01/12/2026 par le porteur (site à usage personnel, rien de partagé) : si le modèle est en cache, la capture est séparée et les pistes restent dans le navigateur ; la vidéo est alors coupée et la leçon joue les pistes.

### 5.3 Phase 3 : leçon synchronisée
- Adaptateur `YouTubeTransport` qui implémente la même interface que le lecteur audio actuel (`TransportBar`) :
  `play`, `pause`, `seek` (`seekTo`), `rate` (`setPlaybackRate`, 0,25× à 2× par paliers, hauteur conservée par YouTube),
  `currentTime` (interrogé toutes les 50 ms pour faire défiler la grille).
- Boucles A-B : surveillance de `getCurrentTime()` et `seekTo(A)` en fin de boucle (précision ~100 à 250 ms, acceptable pour l'apprentissage).
- `TrackMixer` masqué en mode YouTube (pas de pistes), remplacé par un texte : « Importe le fichier pour isoler la guitare ».

### 5.4 Repli micro
- `getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } })`.
- Marche partout, y compris sur téléphone (la vidéo joue sur un autre appareil ou sur les haut-parleurs).
- Qualité moindre (bruit, pièce) : afficher un indice de confiance plus bas et conseiller le casque débranché, volume moyen.

### 5.5 Contrat de données
Ajout signalé dans `docs/analysis-schema.md` (bloc `source`, rétrocompatible) :
```json
"source": {
  "kind": "file | youtube-tab | microphone",
  "videoId": "dQw4w9WgXcQ",
  "title": "…",
  "channel": "…",
  "capturedAt": "2026-12-01T10:00:00Z"
}
```
Pour les sources capturées, `stems` est vide et l'identifiant de cache devient `yt:<videoId>` au lieu du SHA-256 du fichier.

---

## 6. Options écartées, et pourquoi

| Option | Pourquoi on l'écarte |
|---|---|
| yt-dlp, ytdl-core, youtubei.js côté serveur (fonction Vercel) | Viole les conditions de YouTube et `CLAUDE.md`, contournement de mesure technique, IP Vercel bloquées, risque pour le compte Vercel et le dépôt. |
| Les mêmes outils côté navigateur (WASM) | Bloqués par CORS ; et le même problème juridique. |
| Proxys publics Invidious, Piped, Cobalt | Même problème juridique, instables, fuite de ce que l'utilisateur écoute vers un tiers. |
| Extension de navigateur qui télécharge | Interdit par les règles du Chrome Web Store (téléchargeurs YouTube), et toujours contraire aux conditions YouTube. |
| Renvoyer vers un site « YouTube to MP3 » | Complicité de contrefaçon, sites remplis de pubs malveillantes : à ne jamais afficher. |
| Mode hors ligne de YouTube Premium / Music | Fichiers chiffrés, illisibles par une autre application. |
| Spotify API « audio-features » (tempo, tonalité) | Fermée aux nouvelles applications depuis fin 2024. |
| Moissonner des sites de grilles d'accords | Conditions d'utilisation de ces sites et droit des bases de données ; on se contente de liens. |
| Stocker l'audio capté pour le réécouter | Ce serait une copie de l'œuvre : on garde uniquement l'analyse et on rejoue via le lecteur YouTube. |

---

## 7. Décisions à prendre

- **D-YT1 : capture d'onglet (phases 2 et 3), oui ou non ?**
  Recommandation : **oui, avec les 6 mesures du §3.3**, et la règle de `CLAUDE.md` reformulée en
  « Aucun téléchargement ni import de fichier depuis YouTube/Spotify/streaming, pas de yt-dlp ;
  l'écoute d'onglet via le lecteur officiel est autorisée sans stockage d'audio ».
  Si non : on s'arrête à la phase 1 + le micro.
- **D-YT2 : appel à l'API YouTube Data (durée) ?** Recommandation : non au début, l'oEmbed suffit.
- **D-YT3 : quels sites d'accords en liens sortants ?** À choisir parmi ceux qui ont une URL de recherche stable.

---

## 8. Découpage en lots (après validation)

| Lot | Contenu | Dépend de |
|---|---|---|
| 9a. Lien → fiche | `parseUrl`, oEmbed (+ fonction Vercel si CORS), écran fiche, liens sortants, bouton « J'ai le fichier » | rien |
| 9b. Écoute d'onglet | lecteur IFrame, `getDisplayMedia`, AudioWorklet, `analyzeFromStream`, gestion pubs/seek, déclaration, interrupteur | D-YT1 |
| 9c. Leçon synchronisée | `YouTubeTransport`, boucles A-B, vitesse, masquage du mixeur | 9b |
| 9d. Repli micro | `getUserMedia`, indice de confiance, conseils | 9b (même chaîne d'analyse) |
| 9e. Qualité | tests unitaires `parseUrl` ; e2e Playwright avec flux factice (`--use-fake-ui-for-media-stream`, `--auto-select-tab-capture-source-by-title`) et lecteur YouTube simulé ; aucun appel réel à YouTube en CI | 9a à 9d |

Écrans à concevoir avec les skills UI/UX (`design-system/guit-area/MASTER.md`) : champ lien sur l'accueil,
fiche du morceau, écran d'écoute en direct (grille qui se remplit), états d'erreur (navigateur non compatible,
audio non partagé, pub détectée, vidéo privée ou intégration désactivée par l'auteur).

Aucune nouvelle dépendance prévue (API du navigateur et script officiel du lecteur YouTube) ; `NOTICE`
inchangé, mais les conditions de YouTube API Services devront être citées dans la page « À propos » si la phase 2 est livrée.

## 9. Critères de réussite
- Phase 1 : 100 % des formes d'URL YouTube courantes reconnues ; fiche affichée en moins d'une seconde.
- Phase 2 : sur le jeu de référence (`make bench`), précision des accords en capture d'onglet à moins de 5 points
  de l'import du même morceau en fichier ; aucune donnée audio trouvée dans le stockage du navigateur après analyse (test e2e).
- Phase 3 : dérive grille/vidéo inférieure à 150 ms sur 4 min.
