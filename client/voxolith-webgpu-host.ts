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
  pipeline: any; handPipeline: any; shadowPipeline: any; skyPipeline: any; postPipeline: any;
  uniformBuffer: any; postOptionsBuffer: any; bindGroup: any; handBindGroup: any | null; shadowBindGroup: any | null; skyBindGroup: any; postBindGroup: any | null;
  depthTexture: any | null; handDepthTexture: any | null; sceneColorTexture: any | null; atlasTexture: any; flatAtlasTexture: any; miningTexture: any;
  atlasSampler: any; cloudBuffer: any | null; cloudVertexCount: number;
  sceneBuffer: any | null; sceneBufferCapacity: number; sceneVertexCount: number;
  localPlayerBuffer: any | null; localPlayerBufferCapacity: number; localPlayerVertexCount: number;
  handBuffer: any | null; handBufferCapacity: number; handVertexCount: number;
  shadowBuffer: any | null; shadowBufferCapacity: number; shadowVertexCount: number;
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
  renderOptions: vec4<f32>,
};
@group(0) @binding(0) var<uniform> frame: FrameUniforms;
@group(0) @binding(1) var blockAtlas: texture_2d<f32>;
@group(0) @binding(2) var blockSampler: sampler;
@group(0) @binding(3) var miningCrackTexture: texture_2d<f32>;
@group(0) @binding(4) var flatAtlas: texture_2d<f32>;

// The voxel material shader is compiled independently from SKY_SHADER; keep the small,
// deterministic value-noise function in this WGSL module as well (water glints use it).
fn hashNoise2(p: vec2<f32>) -> f32 {
  return fract(sin(dot(p, vec2<f32>(127.1, 311.7))) * 43758.5453);
}
fn valueNoise2(p: vec2<f32>) -> f32 {
  let i = floor(p);
  let f = p - i;
  let u = f * f * (3.0 - 2.0 * f);
  let a = hashNoise2(i);
  let b = hashNoise2(i + vec2<f32>(1.0, 0.0));
  let c = hashNoise2(i + vec2<f32>(0.0, 1.0));
  let d = hashNoise2(i + vec2<f32>(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

struct VertexOut {
  @builtin(position) position: vec4<f32>,
  @location(0) uv: vec2<f32>,
  @location(1) tint: vec3<f32>,
  @location(2) worldPosition: vec3<f32>,
  @location(3) materialFlags: f32,
};
@vertex fn vsMain(@location(0) position: vec3<f32>, @location(1) uv: vec2<f32>, @location(2) tint: vec3<f32>, @location(3) materialFlags: f32) -> VertexOut {
  var out: VertexOut;
  out.position = frame.viewProjection * vec4<f32>(position, 1.0);
  out.uv = uv;
  out.tint = tint;
  out.worldPosition = position;
  out.materialFlags = materialFlags;
  return out;
}
@fragment fn fsMain(@location(0) uv: vec2<f32>, @location(1) tint: vec3<f32>, @location(2) worldPosition: vec3<f32>, @location(3) materialFlags: f32) -> @location(0) vec4<f32> {
  let daylight = clamp(frame.skyAndDay.w, 0.0, 1.0);
  let isCrack = uv.x <= -2.5;
  let isCloud = uv.x < 0.0 && uv.x > -1.5;
  let isSolidTint = uv.x <= -1.5 && uv.x > -2.5;
  // Side faces are marked with flag 2.25. If the camera is submerged, discard only those
  // faces so the water does not form opaque blue wall panels around the player. Top/bottom
  // surfaces and the surrounding terrain remain visible.
  let isWaterSide = materialFlags > 2.15 && materialFlags < 2.35;
  let isOpaqueVoxelFace = materialFlags > 3.5 && materialFlags < 4.5;
  if (frame.renderOptions.y > 0.5 && isWaterSide) { discard; }
  // Very weak devices use a 1-pixel-per-tile color palette instead of sampling the full pixel-art
  // atlas. The original atlas remains untouched for inventory and stronger quality tiers.
  let safeUv = clamp(uv, vec2<f32>(0.0, 0.0), vec2<f32>(1.0, 1.0));
  var atlasTexel = vec4<f32>(0.52, 0.52, 0.52, 1.0);
  if (frame.renderOptions.x > 0.5) {
    atlasTexel = textureSampleLevel(blockAtlas, blockSampler, safeUv, 0.0);
    // Full voxel faces must be watertight even if an atlas texel accidentally carries alpha.
    // Cutout remains enabled for small sprites and view-model items, but never punches holes
    // through a full cube wall. Transparent texels on solid faces are composited over the
    // opaque per-tile representative from flatAtlas instead of discarding the fragment.
    if (uv.x >= 0.0 && !isOpaqueVoxelFace && atlasTexel.a < 0.12) { discard; }
    if (uv.x >= 0.0 && isOpaqueVoxelFace) {
      let tileBase = textureSampleLevel(flatAtlas, blockSampler, safeUv, 0.0);
      atlasTexel = vec4<f32>(mix(tileBase.rgb, atlasTexel.rgb, clamp(atlasTexel.a, 0.0, 1.0)), 1.0);
    }
  } else {
    // Textureless mode keeps each block's representative color. Sample the original atlas only
    // for alpha masks so cross-shaped grass/flowers and view-model sprites do not become squares.
    atlasTexel = textureSampleLevel(flatAtlas, blockSampler, safeUv, 0.0);
    if (uv.x >= 0.0 && isOpaqueVoxelFace) {
      atlasTexel.a = 1.0;
    } else if (uv.x >= 0.0) {
      let alphaMask = textureSampleLevel(blockAtlas, blockSampler, safeUv, 0.0);
      if (alphaMask.a < 0.12) { discard; }
      atlasTexel.a = alphaMask.a;
    }
  }
  let sampledAtlas = atlasTexel.rgb;

  // Mining overlay: uv.x is a sentinel, tint.r carries the local face U, tint.g is progress,
  // and tint.b is a deterministic seed. Fragments outside the procedural crack branches are
  // discarded so the original textured block remains visible between the cracks.
  if (isCrack) {
    let faceUv = vec2<f32>(clamp(tint.r, 0.0, 1.0), clamp(uv.y, 0.0, 1.0));
    let progress = clamp(tint.g, 0.0, 1.0);
    let sampledCracks = textureSampleLevel(miningCrackTexture, blockSampler, faceUv, 0.0);
    // Use the actual alpha-masked pixel-art texture: only the fracture strokes are drawn,
    // with no procedural checker/gate pattern that can make the whole face look squared off.
    if (sampledCracks.a < 0.12 || progress <= 0.015) { discard; }
    let crackIntensity = 0.76 + progress * 0.24;
    return vec4<f32>(sampledCracks.rgb * crackIntensity, 1.0);
  }

  let texel = select(vec3<f32>(1.0, 1.0, 1.0), sampledAtlas, uv.x >= 0.0);
  let cloudTint = mix(vec3<f32>(0.42, 0.48, 0.58), vec3<f32>(1.0, 1.0, 1.0), clamp(daylight + 0.24, 0.0, 1.0));
  let materialTexel = select(texel, cloudTint, isCloud);
  let normalLight = 0.25 + daylight * 0.75;
  let entityLight = 0.53 + daylight * 0.47;
  let cloudLight = 0.80 + daylight * 0.20;
  let light = select(select(normalLight, entityLight, isSolidTint), cloudLight, isCloud);
  var shaded = materialTexel * tint * light;

  // Voxolith-inspired material roles: emissive blocks, animated water and lava heat shimmer.
  if (materialFlags > 0.5 && materialFlags < 1.5) {
    let warmPulse = 0.16 + 0.075 * sin(frame.cloudColorTime.w * 2.0 + worldPosition.x * 0.7 + worldPosition.z * 0.6);
    shaded += vec3<f32>(warmPulse, warmPulse * 0.68, warmPulse * 0.34);
  } else if (materialFlags > 1.5 && materialFlags < 2.5) {
    let ripple = 0.5 + 0.5 * sin((worldPosition.x + worldPosition.z) * 4.8 + frame.cloudColorTime.w * 2.4);
    let glintNoise = valueNoise2(worldPosition.xz * 0.72 + vec2<f32>(frame.cloudColorTime.w * 0.22, -frame.cloudColorTime.w * 0.16));
    shaded = mix(shaded, vec3<f32>(0.07, 0.34, 0.61), 0.09 + ripple * 0.075);
    shaded += vec3<f32>(0.09, 0.12, 0.13) * smoothstep(0.78, 0.94, glintNoise) * (0.4 + daylight * 0.6) * frame.renderOptions.w;
  } else if (materialFlags > 2.5 && materialFlags < 3.5) {
    let heat = 0.12 + 0.10 * (0.5 + 0.5 * sin(worldPosition.x * 4.0 + worldPosition.z * 5.0 + frame.cloudColorTime.w * 3.1));
    shaded += vec3<f32>(heat, heat * 0.20, 0.025);
  }

  // Distance fog and storm haze blend far voxel surfaces into the same atmosphere as the sky.
  let cameraDistance = length(worldPosition - frame.cameraPositionStorm.xyz);
  let distanceFog = smoothstep(42.0, 132.0, cameraDistance);
  let storm = clamp(frame.cameraPositionStorm.w, 0.0, 1.0);
  let altitudeFade = clamp(1.0 - max(worldPosition.y - 36.0, 0.0) * 0.006, 0.62, 1.0);
  let fogAmount = clamp(distanceFog * (0.07 + storm * 0.34) * altitudeFade, 0.0, 0.58);
  shaded = mix(shaded, frame.skyHorizonCloud.xyz, fogAmount);
  return vec4<f32>(shaded, 1.0);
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
  renderOptions: vec4<f32>,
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
fn fbmCloud(p0: vec2<f32>) -> f32 {
  var p = p0;
  var amplitude = 0.5;
  var total = 0.0;
  for (var octave = 0; octave < 4; octave = octave + 1) {
    total += valueNoise2(p) * amplitude;
    p = p * 2.02 + vec2<f32>(13.7, 7.9);
    amplitude *= 0.5;
  }
  return total / 0.9375;
}
fn cloudAmount(rd: vec3<f32>) -> f32 {
  let cloudCover = clamp(frame.skyHorizonCloud.w, 0.0, 1.0);
  if (cloudCover <= 0.001) { return 0.0; }
  let h = max(rd.y, 0.055);
  let time = frame.cloudColorTime.w;
  let wind = frame.viewportWind.zw;
  let projected = rd.xz / h;
  // Wide cloud lobes plus a finer moving noise layer give the sky depth instead of one flat mask.
  let basePosition = projected * 1.42 + wind * time * 0.20;
  let broad = fbmCloud(basePosition);
  let detail = valueNoise2(basePosition * 3.4 + vec2<f32>(time * 0.018, -time * 0.012));
  let shaped = broad * 0.78 + detail * 0.22;
  let threshold = mix(0.80, 0.41, cloudCover);
  let mainLayer = smoothstep(threshold, threshold + 0.15, shaped);
  // A higher cirrus sheet stays faint in clear weather and merges into the lower cloud deck in storms.
  let cirrusPosition = projected * 4.4 + vec2<f32>(-wind.y, wind.x) * time * 0.13;
  let cirrusNoise = fbmCloud(cirrusPosition + vec2<f32>(time * 0.009, 4.2));
  let cirrus = smoothstep(0.69, 0.86, cirrusNoise) * (1.0 - cloudCover) * 0.16;
  let midPosition = projected * 2.35 + vec2<f32>(wind.y, -wind.x) * time * 0.105 + vec2<f32>(7.3, 2.1);
  let midNoise = fbmCloud(midPosition + vec2<f32>(time * 0.006, -time * 0.004));
  let midLayer = smoothstep(mix(0.82, 0.54, cloudCover), mix(0.94, 0.70, cloudCover), midNoise) * 0.56;
  return clamp(max(mainLayer, max(cirrus, midLayer)), 0.0, 1.0);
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
    let twinkle = 0.72 + 0.28 * sin(frame.cloudColorTime.w * 2.3 + h * 19.0);
    col += vec3<f32>(0.9, 0.92, 1.0) * star * twinkle * night * clear;
    // A restrained aurora-like band adds depth to clear night skies without changing game lighting.
    let auroraCenter = 0.22 + 0.085 * sin(rd.x * 8.0 + frame.cloudColorTime.w * 0.07) + 0.035 * sin(rd.z * 16.0 - frame.cloudColorTime.w * 0.045);
    let auroraBand = 1.0 - smoothstep(0.008, 0.075, abs(rd.y - auroraCenter));
    let auroraNoise = valueNoise2(rd.xz * 12.0 + vec2<f32>(frame.cloudColorTime.w * 0.018, -frame.cloudColorTime.w * 0.012));
    col += vec3<f32>(0.08, 0.38, 0.27) * auroraBand * auroraNoise * night * clear * 0.22;
  }
  if (night > 0.05) {
    let milkyBand = exp(-abs(rd.y + 0.12 + 0.10 * sin(rd.x * 3.0)) * 9.0);
    let nebula = fbmCloud(rd.xz * 5.0 + vec2<f32>(frame.cloudColorTime.w * 0.001, 3.6));
    col += vec3<f32>(0.20, 0.25, 0.42) * milkyBand * nebula * night * clear * 0.09;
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
  // Soft low-angle scattering, a broad sun halo and warm sunset spill complement the Voxolith-style
  // classic sky without relying on a sphere that can pop out at steep camera angles.
  let horizonBand = 1.0 - smoothstep(0.02, 0.48, abs(rd.y));
  col = mix(col, frame.skyHorizonCloud.xyz, horizonBand * 0.34);
  let broadSunHalo = pow(max(dot(rd, normalize(sunDir)), 0.0), 7.0) * sunIntensity;
  col += frame.sunColorIntensity.xyz * broadSunHalo * (0.10 + horizonBand * 0.08);
  let sunFacingForRays = max(dot(rd, normalize(sunDir)), 0.0);
  let rayNoise = 0.78 + valueNoise2(rd.xz * 18.0 + vec2<f32>(frame.cloudColorTime.w * 0.007, 1.3)) * 0.22;
  let sunRays = pow(sunFacingForRays, 18.0) * sunIntensity * cloudCover * rayNoise * (1.0 - night) * 0.05;
  col += frame.sunColorIntensity.xyz * sunRays;
  let moonHalo = pow(max(dot(rd, normalize(moonDir)), 0.0), 5.0) * moonIntensity * 0.045 * night;
  col += frame.moonColorIntensity.xyz * moonHalo;
  if (cloud > 0.0) {
    let sunFacing = max(dot(rd, normalize(sunDir)), 0.0);
    let lit = 0.78 + 0.32 * sunFacing * sunIntensity;
    let silverEdge = pow(sunFacing, 5.0) * sunIntensity * 0.10;
    let cloudLit = frame.cloudColorTime.xyz * lit + vec3<f32>(silverEdge);
    col = mix(col, cloudLit, cloud * smoothstep(-0.02, 0.12, rd.y));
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
@group(0) @binding(1) var<uniform> postOptions: vec4<f32>;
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
  if (postOptions.x < 0.5) { return vec4<f32>(c, 1.0); }
  let left = textureLoad(sceneColor, clamp(coord + vec2<i32>(-2, 0), vec2<i32>(0, 0), maxCoord), 0).rgb;
  let right = textureLoad(sceneColor, clamp(coord + vec2<i32>(2, 0), vec2<i32>(0, 0), maxCoord), 0).rgb;
  let up = textureLoad(sceneColor, clamp(coord + vec2<i32>(0, -2), vec2<i32>(0, 0), maxCoord), 0).rgb;
  let down = textureLoad(sceneColor, clamp(coord + vec2<i32>(0, 2), vec2<i32>(0, 0), maxCoord), 0).rgb;
  let glow = (bright(left) + bright(right) + bright(up) + bright(down)) * 0.058;
  let luminance = dot(c, vec3<f32>(0.2126, 0.7152, 0.0722));
  let richer = mix(vec3<f32>(luminance), c, 1.08);
  let graded = clamp((richer - vec3<f32>(0.5)) * 1.11 + vec3<f32>(0.5) + glow, vec3<f32>(0.0), vec3<f32>(1.0));
  let uv = pixel.xy / max(vec2<f32>(f32(size.x), f32(size.y)), vec2<f32>(1.0, 1.0));
  let radius = distance(uv, vec2<f32>(0.5)) * 1.4142;
  let vignette = 1.0 - smoothstep(0.58, 1.0, radius) * 0.12;
  return vec4<f32>(graded * vignette, 1.0);
}
`;

// Lightweight soft contact shadows for players and wildlife. A separate alpha-blended
// pipeline keeps the texture atlas untouched and reuses the main scene depth buffer.
const SHADOW_SHADER = /* wgsl */ `
struct ShadowFrameUniforms { viewProjection: mat4x4<f32> };
@group(0) @binding(0) var<uniform> frame: ShadowFrameUniforms;
struct ShadowVertexOut {
  @builtin(position) position: vec4<f32>,
  @location(0) radialCoord: vec2<f32>,
  @location(1) strength: f32,
};
@vertex fn vsMain(
  @location(0) position: vec3<f32>,
  @location(1) uv: vec2<f32>,
  @location(2) tint: vec3<f32>,
  @location(3) materialFlags: f32,
) -> ShadowVertexOut {
  var out: ShadowVertexOut;
  out.position = frame.viewProjection * vec4<f32>(position, 1.0);
  out.radialCoord = (uv - vec2<f32>(0.5, 0.5)) * 2.0;
  out.strength = clamp(tint.r, 0.0, 0.84);
  return out;
}
@fragment fn fsMain(input: ShadowVertexOut) -> @location(0) vec4<f32> {
  let radius = length(input.radialCoord);
  let softEdge = 1.0 - smoothstep(0.06, 1.0, radius);
  let alpha = clamp(input.strength * softEdge, 0.0, 0.74);
  if (alpha <= 0.004) { discard; }
  return vec4<f32>(0.008, 0.011, 0.016, alpha);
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
// These blocks are drawn as plants, thin props or open lattices rather than full cubes. A
// neighbouring solid voxel must keep its face so the terrain cannot vanish behind their gaps.
const NON_CUBE_VISUAL_BLOCKS = new Set([19, 20, 29, 30, 45, 81, 83, 84, 85, 96, 149, 151, 156, 159, 163, 164, 165]);
function isNonCubeVisualBlock(id: number): boolean { return NON_CUBE_VISUAL_BLOCKS.has(id); }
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
  setMiningTexture: (source: CanvasImageSource) => void;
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
  let snapshotReceiveCount = 0;
  let lastSnapshotInputCount = 0;
  let lastSnapshotAcceptedInput = 0;
  let lastSnapshotRejectedInput = 0;
  let lastSnapshotReceivedAt = -1;
  let gpu: GpuContext | null = null;
  let devicePromise: Promise<void> | null = null;
  let initGeneration = 0;
  let startupStartedAt = 0;
  let enabled = false;
  let pageVisible = document.visibilityState === 'visible';
  let failed = false;
  let ready = false;
  let initMessage = 'WebGPU experimental renderer is off. Select Voxolith in Settings to try it.';
  let pumpScheduled = false;
  let frame: VoxolithCameraFrame | null = null;
  let appliedPostProcessingEnabled: boolean | null = null;
  let resizeKey = '';
  // At most one render command may be in flight. The previous implementation could queue
  // multiple complete scene uploads while the GPU was behind, causing growing input/render lag.
  let renderInFlight = false;
  let renderFlightToken = 0;
  // Graphics are fully manual. No FPS/GPU timing sample may lower or raise quality.
  let prePromotionCompletionSamples = 0; // validation count only; never selects a quality tier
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
  // A valid neutral fallback atlas is enough to render startup geometry; texture upload retries asynchronously.
  let atlasReadyForRendering = false;
  let lastAtlasRetryAt = 0;
  let lastVisibleChunkDrawCount = 0;
  let lastVisibleVertexCount = 0;
  // Once real terrain has been drawn, keep the WebGPU canvas alive when the camera
  // points at the sky; a frame with no visible chunk is not a render failure.
  let terrainEverValidated = false;
  // Once the GPU canvas wins a validated promotion, keep it primary through temporary chunk
  // rebuilds and short stalls. The previous logic reset its freshness timer on every pending
  // chunk, repeatedly revealing Three.js and then promoting WebGPU again.
  let primaryLatched = false;
  const visibleChunksToDraw: GpuChunk[] = [];
  let atlasSource: CanvasImageSource | null = null;
  let miningTextureSource: CanvasImageSource | null = null;
  let cloudTransforms: Float32Array | null = null;
  let currentEntities: VoxolithEntitySnapshot | null = null;
  const playerDeathStartTick = new Map<string, number>();
  const mobDeathStartTick = new Map<number, number>();

  function hasTerrainGeometry(): boolean {
    for (const chunk of gpuChunks.values()) {
      if (chunk.vertexBuffer && chunk.vertexCount > 0) return true;
    }
    return false;
  }

  function updateCanvasVisibility(): void {
    // Promotion is stable: once we have three validated full-scene frames, transient camera
    // culling, a chunk remesh, or one delayed queue completion must not swap renderers every few
    // frames. Fatal GPU errors, explicit disable and device loss still clear primaryLatched.
    const show = primaryLatched && enabled && pageVisible && ready && atlasReadyForRendering &&
      !!gpu?.sceneColorTexture && !!gpu?.depthTexture && !!gpu?.handDepthTexture && !!gpu?.postBindGroup && !failed;
    canvas.style.display = show ? 'block' : 'none';
  }

  function markDirty(key: string): void {
    // Never enqueue neighbour keys that have not arrived yet. The old queue accumulated many
    // empty neighbours first; on slow devices this delayed the camera chunk behind useless work.
    if (!chunkMap.has(key)) return;
    if (!dirtySet.has(key)) { dirtySet.add(key); dirtyQueue.push(key); }
  }
  function markWithNeighbours(cx: number, cz: number): void {
    markDirty(chunkKey(cx, cz));
    markDirty(chunkKey(cx - 1, cz)); markDirty(chunkKey(cx + 1, cz));
    markDirty(chunkKey(cx, cz - 1)); markDirty(chunkKey(cx, cz + 1));
  }
  function chunkBuildDistanceSq(key: string): number {
    const source = chunkMap.get(key);
    if (!source) return Number.POSITIVE_INFINITY;
    const focusX = frame?.cameraPosition[0] ?? snapshot?.focus.x ?? 0;
    const focusZ = frame?.cameraPosition[2] ?? snapshot?.focus.z ?? 0;
    const size = snapshot?.chunkSize || 8;
    const dx = (source.cx + 0.5) * size - focusX;
    const dz = (source.cz + 0.5) * size - focusZ;
    return dx * dx + dz * dz;
  }
  function withStartupTimeout<T>(promise: Promise<T>, timeoutMs: number, operation: string): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      const timer = window.setTimeout(() => reject(new Error(`${operation} timed out after ${timeoutMs} ms`)), timeoutMs);
      Promise.resolve(promise).then(
        (value) => { window.clearTimeout(timer); resolve(value); },
        (error) => { window.clearTimeout(timer); reject(error); },
      );
    });
  }

  async function initGpu(): Promise<void> {
    if (devicePromise) return devicePromise;
    const thisInitGeneration = ++initGeneration;
    const initIsCurrent = () => thisInitGeneration === initGeneration && enabled;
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
            candidateAdapter = await withStartupTimeout(
              Promise.resolve(attempt.options ? nav.gpu.requestAdapter(attempt.options) : nav.gpu.requestAdapter()),
              3500, `${attempt.label} adapter request`,
            );
            if (!initIsCurrent()) return;
          } catch (error) {
            if (!initIsCurrent()) return;
            adapterFailures.push(`${attempt.label}: ${error instanceof Error ? error.message : String(error)}`);
            // A hung adapter request usually means WebGPU is blocked in this browser/frame.
            // Do not repeat the same blocked operation with every adapter option.
            if (error instanceof Error && error.message.includes('timed out')) break;
            continue;
          }
          if (!candidateAdapter) {
            adapterFailures.push(`${attempt.label}: no adapter returned`);
            continue;
          }
          try {
            candidateDevice = await withStartupTimeout(Promise.resolve(candidateAdapter.requestDevice()), 6500, `${attempt.label} device request`);
            if (!initIsCurrent()) { try { candidateDevice?.destroy?.(); } catch {} return; }
            adapter = candidateAdapter;
            device = candidateDevice;
            break;
          } catch (error) {
            if (!initIsCurrent()) { try { candidateDevice?.destroy?.(); } catch {} return; }
            adapterFailures.push(`${attempt.label} device: ${error instanceof Error ? error.message : String(error)}`);
            candidateDevice = null;
            if (error instanceof Error && error.message.includes('timed out')) break;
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
        const shadowShader = device.createShaderModule({ code: SHADOW_SHADER, label: 'Moddcraft soft contact-shadow shader' });
        const skyShader = device.createShaderModule({ code: SKY_SHADER, label: 'Voxolith classic sky atmosphere (WGSL port)' });
        const postShader = device.createShaderModule({ code: POST_SHADER, label: 'Moddcraft WebGPU post-processing shader' });
        // Compilation diagnostics are checked before any WebGPU canvas can be promoted over
        // the working Three.js renderer. Pipeline creation is async so invalid WGSL/descriptors
        // reject here and cleanly enter the normal WebGL recovery path instead of drawing black.
        const moduleEntries: Array<[string, any]> = [
          ['voxel scene', shader], ['soft contact shadows', shadowShader], ['atmosphere sky', skyShader], ['post-processing', postShader],
        ];
        const compileMessages = (await withStartupTimeout(Promise.all(moduleEntries.map(async ([name, module]) => {
          if (typeof module.getCompilationInfo !== 'function') return [];
          const info = await module.getCompilationInfo();
          return (info.messages || [])
            .filter((message: any) => message.type === 'error')
            .map((message: any) => `${name} WGSL ${message.lineNum || 0}:${message.linePos || 0} ${message.message}`);
        })), 9000, 'WGSL shader diagnostics')).flat();
        if (!initIsCurrent()) { try { candidateDevice?.destroy?.(); } catch {} return; }
        if (compileMessages.length) throw new Error(`WebGPU shader compilation failed: ${compileMessages.join(' | ')}`);
        const pipeline = await withStartupTimeout<any>(device.createRenderPipelineAsync({
          label: 'Moddcraft textured Voxolith-compatible voxel terrain',
          layout: 'auto',
          vertex: { module: shader, entryPoint: 'vsMain', buffers: [{
            arrayStride: 36,
            attributes: [
              { shaderLocation: 0, offset: 0, format: 'float32x3' },
              { shaderLocation: 1, offset: 12, format: 'float32x2' },
              { shaderLocation: 2, offset: 20, format: 'float32x3' },
              { shaderLocation: 3, offset: 32, format: 'float32' },
            ],
          }] },
          fragment: { module: shader, entryPoint: 'fsMain', targets: [{ format: sceneFormat }] },
          primitive: { topology: 'triangle-list', cullMode: 'none' },
          depthStencil: { format: 'depth24plus', depthWriteEnabled: true, depthCompare: 'less' },
        }), 11000, 'voxel pipeline compilation');
        if (!initIsCurrent()) { try { candidateDevice?.destroy?.(); } catch {} return; }
        const shadowPipeline = await withStartupTimeout<any>(device.createRenderPipelineAsync({
          label: 'Moddcraft soft contact shadows for voxel entities',
          layout: 'auto',
          vertex: { module: shadowShader, entryPoint: 'vsMain', buffers: [{
            arrayStride: 36,
            attributes: [
              { shaderLocation: 0, offset: 0, format: 'float32x3' },
              { shaderLocation: 1, offset: 12, format: 'float32x2' },
              { shaderLocation: 2, offset: 20, format: 'float32x3' },
              { shaderLocation: 3, offset: 32, format: 'float32' },
            ],
          }] },
          fragment: { module: shadowShader, entryPoint: 'fsMain', targets: [{
            format: sceneFormat,
            blend: {
              color: { srcFactor: 'src-alpha', dstFactor: 'one-minus-src-alpha', operation: 'add' },
              alpha: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha', operation: 'add' },
            },
          }] },
          primitive: { topology: 'triangle-list', cullMode: 'none' },
          depthStencil: { format: 'depth24plus', depthWriteEnabled: false, depthCompare: 'less-equal', depthBias: -8, depthBiasSlopeScale: -1.35 },
        }), 11000, 'soft contact-shadow pipeline compilation');
        if (!initIsCurrent()) { try { candidateDevice?.destroy?.(); } catch {} return; }
        const handPipeline = await withStartupTimeout<any>(device.createRenderPipelineAsync({
          label: 'Moddcraft first-person voxel hand and held-item overlay',
          layout: 'auto',
          vertex: { module: shader, entryPoint: 'vsMain', buffers: [{
            arrayStride: 36,
            attributes: [
              { shaderLocation: 0, offset: 0, format: 'float32x3' },
              { shaderLocation: 1, offset: 12, format: 'float32x2' },
              { shaderLocation: 2, offset: 20, format: 'float32x3' },
              { shaderLocation: 3, offset: 32, format: 'float32' },
            ],
          }] },
          fragment: { module: shader, entryPoint: 'fsMain', targets: [{ format: sceneFormat }] },
          primitive: { topology: 'triangle-list', cullMode: 'none' },
          // A separate depth target lets view-model geometry depth-test against itself but not
          // against world blocks, so the hand never disappears into a close wall or terrain face.
          depthStencil: { format: 'depth24plus', depthWriteEnabled: true, depthCompare: 'less' },
        }), 11000, 'hand pipeline compilation');
        if (!initIsCurrent()) { try { candidateDevice?.destroy?.(); } catch {} return; }
        const skyPipeline = await withStartupTimeout<any>(device.createRenderPipelineAsync({
          label: 'Moddcraft Voxolith atmosphere background', layout: 'auto',
          vertex: { module: skyShader, entryPoint: 'vsMain' },
          fragment: { module: skyShader, entryPoint: 'fsMain', targets: [{ format: sceneFormat }] },
          primitive: { topology: 'triangle-list', cullMode: 'none' },
        }), 11000, 'sky pipeline compilation');
        if (!initIsCurrent()) { try { candidateDevice?.destroy?.(); } catch {} return; }
        const postPipeline = await withStartupTimeout<any>(device.createRenderPipelineAsync({
          label: 'Moddcraft WebGPU highlight bloom and color grade', layout: 'auto',
          vertex: { module: postShader, entryPoint: 'vsMain' },
          fragment: { module: postShader, entryPoint: 'fsMain', targets: [{ format }] },
          primitive: { topology: 'triangle-list', cullMode: 'none' },
        }), 11000, 'post-process pipeline compilation');
        if (!initIsCurrent()) { try { candidateDevice?.destroy?.(); } catch {} return; }
        // FrameUniforms is 19 vec4-sized slots (two matrices plus eleven vec4 values).
        const uniformBuffer = device.createBuffer({ size: 304, usage: 0x40 | 0x08 }); // UNIFORM | COPY_DST
        const postOptionsBuffer = device.createBuffer({ size: 16, usage: 0x40 | 0x08 }); // UNIFORM | COPY_DST
        device.queue.writeBuffer(postOptionsBuffer, 0, new Float32Array([1, 0, 0, 0]));
        appliedPostProcessingEnabled = null;
        // Until the renderer supplies its exact atlas, show a neutral fallback texture.
        let atlasTexture = device.createTexture({ size: { width: 1, height: 1, depthOrArrayLayers: 1 }, format: 'rgba8unorm', usage: 0x10 | 0x04 | 0x02 }); // RENDER_ATTACHMENT | TEXTURE_BINDING | COPY_DST
        device.queue.writeTexture({ texture: atlasTexture }, new Uint8Array([190, 190, 190, 255]), { bytesPerRow: 4, rowsPerImage: 1 }, { width: 1, height: 1, depthOrArrayLayers: 1 });
        const flatAtlasTexture = device.createTexture({ label: 'Moddcraft low-device flat tile palette', size: { width: 1, height: 1, depthOrArrayLayers: 1 }, format: 'rgba8unorm', usage: 0x10 | 0x04 | 0x02 });
        device.queue.writeTexture({ texture: flatAtlasTexture }, new Uint8Array([120, 145, 108, 255]), { bytesPerRow: 4, rowsPerImage: 1 }, { width: 1, height: 1, depthOrArrayLayers: 1 });
        const atlasSampler = device.createSampler({ magFilter: 'nearest', minFilter: 'nearest', addressModeU: 'clamp-to-edge', addressModeV: 'clamp-to-edge' });
        const miningTexture = device.createTexture({ size: { width: 1, height: 1, depthOrArrayLayers: 1 }, format: 'rgba8unorm', usage: 0x10 | 0x04 | 0x02 });
        device.queue.writeTexture({ texture: miningTexture }, new Uint8Array([255, 255, 255, 0]), { bytesPerRow: 4, rowsPerImage: 1 }, { width: 1, height: 1, depthOrArrayLayers: 1 });
        const bindEntries = [
          { binding: 0, resource: { buffer: uniformBuffer } },
          { binding: 1, resource: atlasTexture.createView() },
          { binding: 2, resource: atlasSampler },
          { binding: 3, resource: miningTexture.createView() },
          { binding: 4, resource: flatAtlasTexture.createView() },
        ];
        const bindGroup = device.createBindGroup({ layout: pipeline.getBindGroupLayout(0), entries: bindEntries });
        const handBindGroup = device.createBindGroup({ layout: handPipeline.getBindGroupLayout(0), entries: bindEntries });
        const shadowBindGroup = device.createBindGroup({ layout: shadowPipeline.getBindGroupLayout(0), entries: [
          { binding: 0, resource: { buffer: uniformBuffer } },
        ] });
        const skyBindGroup = device.createBindGroup({ layout: skyPipeline.getBindGroupLayout(0), entries: [
          { binding: 0, resource: { buffer: uniformBuffer } },
        ] });
        gpu = { gpu: nav.gpu, adapter, device, context, format, sceneFormat, pipeline, handPipeline, shadowPipeline, skyPipeline, postPipeline, uniformBuffer, postOptionsBuffer, bindGroup, handBindGroup, shadowBindGroup, skyBindGroup, postBindGroup: null, depthTexture: null, handDepthTexture: null, sceneColorTexture: null, atlasTexture, flatAtlasTexture, miningTexture, atlasSampler, cloudBuffer: null, cloudVertexCount: 0, sceneBuffer: null, sceneBufferCapacity: 0, sceneVertexCount: 0, localPlayerBuffer: null, localPlayerBufferCapacity: 0, localPlayerVertexCount: 0, handBuffer: null, handBufferCapacity: 0, handVertexCount: 0, shadowBuffer: null, shadowBufferCapacity: 0, shadowVertexCount: 0 };
        // The 1×1 neutral atlas created above is valid and lets the first frame render while the real atlas uploads.
        atlasReadyForRendering = true;
        device.addEventListener?.('uncapturederror', (event: any) => {
          if (gpu?.device !== device || thisInitGeneration !== initGeneration || !enabled) return;
          failed = true; ready = false; primaryLatched = false; renderGeneration++;
          lastSubmittedFrame = 0; consecutiveValidFrames = 0; lastVisibleChunkDrawCount = 0; lastVisibleVertexCount = 0;
          const message = event?.error?.message || 'uncaptured WebGPU validation error';
          initMessage = `WebGPU error; restored Three.js/WebGL fallback (${message}).`;
          console.warn('Moddcraft WebGPU validation error:', message);
          updateCanvasVisibility();
        });
        if (atlasSource) uploadTextureAtlas(atlasSource);
        if (miningTextureSource) uploadMiningTexture(miningTextureSource);
        if (cloudTransforms) uploadCloudGeometry(cloudTransforms);
        if (currentEntities && frame) {
          uploadSceneGeometry(currentEntities, frame);
          uploadShadowGeometry(currentEntities, frame);
          uploadHandGeometry(currentEntities, frame);
        }
        device.lost?.then((info: any) => {
          // destroy() during a user retry also resolves device.lost. Ignore callbacks from the
          // old generation so they cannot mark the brand-new device as lost or stall its frame lock.
          if (gpu?.device !== device || thisInitGeneration !== initGeneration || !enabled) return;
          failed = true; ready = false; devicePromise = null; primaryLatched = false;
          consecutiveValidFrames = 0; lastSubmittedFrame = 0; renderGeneration++;
          renderFlightToken++; renderInFlight = false;
          const reason = String(info?.message || info?.reason || 'GPU device lost');
          initMessage = `WebGPU device was lost (${reason}); Three.js/WebGL restored. Press retry to initialize a fresh device.`;
          try { disposeGpuBuffers(); } catch { /* Lost-device resources may already be invalid. */ }
          gpu = null;
          updateCanvasVisibility();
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
        // Start using the exact manual quality/resolution settings selected in Settings.
        // Timing data is validation-only; it never changes the player's chosen graphics.
        initMessage = `WebGPU is ready (${adapterSummary}). Building the first camera-near voxel chunk.`;
        resizeCanvas();
        // First chunk is built directly as a small bootstrap operation. requestIdleCallback is
        // then used only for neighbours; an embedded/throttled tab cannot starve the first mesh.
        const bootstrapped = buildBootstrapChunk();
        if (!atlasUploaded) {
          initMessage = atlasSource
            ? 'WebGPU device is ready; a neutral atlas is rendering while the detailed block atlas upload retries.'
            : 'WebGPU device is ready; a neutral atlas is rendering while waiting for the block atlas and initial chunks.';
        } else if (!bootstrapped && chunkMap.size === 0) {
          initMessage = 'WebGPU device is ready, waiting for the first world snapshot from the game simulation.';
        }
        scheduleBuildPump();
        candidateDevice = null; // Ownership has transferred only after setup completed.
        updateCanvasVisibility();
      } catch (error) {
        try { candidateDevice?.destroy?.(); } catch { /* Best-effort cleanup after partial initialization. */ }
        // A newer enable/retry request owns current state. A late promise from the old attempt
        // must not mark the fresh attempt failed or replace its status message.
        if (!initIsCurrent()) return;
        if (gpu?.device === candidateDevice) gpu = null;
        failed = true; ready = false; primaryLatched = false;
        lastSubmittedFrame = 0; consecutiveValidFrames = 0;
        initMessage = `WebGPU unavailable (${error instanceof Error ? error.message : String(error)}); Three.js/WebGL remains active.`;
        console.warn('Moddcraft WebGPU initialization failed:', initMessage);
        // A manual retry can now start a completely fresh adapter/device attempt.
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
    if (gpu?.handDepthTexture) gpu.handDepthTexture.destroy?.();
    if (gpu?.sceneColorTexture) gpu.sceneColorTexture.destroy?.();
    if (gpu?.atlasTexture) gpu.atlasTexture.destroy?.();
    if (gpu?.flatAtlasTexture) gpu.flatAtlasTexture.destroy?.();
    if (gpu?.miningTexture) gpu.miningTexture.destroy?.();
    if (gpu?.handBuffer) gpu.handBuffer.destroy?.();
    if (gpu?.cloudBuffer) gpu.cloudBuffer.destroy?.();
    if (gpu?.sceneBuffer) gpu.sceneBuffer.destroy?.();
    if (gpu?.localPlayerBuffer) gpu.localPlayerBuffer.destroy?.();
    if (gpu?.shadowBuffer) gpu.shadowBuffer.destroy?.();
    gpu = gpu ? { ...gpu, depthTexture: null, handDepthTexture: null, sceneColorTexture: null, postBindGroup: null, handBindGroup: null, shadowBindGroup: null, cloudBuffer: null, cloudVertexCount: 0, sceneBuffer: null, sceneBufferCapacity: 0, sceneVertexCount: 0, localPlayerBuffer: null, localPlayerBufferCapacity: 0, localPlayerVertexCount: 0, handBuffer: null, handBufferCapacity: 0, handVertexCount: 0, shadowBuffer: null, shadowBufferCapacity: 0, shadowVertexCount: 0 } : null;
    // Crucial after device loss: same-size canvases must still recreate GPU attachments.
    resizeKey = '';
  }

  function resizeCanvas(): void {
    if (!gpu || !frame) return;
    // The Resolution slider is the only control allowed to resize the internal canvas. Quality
    // presets reduce culling/workload, never rewrite the user's selected resolution after startup.
    const selectedResolution = Math.max(0.5, Math.min(1.5, frame.resolutionScale ?? 1));
    const dpr = Math.max(0.5, Math.min(1.5, (frame.pixelRatio || 1) * selectedResolution));
    const width = Math.max(1, Math.floor(frame.viewportWidth * dpr));
    const height = Math.max(1, Math.floor(frame.viewportHeight * dpr));
    const key = `${width}x${height}`;
    if (resizeKey === key) return;
    if (resizeKey) {
      // Outstanding submissions reference the old offscreen/depth attachments. Ignore their
      // completion callbacks and require three fresh frames at the new viewport size.
      renderGeneration++;
      if (!primaryLatched) {
        lastSubmittedFrame = 0;
        consecutiveValidFrames = 0;
      }
    }
    resizeKey = key;
    canvas.width = width; canvas.height = height;
    if (gpu.depthTexture) gpu.depthTexture.destroy?.();
    if (gpu.handDepthTexture) gpu.handDepthTexture.destroy?.();
    if (gpu.sceneColorTexture) gpu.sceneColorTexture.destroy?.();
    gpu.depthTexture = gpu.device.createTexture({ size: { width, height, depthOrArrayLayers: 1 }, format: 'depth24plus', usage: 0x10 }); // RENDER_ATTACHMENT
    gpu.handDepthTexture = gpu.device.createTexture({ size: { width, height, depthOrArrayLayers: 1 }, format: 'depth24plus', usage: 0x10 }); // isolated view-model depth
    gpu.sceneColorTexture = gpu.device.createTexture({
      label: 'Moddcraft WebGPU scene colour', size: { width, height, depthOrArrayLayers: 1 },
      format: gpu.sceneFormat, usage: 0x10 | 0x04 | 0x02,
    }); // RENDER_ATTACHMENT | TEXTURE_BINDING | COPY_DST
    gpu.postBindGroup = gpu.device.createBindGroup({ layout: gpu.postPipeline.getBindGroupLayout(0), entries: [
      { binding: 0, resource: gpu.sceneColorTexture.createView() },
      { binding: 1, resource: { buffer: gpu.postOptionsBuffer } },
    ] });
  }

  function sampleGpuCompletion(_completionMs: number): void {
    // Deliberately inert for protocol compatibility: graphics never change from timing data.
  }

  function rebuildBindGroup(): void {
    if (!gpu) return;
    const entries = [
      { binding: 0, resource: { buffer: gpu.uniformBuffer } },
      { binding: 1, resource: gpu.atlasTexture.createView() },
      { binding: 2, resource: gpu.atlasSampler },
      { binding: 3, resource: gpu.miningTexture.createView() },
      { binding: 4, resource: gpu.flatAtlasTexture.createView() },
    ];
    gpu.bindGroup = gpu.device.createBindGroup({ layout: gpu.pipeline.getBindGroupLayout(0), entries });
    gpu.handBindGroup = gpu.device.createBindGroup({ layout: gpu.handPipeline.getBindGroupLayout(0), entries });
  }

  function uploadTextureAtlas(source: CanvasImageSource): void {
    if (!gpu) return;
    const anySource = source as any;
    const width = Math.max(1, Math.floor(Number(anySource.width) || Number(anySource.videoWidth) || 1));
    const height = Math.max(1, Math.floor(Number(anySource.height) || Number(anySource.videoHeight) || 1));
    if (width <= 1 || height <= 1) {
      // The neutral 1×1 atlas is intentionally valid until this source has real dimensions.
      atlasReadyForRendering = !!gpu?.atlasTexture;
      if (!atlasUploaded) { lastSubmittedFrame = 0; consecutiveValidFrames = 0; }
      updateCanvasVisibility(); return;
    }
    let nextTexture: any = null;
    let nextFlatTexture: any = null;
    try {
      nextTexture = gpu.device.createTexture({ size: { width, height, depthOrArrayLayers: 1 }, format: 'rgba8unorm', usage: 0x10 | 0x04 | 0x02 }); // RENDER_ATTACHMENT | TEXTURE_BINDING | COPY_DST
      gpu.device.queue.copyExternalImageToTexture({ source: anySource }, { texture: nextTexture }, { width, height, depthOrArrayLayers: 1 });
      // Each texel in this 8x22 palette is a smoothed representative of one source tile. It
      // removes per-pixel texture detail on very weak devices without touching source assets.
      const flatCanvas = document.createElement('canvas');
      flatCanvas.width = 8; flatCanvas.height = 22;
      const flatContext = flatCanvas.getContext('2d', { willReadFrequently: true });
      if (flatContext) {
        flatContext.imageSmoothingEnabled = true;
        const tileWidth = width / 8, tileHeight = height / 23;
        // Read only the derived local canvas once to build an opaque representative color for
        // each tile. Transparent source pixels are filled from the average visible tile color.
        // The original atlas stays untouched and is still used for detailed rendering.
        let atlasPixels: Uint8ClampedArray | null = null;
        try {
          const sampleCanvas = document.createElement('canvas');
          sampleCanvas.width = width; sampleCanvas.height = height;
          const sampleContext = sampleCanvas.getContext('2d', { willReadFrequently: true });
          if (sampleContext) {
            sampleContext.drawImage(anySource, 0, 0, width, height);
            atlasPixels = sampleContext.getImageData(0, 0, width, height).data;
          }
        } catch { atlasPixels = null; }
        for (let row = 0; row < 22; row++) {
          for (let col = 0; col < 8; col++) {
            const tileX0 = Math.floor(col * tileWidth), tileY0 = Math.floor(row * tileHeight);
            const tileX1 = Math.min(width, Math.ceil((col + 1) * tileWidth));
            const tileY1 = Math.min(height, Math.ceil((row + 1) * tileHeight));
            let red = 0, green = 0, blue = 0, count = 0;
            if (atlasPixels) {
              const stepX = Math.max(1, Math.floor(tileWidth / 16));
              const stepY = Math.max(1, Math.floor(tileHeight / 16));
              for (let py = tileY0; py < tileY1; py += stepY) for (let px = tileX0; px < tileX1; px += stepX) {
                const offset = (py * width + px) * 4;
                if (atlasPixels[offset + 3] < 96) continue;
                red += atlasPixels[offset]; green += atlasPixels[offset + 1]; blue += atlasPixels[offset + 2]; count++;
              }
            }
            const base = count ? `rgb(${Math.round(red / count)},${Math.round(green / count)},${Math.round(blue / count)})` : 'rgb(112,112,112)';
            flatContext.fillStyle = base;
            flatContext.fillRect(col, row, 1, 1);
            const sx = col * tileWidth + tileWidth * 0.12;
            const sy = row * tileHeight + tileHeight * 0.12;
            // Source-over onto the opaque sample ensures the fallback palette never inherits
            // transparent pixels from cutout sprites.
            flatContext.drawImage(anySource, sx, sy, tileWidth * 0.76, tileHeight * 0.76, col, row, 1, 1);
          }
        }
        nextFlatTexture = gpu.device.createTexture({ label: 'Moddcraft opaque per-tile fallback palette', size: { width: 8, height: 22, depthOrArrayLayers: 1 }, format: 'rgba8unorm', usage: 0x10 | 0x04 | 0x02 });
        gpu.device.queue.copyExternalImageToTexture({ source: flatCanvas }, { texture: nextFlatTexture }, { width: 8, height: 22, depthOrArrayLayers: 1 });
      }
      const oldTexture = gpu.atlasTexture;
      const oldFlatTexture = gpu.flatAtlasTexture;
      gpu.atlasTexture = nextTexture;
      if (nextFlatTexture) gpu.flatAtlasTexture = nextFlatTexture;
      rebuildBindGroup();
      if (oldTexture) oldTexture.destroy?.();
      if (nextFlatTexture && oldFlatTexture) oldFlatTexture.destroy?.();
      atlasUploaded = true;
      atlasReadyForRendering = true;
      initMessage = `WebGPU atlas loaded (${width}×${height}); simplified flat palette ready for low-power mode.`;
      updateCanvasVisibility();
    } catch (error) {
      nextTexture?.destroy?.(); nextFlatTexture?.destroy?.();
      // Keep using the already-created neutral atlas if the detailed texture upload fails.
      atlasReadyForRendering = !!gpu?.atlasTexture;
      if (!primaryLatched) { atlasUploaded = false; lastSubmittedFrame = 0; consecutiveValidFrames = 0; }
      initMessage = `WebGPU texture upload failed${primaryLatched ? '; keeping the last valid WebGPU frame' : '; Three.js/WebGL remains active'} (${error instanceof Error ? error.message : String(error)}).`;
      updateCanvasVisibility();
    }
  }

  function uploadMiningTexture(source: CanvasImageSource): void {
    if (!gpu) return;
    const anySource = source as any;
    const width = Math.max(1, Math.floor(Number(anySource.width) || Number(anySource.videoWidth) || 1));
    const height = Math.max(1, Math.floor(Number(anySource.height) || Number(anySource.videoHeight) || 1));
    if (width <= 1 || height <= 1) return;
    try {
      const nextTexture = gpu.device.createTexture({
        label: 'Moddcraft pixel-art block mining overlay', size: { width, height, depthOrArrayLayers: 1 },
        format: 'rgba8unorm', usage: 0x10 | 0x04 | 0x02,
      });
      gpu.device.queue.copyExternalImageToTexture({ source: anySource }, { texture: nextTexture }, { width, height, depthOrArrayLayers: 1 });
      const previous = gpu.miningTexture;
      gpu.miningTexture = nextTexture;
      rebuildBindGroup();
      previous?.destroy?.();
    } catch (error) {
      initMessage = `WebGPU mining overlay texture upload failed; procedural fallback remains available (${error instanceof Error ? error.message : String(error)}).`;
      console.warn('Moddcraft: mining texture upload failed', error);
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
    const qualityTier = frame?.qualityTier ?? 1;
    const maxPuffs = [80, 150, 220, 260, 300][Math.max(0, Math.min(4, qualityTier))];
    let puffCount = 0;
    for (let i = 0; i + 5 < transforms.length && puffCount < maxPuffs; i += 6) {
      const x = transforms[i], y = transforms[i + 1], z = transforms[i + 2];
      const sx = transforms[i + 3], sy = transforms[i + 4], sz = transforms[i + 5];
      puffCount++;
      for (let fi = 0; fi < faces.length; fi++) {
        const face = faces[fi];
        for (const corner of cornerOrder) {
          const point = face.p[corner];
          values.push(x + (point[0] - 0.5) * sx, y + (point[1] - 0.5) * sy, z + (point[2] - 0.5) * sz,
            -1, -1, face.shade * 0.96, face.shade * 0.98, face.shade, 0);
        }
      }
    }
    const data = new Float32Array(values);
    const nextBuffer = data.length ? gpu.device.createBuffer({ size: Math.max(4, Math.ceil(data.byteLength / 4) * 4), usage: 0x20 | 0x08 }) : null;
    if (nextBuffer) gpu.device.queue.writeBuffer(nextBuffer, 0, data);
    if (gpu.cloudBuffer) gpu.cloudBuffer.destroy?.();
    gpu.cloudBuffer = nextBuffer;
    gpu.cloudVertexCount = data.length / 9;
  }

  function pushVertex(values: number[], p: readonly number[], uv: readonly number[], tint: readonly number[], materialFlags = 0): void {
    values.push(p[0], p[1], p[2], uv[0], uv[1], tint[0], tint[1], tint[2], materialFlags);
  }

  function appendQuad(values: number[], points: readonly (readonly number[])[], tint: readonly number[], uv: readonly number[] = [-2, -2]): void {
    for (const corner of TRIANGLE_CORNERS) pushVertex(values, points[corner], uv, tint);
  }

  // Small billboard pixel font for player names in the standalone Voxolith path. It uses the
  // same solid-color vertex route as the voxel avatars, so labels remain readable without a
  // second font texture or another GPU resource. Names are clipped to 14 characters for cost.
  const NAME_GLYPHS: Record<string, readonly string[]> = {
    A:['01110','10001','10001','11111','10001','10001','10001'], B:['11110','10001','10001','11110','10001','10001','11110'],
    C:['01111','10000','10000','10000','10000','10000','01111'], D:['11110','10001','10001','10001','10001','10001','11110'],
    E:['11111','10000','10000','11110','10000','10000','11111'], F:['11111','10000','10000','11110','10000','10000','10000'],
    G:['01111','10000','10000','10111','10001','10001','01111'], H:['10001','10001','10001','11111','10001','10001','10001'],
    I:['11111','00100','00100','00100','00100','00100','11111'], J:['00111','00010','00010','00010','10010','10010','01100'],
    K:['10001','10010','10100','11000','10100','10010','10001'], L:['10000','10000','10000','10000','10000','10000','11111'],
    M:['10001','11011','10101','10101','10001','10001','10001'], N:['10001','11001','10101','10011','10001','10001','10001'],
    O:['01110','10001','10001','10001','10001','10001','01110'], P:['11110','10001','10001','11110','10000','10000','10000'],
    Q:['01110','10001','10001','10001','10101','10010','01101'], R:['11110','10001','10001','11110','10100','10010','10001'],
    S:['01111','10000','10000','01110','00001','00001','11110'], T:['11111','00100','00100','00100','00100','00100','00100'],
    U:['10001','10001','10001','10001','10001','10001','01110'], V:['10001','10001','10001','10001','10001','01010','00100'],
    W:['10001','10001','10001','10101','10101','10101','01010'], X:['10001','10001','01010','00100','01010','10001','10001'],
    Y:['10001','10001','01010','00100','00100','00100','00100'], Z:['11111','00001','00010','00100','01000','10000','11111'],
    '0':['01110','10001','10011','10101','11001','10001','01110'], '1':['00100','01100','00100','00100','00100','00100','01110'],
    '2':['01110','10001','00001','00010','00100','01000','11111'], '3':['11110','00001','00001','01110','00001','00001','11110'],
    '4':['00010','00110','01010','10010','11111','00010','00010'], '5':['11111','10000','10000','11110','00001','00001','11110'],
    '6':['01110','10000','10000','11110','10001','10001','01110'], '7':['11111','00001','00010','00100','01000','01000','01000'],
    '8':['01110','10001','10001','01110','10001','10001','01110'], '9':['01110','10001','10001','01111','00001','00001','01110'],
    '-':['00000','00000','00000','11111','00000','00000','00000'], '_':['00000','00000','00000','00000','00000','00000','11111'],
    '.':['00000','00000','00000','00000','00000','00110','00110'], ' ':['00000','00000','00000','00000','00000','00000','00000'],
  };
  function appendPlayerName(values: number[], nameValue: string, x: number, y: number, z: number,
    right: readonly number[], up: readonly number[], forward: readonly number[]): void {
    const text = (nameValue || 'PLAYER').normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
      .toUpperCase().replace(/[^A-Z0-9 _.\-]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 14);
    if (!text) return;
    const pitch = 0.018;
    const pixel = 0.014;
    const totalWidth = text.length * 6 * pitch - pitch;
    const topY = y + 2.31;
    const left = -totalWidth * 0.5;
    // Add a tiny dark offset behind the white pixels for contrast against snow and bright sky.
    const drawPass = (tint: readonly number[], dx: number, dy: number, towardCamera: number) => {
      for (let ci = 0; ci < text.length; ci++) {
        const glyph = NAME_GLYPHS[text[ci]] || NAME_GLYPHS[' '];
        for (let row = 0; row < 7; row++) {
          const bits = glyph[row];
          let col = 0;
          while (col < 5) {
            while (col < 5 && bits[col] !== '1') col++;
            const start = col;
            while (col < 5 && bits[col] === '1') col++;
            if (start === col) continue;
            const x0 = left + ci * 6 * pitch + start * pitch + dx;
            const x1 = left + ci * 6 * pitch + col * pitch - pitch * 0.08 + dx;
            const y1 = -row * pitch - dy;
            const y0 = y1 + pixel;
            const at = (sx: number, sy: number) => [
              x + right[0] * sx + up[0] * sy - forward[0] * towardCamera,
              topY + right[1] * sx + up[1] * sy - forward[1] * towardCamera,
              z + right[2] * sx + up[2] * sy - forward[2] * towardCamera,
            ];
            appendQuad(values, [at(x0, y0), at(x1, y0), at(x1, y1), at(x0, y1)], tint);
          }
        }
      }
    };
    drawPass([0.015, 0.015, 0.02], pitch * 0.20, -pitch * 0.20, 0.006);
    // The vertex shader uses the unlit solid-tint path with the current scene brightness.
    // 1.9 keeps the labels perceptually white at night as well as by day.
    drawPass([1.9, 1.9, 1.9], 0, 0, 0.010);
  }

  /** A compact box builder used for GPU-rendered players, mobs, held items and drops. */
  function appendBox(
    values: number[], center: readonly [number, number, number], size: readonly [number, number, number],
    yaw: number, color: readonly [number, number, number], tileId: number | null = null, roll = 0,
  ): void {
    const cs = Math.cos(yaw), sn = Math.sin(yaw), cr = Math.cos(roll), sr = Math.sin(roll);
    for (let faceIndex = 0; faceIndex < FACE_DATA.length; faceIndex++) {
      const face = FACE_DATA[faceIndex];
      for (const corner of TRIANGLE_CORNERS) {
        const point = face.p[corner];
        let lx = (point[0] - 0.5) * size[0];
        let ly = (point[1] - 0.5) * size[1];
        const lz = (point[2] - 0.5) * size[2];
        if (roll !== 0) {
          const rolledX = lx * cr - ly * sr;
          const rolledY = lx * sr + ly * cr;
          lx = rolledX; ly = rolledY;
        }
        const p: [number, number, number] = [center[0] + lx * cs + lz * sn, center[1] + ly, center[2] - lx * sn + lz * cs];
        const uv = tileId === null ? [-2, -2] as const : atlasUvForFace(tileForBlock(tileId, faceIndex), point, faceIndex);
        pushVertex(values, p, uv, [color[0] * face.shade, color[1] * face.shade, color[2] * face.shade]);
      }
    }
  }

  function rotateLocalOffset(x: number, z: number, localX: number, localZ: number, yaw: number): [number, number] {
    const cs = Math.cos(yaw), sn = Math.sin(yaw);
    return [x + localX * cs + localZ * sn, z - localX * sn + localZ * cs];
  }

  /** Box positioned relative to the camera basis, used for a stable first-person arm/tool. */
  function appendViewBox(
    values: number[], currentFrame: VoxolithCameraFrame, centerView: readonly [number, number, number],
    size: readonly [number, number, number], color: readonly [number, number, number], tileId: number | null = null, tilt = 0,
  ): void {
    const cam = currentFrame.cameraPosition;
    const right = currentFrame.cameraRight || [1, 0, 0];
    const up = currentFrame.cameraUp || [0, 1, 0];
    const forward = currentFrame.cameraForward || [0, 0, -1];
    const center: [number, number, number] = [
      cam[0] + right[0] * centerView[0] + up[0] * centerView[1] + forward[0] * centerView[2],
      cam[1] + right[1] * centerView[0] + up[1] * centerView[1] + forward[1] * centerView[2],
      cam[2] + right[2] * centerView[0] + up[2] * centerView[1] + forward[2] * centerView[2],
    ];
    for (let faceIndex = 0; faceIndex < FACE_DATA.length; faceIndex++) {
      const face = FACE_DATA[faceIndex];
      for (const corner of TRIANGLE_CORNERS) {
        const point = face.p[corner];
        let lx = (point[0] - 0.5) * size[0];
        let ly = (point[1] - 0.5) * size[1];
        const lz = (point[2] - 0.5) * size[2];
        if (tilt !== 0) {
          const cs = Math.cos(tilt), sn = Math.sin(tilt);
          const rolledX = lx * cs - ly * sn;
          ly = lx * sn + ly * cs;
          lx = rolledX;
        }
        const world: [number, number, number] = [
          center[0] + right[0] * lx + up[0] * ly + forward[0] * lz,
          center[1] + right[1] * lx + up[1] * ly + forward[1] * lz,
          center[2] + right[2] * lx + up[2] * ly + forward[2] * lz,
        ];
        const uv = tileId === null ? [-2, -2] as const : atlasUvForFace(tileForBlock(tileId, faceIndex), point, faceIndex);
        pushVertex(values, world, uv, [color[0] * face.shade, color[1] * face.shade, color[2] * face.shade]);
      }
    }
  }

  /** Procedural cracked overlay; each face uses local face UVs and a mining-progress stage. */
  function appendCrackCube(values: number[], mining: NonNullable<VoxolithEntitySnapshot['mining']>): void {
    const progress = Math.max(0, Math.min(1, mining.progress));
    if (progress <= 0.015 || mining.y < 0 || ![mining.x, mining.y, mining.z, progress].every(Number.isFinite)) return;
    const center: [number, number, number] = [mining.x + 0.5, mining.y + 0.5, mining.z + 0.5];
    const size = 1.014;
    const seed = hash01((mining.block || 1) * 47.73 + mining.x * 3.17 + mining.y * 5.31 + mining.z * 7.13);
    for (let faceIndex = 0; faceIndex < FACE_DATA.length; faceIndex++) {
      const face = FACE_DATA[faceIndex];
      for (const corner of TRIANGLE_CORNERS) {
        const point = face.p[corner];
        const world: [number, number, number] = [
          center[0] + (point[0] - 0.5) * size,
          center[1] + (point[1] - 0.5) * size,
          center[2] + (point[2] - 0.5) * size,
        ];
        let u: number, v: number;
        if (faceIndex <= 1) { u = point[2]; v = point[1]; }
        else if (faceIndex <= 3) { u = point[0]; v = point[2]; }
        else { u = point[0]; v = point[1]; }
        // UV.x=-3 reserves this primitive for the WGSL crack function. tint packs U/progress/seed.
        pushVertex(values, world, [-3, v], [u, progress, seed]);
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

  function findShadowGroundY(x: number, feetY: number, z: number): number {
    // The simulation can put entity feet a few hundredths above/below the voxel top. Find the
    // nearest solid surface below the feet so the decal does not end up buried inside the floor.
    const bx = Math.floor(x), bz = Math.floor(z);
    const startY = Math.floor(feetY + 0.12);
    for (let offset = 0; offset <= 6; offset++) {
      const by = startY - offset;
      const block = getWorldBlock(bx, by, bz);
      if (block > 0 && !isWaterBlockId(block)) return by + 1;
    }
    return feetY;
  }

  function appendSoftShadowQuad(values: number[], x: number, groundY: number, z: number, radiusX: number, radiusZ: number, strength: number): void {
    // Keep the decal just above the real voxel surface; the negative depth bias resolves
    // raster precision without making the shadow float visibly over the terrain.
    const y = groundY + 0.024;
    const corners: Array<{ p: [number, number, number]; uv: [number, number] }> = [
      { p: [x - radiusX, y, z - radiusZ], uv: [0, 0] },
      { p: [x + radiusX, y, z - radiusZ], uv: [1, 0] },
      { p: [x + radiusX, y, z + radiusZ], uv: [1, 1] },
      { p: [x - radiusX, y, z + radiusZ], uv: [0, 1] },
    ];
    for (const index of TRIANGLE_CORNERS) {
      const vertex = corners[index];
      pushVertex(values, vertex.p, vertex.uv, [strength, 0, 0], 5);
    }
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

    const renderTick = currentFrame.tick || 0;
    for (const player of entities.players || []) {
      // The local avatar has a separate buffer updated alongside camera interpolation; never
      // bake it into this 30 Hz aggregate stream, or third-person motion will still stutter.
      if (player.isLocal) continue;
      const playerDistanceSq = (player.x - cam[0]) ** 2 + (player.y - cam[1]) ** 2 + (player.z - cam[2]) ** 2;
      if (!player.isLocal && playerDistanceSq > 120 * 120) continue;
      if (player.dead) {
        let deathStart = playerDeathStartTick.get(player.id);
        if (deathStart === undefined) { deathStart = renderTick; playerDeathStartTick.set(player.id, deathStart); }
        const elapsed = Math.max(0, renderTick - deathStart);
        if (elapsed <= 30) {
          const fallT = Math.max(0, Math.min(1, elapsed / 12));
          const eased = fallT * fallT * (3 - 2 * fallT);
          const fade = elapsed < 19 ? 1 : Math.max(0.02, 1 - (elapsed - 19) / 11);
          const red: [number, number, number] = [0.62 + 0.12 * (1 - eased), 0.10, 0.12];
          const deadYaw = -(player.yaw || 0);
          const [headX, headZ] = rotateLocalOffset(player.x, player.z, 0, -0.18 * eased, deadYaw);
          const [leftX, leftZ] = rotateLocalOffset(player.x, player.z, -0.30, -0.08 * eased, deadYaw);
          const [rightX, rightZ] = rotateLocalOffset(player.x, player.z, 0.30, -0.08 * eased, deadYaw);
          const [leftLegX, leftLegZ] = rotateLocalOffset(player.x, player.z, -0.13, 0.08 * eased, deadYaw);
          const [rightLegX, rightLegZ] = rotateLocalOffset(player.x, player.z, 0.13, 0.08 * eased, deadYaw);
          const torsoY = player.y + 1.00 - 0.58 * eased;
          appendBox(values, [player.x, torsoY, player.z], [0.48, 0.76, 0.30], deadYaw, red, null, -1.42 * eased);
          appendBox(values, [headX, player.y + 1.55 - 0.94 * eased, headZ], [0.38, 0.38, 0.38], deadYaw, [Math.min(1, red[0] + 0.12), 0.17, 0.18], null, -1.12 * eased);
          appendBox(values, [leftX, player.y + 1.00 - 0.55 * eased, leftZ], [0.17, 0.60, 0.19], deadYaw, red, null, -1.20 * eased * fade);
          appendBox(values, [rightX, player.y + 1.00 - 0.55 * eased, rightZ], [0.17, 0.60, 0.19], deadYaw, red, null, 1.20 * eased * fade);
          appendBox(values, [leftLegX, player.y + 0.30 - 0.15 * eased, leftLegZ], [0.19, 0.58, 0.21], deadYaw, [0.24, 0.12, 0.15], null, -0.92 * eased);
          appendBox(values, [rightLegX, player.y + 0.30 - 0.15 * eased, rightLegZ], [0.19, 0.58, 0.21], deadYaw, [0.24, 0.12, 0.15], null, -0.92 * eased);
        } else if (elapsed <= 46) {
          // One deterministic white pixel burst after the body vanishes. Keep the original
          // death-start tick while dead so the fall cannot restart every 31 render ticks.
          const particleAge = elapsed - 30;
          const fade = Math.max(0.12, 1 - particleAge / 16);
          for (let i = 0; i < 14; i++) {
            const angle = hash01((player.id.length + 1) * 97 + i * 31) * Math.PI * 2;
            const speed = 0.16 + hash01(i * 19 + player.id.length * 7) * 0.44;
            const rise = hash01(i * 23 + player.id.length * 13) * 0.75;
            const radius = speed * particleAge * 0.035;
            const size = 0.045 * fade;
            appendBox(values, [player.x + Math.cos(angle) * radius, player.y + 0.55 + rise + particleAge * 0.018, player.z + Math.sin(angle) * radius], [size, size, size], 0, [fade, fade, fade]);
          }
        }
        // Do not delete playerDeathStartTick here: dead players stay hidden until respawn.
        continue;
      } else {
        playerDeathStartTick.delete(player.id);
      }
      const hurt = (player.hurtTicks || 0) > 0;
      const shirt: [number, number, number] = hurt ? [1.0, 0.12, 0.12] : [0.055, 0.055, 0.065];
      const skin: [number, number, number] = hurt ? [1.0, 0.20, 0.18] : [0.72, 0.48, 0.33];
      const pants: [number, number, number] = hurt ? [0.9, 0.12, 0.12] : [0.07, 0.12, 0.23];
      if (player.isLocal && !currentFrame.thirdPerson) continue;
      const x = player.x, y = player.y, z = player.z;
      // Player yaw in the simulation matches camera yaw. The model's forward axis is local -Z,
      // while Three/WebGPU box rotation uses the opposite sign; applying -yaw makes the body
      // face exactly where the camera/crosshair points rather than a diagonal 45-degree offset.
      const yaw = player.isLocal && currentFrame.thirdPerson && Number.isFinite(currentFrame.localPlayerYaw)
        ? currentFrame.localPlayerYaw as number : player.yaw || 0;
      const bodyWorldYaw = player.isLocal && currentFrame.thirdPerson && Number.isFinite(currentFrame.localPlayerBodyYaw)
        ? currentFrame.localPlayerBodyYaw as number : player.yaw || 0;
      const bodyYaw = -bodyWorldYaw;
      const headYaw = -yaw;
      const speed = Math.min(1, Math.hypot(player.vx || 0, player.vz || 0) * 2.4);
      const gait = Math.sin(renderTick * 0.52 + player.x * 0.7 + player.z * 0.4) * 0.12 * speed;
      const [leftArmX, leftArmZ] = rotateLocalOffset(x, z, -0.32, gait, bodyYaw);
      const [rightArmX, rightArmZ] = rotateLocalOffset(x, z, 0.32, -gait, bodyYaw);
      const [leftLegX, leftLegZ] = rotateLocalOffset(x, z, -0.13, -gait, bodyYaw);
      const [rightLegX, rightLegZ] = rotateLocalOffset(x, z, 0.13, gait, bodyYaw);
      appendBox(values, [x, y + 1.00, z], [0.48, 0.76, 0.30], bodyYaw, shirt);
      const [headX, headZ] = rotateLocalOffset(x, z, 0, -0.035, bodyYaw);
      appendBox(values, [headX, y + 1.55, headZ], [0.38, 0.38, 0.38], headYaw, skin);
      // Jack: black hair, medium skin, brown beard, black shirt, navy trousers and dark-gray boots.
      const hairTop = rotateLocalOffset(headX, headZ, 0, 0.012, headYaw);
      appendBox(values, [hairTop[0], y + 1.755, hairTop[1]], [0.40, 0.115, 0.40], headYaw, [0.035, 0.032, 0.035]);
      const fringe = rotateLocalOffset(headX, headZ, 0, -0.155, headYaw);
      appendBox(values, [fringe[0], y + 1.675, fringe[1]], [0.37, 0.075, 0.105], headYaw, [0.035, 0.032, 0.035]);
      const beardFront = rotateLocalOffset(headX, headZ, 0, -0.202, headYaw);
      appendBox(values, [beardFront[0], y + 1.445, beardFront[1]], [0.245, 0.105, 0.045], headYaw, [0.23, 0.12, 0.065]);
      const beardChin = rotateLocalOffset(headX, headZ, 0, -0.07, headYaw);
      appendBox(values, [beardChin[0], y + 1.375, beardChin[1]], [0.18, 0.055, 0.08], headYaw, [0.23, 0.12, 0.065]);
      appendBox(values, [leftArmX, y + 1.00, leftArmZ], [0.17, 0.60, 0.19], bodyYaw, shirt, null, gait * 0.55);
      appendBox(values, [rightArmX, y + 1.00, rightArmZ], [0.17, 0.60, 0.19], bodyYaw, shirt, null, -gait * 0.55);
      appendBox(values, [leftLegX, y + 0.30, leftLegZ], [0.19, 0.58, 0.21], bodyYaw, pants, null, -gait * 0.35);
      appendBox(values, [rightLegX, y + 0.30, rightLegZ], [0.19, 0.58, 0.21], bodyYaw, pants, null, gait * 0.35);
      const leftBoot = rotateLocalOffset(x, z, -0.13, 0.08, bodyYaw);
      const rightBoot = rotateLocalOffset(x, z, 0.13, 0.08, bodyYaw);
      appendBox(values, [leftBoot[0], y + 0.035, leftBoot[1]], [0.205, 0.12, 0.255], bodyYaw, [0.19, 0.20, 0.22]);
      appendBox(values, [rightBoot[0], y + 0.035, rightBoot[1]], [0.205, 0.12, 0.255], bodyYaw, [0.19, 0.20, 0.22]);
      if (player.heldItem > 0 && (player.heldCount || 0) > 0) {
        const [heldX, heldZ] = rotateLocalOffset(x, z, 0.30, -0.43, bodyYaw);
        const held: [number, number, number] = [heldX, y + 1.06, heldZ];
        if (player.heldItem <= 170) appendBox(values, held, [0.22, 0.22, 0.22], bodyYaw, [1, 1, 1], player.heldItem);
        else appendBox(values, held, [0.10, 0.43, 0.10], bodyYaw, [0.70, 0.72, 0.76]);
      }
      appendPlayerName(values, player.name || player.id, player.x, player.y, player.z, right, up, forward);
    }

    // One-shot mob death sequence driven by authoritative kill events. The corpse tips over,
    // fades out, then emits a compact species-tinted pixel burst; event IDs prevent repetition.
    const activeMobDeaths = new Set<number>();
    for (const death of entities.deaths || []) {
      const start = mobDeathStartTick.get(death.eventId) ?? death.time;
      mobDeathStartTick.set(death.eventId, start);
      const age = Math.max(0, renderTick - start);
      if (age > 25) { mobDeathStartTick.delete(death.eventId); continue; }
      activeMobDeaths.add(death.entityId);
      const distanceSq = (death.x - cam[0]) ** 2 + (death.y - cam[1]) ** 2 + (death.z - cam[2]) ** 2;
      if (distanceSq > 76 * 76) continue;
      const species: Record<string, [number, number, number]> = {
        pig: [0.91, 0.48, 0.55], sheep: [0.92, 0.89, 0.79], cow: [0.52, 0.34, 0.23],
        chicken: [0.96, 0.84, 0.51], rabbit: [0.74, 0.61, 0.50], fox: [0.95, 0.43, 0.14],
        wolf: [0.58, 0.56, 0.53], deer: [0.71, 0.48, 0.26], goat: [0.65, 0.48, 0.31], frog: [0.30, 0.70, 0.25],
        penguin: [0.10, 0.14, 0.19], seal: [0.48, 0.52, 0.56], reindeer: [0.61, 0.39, 0.20],
      };
      const tint = species[death.kind] || [0.82, 0.78, 0.70];
      const fadeT = Math.max(0, Math.min(1, (age - 10) / 7));
      if (age <= 17) {
        const t = Math.min(1, age / 10);
        const eased = t * t * (3 - 2 * t);
        const size: [number, number, number] = death.kind === 'chicken' || death.kind === 'rabbit' || death.kind === 'frog' ? [0.36, 0.27, 0.42] : [0.56, 0.42, 0.68];
        appendBox(values, [death.x, death.y + 0.20 + (1 - eased) * 0.30, death.z], size, death.yaw || 0, tint, null, 1.38 * eased);
        if (age > 10) {
          const shrink = Math.max(0.035, 1 - fadeT);
          appendBox(values, [death.x, death.y + 0.16, death.z], [size[0] * shrink, size[1] * shrink, size[2] * shrink], death.yaw || 0, tint);
        }
      }
      if (age >= 10) {
        const particleAge = age - 10;
        const particleFade = Math.max(0, 1 - particleAge / 15);
        for (let i = 0; i < 12; i++) {
          const seed = death.eventId * 37 + i * 19;
          const angle = hash01(seed + 3) * Math.PI * 2;
          const speed = 0.10 + hash01(seed + 7) * 0.34;
          const radius = speed * particleAge * 0.075;
          const lift = hash01(seed + 11) * 0.36 + particleAge * (0.012 + hash01(seed + 17) * 0.008);
          const size = (0.045 + hash01(seed + 23) * 0.035) * particleFade;
          const color: [number, number, number] = i % 3 === 0 ? [1, 0.94, 0.78] : [tint[0] * particleFade, tint[1] * particleFade, tint[2] * particleFade];
          appendBox(values, [death.x + Math.cos(angle) * radius, death.y + 0.28 + lift, death.z + Math.sin(angle) * radius], [size, size, size], 0, color);
        }
      }
    }

    const mobColors: Record<string, [number, number, number]> = {
      pig: [0.86, 0.47, 0.53], sheep: [0.82, 0.80, 0.72], cow: [0.45, 0.30, 0.20],
      chicken: [0.92, 0.88, 0.69], rabbit: [0.66, 0.54, 0.43], fox: [0.85, 0.34, 0.10],
      wolf: [0.48, 0.46, 0.43], deer: [0.58, 0.38, 0.20],
      goat: [0.54, 0.39, 0.25], frog: [0.24, 0.57, 0.19],
      penguin: [0.10, 0.14, 0.19], seal: [0.48, 0.52, 0.56], reindeer: [0.61, 0.39, 0.20],
    };
    for (const animal of entities.animals || []) {
      if (activeMobDeaths.has(animal.id)) continue;
      const animalDistanceSq = (animal.x - cam[0]) ** 2 + (animal.y - cam[1]) ** 2 + (animal.z - cam[2]) ** 2;
      const qualityTier = currentFrame.qualityTier ?? 1;
      const animalCullDistance = [34, 54, 76, 92, 108][Math.max(0, Math.min(4, qualityTier))];
      if (animalDistanceSq > animalCullDistance * animalCullDistance) continue;
      const base = mobColors[animal.kind] || [0.64, 0.62, 0.54];
      const bodyColor: [number, number, number] = animal.hurtTicks > 0 ? [1.0, 0.12, 0.12] : base;
      const frog = animal.kind === 'frog';
      const goat = animal.kind === 'goat';
      const seal = animal.kind === 'seal';
      const reindeer = animal.kind === 'reindeer';
      const penguin = animal.kind === 'penguin';
      const small = animal.kind === 'chicken' || animal.kind === 'rabbit' || frog || penguin;
      const bodySize: [number, number, number] = seal ? [0.72, 0.38, 1.02] : reindeer ? [0.62, 0.70, 0.88] : penguin ? [0.42, 0.60, 0.48] : frog ? [0.56, 0.27, 0.58] : goat ? [0.66, 0.58, 0.86] : small ? [0.42, 0.34, 0.50] : [0.64, 0.52, 0.82];
      const headSize: [number, number, number] = seal ? [0.30, 0.28, 0.34] : reindeer ? [0.30, 0.33, 0.34] : penguin ? [0.26, 0.25, 0.25] : frog ? [0.43, 0.25, 0.38] : goat ? [0.35, 0.40, 0.36] : small ? [0.25, 0.24, 0.25] : [0.34, 0.34, 0.34];
      // Derive the visual heading from the same authoritative movement vector as the simulation.
      // The head is attached ahead of the body; all face features below are relative to this point.
      const directionLength = Math.hypot(animal.dirX || 0, animal.dirZ || 0);
      const yaw = directionLength > 0.01 ? Math.atan2(-(animal.dirX || 0), -(animal.dirZ || 0)) : (animal.yaw || 0);
      const speedFactor = Math.min(1, Math.max(0, Math.abs(animal.speed || 0) * 2.0));
      const stride = Math.sin(renderTick * 0.48 + animal.id * 1.73) * 0.13 * speedFactor;
      const front = rotateLocalOffset(animal.x, animal.z, 0, -bodySize[2] * 0.53, yaw);
      const headY = animal.y + (frog ? 0.53 : goat ? 1.14 : seal ? 0.44 : reindeer ? 1.14 : bodySize[1] * 1.35);
      appendBox(values, [animal.x, animal.y + bodySize[1] * 0.70, animal.z], bodySize, yaw, bodyColor);
      appendBox(values, [front[0], headY, front[1]], headSize, yaw, bodyColor);
      // Muzzle and eyes face local -Z, transformed with exactly the same yaw as the body.
      const muzzleColor: [number, number, number] = animal.kind === 'pig' ? [0.72, 0.31, 0.35]
        : animal.kind === 'cow' ? [0.57, 0.42, 0.34] : animal.kind === 'chicken' ? [0.95, 0.59, 0.10]
        : animal.kind === 'wolf' ? [0.31, 0.29, 0.27] : animal.kind === 'fox' ? [0.91, 0.72, 0.49]
        : animal.kind === 'deer' ? [0.45, 0.28, 0.15] : animal.kind === 'reindeer' ? [0.37, 0.22, 0.11] : animal.kind === 'seal' ? [0.26, 0.29, 0.33] : animal.kind === 'penguin' ? [0.91, 0.93, 0.94] : animal.kind === 'goat' ? [0.78, 0.61, 0.42] : animal.kind === 'frog' ? [0.36, 0.69, 0.25] : base;
      const muzzleOffset = animal.kind === 'chicken' ? headSize[2] * 0.72 : headSize[2] * 0.68;
      const muzzle = rotateLocalOffset(front[0], front[1], 0, -muzzleOffset, yaw);
      appendBox(values, [muzzle[0], headY - (animal.kind === 'deer' ? 0.07 : 0.04), muzzle[1]],
        [small ? 0.13 : 0.20, small ? 0.11 : 0.15, small ? 0.12 : 0.16], yaw, muzzleColor);
      for (const eyeSide of [-1, 1]) {
        const eye = rotateLocalOffset(front[0], front[1], eyeSide * (small ? 0.075 : 0.105), -muzzleOffset * 0.55, yaw);
        appendBox(values, [eye[0], headY + 0.035, eye[1]], [0.045, 0.045, 0.035], yaw, [0.035, 0.027, 0.022]);
      }
      if (animal.kind === 'wolf' || animal.kind === 'fox' || animal.kind === 'rabbit' || animal.kind === 'deer' || animal.kind === 'reindeer' || animal.kind === 'goat') {
        const earHeight = animal.kind === 'deer' ? 0.24 : animal.kind === 'rabbit' ? 0.32 : animal.kind === 'goat' ? 0.13 : 0.18;
        const earY = headY + (animal.kind === 'deer' ? 0.23 : 0.20);
        for (const side of [-1, 1]) {
          const ear = rotateLocalOffset(front[0], front[1], side * (small ? 0.075 : 0.13), -muzzleOffset * 0.20, yaw);
          appendBox(values, [ear[0], earY, ear[1]], [animal.kind === 'rabbit' ? 0.075 : 0.095, earHeight, 0.075], yaw,
            animal.kind === 'fox' ? [0.78, 0.25, 0.10] : animal.kind === 'wolf' ? [0.37, 0.35, 0.33] : animal.kind === 'deer' ? [0.70, 0.50, 0.28] : [0.73, 0.48, 0.45]);
        }
      }
      if (animal.kind === 'wolf') {
        const tail = rotateLocalOffset(animal.x, animal.z, 0, bodySize[2] * 0.66, yaw);
        appendBox(values, [tail[0], animal.y + 0.63, tail[1]], [0.17, 0.19, 0.34], yaw, [0.35, 0.33, 0.31]);
      } else if (animal.kind === 'deer') {
        const leftAntler = rotateLocalOffset(animal.x, animal.z, -0.14, -bodySize[2] * 0.54, yaw);
        const rightAntler = rotateLocalOffset(animal.x, animal.z, 0.14, -bodySize[2] * 0.54, yaw);
        appendBox(values, [leftAntler[0], headY + 0.22, leftAntler[1]], [0.05, 0.28, 0.05], yaw, [0.71, 0.60, 0.39]);
        appendBox(values, [rightAntler[0], headY + 0.22, rightAntler[1]], [0.05, 0.28, 0.05], yaw, [0.71, 0.60, 0.39]);
      } else if (animal.kind === 'reindeer') {
        for (const side of [-1, 1]) {
          const antler = rotateLocalOffset(front[0], front[1], side * 0.12, -headSize[2] * 0.36, yaw);
          appendBox(values, [antler[0], headY + 0.22, antler[1]], [0.045, 0.25, 0.045], yaw, [0.72, 0.56, 0.34]);
          const tine = rotateLocalOffset(front[0], front[1], side * 0.19, -headSize[2] * 0.35, yaw);
          appendBox(values, [tine[0], headY + 0.28, tine[1]], [0.04, 0.13, 0.04], yaw, [0.72, 0.56, 0.34]);
        }
      } else if (animal.kind === 'seal') {
        for (const side of [-1, 1]) {
          const flipper = rotateLocalOffset(animal.x, animal.z, side * 0.25, -0.02, yaw);
          appendBox(values, [flipper[0], animal.y + 0.20, flipper[1]], [0.14, 0.10, 0.44], yaw, [0.35, 0.39, 0.43], null, side * 0.15);
        }
      } else if (animal.kind === 'penguin') {
        const belly = rotateLocalOffset(animal.x, animal.z, 0, -bodySize[2] * 0.18, yaw);
        appendBox(values, [belly[0], animal.y + bodySize[1] * 0.58, belly[1]], [0.29, 0.39, 0.095], yaw, [0.89, 0.92, 0.93]);
        for (const side of [-1, 1]) {
          const flipper = rotateLocalOffset(animal.x, animal.z, side * 0.24, -0.02, yaw);
          appendBox(values, [flipper[0], animal.y + bodySize[1] * 0.60, flipper[1]], [0.08, 0.34, 0.16], yaw, bodyColor, null, side * 0.16);
        }
      } else if (animal.kind === 'goat') {
        for (const side of [-1, 1]) {
          const horn = rotateLocalOffset(front[0], front[1], side * 0.13, -bodySize[2] * 0.18, yaw);
          appendBox(values, [horn[0], headY + 0.18, horn[1]], [0.055, 0.23, 0.055], yaw, [0.88, 0.80, 0.61]);
        }
        appendBox(values, [front[0], headY - 0.18, front[1] + 0.03], [0.10, 0.14, 0.10], yaw, [0.42, 0.31, 0.23]);
      } else if (animal.kind === 'frog') {
        for (const side of [-1, 1]) {
          const eye = rotateLocalOffset(front[0], front[1], side * 0.15, -bodySize[2] * 0.24, yaw);
          appendBox(values, [eye[0], headY + 0.12, eye[1]], [0.11, 0.12, 0.10], yaw, [0.82, 0.93, 0.55]);
          appendBox(values, [eye[0], headY + 0.13, eye[1] - 0.025], [0.045, 0.05, 0.035], yaw, [0.04, 0.07, 0.035]);
        }
      } else if (animal.kind === 'pig') {
        appendBox(values, [muzzle[0], headY - 0.055, muzzle[1] - 0.01], [0.10, 0.07, 0.025], yaw, [0.30, 0.11, 0.14]);
      }
      if (animal.kind === 'cow') {
        const patchL = rotateLocalOffset(animal.x, animal.z, -bodySize[0]*0.30, 0.01, yaw);
        const patchR = rotateLocalOffset(animal.x, animal.z, bodySize[0]*0.30, 0.08, yaw);
        appendBox(values,[patchL[0],animal.y+bodySize[1]*0.78,patchL[1]],[0.075,0.25,0.28],yaw,[0.22,0.15,0.12]);
        appendBox(values,[patchR[0],animal.y+bodySize[1]*0.75,patchR[1]],[0.075,0.22,0.22],yaw,[0.24,0.16,0.12]);
        for (const side of [-1,1]) { const horn=rotateLocalOffset(animal.x,animal.z,side*0.17,-bodySize[2]*0.50,yaw); appendBox(values,[horn[0],headY+0.16,horn[1]],[0.065,0.15,0.065],yaw,[0.88,0.82,0.65]); }
      } else if (animal.kind === 'sheep') {
        for (const [ox,oz,oy] of [[-0.20,0.0,0.08],[0.20,0.0,0.08],[0,0.18,0.10],[0,-0.18,0.10]] as const) {
          const fluff=rotateLocalOffset(animal.x,animal.z,ox,oz,yaw);
          appendBox(values,[fluff[0],animal.y+bodySize[1]*0.7+oy,fluff[1]],[0.28,0.25,0.27],yaw,[0.91,0.88,0.81]);
        }
      } else if (animal.kind === 'chicken') {
        for (const side of [-1,1]) { const wing=rotateLocalOffset(animal.x,animal.z,side*0.20,0.03,yaw); appendBox(values,[wing[0],animal.y+0.24,wing[1]],[0.10,0.20,0.27],yaw,[0.87,0.83,0.72]); }
        appendBox(values,[front[0],headY+0.17,front[1]],[0.13,0.08,0.12],yaw,[0.73,0.12,0.17]);
      } else if (animal.kind === 'fox') {
        const tail = rotateLocalOffset(animal.x,animal.z,0,bodySize[2]*0.74,yaw);
        appendBox(values,[tail[0],animal.y+0.39,tail[1]],[0.24,0.25,0.44],yaw,[0.88,0.39,0.12],null,0.35);
        const tailTip = rotateLocalOffset(animal.x, animal.z, 0, bodySize[2] * 0.89, yaw);
        appendBox(values,[tailTip[0],animal.y+0.39,tailTip[1]],[0.22,0.18,0.13],yaw,[0.94,0.87,0.74]);
      }
      const legY = animal.y + (frog ? 0.08 : small ? 0.12 : goat ? 0.20 : 0.18);
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        const legStride = (sz < 0 ? stride : -stride) * (sx < 0 ? 1 : -1);
        const legPos = rotateLocalOffset(animal.x, animal.z, sx * bodySize[0] * 0.31, sz * bodySize[2] * 0.29 + legStride, yaw);
        const legSize: [number, number, number] = frog ? [0.17, 0.13, 0.19] : goat ? [0.13, 0.43, 0.14] : [0.12, small ? 0.24 : 0.34, 0.12];
        const legTint: [number, number, number] = frog ? [0.22, 0.48, 0.17] : goat ? [0.35, 0.25, 0.18] : animal.kind === 'chicken' ? [0.78, 0.51, 0.12] : [0.29, 0.25, 0.21];
        appendBox(values, [legPos[0], legY + Math.abs(legStride) * 0.25, legPos[1]], legSize, yaw, legTint, null, legStride * 0.7);
      }
    }

    for (const drop of entities.drops || []) {
      if ((drop.x-cam[0])**2+(drop.y-cam[1])**2+(drop.z-cam[2])**2 > 64*64) continue;
      const itemYaw = (drop.age || 0) * 0.05;
      if (drop.item > 0 && drop.item <= 170) appendBox(values, [drop.x, drop.y + 0.10, drop.z], [0.22, 0.22, 0.22], itemYaw, [1, 1, 1], drop.item);
      else if (drop.item === 171) {
        appendBox(values, [drop.x, drop.y + 0.12, drop.z], [0.045, 0.22, 0.045], itemYaw - 0.28, [0.48, 0.29, 0.15]);
        appendBox(values, [drop.x + 0.035, drop.y + 0.22, drop.z], [0.20, 0.055, 0.065], itemYaw - 0.28, [0.78, 0.82, 0.85]);
        appendBox(values, [drop.x + 0.095, drop.y + 0.19, drop.z], [0.06, 0.085, 0.065], itemYaw - 0.28, [0.78, 0.82, 0.85]);
      } else if (drop.item === 172) {
        appendBox(values, [drop.x - 0.025, drop.y + 0.10, drop.z], [0.11, 0.07, 0.08], itemYaw - 0.2, [0.68, 0.56, 0.35]);
        appendBox(values, [drop.x + 0.025, drop.y + 0.15, drop.z], [0.07, 0.07, 0.06], itemYaw - 0.5, [0.80, 0.70, 0.48]);
        appendBox(values, [drop.x + 0.045, drop.y + 0.20, drop.z], [0.04, 0.05, 0.035], itemYaw - 0.6, [0.91, 0.84, 0.68]);
      } else if (drop.item === 173) {
        appendBox(values, [drop.x, drop.y + 0.12, drop.z], [0.18, 0.16, 0.16], itemYaw, [0.31, 0.66, 0.25]);
        appendBox(values, [drop.x, drop.y + 0.17, drop.z + 0.075], [0.12, 0.025, 0.025], itemYaw, [0.72, 0.94, 0.48]);
      } else {
        const tint = [0.45 + hash01(drop.item) * 0.45, 0.35 + hash01(drop.item + 19) * 0.50, 0.25 + hash01(drop.item + 43) * 0.60] as [number, number, number];
        appendBox(values, [drop.x, drop.y + 0.12, drop.z], [0.20, 0.20, 0.20], itemYaw, tint);
      }
    }
    for (const sand of entities.fallingSand || []) {
      if ((sand.x-cam[0])**2+(sand.y-cam[1])**2+(sand.z-cam[2])**2 > 64*64) continue;
      const block = sand.block || 6;
      appendBox(values, [sand.x + 0.5, sand.y + 0.5 - Math.max(0, Math.min(1, sand.progress || 0)), sand.z + 0.5], [0.98, 0.98, 0.98], 0, [1, 1, 1], block <= 170 ? block : 6);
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

    // Unlike the old Three.js-only overlay, this procedural crack cube is part of the WebGPU
    // scene stream and updates with local mining progress before the block is destroyed.
    if (entities.mining) appendCrackCube(values, entities.mining);

    // GPU rain uses deterministic world-space streaks and block-height checks, so the GPU
    // viewport still has precipitation when it covers the Three.js canvas.
    if (currentFrame.snowing) {
      // Snowflakes are camera-facing quads, seeded from shared game ticks for a stable look.
      // Keep this intentionally light so winter weather does not dominate the voxel draw budget.
      const particleCount = (currentFrame.qualityTier ?? 1) >= 3 ? 210 : 110;
      const rightVec = right;
      for (let i = 0; i < particleCount; i++) {
        const seed = i * 89 + Math.floor(tick / 3) * 11;
        const x = cam[0] + (hash01(seed + 5) - 0.5) * 34;
        const z = cam[2] + (hash01(seed + 6) - 0.5) * 34;
        const fall = (tick * 0.095 + i * 7.43) % 18;
        const y = cam[1] + 9 - fall;
        const driftX = Math.sin(tick * 0.012 + i * 0.71) * 0.18;
        const driftZ = Math.cos(tick * 0.010 + i * 0.53) * 0.18;
        appendBillboard(values, [x + driftX, y, z + driftZ], 0.032 + hash01(seed + 9) * 0.026, rightVec, up, [0.88, 0.95, 1.0]);
      }
    }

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

  function buildLocalPlayerVertices(entities: VoxolithEntitySnapshot, currentFrame: VoxolithCameraFrame): Float32Array {
    const values: number[] = [];
    const player = (entities.players || []).find((candidate) => candidate.isLocal);
    if (!player) return new Float32Array(values);
    const renderTick = currentFrame.tick || 0;
    const position = currentFrame.localPlayerPosition;
    const x = position?.[0] ?? player.x;
    const y = position?.[1] ?? player.y;
    const z = position?.[2] ?? player.z;
    const yaw = Number.isFinite(currentFrame.localPlayerYaw) ? (currentFrame.localPlayerYaw as number) : player.yaw || 0;
    const bodyWorldYaw = Number.isFinite(currentFrame.localPlayerBodyYaw) ? (currentFrame.localPlayerBodyYaw as number) : yaw;

    if (player.dead) {
      let deathStart = playerDeathStartTick.get(player.id);
      if (deathStart === undefined) { deathStart = renderTick; playerDeathStartTick.set(player.id, deathStart); }
      const elapsed = Math.max(0, renderTick - deathStart);
      if (elapsed <= 30) {
        const fallT = Math.max(0, Math.min(1, elapsed / 12));
        const eased = fallT * fallT * (3 - 2 * fallT);
        const fade = elapsed < 19 ? 1 : Math.max(0.02, 1 - (elapsed - 19) / 11);
        const red: [number, number, number] = [0.62 + 0.12 * (1 - eased), 0.10, 0.12];
        const deadYaw = -yaw;
        const [headX, headZ] = rotateLocalOffset(x, z, 0, -0.18 * eased, deadYaw);
        const [leftX, leftZ] = rotateLocalOffset(x, z, -0.30, -0.08 * eased, deadYaw);
        const [rightX, rightZ] = rotateLocalOffset(x, z, 0.30, -0.08 * eased, deadYaw);
        const [leftLegX, leftLegZ] = rotateLocalOffset(x, z, -0.13, 0.08 * eased, deadYaw);
        const [rightLegX, rightLegZ] = rotateLocalOffset(x, z, 0.13, 0.08 * eased, deadYaw);
        appendBox(values, [x, y + 1.00 - 0.58 * eased, z], [0.48, 0.76, 0.30], deadYaw, red, null, -1.42 * eased);
        appendBox(values, [headX, y + 1.55 - 0.94 * eased, headZ], [0.38, 0.38, 0.38], deadYaw, [Math.min(1, red[0] + 0.12), 0.17, 0.18], null, -1.12 * eased);
        appendBox(values, [leftX, y + 1.00 - 0.55 * eased, leftZ], [0.17, 0.60, 0.19], deadYaw, red, null, -1.20 * eased * fade);
        appendBox(values, [rightX, y + 1.00 - 0.55 * eased, rightZ], [0.17, 0.60, 0.19], deadYaw, red, null, 1.20 * eased * fade);
        appendBox(values, [leftLegX, y + 0.30 - 0.15 * eased, leftLegZ], [0.19, 0.58, 0.21], deadYaw, [0.24, 0.12, 0.15], null, -0.92 * eased);
        appendBox(values, [rightLegX, y + 0.30 - 0.15 * eased, rightLegZ], [0.19, 0.58, 0.21], deadYaw, [0.24, 0.12, 0.15], null, -0.92 * eased);
      } else if (elapsed <= 46) {
        const particleAge = elapsed - 30;
        const fade = Math.max(0.12, 1 - particleAge / 16);
        for (let i = 0; i < 14; i++) {
          const angle = hash01((player.id.length + 1) * 97 + i * 31) * Math.PI * 2;
          const speed = 0.16 + hash01(i * 19 + player.id.length * 7) * 0.44;
          const rise = hash01(i * 23 + player.id.length * 13) * 0.75;
          const radius = speed * particleAge * 0.035;
          const size = 0.045 * fade;
          appendBox(values, [x + Math.cos(angle) * radius, y + 0.55 + rise + particleAge * 0.018, z + Math.sin(angle) * radius], [size, size, size], 0, [fade, fade, fade]);
        }
      }
      return new Float32Array(values);
    }

    playerDeathStartTick.delete(player.id);
    if (!currentFrame.thirdPerson) return new Float32Array(values);
    const hurt = (player.hurtTicks || 0) > 0;
    const shirt: [number, number, number] = hurt ? [1.0, 0.12, 0.12] : [0.055, 0.055, 0.065];
    const skin: [number, number, number] = hurt ? [1.0, 0.20, 0.18] : [0.72, 0.48, 0.33];
    const pants: [number, number, number] = hurt ? [0.9, 0.12, 0.12] : [0.07, 0.12, 0.23];
    const bodyYaw = -bodyWorldYaw;
    const headYaw = -yaw;
    const speed = Math.min(1, Math.hypot(player.vx || 0, player.vz || 0) * 2.4);
    const gait = Math.sin(renderTick * 0.52 + x * 0.7 + z * 0.4) * 0.12 * speed;
    const [leftArmX, leftArmZ] = rotateLocalOffset(x, z, -0.32, gait, bodyYaw);
    const [rightArmX, rightArmZ] = rotateLocalOffset(x, z, 0.32, -gait, bodyYaw);
    const [leftLegX, leftLegZ] = rotateLocalOffset(x, z, -0.13, -gait, bodyYaw);
    const [rightLegX, rightLegZ] = rotateLocalOffset(x, z, 0.13, gait, bodyYaw);
    appendBox(values, [x, y + 1.00, z], [0.48, 0.76, 0.30], bodyYaw, shirt);
    const [headX, headZ] = rotateLocalOffset(x, z, 0, -0.035, bodyYaw);
    appendBox(values, [headX, y + 1.55, headZ], [0.38, 0.38, 0.38], headYaw, skin);
    const hairTop = rotateLocalOffset(headX, headZ, 0, 0.012, headYaw);
    appendBox(values, [hairTop[0], y + 1.755, hairTop[1]], [0.40, 0.115, 0.40], headYaw, [0.035, 0.032, 0.035]);
    const fringe = rotateLocalOffset(headX, headZ, 0, -0.155, headYaw);
    appendBox(values, [fringe[0], y + 1.675, fringe[1]], [0.37, 0.075, 0.105], headYaw, [0.035, 0.032, 0.035]);
    const beardFront = rotateLocalOffset(headX, headZ, 0, -0.202, headYaw);
    appendBox(values, [beardFront[0], y + 1.445, beardFront[1]], [0.245, 0.105, 0.045], headYaw, [0.23, 0.12, 0.065]);
    const beardChin = rotateLocalOffset(headX, headZ, 0, -0.07, headYaw);
    appendBox(values, [beardChin[0], y + 1.375, beardChin[1]], [0.18, 0.055, 0.08], headYaw, [0.23, 0.12, 0.065]);
    appendBox(values, [leftArmX, y + 1.00, leftArmZ], [0.17, 0.60, 0.19], bodyYaw, shirt, null, gait * 0.55);
    appendBox(values, [rightArmX, y + 1.00, rightArmZ], [0.17, 0.60, 0.19], bodyYaw, shirt, null, -gait * 0.55);
    appendBox(values, [leftLegX, y + 0.30, leftLegZ], [0.19, 0.58, 0.21], bodyYaw, pants, null, -gait * 0.35);
    appendBox(values, [rightLegX, y + 0.30, rightLegZ], [0.19, 0.58, 0.21], bodyYaw, pants, null, gait * 0.35);
    const leftBoot = rotateLocalOffset(x, z, -0.13, 0.08, bodyYaw);
    const rightBoot = rotateLocalOffset(x, z, 0.13, 0.08, bodyYaw);
    appendBox(values, [leftBoot[0], y + 0.035, leftBoot[1]], [0.205, 0.12, 0.255], bodyYaw, [0.19, 0.20, 0.22]);
    appendBox(values, [rightBoot[0], y + 0.035, rightBoot[1]], [0.205, 0.12, 0.255], bodyYaw, [0.19, 0.20, 0.22]);
    if (player.heldItem > 0 && (player.heldCount || 0) > 0) {
      const [heldX, heldZ] = rotateLocalOffset(x, z, 0.30, -0.43, bodyYaw);
      const held: [number, number, number] = [heldX, y + 1.06, heldZ];
      if (player.heldItem <= 170) appendBox(values, held, [0.22, 0.22, 0.22], bodyYaw, [1, 1, 1], player.heldItem);
      else appendBox(values, held, [0.10, 0.43, 0.10], bodyYaw, [0.70, 0.72, 0.76]);
    }
    return new Float32Array(values);
  }

  function uploadLocalPlayerGeometry(entities: VoxolithEntitySnapshot, currentFrame: VoxolithCameraFrame): void {
    if (!gpu) return;
    const data = buildLocalPlayerVertices(entities, currentFrame);
    gpu.localPlayerVertexCount = data.length / 9;
    if (!data.length) return;
    const bytes = data.byteLength;
    if (!gpu.localPlayerBuffer || gpu.localPlayerBufferCapacity < bytes) {
      const old = gpu.localPlayerBuffer;
      let capacity = Math.max(4096, gpu.localPlayerBufferCapacity || 0);
      while (capacity < bytes) capacity *= 2;
      gpu.localPlayerBuffer = gpu.device.createBuffer({ size: capacity, usage: 0x20 | 0x08 }); // VERTEX | COPY_DST
      gpu.localPlayerBufferCapacity = capacity;
      old?.destroy?.();
    }
    gpu.device.queue.writeBuffer(gpu.localPlayerBuffer, 0, data);
  }

  function buildShadowVertices(entities: VoxolithEntitySnapshot, currentFrame: VoxolithCameraFrame): Float32Array {
    const values: number[] = [];
    if (currentFrame.shadowsEnabled === false) return new Float32Array(values);
    const cam = currentFrame.cameraPosition;
    for (const sourcePlayer of entities.players || []) {
      const player = sourcePlayer.isLocal && currentFrame.localPlayerPosition
        ? {
            ...sourcePlayer,
            x: currentFrame.localPlayerPosition[0],
            y: currentFrame.localPlayerPosition[1],
            z: currentFrame.localPlayerPosition[2],
            yaw: Number.isFinite(currentFrame.localPlayerBodyYaw) ? currentFrame.localPlayerBodyYaw! : sourcePlayer.yaw,
          }
        : sourcePlayer;
      if (player.dead) continue;
      const dx = player.x - cam[0], dz = player.z - cam[2];
      if (dx * dx + dz * dz > 58 * 58) continue;
      const groundY = findShadowGroundY(player.x, player.y, player.z);
      const heightFade = Math.max(0.28, 1 - Math.max(0, player.y - groundY) * 0.28);
      const strength = (0.52 + (currentFrame.daylight || 0) * 0.13) * (currentFrame.storm ? 0.90 : 1.0) * heightFade;
      appendSoftShadowQuad(values, player.x, groundY, player.z, 0.46, 0.34, strength);
    }
    for (const animal of entities.animals || []) {
      const dx = animal.x - cam[0], dy = animal.y - cam[1], dz = animal.z - cam[2];
      if (dx * dx + dy * dy + dz * dz > 48 * 48) continue;
      const small = animal.kind === 'chicken' || animal.kind === 'rabbit' || animal.kind === 'frog';
      const groundY = findShadowGroundY(animal.x, animal.y, animal.z);
      const heightFade = Math.max(0.28, 1 - Math.max(0, animal.y - groundY) * 0.28);
      const strength = (0.46 + (currentFrame.daylight || 0) * 0.12) * (currentFrame.storm ? 0.88 : 1.0) * heightFade;
      appendSoftShadowQuad(values, animal.x, groundY, animal.z,
        small ? 0.29 : 0.40, small ? 0.23 : 0.31, strength);
    }
    return new Float32Array(values);
  }

  function buildHandVertices(entities: VoxolithEntitySnapshot, currentFrame: VoxolithCameraFrame): Float32Array {
    const values: number[] = [];
    if (currentFrame.thirdPerson) return new Float32Array(values);
    for (const player of entities.players || []) {
      if (!player.isLocal || player.dead) continue;
      const hurt = (player.hurtTicks || 0) > 0;

        // Articulated first-person sleeve, cuff, palm, thumb and fingers follow camera pitch/yaw
        // exactly. This was previously a single world-up box, which looked detached in Voxolith.
        const swing = Math.max(0, Math.min(1, currentFrame.handSwing || 0));
        const swingEase = swing * swing * (3 - 2 * swing);
        const pull = swingEase * 0.19;
        const handLift = Math.sin(swingEase * Math.PI) * 0.075;
        const handSkin: [number, number, number] = (currentFrame.handHurt || hurt) ? [1.0, 0.25, 0.21] : [0.72, 0.48, 0.33];
        const sleeve: [number, number, number] = (currentFrame.handHurt || hurt) ? [0.82, 0.20, 0.18] : [0.055, 0.055, 0.065];
        const cuff: [number, number, number] = (currentFrame.handHurt || hurt) ? [0.48, 0.12, 0.12] : [0.025, 0.026, 0.03];
        const hasHeldItem = player.heldItem > 0 && (player.heldCount || 0) > 0;
        if (!hasHeldItem) {
          appendViewBox(values, currentFrame, [0.405 - swingEase * 0.045, -0.385 - pull * 0.55 + handLift, 0.76 - pull * 0.55], [0.285, 0.38, 0.27], sleeve);
          appendViewBox(values, currentFrame, [0.405 - swingEase * 0.045, -0.575 - pull * 0.62 + handLift, 0.82 - pull * 0.55], [0.292, 0.085, 0.282], cuff);
          appendViewBox(values, currentFrame, [0.405 - swingEase * 0.045, -0.553 - pull * 0.62 + handLift, 0.824 - pull * 0.55], [0.270, 0.018, 0.258], (currentFrame.handHurt || hurt) ? [0.95, 0.26, 0.22] : [0.13, 0.13, 0.14]);
          appendViewBox(values, currentFrame, [0.405 - swingEase * 0.045, -0.665 - pull * 0.72 + handLift, 0.91 - pull * 0.68], [0.215, 0.17, 0.19], handSkin);
          // Knuckle ridge and a clearer thumb pad give the blocky hand more shape without costly meshes.
          appendViewBox(values, currentFrame, [0.405, -0.626 - pull * 0.72, 0.958 - pull * 0.68], [0.175, 0.050, 0.035], [handSkin[0] * 0.92, handSkin[1] * 0.92, handSkin[2] * 0.92]);
          appendViewBox(values, currentFrame, [0.287, -0.634 - pull * 0.70, 0.88 - pull * 0.65], [0.082, 0.135, 0.125], handSkin);
          for (let finger = 0; finger < 4; finger++) {
            const x = 0.326 + finger * 0.052;
            const y = -0.735 - (finger === 1 || finger === 2 ? 0.008 : 0) - pull * 0.72;
            const z = 0.925 - pull * 0.68;
            appendViewBox(values, currentFrame, [x, y, z], [0.046, 0.085, 0.115], handSkin);
            appendViewBox(values, currentFrame, [x, y - 0.006, z + 0.034], [0.034, 0.026, 0.018], [Math.min(1, handSkin[0] + 0.12), Math.min(1, handSkin[1] + 0.10), Math.min(1, handSkin[2] + 0.08)]);
          }
        }
        if (player.heldItem > 0 && (player.heldCount || 0) > 0) {
          if (player.heldItem <= 11 || [18, 21, 32, 40, 41, 42, 45, 47, 50, 51, 56, 57, 58, 59, 60, 61, 62, 68, 69, 70, 71, 75, 76, 77, 81, 83, 84, 85, 89, 90, 91, 92, 93, 94, 95, 96, 100, 101, 102, 103, 104, 105, 110, 111, 144, 145, 146, 147, 148, 149, 150, 151, 152, 153, 154, 155, 156, 159, 162, 163, 164, 165, 166, 167, 168, 169, 170].includes(player.heldItem)) {
            // Blocks sit slightly above the palm, tilted toward the camera, and follow the swing arc.
            appendViewBox(values, currentFrame,
              [0.355 - swingEase * 0.075, -0.455 - pull * 0.45 + handLift, 0.84 - pull * 0.8],
              [0.205, 0.205, 0.205], [1, 1, 1], player.heldItem, -0.18 - swingEase * 0.20);
          } else if (player.heldItem === 172) {
            appendViewBox(values, currentFrame, [0.355, -0.475 + handLift, 0.84 - pull * 0.6], [0.105, 0.075, 0.09], [0.68, 0.56, 0.35], null, -0.18 - swingEase * 0.20);
            appendViewBox(values, currentFrame, [0.395, -0.425 + handLift, 0.84 - pull * 0.6], [0.068, 0.072, 0.066], [0.79, 0.69, 0.48], null, -0.45 - swingEase * 0.20);
            appendViewBox(values, currentFrame, [0.423, -0.382 + handLift, 0.84 - pull * 0.6], [0.035, 0.055, 0.035], [0.91, 0.84, 0.68], null, -0.60 - swingEase * 0.20);
          } else if (player.heldItem === 173) {
            appendViewBox(values, currentFrame, [0.355, -0.475 + handLift, 0.84 - pull * 0.6], [0.19, 0.17, 0.16], [0.31, 0.66, 0.25], null, -0.05 - swingEase * 0.20);
            appendViewBox(values, currentFrame, [0.355, -0.422 + handLift, 0.92 - pull * 0.6], [0.12, 0.025, 0.025], [0.72, 0.94, 0.48], null, -0.05 - swingEase * 0.20);
            appendViewBox(values, currentFrame, [0.325, -0.455 + handLift, 0.922 - pull * 0.6], [0.018, 0.025, 0.018], [0.10, 0.17, 0.08]);
            appendViewBox(values, currentFrame, [0.385, -0.455 + handLift, 0.922 - pull * 0.6], [0.018, 0.025, 0.018], [0.10, 0.17, 0.08]);
          } else {
            // A readable stylised pickaxe silhouette for wooden, stone and iron tools.
            appendViewBox(values, currentFrame, [0.35 - swingEase * 0.10, -0.50 - pull * 0.50 + handLift, 0.89 - pull * 0.72], [0.055, 0.31, 0.055], [0.49, 0.30, 0.15], null, -0.10 - swingEase * 0.42);
            appendViewBox(values, currentFrame, [0.35 - swingEase * 0.10, -0.365 - pull * 0.50 + handLift, 0.90 - pull * 0.72], [0.19, 0.085, 0.075], player.heldItem === 14 ? [0.70, 0.46, 0.23] : [0.78, 0.82, 0.85], null, -0.10 - swingEase * 0.42);
            appendViewBox(values, currentFrame, [0.42 - swingEase * 0.10, -0.395 - pull * 0.50 + handLift, 0.90 - pull * 0.72], [0.07, 0.105, 0.075], player.heldItem === 14 ? [0.70, 0.46, 0.23] : [0.78, 0.82, 0.85], null, -0.10 - swingEase * 0.42);
          }
        }
    }
    return new Float32Array(values);
  }

  const MIN_SCENE_UPLOAD_INTERVAL_MS = 1000 / 30;
  let lastSceneGeometryUploadAt = -10000;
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
    gpu.sceneVertexCount = data.length / 9;
    lastSceneGeometryUploadAt = performance.now();
  }

  function uploadShadowGeometry(entities: VoxolithEntitySnapshot, currentFrame: VoxolithCameraFrame): void {
    if (!gpu) return;
    const shadowData = buildShadowVertices(entities, currentFrame);
    const shadowBytes = Math.max(4, shadowData.byteLength);
    if (!gpu.shadowBuffer || gpu.shadowBufferCapacity < shadowBytes) {
      const old = gpu.shadowBuffer;
      let capacity = Math.max(4096, gpu.shadowBufferCapacity || 0);
      while (capacity < shadowBytes) capacity *= 2;
      gpu.shadowBuffer = gpu.device.createBuffer({ size: capacity, usage: 0x20 | 0x08 }); // VERTEX | COPY_DST
      gpu.shadowBufferCapacity = capacity;
      old?.destroy?.();
    }
    if (shadowData.length) gpu.device.queue.writeBuffer(gpu.shadowBuffer, 0, shadowData);
    gpu.shadowVertexCount = shadowData.length / 9;
  }

  function uploadHandGeometry(entities: VoxolithEntitySnapshot, currentFrame: VoxolithCameraFrame): void {
    if (!gpu) return;
    const handData = buildHandVertices(entities, currentFrame);
    const handBytes = Math.max(4, handData.byteLength);
    if (!gpu.handBuffer || gpu.handBufferCapacity < handBytes) {
      const old = gpu.handBuffer;
      let capacity = Math.max(4096, gpu.handBufferCapacity || 0);
      while (capacity < handBytes) capacity *= 2;
      gpu.handBuffer = gpu.device.createBuffer({ size: capacity, usage: 0x20 | 0x08 }); // VERTEX | COPY_DST
      gpu.handBufferCapacity = capacity;
      old?.destroy?.();
    }
    if (handData.length) gpu.device.queue.writeBuffer(gpu.handBuffer, 0, handData);
    gpu.handVertexCount = handData.length / 9;
  }

  function tileForBlock(id: number, faceIndex: number): number {
    // Only the explicit water IDs are fluid; atlas cells 33-35 are reserved for
    // grass side, grass top, and log-end textures and are not block IDs.
    if (isWaterBlockId(id)) return 116;
    if (id === 1) return faceIndex === 2 ? 34 : faceIndex === 3 ? 2 : 33;
    if (id === 162) return 5;
    if (id === 4 && (faceIndex === 2 || faceIndex === 3)) return 35;
    return Math.max(0, Math.min(170, id));
  }

  function atlasUvForFace(tileId: number, point: readonly number[], faceIndex: number): [number, number] {
    const columns = 8, rows = 25, tileSize = 64, inset = 1;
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

  function isCameraSubmerged(): boolean {
    if (!frame || !snapshot) return false;
    const [x, y, z] = frame.cameraPosition;
    if (![x, y, z].every(Number.isFinite)) return false;
    return isWaterBlockId(getWorldBlock(Math.floor(x), Math.floor(y), Math.floor(z)));
  }

  function paletteColor(type: number): [number, number, number] {
    const palette = snapshot?.paletteRGBA;
    const offset = Math.max(0, Math.min(255, type)) * 4;
    if (palette && palette[offset + 3] > 0) return [palette[offset], palette[offset + 1], palette[offset + 2]];
    // Deterministic fallback tint keeps new/unknown block IDs visibly distinct.
    const h = Math.imul(type + 17, 2654435761) >>> 0;
    return [0.24 + ((h & 255) / 255) * 0.42, 0.24 + (((h >>> 8) & 255) / 255) * 0.42, 0.24 + (((h >>> 16) & 255) / 255) * 0.42];
  }

  function appendSolidPlantBladeGpu(values: number[], points: readonly (readonly [number, number, number])[], tileId: number, tint: readonly [number, number, number]): void {
    // Opaque atlas-backed blade: the tile is fully opaque, so the silhouette comes from geometry,
    // not transparent pixels across a whole square sprite.
    const columns = 8, rows = 25, tileSize = 64, inset = 1;
    const col = tileId % columns, row = Math.floor(tileId / columns);
    const u0 = (col * tileSize + inset) / (columns * tileSize);
    const u1 = ((col + 1) * tileSize - inset) / (columns * tileSize);
    const v0 = (row * tileSize + inset) / (rows * tileSize);
    const v1 = ((row + 1) * tileSize - inset) / (rows * tileSize);
    const uvByCorner: readonly (readonly [number, number])[] = [[u0, v1], [u1, v1], [u1, v0], [u0, v0]];
    const front = [0, 1, 2, 0, 2, 3], back = [0, 2, 1, 0, 3, 2];
    for (const order of [front, back]) for (const index of order) pushVertex(values, points[index], uvByCorner[index], tint);
  }

  function appendVoxelGrassGpu(values: number[], x: number, y: number, z: number, height: number, variety: number): void {
    const greenA: [number, number, number] = [0.72, 0.94, 0.50];
    const greenB: [number, number, number] = [0.54, 0.82, 0.38];
    const blades: Array<{ points: readonly (readonly [number, number, number])[]; tint: [number, number, number] }> = [
      { points: [[x+0.32,y+0.02,z+0.34],[x+0.43,y+0.02,z+0.37],[x+0.56,y+height*0.78,z+0.52],[x+0.49,y+height*0.45,z+0.47]], tint: greenA },
      { points: [[x+0.60,y+0.02,z+0.35],[x+0.70,y+0.02,z+0.39],[x+0.48,y+height*0.66,z+0.55],[x+0.57,y+height*0.35,z+0.50]], tint: greenB },
      { points: [[x+0.43,y+0.02,z+0.59],[x+0.54,y+0.02,z+0.62],[x+0.39,y+height,z+0.45],[x+0.46,y+height*0.50,z+0.54]], tint: variety % 2 ? greenB : greenA },
    ];
    for (const blade of blades) appendSolidPlantBladeGpu(values, blade.points, 34, blade.tint);
  }

  function appendFlowerPlantGpu(values: number[], x: number, y: number, z: number, id: number, height: number): void {
    const stemTop = id === 165 ? height * 0.60 : height * 0.78;
    appendBox(values, [x+0.5,y+stemTop*0.52,z+0.5], [0.055,stemTop,0.055], 0, [0.64,0.87,0.47], 34);
    appendSolidPlantBladeGpu(values, [[x+0.36,y+height*0.34,z+0.47],[x+0.48,y+height*0.37,z+0.49],[x+0.53,y+height*0.49,z+0.50],[x+0.43,y+height*0.42,z+0.47]], 5, [0.70,0.92,0.49]);
    appendSolidPlantBladeGpu(values, [[x+0.52,y+height*0.45,z+0.50],[x+0.64,y+height*0.48,z+0.53],[x+0.59,y+height*0.59,z+0.54],[x+0.51,y+height*0.53,z+0.51]], 5, [0.61,0.88,0.42]);
    if (id === 165) {
      appendBox(values,[x+0.5,y+height*0.71,z+0.5],[0.36,0.16,0.34],0,[0.38,0.88,0.77],21);
      appendBox(values,[x+0.43,y+height*0.76,z+0.44],[0.045,0.035,0.045],0,[0.93,1.0,0.95],21);
      appendBox(values,[x+0.57,y+height*0.73,z+0.55],[0.04,0.035,0.04],0,[0.93,1.0,0.95],21);
      return;
    }
    const petal: [number,number,number] = id === 19 ? [1.0,0.84,0.20] : id === 20 ? [0.96,0.28,0.31] : id === 81 ? [0.48,0.65,1.0] : id === 163 ? [0.98,0.95,0.86] : [0.76,0.51,0.98];
    const cy = y + height*0.79;
    appendSolidPlantBladeGpu(values, [[x+0.36,cy-0.045,z+0.5],[x+0.50,cy-0.065,z+0.40],[x+0.64,cy+0.015,z+0.5],[x+0.50,cy+0.065,z+0.60]], 21, petal);
    appendSolidPlantBladeGpu(values, [[x+0.50,cy-0.045,z+0.36],[x+0.60,cy-0.065,z+0.5],[x+0.50,cy+0.015,z+0.64],[x+0.40,cy+0.065,z+0.5]], 21, petal);
    appendBox(values,[x+0.5,cy,z+0.5],[0.075,0.075,0.075],0,id === 163 ? [0.95,0.75,0.18] : [1.0,0.86,0.30],6);
  }

  function voxelAmbientShade(blockX: number, blockY: number, blockZ: number, faceIndex: number): number {
    // Multi-scale voxel AO darkens seams and the underside of overhangs, making individual
    // blocks read as solid volumes even in the lightweight WebGPU path. Only chunk-mesh builds
    // pay for these samples; the per-frame renderer remains unchanged.
    const normal = FACE_DATA[faceIndex].d;
    const base: [number, number, number] = [blockX + normal[0], blockY + normal[1], blockZ + normal[2]];
    const tangentAxes = [0, 1, 2].filter((axis) => normal[axis] === 0);
    if (tangentAxes.length !== 2) return 1;
    let blocked = 0;
    let blockedCorners = 0;
    const blocksLight = (id: number): boolean => id > 0 && !isWaterBlockId(id) && !isNonCubeVisualBlock(id);
    for (const axis of tangentAxes) {
      for (const sign of [-1, 1]) {
        const sample = [base[0], base[1], base[2]];
        sample[axis] += sign;
        if (blocksLight(getWorldBlock(sample[0], sample[1], sample[2]))) blocked++;
      }
    }
    const [axisA, axisB] = tangentAxes;
    for (const signA of [-1, 1]) for (const signB of [-1, 1]) {
      const sample = [base[0], base[1], base[2]];
      sample[axisA] += signA;
      sample[axisB] += signB;
      if (blocksLight(getWorldBlock(sample[0], sample[1], sample[2]))) blockedCorners++;
    }
    if (blocked >= 3 || blockedCorners >= 4) return 0.56;
    if (blocked >= 2 && blockedCorners >= 2) return 0.62;
    if (blocked >= 2 || blockedCorners >= 3) return 0.70;
    if (blocked >= 1 && blockedCorners >= 2) return 0.77;
    if (blocked >= 1 || blockedCorners >= 2) return 0.86;
    if (blockedCorners === 1) return 0.93;
    return 1;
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
          const isEmissive = id === 45 || id === 77 || id === 151 || id === 159;
          const materialFlags = currentIsWater ? 2 : isLava ? 3 : isEmissive ? 1 : 4;
          const tint: [number, number, number] = currentIsWater ? [0.53, 0.78, 1.0] : isLava ? [1.0, 0.64, 0.36] : [1, 1, 1];
          if (id === 96) {
            // Bamboo remains a narrow plant in the WebGPU scene, not a solid cube.
            appendBox(values, [startX + x + 0.5, y + 0.5, startZ + z + 0.5], [0.13, 0.97, 0.13], 0, [0.82, 0.98, 0.66], 96);
            appendBox(values, [startX + x + 0.5, y + 0.215, startZ + z + 0.5], [0.17, 0.035, 0.17], 0, [0.42, 0.65, 0.34], 96);
            continue;
          }
          if (id === 29 || id === 30 || id === 85) {
            const grassHeight = id === 29 ? 0.54 : id === 30 ? 0.90 : 0.76;
            appendVoxelGrassGpu(values, startX + x, y, startZ + z, grassHeight, id);
            continue;
          }
          if (id === 19 || id === 20 || id === 81 || id === 163 || id === 164 || id === 165) {
            const flowerHeight = id === 165 ? 0.62 : id === 164 ? 0.87 : id === 163 ? 0.82 : 0.78;
            appendFlowerPlantGpu(values, startX + x, y, startZ + z, id, flowerHeight);
            continue;
          }
          if (id === 83 || id === 84) {
            // Mushrooms use a stem and flattened cap, not the full cube atlas tile.
            appendBox(values, [startX + x + 0.5, y + 0.19, startZ + z + 0.5], [0.15, 0.34, 0.15], 0, [0.91,0.84,0.68], 112);
            appendBox(values, [startX + x + 0.5, y + 0.42, startZ + z + 0.5], [0.53,0.20,0.53], 0, id === 83 ? [0.60,0.36,0.20] : id === 84 ? [0.86,0.22,0.22] : [0.23,0.78,0.68], id === 83 ? 113 : 114);
            continue;
          }
          if (id === 45) {
            appendBox(values, [startX+x+0.5,y+0.36,startZ+z+0.5], [0.13,0.60,0.13],0,[0.48,0.31,0.18],4);
            appendBox(values, [startX+x+0.5,y+0.73,startZ+z+0.5], [0.22,0.24,0.22],0,[1.0,0.69,0.24],21);
            continue;
          }
          if (id === 156) {
            // Open copper lattice: several slim rails retain real empty gaps in the silhouette.
            const copper: [number,number,number] = [0.68,0.45,0.31];
            for (const px of [0.08,0.34,0.60,0.86]) appendBox(values,[startX+x+px,y+0.5,startZ+z+0.5],[0.055,0.96,0.96],0,copper,156);
            for (const py of [0.08,0.34,0.60,0.86]) appendBox(values,[startX+x+0.5,y+py,startZ+z+0.5],[0.96,0.055,0.96],0,copper,156);
            continue;
          }
          if (id === 149) {
            appendBox(values,[startX+x+0.5,y+0.20,startZ+z+0.5],[0.32,0.40,0.32],0,[0.65,0.45,0.32],149);
            appendBox(values,[startX+x+0.5,y+0.53,startZ+z+0.5],[0.21,0.34,0.21],0,[0.68,0.48,0.34],149);
            appendBox(values,[startX+x+0.5,y+0.79,startZ+z+0.5],[0.09,0.23,0.09],0,[0.73,0.52,0.37],149);
            continue;
          }
          if (id === 159) {
            appendBox(values,[startX+x+0.5,y+0.16,startZ+z+0.5],[0.52,0.28,0.52],0,[0.45,0.30,0.68],159);
            appendBox(values,[startX+x+0.42,y+0.53,startZ+z+0.44],[0.13,0.56,0.13],0,[0.78,0.59,1.0],159);
            appendBox(values,[startX+x+0.61,y+0.44,startZ+z+0.56],[0.12,0.40,0.12],0,[0.60,0.44,0.88],159);
            continue;
          }
          if (id === 151) {
            if (((x+y+z)&1) === 0) appendBox(values,[startX+x+0.5,y+0.48,startZ+z+0.96],[0.82,0.68,0.04],0,[0.30,0.88,0.65],5);
            else appendBox(values,[startX+x+0.04,y+0.48,startZ+z+0.5],[0.04,0.68,0.82],0,[0.30,0.88,0.65],5);
            continue;
          }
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
              // Keep exposed sides beside water AND non-cubic props (grass, flowers, bamboo,
              // torches, mushrooms, lichen and open lattice). Those props do not fill their
              // whole voxel cell, so culling the neighbouring face made solid blocks vanish
              // behind the plants and let the far side of the world show through.
              faceVisible = neighbour === 0 || neighbourIsWater || isNonCubeVisualBlock(neighbour);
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
            const faceMaterialFlags = currentIsWater && faceIndex !== 2 && faceIndex !== 3 ? 2.25 : materialFlags;
            const ambientShade = currentIsWater ? 1 : voxelAmbientShade(startX + x, y, startZ + z, faceIndex);
            for (const corner of TRIANGLE_CORNERS) {
              const point = worldPoints[corner];
              const uv = atlasUvForFace(tile, face.p[corner], faceIndex);
              const shade = face.shade * ambientShade;
              pushVertex(values, point, uv, [tint[0] * shade, tint[1] * shade, tint[2] * shade], faceMaterialFlags);
            }
          }
        }
      }
    }
    return new Float32Array(values);
  }

  function buildTopSurfaceRecovery(chunk: ChunkRecord): Float32Array {
    // Safety path for a non-empty chunk whose regular face culling produced no faces (for
    // example an enclosed fluid column or a transient neighbour-cache mismatch). It renders
    // the highest non-air voxel in each x/z column until the full mesh is available.
    const size = snapshot?.chunkSize || 8;
    const height = snapshot?.worldHeight || 96;
    const startX = chunk.cx * size, startZ = chunk.cz * size;
    const values: number[] = [];
    const topFace = FACE_DATA[2];
    for (let z = 0; z < size; z++) for (let x = 0; x < size; x++) {
      for (let y = height - 1; y >= 0; y--) {
        const id = chunk.blocks[(y * size + z) * size + x] || 0;
        if (id === 0) continue;
        const fill = waterFillForId(id);
        const points = topFace.p.map((point) => [startX + x + point[0], y + (isWaterBlockId(id) ? fill : point[1]), startZ + z + point[2]] as const);
        const tint: [number, number, number] = isWaterBlockId(id) ? [0.53, 0.78, 1.0] : [1, 1, 1];
        const tile = tileForBlock(id, 2);
        const topMaterialFlags = isWaterBlockId(id) ? 2 : id === 88 || id === 89 ? 3 : [45, 77, 151, 159].includes(id) ? 1 : 4;
        for (const corner of TRIANGLE_CORNERS) pushVertex(values, points[corner], atlasUvForFace(tile, topFace.p[corner], 2), tint, topMaterialFlags);
        break;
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
    let vertices = buildChunkVertices(source);
    if (vertices.length === 0 && source.blocks.some((block) => block !== 0)) {
      vertices = buildTopSurfaceRecovery(source);
      if (vertices.length > 0) initMessage = `Using temporary top-surface recovery for camera chunk ${key}; full voxel mesh rebuild continues.`;
    }
    old?.vertexBuffer?.destroy?.();
    let vertexBuffer: any | null = null;
    if (vertices.length > 0) {
      vertexBuffer = gpu.device.createBuffer({ size: Math.max(4, Math.ceil(vertices.byteLength / 4) * 4), usage: 0x20 | 0x08 }); // VERTEX | COPY_DST
      gpu.device.queue.writeBuffer(vertexBuffer, 0, vertices);
    }
    gpuChunks.set(key, { source, vertexBuffer, vertexCount: vertices.length / 9, min: [source.cx * (snapshot.chunkSize), 0, source.cz * snapshot.chunkSize], max: [(source.cx + 1) * snapshot.chunkSize, snapshot.worldHeight, (source.cz + 1) * snapshot.chunkSize] });
    updateCanvasVisibility();
  }

  function buildBootstrapChunk(): boolean {
    if (!gpu || !snapshot || !enabled || !chunkMap.size) return false;
    const nearest = [...chunkMap.entries()]
      .map(([key, source]) => ({ key, distanceSq: chunkBuildDistanceSq(key), source }))
      .sort((a, b) => a.distanceSq - b.distanceSq)
      .slice(0, 5);
    const emptyCandidates: string[] = [];
    for (const candidate of nearest) {
      try {
        buildOneChunk(candidate.key);
      } catch (error) {
        initMessage = `Camera-near chunk mesh failed (${candidate.key}): ${error instanceof Error ? error.message : String(error)}.`;
        continue;
      }
      const built = gpuChunks.get(candidate.key);
      if (built?.vertexBuffer && built.vertexCount > 0) {
        initMessage = `Camera-near voxel chunk ${candidate.key} built (${built.vertexCount.toLocaleString()} vertices); finishing surrounding chunks.`;
        return true;
      }
      const rawBlocks = candidate.source.blocks;
      let nonAir = 0;
      // Count only until the first non-air block; this is diagnostic-only and bounded.
      for (let i = 0; i < Math.min(rawBlocks.length, 4096); i++) if (rawBlocks[i] !== 0) { nonAir = 1; break; }
      emptyCandidates.push(`${candidate.key}:${rawBlocks.length}B/${nonAir ? 'solid' : 'air-sample'}`);
    }
    initMessage = `Camera-near chunk meshes were empty (${emptyCandidates.join(', ')}); checking voxel layout and snapshots.`;
    return false;
  }

  function scheduleBuildPump(): void {
    if (pumpScheduled || !enabled || !ready || !dirtyQueue.length) return;
    pumpScheduled = true;
    const process = (deadline?: { timeRemaining: () => number }): void => {
      pumpScheduled = false;
      // Every batch starts with the chunks closest to the actual camera. A distant ring must
      // never keep the renderer from presenting the already-generated chunk under the player.
      dirtyQueue.sort((a, b) => chunkBuildDistanceSq(a) - chunkBuildDistanceSq(b));
      let built = 0;
      // Keep each idle task bounded; a snapshot can contain many chunks around the player.
      const batchLimit = primaryLatched ? 3 : 1;
      while (dirtyQueue.length && built < batchLimit && (built === 0 || !deadline || deadline.timeRemaining() > 3)) {
        const key = dirtyQueue.shift()!; dirtySet.delete(key);
        if (!chunkMap.has(key)) continue;
        try { buildOneChunk(key); } catch (error) { failed = true; ready = false; primaryLatched = false; initMessage = `WebGPU chunk build failed: ${error instanceof Error ? error.message : String(error)}; Three.js/WebGL remains active.`; updateCanvasVisibility(); return; }
        built++;
      }
      if (dirtyQueue.length) scheduleBuildPump();
    };
    const idle = (window as Window & { requestIdleCallback?: (cb: (deadline: { timeRemaining: () => number }) => void, options?: { timeout: number }) => number }).requestIdleCallback;
    if (idle) idle(process, { timeout: 180 }); else window.setTimeout(() => process(), 0);
  }

  function intersectsFrustumBounds(cx: number, cz: number, planes: Float32Array, size: number, height: number): boolean {
    if (planes.length < 24) return true;
    const minX = cx * size, maxX = (cx + 1) * size;
    const minY = 0, maxY = height;
    const minZ = cz * size, maxZ = (cz + 1) * size;
    for (let i = 0; i < 6; i++) {
      const j = i * 4, nx = planes[j], ny = planes[j + 1], nz = planes[j + 2], d = planes[j + 3];
      const x = nx >= 0 ? maxX : minX;
      const y = ny >= 0 ? maxY : minY;
      const z = nz >= 0 ? maxZ : minZ;
      if (nx * x + ny * y + nz * z + d < -1.25) return false;
    }
    return true;
  }

  function hasPrimaryRenderableFrame(): boolean {
    // Promotion is gated once by real visible terrain in renderFrame. After that, the
    // renderer remains primary through sky-only views and steep camera pitches. If any
    // chunk changes, its previous buffer remains visible until the atomic replacement.
    return terrainEverValidated && !!frame && !!snapshot && atlasReadyForRendering && hasTerrainGeometry();
  }

  function renderFrame(): void {
    let validationScopeOpen = false;
    if (!gpu || !frame || !snapshot || !enabled || !pageVisible || failed || !atlasReadyForRendering) {
      // Do not invalidate already completed work on every temporarily unavailable frame. A real
      // fatal error/disable clears the latch in its owner; visibility itself already hides the
      // canvas when the tab or feature is explicitly disabled.
      if (!primaryLatched) {
        renderGeneration++;
        lastSubmittedFrame = 0; consecutiveValidFrames = 0;
        lastVisibleChunkDrawCount = 0; lastVisibleVertexCount = 0;
      }
      updateCanvasVisibility(); return;
    }
    // Validate the camera data before touching the WebGPU canvas. A malformed matrix or
    // an empty snapshot must leave Three.js/WebGL responsible for the visible terrain.
    if (frame.viewProjection.length < 16 || !frame.viewProjection.every(Number.isFinite) ||
        !frame.sky.every(Number.isFinite) || !Number.isFinite(frame.daylight)) {
      if (!primaryLatched) {
        renderGeneration++;
        lastSubmittedFrame = 0; consecutiveValidFrames = 0; lastVisibleChunkDrawCount = 0; lastVisibleVertexCount = 0;
      }
      initMessage = 'WebGPU is waiting for a valid camera frame; keeping the last validated renderer state.';
      updateCanvasVisibility(); return;
    }
    if (renderInFlight) {
      // The latest camera/entities are stored already. Let the in-flight submission finish and
      // render the newest snapshot on the next display tick rather than building an unbounded queue.
      updateCanvasVisibility();
      return;
    }
    const frameSubmitStartedAt = performance.now();
    const flightToken = ++renderFlightToken;
    renderInFlight = true;
    try {
      resizeCanvas();
      const { device, context, pipeline, uniformBuffer, bindGroup } = gpu;
      const postProcessingEnabled = frame.postProcessingEnabled !== false;
      if (appliedPostProcessingEnabled !== postProcessingEnabled) {
        device.queue.writeBuffer(gpu.postOptionsBuffer, 0, new Float32Array([postProcessingEnabled ? 1 : 0, 0, 0, 0]));
        appliedPostProcessingEnabled = postProcessingEnabled;
      }
      visibleChunksToDraw.length = 0;
      let visibleVertices = 0;
      let visibleSources = 0;
      let visibleChunkPending = false;
      let hasNearCameraTerrain = false;
      const size = snapshot?.chunkSize || 8;
      const height = snapshot?.worldHeight || 96;
      const cameraX = frame.cameraPosition[0], cameraZ = frame.cameraPosition[2];
      // A small safety ring prevents false-negative frustum tests from leaving WebGPU waiting
      // forever with an empty visible set. Chunk culling avoids per-frame temporary objects and
      // the duplicate projected-AABB pass; texture resolution and atlas sampling remain unchanged.
      const safetyRadiusSq = (size * 2.6) ** 2;
      const startupBootstrapOnly = !terrainEverValidated && !primaryLatched;
      const startupCandidateKeys = startupBootstrapOnly
        ? new Set([...chunkMap.entries()]
            .map(([key]) => ({ key, distanceSq: chunkBuildDistanceSq(key) }))
            .sort((a, b) => a.distanceSq - b.distanceSq)
            .slice(0, 1).map((entry) => entry.key))
        : null;
      for (const [key, source] of chunkMap) {
        const centerX = (source.cx + 0.5) * size, centerZ = (source.cz + 0.5) * size;
        const dx = centerX - cameraX, dz = centerZ - cameraZ;
        const nearCamera = dx * dx + dz * dz <= safetyRadiusSq;
        const inFrustum = intersectsFrustumBounds(source.cx, source.cz, frame.frustumPlanes, size, height);
        if (!inFrustum && !nearCamera) continue;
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
        if (startupCandidateKeys && !startupCandidateKeys.has(key)) continue;
        visibleChunksToDraw.push(built);
        visibleVertices += built.vertexCount;
        if (nearCamera) hasNearCameraTerrain = true;
      }
      let hasVisibleTerrain = visibleChunksToDraw.length > 0 && visibleVertices > 0;
      if (!hasNearCameraTerrain && chunkMap.size > 0) {
        // Culling fallback: select nearest current meshes even when other visible chunks are
        // still pending. Missing chunks are queued, but they must not block the first useful
        // camera-near mesh from being drawn and promoted.
        // Keep this a true near-camera fallback, not a 12-chunk-wide scan.
        const fallbackRadiusSq = (size * 3.5) ** 2;
        const nearestSources = [...chunkMap.entries()]
          .map(([key, source]) => {
            const dx = (source.cx + 0.5) * size - cameraX;
            const dz = (source.cz + 0.5) * size - cameraZ;
            return { key, source, distanceSq: dx * dx + dz * dz };
          })
          .sort((a, b) => a.distanceSq - b.distanceSq)
          .slice(0, 18);
        for (const candidate of nearestSources) {
          if (candidate.distanceSq > fallbackRadiusSq) break;
          const built = gpuChunks.get(candidate.key);
          const current = !!built && built.source.revision === candidate.source.revision &&
            built.source.editSignature === candidate.source.editSignature;
          if (!current || !built) {
            markDirty(candidate.key);
            visibleChunkPending = true;
            // A previous non-empty mesh is still better than an empty hole while edited terrain
            // is rebuilt. Its replacement is queued independently and will be swapped atomically.
            if (!built || !built.vertexBuffer || built.vertexCount <= 0) continue;
          }
          if (!built.vertexBuffer || built.vertexCount <= 0) continue;
          if (visibleChunksToDraw.some((entry) => entry === built)) continue;
          visibleChunksToDraw.push(built);
          visibleVertices += built.vertexCount;
          if (candidate.distanceSq <= safetyRadiusSq) hasNearCameraTerrain = true;
          if (visibleChunksToDraw.length >= 9) break;
        }
        hasVisibleTerrain = visibleChunksToDraw.length > 0 && visibleVertices > 0;
      }
      // A primary frame must have complete, current terrain for everything intersecting this
      // view. A partial set of chunks can look like a black/empty world while nearby meshes are
      // still compiling. Only a genuinely sky-facing camera may use a sky-only primary frame.
      const cameraForwardY = frame.cameraForward?.[1] ?? 0;
      const skyOnlyView = cameraForwardY >= 0.82;
      // Do not require every frustum-intersecting chunk to be rebuilt before starting Voxolith.
      // One current, non-empty mesh close to the camera is a safe bootstrap; remaining chunks
      // continue building behind it and are swapped in as they finish.
      const visibleTerrainReady = hasVisibleTerrain && hasNearCameraTerrain;
      const validatedSkyOnlyFrame = !hasVisibleTerrain && !visibleChunkPending && skyOnlyView && terrainEverValidated;
      if (!visibleTerrainReady && !validatedSkyOnlyFrame) {
        if (!primaryLatched) {
          renderGeneration++;
          lastSubmittedFrame = 0; consecutiveValidFrames = 0;
          lastVisibleChunkDrawCount = 0; lastVisibleVertexCount = 0;
        }
        initMessage = primaryLatched
          ? (visibleChunkPending ? 'WebGPU remains primary while nearby chunks rebuild; retaining the last completed scene.' : 'WebGPU remains primary; retaining the last completed scene for this camera view.')
          : (visibleChunkPending
            ? 'Building camera-near WebGPU chunks; Three.js/WebGL remains visible until terrain is complete.'
            : chunkMap.size === 0
              ? (lastSnapshotInputCount > 0 && lastSnapshotAcceptedInput === 0
                ? `World snapshots arrived, but all ${lastSnapshotRejectedInput} chunk array(s) were rejected (expected ${snapshot?.chunkSize || 8} × ${snapshot?.worldHeight || 96} × ${snapshot?.chunkSize || 8} voxel IDs). Three.js/WebGL remains visible.`
                : `Waiting for world chunk snapshots (received ${snapshotReceiveCount}; latest payload ${lastSnapshotInputCount} chunk(s)${lastSnapshotReceivedAt >= 0 ? `, ${Math.max(0, Math.round(performance.now() - lastSnapshotReceivedAt))} ms ago` : ''}). Three.js/WebGL remains visible.`)
              : 'No non-empty WebGPU terrain mesh near the camera yet; waiting for nearby chunk data while Three.js/WebGL remains visible.');
        if (visibleSources > 0 || visibleChunkPending || dirtyQueue.length > 0) scheduleBuildPump();
        updateCanvasVisibility(); return;
      }
      if (visibleChunkPending) scheduleBuildPump();
      if (!gpu.sceneColorTexture || !gpu.depthTexture || !gpu.handDepthTexture || !gpu.postBindGroup) {
        initMessage = 'WebGPU attachments are rebuilding; retaining the last validated renderer whenever possible.';
        if (!primaryLatched) { renderGeneration++; lastSubmittedFrame = 0; consecutiveValidFrames = 0; }
        updateCanvasVisibility(); return;
      }
      const uniformData = new Float32Array(76);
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
      // Never replace detailed atlas sampling with the low-device flat-color palette just
      // because internal resolution is adaptive. The flat palette is only a loading fallback
      // until the real atlas has uploaded; texture assets and texel detail remain unchanged.
      const detailedTextures = atlasUploaded && frame.texturesEnabled !== false;
      uniformData.set([detailedTextures ? 1 : 0, isCameraSubmerged() ? 1 : 0, frame.qualityTier ?? 1, frame.reflectionsEnabled === false ? 0 : 1], 72);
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
      // Soft, alpha-blended contact shadows sit on the terrain without writing over its depth.
      // The same depth buffer clips them naturally behind walls and other nearer voxel faces.
      if (gpu.shadowBuffer && gpu.shadowVertexCount > 0 && gpu.shadowBindGroup) {
        pass.setPipeline(gpu.shadowPipeline);
        pass.setBindGroup(0, gpu.shadowBindGroup);
        pass.setVertexBuffer(0, gpu.shadowBuffer);
        pass.draw(gpu.shadowVertexCount, 1, 0, 0);
        pass.setPipeline(pipeline);
        pass.setBindGroup(0, bindGroup);
      }
      // Dynamic scene stream contains voxel characters, wildlife, drops, falling sand,
      // impact/death particles and GPU rain. Every object shares the terrain depth buffer,
      // so entities are actually hidden behind the blocks rather than merely painted on top.
      if (gpu.sceneBuffer && gpu.sceneVertexCount > 0) {
        pass.setVertexBuffer(0, gpu.sceneBuffer);
        pass.draw(gpu.sceneVertexCount, 1, 0, 0);
      }
      // Keep the local third-person avatar out of the 30 Hz aggregate vertex stream. Its own
      // tiny buffer is rebuilt with the same interpolated coordinates/yaw as the camera every RAF.
      if (gpu.localPlayerBuffer && gpu.localPlayerVertexCount > 0) {
        pass.setPipeline(pipeline);
        pass.setBindGroup(0, bindGroup);
        pass.setVertexBuffer(0, gpu.localPlayerBuffer);
        pass.draw(gpu.localPlayerVertexCount, 1, 0, 0);
      }
      // Clouds share the exact WebGPU depth buffer with blocks, so solid voxels occlude them.
      if (gpu.cloudBuffer && gpu.cloudVertexCount > 0) {
        pass.setVertexBuffer(0, gpu.cloudBuffer);
        pass.draw(gpu.cloudVertexCount, 1, 0, 0);
      }
      pass.end();
      // Draw the first-person hand/tool after the world using its isolated depth buffer. This
      // keeps the hand visible over close blocks while preserving proper self-occlusion of fingers.
      if (gpu.handBuffer && gpu.handVertexCount > 0 && gpu.handDepthTexture && gpu.handBindGroup) {
        const handPass = command.beginRenderPass({
          colorAttachments: [{ view: gpu.sceneColorTexture.createView(), loadOp: 'load', storeOp: 'store' }],
          depthStencilAttachment: { view: gpu.handDepthTexture.createView(), depthClearValue: 1, depthLoadOp: 'clear', depthStoreOp: 'discard' },
        });
        handPass.setPipeline(gpu.handPipeline);
        handPass.setBindGroup(0, gpu.handBindGroup);
        handPass.setVertexBuffer(0, gpu.handBuffer);
        handPass.draw(gpu.handVertexCount, 1, 0, 0);
        handPass.end();
      }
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
      const validationWait = withStartupTimeout(Promise.resolve(validationResult), 6500, 'GPU validation scope');
      const queueWait = withStartupTimeout(Promise.resolve(device.queue.onSubmittedWorkDone()), 6500, 'GPU queue completion');
      void Promise.all([validationWait, queueWait]).then(([validationError]) => {
        if (validationError) throw new Error(`WebGPU frame validation failed: ${validationError.message || String(validationError)}`);
        if (generationAtSubmit !== renderGeneration || submissionId <= lastCompletedSubmissionId ||
            !enabled || !pageVisible || failed || !gpu || gpu.device !== device) return;
        lastCompletedSubmissionId = submissionId;
        const completionMs = performance.now() - frameSubmitStartedAt;
        // Do not promote an expensive renderer after only three technically valid frames.
        // Benchmark the first few camera-visible terrain frames before hiding WebGL. This is
        // deliberately conservative so weak GPUs/CPU-bound clients stay on the stable renderer.
        if (!primaryLatched && visibleTerrainAtSubmit) {
          prePromotionCompletionSamples++;
          // Do not make a permanent low-resolution decision from the first few frames:
          // shader compilation, atlas upload and initial buffer allocation skew startup timing.
          // Graphics settings are intentionally manual; queue timings never alter resolution.
          lastVisibleChunkDrawCount = visibleChunkCountAtSubmit;
          lastVisibleVertexCount = visibleVertexCountAtSubmit;
          terrainEverValidated = true;
          consecutiveValidFrames = Math.min(3, consecutiveValidFrames + 1);
          if (consecutiveValidFrames >= 3) primaryLatched = true;
        }
        // Previously validated sky-only frames keep the current renderer selection. They do not
        // reset promotion when the player looks up or briefly leaves the loaded terrain window.
        if (!terrainEverValidated && !primaryLatched) consecutiveValidFrames = 0;
        lastSubmittedFrame = performance.now();
        // Timing is observed only for renderer validation; it never changes graphics settings.
        initMessage = `WebGPU primary latched: ${visibleTerrainAtSubmit ? lastVisibleChunkDrawCount + ' visible chunks' : 'sky-only camera view'}, ${lastVisibleVertexCount.toLocaleString()} last-valid terrain vertices, ${sceneVertexCountAtSubmit.toLocaleString()} entity vertices; Voxolith-style atmosphere/materials + manual Settings controls active. Renderer selection is stable until explicit disable or fatal device/shader error.`;
        updateCanvasVisibility();
      }).catch((error) => {
        if (generationAtSubmit !== renderGeneration || !enabled || !gpu || gpu.device !== device) return;
        failed = true; ready = false; primaryLatched = false; renderGeneration++;
        lastSubmittedFrame = 0; consecutiveValidFrames = 0; lastVisibleChunkDrawCount = 0; lastVisibleVertexCount = 0;
        initMessage = `WebGPU queue completion failed; using Three.js/WebGL (${error instanceof Error ? error.message : String(error)}).`;
        updateCanvasVisibility();
      }).finally(() => {
        if (flightToken === renderFlightToken) renderInFlight = false;
      });
      // This hides WebGPU automatically if its most recent completed frame becomes stale while
      // a later submission stalls; the working Three.js canvas is then immediately exposed.
      updateCanvasVisibility();
    } catch (error) {
      if (validationScopeOpen && gpu) {
        try { void gpu.device.popErrorScope().catch(() => undefined); } catch { /* Best-effort release of a failed frame scope. */ }
      }
      if (flightToken === renderFlightToken) renderInFlight = false;
      renderGeneration++;
      failed = true; ready = false; primaryLatched = false; lastSubmittedFrame = 0; consecutiveValidFrames = 0; lastVisibleChunkDrawCount = 0; lastVisibleVertexCount = 0;
      initMessage = `WebGPU render failed; reverted to Three.js/WebGL (${error instanceof Error ? error.message : String(error)}).`;
      updateCanvasVisibility();
    }
  }

  const host: VoxolithHost & { setEnabled: (enabled: boolean) => void; setVisible: (visible: boolean) => void; setFrame: (frame: VoxolithCameraFrame) => void; setTextureAtlas: (source: CanvasImageSource) => void; setMiningTexture: (source: CanvasImageSource) => void; setClouds: (clouds: Float32Array) => void; setEntities: (entities: VoxolithEntitySnapshot) => void; isRendering: () => boolean; isPrimaryRenderer: () => boolean; getStatus: () => string; getSuggestedQualityTier: () => number | null } = {
    protocolVersion: 2,
    // Availability means the host can accept frame/snapshot data while initialization is
    // pending. Requiring `ready` here starved the renderer of initial chunks and camera frames
    // until its next poll; primary-renderer checks below still require a validated GPU frame.
    canRender: () => enabled && !failed && !!((navigator as Navigator & { gpu?: unknown }).gpu) && window.isSecureContext,
    wantsSnapshots: () => enabled && !failed,
    initialize: (config) => { if (config.protocolVersion !== 2) throw new Error(`Unsupported Voxolith bridge protocol ${config.protocolVersion}`); },
    consumeSnapshot: (next) => {
      if (!enabled || failed) return;
      snapshotReceiveCount++;
      lastSnapshotReceivedAt = performance.now();
      lastSnapshotInputCount = Array.isArray(next.chunks) ? next.chunks.length : 0;
      lastSnapshotAcceptedInput = 0;
      lastSnapshotRejectedInput = 0;
      if (snapshot && snapshot.seed !== next.seed) {
        // World replacement is authoritative: the previous world must not leak into the new one.
        for (const entry of gpuChunks.values()) entry.vertexBuffer?.destroy?.();
        gpuChunks.clear(); chunkMap.clear(); dirtyQueue.length = 0; dirtySet.clear();
        lastSubmittedFrame = 0; consecutiveValidFrames = 0; lastVisibleChunkDrawCount = 0; lastVisibleVertexCount = 0;
        primaryLatched = false; terrainEverValidated = false;
      }
      if (next.entities) currentEntities = next.entities;
      const incoming = new Map<string, ChunkRecord>();
      for (const chunk of Array.isArray(next.chunks) ? next.chunks : []) {
        const expected = next.chunkSize * next.worldHeight * next.chunkSize;
        if (!(chunk.blocks instanceof Uint8Array) || chunk.blocks.length !== expected) {
          lastSnapshotRejectedInput++;
          continue;
        }
        let containsVoxel = false;
        for (let i = 0; i < chunk.blocks.length; i++) {
          if (chunk.blocks[i] !== 0) { containsVoxel = true; break; }
        }
        // Generated chunks include bedrock, so all-air snapshots are uninitialised cache slots,
        // not valid terrain. Rejecting them avoids endless zero-vertex mesh retries.
        if (!containsVoxel) { lastSnapshotRejectedInput++; continue; }
        incoming.set(chunkKey(chunk.cx, chunk.cz), chunk);
        lastSnapshotAcceptedInput++;
      }
      const focusCx = Math.floor(next.focus.x / Math.max(1, next.chunkSize));
      const focusCz = Math.floor(next.focus.z / Math.max(1, next.chunkSize));
      const retainedRadius = 6; // Keep a small cache halo while partial/late chunk snapshots arrive.
      const changed: Array<[number, number]> = [];
      // Snapshots may be partial while the mesh worker warms the camera neighbourhood. Do not
      // interpret an omitted chunk as air: retain it until it leaves the bounded camera halo.
      // This prevents the receiver from continually deleting/rebuilding terrain as caches fill.
      for (const [key, previous] of chunkMap) {
        if (incoming.has(key)) continue;
        if (Math.max(Math.abs(previous.cx - focusCx), Math.abs(previous.cz - focusCz)) > retainedRadius) {
          chunkMap.delete(key); gpuChunks.get(key)?.vertexBuffer?.destroy?.(); gpuChunks.delete(key); changed.push([previous.cx, previous.cz]);
        }
      }
      for (const [key, chunk] of incoming) {
        const previous = chunkMap.get(key);
        if (!previous || previous.revision !== chunk.revision || previous.editSignature !== chunk.editSignature) {
          chunkMap.set(key, chunk); changed.push([chunk.cx, chunk.cz]);
        }
      }
      // Rendering and mesh builders rely on snapshot metadata; retain a coherent snapshot with
      // the merged, bounded chunk window rather than the transient partial incoming list.
      snapshot = { ...next, chunks: Array.from(chunkMap.values()) };
      if (lastSnapshotInputCount > 0 && lastSnapshotAcceptedInput === 0) {
        initMessage = `Received ${lastSnapshotInputCount} world chunk snapshot(s), but rejected all ${lastSnapshotRejectedInput}; expected ${next.chunkSize} × ${next.worldHeight} × ${next.chunkSize} voxel IDs per chunk.`;
      } else if (chunkMap.size === 0) {
        initMessage = `Received world snapshot ${snapshotReceiveCount}, but it contains no camera-near chunks yet. Waiting for the terrain prefetch queue; Three.js/WebGL remains visible.`;
      }
      // Faces at chunk borders depend on the neighbours. Remesh adjacent chunks whenever
      // a chunk arrives, disappears, or receives edits, preventing transient seams.
      for (const [cx, cz] of changed) markWithNeighbours(cx, cz);
      if (gpu && ready && !terrainEverValidated && !hasTerrainGeometry()) buildBootstrapChunk();
      if (gpu) scheduleBuildPump();
      updateCanvasVisibility();
    },
    setEnabled: (value) => {
      const wasEnabled = enabled;
      enabled = value;
      if (!value) {
        // Invalidate any requestAdapter/requestDevice/pipeline promise that may never settle in
        // an embedded browser. The fallback canvas remains live; a later retry gets a new token.
        initGeneration++;
        devicePromise = null;
        renderFlightToken++; renderInFlight = false;
        primaryLatched = false;
        renderGeneration++; lastSubmittedFrame = 0; consecutiveValidFrames = 0;
        lastVisibleChunkDrawCount = 0; lastVisibleVertexCount = 0;
        initMessage = 'WebGPU compatibility renderer is disabled; Three.js/WebGL remains active. Select Voxolith in Settings to test WebGPU manually.';
        updateCanvasVisibility();
        return;
      }
      if (!wasEnabled) {
        startupStartedAt = performance.now();
        renderFlightToken++; renderInFlight = false;
        prePromotionCompletionSamples = 0;
        initMessage = 'WebGPU compatibility renderer enabled; starting a fresh adapter and camera-chunk build.';
        // Always make Tentar WebGPU novamente a real restart, even if the previous attempt
        // was stuck (rather than formally failed) after adapter creation or during chunk building.
        try {
          const oldGpu = gpu;
          disposeGpuBuffers();
          oldGpu?.uniformBuffer?.destroy?.();
          oldGpu?.device?.destroy?.();
        } catch { /* Device reset is best effort; a new context setup reports any real error. */ }
        gpu = null; ready = false; failed = false; atlasUploaded = false; atlasReadyForRendering = false; lastAtlasRetryAt = 0; devicePromise = null;
        pumpScheduled = false;
        dirtyQueue.length = 0; dirtySet.clear();
        for (const [key, source] of chunkMap) markWithNeighbours(source.cx, source.cz);
      }
      primaryLatched = false;
      renderGeneration++; consecutiveValidFrames = 0; lastSubmittedFrame = 0;
      lastVisibleChunkDrawCount = 0; lastVisibleVertexCount = 0;
      void initGpu();
      scheduleBuildPump();
      updateCanvasVisibility();
    },
    setVisible: (value) => { pageVisible = value; updateCanvasVisibility(); },
    setFrame: (nextFrame) => {
      frame = nextFrame;
      if (enabled && ready && !atlasUploaded && atlasSource && performance.now() - lastAtlasRetryAt > 600) {
        lastAtlasRetryAt = performance.now();
        uploadTextureAtlas(atlasSource);
      }
      if (enabled && !ready && !failed) void initGpu();
      // A renderer that never validates camera-near terrain must not sit in a status loop forever.
      // Fall back after 22 seconds; the retry button now destroys stale state and restarts from zero.
      if (enabled && ready && !primaryLatched && startupStartedAt > 0 && performance.now() - startupStartedAt > 22000) {
        const nonEmptyMeshes = [...gpuChunks.values()].filter((entry) => !!entry.vertexBuffer && entry.vertexCount > 0).length;
        const renderWasInFlight = renderInFlight;
        const diagnostic = `snapshots=${snapshotReceiveCount}, latestPayload=${lastSnapshotInputCount}, accepted=${lastSnapshotAcceptedInput}, rejected=${lastSnapshotRejectedInput}, chunks=${chunkMap.size}, nonEmptyMeshes=${nonEmptyMeshes}, pendingBuilds=${dirtyQueue.length}, atlasUploaded=${atlasUploaded}, atlasFallbackReady=${atlasReadyForRendering}, frame=${!!frame}, renderWasInFlight=${renderWasInFlight}`;
        failed = true; ready = false; primaryLatched = false; renderGeneration++;
        renderFlightToken++; renderInFlight = false;
        initMessage = `WebGPU startup timed out before validating camera-near terrain (${diagnostic}); Three.js/WebGL restored. Press Tentar WebGPU novamente to restart.`;
        updateCanvasVisibility();
        return;
      }
      if (ready && enabled && !renderInFlight) {
        // The old code rebuilt arrays for every player, mob, held item, particle and hand
        // even while an earlier GPU submission was still running. renderFrame() would then
        // discard that frame, wasting CPU time and repeatedly writing buffers the GPU had not
        // finished reading. Keep the newest camera frame, but upload dynamic geometry only
        // for submissions we can actually issue.
        const now = performance.now();
        if (currentEntities) {
          if (now - lastSceneGeometryUploadAt >= MIN_SCENE_UPLOAD_INTERVAL_MS) {
            uploadSceneGeometry(currentEntities, nextFrame);
          }
          // Viewmodel vertices are camera-relative in world space, so update them at the same
          // cadence as the camera matrix; only the much larger world/entity stream stays at 30 Hz.
          uploadLocalPlayerGeometry(currentEntities, nextFrame);
          uploadShadowGeometry(currentEntities, nextFrame);
          uploadHandGeometry(currentEntities, nextFrame);
        }
        renderFrame();
      }
    },
    setTextureAtlas: (source) => { atlasSource = source; if (gpu) uploadTextureAtlas(source); },
    setMiningTexture: (source) => { miningTextureSource = source; if (gpu) uploadMiningTexture(source); },
    setClouds: (transforms) => { uploadCloudGeometry(transforms); },
    setEntities: (entities) => { currentEntities = entities; },
    isRendering: () => primaryLatched && enabled && pageVisible && ready && !failed && atlasReadyForRendering &&
      !!gpu?.sceneColorTexture && !!gpu?.depthTexture && !!gpu?.handDepthTexture && !!gpu?.postBindGroup,
    // The latch records that this host has already drawn several validated terrain frames.
    // Do not re-check ephemeral frame/snapshot references here: doing so can expose WebGL for a
    // single main-thread tick while retaining the last valid WebGPU image, which looks like a
    // Voxolith <-> Three.js flicker. Only real lifecycle/failure states can release the latch.
    isPrimaryRenderer: () => primaryLatched && enabled && pageVisible && ready && !failed && atlasReadyForRendering &&
      !!gpu?.sceneColorTexture && !!gpu?.depthTexture && !!gpu?.handDepthTexture && !!gpu?.postBindGroup,
    getStatus: () => {
      const text = initMessage;
      const nonEmptyMeshes = [...gpuChunks.values()].filter((entry) => !!entry.vertexBuffer && entry.vertexCount > 0).length;
      const diagnostics = `Diagnostics: snapshots=${snapshotReceiveCount}, latestPayload=${lastSnapshotInputCount}, accepted=${lastSnapshotAcceptedInput}, rejected=${lastSnapshotRejectedInput}, chunks=${chunkMap.size}, builtMeshes=${nonEmptyMeshes}, pending=${dirtyQueue.length}, atlasUploaded=${atlasUploaded}, atlasFallbackReady=${atlasReadyForRendering}, frame=${!!frame}, flight=${renderInFlight}.`;
      return text.includes('WebGPU primary latched:')
        ? `${text}\n${diagnostics}\nThe WebGPU compatibility scene has passed visible-chunk/frame checks. Three.js is a fatal-error/disabled fallback; the full upstream Voxolith renderer source is not bundled.`
        : `${text}\n${diagnostics}`;
    },
    getSuggestedQualityTier: () => null,
    dispose: () => {
      enabled = false; renderFlightToken++; renderInFlight = false; initGeneration++; playerDeathStartTick.clear(); updateCanvasVisibility();
      disposeGpuBuffers();
      if (gpu) { gpu.uniformBuffer.destroy?.(); gpu.device.destroy?.(); }
      gpu = null; ready = false; canvas.remove();
    },
  };
  return host;
}
