/** Browser entry point. Input/netcode run through the modd.io client SDK. */
import { controls, mergeSelf, playInWorker } from '@moddio/client/browser';
import { createRenderer } from './renderer.js';
import { createUI } from './ui.js';
import { createServerMenu } from './servers.js';
import { createBlockPreview } from './pixi-preview.js';
import { itemInfo } from './items.js';

type PlayerView = {
  x: number; y: number; z: number; yaw: number; pitch: number; name: string; health: number;
  slots: number[]; counts: number[]; selected: number; hunger: number; notice: string; noticeUntil: number;
  move: [number, number]; grounded: boolean; vy: number; mineProgress: number;
};
type DropView = { id: number; item: number; x: number; y: number; z: number; age: number };
type RenderState = { blocks: Uint8Array; players: Record<string, PlayerView>; drops: DropView[]; chunkVersions: number[]; time: number };

const canvas = document.getElementById('c') as HTMLCanvasElement;
const statusElement = document.getElementById('status') as HTMLDivElement;
const fallback = document.getElementById('fallback') as HTMLDivElement;
canvas.tabIndex = 0;
canvas.addEventListener('contextmenu', (event) => event.preventDefault());

let renderer: ReturnType<typeof createRenderer>;
try {
  renderer = createRenderer(canvas);
} catch (error) {
  fallback.classList.remove('hidden');
  fallback.textContent = `Moddcraft could not start its 3D renderer: ${error instanceof Error ? error.message : String(error)}`;
  throw error;
}

const input = controls(canvas);
// Use direct browser input for desktop as a fallback to the SDK controls listeners.
// Camera-look already uses raw browser events; movement/mining should use the same reliable path.
const keyboardDown = new Set<string>();
const rawMouseDown = [false, false, false];
let blockPreview: Awaited<ReturnType<typeof createBlockPreview>> | null = null;
const previewHost = document.getElementById('block-preview');
if (previewHost) {
  void createBlockPreview(previewHost).then((preview) => { blockPreview = preview; }).catch((error) => {
    console.warn('PixiJS 3D preview was disabled; the world renderer remains available.', error);
  });
}
let yaw = 0;
// Start slightly angled down so the crosshair can reach nearby ground blocks.
let pitch = -0.36;
let selectedSlot = 0;
let craftAction = 0;
let touchMine = false;
let touchPlace = false;
let touchJump = false;
// Hold keyboard jump briefly so the 60 Hz simulation reliably receives quick presses.
let jumpLatchUntil = 0;
let lastPreviewSelected = -1;
let lastUiUpdate = 0;
let lastTouchX: number | null = null;
let lastTouchY: number | null = null;
let lastMouseX: number | null = null;
let lastMouseY: number | null = null;

// Make sure the game canvas owns keyboard focus after the player clicks the world
// or returns to the game tab. This is especially important when modd.io embeds the
// client in an iframe: the first movement keys can otherwise be swallowed by the host.
function focusGameCanvas(): void {
  if (document.visibilityState !== 'visible') return;
  try {
    if (document.activeElement !== canvas) canvas.focus({ preventScroll: true });
  } catch {
    canvas.focus();
  }
}
canvas.addEventListener('pointerdown', focusGameCanvas);
window.addEventListener('focus', () => {
  focusGameCanvas();
  lastMouseX = null;
  lastMouseY = null;
});
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') {
    focusGameCanvas();
    lastMouseX = null;
    lastMouseY = null;
  } else {
    keyboardDown.clear();
    rawMouseDown[0] = false;
    rawMouseDown[1] = false;
    rawMouseDown[2] = false;
  }
});

const ui = createUI(
  (slot) => { selectedSlot = slot; },
  (recipe) => { craftAction = recipe; ui.setCraftOpen(false); },
);
const serverMenu = createServerMenu(() => ui.setCraftOpen(false));

function clampPitch(value: number): number {
  return Math.max(-1.45, Math.min(1.45, value));
}
function wrapYaw(value: number): number {
  while (value > Math.PI) value -= Math.PI * 2;
  while (value < -Math.PI) value += Math.PI * 2;
  return value;
}

// Mouse-look uses pointer lock on desktop. Touch uses the right-side drag read by controls().
canvas.addEventListener('mousedown', (event) => {
  focusGameCanvas();
  if (!input.touch && event.button === 0 && document.pointerLockElement !== canvas) {
    try { void canvas.requestPointerLock?.(); } catch { /* Drag-look remains available as a fallback. */ }
  }
});
document.addEventListener('pointerlockchange', () => {
  if (document.pointerLockElement === canvas) focusGameCanvas();
});
document.addEventListener('mousemove', (event) => {
  if (document.pointerLockElement === canvas) {
    yaw = wrapYaw(yaw + event.movementX * 0.0025);
    pitch = clampPitch(pitch - event.movementY * 0.0025);
  } else if (!input.touch && event.buttons !== 0 && lastMouseX !== null && lastMouseY !== null) {
    yaw = wrapYaw(yaw + (event.clientX - lastMouseX) * 0.004);
    pitch = clampPitch(pitch - (event.clientY - lastMouseY) * 0.004);
  }
  lastMouseX = event.clientX;
  lastMouseY = event.clientY;
});
document.addEventListener('keydown', (event) => {
  const target = event.target;
  const isTyping = target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement ||
    (target instanceof HTMLElement && target.isContentEditable);
  if (!isTyping) {
    keyboardDown.add(event.key.toLowerCase());
    if (event.code === 'Space') {
      keyboardDown.add(' ');
      jumpLatchUntil = Math.max(jumpLatchUntil, performance.now() + 140);
    }
  }
  if (!isTyping && (event.key === 'm' || event.key === 'M') && !event.repeat) {
    event.preventDefault();
    serverMenu.toggle();
    return;
  }
  if ((event.key === 'Escape' || event.key === 'Esc') && serverMenu.isOpen()) {
    event.preventDefault();
    serverMenu.close();
    return;
  }
  if (event.key === 'e' || event.key === 'E') {
    if (!event.repeat && !isTyping) ui.toggleCraft();
  }
  if (event.key === ' ' || event.key.startsWith('Arrow')) event.preventDefault();
}, true);
document.addEventListener('keyup', (event) => {
  keyboardDown.delete(event.key.toLowerCase());
  if (event.code === 'Space') keyboardDown.delete(' ');
}, true);
window.addEventListener('blur', () => {
  keyboardDown.clear();
  rawMouseDown[0] = false;
  rawMouseDown[1] = false;
  rawMouseDown[2] = false;
});
document.addEventListener('mousedown', (event) => {
  if (event.button < 0 || event.button > 2) return;
  if (event.target !== canvas && document.pointerLockElement !== canvas) return;
  rawMouseDown[event.button] = true;
});
window.addEventListener('mouseup', (event) => {
  if (event.button >= 0 && event.button <= 2) rawMouseDown[event.button] = false;
});

function bindHold(id: string, setter: (value: boolean) => void) {
  const element = document.getElementById(id);
  if (!element) return;
  element.addEventListener('pointerdown', (event) => {
    event.preventDefault();
    setter(true);
    try { (element as HTMLElement).setPointerCapture(event.pointerId); } catch { /* Optional on older touch browsers. */ }
  });
  const release = () => setter(false);
  element.addEventListener('pointerup', release);
  element.addEventListener('pointercancel', release);
  element.addEventListener('lostpointercapture', release);
  window.addEventListener('pointerup', release);
}
bindHold('touch-mine', (value) => { touchMine = value; });
bindHold('touch-place', (value) => { touchPlace = value; });
bindHold('touch-jump', (value) => {
  touchJump = value;
  if (value) jumpLatchUntil = Math.max(jumpLatchUntil, performance.now() + 140);
});

let fps = 0;
let fpsFrames = 0;
let lastFpsTime = performance.now();

// Do not send meaningful input until the worker has produced the local player's
// first render state. This avoids losing the first key press during startup without
// flooding the room with a redundant input packet every frame.
let controlsReady = false;
const game = await playInWorker({
  input: () => {
    if (!controlsReady) {
      return {
        move: [0, 0],
        look: [0, 0],
        selected: 0,
        craft: 0,
        buttons: { jump: false, mine: false, place: false },
      };
    }
    const [sdkMx, sdkMy] = input.move();
    const rawMx = (keyboardDown.has('d') || keyboardDown.has('arrowright') ? 1 : 0) -
      (keyboardDown.has('a') || keyboardDown.has('arrowleft') ? 1 : 0);
    const rawMy = (keyboardDown.has('s') || keyboardDown.has('arrowdown') ? 1 : 0) -
      (keyboardDown.has('w') || keyboardDown.has('arrowup') ? 1 : 0);
    // Prefer direct keyboard state whenever a keyboard direction is held. Some
    // desktop browsers advertise touch capability, which must not disable WASD.
    // When no physical key is held, keep the SDK's virtual joystick as fallback.
    const hasRawMovement = rawMx !== 0 || rawMy !== 0;
    const mx = hasRawMovement ? rawMx : sdkMx;
    const my = hasRawMovement ? rawMy : sdkMy;
    const inputNow = performance.now();
    const jumpButton = touchJump || keyboardDown.has(' ') || inputNow < jumpLatchUntil;
    for (let slot = 0; slot < 9; slot++) {
      if (keyboardDown.has(String(slot + 1)) || input.pressed(String(slot + 1))) selectedSlot = slot;
    }
    if (input.touch) {
      const mouse = input.mouse;
      if (mouse.down) {
        if (lastTouchX !== null && lastTouchY !== null) {
          yaw = wrapYaw(yaw + (mouse.x - lastTouchX) * 0.006);
          pitch = clampPitch(pitch - (mouse.y - lastTouchY) * 0.006);
        }
        lastTouchX = mouse.x;
        lastTouchY = mouse.y;
      } else {
        lastTouchX = null;
        lastTouchY = null;
      }
    }
    const craft = craftAction;
    craftAction = 0;
    const mineAction = rawMouseDown[0] || input.mouse.buttons[0] || touchMine;
    const placeAction = rawMouseDown[2] || input.mouse.buttons[2] || touchPlace;
    renderer.setHandAction(mineAction || placeAction);
    return {
      move: [Math.max(-127, Math.min(127, Math.round(mx * 127))), Math.max(-127, Math.min(127, Math.round(my * 127)))],
      look: [Math.round(yaw * 1000), Math.round(pitch * 1000)],
      selected: selectedSlot,
      craft,
      buttons: {
        jump: jumpButton,
        mine: mineAction,
        place: placeAction,
      },
    };
  },
});

const localPlayerId = game.player;
game.onFrame(({ state, self }) => {
  const merged = mergeSelf(state, self, 'players', localPlayerId) as unknown as RenderState | null;
  if (!merged || !merged.players) return;
  const local = merged.players[localPlayerId];
  if (!local) return;
  if (!controlsReady) {
    controlsReady = true;
    focusGameCanvas();
  }
  renderer.draw(merged, localPlayerId, { yaw, pitch });
  if (blockPreview) {
    const selectedId = local.slots[local.selected] || 0;
    if (selectedId !== lastPreviewSelected) {
      const selectedInfo = itemInfo(selectedId);
      blockPreview.setBlock(selectedId, selectedInfo.color, selectedInfo.name);
      lastPreviewSelected = selectedId;
    }
  }
  fpsFrames++;
  const now = performance.now();
  if (now - lastFpsTime >= 500) {
    fps = fpsFrames * 1000 / (now - lastFpsTime);
    fpsFrames = 0;
    lastFpsTime = now;
  }
  // HUD writes are deliberately throttled; rewriting every inventory slot at 60 Hz can
  // cause layout churn without making health or hunger feel more responsive.
  if (now - lastUiUpdate >= 100) {
    ui.update(local, fps, merged.time);
    lastUiUpdate = now;
  }
});

// Attempt focus immediately after initialization. The first valid game frame above
// retries focus as well, covering slower worker startup and embedded play pages.
if (document.visibilityState === 'visible') requestAnimationFrame(focusGameCanvas);

// Hide the loading note once the local game has begun rendering.
statusElement.textContent = 'Generating your world…';
setTimeout(() => {
  fallback.classList.add('hidden');
}, 900);
