/** Three.js renderer for the voxel world. PixiJS 3D is used by pixi-preview.ts for the selected-block preview. */
import * as THREE from 'three';

const WORLD_W = 64;
const WORLD_D = 64;
const WORLD_H = 32;
const CHUNK = 8;
const CHUNKS = WORLD_W / CHUNK;
const FOG_NEAR = 30;
const FOG_FAR = 62;
const DAY_TICKS = 24_000; // matches the 20 Hz, 20-minute server day
const VISUAL_CORRECTION_RATE = 22; // visual-only ease; physics and input stay unchanged

type PlayerView = {
  x: number; y: number; z: number; yaw: number; pitch: number; name: string; health: number;
  notice?: string; move?: [number, number]; grounded?: boolean; vy?: number; vx?: number; vz?: number;
};
type DropView = { id: number; item: number; x: number; y: number; z: number; age: number };
type RenderState = { blocks: Uint8Array; players: Record<string, PlayerView>; drops: DropView[]; chunkVersions: number[]; time: number };
type LookAngles = { yaw: number; pitch: number };
type ChunkCache = { mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshLambertMaterial> | null; version: number };
type Point = [number, number, number];
type Color = [number, number, number];

type Avatar = {
  root: THREE.Group; materials: THREE.Material[]; geometries: THREE.BufferGeometry[];
  leftArm: THREE.Mesh; rightArm: THREE.Mesh; leftLeg: THREE.Mesh; rightLeg: THREE.Mesh; walkPhase: number;
  lastTarget: THREE.Vector3; visualOffset: THREE.Vector3; hasTarget: boolean; lastNotice: string;
};
type FirstPersonHand = { root: THREE.Group; materials: THREE.Material[]; geometries: THREE.BufferGeometry[] };
type DropMeshEntry = { mesh: THREE.Mesh; item: number; lastTarget: THREE.Vector3; visualOffset: THREE.Vector3; hasTarget: boolean };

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
  12: [0.10, 0.10, 0.11], // coal drop
  13: [0.67, 0.47, 0.25], // sticks
  14: [0.78, 0.56, 0.30], // wooden pickaxe
  15: [0.58, 0.62, 0.66], // stone pickaxe
  16: [0.82, 0.12, 0.10], // apple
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
    return mesh;
  };
  addPart(new THREE.BoxGeometry(0.48, 0.78, 0.30), shirt, 0, 1.03, 0);
  addPart(new THREE.BoxGeometry(0.40, 0.40, 0.40), skin, 0, 1.64, 0);
  const leftArm = addPart(new THREE.BoxGeometry(0.17, 0.62, 0.20), shirt, -0.325, 1.04, 0);
  const rightArm = addPart(new THREE.BoxGeometry(0.17, 0.62, 0.20), shirt, 0.325, 1.04, 0);
  const leftLeg = addPart(new THREE.BoxGeometry(0.19, 0.58, 0.22), pants, -0.135, 0.31, 0);
  const rightLeg = addPart(new THREE.BoxGeometry(0.19, 0.58, 0.22), pants, 0.135, 0.31, 0);
  return {
    root, materials, geometries, leftArm, rightArm, leftLeg, rightLeg, walkPhase: 0,
    lastTarget: new THREE.Vector3(), visualOffset: new THREE.Vector3(), hasTarget: false, lastNotice: '',
  };
}

export function createRenderer(canvas: HTMLCanvasElement) {
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: false,
    powerPreference: 'high-performance',
  });
  // Keep the internal render target modest on integrated GPUs; CSS resolution stays full-size.
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.25));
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

  // A compact, articulated voxel hand anchored in the lower-right of the view.
  // The cuff separates the sleeve from the skin and small fingers make the silhouette readable.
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
    return mesh;
  };
  addHandPart(new THREE.BoxGeometry(0.235, 0.47, 0.23), sleeveMaterial, 0, 0.07, 0);
  addHandPart(new THREE.BoxGeometry(0.245, 0.075, 0.24), cuffMaterial, 0, -0.18, 0.005);
  addHandPart(new THREE.BoxGeometry(0.205, 0.18, 0.205), skinMaterial, 0, -0.29, 0.018);
  // A simple palm and thumb read better at first-person scale than a row of oversized fingers.
  addHandPart(new THREE.BoxGeometry(0.195, 0.065, 0.07), skinMaterial, 0, -0.387, 0.055);
  addHandPart(new THREE.BoxGeometry(0.065, 0.115, 0.085), skinMaterial, -0.12, -0.30, 0.005);
  handRoot.scale.setScalar(0.78);
  handRoot.position.set(0.48, -0.52, -0.86);
  handRoot.rotation.set(0.05, 0.02, -0.32);
  camera.add(handRoot);

  const hemisphere = new THREE.HemisphereLight(0xc8e5ff, 0x53412d, 1.25);
  scene.add(hemisphere);
  const sun = new THREE.DirectionalLight(0xfff0d2, 1.6);
  sun.position.set(32, 34, -10);
  sun.target.position.set(32, 0, 32);
  scene.add(sun, sun.target);

  // Puffy block clouds use shared geometry/material: visible sky detail with a low draw-call cost.
  const cloudRoot = new THREE.Group();
  const cloudGeometry = new THREE.BoxGeometry(1, 1, 1);
  const cloudMaterial = new THREE.MeshLambertMaterial({ color: 0xf5fbff, transparent: true, opacity: 0.78 });
  const cloudSeeds = [
    [-8, 27, 4], [8, 30, 13], [25, 28, -4], [45, 31, 10], [69, 28, 20],
    [3, 29, 42], [21, 32, 59], [39, 28, 45], [62, 30, 60], [-10, 31, 66],
    [14, 27, -12], [52, 32, -9],
  ];
  for (let i = 0; i < cloudSeeds.length; i++) {
    const seed = cloudSeeds[i];
    const cloud = new THREE.Group();
    cloud.position.set(seed[0], seed[1], seed[2]);
    const shapes: [number, number, number, number, number, number][] = [
      [0, 0, 0, 4.0, 0.7, 2.2], [-1.2, 0.35, 0.05, 2.2, 0.65, 2.0],
      [1.1, 0.28, 0.05, 2.4, 0.75, 2.1], [0.2, 0.55, 0, 2.0, 0.8, 1.8],
      [-2.0, -0.04, 0.08, 1.5, 0.55, 1.65], [2.0, -0.03, 0.05, 1.35, 0.55, 1.5],
    ];
    for (const shape of shapes) {
      const mesh = new THREE.Mesh(cloudGeometry, cloudMaterial);
      mesh.position.set(shape[0], shape[1], shape[2]);
      mesh.scale.set(shape[3], shape[4], shape[5]);
      cloud.add(mesh);
    }
    cloudRoot.add(cloud);
  }
  scene.add(cloudRoot);

  const blockMaterial = new THREE.MeshLambertMaterial({ vertexColors: true });
  const chunks: ChunkCache[] = Array.from({ length: CHUNKS * CHUNKS }, () => ({ mesh: null, version: -1 }));
  const avatars = new Map<string, Avatar>();
  const dropMeshes = new Map<number, DropMeshEntry>();
  let canvasWidth = 0;
  let canvasHeight = 0;
  let handAction = false;
  let lastHandSwingAt = -10000;
  let lastDrawTime = performance.now();
  let walkPhase = 0;
  let walkAmount = 0;
  const skyColor = new THREE.Color();
  const localLastTarget = new THREE.Vector3();
  const localLastVisual = new THREE.Vector3();
  const localVisualOffset = new THREE.Vector3();
  let hasLocalTarget = false;
  let lastLocalNotice = '';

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

  function syncDrops(drops: DropView[], now: number, dt: number) {
    const visible = new Set<number>();
    for (const drop of drops || []) {
      visible.add(drop.id);
      let entry = dropMeshes.get(drop.id);
      if (!entry || entry.item !== drop.item) {
        if (entry) {
          scene.remove(entry.mesh);
          entry.mesh.geometry.dispose();
          if (Array.isArray(entry.mesh.material)) entry.mesh.material.forEach((material) => material.dispose());
          else entry.mesh.material.dispose();
          dropMeshes.delete(drop.id);
        }
        const geometry = new THREE.BoxGeometry(0.23, 0.23, 0.23);
        const color = BLOCK_COLORS[drop.item] || [0.7, 0.7, 0.7];
        const material = new THREE.MeshLambertMaterial({ color: new THREE.Color(color[0], color[1], color[2]) });
        const mesh = new THREE.Mesh(geometry, material);
        mesh.castShadow = false;
        mesh.frustumCulled = true;
        entry = { mesh, item: drop.item, lastTarget: new THREE.Vector3(), visualOffset: new THREE.Vector3(), hasTarget: false };
        dropMeshes.set(drop.id, entry);
        scene.add(mesh);
      }
      const target = new THREE.Vector3(drop.x, drop.y, drop.z);
      if (!entry.hasTarget) {
        entry.lastTarget.copy(target);
        entry.visualOffset.set(0, 0, 0);
        entry.hasTarget = true;
      } else {
        const delta = target.distanceTo(entry.lastTarget);
        if (delta > 0.005 && delta < 2.5) {
          // Preserve the current visual pose when a physics snapshot advances.
          entry.visualOffset.set(
            entry.mesh.position.x - target.x,
            entry.mesh.position.y - target.y,
            entry.mesh.position.z - target.z,
          );
        } else if (delta >= 2.5) {
          // Newly collected/respawned/relocated drops should not glide across the map.
          entry.visualOffset.set(0, 0, 0);
        }
      }
      entry.visualOffset.multiplyScalar(Math.exp(-dt * VISUAL_CORRECTION_RATE));
      entry.mesh.position.set(
        target.x + entry.visualOffset.x,
        target.y + entry.visualOffset.y,
        target.z + entry.visualOffset.z,
      );
      entry.lastTarget.copy(target);
      entry.mesh.rotation.set(0.25, now * 0.0016 + drop.id * 0.47, 0.15);
    }
    for (const [id, entry] of dropMeshes) {
      if (visible.has(id)) continue;
      scene.remove(entry.mesh);
      entry.mesh.geometry.dispose();
      if (Array.isArray(entry.mesh.material)) entry.mesh.material.forEach((material) => material.dispose());
      else entry.mesh.material.dispose();
      dropMeshes.delete(id);
    }
  }

  function syncAvatars(players: Record<string, PlayerView>, localPlayerId: string, dt: number) {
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
      const target = new THREE.Vector3(p.x, p.y, p.z);
      const respawnNotice = 'Respawned — your inventory is safe';
      const newRespawn = p.notice === respawnNotice && avatar.lastNotice !== respawnNotice;
      if (avatar.hasTarget) {
        const jumpDistance = target.distanceTo(avatar.lastTarget);
        const normalFrameDistance = Math.max(0.22, dt * 9.5 + 0.06);
        if (jumpDistance >= 2.5 && newRespawn) {
          // A confirmed respawn is intentional; only this case should snap across the map.
          avatar.visualOffset.set(0, 0, 0);
        } else if (jumpDistance > normalFrameDistance) {
          // Preserve the rendered pose through both small corrections and larger netcode
          // corrections. Large corrections ease more slowly instead of visibly teleporting.
          avatar.visualOffset.set(
            avatar.root.position.x - target.x,
            avatar.root.position.y - target.y,
            avatar.root.position.z - target.z,
          );
        }
      } else {
        avatar.visualOffset.set(0, 0, 0);
        avatar.hasTarget = true;
      }
      const avatarCorrectionRate = avatar.visualOffset.length() > 0.5 ? 5.5 : VISUAL_CORRECTION_RATE;
      avatar.visualOffset.multiplyScalar(Math.exp(-dt * avatarCorrectionRate));
      avatar.root.position.set(
        target.x + avatar.visualOffset.x,
        target.y + avatar.visualOffset.y,
        target.z + avatar.visualOffset.z,
      );
      avatar.lastTarget.copy(target);
      avatar.lastNotice = p.notice || '';
      const desiredYaw = -p.yaw;
      const yawDelta = Math.atan2(Math.sin(desiredYaw - avatar.root.rotation.y), Math.cos(desiredYaw - avatar.root.rotation.y));
      avatar.root.rotation.y += yawDelta * (1 - Math.exp(-dt * 20));
      const movement = p.move ? Math.min(1, Math.hypot(p.move[0], p.move[1])) : 0;
      const walking = movement > 0.04 && p.grounded !== false ? movement : 0;
      avatar.walkPhase += dt * (5 + walking * 9);
      const stride = Math.sin(avatar.walkPhase) * 0.58 * walking;
      avatar.leftLeg.rotation.x = stride;
      avatar.rightLeg.rotation.x = -stride;
      avatar.leftArm.rotation.x = -stride * 0.7;
      avatar.rightArm.rotation.x = stride * 0.7;
    }
  }

  function draw(state: RenderState, localPlayerId: string, localLook?: LookAngles) {
    resize();
    if (!state?.players || !state.blocks) return;
    syncChunks(state.blocks, state.chunkVersions || []);
    const self = state.players[localPlayerId];
    if (!self) return;

    const now = performance.now();
    const dt = Math.max(0.001, Math.min(0.05, (now - lastDrawTime) / 1000));
    lastDrawTime = now;

    // onFrame already interpolates simulation ticks. A second smoothed follow added latency
    // on top of that interpolation, making movement feel like a slide at otherwise-high FPS.
    // Use the current interpolated/predicted pose directly for immediate camera response.

    const move = self.move || [0, 0];
    const moveAmount = Math.min(1, Math.hypot(move[0], move[1]));
    const walkingTarget = self.grounded !== false ? moveAmount : 0;
    walkAmount += (walkingTarget - walkAmount) * (1 - Math.exp(-dt * 12));
    walkPhase += dt * (5 + moveAmount * 9);
    const headBob = Math.sin(walkPhase * 2) * 0.026 * walkAmount;
    const sideBob = Math.cos(walkPhase) * 0.012 * walkAmount;

    // Camera rotation follows the mouse exactly, then subtle local-space head bob adds weight
    // to walking without modifying the actual deterministic player coordinates.
    const yaw = localLook ? localLook.yaw : self.yaw;
    const pitch = localLook ? localLook.pitch : self.pitch;
    camera.rotation.set(pitch, -yaw, 0, 'YXZ');
    const targetPosition = new THREE.Vector3(self.x, self.y, self.z);
    const respawnNotice = 'Respawned — your inventory is safe';
    const newLocalRespawn = self.notice === respawnNotice && lastLocalNotice !== respawnNotice;
    if (hasLocalTarget) {
      const correctionDistance = targetPosition.distanceTo(localLastTarget);
      const normalFrameDistance = Math.max(0.22, dt * 9.5 + 0.06);
      if (correctionDistance >= 2.5 && newLocalRespawn) {
        // Only the confirmed respawn state is allowed to snap the first-person camera.
        localVisualOffset.set(0, 0, 0);
      } else if (correctionDistance > normalFrameDistance) {
        // Keep camera position continuous even if prediction is corrected by several blocks.
        localVisualOffset.set(
          localLastVisual.x - targetPosition.x,
          localLastVisual.y - targetPosition.y,
          localLastVisual.z - targetPosition.z,
        );
      }
    } else {
      localVisualOffset.set(0, 0, 0);
      hasLocalTarget = true;
    }
    const localCorrectionRate = localVisualOffset.length() > 0.5 ? 5.5 : VISUAL_CORRECTION_RATE;
    localVisualOffset.multiplyScalar(Math.exp(-dt * localCorrectionRate));
    const visualX = targetPosition.x + localVisualOffset.x;
    const visualY = targetPosition.y + localVisualOffset.y;
    const visualZ = targetPosition.z + localVisualOffset.z;
    camera.position.set(visualX, visualY + 1.62, visualZ);
    localLastTarget.copy(targetPosition);
    localLastVisual.set(visualX, visualY, visualZ);
    lastLocalNotice = self.notice || '';
    camera.translateX(sideBob);
    camera.translateY(headBob);

    const swingAge = (now - lastHandSwingAt) / 220;
    const swing = swingAge >= 0 && swingAge < 1 ? Math.sin(swingAge * Math.PI) : 0;
    handRoot.position.set(
      0.48 + Math.sin(walkPhase) * 0.018 * walkAmount,
      -0.52 + Math.abs(Math.sin(walkPhase)) * 0.026 * walkAmount + Math.sin(now * 0.0014) * 0.004 + swing * 0.035,
      -0.86,
    );
    handRoot.rotation.set(
      0.08 - swing * 0.88 + (self.grounded === false ? -0.10 : 0),
      0.04 + Math.cos(walkPhase) * 0.025 * walkAmount,
      -0.32 + Math.sin(walkPhase) * 0.04 * walkAmount + Math.sin(now * 0.0014) * 0.006,
    );

    const phase = (state.time % DAY_TICKS) / DAY_TICKS;
    const sunAngle = (phase + 0.25) * Math.PI * 2;
    const sunHeight = Math.sin(sunAngle);
    const daylight = 0.12 + 0.88 * Math.max(0, sunHeight);
    skyColor.copy(nightSky).lerp(daySky, daylight);
    scene.background = skyColor;
    if (scene.fog instanceof THREE.Fog) scene.fog.color.copy(skyColor);
    hemisphere.intensity = 0.28 + 1.05 * daylight;
    sun.intensity = 0.08 + 1.8 * daylight;
    sun.position.set(32 + Math.cos(sunAngle) * 38, 6 + sunHeight * 32, 32 - Math.cos(sunAngle) * 20);
    cloudMaterial.opacity = 0.44 + 0.34 * daylight;
    for (const cloud of cloudRoot.children) {
      cloud.position.x += dt * 0.38;
      if (cloud.position.x > WORLD_W + 10) cloud.position.x = -15;
    }

    syncAvatars(state.players, localPlayerId, dt);
    syncDrops(state.drops || [], now, dt);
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
    for (const entry of dropMeshes.values()) {
      entry.mesh.geometry.dispose();
      if (Array.isArray(entry.mesh.material)) entry.mesh.material.forEach((material) => material.dispose());
      else entry.mesh.material.dispose();
    }
    cloudGeometry.dispose();
    cloudMaterial.dispose();
    blockMaterial.dispose();
    renderer.dispose();
  }

  function setHandAction(active: boolean) {
    const now = performance.now();
    // Held mining/place input repeats the swing at a readable rate instead of freezing the arm
    // in a single awkward pose. A fresh click always starts a swing immediately.
    if (active && (!handAction || now - lastHandSwingAt > 260)) lastHandSwingAt = now;
    handAction = active;
  }

  return { draw, destroy, setHandAction };
}
