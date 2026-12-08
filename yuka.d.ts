declare module "yuka" {
  export class Vector3 {
    constructor(x?: number, y?: number, z?: number);
    x: number; y: number; z: number;
    set(x: number, y: number, z: number): this;
    copy(vector: Vector3): this;
    length(): number;
  }
  export class ArriveBehavior {
    target: Vector3;
    active: boolean;
    deceleration: number;
    tolerance: number;
    weight: number;
    constructor(target?: Vector3, deceleration?: number);
  }
  export class SteeringManager {
    add(behavior: ArriveBehavior): this;
    clear(): this;
  }
  export class Vehicle {
    position: Vector3;
    velocity: Vector3;
    maxSpeed: number;
    maxForce: number;
    maxTurnRate: number;
    steering: SteeringManager;
    update(delta: number): this;
  }
}
