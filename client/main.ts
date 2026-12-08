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
type TimedRenderState = { state: RenderState; receivedAt: number };

let previousRenderState: TimedRenderState | null = null;
let latestRenderState: TimedRenderState | null = null;

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value));
}

function angleDelta(from: number, to: number): number {
  return ((to - from + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
}

function cloneRenderState(state: RenderState): RenderState {
  const players: Record<string, PlayerView> = {};
  for (const [id, player] of Object.entries(state.players)) {
    players[id] = {
      ...player,
      move: [player.move[0], player.move[1]],
      slots: [...player.slots],
      counts: [...player.counts],
    };
  }
  return {
    ...state,
    players,
    drops: state.drops.map((drop) => ({ ...drop })),
    chunkVersions: [...state.chunkVersions],
  };
}

function interpolateRenderState(previous: RenderState, current: RenderState, alpha: number): RenderState {
  const t = clamp01(alpha);
  const players: Record<string, PlayerView> = {};
  for (const [id, nowPlayer] of Object.entries(current.players)) {
    const oldPlayer = previous.players[id];
    if (!oldPlayer) {
      players[id] = { ...nowPlayer, move: [...nowPlayer.move] as [number, number] };
      continue;
    }
    const dx = nowPlayer.x - oldPlayer.x;
    const dy = nowPlayer.y - oldPlayer.y;
    const dz = nowPlayer.z - oldPlayer.z;
    // Never tween a genuine respawn/teleport across the map; treat it as a new pose.
    if (Math.hypot(dx, dy, dz) > 1.8) {
      players[id] = { ...nowPlayer, move: [...nowPlayer.move] as [number, number] };
      continue;
    }
    players[id] = {
      ...nowPlayer,
      x: oldPlayer.x + dx * t,
      y: oldPlayer.y + dy * t,
      z: oldPlayer.z + dz * t,
      yaw: oldPlayer.yaw + angleDelta(oldPlayer.yaw, nowPlayer.yaw) * t,
      pitch: oldPlayer.pitch + (nowPlayer.pitch - oldPlayer.pitch) * t,
      move: [...nowPlayer.move] as [number, number],
    };
  }

  const previousDrops = new Map(previous.drops.map((drop) => [drop.id, drop]));
  const drops = current.drops.map((drop) => {
    const oldDrop = previousDrops.get(drop.id);
    if (!oldDrop || Math.hypot(drop.x - oldDrop.x, drop.y - oldDrop.y, drop.z - oldDrop.z) > 2.5) return { ...drop };
    return {
      ...drop,
      x: oldDrop.x + (drop.x - oldDrop.x) * t,
      y: oldDrop.y + (drop.y - oldDrop.y) * t,
      z: oldDrop.z + (drop.z - oldDrop.z) * t,
    };
  });
  return { ...current, players, drops };
}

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

// Never force focus during page loading: modd.io embeds the game in a sandboxed iframe,
// where programmatic focus without a genuine click is rejected by the browser. The start
// button or a pointer-down inside the world provides a real user activation.
let startOverlay = document.getElementById('start-overlay') as HTMLButtonElement | null;
let startTitle: HTMLSpanElement | null = null;
let startHelp: HTMLSpanElement | null = null;
if (!startOverlay) {
  startOverlay = document.createElement('button');
  startOverlay.id = 'start-overlay';
  startOverlay.type = 'button';
  startOverlay.setAttribute('aria-label', 'Start Moddcraft and enable controls');
  startOverlay.style.cssText = 'position:fixed;z-index:20;left:50%;top:50%;transform:translate(-50%,-50%);display:flex;flex-direction:column;align-items:center;gap:7px;padding:17px 24px;min-width:230px;border:1px solid #c7f59d;border-radius:12px;color:#f7ffef;background:rgba(15,27,19,.94);box-shadow:0 10px 40px #0009;cursor:pointer;font:900 15px system-ui,sans-serif;letter-spacing:.09em;pointer-events:auto;';
  startTitle = document.createElement('span');
  startTitle.textContent = 'CLICK TO PLAY';
  startHelp = document.createElement('span');
  startHelp.textContent = 'WASD · SPACE · MOUSE';
  startHelp.style.cssText = 'color:#c9d9c2;font-size:10px;font-weight:650;letter-spacing:.04em;';
  startOverlay.append(startTitle, startHelp);
  document.body.appendChild(startOverlay);
} else {
  startTitle = startOverlay.querySelector('span');
  startHelp = startOverlay.querySelectorAll('span')[1] || null;
}
let gameActivated = false;
let needsResumeActivation = false;
function showResumePrompt(): void {
  if (!needsResumeActivation || !gameActivated || document.visibilityState !== 'visible') return;
  gameActivated = false;
  needsResumeActivation = false;
  if (startTitle) startTitle.textContent = 'CLICK TO RESUME';
  if (startHelp) startHelp.textContent = 'WASD · SPACE · MOUSE';
  startOverlay?.classList.remove('hidden');
}
function activateGame(): void {
  if (document.visibilityState !== 'visible') return;
  gameActivated = true;
  needsResumeActivation = false;
  if (startTitle) startTitle.textContent = 'CLICK TO PLAY';
  startOverlay?.classList.add('hidden');
  // Called only by an actual pointer or keyboard gesture, not during page load.
  try { canvas.focus({ preventScroll: true }); } catch { /* Native pointer interaction still focuses the game frame. */ }
}
startOverlay?.addEventListener('click', () => {
  activateGame();
  if (!input.touch && document.pointerLockElement !== canvas) {
    try { void canvas.requestPointerLock?.(); } catch { /* Mouse drag remains available. */ }
  }
});
canvas.addEventListener('pointerdown', activateGame);
window.addEventListener('focus', () => {
  lastMouseX = null;
  lastMouseY = null;
  showResumePrompt();
});
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') {
    lastMouseX = null;
    lastMouseY = null;
    showResumePrompt();
  } else {
    if (gameActivated) needsResumeActivation = true;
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
  if (!input.touch && event.button === 0 && document.pointerLockElement !== canvas) {
    try { void canvas.requestPointerLock?.(); } catch { /* Drag-look remains available as a fallback. */ }
  }
});
document.addEventListener('pointerlockchange', () => {
  lastMouseX = null;
  lastMouseY = null;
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
    if (['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(event.key.toLowerCase())) activateGame();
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
  if (gameActivated) needsResumeActivation = true;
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
profilerPanel.textContent = 'Moddcraft runtime profiler starting…';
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
      `RAF ${fps.toFixed(0)} fps | SIM ${simRate.toFixed(0)} ticks/s | STATE ${stateRate.toFixed(0)}/s | INPUT ${inputRate.toFixed(0)}/s\n` +
      `DRAW ${lastDrawMs.toFixed(1)} ms (max ${maxDrawMsSinceSample.toFixed(1)} ms) | STATE AGE ${(stateAgeMs / 1000).toFixed(2)} s | TICK ${lastStateTick}\n` +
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
    // In the modd.io sandbox the iframe may not have keyboard focus on first load.
    // Keep gameplay input neutral until an actual click/key gesture activates it.
    if (!controlsReady || !gameActivated) {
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

  // Keep the latest two immutable snapshots. Rendering is now driven by RAF below,
  // instead of only drawing when the SDK emits a state frame (which can run slower
  // than the browser's 75 FPS and makes movement visibly step between positions).
  const snapshot = cloneRenderState(merged);
  if (latestRenderState && receivedAt - latestRenderState.receivedAt < 120) {
    previousRenderState = latestRenderState;
  } else {
    previousRenderState = null;
  }
  latestRenderState = { state: snapshot, receivedAt };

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

let renderErrorLogged = false;
function renderSmoothFrame(now: number): void {
  try {
    const latest = latestRenderState;
    if (latest) {
    let frameState = latest.state;
    const previous = previousRenderState;
    let discontinuity = false;
    if (previous) {
      const interval = latest.receivedAt - previous.receivedAt;
      if (interval > 0 && interval < 120) {
        // A one-state interpolation buffer creates smooth in-between poses even
        // when state callbacks arrive at 30/40 Hz while the browser renders at 75 Hz.
        const renderTime = now - interval;
        const alpha = clamp01((renderTime - previous.receivedAt) / interval);
        frameState = interpolateRenderState(previous.state, latest.state, alpha);
      }
      const before = previous.state.players[localPlayerId];
      const current = latest.state.players[localPlayerId];
      if (before && current && Math.hypot(current.x - before.x, current.y - before.y, current.z - before.z) > 1.8) {
        discontinuity = true;
      }
    }

    // Extrapolate only the local predicted player by the fraction of a frame since
    // the latest snapshot. This removes a tiny hold without smoothing away input.
    const localCurrent = latest.state.players[localPlayerId];
    const localFrame = frameState.players[localPlayerId];
    if (localCurrent && localFrame) {
      const extrapolation = discontinuity ? 0 : Math.max(0, Math.min(0.018, (now - latest.receivedAt) / 1000));
      frameState = {
        ...frameState,
        players: {
          ...frameState.players,
          [localPlayerId]: {
            ...localFrame,
            x: localCurrent.x + (localCurrent.vx || 0) * extrapolation,
            y: localCurrent.y + localCurrent.vy * extrapolation - 0.5 * 28 * extrapolation * extrapolation,
            z: localCurrent.z + (localCurrent.vz || 0) * extrapolation,
            yaw,
            pitch,
          },
        },
      };
    }

      const drawStartedAt = performance.now();
      renderer.draw(frameState, localPlayerId, { yaw, pitch });
      lastDrawMs = performance.now() - drawStartedAt;
      maxDrawMsSinceSample = Math.max(maxDrawMsSinceSample, lastDrawMs);
    }
  } catch (error) {
    if (!renderErrorLogged) {
      renderErrorLogged = true;
      console.error('Moddcraft render loop error:', error);
    }
  } finally {
    // Keep scheduling the next visual frame even if one draw fails.
    requestAnimationFrame(renderSmoothFrame);
  }
}
requestAnimationFrame(renderSmoothFrame);

// Focus is only requested from the visible start button or a real pointer interaction.

// Hide the loading note once the local game has begun rendering.
statusElement.textContent = 'Generating your world…';
setTimeout(() => {
  fallback.classList.add('hidden');
}, 900);
