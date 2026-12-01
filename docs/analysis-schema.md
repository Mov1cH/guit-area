# Contrat de données — document d'analyse (schemaVersion 1)

Ce fichier est le **contrat** entre le moteur (`engine/`) et l'interface (`web/`).
Toute modification passe par une PR qui met à jour ce fichier, `fixtures/analysis.sample.json`,
les modèles Pydantic (`engine/guitarea/schema.py`) et les types TS (`web/src/lib/analysis.ts`).

Conventions :
- Temps en secondes (float). Confiances entre 0 et 1.
- Accords en notation anglo-saxonne (`C`, `F#m`, `Bb7`, `C/G`). `N` = pas d'accord.
- Cordes : tableaux de 6 valeurs, **index 0 = 6e corde (Mi grave)**, index 5 = 1re corde (Mi aigu).
  Case `-1` = corde non jouée, `0` = à vide. Ex. Do majeur : `[-1,3,2,0,1,0]`.
- Rythmique : une mesure découpée en `subdivision` pas (8 = croches, 16 = doubles en 4/4).
  `pattern` contient un caractère par pas : `D` coup bas, `U` coup haut, `x` étouffé, `-` rien.
  Convention du balancier : le pas pair (temps, contretemps) = `D`, le pas impair = `U`.
  Un motif sans double croche est écrit en **subdivision 8** (temps = `D`, « et » = `U`, ex. `D-DU-UDU`) ;
  la subdivision 16 est réservée aux motifs en doubles (« e »/« a » = `U`, ex. `D-DUD-DUD-DUD-DU`).
- Identifiants : `<hash>` = empreinte SHA-256 hexadécimale (64 caractères) du fichier importé.
  `song.id` vaut `sha256:<hash>` ; `songId` (jobs), `id` de `/api/songs` et toutes les URL utilisent
  le `<hash>` seul. Les routes acceptent aussi la forme `sha256:<hash>`.
- Niveaux : `beginner`, `easy`, `intermediate`, `advanced` (touches 1 à 4).

## Document

```jsonc
{
  "schemaVersion": 1,
  "song": { "id": "sha256:<hex>", "title": "string", "durationSec": 241.3 },
  "stems": [ { "name": "vocals|drums|bass|guitar|piano|other", "url": "/api/songs/<hash>/stems/guitar" } ],
  "source": { "kind": "file|youtube-tab", "videoId": "dQw4w9WgXcQ", "channel": "string", "capturedAt": "ISO 8601" },
  "tempo": { "bpm": 96, "timeSignature": "4/4", "beats": [0.42], "downbeats": [0.42] },
  "key": { "tonic": "G", "mode": "major|minor", "confidence": 0.81 },
  "sections": [ { "label": "intro|verse|chorus|bridge|outro|section", "start": 0, "end": 12.4 } ],
  "chords": [ { "start": 12.4, "end": 14.9, "symbol": "Em7", "confidence": 0.74, "userEdited": false } ],
  "rhythm": [ { "sectionIndex": 0, "subdivision": 8, "pattern": "D-DU-UDU", "accents": [0, 4], "style": "strum" } ],
  "arpeggios": [ { "sectionIndex": 1, "pickingPattern": "p-i-m-a-m-i", "midiRef": "guitar.mid" } ],
  "levels": { "beginner": Level, "easy": Level, "intermediate": Level, "advanced": Level },
  "meta": { "engineVersion": "0.1.0", "analysisSec": 182.4,
            "backends": { "separation": "demucs:htdemucs_6s", "beats": "librosa", "chords": "librosa-hmm",
                          "arpeggios": "basic-pitch", "levels": "guitarea.levels" } }
}
```

`rhythm[].style` (F-ARP-01, ajout rétrocompatible, optionnel) : `strum` (section grattée), `arpeggio`
(section jouée en arpèges) ou `null`/absent si indéterminé (trop peu d'attaques). Le `pattern` donne
toujours les positions d'attaque ; en arpège, le doigté est dans `arpeggios[]`.

`sections[].label` (F-ANA-05) : `chorus` = bloc répété le plus répété et le plus fort ; `verse` = autre bloc
répété apparaissant le plus tôt ; `intro`/`outro` = bloc unique en tête/fin ; `bridge` = bloc unique après
le premier refrain ; `section` = le reste.

`meta.backends` (dictionnaire ouvert, valeurs informatives) :
- `separation` : `demucs:htdemucs_6s` ou `none` (pas de séparation : seul le stem `other` = mix est fourni) ;
  `device` : `cuda`, `mps` ou `cpu` quand Demucs a tourné ;
- `style` : `basic-pitch` (notes transcrites) ou `onset-polyphony` (analyse des attaques) ;
- `beats` : `librosa` ou `madmom` ; `chords` : `librosa-hmm` ;
- `arpeggios` : `basic-pitch` ou `none` (`arpeggios: []`) ;
- `levels` : `guitarea.levels`, `none` (module absent) ou `error` (échec : `levels: {}`).

## Level

```jsonc
{
  "capo": 2,               // position de capodastre conseillée (0 = aucun)
  "transpose": 0,          // demi-tons appliqués (-6..+6)
  "defaultTempoPct": 60,   // 60 / 75 / 90 / 100
  "chords": [ {
    "start": 12.4, "end": 14.9,
    "symbol": "Em",                 // symbole joué (formes, relatif au capo)
    "soundingSymbol": "F#m",        // ce qui sonne réellement
    "sourceSymbol": "F#m7",         // accord détecté d'origine
    "shape": { "name": "Em", "frets": [0,2,2,0,0,0], "fingers": [0,2,3,0,0,0], "barre": null, "difficulty": 1 }
  } ],                      // shape = null pour `N` (pas d'accord)
  "rhythm": [ { "sectionIndex": 0, "subdivision": 8, "pattern": "D-D-D-D-", "accents": [0], "name": "Noires" } ],
  "arpeggios": [ { "sectionIndex": 1, "picking": "p-i-m-a", "subdivision": 8,
                   "notes": [ { "step": 0, "string": 6, "fret": 0, "finger": "p" } ] } ],
  "warnings": [ "very_simplified" ]
}
```

`notes[].string` : numérotation guitariste, 1 = Mi aigu, 6 = Mi grave.
`barre` : `{ "fret": 1, "fromString": 6, "toString": 1 }` ou `null`.
`warnings` (liste ouverte) : `very_simplified` (grille fortement simplifiée), `no_beat_grid` (pas de temps
détectés), `unparsed_chords` (symboles non reconnus, ignorés), `arpeggios_need_doc` (arpèges non calculés
faute de document complet).

## API du moteur

| Méthode | Route | Rôle |
|---|---|---|
| POST | `/api/jobs` | multipart `file` + champ `personalUseConfirmed=true` → `{ "jobId", "songId" }` (`songId` = hash). Si en cache : job directement `done`. 400 si la case n'est pas cochée, 413 si > 100 Mo ou > 15 min, 415 si format refusé/DRM. |
| GET | `/api/jobs/{id}` | `{ id, status: queued|running|done|error|cancelled, progress: 0..1, etaSec, songId, error, steps: [{ name, status: pending|running|done|skipped|error, progress }] }` |
| GET | `/api/jobs/{id}/events` | même contenu en Server-Sent Events (optionnel) |
| DELETE | `/api/jobs/{id}` | annuler |
| GET | `/api/songs` | liste `{ id, title, durationSec, createdAt }` |
| GET | `/api/songs/{hash}` | document d'analyse complet |
| GET | `/api/songs/{hash}/stems/{name}` | piste audio (Opus/OGG, repli WAV) |
| PATCH | `/api/songs/{hash}/chords` | `{ index, symbol }` → document mis à jour (`userEdited: true`, niveaux régénérés) ; 422 si symbole ou index invalide |
| DELETE | `/api/songs/{hash}` | suppression du morceau et de ses pistes (204) |
| GET | `/api/health` | `{ status, engineVersion, separation, separationReady, transcription }` (Demucs installé / poids présents, Basic Pitch installé) |

Étapes (`steps[].name`) dans l'ordre : `decode`, `separate`, `tempo`, `key`, `chords`, `rhythm`, `arpeggios`, `levels`, `encode`.

Erreurs : corps JSON `{ "detail": "message lisible", "code": "..." }`. Codes d'import :
`too_large`, `too_long`, `drm`, `unsupported_format`, `unreadable`, `decode_failed`
(`code` peut manquer pour les erreurs génériques 400/404/422 de FastAPI, où `detail` reste présent).

### `source` (optionnel, ajouté le 01/12/2026)
Absent ou `kind: "file"` : morceau importé. `kind: "youtube-tab"` : vidéo écoutée dans le lecteur YouTube
officiel (navigateur uniquement). Dans ce cas `song.id` vaut `youtube-<videoId>`, `stems` est vide (aucun
audio gardé) et la leçon joue le son via le lecteur YouTube. Voir docs/plan-import-youtube.md.
