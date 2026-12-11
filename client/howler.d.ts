declare module 'howler' {
  export class Howl {
    constructor(options: { src: string[]; volume?: number; loop?: boolean; preload?: boolean; html5?: boolean; format?: string[] });
    load(): this;
    play(): number;
    play(id: number): number;
    once(event: 'end', callback: (id: number) => void, id?: number): this;
    once(event: 'load', callback: () => void): this;
    once(event: 'loaderror', callback: (id: number, error: unknown) => void): this;
    playing(id?: number): boolean;
    volume(): number;
    volume(value: number, id?: number): this;
    fade(from: number, to: number, duration: number, id?: number): this;
    stop(id?: number): this;
    state(): 'unloaded' | 'loading' | 'loaded';
  }
  export const Howler: { autoUnlock: boolean; mute(muted: boolean): void };
}
