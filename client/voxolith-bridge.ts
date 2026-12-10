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
  players: Array<{ id: string; x: number; y: number; z: number; yaw: number; pitch?: number; vx?: number; vy?: number; vz?: number; health: number; hunger?: number; dead: boolean; heldItem: number; heldCount?: number; hurtTicks?: number; isLocal?: boolean }>;
  animals: Array<{ id: number; kind: string; x: number; y: number; z: number; yaw: number; dirX?: number; dirZ?: number; speed?: number; hurtTicks: number }>;
  drops: Array<{ id: number; item: number; count: number; x: number; y: number; z: number; age?: number }>;
  deaths?: Array<{ eventId: number; entityId: number; kind: string; x: number; y: number; z: number; yaw?: number; time: number }>;
  criticalHits?: Array<{ eventId: number; x: number; y: number; z: number; time: number }>;
  breakEvents?: Array<{ id: number; block: number; x: number; y: number; z: number; time: number }>;
  fallingSand?: Array<{ x: number; y: number; z: number; progress: number; block?: number }>;
  /** Live local block-mining state; lets non-Three renderers show the crack overlay before break. */
  mining?: { x: number; y: number; z: number; progress: number; block: number };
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
export type VoxolithCameraFrame = {
  /** Frame data is ephemeral. Hosts that queue asynchronous GPU work must copy these arrays. */
  /** Column-major clip-space matrix converted to WebGPU's 0..1 depth range. */
  viewProjection: Float32Array;
  /** Inverse of viewProjection, used to reconstruct a world-space ray for the atmosphere pass. */
  inverseViewProjection?: Float32Array;
  frustumPlanes: Float32Array;
  cameraPosition: [number, number, number];
  viewportWidth: number;
  viewportHeight: number;
  pixelRatio: number;
  /** User-selected internal resolution multiplier (0.5–1.5). */
  resolutionScale?: number;
  shadowsEnabled?: boolean;
  reflectionsEnabled?: boolean;
  /** False selects the per-tile flat-color palette while retaining alpha masks for plants. */
  texturesEnabled?: boolean;
  /** Enables/disables the full-screen WebGPU post-processing pass. */
  postProcessingEnabled?: boolean;
  /** Smoothed measured frame rate; automatic quality reduction is forbidden at 15 FPS or above. */
  measuredFps?: number;
  /** 0=eco, 1=balanced, 2=high; used for coordinated adaptive workload, never displayed. */
  qualityTier?: number;
  daylight: number;
  sky: [number, number, number];
  /** Voxolith timeOfDay/classicSky-compatible atmospheric inputs (linear RGB). */
  sunDirection?: [number, number, number];
  moonDirection?: [number, number, number];
  sunColor?: [number, number, number];
  moonColor?: [number, number, number];
  skyTop?: [number, number, number];
  skyHorizon?: [number, number, number];
  nightFactor?: number;
  sunIntensity?: number;
  moonIntensity?: number;
  cloudCover?: number;
  cloudColor?: [number, number, number];
  cloudDrift?: [number, number];
  timeOfDay?: number;
  tick?: number;
  raining?: boolean;
  storm?: boolean;
  thirdPerson?: boolean;
  cameraForward?: [number, number, number];
  cameraRight?: [number, number, number];
  cameraUp?: [number, number, number];
  /** 0..1 first-person hand swing pulse for a compact view-space arm animation. */
  handSwing?: number;
  handHurt?: boolean;
};
export type VoxolithGraphicsSettings = {
  qualityTier: number;
  resolutionScale: number;
  shadowsEnabled: boolean;
  reflectionsEnabled: boolean;
  texturesEnabled: boolean;
  postProcessingEnabled: boolean;
};

export type VoxolithHost = {
  protocolVersion?: number;
  canRender: () => boolean;
  /** True when the host is enabled and wants authoritative world snapshots, even while GPU init is pending. */
  wantsSnapshots?: () => boolean;
  initialize?: (config: VoxolithBridgeInit) => void;
  /** Snapshot consumers should copy the typed arrays they retain beyond this call. */
  consumeSnapshot: (snapshot: VoxolithSnapshot) => void;
  setVisible?: (visible: boolean) => void;
  /** Optional explicit activation keeps experimental WebGPU off until the user requests it. */
  setEnabled?: (enabled: boolean) => void;
  /** Current frame data is sent independently of chunk snapshots. */
  setFrame?: (frame: VoxolithCameraFrame) => void;
  /** Atlas from the exact Three.js block texture canvas; hosts copy it to GPU storage. */
  setTextureAtlas?: (source: CanvasImageSource) => void;
  /** Procedural pixel-art mining-crack mask shared with the WebGL fallback. */
  setMiningTexture?: (source: CanvasImageSource) => void;
  /** Fixed world-space cloud puffs as x,y,z,sx,sy,sz tuples (six floats each). */
  setClouds?: (clouds: Float32Array) => void;
  /** Fast per-frame entity stream; chunk snapshots remain revisioned and much less frequent. */
  setEntities?: (entities: VoxolithEntitySnapshot) => void;
  isRendering?: () => boolean;
  /** True after the host has drawn a complete validated scene and remains primary until an
   * explicit disable, page hide, world-seed change or fatal GPU/device failure. */
  isPrimaryRenderer?: () => boolean;
  getStatus?: () => string;
  /** Real GPU queue timings may recommend a lower/equal/higher quality tier after sampling. */
  getSuggestedQualityTier?: () => number | null;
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
let latestTextureAtlas: CanvasImageSource | null = null;
let latestMiningTexture: CanvasImageSource | null = null;
let latestCloudTransforms: Float32Array | null = null;
let latestEntities: VoxolithEntitySnapshot | null = null;
let latestFrame: VoxolithCameraFrame | null = null;
let graphicsSettings: VoxolithGraphicsSettings = {
  qualityTier: 1,
  resolutionScale: 1,
  shadowsEnabled: true,
  reflectionsEnabled: true,
  texturesEnabled: true,
  postProcessingEnabled: true,
};
function applyGraphicsSettingsToFrame(frame: VoxolithCameraFrame): VoxolithCameraFrame {
  return {
    ...frame,
    qualityTier: graphicsSettings.qualityTier,
    resolutionScale: graphicsSettings.resolutionScale,
    shadowsEnabled: graphicsSettings.shadowsEnabled,
    reflectionsEnabled: graphicsSettings.reflectionsEnabled,
    texturesEnabled: graphicsSettings.texturesEnabled,
    postProcessingEnabled: graphicsSettings.postProcessingEnabled,
  };
}
export function setVoxolithGraphicsSettings(settings: Partial<VoxolithGraphicsSettings>): void {
  const next: VoxolithGraphicsSettings = { ...graphicsSettings };
  if (typeof settings.qualityTier === 'number' && Number.isFinite(settings.qualityTier)) {
    next.qualityTier = Math.max(0, Math.min(2, Math.trunc(settings.qualityTier)));
  }
  if (typeof settings.resolutionScale === 'number' && Number.isFinite(settings.resolutionScale)) {
    next.resolutionScale = Math.max(0.5, Math.min(1.5, settings.resolutionScale));
  }
  if (typeof settings.shadowsEnabled === 'boolean') next.shadowsEnabled = settings.shadowsEnabled;
  if (typeof settings.reflectionsEnabled === 'boolean') next.reflectionsEnabled = settings.reflectionsEnabled;
  if (typeof settings.texturesEnabled === 'boolean') next.texturesEnabled = settings.texturesEnabled;
  if (typeof settings.postProcessingEnabled === 'boolean') next.postProcessingEnabled = settings.postProcessingEnabled;
  const changed = next.qualityTier !== graphicsSettings.qualityTier ||
    next.resolutionScale !== graphicsSettings.resolutionScale ||
    next.shadowsEnabled !== graphicsSettings.shadowsEnabled ||
    next.reflectionsEnabled !== graphicsSettings.reflectionsEnabled ||
    next.texturesEnabled !== graphicsSettings.texturesEnabled ||
    next.postProcessingEnabled !== graphicsSettings.postProcessingEnabled;
  if (!changed) return;
  graphicsSettings = next;
  if (latestFrame) {
    latestFrame = applyGraphicsSettingsToFrame(latestFrame);
    try { currentHost()?.setFrame?.(latestFrame); } catch (error) {
      lastHostError = error instanceof Error ? error.message : String(error);
    }
  }
}
export function registerVoxolithHost(host: VoxolithHost | null): void {
  registeredHost = host;
  if (initializedHost !== host) initializedHost = null;
  try {
    if (host && latestTextureAtlas) host.setTextureAtlas?.(latestTextureAtlas);
    if (host && latestMiningTexture) host.setMiningTexture?.(latestMiningTexture);
    if (host && latestCloudTransforms) host.setClouds?.(latestCloudTransforms.slice());
    if (host && latestEntities) host.setEntities?.(latestEntities);
    if (host && latestFrame) host.setFrame?.(latestFrame);
  } catch { /* optional Voxolith host must not block WebGL boot */ }
}
function currentHost(): VoxolithHost | undefined {
  // Prefer the locally registered protocol-v2 host created by this game. A stale or unrelated
  // global with the same name must not shadow the host that receives the local chunk snapshots.
  if (registeredHost && registeredHost.protocolVersion === 2 &&
      typeof registeredHost.consumeSnapshot === 'function' && typeof registeredHost.setFrame === 'function') {
    return registeredHost;
  }
  return (typeof window !== 'undefined' ? window.ModdcraftVoxolith : undefined) || registeredHost || undefined;
}
export function getVoxolithBridgeStatus(): VoxolithBridgeStatus {
  if (typeof navigator === 'undefined') return { available: false, reason: 'No browser navigator is available; using Three.js/WebGL.' };
  if (typeof window === 'undefined' || !window.isSecureContext) {
    const embedded = typeof window !== 'undefined' && window.parent !== window;
    return { available: false, reason: `WebGPU requires a secure context (HTTPS or localhost)${embedded ? '; this game is embedded and its parent frame may also need to permit WebGPU' : ''}; using Three.js/WebGL.` };
  }
  if (!('gpu' in navigator) || !(navigator as Navigator & { gpu?: unknown }).gpu) {
    const embedded = window.parent !== window;
    return { available: false, reason: `The browser did not expose navigator.gpu${embedded ? ' inside this embedded game frame' : ''}. This cannot be enabled by a renderer script alone; the browser/device must support WebGPU and, for an iframe, the parent must allow it. Three.js/WebGL remains active.` };
  }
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
export function wantsVoxolithSnapshots(): boolean {
  const host = currentHost();
  if (!host || typeof host.consumeSnapshot !== 'function') return false;
  try { return host.wantsSnapshots?.() ?? host.canRender(); }
  catch { return false; }
}
export function forwardVoxolithSnapshot(snapshot: VoxolithSnapshot): boolean {
  const host = currentHost();
  // Do not re-run the full feature-detection gate here: that gate deliberately reports
  // unavailable while adapter initialization is pending, but the enabled host must still
  // receive its initial chunks during that period. wantsSnapshots() is the protocol gate.
  if (!host || typeof host.consumeSnapshot !== 'function' || !wantsVoxolithSnapshots()) return false;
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
export function setVoxolithEnabled(enabled: boolean): void {
  try { currentHost()?.setEnabled?.(enabled); } catch { /* optional bridge must never block gameplay */ }
}
export function setVoxolithTextureAtlas(source: CanvasImageSource): void {
  latestTextureAtlas = source;
  try { currentHost()?.setTextureAtlas?.(source); } catch (error) { lastHostError = error instanceof Error ? error.message : String(error); }
}
export function setVoxolithMiningTexture(source: CanvasImageSource): void {
  latestMiningTexture = source;
  try { currentHost()?.setMiningTexture?.(source); } catch (error) { lastHostError = error instanceof Error ? error.message : String(error); }
}
export function setVoxolithClouds(clouds: Float32Array): void {
  latestCloudTransforms = clouds.slice();
  try { currentHost()?.setClouds?.(latestCloudTransforms.slice()); } catch (error) { lastHostError = error instanceof Error ? error.message : String(error); }
}
export function setVoxolithEntities(entities: VoxolithEntitySnapshot): void {
  latestEntities = entities;
  try { currentHost()?.setEntities?.(entities); }
  catch (error) { lastHostError = error instanceof Error ? error.message : String(error); }
}
export function setVoxolithCameraFrame(frame: VoxolithCameraFrame): void {
  latestFrame = applyGraphicsSettingsToFrame(frame);
  try { currentHost()?.setFrame?.(latestFrame); } catch (error) {
    lastHostError = error instanceof Error ? error.message : String(error);
  }
}
export function isVoxolithRendering(): boolean {
  try { return currentHost()?.isRendering?.() === true; } catch { return false; }
}
export function getVoxolithHostStatus(): string {
  try { return currentHost()?.getStatus?.() || getVoxolithBridgeStatus().reason; } catch { return getVoxolithBridgeStatus().reason; }
}
export function getVoxolithSuggestedQualityTier(): number | null {
  try {
    const suggested = currentHost()?.getSuggestedQualityTier?.();
    if (typeof suggested !== 'number' || !Number.isFinite(suggested)) return null;
    return Math.max(0, Math.min(2, Math.trunc(suggested)));
  } catch { return null; }
}
export function getVoxolithLastError(): string { return lastHostError; }
export function disposeVoxolithBridge(): void {
  try { currentHost()?.dispose?.(); } catch { /* optional integration */ }
  initializedHost = null;
}

/**
 * A bridge being alive is not sufficient to hide Three.js terrain. Only a host that explicitly
 * declares itself a complete primary terrain renderer may suppress the fallback material.
 */
export function isVoxolithPrimaryRenderer(): boolean {
  const host = currentHost();
  try { return host?.isPrimaryRenderer?.() === true && host.isRendering?.() === true; }
  catch { return false; }
}
