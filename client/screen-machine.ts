/** XState screen-mode machine: presentation only, never owns simulation state. */
import { createActor, createMachine } from 'xstate';
export const screenMachine = createMachine({
  id: 'moddcraft-screen',
  initial: 'playing',
  states: {
    playing: { on: { OPEN_INVENTORY: 'inventory', OPEN_MENU: 'menu', DIED: 'dead' } },
    inventory: { on: { CLOSE_INVENTORY: 'playing', OPEN_MENU: 'menu', DIED: 'dead' } },
    menu: { on: { CLOSE_MENU: 'playing', OPEN_INVENTORY: 'inventory', DIED: 'dead' } },
    dead: { on: { RESPAWNED: 'playing', OPEN_MENU: 'dead' } },
  },
});
export type ScreenEvent = { type: 'OPEN_INVENTORY' | 'CLOSE_INVENTORY' | 'OPEN_MENU' | 'CLOSE_MENU' | 'DIED' | 'RESPAWNED' };
export const screenActor = createActor(screenMachine);
screenActor.start();
export function sendScreenEvent(type: ScreenEvent['type']): void {
  switch (type) {
    case 'OPEN_INVENTORY': screenActor.send({ type: 'OPEN_INVENTORY' }); break;
    case 'CLOSE_INVENTORY': screenActor.send({ type: 'CLOSE_INVENTORY' }); break;
    case 'OPEN_MENU': screenActor.send({ type: 'OPEN_MENU' }); break;
    case 'CLOSE_MENU': screenActor.send({ type: 'CLOSE_MENU' }); break;
    case 'DIED': screenActor.send({ type: 'DIED' }); break;
    case 'RESPAWNED': screenActor.send({ type: 'RESPAWNED' }); break;
  }
}
