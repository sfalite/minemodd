/**
 * Versioned Moddcraft -> Voxolith adapter.
 *
 * Voxolith is WebGPU-only and its upstream packages currently require a bundled Bun/Vite
 * workspace rather than a plain npm dependency. The default Modd.io build therefore remains
 * Three.js/WebGL. A separately bundled host can register window.ModdcraftVoxolith and receive
 * terrain, palette, environment and entity snapshots through this protocol.
 */
export type VoxolithChunkSnapshot = {
  cx: number;
  cz: number;
  /** Y-Z-X order, same layout as Moddcraft's deterministic terrain chunk */
  blocks: Uint8Array;
  revision: number;
  /** Exact deterministic edit signature, useful when server revisions are restored by rollback. */
  editSignature: string;
};
export type VoxolithEntitySnapshot = {
  players: Array<{ id: string; x: number; y: number; z: number; yaw: number; health: number; dead: boolean; heldItem: number }>;
  animals: Array<{ id: number; kind: string; x: number; y: number; z: number; yaw: number; hurtTicks: number }>;
  drops: Array<{ id: number; item: number; count: number; x: number; y: number; z: number }>;
};
export type VoxolithSnapshot = {
  protocolVersion: 2;
  seed: number;
  focus: { x: number; y: number; z: number };
  timeOfDay: number;
  chunkSize: number;
  worldHeight: number;
  paletteRGBA: Float32Array;
  chunks: VoxolithChunkSnapshot[];
  environment: { daylight: number; raining: boolean; storm: boolean; tick: number };
  entities: VoxolithEntitySnapshot;
};
export type VoxolithBridgeInit = {
  protocolVersion: 2;
  appId: 'moddcraft';
  coordinateSystem: 'x-east_y-up_z-south';
  chunkLayout: 'y-z-x';
  dataAuthority: 'moddio-simulation';
  fallbackRenderer: 'threejs-webgl';
};
export type VoxolithHost = {
  protocolVersion?: number;
  canRender: () => boolean;
  initialize?: (config: VoxolithBridgeInit) => void;
  /** Snapshot consumers should copy the typed arrays they retain beyond this call. */
  consumeSnapshot: (snapshot: VoxolithSnapshot) => void;
  setVisible?: (visible: boolean) => void;
  getStatus?: () => string;
  dispose?: () => void;
};
declare global { interface Window { ModdcraftVoxolith?: VoxolithHost } }
export type VoxolithBridgeStatus = { available: boolean; reason: string; protocolVersion?: number };
const INIT: VoxolithBridgeInit = {
  protocolVersion: 2,
  appId: 'moddcraft',
  coordinateSystem: 'x-east_y-up_z-south',
  chunkLayout: 'y-z-x',
  dataAuthority: 'moddio-simulation',
  fallbackRenderer: 'threejs-webgl',
};
let registeredHost: VoxolithHost | null = null;
let initializedHost: VoxolithHost | null = null;
let lastHostError = '';
export function registerVoxolithHost(host: VoxolithHost | null): void {
  registeredHost = host;
  if (initializedHost !== host) initializedHost = null;
}
function currentHost(): VoxolithHost | undefined {
  return registeredHost || (typeof window !== 'undefined' ? window.ModdcraftVoxolith : undefined);
}
export function getVoxolithBridgeStatus(): VoxolithBridgeStatus {
  if (typeof navigator === 'undefined' || !('gpu' in navigator)) return { available: false, reason: 'WebGPU is unavailable; the game uses Three.js/WebGL.' };
  if (typeof window === 'undefined' || !window.isSecureContext) return { available: false, reason: 'Voxolith needs a secure context (HTTPS or localhost); using Three.js/WebGL.' };
  const host = currentHost();
  if (!host || typeof host.canRender !== 'function' || typeof host.consumeSnapshot !== 'function') {
    return { available: false, reason: 'Voxolith source packages are not bundled in the Modd.io build; using Three.js/WebGL.' };
  }
  try {
    if (!host.canRender()) return { available: false, reason: 'Voxolith host declined this device; using Three.js/WebGL.' };
    return { available: true, reason: host.getStatus?.() || 'Voxolith host detected; protocol v2.', protocolVersion: host.protocolVersion ?? 1 };
  } catch (error) {
    lastHostError = error instanceof Error ? error.message : String(error);
    return { available: false, reason: `Voxolith initialization failed (${lastHostError}); using Three.js/WebGL.` };
  }
}
export function forwardVoxolithSnapshot(snapshot: VoxolithSnapshot): boolean {
  const status = getVoxolithBridgeStatus();
  const host = currentHost();
  if (!status.available || !host) return false;
  try {
    if (initializedHost !== host) {
      host.initialize?.(INIT);
      initializedHost = host;
    }
    host.consumeSnapshot(snapshot);
    return true;
  } catch (error) {
    lastHostError = error instanceof Error ? error.message : String(error);
    initializedHost = null;
    return false;
  }
}
export function setVoxolithVisible(visible: boolean): void {
  try { currentHost()?.setVisible?.(visible); } catch { /* optional bridge must never block gameplay */ }
}
export function getVoxolithLastError(): string { return lastHostError; }
export function disposeVoxolithBridge(): void {
  try { currentHost()?.dispose?.(); } catch { /* optional integration */ }
  initializedHost = null;
}
