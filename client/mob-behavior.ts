/** Client-only behavior tree for animation intent. Movement and hit results remain server-authoritative. */
import * as Mistreevous from 'mistreevous';

export type MobVisualIntent = 'idle' | 'walk' | 'flee';
const definition = `root {
  selector {
    sequence {
      condition [IsHurt]
      action [ChooseFlee]
    }
    sequence {
      condition [IsMoving]
      action [ChooseWalk]
    }
    action [ChooseIdle]
  }
}`;

export type MobBehaviorController = { update(hurtTicks: number, speed: number): MobVisualIntent };
export function createMobBehaviorController(): MobBehaviorController {
  const context: { hurt: boolean; moving: boolean; intent: MobVisualIntent } = { hurt: false, moving: false, intent: 'idle' };
  const agent = {
    IsHurt: () => context.hurt,
    IsMoving: () => context.moving,
    ChooseFlee: () => { context.intent = 'flee'; return Mistreevous.State.SUCCEEDED; },
    ChooseWalk: () => { context.intent = 'walk'; return Mistreevous.State.SUCCEEDED; },
    ChooseIdle: () => { context.intent = 'idle'; return Mistreevous.State.SUCCEEDED; },
  };
  const tree = new Mistreevous.BehaviourTree(definition, agent);
  return {
    update(hurtTicks, speed) {
      context.hurt = hurtTicks > 0;
      context.moving = speed > 0.05;
      try { tree.step(); } catch { context.intent = context.hurt ? 'flee' : context.moving ? 'walk' : 'idle'; }
      return context.intent;
    },
  };
}
