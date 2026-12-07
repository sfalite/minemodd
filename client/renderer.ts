/** Three.js renderer for the voxel world. PixiJS 3D is used by pixi-preview.ts for the selected-block preview. */
import * as THREE from 'three';

const WORLD_W = 64;
const WORLD_D = 64;
const WORLD_H = 32;
const CHUNK = 8;
const CHUNKS = WORLD_W / CHUNK;
const FOG_NEAR = 30;
const FOG_FAR = 62;

type PlayerView = { x: number; y: number; z: number; yaw: number; pitch: number; name: string; health: number };
type RenderState = { blocks: Uint8Array; players: Record<string, PlayerView>; chunkVersions: number[]; time: number };
type LookAngles = { yaw: number; pitch: number };
type ChunkCache = { mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshLambertMaterial> | null; version: number };
type Point = [number, number, number];
type Color = [number, number, number];

type Avatar = { root: THREE.Group; materials: THREE.Material[]; geometries: THREE.BufferGeometry[] };
type FirstPersonHand = { root: THREE.Group; materials: THREE.Material[]; geometries: THREE.BufferGeometry[] };

const BLOCK_COLORS: Record<number, Color> = {
  1: [0.38, 0.67, 0.26], // grass
  2: [0.43, 0.28, 0.16], // dirt
  3: [0.48, 0.51, 0.53], // stone
  4: [0.43, 0.27, 0.12], // log
  5: [0.16, 0.43, 0.23], // leaves
  6: [0.81, 0.72, 0.48], // sand
  7: [0.28, 0.30, 0.31], // coal ore
  8: [0.88, 0.93, 0.95], // snow
  9: [0.70, 0.49, 0.24], // planks
  10: [0.54, 0.32, 0.15], // crafting table
  11: [0.43, 0.46, 0.48], // stone bricks
  17: [0.13, 0.14, 0.15], // bedrock
};

const FACE_NORMALS: Point[] = [
  [1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1],
];
const FACE_LIGHT = [0.77, 0.74, 1.0, 0.49, 0.83, 0.69];
const TRIANGLE_ORDER = [0, 1, 2, 0, 2, 3];

function getBlock(blocks: Uint8Array, x: number, y: number, z: number): number {
  if (x < 0 || x >= WORLD_W || z < 0 || z >= WORLD_D || y < 0 || y >= WORLD_H) return 0;
  return blocks[(y * WORLD_D + z) * WORLD_W + x] || 0;
}

function shade(color: Color, factor: number): Color {
  return [color[0] * factor, color[1] * factor, color[2] * factor];
}

function facePoints(x: number, y: number, z: number, face: number): Point[] {
  const x0 = x, x1 = x + 1, y0 = y, y1 = y + 1, z0 = z, z1 = z + 1;
  if (face === 0) return [[x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1]];
  if (face === 1) return [[x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [x0, y0, z0]];
  if (face === 2) return [[x0, y1, z0], [x0, y1, z1], [x1, y1, z1], [x1, y1, z0]];
  if (face === 3) return [[x0, y0, z1], [x0, y0, z0], [x1, y0, z0], [x1, y0, z1]];
  if (face === 4) return [[x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [x0, y0, z1]];
  return [[x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [x1, y0, z0]];
}

function makeChunkGeometry(blocks: Uint8Array, chunkX: number, chunkZ: number): THREE.BufferGeometry {
  const positions: number[] = [];
  const colors: number[] = [];
  const normals: number[] = [];
  const startX = chunkX * CHUNK;
  const startZ = chunkZ * CHUNK;

  for (let y = 0; y < WORLD_H; y++) {
    for (let z = startZ; z < startZ + CHUNK; z++) {
      for (let x = startX; x < startX + CHUNK; x++) {
        const type = getBlock(blocks, x, y, z);
        if (type === 0) continue;
        const base = BLOCK_COLORS[type] || [0.5, 0.5, 0.5];
        const neighbors = [
          getBlock(blocks, x + 1, y, z), getBlock(blocks, x - 1, y, z),
          getBlock(blocks, x, y + 1, z), getBlock(blocks, x, y - 1, z),
          getBlock(blocks, x, y, z + 1), getBlock(blocks, x, y, z - 1),
        ];

        for (let face = 0; face < 6; face++) {
          if (neighbors[face] !== 0) continue;
          let color: Color = shade(base, FACE_LIGHT[face]);
          // Grass sides remain earthy, while the top remains green.
          if (type === 1 && face !== 2 && face !== 3) color = shade([0.42, 0.31, 0.18], FACE_LIGHT[face]);
          if (type === 4 && (face === 2 || face === 3)) color = shade([0.66, 0.47, 0.25], FACE_LIGHT[face]);
          const points = facePoints(x, y, z, face);
          const normal = FACE_NORMALS[face];
          for (const pointIndex of TRIANGLE_ORDER) {
            const point = points[pointIndex];
            positions.push(point[0], point[1], point[2]);
            colors.push(color[0], color[1], color[2]);
            normals.push(normal[0], normal[1], normal[2]);
          }
        }
      }
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.computeBoundingSphere();
  return geometry;
}

function playerTint(id: string): number {
  let hash = 0;
  for (let i = 0; i < id.length; i++) hash = (hash * 31 + id.charCodeAt(i)) | 0;
  const palette = [0x48aeeF, 0xef7348, 0xb37be5, 0xe9b83f, 0x45c58b, 0xe875a0];
  return palette[Math.abs(hash) % palette.length];
}

function createAvatar(id: string): Avatar {
  const root = new THREE.Group();
  const shirt = new THREE.MeshLambertMaterial({ color: playerTint(id) });
  const skin = new THREE.MeshLambertMaterial({ color: 0xc99a70 });
  const pants = new THREE.MeshLambertMaterial({ color: 0x303d55 });
  const materials: THREE.Material[] = [shirt, skin, pants];
  const geometries: THREE.BufferGeometry[] = [];
  const addPart = (geometry: THREE.BoxGeometry, material: THREE.Material, x: number, y: number, z: number) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    root.add(mesh);
    geometries.push(geometry);
  };
  addPart(new THREE.BoxGeometry(0.48, 0.78, 0.30), shirt, 0, 1.03, 0);
  addPart(new THREE.BoxGeometry(0.40, 0.40, 0.40), skin, 0, 1.64, 0);
  addPart(new THREE.BoxGeometry(0.17, 0.62, 0.20), shirt, -0.325, 1.04, 0);
  addPart(new THREE.BoxGeometry(0.17, 0.62, 0.20), shirt, 0.325, 1.04, 0);
  addPart(new THREE.BoxGeometry(0.19, 0.58, 0.22), pants, -0.135, 0.31, 0);
  addPart(new THREE.BoxGeometry(0.19, 0.58, 0.22), pants, 0.135, 0.31, 0);
  return { root, materials, geometries };
}

export function createRenderer(canvas: HTMLCanvasElement) {
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: false,
    powerPreference: 'high-performance',
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
  renderer.setSize(Math.max(1, window.innerWidth), Math.max(1, window.innerHeight), false);
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  const daySky = new THREE.Color(0x72b6ea);
  const nightSky = new THREE.Color(0x080e22);
  scene.background = daySky.clone();
  scene.fog = new THREE.Fog(daySky, FOG_NEAR, FOG_FAR);

  const camera = new THREE.PerspectiveCamera(74, Math.max(1, window.innerWidth) / Math.max(1, window.innerHeight), 0.05, 100);
  // Keep camera-attached first-person equipment in the scene graph so it is rendered.
  scene.add(camera);
  // A stable first-person Euler order avoids the old lookAt/up-vector instability.
  camera.rotation.order = 'YXZ';

  // A blocky first-person arm attached to the camera, similar to a voxel character's hand.
  const handRoot = new THREE.Group();
  const sleeveMaterial = new THREE.MeshLambertMaterial({ color: 0x3b76a7 });
  const skinMaterial = new THREE.MeshLambertMaterial({ color: 0xc9946a });
  const cuffMaterial = new THREE.MeshLambertMaterial({ color: 0x284f70 });
  const handMaterials: THREE.Material[] = [sleeveMaterial, skinMaterial, cuffMaterial];
  const handGeometries: THREE.BufferGeometry[] = [];
  const addHandPart = (geometry: THREE.BoxGeometry, material: THREE.Material, x: number, y: number, z: number) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    handRoot.add(mesh);
    handGeometries.push(geometry);
  };
  addHandPart(new THREE.BoxGeometry(0.23, 0.48, 0.22), sleeveMaterial, 0, 0.02, 0);
  addHandPart(new THREE.BoxGeometry(0.235, 0.07, 0.225), cuffMaterial, 0, -0.205, 0);
  addHandPart(new THREE.BoxGeometry(0.205, 0.19, 0.205), skinMaterial, 0, -0.32, -0.005);
  handRoot.position.set(0.43, -0.39, -0.66);
  handRoot.rotation.z = -0.34;
  camera.add(handRoot);

  const hemisphere = new THREE.HemisphereLight(0xc8e5ff, 0x53412d, 1.25);
  scene.add(hemisphere);
  const sun = new THREE.DirectionalLight(0xfff0d2, 1.6);
  sun.position.set(-18, 28, 12);
  scene.add(sun);

  const blockMaterial = new THREE.MeshLambertMaterial({ vertexColors: true });
  const chunks: ChunkCache[] = Array.from({ length: CHUNKS * CHUNKS }, () => ({ mesh: null, version: -1 }));
  const avatars = new Map<string, Avatar>();
  let canvasWidth = 0;
  let canvasHeight = 0;
  let handAction = false;
  let handActionUntil = 0;

  function resize() {
    const width = Math.max(1, Math.floor(canvas.clientWidth || window.innerWidth));
    const height = Math.max(1, Math.floor(canvas.clientHeight || window.innerHeight));
    if (width === canvasWidth && height === canvasHeight) return;
    canvasWidth = width;
    canvasHeight = height;
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
  }

  function syncChunks(blocks: Uint8Array, versions: number[]) {
    for (let cz = 0; cz < CHUNKS; cz++) {
      for (let cx = 0; cx < CHUNKS; cx++) {
        const i = cz * CHUNKS + cx;
        const version = Math.round(versions[i] || 0);
        if (chunks[i].mesh && chunks[i].version === version) continue;
        if (chunks[i].mesh) {
          scene.remove(chunks[i].mesh);
          chunks[i].mesh.geometry.dispose();
        }
        const geometry = makeChunkGeometry(blocks, cx, cz);
        const mesh = new THREE.Mesh(geometry, blockMaterial);
        mesh.frustumCulled = true;
        chunks[i] = { mesh, version };
        if (geometry.getAttribute('position').count > 0) scene.add(mesh);
      }
    }
  }

  function syncAvatars(players: Record<string, PlayerView>, localPlayerId: string) {
    for (const [id, avatar] of avatars) {
      if (id in players && id !== localPlayerId) continue;
      scene.remove(avatar.root);
      for (const material of avatar.materials) material.dispose();
      for (const geometry of avatar.geometries) geometry.dispose();
      avatars.delete(id);
    }

    for (const id of Object.keys(players).sort()) {
      if (id === localPlayerId) continue;
      const p = players[id];
      let avatar = avatars.get(id);
      if (!avatar) {
        avatar = createAvatar(id);
        avatars.set(id, avatar);
        scene.add(avatar.root);
      }
      avatar.root.position.set(p.x, p.y, p.z);
      avatar.root.rotation.y = -p.yaw;
    }
  }

  function draw(state: RenderState, localPlayerId: string, localLook?: LookAngles) {
    resize();
    if (!state?.players || !state.blocks) return;
    syncChunks(state.blocks, state.chunkVersions || []);
    const self = state.players[localPlayerId];
    if (!self) return;

    camera.position.set(self.x, self.y + 1.62, self.z);
    // Read the local camera angles directly. Remote/interpolated simulation angles can cross +/-PI,
    // which is visually equivalent but can interpolate the long way around and cause a sudden spin.
    const yaw = localLook ? localLook.yaw : self.yaw;
    const pitch = localLook ? localLook.pitch : self.pitch;
    camera.rotation.set(pitch, -yaw, 0, 'YXZ');
    const now = performance.now();
    const swinging = handAction || now < handActionUntil;
    handRoot.position.y = -0.39 + Math.sin(state.time * 0.11) * 0.008;
    handRoot.rotation.z = -0.34 + Math.sin(state.time * 0.09) * 0.018;
    handRoot.rotation.x = swinging ? -0.48 : Math.sin(state.time * 0.07) * 0.012;

    const phase = (state.time % 24000) / 24000;
    const daylight = 0.15 + 0.85 * Math.max(0, Math.sin((phase + 0.25) * Math.PI * 2));
    const sky = nightSky.clone().lerp(daySky, daylight);
    scene.background = sky;
    if (scene.fog instanceof THREE.Fog) scene.fog.color.copy(sky);
    hemisphere.intensity = 0.35 + 0.9 * daylight;
    sun.intensity = 0.12 + 1.55 * daylight;

    syncAvatars(state.players, localPlayerId);
    renderer.render(scene, camera);
  }

  function destroy() {
    for (const chunk of chunks) {
      if (chunk.mesh) chunk.mesh.geometry.dispose();
    }
    for (const avatar of avatars.values()) {
      for (const material of avatar.materials) material.dispose();
      for (const geometry of avatar.geometries) geometry.dispose();
    }
    for (const material of handMaterials) material.dispose();
    for (const geometry of handGeometries) geometry.dispose();
    blockMaterial.dispose();
    renderer.dispose();
  }

  function setHandAction(active: boolean) {
    if (active && !handAction) handActionUntil = performance.now() + 150;
    handAction = active;
  }

  return { draw, destroy, setHandAction };
}
