/** Browser entry point. Input/netcode run through the modd.io client SDK. */
import { controls, playInWorker } from '@moddio/client/browser';
import { createRenderer } from './renderer.js';
import { createUI } from './ui.js';
import { createServerMenu } from './servers.js';
import { itemInfo } from './items.js';
import { createBlockTextureCanvas } from './textures.js';
import { unlockGameAudio, playSfx, setGameAudioMuted } from './audio.js';
import { sendScreenEvent } from './screen-machine.js';
import { createVoxolithWebGpuHost } from './voxolith-webgpu-host.js';
import { registerVoxolithHost, setVoxolithEnabled, getVoxolithHostStatus } from './voxolith-bridge.js';

type PlayerView = {
  x: number; y: number; z: number; yaw: number; pitch: number; name: string; health: number; hurtTicks: number; dead?: boolean;
  slots: number[]; counts: number[]; selected: number; hunger: number; thirst: number; xp: number; jumpSerial?: number; attackCooldown?: number; sprinting?: boolean; crouching?: boolean;
  craftSlots: number[]; craftCounts: number[]; craftingTableOpen?: boolean; notice: string; noticeUntil: number;
  move: [number, number]; grounded: boolean; vx?: number; vy: number; vz?: number; mineProgress: number; mineX?: number; mineY?: number; mineZ?: number; mineBlock?: number; air?: number;
};
type DropView = { id: number; item: number; count?: number; x: number; y: number; z: number; age: number };
type AnimalView = { id: number; kind: 'pig' | 'sheep' | 'cow' | 'chicken' | 'rabbit' | 'fox' | 'wolf' | 'deer' | 'goat' | 'frog' | 'duck' | 'turtle' | 'bear' | 'owl' | 'penguin' | 'seal' | 'reindeer'; x: number; y: number; z: number; yaw: number; dirX: number; dirZ: number; speed: number; hurtTicks: number };
type BreakEventView = { id: number; x: number; y: number; z: number; block: number; time: number };
type RenderState = { worldSeed: number; modifiedChunks: Record<string, Record<string, number>>; chunkVersions: Record<string, number>; players: Record<string, PlayerView>; drops: DropView[]; animals: AnimalView[]; breakEvents?: BreakEventView[]; time: number };
const canvas = document.getElementById('c') as HTMLCanvasElement;
const statusElement = document.getElementById('status') as HTMLDivElement;
const fallback = document.getElementById('fallback') as HTMLDivElement;
const mainMenu = document.getElementById('main-menu') as HTMLElement;
const attackCooldownElement = document.getElementById('attack-cooldown') as HTMLDivElement;
const attackCooldownFill = document.getElementById('attack-cooldown-fill') as HTMLDivElement;
const attackCooldownSword = document.querySelector<SVGSVGElement>('#attack-cooldown-sword')!;
const underwaterOverlay = document.createElement('div');
underwaterOverlay.id = 'underwater-vision-overlay';
underwaterOverlay.style.cssText = 'position:fixed;inset:0;z-index:80000;pointer-events:none;background:linear-gradient(180deg,rgba(2,35,91,.72),rgba(0,48,118,.54) 45%,rgba(0,20,65,.78));opacity:0;transition:opacity 120ms linear;mix-blend-mode:multiply;';
document.body.appendChild(underwaterOverlay);
const ATTACK_COOLDOWN_DISPLAY_TICKS = 12;
// Use the exact procedural dirt tile that also feeds the world atlas, rather than a separate lookalike texture.
try {
  const dirtTile = createBlockTextureCanvas(2, 64);
  mainMenu.style.backgroundImage = `linear-gradient(rgba(11, 8, 6, .57), rgba(11, 8, 6, .71)), url("${dirtTile.toDataURL('image/png')}")`;
} catch (error) {
  console.warn('Moddcraft main menu dirt tile could not be created; CSS pixel dirt fallback will be used.', error);
}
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

// Register the optional WebGPU compatibility path without activating it; Three.js/WebGL stays
// primary until the player explicitly selects an experimental renderer in Settings.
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
  const rendererControl = document.getElementById('graphics-renderer') as HTMLSelectElement | null;
  if (rendererControl) {
    rendererControl.value = 'voxolith';
    rendererControl.dispatchEvent(new Event('change', { bubbles: true }));
  } else {
    webGpuTerrainRequested = true;
    setVoxolithEnabled(true);
  }
  webGpuStatusPanel.style.display = 'block';
  setWebGpuStatusText('Retrying Voxolith because you selected it manually.');
  // An explicit retry is the only action that resets the selected experimental device.
  setVoxolithEnabled(false);
  setVoxolithEnabled(true);
  webGpuTerrainRequested = true;
  webGpuStatusUpdatedAt = -10000;
}
webGpuRetryButton.addEventListener('click', retryWebGpuFromGesture);
try {
  registerVoxolithHost(createVoxolithWebGpuHost(canvas));
  voxolithHostInitialized = true;
  // Never switch renderers based on hardware heuristics or elapsed time. Settings is the
  // sole source of truth; the renderer remains Three.js until the player explicitly chooses Voxolith.
  renderer.setThreeWebGPUFallbackAllowed(false);
  webGpuTerrainRequested = false;
  webGpuStatusPanel.style.display = 'none';
  setVoxolithEnabled(false);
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
let drinkActionSequence = 0;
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
  if (!mainMenu.classList.contains('hidden')) return;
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
const serverMenu = createServerMenu(
  () => ui.setCraftOpen(false),
  () => {
    // The server browser starts inside the title screen, then moves to the game overlay
    // so the same M-key browser remains usable after entering the current modd.io room.
    clearHeldInputForFocusLoss();
    const serverPanel = document.getElementById('server-panel');
    const gameOverlay = document.getElementById('overlay');
    if (serverPanel && gameOverlay && serverPanel.parentElement !== gameOverlay) {
      gameOverlay.appendChild(serverPanel);
    }
    mainMenu.classList.add('hidden');
    serverMenu.close();
    startGameFromGesture(true);
  },
);
// The title screen is a server browser, not a separate single-player or settings menu.
serverMenu.open();

const skinsToggle = document.getElementById('skins-toggle') as HTMLButtonElement;
const skinsPanel = document.getElementById('skins-panel') as HTMLElement;
const skinsClose = document.getElementById('skins-close') as HTMLButtonElement;
const jackSkinButton = document.getElementById('skin-jack') as HTMLButtonElement;
const settingsToggle = document.getElementById('settings-toggle') as HTMLButtonElement;
const settingsPanel = document.getElementById('settings-panel') as HTMLElement;
const settingsClose = document.getElementById('settings-close') as HTMLButtonElement;
function closeSkins(): void {
  skinsPanel.classList.add('hidden');
  skinsToggle.classList.remove('active');
  skinsToggle.setAttribute('aria-expanded', 'false');
}
function openSkins(): void {
  skinsPanel.classList.remove('hidden');
  skinsToggle.classList.add('active');
  skinsToggle.setAttribute('aria-expanded', 'true');
  settingsPanel.classList.add('hidden');
  settingsToggle.classList.remove('active');
  settingsToggle.setAttribute('aria-expanded', 'false');
  ui.setCraftOpen(false);
  canvas.blur();
}
skinsToggle.addEventListener('click', () => {
  if (skinsPanel.classList.contains('hidden')) openSkins();
  else closeSkins();
});
skinsClose.addEventListener('click', closeSkins);
skinsPanel.addEventListener('click', (event) => event.stopPropagation());
// Jack is deliberately the only selectable skin in this temporary skin roster.
jackSkinButton.addEventListener('click', () => {
  jackSkinButton.classList.add('selected');
  jackSkinButton.setAttribute('aria-pressed', 'true');
  const state = jackSkinButton.querySelector<HTMLElement>('.skin-card-state');
  if (state) state.textContent = 'SELECTED';
  closeSkins();
});
const qualityControl = document.getElementById('graphics-quality') as HTMLSelectElement;
const rendererControl = document.getElementById('graphics-renderer') as HTMLSelectElement;
const resolutionControl = document.getElementById('graphics-resolution') as HTMLInputElement;
const resolutionValue = document.getElementById('resolution-value') as HTMLOutputElement;
const shadowsControl = document.getElementById('graphics-shadows') as HTMLInputElement;
const reflectionsControl = document.getElementById('graphics-reflections') as HTMLInputElement;
const postFxControl = document.getElementById('graphics-postfx') as HTMLInputElement;
const texturesControl = document.getElementById('graphics-textures') as HTMLInputElement;
const globalIlluminationControl = document.getElementById('graphics-gi') as HTMLInputElement;
const volumetricCloudsControl = document.getElementById('graphics-volumetric-clouds') as HTMLInputElement;
// ALPHA.106 keeps renderer recovery preferences after a black-world regression. Do not reuse v1-v3
// storage: those builds could restore Voxolith/Ultra options and hide the known-good WebGL scene.
const GRAPHICS_STORAGE_KEY = 'moddcraft.graphics-settings.v4';
function restoreSavedGraphicsSettings(): void {
  try {
    const raw = localStorage.getItem(GRAPHICS_STORAGE_KEY);
    if (!raw) return;
    const saved = JSON.parse(raw) as Record<string, unknown>;
    if (typeof saved.qualityTier === 'number' && Number.isFinite(saved.qualityTier)) {
      qualityControl.value = String(Math.max(0, Math.min(4, Math.trunc(saved.qualityTier))));
    }
    if (typeof saved.resolutionScale === 'number' && Number.isFinite(saved.resolutionScale)) {
      const percent = Math.round(Math.max(0.5, Math.min(1.5, saved.resolutionScale)) * 100 / 10) * 10;
      resolutionControl.value = String(Math.max(50, Math.min(150, percent)));
    }
    if (typeof saved.textures === 'boolean') texturesControl.checked = saved.textures;
    if (typeof saved.shadows === 'boolean') shadowsControl.checked = saved.shadows;
    if (typeof saved.reflections === 'boolean') reflectionsControl.checked = saved.reflections;
    if (typeof saved.postProcessing === 'boolean') postFxControl.checked = saved.postProcessing;
    if (typeof saved.globalIllumination === 'boolean') globalIlluminationControl.checked = saved.globalIllumination;
    if (typeof saved.volumetricClouds === 'boolean') volumetricCloudsControl.checked = saved.volumetricClouds;
    // Renderer mode is intentionally not restored. Every new page load starts on WebGL;
    // experimental renderers must be selected manually for this session.
  } catch { /* Browser storage may be unavailable; use the visible default Settings. */ }
}
type RendererPreference = 'threejs' | 'threejs-webgpu' | 'voxolith';
let appliedRendererPreference: RendererPreference | null = null;
function applyRendererPreference(force = false): void {
  const selected: RendererPreference = rendererControl.value === 'voxolith' ? 'voxolith' : rendererControl.value === 'threejs-webgpu' ? 'threejs-webgpu' : 'threejs';
  const changed = selected !== appliedRendererPreference;
  if (changed || force) {
    appliedRendererPreference = selected;
    renderer.setRendererMode(selected);
    setVoxolithEnabled(selected === 'voxolith');
  }
  webGpuTerrainRequested = selected === 'voxolith';
  if (selected === 'voxolith') {
    webGpuStatusPanel.style.display = 'block';
    webGpuRetryButton.style.display = 'block';
    setWebGpuStatusText('Voxolith WebGPU selected in Settings. Three.js remains available if WebGPU fails validation.');
  } else {
    webGpuStatusPanel.style.display = 'none';
    webGpuRetryButton.style.display = 'block';
  }
}
function applyManualGraphicsSettings(save = true): void {
  const qualityTier = Number(qualityControl.value);
  const resolutionScale = Number(resolutionControl.value) / 100;
  const shadows = shadowsControl.checked;
  const reflections = reflectionsControl.checked;
  const postProcessing = postFxControl.checked;
  const textures = texturesControl.checked;
  const globalIllumination = globalIlluminationControl.checked;
  const volumetricClouds = volumetricCloudsControl.checked;
  resolutionValue.value = `${resolutionControl.value}%`;
  renderer.setGraphicsSettings({ qualityTier, resolutionScale, shadows, reflections, postProcessing, textures, globalIllumination, volumetricClouds });
  applyRendererPreference();
  if (save) {
    try {
      localStorage.setItem(GRAPHICS_STORAGE_KEY, JSON.stringify({ qualityTier, resolutionScale, shadows, reflections, postProcessing, textures, globalIllumination, volumetricClouds }));
    } catch { /* Settings still apply for this session when storage is blocked. */ }
  }
}
restoreSavedGraphicsSettings();
// Force the stable path even if a stale v3 key or previous UI state exists. Graphics quality
// settings may be restored from v4, but renderer selection is never persisted.
rendererControl.value = 'threejs';
// Do not auto-select experimental WebGPU from a URL flag. Three.js/WebGL remains the safe
// initial renderer; alternative renderers must be selected explicitly in Settings.
function closeSettings(): void { settingsPanel.classList.add('hidden'); settingsToggle.classList.remove('active'); settingsToggle.setAttribute('aria-expanded', 'false'); }
settingsToggle.addEventListener('click', () => {
  const opening = settingsPanel.classList.contains('hidden');
  settingsPanel.classList.toggle('hidden', !opening);
  settingsToggle.classList.toggle('active', opening);
  settingsToggle.setAttribute('aria-expanded', String(opening));
  if (opening) { ui.setCraftOpen(false); canvas.blur(); }
});
settingsClose.addEventListener('click', closeSettings);
for (const control of [qualityControl, resolutionControl, shadowsControl, reflectionsControl, postFxControl, texturesControl, globalIlluminationControl, volumetricCloudsControl, rendererControl]) {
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
// Mobile camera look: left-side touches remain movement-stick contacts; dragging on
// the right half rotates the camera without requiring pointer lock (unavailable on most phones).
let touchLookPointer: number | null = null;
let touchLookX = 0;
let touchLookY = 0;
canvas.addEventListener('pointerdown', (event) => {
  if (event.pointerType !== 'touch' || event.clientX < window.innerWidth * 0.5) return;
  if (document.querySelector('.panel:not(.hidden)')) return;
  touchLookPointer = event.pointerId;
  touchLookX = event.clientX;
  touchLookY = event.clientY;
  try { canvas.setPointerCapture(event.pointerId); } catch { /* capture is optional */ }
}, { passive: true });
canvas.addEventListener('pointermove', (event) => {
  if (event.pointerType !== 'touch' || touchLookPointer !== event.pointerId) return;
  if (document.querySelector('.panel:not(.hidden)')) return;
  const dx = event.clientX - touchLookX;
  const dy = event.clientY - touchLookY;
  touchLookX = event.clientX;
  touchLookY = event.clientY;
  yaw = wrapYaw(yaw + dx * 0.0042);
  pitch = clampPitch(pitch - dy * 0.0042);
});
const releaseTouchLook = (event: PointerEvent) => {
  if (touchLookPointer === event.pointerId) touchLookPointer = null;
};
canvas.addEventListener('pointerup', releaseTouchLook);
canvas.addEventListener('pointercancel', releaseTouchLook);
canvas.addEventListener('lostpointercapture', releaseTouchLook);
document.addEventListener('keydown', (event) => {
  const target = event.target;
  const isTyping = target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement ||
    (target instanceof HTMLElement && target.isContentEditable);
  if (!mainMenu.classList.contains('hidden')) {
    // The server browser owns keyboard interaction until a modd.io room is selected.
    if (event.key === 'Escape') event.preventDefault();
    return;
  }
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
  if ((event.key === 'Escape' || event.key === 'Esc') && !skinsPanel.classList.contains('hidden')) {
    event.preventDefault();
    closeSkins();
    return;
  }
  if ((event.key === 'Escape' || event.key === 'Esc') && !settingsPanel.classList.contains('hidden')) {
    event.preventDefault();
    closeSettings();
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
  if ((event.key === 'f' || event.key === 'F') && !isTyping && !panelHasFocus && !event.repeat) {
    event.preventDefault();
    drinkActionSequence = (drinkActionSequence + 1) & 0xff;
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

// Lightweight FPS sampling is folded into the existing modd.io frame callback.
// The old invisible profiler scheduled a second requestAnimationFrame loop and ran
// inspect()/memory/long-task telemetry every 500 ms even though its panel was detached.
let fps = 0;
let profilerFrames = 0;
let lastProfilerSampleAt = performance.now();

// Send neutral input only until the worker API is initialized. Physical keys pressed
// during loading remain buffered in keyboardDown and are read as soon as it is ready.
let controlsReady = false;
// Send changed controls immediately, without adaptive future input lead. The sim uses the SDK world predictor.
const game = await playInWorker({
  inputLead: false,
  input: () => {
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
        drinkAction: drinkActionSequence,
        dropMode,
        interact: interactSequence,
        closeCraft: closeCraftSequence,
        inventoryAction: inventoryActionSequence,
        inventoryFrom: inventoryActionFrom,
        inventoryTo: inventoryActionTo,
        inventoryMode: inventoryActionMode,
        respawn: respawnSequence,
        buttons: { jump: false, mine: false, place: false, sprint: false, crouch: false },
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
        drinkAction: drinkActionSequence,
        dropMode,
        interact: interactSequence,
        closeCraft: closeCraftSequence,
        inventoryAction: inventoryActionSequence,
        inventoryFrom: inventoryActionFrom,
        inventoryTo: inventoryActionTo,
        inventoryMode: inventoryActionMode,
        respawn: respawnSequence,
        buttons: { jump: false, mine: false, place: false, sprint: false, crouch: false },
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
      drinkAction: drinkActionSequence,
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
        sprint: !overlayOpen && keyboardDown.has('shift') && !keyboardDown.has('control'),
        crouch: !overlayOpen && keyboardDown.has('control'),
      },
    };
  },
});

const localPlayerId = game.player;
controlsReady = true;
scheduleFocusRecovery();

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
  underwaterOverlay.style.opacity = local.air !== undefined && local.air < 300 ? String(Math.min(0.78, 0.30 + (300 - local.air) / 300 * 0.48)) : '0';
  const attackCooldown = Math.max(0, Math.min(ATTACK_COOLDOWN_DISPLAY_TICKS, Math.trunc(Number(local.attackCooldown) || 0)));
  const cooldownProgress = 1 - attackCooldown / ATTACK_COOLDOWN_DISPLAY_TICKS;
  attackCooldownElement.classList.toggle('active', attackCooldown > 0 && !local.dead && local.health > 0);
  attackCooldownElement.setAttribute('aria-valuenow', String(Math.round(cooldownProgress * 100)));
  attackCooldownFill.style.transform = `scaleX(${cooldownProgress})`;
  attackCooldownSword.style.opacity = String(0.45 + cooldownProgress * 0.55);
  attackCooldownSword.style.filter = `drop-shadow(0 0 ${1 + cooldownProgress * 5}px rgba(255, 205, 100, ${0.12 + cooldownProgress * 0.5}))`;
  const receivedAt = performance.now();
  profilerFrames++;
  const profilerElapsed = receivedAt - lastProfilerSampleAt;
  if (profilerElapsed >= 500) {
    fps = profilerFrames * 1000 / profilerElapsed;
    profilerFrames = 0;
    lastProfilerSampleAt = receivedAt;
  }
  if (webGpuTerrainRequested && receivedAt - webGpuStatusUpdatedAt > 750) {
    webGpuStatusUpdatedAt = receivedAt;
    setWebGpuStatusText(`Experimental WebGPU/Voxolith mode\n${getVoxolithHostStatus()}\nWebGL stays visible until the WebGPU frame and all visible terrain chunks are validated. Use the button to retry or select Voxolith in Settings.`);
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
  // modd.io onFrame already supplies an interpolated state every display frame.
  // Draw it here directly instead of scheduling a second RAF that can render a
  // one-frame-stale snapshot beside the SDK's own interpolation loop.
  if (document.visibilityState === 'visible') {
    renderer.draw(merged, localPlayerId, { yaw, pitch, thirdPerson: thirdPersonMode });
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
