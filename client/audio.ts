import { Howl, Howler } from 'howler';

type SoundKey = 'mine' | 'break' | 'place' | 'jump' | 'hurt' | 'pickup' | 'craft' | 'attack' | 'water' | 'bubble' | 'footstep' | 'rain' | 'storm' | 'music';

type SoundDefinition = { src: string; volume: number; loop?: boolean };
const definitions: Record<SoundKey, SoundDefinition> = {
  mine:   { src: 'assets/sfx/mine.wav', volume: 0.22 },
  break:  { src: 'assets/sfx/break.wav', volume: 0.34 },
  place:  { src: 'assets/sfx/place.wav', volume: 0.28 },
  jump:   { src: 'assets/sfx/jump.wav', volume: 0.24 },
  hurt:   { src: 'assets/sfx/hurt.wav', volume: 0.32 },
  pickup: { src: 'assets/sfx/pickup.wav', volume: 0.25 },
  craft:  { src: 'assets/sfx/craft.wav', volume: 0.27 },
  attack: { src: 'assets/sfx/attack.wav', volume: 0.24 },
  water:  { src: 'assets/sfx/water.wav', volume: 0.28 },
  bubble: { src: 'assets/sfx/bubble.wav', volume: 0.16 },
  footstep: { src: 'assets/sfx/footstep.wav', volume: 0.16 },
  rain:   { src: 'assets/sfx/rain.wav', volume: 0.11, loop: true },
  storm:  { src: 'assets/sfx/storm.wav', volume: 0.18, loop: true },
  music:  { src: 'assets/music/ambient.wav', volume: 0.12, loop: true },
};

const sounds = new Map<SoundKey, Howl>();
const ambientDesired: Record<'rain' | 'storm', boolean> = { rain: false, storm: false };
const ambientIds: Partial<Record<'rain' | 'storm', number>> = {};
const ambientStopTimers: Partial<Record<'rain' | 'storm', number>> = {};
let audioUnlocked = false;

function getSound(key: SoundKey): Howl {
  let sound = sounds.get(key);
  if (sound) return sound;
  const definition = definitions[key];
  sound = new Howl({
    src: [definition.src],
    volume: definition.volume,
    loop: !!definition.loop,
    preload: false,
    html5: key === 'rain' || key === 'storm',
    format: ['wav'],
  });
  sounds.set(key, sound);
  return sound;
}

function syncAmbient(key: 'rain' | 'storm'): void {
  if (!audioUnlocked) return;
  const sound = getSound(key);
  const currentId = ambientIds[key];
  const stopTimer = ambientStopTimers[key];
  if (stopTimer !== undefined) {
    window.clearTimeout(stopTimer);
    delete ambientStopTimers[key];
  }
  if (ambientDesired[key]) {
    let id = currentId;
    if (id === undefined || !sound.playing(id)) {
      id = sound.play();
      ambientIds[key] = id;
      sound.volume(0, id);
    }
    sound.fade(0, definitions[key].volume, 700, id);
    return;
  }
  if (currentId !== undefined && sound.playing(currentId)) {
    sound.fade(definitions[key].volume, 0, 650, currentId);
    ambientStopTimers[key] = window.setTimeout(() => {
      const latest = ambientIds[key];
      if (!ambientDesired[key] && latest !== undefined) {
        sound.stop(latest);
        delete ambientIds[key];
      }
      delete ambientStopTimers[key];
    }, 700);
  }
}

/** Call only from an actual pointer/key gesture; browsers otherwise block game audio. */
export function unlockGameAudio(): void {
  if (!audioUnlocked) {
    audioUnlocked = true;
    Howler.autoUnlock = true;
    // Preload one-shots after the user's first gesture rather than delaying world startup.
    for (const key of Object.keys(definitions) as SoundKey[]) {
      const sound = getSound(key);
      sound.load();
    }
  }
  syncAmbient('rain');
  syncAmbient('storm');
  const music = getSound('music');
  if (!music.playing()) { const id = music.play(); music.fade(0, definitions.music.volume, 1800, id); }
}

export function playSfx(key: Exclude<SoundKey, 'rain' | 'storm'>): void {
  if (!audioUnlocked || document.visibilityState !== 'visible') return;
  const sound = getSound(key);
  if (sound.state() === 'unloaded') sound.load();
  sound.play();
}

/** Keep ambient loops aligned to deterministic world weather without audio in the sim. */
export function setAmbientSound(key: 'rain' | 'storm', active: boolean): void {
  if (ambientDesired[key] === active) return;
  ambientDesired[key] = active;
  syncAmbient(key);
}

export function setGameAudioMuted(muted: boolean): void {
  Howler.mute(muted);
  if (!muted) {
    syncAmbient('rain');
    syncAmbient('storm');
  }
}
