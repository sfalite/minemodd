/**
 * Experimental Voxolith adapter seam.
 * The upstream Voxolith packages are not published to npm as of this revision and require a bundled
 * Bun/Vite workspace plus WebGPU. Therefore the default Modd.io/WebGL renderer must remain independent.
 * A separately bundled host may expose window.ModdcraftVoxolith and receive readonly snapshots here.
 */
export type VoxolithSnapshot = {
  seed: number;
  focus: { x: number; y: number; z: number };
  timeOfDay: number;
  chunks: Array<{ cx: number; cz: number; blocks: Uint8Array }>;
};
export type VoxolithHost = {
  canRender: () => boolean;
  consumeSnapshot: (snapshot: VoxolithSnapshot) => void;
  dispose?: () => void;
};
declare global { interface Window { ModdcraftVoxolith?: VoxolithHost } }
export type VoxolithBridgeStatus = { available: boolean; reason: string };
export function getVoxolithBridgeStatus(): VoxolithBridgeStatus {
  if (typeof navigator === 'undefined' || !('gpu' in navigator)) return { available: false, reason: 'WebGPU is not available; using Three.js/WebGL.' };
  const host = typeof window !== 'undefined' ? window.ModdcraftVoxolith : undefined;
  if (!host || typeof host.canRender !== 'function' || typeof host.consumeSnapshot !== 'function') {
    return { available: false, reason: 'Voxolith source packages are not bundled in the Modd.io build; using Three.js/WebGL.' };
  }
  try { return host.canRender() ? { available: true, reason: 'Voxolith host detected.' } : { available: false, reason: 'Voxolith host declined this device; using Three.js/WebGL.' }; }
  catch { return { available: false, reason: 'Voxolith initialization failed; using Three.js/WebGL.' }; }
}
export function forwardVoxolithSnapshot(snapshot: VoxolithSnapshot): boolean {
  const host = typeof window !== 'undefined' ? window.ModdcraftVoxolith : undefined;
  if (!host) return false;
  try { host.consumeSnapshot(snapshot); return true; } catch { return false; }
}
export function disposeVoxolithBridge(): void { try { window.ModdcraftVoxolith?.dispose?.(); } catch { /* optional integration */ } }
