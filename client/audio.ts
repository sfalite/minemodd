import { Howl, Howler } from 'howler';

type MusicKey = 'musicMosslight' | 'musicSunlitHollow' | 'musicStillwater';
type SoundKey = 'mine' | 'break' | 'place' | 'jump' | 'hurt' | 'pickup' | 'craft' | 'attack' | 'water' | 'bubble' | 'footstep' | 'rain' | 'storm' | MusicKey;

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
  musicMosslight: { src: 'assets/music/music-mosslight.ogg', volume: 0.045 },
  musicSunlitHollow: { src: 'assets/music/music-sunlit-hollow.ogg', volume: 0.042 },
  musicStillwater: { src: 'assets/music/music-stillwater-meadow.ogg', volume: 0.040 },
};

const sounds = new Map<SoundKey, Howl>();
const ambientDesired: Record<'rain' | 'storm', boolean> = { rain: false, storm: false };
const ambientIds: Partial<Record<'rain' | 'storm', number>> = {};
const ambientStopTimers: Partial<Record<'rain' | 'storm', number>> = {};
let audioUnlocked = false;
let audioMutedByVisibility = false;
const musicOrder: MusicKey[] = ['musicMosslight', 'musicSunlitHollow', 'musicStillwater'];
let nextMusicIndex = 0;
let currentMusic: { key: MusicKey; id: number } | null = null;
let musicStartPending = false;

function isMusicKey(key: SoundKey): key is MusicKey {
  return key === 'musicMosslight' || key === 'musicSunlitHollow' || key === 'musicStillwater';
}

function startNextMusic(): void {
  if (!audioUnlocked || audioMutedByVisibility || document.visibilityState !== 'visible' || currentMusic || musicStartPending) return;
  const key = musicOrder[nextMusicIndex % musicOrder.length];
  nextMusicIndex = (nextMusicIndex + 1) % musicOrder.length;
  const sound = getSound(key);
  const beginPlayback = (): void => {
    musicStartPending = false;
    if (!audioUnlocked || audioMutedByVisibility || document.visibilityState !== 'visible' || currentMusic) return;
    const id = sound.play();
    currentMusic = { key, id };
    sound.volume(0, id);
    sound.fade(0, definitions[key].volume, 1800, id);
    sound.once('end', (endedId) => {
      if (currentMusic && currentMusic.key === key && currentMusic.id === endedId) {
        currentMusic = null;
        startNextMusic();
      }
    }, id);
  };
  if (sound.state() === 'unloaded') {
    musicStartPending = true;
    sound.once('load', beginPlayback);
    sound.once('loaderror', () => {
      musicStartPending = false;
      // Continue to the next original track if a browser cannot decode one file.
      window.setTimeout(startNextMusic, 350);
    });
    sound.load();
  } else if (sound.state() === 'loading') {
    musicStartPending = true;
    sound.once('load', beginPlayback);
    sound.once('loaderror', () => { musicStartPending = false; window.setTimeout(startNextMusic, 350); });
  } else beginPlayback();
}

function getSound(key: SoundKey): Howl {
  let sound = sounds.get(key);
  if (sound) return sound;
  const definition = definitions[key];
  const isMusic = key === 'musicMosslight' || key === 'musicSunlitHollow' || key === 'musicStillwater';
  sound = new Howl({
    src: [definition.src],
    volume: isMusic ? 0 : definition.volume,
    loop: !!definition.loop,
    preload: false,
    html5: key === 'rain' || key === 'storm',
    format: isMusic ? ['ogg'] : ['wav'],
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
    // Load effects and the first original soundtrack after a real user gesture.
    for (const key of Object.keys(definitions) as SoundKey[]) {
      if (isMusicKey(key)) continue;
      getSound(key).load();
    }
  }
  syncAmbient('rain');
  syncAmbient('storm');
  startNextMusic();
}

export function playSfx(key: Exclude<SoundKey, 'rain' | 'storm' | MusicKey>): void {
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
  audioMutedByVisibility = muted;
  Howler.mute(muted);
  if (!muted) {
    syncAmbient('rain');
    syncAmbient('storm');
    if (!currentMusic) startNextMusic();
  }
}
