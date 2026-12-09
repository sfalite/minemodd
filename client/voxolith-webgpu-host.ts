/**
 * Experimental full-scene WebGPU host for the Moddcraft <-> Voxolith snapshot protocol.
 *
 * This is a native WebGPU compatibility renderer, not a vendored copy of the upstream Voxolith
 * raymarcher. It renders textured voxels, sky, clouds and simplified dynamic entities from the
 * authoritative snapshots. The official upstream sources still require their Bun/Vite workspace;
 * Three.js/WebGL remains the startup and failure fallback.
 */
import type { VoxolithCameraFrame, VoxolithEntitySnapshot, VoxolithHost, VoxolithSnapshot } from './voxolith-bridge.js';

type ChunkRecord = VoxolithSnapshot['chunks'][number];
type GpuChunk = { source: ChunkRecord; vertexBuffer: any | null; vertexCount: number; min: [number, number, number]; max: [number, number, number] };
type GpuContext = {
  gpu: any; adapter: any; device: any; context: any; format: string; sceneFormat: string;
  pipeline: any; skyPipeline: any; postPipeline: any;
  uniformBuffer: any; bindGroup: any; skyBindGroup: any; postBindGroup: any | null;
  depthTexture: any | null; sceneColorTexture: any | null; atlasTexture: any;
  atlasSampler: any; cloudBuffer: any | null; cloudVertexCount: number;
  sceneBuffer: any | null; sceneBufferCapacity: number; sceneVertexCount: number;
};

const SHADER = /* wgsl */ `
struct FrameUniforms {
  viewProjection: mat4x4<f32>,
  inverseViewProjection: mat4x4<f32>,
  skyAndDay: vec4<f32>,
  sunDirIntensity: vec4<f32>,
  moonDirIntensity: vec4<f32>,
  skyTopNight: vec4<f32>,
  skyHorizonCloud: vec4<f32>,
  sunColorIntensity: vec4<f32>,
  moonColorIntensity: vec4<f32>,
  cloudColorTime: vec4<f32>,
  cameraPositionStorm: vec4<f32>,
  viewportWind: vec4<f32>,
};
@group(0) @binding(0) var<uniform> frame: FrameUniforms;
@group(0) @binding(1) var blockAtlas: texture_2d<f32>;
@group(0) @binding(2) var blockSampler: sampler;
struct VertexOut {
  @builtin(position) position: vec4<f32>,
  @location(0) uv: vec2<f32>,
  @location(1) tint: vec3<f32>,
};
@vertex fn vsMain(@location(0) position: vec3<f32>, @location(1) uv: vec2<f32>, @location(2) tint: vec3<f32>) -> VertexOut {
  var out: VertexOut;
  out.position = frame.viewProjection * vec4<f32>(position, 1.0);
  out.uv = uv;
  out.tint = tint;
  return out;
}
@fragment fn fsMain(@location(0) uv: vec2<f32>, @location(1) tint: vec3<f32>) -> @location(0) vec4<f32> {
  let daylight = clamp(frame.skyAndDay.w, 0.0, 1.0);
  let isCloud = uv.x < 0.0 && uv.x > -1.5;
  let isSolidTint = uv.x <= -1.5;
  // Texture sampling is deliberately unconditional. uv also carries negative sentinel
  // values for clouds and solid-tint entities; branching around textureSample on this
  // per-fragment value violates WGSL's uniform-control-flow rule. An explicit mip level
  // avoids implicit derivatives, and the sampled value is selected only after the call.
  let safeUv = clamp(uv, vec2<f32>(0.0, 0.0), vec2<f32>(1.0, 1.0));
  let sampledAtlas = textureSampleLevel(blockAtlas, blockSampler, safeUv, 0.0).rgb;
  let cloudTint = mix(vec3<f32>(0.42, 0.48, 0.58), vec3<f32>(1.0, 1.0, 1.0), clamp(daylight + 0.24, 0.0, 1.0));
  var texel = select(vec3<f32>(1.0, 1.0, 1.0), sampledAtlas, uv.x >= 0.0);
  texel = select(texel, cloudTint, isCloud);
  let normalLight = 0.22 + daylight * 0.78;
  let entityLight = 0.48 + daylight * 0.52;
  let cloudLight = 0.78 + daylight * 0.22;
  let light = select(select(normalLight, entityLight, isSolidTint), cloudLight, isCloud);
  return vec4<f32>(texel * tint * light, 1.0);
}
`;

// Port of the Voxolith engine's classic-sky vocabulary (timeOfDay + classicSky): a directional
// gradient, blocky sun/moon, night stars and a drifting FBM cloud layer. The upstream WESL module
// is adapted to this host's WGSL pipeline; see THIRD_PARTY_NOTICES.md for MIT attribution.
const SKY_SHADER = /* wgsl */ `
struct FrameUniforms {
  viewProjection: mat4x4<f32>,
  inverseViewProjection: mat4x4<f32>,
  skyAndDay: vec4<f32>,
  sunDirIntensity: vec4<f32>,
  moonDirIntensity: vec4<f32>,
  skyTopNight: vec4<f32>,
  skyHorizonCloud: vec4<f32>,
  sunColorIntensity: vec4<f32>,
  moonColorIntensity: vec4<f32>,
  cloudColorTime: vec4<f32>,
  cameraPositionStorm: vec4<f32>,
  viewportWind: vec4<f32>,
};
@group(0) @binding(0) var<uniform> frame: FrameUniforms;
struct SkyVertexOut { @builtin(position) position: vec4<f32> };
@vertex fn vsMain(@builtin(vertex_index) index: u32) -> SkyVertexOut {
  var positions = array<vec2<f32>, 3>(
    vec2<f32>(-1.0, -1.0), vec2<f32>(3.0, -1.0), vec2<f32>(-1.0, 3.0)
  );
  var out: SkyVertexOut;
  out.position = vec4<f32>(positions[index], 1.0, 1.0);
  return out;
}
fn hash2(p: vec2<f32>) -> f32 {
  return fract(sin(dot(p, vec2<f32>(127.1, 311.7))) * 43758.5453);
}
fn valueNoise2(p: vec2<f32>) -> f32 {
  let i = floor(p);
  let f = p - i;
  let u = f * f * (3.0 - 2.0 * f);
  let a = hash2(i);
  let b = hash2(i + vec2<f32>(1.0, 0.0));
  let c = hash2(i + vec2<f32>(0.0, 1.0));
  let d = hash2(i + vec2<f32>(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}
fn celestialDisc(rd: vec3<f32>, dir: vec3<f32>, radius: f32, cells: f32) -> f32 {
  let d = normalize(dir);
  if (dot(rd, d) < 0.8) { return 0.0; }
  var up = vec3<f32>(0.0, 1.0, 0.0);
  if (abs(d.y) > 0.95) { up = vec3<f32>(1.0, 0.0, 0.0); }
  let t1 = normalize(cross(up, d));
  let t2 = cross(d, t1);
  let cell = radius / cells;
  let qu = (floor(dot(rd, t1) / cell) + 0.5) * cell;
  let qv = (floor(dot(rd, t2) / cell) + 0.5) * cell;
  return select(0.0, 1.0, qu * qu + qv * qv < radius * radius);
}
fn cloudAmount(rd: vec3<f32>) -> f32 {
  let cloudCover = frame.skyHorizonCloud.w;
  if (cloudCover <= 0.001) { return 0.0; }
  let h = max(rd.y, 0.04);
  var p = rd.xz / h * 2.0 + frame.viewportWind.zw * frame.cloudColorTime.w * 0.02;
  var n = 0.0;
  var amp = 0.55;
  for (var i = 0; i < 3; i = i + 1) {
    n += valueNoise2(p) * amp;
    p = p * 2.03 + vec2<f32>(17.1, 9.3);
    amp *= 0.5;
  }
  let edge = 1.0 - cloudCover;
  let cloud = smoothstep(edge * 0.9 - 0.05, edge * 0.9 + 0.25, n);
  return max(cloud, smoothstep(0.75, 1.0, cloudCover));
}
fn linearToSrgb(v: f32) -> f32 {
  let c = clamp(v, 0.0, 1.0);
  return select(1.055 * pow(c, 1.0 / 2.4) - 0.055, c * 12.92, c <= 0.0031308);
}
@fragment fn fsMain(@builtin(position) pixel: vec4<f32>) -> @location(0) vec4<f32> {
  let resolution = max(frame.viewportWind.xy, vec2<f32>(1.0, 1.0));
  let ndc = vec2<f32>(pixel.x / resolution.x * 2.0 - 1.0, 1.0 - pixel.y / resolution.y * 2.0);
  let worldH = frame.inverseViewProjection * vec4<f32>(ndc, 1.0, 1.0);
  let worldFar = worldH.xyz / max(abs(worldH.w), 0.00001);
  let rd = normalize(worldFar - frame.cameraPositionStorm.xyz);
  let t = clamp(rd.y * 0.5 + 0.5, 0.0, 1.0);
  var col = mix(frame.skyHorizonCloud.xyz, frame.skyTopNight.xyz, smoothstep(0.0, 0.6, max(t, 0.0)));
  let cloud = cloudAmount(rd);
  let night = clamp(frame.skyTopNight.w, 0.0, 1.0);
  let cloudCover = clamp(frame.skyHorizonCloud.w, 0.0, 1.0);
  let clear = 1.0 - max(cloud, cloudCover * 0.85);
  if (night > 0.05) {
    let q = floor(rd * 60.0);
    let h = fract(sin(dot(q, vec3<f32>(127.1, 311.7, 74.7))) * 43758.5453);
    let star = select(0.0, 1.0, h > 0.992);
    col += vec3<f32>(0.9, 0.92, 1.0) * star * night * clear;
  }
  let sunDir = frame.sunDirIntensity.xyz;
  let sunIntensity = clamp(frame.sunDirIntensity.w, 0.0, 1.0);
  if (sunIntensity > 0.01) {
    col += frame.sunColorIntensity.xyz * pow(max(dot(rd, normalize(sunDir)), 0.0), 40.0) * sunIntensity * 0.5 * (0.35 + 0.65 * clear);
    col = mix(col, frame.sunColorIntensity.xyz, celestialDisc(rd, sunDir, 0.1, 4.0) * sunIntensity * clear);
  }
  let moonDir = frame.moonDirIntensity.xyz;
  let moonIntensity = clamp(frame.moonDirIntensity.w, 0.0, 1.0);
  if (moonIntensity > 0.01) {
    col += frame.moonColorIntensity.xyz * pow(max(dot(rd, normalize(moonDir)), 0.0), 60.0) * moonIntensity * 0.3 * clear;
    col = mix(col, frame.moonColorIntensity.xyz, celestialDisc(rd, moonDir, 0.08, 4.0) * moonIntensity * clear);
  }
  if (cloud > 0.0) {
    let lit = 0.85 + 0.25 * max(dot(rd, normalize(sunDir)), 0.0) * sunIntensity;
    col = mix(col, frame.cloudColorTime.xyz * lit, cloud * smoothstep(-0.02, 0.12, rd.y));
  }
  // Storm haze lowers saturation/brightness while retaining a readable horizon.
  col = mix(col, vec3<f32>(0.30, 0.37, 0.46), clamp(frame.cameraPositionStorm.w, 0.0, 1.0) * 0.20);
  return vec4<f32>(linearToSrgb(col.r), linearToSrgb(col.g), linearToSrgb(col.b), 1.0);
}
`;

// WebGPU post-process: restrained highlight bloom, contrast and vignette. It runs on the
// compatibility renderer's own offscreen colour texture, so it remains active when WebGPU is primary.
const POST_SHADER = /* wgsl */ `
@group(0) @binding(0) var sceneColor: texture_2d<f32>;
struct FullscreenOut { @builtin(position) position: vec4<f32> };
@vertex fn vsMain(@builtin(vertex_index) index: u32) -> FullscreenOut {
  var positions = array<vec2<f32>, 3>(
    vec2<f32>(-1.0, -1.0), vec2<f32>(3.0, -1.0), vec2<f32>(-1.0, 3.0)
  );
  var out: FullscreenOut;
  out.position = vec4<f32>(positions[index], 0.0, 1.0);
  return out;
}
fn bright(c: vec3<f32>) -> vec3<f32> { return max(c - vec3<f32>(0.72), vec3<f32>(0.0)); }
@fragment fn fsMain(@builtin(position) pixel: vec4<f32>) -> @location(0) vec4<f32> {
  let size = textureDimensions(sceneColor, 0);
  let maxCoord = vec2<i32>(i32(size.x) - 1, i32(size.y) - 1);
  let coord = clamp(vec2<i32>(pixel.xy), vec2<i32>(0, 0), maxCoord);
  let c = textureLoad(sceneColor, coord, 0).rgb;
  let left = textureLoad(sceneColor, clamp(coord + vec2<i32>(-2, 0), vec2<i32>(0, 0), maxCoord), 0).rgb;
  let right = textureLoad(sceneColor, clamp(coord + vec2<i32>(2, 0), vec2<i32>(0, 0), maxCoord), 0).rgb;
  let up = textureLoad(sceneColor, clamp(coord + vec2<i32>(0, -2), vec2<i32>(0, 0), maxCoord), 0).rgb;
  let down = textureLoad(sceneColor, clamp(coord + vec2<i32>(0, 2), vec2<i32>(0, 0), maxCoord), 0).rgb;
  let glow = (bright(left) + bright(right) + bright(up) + bright(down)) * 0.045;
  let graded = clamp((c - vec3<f32>(0.5)) * 1.07 + vec3<f32>(0.5) + glow, vec3<f32>(0.0), vec3<f32>(1.0));
  let uv = pixel.xy / max(vec2<f32>(f32(size.x), f32(size.y)), vec2<f32>(1.0, 1.0));
  let radius = distance(uv, vec2<f32>(0.5)) * 1.4142;
  let vignette = 1.0 - smoothstep(0.58, 1.0, radius) * 0.15;
  return vec4<f32>(graded * vignette, 1.0);
}
`;

const FACE_DATA = [
  { d: [1, 0, 0], shade: 0.80, p: [[1,0,0],[1,1,0],[1,1,1],[1,0,1]] },
  { d: [-1, 0, 0], shade: 0.74, p: [[0,0,1],[0,1,1],[0,1,0],[0,0,0]] },
  { d: [0, 1, 0], shade: 1.00, p: [[0,1,0],[0,1,1],[1,1,1],[1,1,0]] },
  { d: [0, -1, 0], shade: 0.58, p: [[0,0,1],[0,0,0],[1,0,0],[1,0,1]] },
  { d: [0, 0, 1], shade: 0.86, p: [[1,0,1],[1,1,1],[0,1,1],[0,0,1]] },
  { d: [0, 0, -1], shade: 0.72, p: [[0,0,0],[0,1,0],[1,1,0],[1,0,0]] },
] as const;
const TRIANGLE_CORNERS = [0, 1, 2, 0, 2, 3] as const;

function chunkKey(cx: number, cz: number): string { return `${cx},${cz}`; }
function floorMod(n: number, m: number): number { return ((n % m) + m) % m; }
function isWaterBlockId(id: number): boolean { return id === 32 || id === 72 || id === 73 || id === 74; }
function waterFillForId(id: number): number {
  if (id === 72) return 0.75;
  if (id === 73) return 0.5;
  if (id === 74) return 0.25;
  return id === 32 ? 1 : 0;
}
function linearToSrgb(value: number): number {
  const c = Math.max(0, Math.min(1, value));
  return c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055;
}


/**
 * WebGPU can be denied to cross-origin iframe content by the embedding page's
 * Permissions Policy. This helper distinguishes an explicit denial from browsers
 * that simply do not expose the policy inspection API.
 */
function getWebGpuPermissionsPolicyState(): boolean | null {
  const doc = document as Document & {
    permissionsPolicy?: { allowsFeature?: (feature: string) => boolean; features?: () => string[] };
    featurePolicy?: { allowsFeature?: (feature: string) => boolean; features?: () => string[] };
  };
  const policy = doc.permissionsPolicy || doc.featurePolicy;
  if (!policy || typeof policy.allowsFeature !== 'function') return null;
  try {
    if (typeof policy.features === 'function') {
      const features = policy.features();
      if (Array.isArray(features) && !features.includes('webgpu')) return null;
    }
    return policy.allowsFeature('webgpu');
  } catch {
    return null;
  }
}

export function createVoxolithWebGpuHost(referenceCanvas: HTMLCanvasElement): VoxolithHost & {
  setEnabled: (enabled: boolean) => void;
  setVisible: (visible: boolean) => void;
  setFrame: (frame: VoxolithCameraFrame) => void;
  isRendering: () => boolean;
  isPrimaryRenderer: () => boolean;
  getStatus: () => string;
} {
  const canvas = document.createElement('canvas');
  canvas.id = 'moddcraft-webgpu-terrain';
  canvas.setAttribute('aria-hidden', 'true');
  // The GPU canvas sits above the fallback 3D canvas, below the HTML HUD. If it stayed
  // behind #c, an opaque WebGPU sky could be covered by the transparent WebGL canvas stack.
  canvas.style.cssText = 'position:fixed;inset:0;display:none;width:100vw;height:100vh;pointer-events:none;z-index:2;';
  const canvasParent = referenceCanvas.parentElement || document.body;
  canvasParent.insertBefore(canvas, referenceCanvas);

  const chunkMap = new Map<string, ChunkRecord>();
  const gpuChunks = new Map<string, GpuChunk>();
  const dirtyQueue: string[] = [];
  const dirtySet = new Set<string>();
  let snapshot: VoxolithSnapshot | null = null;
  let gpu: GpuContext | null = null;
  let devicePromise: Promise<void> | null = null;
  let enabled = false;
  let pageVisible = document.visibilityState === 'visible';
  let failed = false;
  let ready = false;
  let initMessage = 'WebGPU experimental renderer is off. Press F8 to try it.';
  let pumpScheduled = false;
  let frame: VoxolithCameraFrame | null = null;
  let resizeKey = '';
  let lastSubmittedFrame = 0;
  // GPU frames do not count as valid merely because queue.submit() returned. Promotion waits
  // for ordered queue completion; a generation invalidates callbacks after resize/failure/disable.
  let renderGeneration = 0;
  let nextSubmissionId = 0;
  let lastCompletedSubmissionId = 0;
  // Do not promote the experimental canvas until multiple consecutive frames actually
  // draw visible, current chunk geometry. A merely initialized GPU or stale buffer can
  // otherwise cover the working WebGL canvas and produce a black screen.
  let consecutiveValidFrames = 0;
  let atlasUploaded = false;
  let lastVisibleChunkDrawCount = 0;
  let lastVisibleVertexCount = 0;
  // Once real terrain has been drawn, keep the WebGPU canvas alive when the camera
  // points at the sky; a frame with no visible chunk is not a render failure.
  let terrainEverValidated = false;
  const visibleChunksToDraw: GpuChunk[] = [];
  let atlasSource: CanvasImageSource | null = null;
  let cloudTransforms: Float32Array | null = null;
  let currentEntities: VoxolithEntitySnapshot | null = null;

  function hasTerrainGeometry(): boolean {
    for (const chunk of gpuChunks.values()) {
      if (chunk.vertexBuffer && chunk.vertexCount > 0) return true;
    }
    return false;
  }

  function updateCanvasVisibility(): void {
    // Never cover the proven WebGL terrain until WebGPU has a real atlas and has
    // successfully submitted at least one visible, non-empty terrain chunk. Merely
    // owning empty GPU buffers used to make the scene transparent and appear black.
    const frameFresh = lastSubmittedFrame > 0 && performance.now() - lastSubmittedFrame < 600;
    // A valid scene frame includes sky/cloud/celestial geometry even if the camera currently
    // points above the loaded terrain. Do not make the sky vanish just because zero chunks
    // intersect the current view frustum.
    const show = enabled && pageVisible && ready && atlasUploaded && !!gpu?.sceneColorTexture && !!gpu?.depthTexture && !!gpu?.postBindGroup &&
      terrainEverValidated && hasTerrainGeometry() &&
      consecutiveValidFrames >= 3 && lastSubmittedFrame > 0 && frameFresh && !failed;
    canvas.style.display = show ? 'block' : 'none';
  }

  function markDirty(key: string): void {
    if (!dirtySet.has(key)) { dirtySet.add(key); dirtyQueue.push(key); }
  }
  function markWithNeighbours(cx: number, cz: number): void {
    markDirty(chunkKey(cx, cz));
    markDirty(chunkKey(cx - 1, cz)); markDirty(chunkKey(cx + 1, cz));
    markDirty(chunkKey(cx, cz - 1)); markDirty(chunkKey(cx, cz + 1));
  }

  async function initGpu(): Promise<void> {
    if (devicePromise) return devicePromise;
    devicePromise = (async () => {
      let candidateDevice: any = null;
      try {
        const nav = navigator as Navigator & { gpu?: any };
        const embedded = window.parent !== window;
        const policyAllowsWebGpu = getWebGpuPermissionsPolicyState();
        if (!window.isSecureContext) {
          throw new Error(`WebGPU requires a secure context (HTTPS or localhost). Current URL scheme: ${window.location.protocol}${embedded ? '; this game is also embedded in an iframe' : ''}. Three.js/WebGL remains active.`);
        }
        if (policyAllowsWebGpu === false) {
          throw new Error('The browser reports that Permissions Policy blocks WebGPU in this frame. The parent iframe controlled by modd.io must grant allow="webgpu"; a script inside the game cannot override that permission. Open the game in a top-level tab or ask the platform to allow WebGPU for embedded games.');
        }
        if (!nav.gpu || typeof nav.gpu.requestAdapter !== 'function') {
          const policyHint = embedded
            ? (policyAllowsWebGpu === true ? ' The frame policy reports webgpu allowed, so check Edge hardware acceleration, edge://gpu, browser version and GPU driver.' : ' Because this is an embedded game, the parent iframe may not grant allow="webgpu". The game source cannot add that parent permission.')
            : ' Check browser version, hardware acceleration and the browser GPU diagnostics page.';
          throw new Error(`navigator.gpu is not exposed by this browser context.${policyHint} Three.js/WebGL remains available.`);
        }

        // Prefer core WebGPU, but try Compatibility Mode as an additional path for older
        // or restricted adapters. Unsupported featureLevel options are caught and skipped.
        const adapterAttempts: Array<{ label: string; options?: Record<string, unknown> }> = [
          { label: 'high-performance adapter', options: { powerPreference: 'high-performance' } },
          { label: 'default adapter' },
          { label: 'low-power adapter', options: { powerPreference: 'low-power' } },
          { label: 'compatibility-mode adapter', options: { featureLevel: 'compatibility' } },
          { label: 'compatibility + low-power adapter', options: { featureLevel: 'compatibility', powerPreference: 'low-power' } },
          { label: 'compatibility + high-performance adapter', options: { featureLevel: 'compatibility', powerPreference: 'high-performance' } },
          { label: 'legacy fallback adapter', options: { forceFallbackAdapter: true } },
        ];
        const adapterFailures: string[] = [];
        let adapter: any = null;
        let device: any = null;
        for (const attempt of adapterAttempts) {
          let candidateAdapter: any = null;
          try {
            candidateAdapter = attempt.options
              ? await nav.gpu.requestAdapter(attempt.options)
              : await nav.gpu.requestAdapter();
          } catch (error) {
            adapterFailures.push(`${attempt.label}: ${error instanceof Error ? error.message : String(error)}`);
            continue;
          }
          if (!candidateAdapter) {
            adapterFailures.push(`${attempt.label}: no adapter returned`);
            continue;
          }
          try {
            candidateDevice = await candidateAdapter.requestDevice();
            adapter = candidateAdapter;
            device = candidateDevice;
            break;
          } catch (error) {
            adapterFailures.push(`${attempt.label} device: ${error instanceof Error ? error.message : String(error)}`);
            candidateDevice = null;
          }
        }
        if (!adapter || !device) {
          const iframeHint = embedded && policyAllowsWebGpu !== true
            ? ' This is an embedded game and the adapter requests all returned null; the likely platform-level fix is granting allow="webgpu" on the parent modd.io iframe. The child game cannot grant it itself.'
            : '';
          throw new Error(`No WebGPU adapter/device could be initialized. ${adapterFailures.join(' | ')}${iframeHint} Check hardware acceleration and the browser GPU diagnostics page. Three.js/WebGL remains active.`);
        }

        const context = (canvas as any).getContext('webgpu');
        if (!context) throw new Error('The WebGPU canvas context could not be created. The browser may be denying WebGPU to this frame.');
        if (typeof nav.gpu.getPreferredCanvasFormat !== 'function') throw new Error('The WebGPU implementation does not provide getPreferredCanvasFormat().');
        const format = nav.gpu.getPreferredCanvasFormat();
        // Some Dawn/browser compositor paths copy the WebGPU canvas into the presentation
        // destination. Explicitly include COPY_DST alongside RENDER_ATTACHMENT so the swapchain
        // destination supports both copying and rendering rather than failing at submit/present.
        context.configure({ device, format, alphaMode: 'opaque', usage: 0x10 | 0x02 }); // RENDER_ATTACHMENT | COPY_DST
        // Force the browser to validate the configured swap chain before shader/pipeline work.
        const firstSwapTexture = context.getCurrentTexture();
        firstSwapTexture.createView();
        const sceneFormat = 'rgba8unorm';
        const shader = device.createShaderModule({ code: SHADER, label: 'Moddcraft Voxolith-compatible voxel shader' });
        const skyShader = device.createShaderModule({ code: SKY_SHADER, label: 'Voxolith classic sky atmosphere (WGSL port)' });
        const postShader = device.createShaderModule({ code: POST_SHADER, label: 'Moddcraft WebGPU post-processing shader' });
        // Compilation diagnostics are checked before any WebGPU canvas can be promoted over
        // the working Three.js renderer. Pipeline creation is async so invalid WGSL/descriptors
        // reject here and cleanly enter the normal WebGL recovery path instead of drawing black.
        const moduleEntries: Array<[string, any]> = [
          ['voxel scene', shader], ['atmosphere sky', skyShader], ['post-processing', postShader],
        ];
        const compileMessages = (await Promise.all(moduleEntries.map(async ([name, module]) => {
          if (typeof module.getCompilationInfo !== 'function') return [];
          const info = await module.getCompilationInfo();
          return (info.messages || [])
            .filter((message: any) => message.type === 'error')
            .map((message: any) => `${name} WGSL ${message.lineNum || 0}:${message.linePos || 0} ${message.message}`);
        }))).flat();
        if (compileMessages.length) throw new Error(`WebGPU shader compilation failed: ${compileMessages.join(' | ')}`);
        const pipeline = await device.createRenderPipelineAsync({
          label: 'Moddcraft textured Voxolith-compatible voxel terrain',
          layout: 'auto',
          vertex: { module: shader, entryPoint: 'vsMain', buffers: [{
            arrayStride: 32,
            attributes: [
              { shaderLocation: 0, offset: 0, format: 'float32x3' },
              { shaderLocation: 1, offset: 12, format: 'float32x2' },
              { shaderLocation: 2, offset: 20, format: 'float32x3' },
            ],
          }] },
          fragment: { module: shader, entryPoint: 'fsMain', targets: [{ format: sceneFormat }] },
          primitive: { topology: 'triangle-list', cullMode: 'none' },
          depthStencil: { format: 'depth24plus', depthWriteEnabled: true, depthCompare: 'less' },
        });
        const skyPipeline = await device.createRenderPipelineAsync({
          label: 'Moddcraft Voxolith atmosphere background', layout: 'auto',
          vertex: { module: skyShader, entryPoint: 'vsMain' },
          fragment: { module: skyShader, entryPoint: 'fsMain', targets: [{ format: sceneFormat }] },
          primitive: { topology: 'triangle-list', cullMode: 'none' },
        });
        const postPipeline = await device.createRenderPipelineAsync({
          label: 'Moddcraft WebGPU highlight bloom and color grade', layout: 'auto',
          vertex: { module: postShader, entryPoint: 'vsMain' },
          fragment: { module: postShader, entryPoint: 'fsMain', targets: [{ format }] },
          primitive: { topology: 'triangle-list', cullMode: 'none' },
        });
        // FrameUniforms is 18 vec4-sized slots (two matrices plus ten vec4 values).
        const uniformBuffer = device.createBuffer({ size: 288, usage: 0x40 | 0x08 }); // UNIFORM | COPY_DST
        // Until the renderer supplies its exact atlas, show a neutral fallback texture.
        let atlasTexture = device.createTexture({ size: { width: 1, height: 1, depthOrArrayLayers: 1 }, format: 'rgba8unorm', usage: 0x10 | 0x04 | 0x02 }); // RENDER_ATTACHMENT | TEXTURE_BINDING | COPY_DST
        device.queue.writeTexture({ texture: atlasTexture }, new Uint8Array([190, 190, 190, 255]), { bytesPerRow: 4, rowsPerImage: 1 }, { width: 1, height: 1, depthOrArrayLayers: 1 });
        const atlasSampler = device.createSampler({ magFilter: 'nearest', minFilter: 'nearest', addressModeU: 'clamp-to-edge', addressModeV: 'clamp-to-edge' });
        const bindGroup = device.createBindGroup({ layout: pipeline.getBindGroupLayout(0), entries: [
          { binding: 0, resource: { buffer: uniformBuffer } },
          { binding: 1, resource: atlasTexture.createView() },
          { binding: 2, resource: atlasSampler },
        ] });
        const skyBindGroup = device.createBindGroup({ layout: skyPipeline.getBindGroupLayout(0), entries: [
          { binding: 0, resource: { buffer: uniformBuffer } },
        ] });
        gpu = { gpu: nav.gpu, adapter, device, context, format, sceneFormat, pipeline, skyPipeline, postPipeline, uniformBuffer, bindGroup, skyBindGroup, postBindGroup: null, depthTexture: null, sceneColorTexture: null, atlasTexture, atlasSampler, cloudBuffer: null, cloudVertexCount: 0, sceneBuffer: null, sceneBufferCapacity: 0, sceneVertexCount: 0 };
        device.addEventListener?.('uncapturederror', (event: any) => {
          if (gpu?.device !== device || !enabled) return;
          failed = true; ready = false; renderGeneration++;
          lastSubmittedFrame = 0; consecutiveValidFrames = 0; lastVisibleChunkDrawCount = 0; lastVisibleVertexCount = 0;
          const message = event?.error?.message || 'uncaptured WebGPU validation error';
          initMessage = `WebGPU error; restored Three.js/WebGL fallback (${message}).`;
          console.warn('Moddcraft WebGPU validation error:', message);
          updateCanvasVisibility();
        });
        if (atlasSource) uploadTextureAtlas(atlasSource);
        if (cloudTransforms) uploadCloudGeometry(cloudTransforms);
        if (currentEntities && frame) uploadSceneGeometry(currentEntities, frame);
        device.lost?.then(() => {
          failed = true; ready = false; devicePromise = null; consecutiveValidFrames = 0; lastSubmittedFrame = 0; renderGeneration++;
          initMessage = 'WebGPU device was lost; use Three.js/WebGL or press F8 to retry.';
          disposeGpuBuffers(); updateCanvasVisibility();
        }).catch(() => undefined);
        ready = true;
        failed = false;
        let adapterSummary = 'adapter ready';
        // GPUAdapter.info is synchronous where exposed. Do not block renderer startup waiting
        // for optional adapter-identification APIs, which may be omitted for privacy reasons.
        try {
          const info = adapter.info;
          if (info) adapterSummary = [info.description, info.vendor, info.architecture].filter(Boolean).join(' / ') || adapterSummary;
        } catch { /* Adapter information is optional and may be privacy-restricted. */ }
        initMessage = `WebGPU is ready (${adapterSummary}). Building voxel terrain from Voxolith snapshots.`;
        resizeCanvas();
        scheduleBuildPump();
        candidateDevice = null; // Ownership has transferred only after setup completed.
        updateCanvasVisibility();
      } catch (error) {
        if (gpu?.device === candidateDevice) gpu = null;
        try { candidateDevice?.destroy?.(); } catch { /* Best-effort cleanup after partial initialization. */ }
        failed = true; ready = false;
        initMessage = `WebGPU unavailable (${error instanceof Error ? error.message : String(error)}); Three.js/WebGL remains active.`;
        console.warn('Moddcraft WebGPU initialization failed:', initMessage);
        // A manual F8 retry may succeed after a browser/device transient failure.
        devicePromise = null;
        updateCanvasVisibility();
      }
    })();
    return devicePromise;
  }

  function disposeGpuBuffers(): void {
    renderGeneration++;
    for (const entry of gpuChunks.values()) entry.vertexBuffer?.destroy?.();
    gpuChunks.clear();
    lastSubmittedFrame = 0;
    lastVisibleChunkDrawCount = 0;
    lastVisibleVertexCount = 0;
    if (gpu?.depthTexture) gpu.depthTexture.destroy?.();
    if (gpu?.sceneColorTexture) gpu.sceneColorTexture.destroy?.();
    if (gpu?.atlasTexture) gpu.atlasTexture.destroy?.();
    if (gpu?.cloudBuffer) gpu.cloudBuffer.destroy?.();
    if (gpu?.sceneBuffer) gpu.sceneBuffer.destroy?.();
    gpu = gpu ? { ...gpu, depthTexture: null, sceneColorTexture: null, postBindGroup: null, cloudBuffer: null, cloudVertexCount: 0, sceneBuffer: null, sceneBufferCapacity: 0, sceneVertexCount: 0 } : null;
    // Crucial after device loss: same-size canvases must still recreate GPU attachments.
    resizeKey = '';
  }

  function resizeCanvas(): void {
    if (!gpu || !frame) return;
    const dpr = Math.max(0.5, Math.min(frame.pixelRatio || 1, 1.0));
    const width = Math.max(1, Math.floor(frame.viewportWidth * dpr));
    const height = Math.max(1, Math.floor(frame.viewportHeight * dpr));
    const key = `${width}x${height}`;
    if (resizeKey === key) return;
    if (resizeKey) {
      // Outstanding submissions reference the old offscreen/depth attachments. Ignore their
      // completion callbacks and require three fresh frames at the new viewport size.
      renderGeneration++;
      lastSubmittedFrame = 0;
      consecutiveValidFrames = 0;
    }
    resizeKey = key;
    canvas.width = width; canvas.height = height;
    if (gpu.depthTexture) gpu.depthTexture.destroy?.();
    if (gpu.sceneColorTexture) gpu.sceneColorTexture.destroy?.();
    gpu.depthTexture = gpu.device.createTexture({ size: { width, height, depthOrArrayLayers: 1 }, format: 'depth24plus', usage: 0x10 }); // RENDER_ATTACHMENT
    gpu.sceneColorTexture = gpu.device.createTexture({
      label: 'Moddcraft WebGPU scene colour', size: { width, height, depthOrArrayLayers: 1 },
      format: gpu.sceneFormat, usage: 0x10 | 0x04 | 0x02,
    }); // RENDER_ATTACHMENT | TEXTURE_BINDING | COPY_DST
    gpu.postBindGroup = gpu.device.createBindGroup({ layout: gpu.postPipeline.getBindGroupLayout(0), entries: [
      { binding: 0, resource: gpu.sceneColorTexture.createView() },
    ] });
  }

  function rebuildBindGroup(): void {
    if (!gpu) return;
    gpu.bindGroup = gpu.device.createBindGroup({ layout: gpu.pipeline.getBindGroupLayout(0), entries: [
      { binding: 0, resource: { buffer: gpu.uniformBuffer } },
      { binding: 1, resource: gpu.atlasTexture.createView() },
      { binding: 2, resource: gpu.atlasSampler },
    ] });
  }

  function uploadTextureAtlas(source: CanvasImageSource): void {
    if (!gpu) return;
    const anySource = source as any;
    const width = Math.max(1, Math.floor(Number(anySource.width) || Number(anySource.videoWidth) || 1));
    const height = Math.max(1, Math.floor(Number(anySource.height) || Number(anySource.videoHeight) || 1));
    if (width <= 1 || height <= 1) {
      atlasUploaded = false; lastSubmittedFrame = 0; consecutiveValidFrames = 0; updateCanvasVisibility(); return;
    }
    try {
      const nextTexture = gpu.device.createTexture({ size: { width, height, depthOrArrayLayers: 1 }, format: 'rgba8unorm', usage: 0x10 | 0x04 | 0x02 }); // RENDER_ATTACHMENT | TEXTURE_BINDING | COPY_DST; required by Dawn's external-image upload path
      gpu.device.queue.copyExternalImageToTexture({ source: anySource }, { texture: nextTexture }, { width, height, depthOrArrayLayers: 1 });
      const oldTexture = gpu.atlasTexture;
      gpu.atlasTexture = nextTexture;
      rebuildBindGroup();
      if (oldTexture) oldTexture.destroy?.();
      atlasUploaded = true;
      initMessage = `WebGPU atlas loaded (${width}×${height}); waiting for visible terrain.`;
      updateCanvasVisibility();
    } catch (error) {
      atlasUploaded = false; lastSubmittedFrame = 0; consecutiveValidFrames = 0;
      initMessage = `WebGPU texture upload failed; Three.js/WebGL remains active (${error instanceof Error ? error.message : String(error)}).`;
      updateCanvasVisibility();
    }
  }

  function uploadCloudGeometry(transforms: Float32Array): void {
    cloudTransforms = transforms.slice();
    if (!gpu) return;
    const faces = FACE_DATA;
    const cornerOrder = TRIANGLE_CORNERS;
    const values: number[] = [];
    // transforms contain world-space x,y,z,sx,sy,sz tuples. UV x=-1 selects a flat cloud
    // material in the fragment shader; it still shares the terrain's depth buffer.
    for (let i = 0; i + 5 < transforms.length; i += 6) {
      const x = transforms[i], y = transforms[i + 1], z = transforms[i + 2];
      const sx = transforms[i + 3], sy = transforms[i + 4], sz = transforms[i + 5];
      for (let fi = 0; fi < faces.length; fi++) {
        const face = faces[fi];
        for (const corner of cornerOrder) {
          const point = face.p[corner];
          values.push(x + (point[0] - 0.5) * sx, y + (point[1] - 0.5) * sy, z + (point[2] - 0.5) * sz,
            -1, -1, face.shade * 0.96, face.shade * 0.98, face.shade);
        }
      }
    }
    const data = new Float32Array(values);
    const nextBuffer = data.length ? gpu.device.createBuffer({ size: Math.max(4, Math.ceil(data.byteLength / 4) * 4), usage: 0x20 | 0x08 }) : null;
    if (nextBuffer) gpu.device.queue.writeBuffer(nextBuffer, 0, data);
    if (gpu.cloudBuffer) gpu.cloudBuffer.destroy?.();
    gpu.cloudBuffer = nextBuffer;
    gpu.cloudVertexCount = data.length / 8;
  }

  function pushVertex(values: number[], p: readonly number[], uv: readonly number[], tint: readonly number[]): void {
    values.push(p[0], p[1], p[2], uv[0], uv[1], tint[0], tint[1], tint[2]);
  }

  function appendQuad(values: number[], points: readonly (readonly number[])[], tint: readonly number[], uv: readonly number[] = [-2, -2]): void {
    for (const corner of TRIANGLE_CORNERS) pushVertex(values, points[corner], uv, tint);
  }

  /** A compact box builder used for GPU-rendered players, mobs, held items and drops. */
  function appendBox(
    values: number[], center: readonly [number, number, number], size: readonly [number, number, number],
    yaw: number, color: readonly [number, number, number], tileId: number | null = null,
  ): void {
    const cs = Math.cos(yaw), sn = Math.sin(yaw);
    for (let faceIndex = 0; faceIndex < FACE_DATA.length; faceIndex++) {
      const face = FACE_DATA[faceIndex];
      for (const corner of TRIANGLE_CORNERS) {
        const point = face.p[corner];
        const lx = (point[0] - 0.5) * size[0];
        const ly = (point[1] - 0.5) * size[1];
        const lz = (point[2] - 0.5) * size[2];
        const p: [number, number, number] = [center[0] + lx * cs + lz * sn, center[1] + ly, center[2] - lx * sn + lz * cs];
        const uv = tileId === null ? [-2, -2] as const : atlasUvForFace(tileForBlock(tileId, faceIndex), point, faceIndex);
        pushVertex(values, p, uv, [color[0] * face.shade, color[1] * face.shade, color[2] * face.shade]);
      }
    }
  }

  function appendBillboard(values: number[], center: readonly [number, number, number], halfSize: number,
    right: readonly number[], up: readonly number[], color: readonly [number, number, number]): void {
    const points: [number, number, number][] = [];
    for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      points.push([
        center[0] + right[0] * halfSize * sx + up[0] * halfSize * sy,
        center[1] + right[1] * halfSize * sx + up[1] * halfSize * sy,
        center[2] + right[2] * halfSize * sx + up[2] * halfSize * sy,
      ]);
    }
    appendQuad(values, [points[0], points[1], points[2], points[3]], color);
  }

  function hash01(seed: number): number {
    let n = Math.imul((seed | 0) ^ 0x9e3779b9, 0x85ebca6b);
    n ^= n >>> 13; n = Math.imul(n, 0xc2b2ae35); n ^= n >>> 16;
    return (n >>> 0) / 4294967296;
  }

  function buildSceneVertices(entities: VoxolithEntitySnapshot, currentFrame: VoxolithCameraFrame): Float32Array {
    const values: number[] = [];
    const cam = currentFrame.cameraPosition;
    const right = currentFrame.cameraRight || [1, 0, 0];
    const up = currentFrame.cameraUp || [0, 1, 0];
    const forward = currentFrame.cameraForward || [0, 0, -1];
    const cameraYaw = Math.atan2(forward[0], -forward[2]);
    // The sky atmosphere pass draws the sun and moon from the same time-of-day directions;
    // don't add the old independent billboards here or the celestial discs would double up.

    for (const player of entities.players || []) {
      if (player.dead) {
        appendBox(values, [player.x, player.y + 0.16, player.z], [0.78, 0.22, 0.42], player.yaw, [0.72, 0.16, 0.16]);
        continue;
      }
      const hurt = (player.hurtTicks || 0) > 0;
      const shirt: [number, number, number] = hurt ? [1.0, 0.12, 0.12] : [0.28, 0.52, 0.76];
      const skin: [number, number, number] = hurt ? [1.0, 0.20, 0.18] : [0.86, 0.67, 0.51];
      const pants: [number, number, number] = hurt ? [0.9, 0.12, 0.12] : [0.19, 0.28, 0.42];
      if (player.isLocal && !currentFrame.thirdPerson) {
        // First-person arm and held object are also rendered in the WebGPU scene.
        const armCenter: [number, number, number] = [cam[0] + forward[0] * 0.86 + right[0] * 0.40 + up[0] * -0.32,
          cam[1] + forward[1] * 0.86 + right[1] * 0.40 + up[1] * -0.32,
          cam[2] + forward[2] * 0.86 + right[2] * 0.40 + up[2] * -0.32];
        appendBox(values, armCenter, [0.18, 0.42, 0.18], cameraYaw, skin);
        if (player.heldItem > 0 && (player.heldCount || 0) > 0) {
          const itemCenter: [number, number, number] = [cam[0] + forward[0] * 0.92 + right[0] * 0.28 + up[0] * -0.21,
            cam[1] + forward[1] * 0.92 + right[1] * 0.28 + up[1] * -0.21,
            cam[2] + forward[2] * 0.92 + right[2] * 0.28 + up[2] * -0.21];
          if (player.heldItem <= 167) appendBox(values, itemCenter, [0.24, 0.24, 0.24], cameraYaw, [1, 1, 1], player.heldItem);
          else appendBox(values, itemCenter, [0.11, 0.48, 0.11], cameraYaw, [0.75, 0.76, 0.78]);
        }
        continue;
      }
      const x = player.x, y = player.y, z = player.z, yaw = player.yaw || 0;
      appendBox(values, [x, y + 1.00, z], [0.48, 0.76, 0.30], yaw, shirt);
      appendBox(values, [x, y + 1.55, z], [0.38, 0.38, 0.38], yaw, skin);
      appendBox(values, [x - Math.cos(yaw) * 0.32, y + 1.00, z + Math.sin(yaw) * 0.32], [0.17, 0.60, 0.19], yaw, shirt);
      appendBox(values, [x + Math.cos(yaw) * 0.32, y + 1.00, z - Math.sin(yaw) * 0.32], [0.17, 0.60, 0.19], yaw, shirt);
      appendBox(values, [x - 0.13, y + 0.30, z], [0.19, 0.58, 0.21], yaw, pants);
      appendBox(values, [x + 0.13, y + 0.30, z], [0.19, 0.58, 0.21], yaw, pants);
      if (player.heldItem > 0 && (player.heldCount || 0) > 0) {
        const held: [number, number, number] = [x + Math.sin(yaw) * 0.43 + 0.30, y + 1.06, z + Math.cos(yaw) * 0.43];
        if (player.heldItem <= 167) appendBox(values, held, [0.22, 0.22, 0.22], yaw, [1, 1, 1], player.heldItem);
        else appendBox(values, held, [0.10, 0.43, 0.10], yaw, [0.70, 0.72, 0.76]);
      }
    }

    const mobColors: Record<string, [number, number, number]> = {
      pig: [0.86, 0.47, 0.53], sheep: [0.82, 0.80, 0.72], cow: [0.45, 0.30, 0.20],
      chicken: [0.92, 0.88, 0.69], rabbit: [0.66, 0.54, 0.43], fox: [0.85, 0.34, 0.10],
      wolf: [0.48, 0.46, 0.43], deer: [0.58, 0.38, 0.20],
    };
    for (const animal of entities.animals || []) {
      const base = mobColors[animal.kind] || [0.64, 0.62, 0.54];
      const bodyColor: [number, number, number] = animal.hurtTicks > 0 ? [1.0, 0.12, 0.12] : base;
      const small = animal.kind === 'chicken' || animal.kind === 'rabbit';
      const bodySize: [number, number, number] = small ? [0.42, 0.34, 0.50] : [0.64, 0.52, 0.82];
      const headSize: [number, number, number] = small ? [0.25, 0.24, 0.25] : [0.34, 0.34, 0.34];
      const yaw = animal.yaw || 0;
      const fx = Math.sin(yaw), fz = Math.cos(yaw);
      appendBox(values, [animal.x, animal.y + bodySize[1] * 0.70, animal.z], bodySize, yaw, bodyColor);
      appendBox(values, [animal.x + fx * (bodySize[2] * 0.53), animal.y + bodySize[1] * 1.35, animal.z + fz * (bodySize[2] * 0.53)], headSize, yaw, bodyColor);
      if (animal.kind === 'wolf') {
        appendBox(values, [animal.x, animal.y + 0.76, animal.z + 0.54], [0.20, 0.20, 0.32], yaw, [0.42, 0.40, 0.37]);
        appendBox(values, [animal.x - fx * 0.20, animal.y + 1.10, animal.z - fz * 0.47], [0.13, 0.20, 0.13], yaw, [0.40, 0.38, 0.35]);
        appendBox(values, [animal.x + fx * 0.20, animal.y + 1.10, animal.z - fz * 0.47], [0.13, 0.20, 0.13], yaw, [0.40, 0.38, 0.35]);
      } else if (animal.kind === 'deer') {
        appendBox(values, [animal.x - fx * 0.17, animal.y + 1.32, animal.z - fz * 0.54], [0.06, 0.28, 0.06], yaw, [0.71, 0.60, 0.39]);
        appendBox(values, [animal.x + fx * 0.17, animal.y + 1.32, animal.z - fz * 0.54], [0.06, 0.28, 0.06], yaw, [0.71, 0.60, 0.39]);
      }
      const legY = animal.y + (small ? 0.12 : 0.18);
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        appendBox(values, [animal.x + sx * bodySize[0] * 0.31, legY, animal.z + sz * bodySize[2] * 0.29], [0.12, small ? 0.24 : 0.34, 0.12], yaw, [0.29, 0.25, 0.21]);
      }
    }

    for (const drop of entities.drops || []) {
      if (drop.item > 0 && drop.item <= 167) appendBox(values, [drop.x, drop.y + 0.10, drop.z], [0.22, 0.22, 0.22], (drop.age || 0) * 0.05, [1, 1, 1], drop.item);
      else {
        const tint = [0.45 + hash01(drop.item) * 0.45, 0.35 + hash01(drop.item + 19) * 0.50, 0.25 + hash01(drop.item + 43) * 0.60] as [number, number, number];
        appendBox(values, [drop.x, drop.y + 0.12, drop.z], [0.20, 0.20, 0.20], (drop.age || 0) * 0.05, tint);
      }
    }
    for (const sand of entities.fallingSand || []) {
      const block = sand.block || 6;
      appendBox(values, [sand.x + 0.5, sand.y + 0.5 - Math.max(0, Math.min(1, sand.progress || 0)), sand.z + 0.5], [0.98, 0.98, 0.98], 0, [1, 1, 1], block <= 167 ? block : 6);
    }

    const tick = currentFrame.tick || 0;
    for (const hit of entities.criticalHits || []) {
      const age = tick - hit.time;
      if (age < 0 || age > 12) continue;
      for (let i = 0; i < 7; i++) {
        const a = hash01(hit.eventId * 31 + i * 3) * Math.PI * 2;
        const r = 0.20 + age * 0.025 + hash01(hit.eventId + i * 11) * 0.25;
        appendBox(values, [hit.x + Math.cos(a) * r, hit.y + 0.75 + hash01(i + hit.eventId) * 0.6 + age * 0.02, hit.z + Math.sin(a) * r], [0.055, 0.055, 0.055], 0, [1.0, 0.68, 0.10]);
      }
    }
    for (const event of entities.breakEvents || []) {
      const age = tick - event.time;
      if (age < 0 || age > 9) continue;
      const color = event.block >= 32 && event.block <= 35 ? [0.55, 0.80, 1.0] as [number, number, number] : paletteColor(event.block);
      for (let i = 0; i < 6; i++) {
        const dx = (hash01(event.id * 17 + i) - 0.5) * (0.5 + age * 0.08);
        const dy = hash01(event.id * 23 + i * 3) * (0.35 + age * 0.06);
        const dz = (hash01(event.id * 29 + i * 7) - 0.5) * (0.5 + age * 0.08);
        appendBox(values, [event.x + 0.5 + dx, event.y + 0.5 + dy, event.z + 0.5 + dz], [0.055, 0.055, 0.055], 0, color);
      }
    }
    for (const death of entities.deaths || []) {
      const age = tick - death.time;
      if (age < 0 || age > 20) continue;
      for (let i = 0; i < 10; i++) {
        const a = hash01(death.eventId * 5 + i * 13) * Math.PI * 2;
        const r = 0.15 + age * 0.028 + hash01(i + death.eventId) * 0.20;
        appendBox(values, [death.x + Math.cos(a) * r, death.y + 0.15 + hash01(i * 7 + death.eventId) * 0.7 + age * 0.015, death.z + Math.sin(a) * r], [0.05, 0.05, 0.05], 0, [0.94, 0.96, 1.0]);
      }
    }

    // GPU rain uses deterministic world-space streaks and block-height checks, so the GPU
    // viewport still has precipitation when it covers the Three.js canvas.
    if (currentFrame.raining) {
      const particleCount = currentFrame.storm ? 240 : 140;
      const rightVec = right;
      for (let i = 0; i < particleCount; i++) {
        const seed = i * 101 + Math.floor(tick / 2) * 7;
        const x = cam[0] + (hash01(seed + 1) - 0.5) * 42;
        const z = cam[2] + (hash01(seed + 2) - 0.5) * 42;
        const fall = (tick * (currentFrame.storm ? 0.72 : 0.44) + i * 13.17) % 26;
        const y = cam[1] + 10 - fall;
        const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z);
        if (getWorldBlock(ix, iy, iz) > 0) {
          const splashY = iy + 1.015;
          appendBillboard(values, [x, splashY, z], 0.035, rightVec, up, [0.58, 0.84, 1.0]);
        } else {
          const start: [number, number, number] = [x - rightVec[0] * 0.018, y, z - rightVec[2] * 0.018];
          const end: [number, number, number] = [x + rightVec[0] * 0.018, y - (currentFrame.storm ? 0.58 : 0.40), z + rightVec[2] * 0.018];
          const p0: [number, number, number] = [start[0], start[1], start[2]];
          const p1: [number, number, number] = [end[0], end[1], end[2]];
          const p2: [number, number, number] = [end[0] + rightVec[0] * 0.036, end[1], end[2] + rightVec[2] * 0.036];
          const p3: [number, number, number] = [start[0] + rightVec[0] * 0.036, start[1], start[2] + rightVec[2] * 0.036];
          appendQuad(values, [p0, p1, p2, p3], [0.52, 0.76, 1.0]);
        }
      }
    }
    return new Float32Array(values);
  }

  function uploadSceneGeometry(entities: VoxolithEntitySnapshot, currentFrame: VoxolithCameraFrame): void {
    if (!gpu) return;
    const data = buildSceneVertices(entities, currentFrame);
    const bytes = Math.max(4, data.byteLength);
    if (!gpu.sceneBuffer || gpu.sceneBufferCapacity < bytes) {
      const old = gpu.sceneBuffer;
      let capacity = Math.max(4096, gpu.sceneBufferCapacity || 0);
      while (capacity < bytes) capacity *= 2;
      gpu.sceneBuffer = gpu.device.createBuffer({ size: capacity, usage: 0x20 | 0x08 }); // VERTEX | COPY_DST
      gpu.sceneBufferCapacity = capacity;
      old?.destroy?.();
    }
    if (data.length) gpu.device.queue.writeBuffer(gpu.sceneBuffer, 0, data);
    gpu.sceneVertexCount = data.length / 8;
  }

  function tileForBlock(id: number, faceIndex: number): number {
    // Only the explicit water IDs are fluid; atlas cells 33-35 are reserved for
    // grass side, grass top, and log-end textures and are not block IDs.
    if (isWaterBlockId(id)) return 116;
    if (id === 1) return faceIndex === 2 ? 34 : faceIndex === 3 ? 2 : 33;
    if (id === 4 && (faceIndex === 2 || faceIndex === 3)) return 35;
    return Math.max(0, Math.min(167, id));
  }

  function atlasUvForFace(tileId: number, point: readonly number[], faceIndex: number): [number, number] {
    const columns = 8, rows = 21, tileSize = 64, inset = 1;
    let localU: number, localV: number;
    if (faceIndex === 2 || faceIndex === 3) { localU = point[0]; localV = point[2]; }
    else if (faceIndex === 0 || faceIndex === 1) { localU = point[2]; localV = 1 - point[1]; }
    else { localU = point[0]; localV = 1 - point[1]; }
    const col = tileId % columns, row = Math.floor(tileId / columns);
    const px = col * tileSize + inset + localU * (tileSize - inset * 2);
    const py = row * tileSize + inset + localV * (tileSize - inset * 2);
    return [px / (columns * tileSize), py / (rows * tileSize)];
  }

  function getWorldBlock(x: number, y: number, z: number): number {
    if (!snapshot || y < 0 || y >= snapshot.worldHeight) return 0;
    const size = snapshot.chunkSize;
    const cx = Math.floor(x / size), cz = Math.floor(z / size);
    const chunk = chunkMap.get(chunkKey(cx, cz));
    if (!chunk) return 0;
    const lx = floorMod(x, size), lz = floorMod(z, size);
    return chunk.blocks[(y * size + lz) * size + lx] || 0;
  }

  function paletteColor(type: number): [number, number, number] {
    const palette = snapshot?.paletteRGBA;
    const offset = Math.max(0, Math.min(255, type)) * 4;
    if (palette && palette[offset + 3] > 0) return [palette[offset], palette[offset + 1], palette[offset + 2]];
    // Deterministic fallback tint keeps new/unknown block IDs visibly distinct.
    const h = Math.imul(type + 17, 2654435761) >>> 0;
    return [0.24 + ((h & 255) / 255) * 0.42, 0.24 + (((h >>> 8) & 255) / 255) * 0.42, 0.24 + (((h >>> 16) & 255) / 255) * 0.42];
  }

  function buildChunkVertices(chunk: ChunkRecord): Float32Array {
    const size = snapshot?.chunkSize || 8;
    const height = snapshot?.worldHeight || 96;
    const startX = chunk.cx * size, startZ = chunk.cz * size;
    const values: number[] = [];
    for (let y = 0; y < height; y++) {
      for (let z = 0; z < size; z++) {
        for (let x = 0; x < size; x++) {
          const id = chunk.blocks[(y * size + z) * size + x] || 0;
          if (!id) continue;
          const currentIsWater = isWaterBlockId(id);
          const currentWaterFill = waterFillForId(id);
          const isLava = id === 88 || id === 89;
          const tint: [number, number, number] = currentIsWater ? [0.53, 0.78, 1.0] : isLava ? [1.0, 0.64, 0.36] : [1, 1, 1];
          for (let faceIndex = 0; faceIndex < FACE_DATA.length; faceIndex++) {
            const face = FACE_DATA[faceIndex];
            const neighbour = getWorldBlock(startX + x + face.d[0], y + face.d[1], startZ + z + face.d[2]);
            const neighbourIsWater = isWaterBlockId(neighbour);
            let faceVisible = true;
            let waterSideLower = 0;
            if (currentIsWater) {
              if (faceIndex === 2) {
                // Partial-flow surfaces sit below the block top, so their top face stays visible
                // even when a solid/flow block occupies the next voxel cell above it.
                faceVisible = neighbour === 0 || currentWaterFill < 0.999;
              } else if (faceIndex === 3) {
                faceVisible = neighbour === 0;
              } else if (neighbour === 0) {
                faceVisible = true;
              } else if (neighbourIsWater) {
                // Render only the exposed upper strip where a stronger flow meets a lower flow.
                const neighbourFill = waterFillForId(neighbour);
                faceVisible = currentWaterFill > neighbourFill + 0.001;
                waterSideLower = neighbourFill;
              } else {
                faceVisible = false;
              }
            } else {
              // Keep terrain faces at the shoreline; the water surface is built separately.
              faceVisible = neighbour === 0 || neighbourIsWater;
            }
            if (!faceVisible) continue;
            const tile = tileForBlock(id, faceIndex);
            const worldPoints = face.p.map((point) => {
              let localY: number = point[1];
              if (currentIsWater) {
                if (faceIndex === 2) localY = currentWaterFill;
                else if (faceIndex === 0 || faceIndex === 1 || faceIndex === 4 || faceIndex === 5) {
                  localY = waterSideLower + point[1] * Math.max(0, currentWaterFill - waterSideLower);
                }
              }
              return [startX + x + point[0], y + localY, startZ + z + point[2]] as const;
            });
            for (const corner of TRIANGLE_CORNERS) {
              const point = worldPoints[corner];
              const uv = atlasUvForFace(tile, face.p[corner], faceIndex);
              values.push(point[0], point[1], point[2], uv[0], uv[1], tint[0] * face.shade, tint[1] * face.shade, tint[2] * face.shade);
            }
          }
        }
      }
    }
    return new Float32Array(values);
  }

  function buildOneChunk(key: string): void {
    if (!gpu || !snapshot || !enabled) return;
    const source = chunkMap.get(key);
    const old = gpuChunks.get(key);
    if (!source) {
      old?.vertexBuffer?.destroy?.(); gpuChunks.delete(key); updateCanvasVisibility(); return;
    }
    // The snapshot blocks are immutable and versioned, so skip uploads if nothing changed.
    if (old && old.source.revision === source.revision && old.source.editSignature === source.editSignature) return;
    const vertices = buildChunkVertices(source);
    old?.vertexBuffer?.destroy?.();
    let vertexBuffer: any | null = null;
    if (vertices.length > 0) {
      vertexBuffer = gpu.device.createBuffer({ size: Math.max(4, Math.ceil(vertices.byteLength / 4) * 4), usage: 0x20 | 0x08 }); // VERTEX | COPY_DST
      gpu.device.queue.writeBuffer(vertexBuffer, 0, vertices);
    }
    gpuChunks.set(key, { source, vertexBuffer, vertexCount: vertices.length / 8, min: [source.cx * (snapshot.chunkSize), 0, source.cz * snapshot.chunkSize], max: [(source.cx + 1) * snapshot.chunkSize, snapshot.worldHeight, (source.cz + 1) * snapshot.chunkSize] });
    updateCanvasVisibility();
  }

  function scheduleBuildPump(): void {
    if (pumpScheduled || !enabled || !ready || !dirtyQueue.length) return;
    pumpScheduled = true;
    const process = (deadline?: { timeRemaining: () => number }): void => {
      pumpScheduled = false;
      let built = 0;
      // Keep each idle task bounded; a snapshot can contain many chunks around the player.
      while (dirtyQueue.length && built < 2 && (built === 0 || !deadline || deadline.timeRemaining() > 3)) {
        const key = dirtyQueue.shift()!; dirtySet.delete(key);
        try { buildOneChunk(key); } catch (error) { failed = true; initMessage = `WebGPU chunk build failed: ${error instanceof Error ? error.message : String(error)}`; updateCanvasVisibility(); return; }
        built++;
      }
      if (dirtyQueue.length) scheduleBuildPump();
    };
    const idle = (window as Window & { requestIdleCallback?: (cb: (deadline: { timeRemaining: () => number }) => void, options?: { timeout: number }) => number }).requestIdleCallback;
    if (idle) idle(process, { timeout: 180 }); else window.setTimeout(() => process(), 0);
  }

  function intersectsFrustum(chunk: GpuChunk, planes: Float32Array): boolean {
    if (planes.length < 24) return true;
    for (let i = 0; i < 6; i++) {
      const j = i * 4, nx = planes[j], ny = planes[j + 1], nz = planes[j + 2], d = planes[j + 3];
      const x = nx >= 0 ? chunk.max[0] : chunk.min[0];
      const y = ny >= 0 ? chunk.max[1] : chunk.min[1];
      const z = nz >= 0 ? chunk.max[2] : chunk.min[2];
      if (nx * x + ny * y + nz * z + d < 0) return false;
    }
    return true;
  }

  function hasProjectedTerrain(chunk: GpuChunk, matrix: Float32Array): boolean {
    // Conservative homogeneous clip test: reject an AABB only if all eight corners
    // are outside the same clip plane. Testing whether any one corner is inside the
    // viewport incorrectly culls tall chunks when looking sharply up or down.
    if (matrix.length < 16 || !Array.from(matrix).every(Number.isFinite)) return true;
    const e = matrix;
    const clips: Array<[number, number, number, number]> = [];
    for (const x of [chunk.min[0], chunk.max[0]])
      for (const y of [chunk.min[1], chunk.max[1]])
        for (const z of [chunk.min[2], chunk.max[2]]) {
          const cx = e[0] * x + e[4] * y + e[8] * z + e[12];
          const cy = e[1] * x + e[5] * y + e[9] * z + e[13];
          const cz = e[2] * x + e[6] * y + e[10] * z + e[14];
          const cw = e[3] * x + e[7] * y + e[11] * z + e[15];
          if (![cx, cy, cz, cw].every(Number.isFinite)) return true;
          clips.push([cx, cy, cz, cw]);
        }
    if (clips.every(p => p[3] <= 1e-5)) return false;
    const outsideTests: Array<(p: [number, number, number, number]) => boolean> = [
      p => p[0] < -p[3], p => p[0] > p[3],
      p => p[1] < -p[3], p => p[1] > p[3],
      p => p[2] < 0, p => p[2] > p[3],
    ];
    return !outsideTests.some(outside => clips.every(outside));
  }

  function hasPrimaryRenderableFrame(): boolean {
    // Promotion is gated once by real visible terrain in renderFrame. After that, the
    // renderer remains primary through sky-only views and steep camera pitches. If any
    // chunk changes, its previous buffer remains visible until the atomic replacement.
    return terrainEverValidated && !!frame && !!snapshot && atlasUploaded && hasTerrainGeometry();
  }

  function renderFrame(): void {
    let validationScopeOpen = false;
    if (!gpu || !frame || !snapshot || !enabled || !pageVisible || failed || !atlasUploaded) {
      renderGeneration++;
      lastSubmittedFrame = 0; consecutiveValidFrames = 0;
      lastVisibleChunkDrawCount = 0; lastVisibleVertexCount = 0;
      updateCanvasVisibility(); return;
    }
    // Validate the camera data before touching the WebGPU canvas. A malformed matrix or
    // an empty snapshot must leave Three.js/WebGL responsible for the visible terrain.
    if (frame.viewProjection.length < 16 || !Array.from(frame.viewProjection).every(Number.isFinite) ||
        !frame.sky.every(Number.isFinite) || !Number.isFinite(frame.daylight)) {
      renderGeneration++;
      lastSubmittedFrame = 0; consecutiveValidFrames = 0; lastVisibleChunkDrawCount = 0; lastVisibleVertexCount = 0;
      initMessage = 'WebGPU is waiting for a valid camera frame; Three.js/WebGL terrain remains active.';
      updateCanvasVisibility(); return;
    }
    try {
      resizeCanvas();
      const { device, context, pipeline, uniformBuffer, bindGroup } = gpu;
      visibleChunksToDraw.length = 0;
      let visibleVertices = 0;
      let visibleSources = 0;
      let visibleChunkPending = false;
      const size = snapshot?.chunkSize || 8;
      const height = snapshot?.worldHeight || 96;
      const verticalLook = Math.abs(frame.cameraForward?.[1] || 0) > 0.92;
      // Readiness is judged against chunks that overlap the actual camera frustum, not
      // merely any GPU buffer anywhere in the world. Missing/stale visible chunks keep
      // the proven Three.js renderer visible until their replacements are built.
      for (const [key, source] of chunkMap) {
        const bounds: GpuChunk = {
          source, vertexBuffer: null, vertexCount: 0,
          min: [source.cx * size, 0, source.cz * size],
          max: [(source.cx + 1) * size, height, (source.cz + 1) * size],
        };
        if (!verticalLook && frame.frustumPlanes.length >= 24 && !intersectsFrustum(bounds, frame.frustumPlanes)) continue;
        if (!verticalLook && !hasProjectedTerrain(bounds, frame.viewProjection)) continue;
        visibleSources++;
        const built = gpuChunks.get(key);
        if (!built) {
          visibleChunkPending = true;
          markDirty(key);
          continue;
        }
        const sourceIsCurrent = built.source.revision === source.revision && built.source.editSignature === source.editSignature;
        if (!sourceIsCurrent) {
          markDirty(key);
          // Reuse an old non-empty mesh until the replacement is finished. If the old
          // mesh is empty, keep WebGL active because there is no safe terrain to show.
          if (!built.vertexBuffer || built.vertexCount <= 0) { visibleChunkPending = true; continue; }
        }
        // A correctly built empty/air chunk is ready, not pending. It simply contributes
        // no draw call; primary promotion still requires at least one visible non-empty mesh.
        if (!built.vertexBuffer || built.vertexCount <= 0) continue;
        visibleChunksToDraw.push(built);
        visibleVertices += built.vertexCount;
      }
      const hasVisibleTerrain = visibleChunksToDraw.length > 0 && visibleVertices > 0;
      // A primary frame must have complete, current terrain for everything intersecting this
      // view. A partial set of chunks can look like a black/empty world while nearby meshes are
      // still compiling. Only a genuinely sky-facing camera may use a sky-only primary frame.
      const cameraForwardY = frame.cameraForward?.[1] ?? 0;
      const skyOnlyView = cameraForwardY >= 0.82;
      const visibleTerrainReady = hasVisibleTerrain && !visibleChunkPending;
      const validatedSkyOnlyFrame = !hasVisibleTerrain && !visibleChunkPending && skyOnlyView && terrainEverValidated;
      if (!visibleTerrainReady && !validatedSkyOnlyFrame) {
        renderGeneration++; lastSubmittedFrame = 0; consecutiveValidFrames = 0;
        lastVisibleChunkDrawCount = 0; lastVisibleVertexCount = 0;
        initMessage = visibleChunkPending
          ? 'Waiting for all camera-visible WebGPU chunks; Three.js/WebGL remains visible to prevent terrain gaps.'
          : 'No complete camera-visible WebGPU terrain yet; Three.js/WebGL remains visible.';
        if (visibleSources > 0 || visibleChunkPending) scheduleBuildPump();
        updateCanvasVisibility(); return;
      }
      if (visibleChunkPending) scheduleBuildPump();
      if (!gpu.sceneColorTexture || !gpu.depthTexture || !gpu.postBindGroup) {
        initMessage = 'WebGPU attachments are rebuilding; Three.js/WebGL remains active.';
        renderGeneration++; lastSubmittedFrame = 0; consecutiveValidFrames = 0; updateCanvasVisibility(); return;
      }
      const uniformData = new Float32Array(72);
      uniformData.set(frame.viewProjection, 0);
      const inverse = frame.inverseViewProjection && frame.inverseViewProjection.length >= 16 && Array.from(frame.inverseViewProjection).every(Number.isFinite)
        ? frame.inverseViewProjection
        : new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
      uniformData.set(inverse, 16);
      uniformData.set([frame.sky[0], frame.sky[1], frame.sky[2], frame.daylight], 32);
      uniformData.set([...(frame.sunDirection || [0.2, 0.8, 0.4]), frame.sunIntensity ?? frame.daylight], 36);
      uniformData.set([...(frame.moonDirection || [-0.2, -0.8, -0.4]), frame.moonIntensity ?? 0], 40);
      uniformData.set([...(frame.skyTop || frame.sky), frame.nightFactor ?? (1 - frame.daylight)], 44);
      uniformData.set([...(frame.skyHorizon || frame.sky), Math.max(0, Math.min(1, frame.cloudCover ?? 0))], 48);
      uniformData.set([...(frame.sunColor || [1, 0.92, 0.78]), frame.sunIntensity ?? frame.daylight], 52);
      uniformData.set([...(frame.moonColor || [0.82, 0.87, 1]), frame.moonIntensity ?? 0], 56);
      uniformData.set([...(frame.cloudColor || [0.82, 0.87, 0.94]), (frame.tick || 0) / 20], 60);
      uniformData.set([frame.cameraPosition[0], frame.cameraPosition[1], frame.cameraPosition[2], frame.storm ? 1 : frame.raining ? 0.35 : 0], 64);
      uniformData.set([canvas.width || frame.viewportWidth, canvas.height || frame.viewportHeight, ...(frame.cloudDrift || [0.1, -0.06])], 68);
      device.queue.writeBuffer(uniformBuffer, 0, uniformData);
      device.pushErrorScope('validation');
      validationScopeOpen = true;
      const command = device.createCommandEncoder({ label: 'Moddcraft WebGPU Voxolith atmosphere, voxel scene and post-process' });
      const sceneView = gpu.sceneColorTexture.createView();
      // Draw atmosphere first as a full-screen ray background. This uses inverse VP and therefore
      // follows camera pitch/yaw without needing a sky sphere that can disappear at steep angles.
      const skyPass = command.beginRenderPass({
        colorAttachments: [{ view: sceneView, clearValue: {
          r: Math.max(0.08, Math.min(1, linearToSrgb(frame.sky[0]))),
          g: Math.max(0.10, Math.min(1, linearToSrgb(frame.sky[1]))),
          b: Math.max(0.14, Math.min(1, linearToSrgb(frame.sky[2]))), a: 1,
        }, loadOp: 'clear', storeOp: 'store' }],
      });
      skyPass.setPipeline(gpu.skyPipeline); skyPass.setBindGroup(0, gpu.skyBindGroup); skyPass.draw(3, 1, 0, 0); skyPass.end();
      const pass = command.beginRenderPass({
        colorAttachments: [{ view: sceneView, loadOp: 'load', storeOp: 'store' }],
        depthStencilAttachment: { view: gpu.depthTexture.createView(), depthClearValue: 1, depthLoadOp: 'clear', depthStoreOp: 'discard' },
      });
      pass.setPipeline(pipeline); pass.setBindGroup(0, bindGroup);
      for (const chunk of visibleChunksToDraw) {
        pass.setVertexBuffer(0, chunk.vertexBuffer);
        pass.draw(chunk.vertexCount, 1, 0, 0);
      }
      // Dynamic scene stream contains voxel characters, held items, drops, falling sand,
      // impact/death particles and GPU rain. Every object shares the terrain depth buffer,
      // so entities are actually hidden behind the blocks rather than merely painted on top.
      if (gpu.sceneBuffer && gpu.sceneVertexCount > 0) {
        pass.setVertexBuffer(0, gpu.sceneBuffer);
        pass.draw(gpu.sceneVertexCount, 1, 0, 0);
      }
      // Clouds share the exact WebGPU depth buffer with blocks, so solid voxels occlude them.
      if (gpu.cloudBuffer && gpu.cloudVertexCount > 0) {
        pass.setVertexBuffer(0, gpu.cloudBuffer);
        pass.draw(gpu.cloudVertexCount, 1, 0, 0);
      }
      pass.end();
      // Final fullscreen post-pass samples the offscreen scene, applies modest highlight bloom,
      // contrast and a subtle vignette, then writes to the visible WebGPU canvas.
      const postPass = command.beginRenderPass({
        colorAttachments: [{ view: context.getCurrentTexture().createView(), clearValue: { r: 0.04, g: 0.06, b: 0.09, a: 1 }, loadOp: 'clear', storeOp: 'store' }],
      });
      postPass.setPipeline(gpu.postPipeline); postPass.setBindGroup(0, gpu.postBindGroup); postPass.draw(3, 1, 0, 0); postPass.end();
      const generationAtSubmit = renderGeneration;
      const submissionId = ++nextSubmissionId;
      const visibleTerrainAtSubmit = hasVisibleTerrain;
      const visibleChunkCountAtSubmit = visibleChunksToDraw.length;
      const visibleVertexCountAtSubmit = visibleVertices;
      const sceneVertexCountAtSubmit = gpu.sceneVertexCount || 0;
      device.queue.submit([command.finish()]);
      const validationResult = device.popErrorScope();
      validationScopeOpen = false;
      // A successful submit only queues work; it does not prove the GPU finished the scene.
      // Both validation and queue completion must succeed before this frame can promote WebGPU.
      void Promise.all([validationResult, device.queue.onSubmittedWorkDone()]).then(([validationError]) => {
        if (validationError) throw new Error(`WebGPU frame validation failed: ${validationError.message || String(validationError)}`);
        if (generationAtSubmit !== renderGeneration || submissionId <= lastCompletedSubmissionId ||
            !enabled || !pageVisible || failed || !gpu || gpu.device !== device) return;
        lastCompletedSubmissionId = submissionId;
        if (visibleTerrainAtSubmit) {
          lastVisibleChunkDrawCount = visibleChunkCountAtSubmit;
          lastVisibleVertexCount = visibleVertexCountAtSubmit;
          terrainEverValidated = true;
          consecutiveValidFrames = Math.min(3, consecutiveValidFrames + 1);
        }
        // Previously validated sky-only frames remain valid when the camera faces above the world.
        if (!terrainEverValidated) consecutiveValidFrames = 0;
        lastSubmittedFrame = performance.now();
        initMessage = `WebGPU validated compatibility renderer: ${visibleTerrainAtSubmit ? lastVisibleChunkDrawCount + ' visible chunks' : 'sky-only camera view'}, ${lastVisibleVertexCount.toLocaleString()} last-valid terrain vertices, ${sceneVertexCountAtSubmit.toLocaleString()} entity vertices; Voxolith-style atmosphere + GPU post-process active.`;
        updateCanvasVisibility();
      }).catch((error) => {
        if (generationAtSubmit !== renderGeneration || !enabled || !gpu || gpu.device !== device) return;
        failed = true; ready = false; renderGeneration++;
        lastSubmittedFrame = 0; consecutiveValidFrames = 0; lastVisibleChunkDrawCount = 0; lastVisibleVertexCount = 0;
        initMessage = `WebGPU queue completion failed; using Three.js/WebGL (${error instanceof Error ? error.message : String(error)}).`;
        updateCanvasVisibility();
      });
      // This hides WebGPU automatically if its most recent completed frame becomes stale while
      // a later submission stalls; the working Three.js canvas is then immediately exposed.
      updateCanvasVisibility();
    } catch (error) {
      if (validationScopeOpen && gpu) {
        try { void gpu.device.popErrorScope().catch(() => undefined); } catch { /* Best-effort release of a failed frame scope. */ }
      }
      renderGeneration++;
      failed = true; lastSubmittedFrame = 0; consecutiveValidFrames = 0; lastVisibleChunkDrawCount = 0; lastVisibleVertexCount = 0;
      initMessage = `WebGPU render failed; reverted to Three.js/WebGL (${error instanceof Error ? error.message : String(error)}).`;
      updateCanvasVisibility();
    }
  }

  const host: VoxolithHost & { setEnabled: (enabled: boolean) => void; setVisible: (visible: boolean) => void; setFrame: (frame: VoxolithCameraFrame) => void; setTextureAtlas: (source: CanvasImageSource) => void; setClouds: (clouds: Float32Array) => void; setEntities: (entities: VoxolithEntitySnapshot) => void; isRendering: () => boolean; isPrimaryRenderer: () => boolean; getStatus: () => string } = {
    protocolVersion: 2,
    // Availability means the host can accept frame/snapshot data while initialization is
    // pending. Requiring `ready` here starved the renderer of initial chunks and camera frames
    // until its next poll; primary-renderer checks below still require a validated GPU frame.
    canRender: () => enabled && !failed && !!((navigator as Navigator & { gpu?: unknown }).gpu) && window.isSecureContext,
    initialize: (config) => { if (config.protocolVersion !== 2) throw new Error(`Unsupported Voxolith bridge protocol ${config.protocolVersion}`); },
    consumeSnapshot: (next) => {
      if (!enabled || failed) return;
      if (snapshot && snapshot.seed !== next.seed) {
        for (const entry of gpuChunks.values()) entry.vertexBuffer?.destroy?.();
        gpuChunks.clear(); chunkMap.clear(); dirtyQueue.length = 0; dirtySet.clear();
        lastSubmittedFrame = 0; consecutiveValidFrames = 0; lastVisibleChunkDrawCount = 0; lastVisibleVertexCount = 0;
        terrainEverValidated = false;
      }
      snapshot = next;
      if (next.entities) currentEntities = next.entities;
      const incoming = new Map<string, ChunkRecord>();
      for (const chunk of next.chunks) incoming.set(chunkKey(chunk.cx, chunk.cz), chunk);
      const changed: Array<[number, number]> = [];
      for (const [key, previous] of chunkMap) {
        if (!incoming.has(key)) { chunkMap.delete(key); gpuChunks.get(key)?.vertexBuffer?.destroy?.(); gpuChunks.delete(key); changed.push([previous.cx, previous.cz]); }
      }
      for (const [key, chunk] of incoming) {
        const previous = chunkMap.get(key);
        if (!previous || previous.revision !== chunk.revision || previous.editSignature !== chunk.editSignature) {
          chunkMap.set(key, chunk); changed.push([chunk.cx, chunk.cz]);
        }
      }
      // Faces at chunk borders depend on the neighbours. Remesh adjacent chunks whenever
      // a chunk arrives, disappears, or receives edits, preventing transient seams.
      for (const [cx, cz] of changed) markWithNeighbours(cx, cz);
      if (gpu) scheduleBuildPump();
      updateCanvasVisibility();
    },
    setEnabled: (value) => {
      const wasEnabled = enabled;
      enabled = value;
      if (!value) {
        renderGeneration++; lastSubmittedFrame = 0; consecutiveValidFrames = 0;
        lastVisibleChunkDrawCount = 0; lastVisibleVertexCount = 0;
      }
      if (value) {
        renderGeneration++; consecutiveValidFrames = 0; lastSubmittedFrame = 0;
        lastVisibleChunkDrawCount = 0; lastVisibleVertexCount = 0;
        if (!wasEnabled && failed) {
          disposeGpuBuffers();
          try { gpu?.uniformBuffer?.destroy?.(); gpu?.device?.destroy?.(); } catch { /* Best-effort cleanup before retry. */ }
          gpu = null; ready = false; failed = false; atlasUploaded = false; devicePromise = null;
          // Device recovery cleared GPU buffers, not the authoritative snapshot. Requeue all
          // retained chunks so retry can rebuild instead of waiting forever for a new snapshot.
          for (const [key, source] of chunkMap) markWithNeighbours(source.cx, source.cz);
        }
        void initGpu(); scheduleBuildPump();
      } else { updateCanvasVisibility(); }
      updateCanvasVisibility();
    },
    setVisible: (value) => { pageVisible = value; updateCanvasVisibility(); },
    setFrame: (nextFrame) => {
      frame = nextFrame;
      if (enabled && !ready && !failed) void initGpu();
      if (ready && enabled) {
        if (currentEntities) uploadSceneGeometry(currentEntities, nextFrame);
        renderFrame();
      }
    },
    setTextureAtlas: (source) => { atlasSource = source; if (gpu) uploadTextureAtlas(source); },
    setClouds: (transforms) => { uploadCloudGeometry(transforms); },
    setEntities: (entities) => { currentEntities = entities; },
    isRendering: () => enabled && pageVisible && ready && !failed && atlasUploaded && hasPrimaryRenderableFrame() &&
      terrainEverValidated && consecutiveValidFrames >= 3 &&
      lastSubmittedFrame > 0 && performance.now() - lastSubmittedFrame < 900,
    // This adapter handles the visible world/sky/cloud/entity pass. The upstream Voxolith
    // package itself still is not vendored; this local WebGPU host follows its snapshot contract.
    isPrimaryRenderer: () => enabled && pageVisible && ready && !failed && atlasUploaded && hasPrimaryRenderableFrame() &&
      terrainEverValidated && consecutiveValidFrames >= 3 &&
      lastSubmittedFrame > 0 && performance.now() - lastSubmittedFrame < 900,
    getStatus: () => {
      const text = initMessage;
      return text.includes('full-scene compatibility renderer validated') ? `${text}\nNative WebGPU compatibility scene has passed visible-chunk/frame checks and is drawing terrain, sky, clouds, entities and effects. Three.js remains the safe fallback; the upstream Voxolith source package is not bundled.` : text;
    },
    dispose: () => {
      enabled = false; updateCanvasVisibility();
      disposeGpuBuffers();
      if (gpu) { gpu.uniformBuffer.destroy?.(); gpu.device.destroy?.(); }
      gpu = null; ready = false; canvas.remove();
    },
  };
  return host;
}
