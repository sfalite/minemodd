/** IndexedDB cache for immutable base chunks. Player edits are never stored here.
 * Meshopt compression is best-effort; raw voxel bytes remain the safe fallback. */
import Dexie, { type Table } from 'dexie';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';

type CachedChunk = {
  key: string;
  seed: number;
  cx: number;
  cz: number;
  format: 'raw' | 'meshopt-f32';
  payload: ArrayBuffer;
  blockCount: number;
  updatedAt: number;
};

class ModdcraftChunkDatabase extends Dexie {
  chunks!: Table<CachedChunk, string>;
  constructor() {
    super('moddcraft-terrain-cache-c75');
    this.version(1).stores({ chunks: '&key, seed, updatedAt' });
  }
}

let database: ModdcraftChunkDatabase | null = null;
let databaseUnavailable = false;
let lastPruneAt = 0;
function getDatabase(): ModdcraftChunkDatabase | null {
  if (databaseUnavailable || typeof indexedDB === 'undefined') return null;
  if (database) return database;
  try { database = new ModdcraftChunkDatabase(); return database; }
  catch { databaseUnavailable = true; return null; }
}
function keyFor(seed: number, cx: number, cz: number): string {
  return `${seed | 0}:${cx | 0}:${cz | 0}`;
}

async function encodeVoxelIds(blocks: Uint8Array): Promise<{ format: CachedChunk['format']; payload: ArrayBuffer }> {
  // A typical 8x64x8 voxel chunk is only 4 KiB. Running a 4-byte float vertex codec on
  // those tiny byte IDs costs more CPU than the storage it saves, so keep small chunks raw.
  if (blocks.length < 16_384) {
    const payload = new ArrayBuffer(blocks.byteLength);
    new Uint8Array(payload).set(blocks);
    return { format: 'raw', payload };
  }
  // meshoptimizer's vertex codec expects at least one 4-byte component per vertex.
  // Represent each voxel ID as an exact f32 value for the cache only; the authoritative
  // world and all client chunk buffers continue to use Uint8Array IDs.
  try {
    await MeshoptEncoder.ready;
    const floats = new Float32Array(blocks.length);
    for (let i = 0; i < blocks.length; i++) floats[i] = blocks[i];
    const rawView = new Uint8Array(floats.buffer);
    const encoded = MeshoptEncoder.encodeVertexBuffer(rawView, blocks.length, 4);
    if (encoded.byteLength + 32 < blocks.byteLength) {
      const payload = encoded.slice();
      const payloadBuffer = new ArrayBuffer(payload.byteLength);
      new Uint8Array(payloadBuffer).set(payload);
      return { format: 'meshopt-f32', payload: payloadBuffer };
    }
  } catch { /* A browser/package without the codec stores raw bytes instead. */ }
  const raw = blocks.slice();
  const rawBuffer = new ArrayBuffer(raw.byteLength);
  new Uint8Array(rawBuffer).set(raw);
  return { format: 'raw', payload: rawBuffer };
}

async function decodeVoxelIds(entry: CachedChunk): Promise<Uint8Array | null> {
  try {
    if (entry.format === 'raw') {
      const raw = new Uint8Array(entry.payload.slice(0));
      return raw.length === entry.blockCount ? raw : null;
    }
    await MeshoptDecoder.ready;
    const decodedBytes = new Uint8Array(entry.blockCount * 4);
    MeshoptDecoder.decodeVertexBuffer(decodedBytes, entry.blockCount, 4, new Uint8Array(entry.payload));
    const decodedFloats = new Float32Array(decodedBytes.buffer, decodedBytes.byteOffset, entry.blockCount);
    const blocks = new Uint8Array(entry.blockCount);
    for (let i = 0; i < blocks.length; i++) blocks[i] = Math.max(0, Math.min(255, Math.round(decodedFloats[i])));
    return blocks;
  } catch { return null; }
}

export async function getCachedTerrainChunk(seed: number, cx: number, cz: number): Promise<Uint8Array | null> {
  const db = getDatabase();
  if (!db) return null;
  try {
    const entry = await db.chunks.get(keyFor(seed, cx, cz));
    if (!entry) return null;
    const blocks = await decodeVoxelIds(entry);
    if (!blocks) { void db.chunks.delete(entry.key); return null; }
    // Refresh LRU timestamp asynchronously without holding up chunk creation.
    void db.chunks.update(entry.key, { updatedAt: Date.now() });
    return blocks;
  } catch { databaseUnavailable = true; return null; }
}

export async function putCachedTerrainChunk(seed: number, cx: number, cz: number, blocks: Uint8Array): Promise<void> {
  const db = getDatabase();
  if (!db || !blocks.length) return;
  try {
    const packed = await encodeVoxelIds(blocks);
    await db.chunks.put({
      key: keyFor(seed, cx, cz), seed: seed | 0, cx: cx | 0, cz: cz | 0,
      format: packed.format, payload: packed.payload, blockCount: blocks.length, updatedAt: Date.now(),
    });
    // Keep the origin-persistent cache bounded so long world sessions do not grow storage forever.
    const now = Date.now();
    if (now - lastPruneAt > 30_000) {
      lastPruneAt = now;
      const count = await db.chunks.count();
      if (count > 500) {
        const oldKeys = await db.chunks.orderBy('updatedAt').limit(count - 500).primaryKeys();
        await db.chunks.bulkDelete(oldKeys as string[]);
      }
    }
  } catch { databaseUnavailable = true; }
}
