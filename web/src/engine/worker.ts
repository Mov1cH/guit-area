/// <reference lib="webworker" />
/** Web Worker d'analyse : aucune requête réseau, le modèle de séparation est lu en Cache Storage. */
import { createWorkerHandler, type WorkerRequest } from './worker-core';

const scope = self as unknown as DedicatedWorkerGlobalScope;
const handle = createWorkerHandler((msg, transfer) => scope.postMessage(msg, transfer ?? []));
scope.onmessage = (e: MessageEvent<WorkerRequest>) => void handle(e.data);
