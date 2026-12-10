/** Best-effort worker bridge; it always has a deterministic synchronous fallback. */
import * as Comlink from 'comlink';
import { generateTerrainChunk } from '../worldgen.js';

type TerrainWorkerApi = {
  generateChunk(seed: number, chunkX: number, chunkZ: number): Promise<ArrayBuffer>;
};

type RemoteTerrainWorker = Comlink.Remote<TerrainWorkerApi>;
let workerRemote: RemoteTerrainWorker | null = null;
let workerInstance: Worker | null = null;
let workerUnavailable = false;
const TERRAIN_WORKER_TIMEOUT_MS = 1400;

function timeoutAfter<T>(promise: Promise<T>, timeoutMs: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = globalThis.setTimeout(() => reject(new Error(`${label} timed out after ${timeoutMs} ms`)), timeoutMs);
    promise.then(
      (value) => { globalThis.clearTimeout(timer); resolve(value); },
      (error) => { globalThis.clearTimeout(timer); reject(error); },
    );
  });
}

function getWorkerRemote(): RemoteTerrainWorker | null {
  if (workerUnavailable || typeof Worker === 'undefined') return null;
  if (workerRemote) return workerRemote;
  try {
    // The editor may bundle this module worker. Environments without support fall back below.
    workerInstance = new Worker(new URL('./chunk-worker.ts', import.meta.url), {
      type: 'module',
      name: 'moddcraft-terrain',
    });
    workerInstance.addEventListener('error', () => {
      workerUnavailable = true;
      workerInstance?.terminate();
      workerInstance = null;
      workerRemote = null;
    }, { once: true });
    workerRemote = Comlink.wrap<TerrainWorkerApi>(workerInstance);
    return workerRemote;
  } catch {
    workerUnavailable = true;
    workerInstance?.terminate();
    workerInstance = null;
    return null;
  }
}

export async function prefetchTerrainChunk(seed: number, chunkX: number, chunkZ: number): Promise<Uint8Array> {
  const remote = getWorkerRemote();
  if (remote) {
    try {
      // Some hosted editors accept module-worker construction but never deliver the worker
      // message (CSP/bundler sandbox). Without a deadline that leaves snapshot prefetch stuck
      // forever, so time out the RPC and fall back deterministically.
      const buffer = await timeoutAfter(remote.generateChunk(seed, chunkX, chunkZ), TERRAIN_WORKER_TIMEOUT_MS, 'Terrain worker');
      if (buffer && buffer.byteLength > 0) return new Uint8Array(buffer.slice(0));
      throw new Error('Terrain worker returned an empty chunk buffer');
    } catch {
      workerUnavailable = true;
      try { workerInstance?.terminate(); } catch { /* Best-effort termination of a timed-out editor worker. */ }
      workerInstance = null;
      workerRemote = null;
    }
  }
  // Yield first so the fallback cannot run in the same long frame that discovered a blocked
  // worker. Generation remains deterministic and only one snapshot-priority chunk is processed
  // at a time by the renderer's bounded prefetch queue.
  await new Promise<void>((resolve) => globalThis.setTimeout(resolve, 0));
  return generateTerrainChunk(seed, chunkX, chunkZ);
}

export function disposeTerrainWorker(): void {
  try { if (workerRemote) void workerRemote[Comlink.releaseProxy](); } catch { /* Optional proxy release. */ }
  workerInstance?.terminate();
  workerInstance = null;
  workerRemote = null;
}
