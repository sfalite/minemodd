/** Client-only Recast Navigation helper. It never affects the authoritative sim state. */
import { init, NavMeshQuery } from '@recast-navigation/core';
import { generateSoloNavMesh, soloNavMeshGeneratorConfigDefaults } from '@recast-navigation/generators';

type Point3 = { x: number; y: number; z: number };
type Destroyable = { destroy?: () => void };

let initialization: Promise<void> | null = null;
let navQuery: NavMeshQuery | null = null;
let navMesh: Destroyable | null = null;
let navSignature = '';
let failedSignature = '';

async function ensureInitialized(): Promise<void> {
  if (!initialization) initialization = init();
  await initialization;
}

/** Build a local walkable-surface navmesh from a bounded patch around the player. */
export async function rebuildLocalNavMesh(positions: number[], indices: number[], signature: string): Promise<boolean> {
  if (signature && signature === navSignature) return true;
  if (signature && signature === failedSignature) return false;
  if (positions.length < 9 || indices.length < 3) return false;
  try {
    await ensureInitialized();
    const config = {
      ...soloNavMeshGeneratorConfigDefaults,
      cs: 0.25,
      ch: 0.10,
      walkableSlopeAngle: 48,
      walkableHeight: 1.8,
      walkableClimb: 0.8,
      walkableRadius: 0.22,
      maxEdgeLen: 12,
      maxSimplificationError: 1.3,
      minRegionArea: 6,
      mergeRegionArea: 12,
      maxVertsPerPoly: 6,
      detailSampleDist: 6,
      detailSampleMaxError: 1,
    };
    const generated = generateSoloNavMesh(positions, indices, config);
    if (!generated?.success || !generated.navMesh) {
      failedSignature = signature;
      return false;
    }
    const nextNavMesh = generated.navMesh as unknown as Destroyable;
    const nextQuery = new NavMeshQuery(generated.navMesh);
    try { (navQuery as unknown as Destroyable | null)?.destroy?.(); } catch { /* old WASM handle can already be released */ }
    try { navMesh?.destroy?.(); } catch { /* best-effort cleanup */ }
    navMesh = nextNavMesh;
    navQuery = nextQuery;
    navSignature = signature;
    failedSignature = '';
    return true;
  } catch {
    failedSignature = signature;
    return false;
  }
}

/** Return a path-guided heading; null means the direct server direction should remain authoritative. */
export function navigationHeading(start: Point3, target: Point3): { x: number; z: number } | null {
  if (!navQuery) return null;
  try {
    const result = navQuery.computePath(start, target);
    if (!result?.success || !Array.isArray(result.path) || result.path.length < 2) return null;
    const first = result.path[0] as Point3;
    const next = result.path[1] as Point3;
    const dx = next.x - first.x;
    const dz = next.z - first.z;
    const length = Math.hypot(dx, dz);
    if (!Number.isFinite(length) || length < 0.001) return null;
    return { x: dx / length, z: dz / length };
  } catch {
    return null;
  }
}

/** Release client-side WASM handles when the renderer is destroyed. */
export function disposeLocalNavigation(): void {
  try { (navQuery as unknown as Destroyable | null)?.destroy?.(); } catch { /* Best-effort WASM cleanup. */ }
  try { navMesh?.destroy?.(); } catch { /* Best-effort WASM cleanup. */ }
  navQuery = null;
  navMesh = null;
  navSignature = '';
  failedSignature = '';
}
