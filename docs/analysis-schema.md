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
- Niveaux : `beginner`, `easy`, `intermediate`, `advanced` (touches 1 à 4).

## Document

```jsonc
{
  "schemaVersion": 1,
  "song": { "id": "sha256:<hex>", "title": "string", "durationSec": 241.3 },
  "stems": [ { "name": "vocals|drums|bass|guitar|piano|other", "url": "/api/songs/<hash>/stems/guitar" } ],
  "tempo": { "bpm": 96, "timeSignature": "4/4", "beats": [0.42], "downbeats": [0.42] },
  "key": { "tonic": "G", "mode": "major|minor", "confidence": 0.81 },
  "sections": [ { "label": "intro|verse|chorus|bridge|outro|section", "start": 0, "end": 12.4 } ],
  "chords": [ { "start": 12.4, "end": 14.9, "symbol": "Em7", "confidence": 0.74, "userEdited": false } ],
  "rhythm": [ { "sectionIndex": 0, "subdivision": 8, "pattern": "D-DU-UDU", "accents": [0, 4] } ],
  "arpeggios": [ { "sectionIndex": 1, "pickingPattern": "p-i-m-a-m-i", "midiRef": "guitar.mid" } ],
  "levels": { "beginner": Level, "easy": Level, "intermediate": Level, "advanced": Level },
  "meta": { "engineVersion": "0.1.0", "analysisSec": 182.4, "backends": { "separation": "demucs:htdemucs_6s", "chords": "librosa-hmm" } }
}
```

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
  } ],
  "rhythm": [ { "sectionIndex": 0, "subdivision": 8, "pattern": "D-D-D-D-", "accents": [0], "name": "Noires" } ],
  "arpeggios": [ { "sectionIndex": 1, "picking": "p-i-m-a", "subdivision": 8,
                   "notes": [ { "step": 0, "string": 6, "fret": 0, "finger": "p" } ] } ],
  "warnings": [ "very_simplified" ]
}
```

`notes[].string` : numérotation guitariste, 1 = Mi aigu, 6 = Mi grave.
`barre` : `{ "fret": 1, "fromString": 6, "toString": 1 }` ou `null`.

## API du moteur

| Méthode | Route | Rôle |
|---|---|---|
| POST | `/api/jobs` | multipart `file` + champ `personalUseConfirmed=true` → `{ "jobId", "songId" }` (`songId` = hash). Si en cache : job directement `done`. 400 si la case n'est pas cochée, 413 si > 100 Mo, 415 si format refusé/DRM. |
| GET | `/api/jobs/{id}` | `{ id, status: queued|running|done|error|cancelled, progress: 0..1, etaSec, songId, error, steps: [{ name, status, progress }] }` |
| GET | `/api/jobs/{id}/events` | même contenu en Server-Sent Events (optionnel) |
| DELETE | `/api/jobs/{id}` | annuler |
| GET | `/api/songs` | liste `{ id, title, durationSec, createdAt }` |
| GET | `/api/songs/{hash}` | document d'analyse complet |
| GET | `/api/songs/{hash}/stems/{name}` | piste audio (Opus/OGG, repli WAV) |
| PATCH | `/api/songs/{hash}/chords` | `{ index, symbol }` → document mis à jour (`userEdited: true`, niveaux régénérés) |
| DELETE | `/api/songs/{hash}` | suppression du morceau et de ses pistes |

Étapes (`steps[].name`) dans l'ordre : `decode`, `separate`, `tempo`, `key`, `chords`, `rhythm`, `arpeggios`, `levels`, `encode`.
