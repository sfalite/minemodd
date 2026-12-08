/** PixiJS 3D selected-block preview; it uses a small, separate canvas above the Three.js world. */
import { CubeGeometry, DirectionalLight, Material3D, Mesh3D, View3D } from '@pixi/3d';
import { Application } from 'pixi.js';

type BlockPreview = {
  setBlock: (id: number, color: string, name: string) => void;
};

function colorNumber(color: string): number {
  const parsed = Number.parseInt(color.replace('#', ''), 16);
  return Number.isFinite(parsed) ? parsed : 0x78838c;
}

export async function createBlockPreview(host: HTMLElement): Promise<BlockPreview> {
  const label = document.getElementById('preview-label') as HTMLSpanElement | null;
  const app = new Application();

  try {
    await app.init({
      width: 86,
      height: 86,
      preference: 'webgl',
      antialias: false,
      backgroundAlpha: 0,
      resolution: Math.min(window.devicePixelRatio || 1, 1.0),
      autoDensity: true,
    });

    // The preview is decorative and uses a second WebGL context. Keep its frame
    // rate low so it cannot compete with the main voxel renderer on integrated GPUs.
    app.ticker.maxFPS = 12;
    app.canvas.setAttribute('aria-hidden', 'true');
    app.canvas.style.display = 'block';
    app.canvas.style.width = '86px';
    app.canvas.style.height = '86px';
    host.insertBefore(app.canvas, label || null);

    const view = new View3D({
      autoResize: false,
      environment: { skyColor: 0x7db8e6, groundColor: 0x29372b, intensity: 0.85 },
    });
    view.width = 86;
    view.height = 86;
    app.stage.addChild(view);

    const sun = new DirectionalLight({ color: 0xfff1d8, intensity: 2.6 });
    sun.position.set(-3, 4, 3);
    sun.lookAt({ x: 0, y: 0, z: 0 });
    view.root.addChild(sun);

    let selectedId = -1;
    let material = new Material3D({ baseColor: 0x67a94b, roughness: 0.95 });
    const cube = new Mesh3D({
      geometry: new CubeGeometry({ width: 0.9, height: 0.9, depth: 0.9 }),
      material,
    });
    view.root.addChild(cube);
    view.camera.position.set(2.25, 1.7, 2.7);
    view.camera.lookAt({ x: 0, y: 0.05, z: 0 });

    app.ticker.add((ticker) => {
      cube.rotation.y += 0.62 * ticker.deltaMS / 1000;
      cube.rotation.x = 0.16;
    });

    return {
      setBlock(id: number, color: string, name: string) {
        if (id === selectedId) return;
        selectedId = id;
        if (label) label.textContent = name.length > 13 ? `${name.slice(0, 12)}…` : name;
        cube.visible = id !== 0;
        const nextMaterial = new Material3D({ baseColor: colorNumber(color), roughness: 0.95 });
        const previous = material;
        material = nextMaterial;
        cube.material = nextMaterial;
        previous.destroy();
      },
    };
  } catch (error) {
    try { app.destroy(true); } catch { /* The renderer may not have finished initializing. */ }
    try { app.canvas?.remove(); } catch { /* The canvas may not have been created. */ }
    host.classList.add('preview-unavailable');
    if (label) label.textContent = '3D preview unavailable';
    console.warn('PixiJS 3D preview could not start; Three.js gameplay will continue.', error);
    return { setBlock() {} };
  }
}
