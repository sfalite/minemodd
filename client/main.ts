/** Browser entry point. Input/netcode run through the modd.io client SDK. */
import { controls, playInWorker } from '@moddio/client/browser';
import { createRenderer } from './renderer.js';
import { createUI } from './ui.js';
import { createServerMenu } from './servers.js';
import { itemInfo } from './items.js';
import { unlockGameAudio, playSfx, setGameAudioMuted } from './audio.js';
import { sendScreenEvent } from './screen-machine.js';
import { createVoxolithWebGpuHost } from './voxolith-webgpu-host.js';
import { registerVoxolithHost, setVoxolithEnabled, getVoxolithHostStatus } from './voxolith-bridge.js';

type PlayerView = {
  x: number; y: number; z: number; yaw: number; pitch: number; name: string; health: number; hurtTicks: number; dead?: boolean;
  slots: number[]; counts: number[]; selected: number; hunger: number; xp: number; jumpSerial?: number;
  craftSlots: number[]; craftCounts: number[]; craftingTableOpen?: boolean; notice: string; noticeUntil: number;
  move: [number, number]; grounded: boolean; vx?: number; vy: number; vz?: number; mineProgress: number; mineX?: number; mineY?: number; mineZ?: number; mineBlock?: number; air?: number;
};
type DropView = { id: number; item: number; count?: number; x: number; y: number; z: number; age: number };
type AnimalView = { id: number; kind: 'pig' | 'sheep' | 'cow' | 'chicken' | 'rabbit' | 'fox' | 'wolf' | 'deer'; x: number; y: number; z: number; yaw: number; dirX: number; dirZ: number; speed: number; hurtTicks: number };
type BreakEventView = { id: number; x: number; y: number; z: number; block: number; time: number };
type RenderState = { worldSeed: number; modifiedChunks: Record<string, Record<string, number>>; chunkVersions: Record<string, number>; players: Record<string, PlayerView>; drops: DropView[]; animals: AnimalView[]; breakEvents?: BreakEventView[]; time: number };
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

// Attempt the native WebGPU compatibility path by default; Three.js/WebGL remains the
// fallback, and the host is isolated so failed adapter/device initialization never blocks boot.
let webGpuTerrainRequested = false;
let webGpuStatusUpdatedAt = -10000;
let voxolithHostInitialized = false;
const webGpuStatusPanel = document.createElement('div');
webGpuStatusPanel.id = 'moddcraft-webgpu-status';
webGpuStatusPanel.style.cssText = 'position:fixed;right:12px;top:118px;z-index:99990;max-width:min(430px,92vw);padding:9px 10px;border:1px solid #80cfff88;border-radius:6px;background:#06121eee;color:#e8f8ff;font:11px/1.45 ui-monospace,SFMono-Regular,Consolas,monospace;white-space:pre-wrap;pointer-events:none;display:none;box-shadow:0 4px 18px #0007;';
const webGpuStatusText = document.createElement('div');
webGpuStatusText.textContent = 'WebGPU/Voxolith experimental hybrid renderer';
const webGpuRetryButton = document.createElement('button');
webGpuRetryButton.type = 'button';
webGpuRetryButton.textContent = 'Tentar WebGPU novamente';
webGpuRetryButton.style.cssText = 'display:block;margin-top:7px;padding:5px 8px;border:1px solid #80cfff99;border-radius:4px;background:#123047;color:#e8f8ff;font:inherit;font-weight:700;pointer-events:auto;cursor:pointer;';
webGpuStatusPanel.append(webGpuStatusText, webGpuRetryButton);
document.body.appendChild(webGpuStatusPanel);
function setWebGpuStatusText(message: string): void { webGpuStatusText.textContent = message; }
function retryWebGpuFromGesture(): void {
  webGpuTerrainRequested = true;
  webGpuStatusPanel.style.display = 'block';
  setWebGpuStatusText('Retrying WebGPU from a user interaction… The WebGL scene remains available until validation completes.');
  // Toggle off/on so a failed device is fully reset before the user-gesture retry.
  setVoxolithEnabled(false);
  setVoxolithEnabled(true);
  webGpuStatusUpdatedAt = -10000;
}
webGpuRetryButton.addEventListener('click', retryWebGpuFromGesture);
try {
  registerVoxolithHost(createVoxolithWebGpuHost(canvas));
  voxolithHostInitialized = true;
  const webGpuPreference = new URLSearchParams(window.location.search).get('webgpu');
  const gpuNavigator = navigator as Navigator & { gpu?: unknown; deviceMemory?: number };
  const coarsePointerForGpu = window.matchMedia?.('(pointer: coarse)').matches ?? false;
  const hardwareThreadsForGpu = Math.max(1, Number(gpuNavigator.hardwareConcurrency) || 4);
  const deviceMemoryForGpu = Number(gpuNavigator.deviceMemory) || 0;
  const viewportPixelsForGpu = Math.max(1, window.innerWidth) * Math.max(1, window.innerHeight);
  // Voxolith is an expensive experimental path: activate it automatically only when both
  // system resources and browser WebGPU access look strong enough. Unknown memory is treated
  // conservatively. A manual F8/button retry still lets the user test it explicitly.
  const strongGpuDevice = !coarsePointerForGpu && hardwareThreadsForGpu >= 8 &&
    (deviceMemoryForGpu >= 8 || (deviceMemoryForGpu === 0 && hardwareThreadsForGpu >= 12)) &&
    viewportPixelsForGpu <= 5_200_000;
  // Explicit query override is useful to diagnose a capable WebGPU browser whose device
  // heuristics are unavailable. Automatic selection remains conservative for weak hardware.
  const forceWebGpuFromUrl = webGpuPreference === '1';
  const nativeWebGpuAvailable = !!gpuNavigator.gpu && window.isSecureContext;
  renderer.setThreeWebGPUFallbackAllowed(webGpuPreference !== '0' && (strongGpuDevice || forceWebGpuFromUrl));
  if (webGpuPreference !== '0' && (strongGpuDevice || forceWebGpuFromUrl) && nativeWebGpuAvailable) {
    webGpuTerrainRequested = true;
    webGpuStatusPanel.style.display = 'block';
    setWebGpuStatusText('Checking WebGPU access… Three.js stays visible until WebGPU terrain is validated.');
    setVoxolithEnabled(true);
  } else {
    // Do not auto-switch a weaker device to the experimental scene. The stable WebGL path
    // remains primary, with quality tier and internal resolution controlled by the Settings panel.
    webGpuTerrainRequested = false;
    webGpuStatusPanel.style.display = 'none';
    setVoxolithEnabled(false);
  }
} catch (error) {
  // Optional WebGPU host must never prevent the regular WebGL game from starting.
  webGpuStatusPanel.style.display = 'block';
  setWebGpuStatusText(`WebGPU host could not start: ${error instanceof Error ? error.message : String(error)}. Three.js/WebGL remains active.`);
  webGpuRetryButton.disabled = true;
  webGpuRetryButton.style.opacity = '0.55';
  console.warn('Moddcraft: experimental WebGPU host could not be registered; using WebGL.', error);
}

const input = controls(canvas);
// Use direct browser input for desktop as a fallback to the SDK controls listeners.
// Camera-look already uses raw browser events; movement/mining should use the same reliable path.
const keyboardDown = new Set<string>();
const rawMouseDown = [false, false, false];
// Track real touch-stick contacts separately so stale SDK key state cannot move a desktop player after tab resume.
const touchJoystickPointers = new Set<number>();
let resumeNeutralInput = false;
let inputHeartbeat = 0;
let lastHeartbeatAt = performance.now();
let lastInputMoveX = 0;
let lastInputMoveY = 0;
let focusRecoveryGeneration = 0;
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
let inventoryActionSequence = 0;
let placeActionSequence = 0;
let dropActionSequence = 0;
let dropMode = 0; // 0 = drop one unit; 1 = drop the full selected stack (Shift+G).
let lastPlaceActionActive = false;
let lastSeenJumpSerial = -1;
let lastMineActionActive = false;
let lastMineSoundAt = -10000;
let inventoryActionFrom = 0;
let inventoryActionTo = 0;
let inventoryActionMode = 0;
let interactSequence = 0;
let closeCraftSequence = 0;
let respawnSequence = 0;
let thirdPersonMode = false;
let localDead = false;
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
  const active = document.activeElement;
  const typing = active instanceof HTMLInputElement || active instanceof HTMLTextAreaElement ||
    (active instanceof HTMLElement && active.isContentEditable);
  // Never steal focus from text entry or an open in-game dialog.
  if (typing || document.querySelector('.panel:not(.hidden)')) return;
  // Some embedded browsers restore the top-level tab before restoring this iframe.
  // Ask for this frame's focus as well as the canvas; browsers may ignore it, so retries remain bounded.
  try {
    if (!document.hasFocus()) window.focus();
  } catch { /* The host browser may ignore focus outside a user gesture. */ }
  try { canvas.focus({ preventScroll: true }); } catch { /* A user gesture can retry focus. */ }
}
function scheduleFocusRecovery(): void {
  const generation = ++focusRecoveryGeneration;
  // Embedded pages can regain top-level visibility before the modd.io iframe is focusable.
  // Retry for a short bounded window instead of relying on a single animation frame.
  for (const delay of [0, 50, 150, 350, 700, 1200, 2000]) {
    window.setTimeout(() => {
      if (generation !== focusRecoveryGeneration || document.visibilityState !== 'visible') return;
      focusGameCanvas();
    }, delay);
  }
}
function focusGameFrameFromGesture(): void {
  // Only request the embedded window focus from a real user gesture.
  try { window.focus(); } catch { /* The host browser may ignore embedded focus requests. */ }
  focusGameCanvas();
}
function clearHeldInputForFocusLoss(): void {
  keyboardDown.clear();
  rawMouseDown[0] = false;
  rawMouseDown[1] = false;
  rawMouseDown[2] = false;
  lastPlaceActionActive = false;
  lastSeenJumpSerial = -1;
  lastMineActionActive = false;
  touchJoystickPointers.clear();
  touchMine = false;
  touchPlace = false;
  touchJump = false;
  jumpLatchUntil = 0;
  craftAction = 0;
  // The first SDK sample after blur/visibility loss sends a neutral state before new movement.
  resumeNeutralInput = true;
  lastMouseX = null;
  lastMouseY = null;
}
// The game runs in a sandboxed iframe. Do not gate gameplay on a separate activation
// flag: a previous gate discarded valid input until the browser refocused the iframe.
// The prompt is visual only; it never intercepts the first actual click.
let gameplayStarted = false;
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
  // Howler's WebAudio context must be unlocked by a real browser gesture.
  unlockGameAudio();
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
// A touch on the left half is the SDK's virtual movement stick. Track its lifetime so
// the SDK's keyboard fallback cannot leave stale movement after focus loss.
canvas.addEventListener('pointerdown', (event) => {
  if (event.pointerType === 'touch' && event.clientX < window.innerWidth * 0.5) {
    touchJoystickPointers.add(event.pointerId);
  }
  startGameFromGesture(false);
}, true);
function releaseTouchJoystick(event: PointerEvent): void {
  touchJoystickPointers.delete(event.pointerId);
}
window.addEventListener('pointerup', releaseTouchJoystick);
window.addEventListener('pointercancel', releaseTouchJoystick);
window.addEventListener('blur', clearHeldInputForFocusLoss);
document.addEventListener('visibilitychange', () => {
  setGameAudioMuted(document.visibilityState !== 'visible');
  if (document.visibilityState !== 'visible') {
    clearHeldInputForFocusLoss();
  } else {
    lastMouseX = null;
    lastMouseY = null;
    scheduleFocusRecovery();
  }
});
window.addEventListener('keydown', (event) => { if (event.key === 'Escape' && !settingsPanel.classList.contains('hidden')) closeSettings(); });
window.addEventListener('focus', () => {
  lastMouseX = null;
  lastMouseY = null;
  scheduleFocusRecovery();
});
window.addEventListener('pageshow', () => scheduleFocusRecovery());
window.addEventListener('pagehide', clearHeldInputForFocusLoss);
scheduleFocusRecovery();

const ui = createUI(
  (slot) => { selectedSlot = slot; },
  // Quick-craft buttons must keep the panel open and allow repeated crafting.
  (recipe) => {
    if (!ui.isCraftOpen()) ui.setCraftOpen(true);
    craftAction = recipe;
  },
  (from, to, mode = 0) => {
    inventoryActionFrom = from;
    inventoryActionTo = to;
    inventoryActionMode = mode ? 1 : 0;
    inventoryActionSequence = (inventoryActionSequence + 1) & 0xff;
  },
  () => { closeCraftSequence = (closeCraftSequence + 1) & 0xff; },
  () => { respawnSequence = (respawnSequence + 1) & 0xff; },
);
const serverMenu = createServerMenu(() => ui.setCraftOpen(false));

const settingsToggle = document.getElementById('settings-toggle') as HTMLButtonElement;
const settingsPanel = document.getElementById('settings-panel') as HTMLElement;
const settingsClose = document.getElementById('settings-close') as HTMLButtonElement;
const qualityControl = document.getElementById('graphics-quality') as HTMLSelectElement;
const resolutionControl = document.getElementById('graphics-resolution') as HTMLInputElement;
const resolutionValue = document.getElementById('resolution-value') as HTMLOutputElement;
const shadowsControl = document.getElementById('graphics-shadows') as HTMLInputElement;
const reflectionsControl = document.getElementById('graphics-reflections') as HTMLInputElement;
const postFxControl = document.getElementById('graphics-postfx') as HTMLInputElement;
const texturesControl = document.getElementById('graphics-textures') as HTMLInputElement;
const GRAPHICS_STORAGE_KEY = 'moddcraft.graphics-settings.v1';
function restoreSavedGraphicsSettings(): void {
  try {
    const raw = localStorage.getItem(GRAPHICS_STORAGE_KEY);
    if (!raw) return;
    const saved = JSON.parse(raw) as Record<string, unknown>;
    if (typeof saved.qualityTier === 'number' && Number.isFinite(saved.qualityTier)) {
      qualityControl.value = String(Math.max(0, Math.min(2, Math.trunc(saved.qualityTier))));
    }
    if (typeof saved.resolutionScale === 'number' && Number.isFinite(saved.resolutionScale)) {
      const percent = Math.round(Math.max(0.5, Math.min(1.5, saved.resolutionScale)) * 100 / 10) * 10;
      resolutionControl.value = String(Math.max(50, Math.min(150, percent)));
    }
    if (typeof saved.textures === 'boolean') texturesControl.checked = saved.textures;
    if (typeof saved.shadows === 'boolean') shadowsControl.checked = saved.shadows;
    if (typeof saved.reflections === 'boolean') reflectionsControl.checked = saved.reflections;
    if (typeof saved.postProcessing === 'boolean') postFxControl.checked = saved.postProcessing;
  } catch { /* Browser storage may be unavailable; use the visible default Settings. */ }
}
function applyManualGraphicsSettings(save = true): void {
  const qualityTier = Number(qualityControl.value);
  const resolutionScale = Number(resolutionControl.value) / 100;
  const shadows = shadowsControl.checked;
  const reflections = reflectionsControl.checked;
  const postProcessing = postFxControl.checked;
  const textures = texturesControl.checked;
  resolutionValue.value = `${resolutionControl.value}%`;
  renderer.setGraphicsSettings({ qualityTier, resolutionScale, shadows, reflections, postProcessing, textures });
  if (save) {
    try {
      localStorage.setItem(GRAPHICS_STORAGE_KEY, JSON.stringify({ qualityTier, resolutionScale, shadows, reflections, postProcessing, textures }));
    } catch { /* Settings still apply for this session when storage is blocked. */ }
  }
}
restoreSavedGraphicsSettings();
function closeSettings(): void { settingsPanel.classList.add('hidden'); settingsToggle.classList.remove('active'); settingsToggle.setAttribute('aria-expanded', 'false'); }
settingsToggle.addEventListener('click', () => {
  const opening = settingsPanel.classList.contains('hidden');
  settingsPanel.classList.toggle('hidden', !opening);
  settingsToggle.classList.toggle('active', opening);
  settingsToggle.setAttribute('aria-expanded', String(opening));
  if (opening) { ui.setCraftOpen(false); canvas.blur(); }
});
settingsClose.addEventListener('click', closeSettings);
for (const control of [qualityControl, resolutionControl, shadowsControl, reflectionsControl, postFxControl, texturesControl]) {
  control.addEventListener('input', () => applyManualGraphicsSettings(true));
  control.addEventListener('change', () => applyManualGraphicsSettings(true));
}
// Apply the saved Settings before the first match/render frame. There is no FPS-driven rewrite;
// only a player edit or this startup restore can change the selected graphics options.
applyManualGraphicsSettings(false);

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
  // Never re-capture the mouse while a UI panel is open, even if the player clicks outside it.
  if (document.querySelector('.panel:not(.hidden)')) return;
  if (!input.touch && event.button === 0 && document.pointerLockElement !== canvas) {
    try { void canvas.requestPointerLock?.(); } catch { /* Drag-look remains available as a fallback. */ }
  }
});
document.addEventListener('pointerlockchange', () => {
  lastMouseX = null;
  lastMouseY = null;
  // Escape releases pointer lock; it should not require another click to resume WASD.
  if (document.pointerLockElement !== canvas) scheduleFocusRecovery();
});
document.addEventListener('mousemove', (event) => {
  // Inventory/server panels must own the mouse: dragging between slots must never rotate the world.
  if (document.querySelector('.panel:not(.hidden)')) {
    lastMouseX = null;
    lastMouseY = null;
    return;
  }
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
    unlockGameAudio();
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
  if (!isTyping && event.code === 'F8' && !event.repeat && voxolithHostInitialized) {
    event.preventDefault();
    webGpuTerrainRequested = !webGpuTerrainRequested;
    webGpuStatusPanel.style.display = webGpuTerrainRequested ? 'block' : 'none';
    if (webGpuTerrainRequested) {
      setVoxolithEnabled(true);
      setWebGpuStatusText('Starting WebGPU preview…\nThree.js stays visible until WebGPU has rendered multiple valid frames with current visible chunks.');
    } else {
      setVoxolithEnabled(false);
      setWebGpuStatusText('WebGPU terrain disabled; Three.js/WebGL active.');
    }
    webGpuStatusUpdatedAt = -10000;
    return;
  }
  if (!isTyping && (event.key === 'v' || event.key === 'V') && !event.repeat) {
    event.preventDefault();
    thirdPersonMode = !thirdPersonMode;
    statusElement.textContent = thirdPersonMode ? 'Third person (V to switch)' : 'First person (V to switch)';
    return;
  }
  if (!isTyping && (event.key === 'm' || event.key === 'M') && !event.repeat) {
    event.preventDefault();
    if (serverMenu.isOpen()) sendScreenEvent('CLOSE_MENU'); else sendScreenEvent('OPEN_MENU');
    serverMenu.toggle();
    return;
  }
  if ((event.key === 'Escape' || event.key === 'Esc') && serverMenu.isOpen()) {
    event.preventDefault();
    sendScreenEvent('CLOSE_MENU');
    serverMenu.close();
    return;
  }
  const panelHasFocus = target instanceof HTMLElement && !!target.closest('.panel:not(.hidden)');
  if ((event.key === 'g' || event.key === 'G') && !isTyping && !panelHasFocus && !event.repeat) {
    event.preventDefault();
    dropMode = event.shiftKey ? 1 : 0;
    dropActionSequence = (dropActionSequence + 1) & 0xff;
    return;
  }
  if ((event.key === 'e' || event.key === 'E') && !isTyping && !panelHasFocus) {
    if (!event.repeat) {
      event.preventDefault();
      if (ui.isCraftOpen()) {
        sendScreenEvent('CLOSE_INVENTORY');
        ui.setCraftOpen(false);
      } else {
        sendScreenEvent('OPEN_INVENTORY');
        ui.setCraftOpen(true);
        // Ask the authoritative simulation what block the crosshair targets. If it is
        // a crafting table, the same inventory switches to its 3×3 grid on the next state.
        interactSequence = (interactSequence + 1) & 0xff;
      }
    }
  }
  if (event.key === ' ' || event.key.startsWith('Arrow')) event.preventDefault();
}, true);
document.addEventListener('keyup', (event) => {
  keyboardDown.delete(event.key.toLowerCase());
  if (event.code === 'Space') keyboardDown.delete(' ');
}, true);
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
    unlockGameAudio();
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
profilerPanel.textContent = 'Moddcraft ALPHA.60 — WebGPU embedding diagnostics and retry';
// The runtime profiler is intentionally detached: the player-facing lower-left HUD was removed.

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
      `ALPHA.60 | RAF ${fps.toFixed(0)} fps | SIM ${simRate.toFixed(0)} ticks/s | STATE ${stateRate.toFixed(0)}/s | INPUT ${inputRate.toFixed(0)}/s\n` +
      `FOCUS ${document.hasFocus() ? 'yes' : 'no'} / ${document.activeElement === canvas ? 'canvas' : (document.activeElement as HTMLElement | null)?.tagName || 'none'} | MOVE ${lastInputMoveX},${lastInputMoveY} | NEUTRAL ${resumeNeutralInput ? 'pending' : 'no'}\n` +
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

// Send neutral input only until the worker API is initialized. Physical keys pressed
// during loading remain buffered in keyboardDown and are read as soon as it is ready.
let controlsReady = false;
// Send changed controls immediately, without adaptive future input lead. The sim uses the SDK world predictor.
const game = await playInWorker({
  inputLead: false,
  input: () => {
    inputCallsSinceSample++;
    const inputNow = performance.now();
    // A tiny heartbeat makes a silent/backgrounded client distinguishable from a held key.
    // Inputs normally send only on change, so this changes the packet every 250 ms while active.
    if (inputNow - lastHeartbeatAt >= 250) {
      inputHeartbeat = (inputHeartbeat + 1) & 0xffff;
      lastHeartbeatAt = inputNow;
    }
    // Wait only for playInWorker to initialize; do not discard input using a stale
    // activation flag that can leave the player frozen after startup or tab switching.
    if (!controlsReady) {
      resumeNeutralInput = false;
      return {
        move: [0, 0],
        look: [0, 0],
        selected: 0,
        craft: 0,
        heartbeat: inputHeartbeat,
        placeAction: placeActionSequence,
        dropAction: dropActionSequence,
        dropMode,
        interact: interactSequence,
        closeCraft: closeCraftSequence,
        inventoryAction: inventoryActionSequence,
        inventoryFrom: inventoryActionFrom,
        inventoryTo: inventoryActionTo,
        inventoryMode: inventoryActionMode,
        respawn: respawnSequence,
        buttons: { jump: false, mine: false, place: false },
      };
    }
    if (resumeNeutralInput) {
      resumeNeutralInput = false;
      craftAction = 0;
      lastInputMoveX = 0;
      lastInputMoveY = 0;
      renderer.setHandAction(false);
      return {
        move: [0, 0],
        look: [Math.round(yaw * 1000), Math.round(pitch * 1000)],
        selected: selectedSlot,
        craft: 0,
        heartbeat: inputHeartbeat,
        placeAction: placeActionSequence,
        dropAction: dropActionSequence,
        dropMode,
        interact: interactSequence,
        closeCraft: closeCraftSequence,
        inventoryAction: inventoryActionSequence,
        inventoryFrom: inventoryActionFrom,
        inventoryTo: inventoryActionTo,
        inventoryMode: inventoryActionMode,
        respawn: respawnSequence,
        buttons: { jump: false, mine: false, place: false },
      };
    }
    const [sdkMx, sdkMy] = input.move();
    const rawMx = (keyboardDown.has('d') || keyboardDown.has('arrowright') ? 1 : 0) -
      (keyboardDown.has('a') || keyboardDown.has('arrowleft') ? 1 : 0);
    const rawMy = (keyboardDown.has('s') || keyboardDown.has('arrowdown') ? 1 : 0) -
      (keyboardDown.has('w') || keyboardDown.has('arrowup') ? 1 : 0);
    // Use keyboard state on desktop. Use the SDK move vector only while an actual
    // left-side touch contact is active; this prevents stale SDK keys from surviving blur.
    const hasRawMovement = rawMx !== 0 || rawMy !== 0;
    const hasTouchStick = input.touch && touchJoystickPointers.size > 0;
    const mx = hasRawMovement ? rawMx : (hasTouchStick ? sdkMx : 0);
    const my = hasRawMovement ? rawMy : (hasTouchStick ? sdkMy : 0);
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
    const overlayOpen = ui.isCraftOpen() || serverMenu.isOpen() || localDead;
    const mineAction = !overlayOpen && (rawMouseDown[0] || input.mouse.buttons[0] || touchMine);
    const placeAction = !overlayOpen && (rawMouseDown[2] || input.mouse.buttons[2] || touchPlace);
    if (mineAction && !lastMineActionActive) {
      playSfx('attack');
      lastMineSoundAt = inputNow;
    } else if (mineAction && inputNow - lastMineSoundAt >= 420) {
      playSfx('mine');
      lastMineSoundAt = inputNow;
    }
    lastMineActionActive = mineAction;
    if (placeAction && !lastPlaceActionActive) {
      placeActionSequence = (placeActionSequence + 1) & 0xffff;
      playSfx('place');
    }
    lastPlaceActionActive = placeAction;
    renderer.setHandAction(mineAction || placeAction);
    lastInputMoveX = Math.max(-127, Math.min(127, Math.round((overlayOpen ? 0 : mx) * 127)));
    lastInputMoveY = Math.max(-127, Math.min(127, Math.round((overlayOpen ? 0 : my) * 127)));
    return {
      move: [lastInputMoveX, lastInputMoveY],
      look: [Math.round(yaw * 1000), Math.round(pitch * 1000)],
      selected: selectedSlot,
      craft,
      heartbeat: inputHeartbeat,
      placeAction: placeActionSequence,
      dropAction: dropActionSequence,
      dropMode,
      interact: interactSequence,
      closeCraft: closeCraftSequence,
      inventoryAction: inventoryActionSequence,
      inventoryFrom: inventoryActionFrom,
      inventoryTo: inventoryActionTo,
      inventoryMode: inventoryActionMode,
      respawn: respawnSequence,
      buttons: {
        jump: !overlayOpen && jumpButton,
        mine: mineAction,
        place: placeAction,
      },
    };
  },
});

const localPlayerId = game.player;
controlsReady = true;
scheduleFocusRecovery();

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

let lastAudioHealth = -1;
let lastAudioNotice = '';
let lastAudioItemTotal = -1;
let lastAudioAir = 300;
let lastAudioMineProgress = 0;
let lastFootstepPosition: { x: number; z: number } | null = null;
let lastFootstepAt = -10000;

game.onFrame(({ state }) => {
  // In predict:'world', modd.io supplies one predicted world for both state and self.
  // Draw it directly: mergeSelf is unnecessary and adds client work each display frame.
  const merged = state as unknown as RenderState | null;
  if (!merged || !merged.players) return;
  const local = merged.players[localPlayerId];
  if (!local) return;
  const receivedAt = performance.now();
  if (webGpuTerrainRequested && receivedAt - webGpuStatusUpdatedAt > 750) {
    webGpuStatusUpdatedAt = receivedAt;
    setWebGpuStatusText(`Experimental WebGPU/Voxolith mode\n${getVoxolithHostStatus()}\nWebGL stays visible until the WebGPU frame and all visible terrain chunks are validated. Use the button to retry; F8 toggles WebGPU.`);
  }
  const jumpSerial = Number(local.jumpSerial) || 0;
  if (lastSeenJumpSerial < 0) lastSeenJumpSerial = jumpSerial;
  else if (!local.dead && local.health > 0 && jumpSerial !== lastSeenJumpSerial) playSfx('jump');
  lastSeenJumpSerial = jumpSerial;
  const deadNow = !!local.dead || local.health <= 0;
  if (deadNow !== localDead) {
    localDead = deadNow;
    if (localDead) {
      sendScreenEvent('DIED');
      keyboardDown.clear(); rawMouseDown[0] = false; rawMouseDown[1] = false; rawMouseDown[2] = false;
      touchMine = false; touchPlace = false; touchJump = false; touchJoystickPointers.clear();
      craftAction = 0; renderer.setHandAction(false); ui.setCraftOpen(false);
      if (document.pointerLockElement === canvas) { try { document.exitPointerLock(); } catch { /* Optional. */ } }
    } else {
      sendScreenEvent('RESPAWNED');
      // Start from a neutral input sample after respawning; stale keys must not move the new life.
      clearHeldInputForFocusLoss();
      lastFootstepPosition = { x: local.x, z: local.z };
      lastFootstepAt = receivedAt;
    }
  }
  if (lastFootstepPosition) {
    const moved = Math.hypot(local.x - lastFootstepPosition.x, local.z - lastFootstepPosition.z);
    if (!localDead && local.grounded && moved > 0.018 && receivedAt - lastFootstepAt >= 330) {
      playSfx('footstep');
      lastFootstepAt = receivedAt;
    }
  }
  lastFootstepPosition = { x: local.x, z: local.z };
  // One-shot cues are edge-triggered so interpolated display frames cannot spam audio.
  const totalItems = (local.counts || []).reduce((sum, count) => sum + Math.max(0, count || 0), 0);
  if (lastAudioHealth >= 0 && local.health < lastAudioHealth) playSfx('hurt');
  if ((local.notice || '').startsWith('Crafted') && lastAudioNotice !== local.notice) playSfx('craft');
  else if (lastAudioItemTotal >= 0 && totalItems > lastAudioItemTotal) playSfx('pickup');
  const localAir = typeof local.air === 'number' ? local.air : 300;
  if (lastAudioAir >= 300 && localAir < 300) playSfx('water');
  if (localAir < lastAudioAir && localAir > 0 && Math.floor(localAir / 45) !== Math.floor(lastAudioAir / 45)) playSfx('bubble');
  if (lastAudioMineProgress > 0.8 && (local.mineProgress || 0) < 0.1) playSfx('break');
  lastAudioHealth = local.health;
  lastAudioNotice = local.notice || '';
  lastAudioItemTotal = totalItems;
  lastAudioAir = localAir;
  lastAudioMineProgress = local.mineProgress || 0;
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
  if (document.visibilityState === 'visible') {
    const drawStartedAt = performance.now();
    renderer.draw(merged, localPlayerId, { yaw, pitch, thirdPerson: thirdPersonMode });
    lastDrawMs = performance.now() - drawStartedAt;
    maxDrawMsSinceSample = Math.max(maxDrawMsSinceSample, lastDrawMs);
  }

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
    ui.setCraftingTableMode(!!local.craftingTableOpen);
    ui.update(local, fps, merged.time);
    lastUiUpdate = now;
  }
});

// Hide the loading note once the local game has begun rendering.
statusElement.textContent = 'Generating your world…';
setTimeout(() => {
  fallback.classList.add('hidden');
}, 900);
