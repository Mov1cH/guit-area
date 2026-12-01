/// <reference types="vite/client" />
interface ImportMetaEnv {
  /** URL du modèle htdemucs converti en ONNX (hôte avec CORS, cf. README de ce dossier). */
  readonly VITE_SEPARATION_MODEL_URL?: string;
  /** Taille affichée avant consentement, en Mo (évite une requête avant l'accord). */
  readonly VITE_SEPARATION_MODEL_SIZE_MB?: string;
  /** Ordre des pistes en sortie du modèle, séparées par des virgules. */
  readonly VITE_SEPARATION_SOURCES?: string;
  /** Dossier (même origine) des fichiers .wasm d'onnxruntime-web. */
  readonly VITE_ORT_WASM_PATH?: string;
}
