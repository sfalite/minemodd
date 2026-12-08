/** Browser entry point. Input/netcode run through the modd.io client SDK. */
import { controls, mergeSelf, playInWorker } from '@moddio/client/browser';
import { createRenderer } from './renderer.js';
import { createUI } from './ui.js';
import { createServerMenu } from './servers.js';
import { itemInfo } from './items.js';

type PlayerView = {
  x: number; y: number; z: number; yaw: number; pitch: number; name: string; health: number;
  slots: number[]; counts: number[]; selected: number; hunger: number; notice: string; noticeUntil: number;
  move: [number, number]; grounded: boolean; vx?: number; vy: number; vz?: number; mineProgress: number;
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
const previewHost = document.getElementById('block-preview');
const previewLabel = document.getElementById('preview-label') as HTMLSpanElement | null;
let previewCube = document.getElementById('preview-cube') as HTMLDivElement | null;
if (previewHost && !previewCube) {
  previewCube = document.createElement('div');
  previewCube.id = 'preview-cube';
  previewCube.style.cssText = 'width:48px;height:48px;flex:none;margin:9px 0 3px;border:2px solid #ffffff80;border-radius:5px;background:#67a94b;box-shadow:inset -9px -7px 0 #0002,inset 7px 6px 0 #ffffff25,0 3px 6px #0006;transform:rotate(-4deg);';
  previewHost.insertBefore(previewCube, previewLabel || null);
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

// The game runs in a sandboxed iframe. Do not gate gameplay on a separate activation
// flag: the old gate discarded valid input until the browser refocused the iframe, which
// made movement appear fixed only after switching tabs. Clicks focus the canvas, and
// returning to a tab clears stale held keys without pausing or locking the player.
function focusGameCanvas(): void {
  if (document.visibilityState !== 'visible') return;
  // Focus only the canvas here. Calling window.focus() from focus/visibility handlers
  // can compete with the modd.io parent frame and is not needed for keyboard events.
  try { canvas.focus({ preventScroll: true }); } catch { /* A user gesture will retry focus. */ }
}
function focusGameFrameFromGesture(): void {
  // Only request the embedded window focus from a real user gesture.
  try { window.focus(); } catch { /* The host browser may ignore embedded focus requests. */ }
  focusGameCanvas();
}
// Sandboxed game frames are not guaranteed to receive keyboard focus automatically.
// A genuine click is the reliable browser gesture for activating an embedded game;
// never rely on switching away from and back to the tab as an implicit focus fix.
let gameplayStarted = false;
// This is visual-only. It must not intercept the first real click: when a button
// overlay receives that click, some embedded browsers keep keyboard focus on the
// modd.io host page. Let the click land on the canvas so the iframe gets browser focus
// and the canvas mousedown can request pointer lock in the same user gesture.
const startOverlay = document.createElement('div');
startOverlay.id = 'moddcraft-start-overlay';
startOverlay.setAttribute('aria-hidden', 'true');
startOverlay.style.cssText = 'position:fixed;z-index:100000;left:50%;top:50%;transform:translate(-50%,-50%);display:flex;flex-direction:column;align-items:center;justify-content:center;gap:7px;min-width:235px;padding:17px 24px;border:1px solid #c7f59d;border-radius:12px;color:#f7ffef;background:rgba(15,27,19,.96);box-shadow:0 10px 40px #0009;font:900 15px system-ui,sans-serif;letter-spacing:.09em;pointer-events:none;';
const startLabel = document.createElement('span');
startLabel.textContent = 'CLICK TO PLAY';
const startHelp = document.createElement('span');
startHelp.textContent = 'WASD · SPACE · MOUSE';
startHelp.style.cssText = 'color:#c9d9c2;font-size:10px;font-weight:650;letter-spacing:.04em;';
startOverlay.append(startLabel, startHelp);
document.body.appendChild(startOverlay);
function startGameFromGesture(requestMouseCapture: boolean): void {
  if (!gameplayStarted) {
    gameplayStarted = true;
    startOverlay.remove();
  }
  focusGameFrameFromGesture();
  if (requestMouseCapture && !input.touch && document.pointerLockElement !== canvas) {
    try {
      const lockResult = canvas.requestPointerLock?.();
      if (lockResult && typeof (lockResult as Promise<void>).catch === 'function') {
        void (lockResult as Promise<void>).catch(() => { /* Mouse drag remains available. */ });
      }
    } catch { /* Pointer lock is optional; keyboard movement still works. */ }
  }
}
// Because the visual prompt has pointer-events:none, the first user click reaches
// the canvas itself. Activate the game from that trusted gesture; the following
// canvas mousedown handler can request pointer lock without requiring a second click.
canvas.addEventListener('pointerdown', () => {
  startGameFromGesture(false);
}, true);
// Prime canvas focus at startup and whenever the embedded frame regains focus.
requestAnimationFrame(focusGameCanvas);
window.addEventListener('focus', () => {
  lastMouseX = null;
  lastMouseY = null;
  focusGameCanvas();
  // Do not clear keyboardDown here: focus can fire between keydown and sampling.
  // blur/visibilitychange already clear keys safely.
});
window.addEventListener('pageshow', () => requestAnimationFrame(focusGameCanvas));
document.addEventListener('visibilitychange', () => {
  lastMouseX = null;
  lastMouseY = null;
  if (document.visibilityState !== 'visible') {
    keyboardDown.clear();
    rawMouseDown[0] = false;
    rawMouseDown[1] = false;
    rawMouseDown[2] = false;
  } else {
    // Some embedded browsers restore iframe focus one task after the tab is visible.
    requestAnimationFrame(focusGameCanvas);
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
  if (!input.touch && event.button === 0 && document.pointerLockElement !== canvas) {
    try { void canvas.requestPointerLock?.(); } catch { /* Drag-look remains available as a fallback. */ }
  }
});
document.addEventListener('pointerlockchange', () => {
  lastMouseX = null;
  lastMouseY = null;
  // Escape releases pointer lock; it should not require another click to resume WASD.
  if (document.pointerLockElement !== canvas) requestAnimationFrame(focusGameCanvas);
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
    const loweredKey = event.key.toLowerCase();
    if (!gameplayStarted && ['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(loweredKey)) {
      // If the frame already owns keyboard focus, the first movement key also starts the game.
      startGameFromGesture(false);
    }
    keyboardDown.add(loweredKey);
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

// Temporary runtime profiler: the old HUD called onFrame callback frequency "FPS",
// which is not the browser's actual requestAnimationFrame/render rate.
const profilerPanel = document.createElement('div');
profilerPanel.id = 'moddcraft-runtime-profiler';
profilerPanel.style.cssText = 'position:fixed;left:8px;bottom:78px;z-index:99999;max-width:min(94vw,620px);padding:7px 9px;border:1px solid #8ed8ff99;border-radius:5px;background:#06111de8;color:#e9f7ff;font:11px/1.45 ui-monospace,SFMono-Regular,Consolas,monospace;white-space:pre-wrap;pointer-events:none;text-shadow:0 1px 1px #000;';
profilerPanel.textContent = 'Moddcraft MP STABILITY C14 — profiler starting…';
document.body.appendChild(profilerPanel);

let fps = 0;
let rafFramesSinceSample = 0;
let stateFramesSinceSample = 0;
let simTicksSinceSample = 0;
let inputCallsSinceSample = 0;
let lastProfilerSampleAt = performance.now();
let stateRate = 0;
let simRate = 0;
let inputRate = 0;
let lastStateAt = performance.now();
let lastStateTick = -1;
let lastObservedSimTick = -1;
let lastDrawMs = 0;
let maxDrawMsSinceSample = 0;
let longTasksSinceSample = 0;
let maxLongTaskMsSinceSample = 0;
let readNetDiagnostics: () => string = () => 'NET telemetry unavailable';

try {
  const longTaskObserver = new PerformanceObserver((list) => {
    for (const entry of list.getEntries()) {
      longTasksSinceSample++;
      maxLongTaskMsSinceSample = Math.max(maxLongTaskMsSinceSample, entry.duration);
    }
  });
  longTaskObserver.observe({ entryTypes: ['longtask'] });
} catch {
  // Long-task entries are not supported in every embedded browser; other timings still work.
}

function sampleRuntimeProfiler(now: number): void {
  rafFramesSinceSample++;
  const elapsed = now - lastProfilerSampleAt;
  if (elapsed >= 500) {
    fps = rafFramesSinceSample * 1000 / elapsed;
    stateRate = stateFramesSinceSample * 1000 / elapsed;
    simRate = simTicksSinceSample * 1000 / elapsed;
    inputRate = inputCallsSinceSample * 1000 / elapsed;
    const stateAgeMs = now - lastStateAt;
    const perfWithMemory = performance as Performance & { memory?: { usedJSHeapSize?: number } };
    const heapBytes = perfWithMemory.memory?.usedJSHeapSize;
    const heapText = heapBytes ? `${(heapBytes / 1048576).toFixed(0)} MB` : 'n/a';
    profilerPanel.textContent =
      `MP STABILITY C14 | RAF ${fps.toFixed(0)} fps | SIM ${simRate.toFixed(0)} ticks/s | STATE ${stateRate.toFixed(0)}/s | INPUT ${inputRate.toFixed(0)}/s\n` +
      `DRAW ${lastDrawMs.toFixed(1)} ms (max ${maxDrawMsSinceSample.toFixed(1)} ms) | STATE AGE ${(stateAgeMs / 1000).toFixed(2)} s | TICK ${lastStateTick}\n` +
      `${readNetDiagnostics()}\n` +
      `LONG TASKS ${longTasksSinceSample} (max ${maxLongTaskMsSinceSample.toFixed(1)} ms) | JS HEAP ${heapText}`;
    rafFramesSinceSample = 0;
    stateFramesSinceSample = 0;
    simTicksSinceSample = 0;
    inputCallsSinceSample = 0;
    maxDrawMsSinceSample = 0;
    longTasksSinceSample = 0;
    maxLongTaskMsSinceSample = 0;
    lastProfilerSampleAt = now;
  }
  requestAnimationFrame(sampleRuntimeProfiler);
}
requestAnimationFrame(sampleRuntimeProfiler);

// Do not send meaningful input until the worker has produced the local player's
// first render state. This avoids losing the first key press during startup without
// flooding the room with a redundant input packet every frame.
let controlsReady = false;
const game = await playInWorker({
  input: () => {
    inputCallsSinceSample++;
    // Wait only for playInWorker to initialize; do not discard input using a stale
    // activation flag that can leave the player frozen after startup or tab switching.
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
controlsReady = true;

// The embedded HUD can now distinguish a render correction from an actual netcode
// desynchronization. Sample sparsely (twice per second) so inspect() cannot burden RAF.
readNetDiagnostics = () => {
  try {
    const inspectable = game as unknown as { inspect?: () => { report?: Record<string, unknown>; mode?: unknown } };
    const report = inspectable.inspect?.call(game)?.report;
    if (!report) return 'NET PING n/a | LEAD n/a | DESYNC n/a';
    const ping = typeof report.pingMs === 'number' ? `${Math.round(report.pingMs)} ms` : 'n/a';
    const lead = typeof report.leadMs === 'number' ? `${Math.round(report.leadMs)} ms` : 'n/a';
    const rawDesync = report.desync;
    let desync = 'n/a';
    if (typeof rawDesync === 'number' || typeof rawDesync === 'string') {
      desync = String(rawDesync);
    } else if (rawDesync && typeof rawDesync === 'object') {
      const counters = rawDesync as Record<string, unknown>;
      const agreed = counters.agreed ?? counters.ok ?? counters.matches;
      const disagreed = counters.disagreed ?? counters.mismatches;
      if (agreed !== undefined || disagreed !== undefined) {
        desync = `${String(agreed ?? '?')}/${String(disagreed ?? '?')}`;
      } else {
        desync = 'details';
      }
    }
    return `NET PING ${ping} | LEAD ${lead} | DESYNC ${desync}`;
  } catch {
    return 'NET telemetry unavailable';
  }
};

game.onFrame(({ state, self }) => {
  const merged = mergeSelf(state, self, 'players', localPlayerId) as unknown as RenderState | null;
  if (!merged || !merged.players) return;
  const local = merged.players[localPlayerId];
  if (!local) return;
  const receivedAt = performance.now();
  stateFramesSinceSample++;
  lastStateAt = receivedAt;
  lastStateTick = Number(merged.time) || 0;
  if (lastObservedSimTick >= 0) {
    const tickDelta = lastStateTick - lastObservedSimTick;
    if (tickDelta > 0 && tickDelta < 1000) simTicksSinceSample += tickDelta;
  }
  lastObservedSimTick = lastStateTick;
  // modd.io onFrame already supplies an interpolated state every display frame.
  // Draw it here directly instead of scheduling a second RAF that can render a
  // one-frame-stale snapshot beside the SDK's own interpolation loop.
  const drawStartedAt = performance.now();
  renderer.draw(merged, localPlayerId, { yaw, pitch });
  lastDrawMs = performance.now() - drawStartedAt;
  maxDrawMsSinceSample = Math.max(maxDrawMsSinceSample, lastDrawMs);

  const selectedId = local.slots[local.selected] || 0;
  if (selectedId !== lastPreviewSelected) {
    const selectedInfo = itemInfo(selectedId);
    if (previewLabel) previewLabel.textContent = selectedInfo.name.length > 17 ? `${selectedInfo.name.slice(0, 16)}…` : selectedInfo.name;
    if (previewCube) previewCube.style.backgroundColor = selectedInfo.color;
    lastPreviewSelected = selectedId;
  }
  const now = performance.now();
  // HUD writes are deliberately throttled; rewriting every inventory slot at 60 Hz can
  // cause layout churn without making health or hunger feel more responsive.
  if (now - lastUiUpdate >= 100) {
    ui.update(local, fps, merged.time);
    lastUiUpdate = now;
  }
});

// Hide the loading note once the local game has begun rendering.
statusElement.textContent = 'Generating your world…';
setTimeout(() => {
  fallback.classList.add('hidden');
}, 900);
