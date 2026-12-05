/**
 * The playable scene around the pushing controller: an arena, a drifting
 * target, one or more obstacles and a goal ring to deliver the target to.
 */

import type { Vec2 } from "./barrier";
import {
  integrate,
  PushingController,
  type ControllerConfig,
  type ControlOutput,
  type Obstacle,
  type TargetState,
  type Twist,
} from "./controller";

export interface GameConfig {
  /** Arena size in metres, centred on the origin. */
  arena: { width: number; height: number };
  side: number;
  mass: number;
  obstacles: Obstacle[];
  start: Vec2;
  goal: Vec2;
  goalRadius: number;
  /** Commanded speed and turn rate when a key is held. */
  speed: number;
  turnRate: number;
  controller?: Partial<ControllerConfig>;
}

export const DEFAULT_GAME: GameConfig = {
  arena: { width: 16, height: 10 },
  side: 1,
  mass: 10,
  obstacles: [{ center: [0.4, 0.3], radius: 1.5 }],
  start: [-5.5, -0.5],
  goal: [5.5, 1],
  goalRadius: 0.8,
  speed: 1,
  turnRate: 0.5,
};

export type GameStatus = "playing" | "delivered" | "lost";

export interface LogEntry {
  t: number;
  text: string;
}

const SETTLE_SECONDS = 1;
const DELIVERED_BANNER_SECONDS = 2;
const LOST_BANNER_SECONDS = 2;

export class PushingGame {
  readonly config: GameConfig;
  readonly inertia: number;
  controller: PushingController;
  state: TargetState;
  output: ControlOutput | null = null;
  goal: Vec2;
  t = 0;
  deliveries = 0;
  status: GameStatus = "playing";
  log: LogEntry[] = [];
  private settle = 0;
  private banner = 0;

  constructor(config: Partial<GameConfig> = {}) {
    this.config = { ...DEFAULT_GAME, ...config };
    this.inertia = (this.config.mass * this.config.side ** 2) / 6;
    this.goal = [...this.config.goal];
    this.controller = this.makeController();
    this.state = this.startState();
  }

  private makeController() {
    return new PushingController(this.config.side, this.config.mass, this.inertia, this.config.obstacles, this.config.controller);
  }

  private startState(): TargetState {
    return { p: [...this.config.start], theta: 0, v: [0, 0], omega: 0 };
  }

  /** Puts the target back at the start with a fresh controller; the score is kept. */
  reset() {
    this.controller = this.makeController();
    this.state = this.startState();
    this.output = null;
    this.status = "playing";
    this.settle = 0;
    this.banner = 0;
    this.t = 0;
    this.log = [];
  }

  /** Advances the world by one control period under the player's command. */
  step(dt: number, command: Twist) {
    if (this.status === "lost") {
      this.banner -= dt;
      if (this.banner <= 0) this.reset();
      return;
    }

    const out = this.controller.update(this.t, dt, this.state, command);
    this.output = out;
    this.state = integrate(this.state, out.wrench, this.config.mass, this.inertia, dt);
    this.t += dt;

    if (out.transition) this.push(out.transition);

    const { width, height } = this.config.arena;
    const [x, y] = this.state.p;
    if (Math.abs(x) > width / 2 + 1 || Math.abs(y) > height / 2 + 1) {
      this.status = "lost";
      this.banner = LOST_BANNER_SECONDS;
      this.push("target drifted out of the arena");
      return;
    }

    if (this.status === "delivered") {
      this.banner -= dt;
      if (this.banner <= 0) this.status = "playing";
    }

    const inGoal = Math.hypot(x - this.goal[0], y - this.goal[1]) < this.config.goalRadius;
    const settled = Math.hypot(...this.state.v) < 0.15 && Math.abs(this.state.omega) < 0.2;
    this.settle = inGoal && settled ? this.settle + dt : 0;
    if (this.settle >= SETTLE_SECONDS && this.status === "playing") {
      this.deliveries += 1;
      this.status = "delivered";
      this.banner = DELIVERED_BANNER_SECONDS;
      this.settle = 0;
      this.push(`delivered #${this.deliveries}`);
      this.goal = this.nextGoal();
    }
  }

  /** How far the settle timer has run, in [0, 1]. */
  get settleProgress() {
    return Math.min(this.settle / SETTLE_SECONDS, 1);
  }

  private push(text: string) {
    this.log.push({ t: this.t, text });
    if (this.log.length > 6) this.log.shift();
  }

  /** A new goal well clear of the obstacles and away from the target. */
  private nextGoal(): Vec2 {
    const { width, height } = this.config.arena;
    const margin = 1.2;
    for (let i = 0; i < 200; i++) {
      const g: Vec2 = [
        (Math.random() - 0.5) * (width - 2 * margin),
        (Math.random() - 0.5) * (height - 2 * margin),
      ];
      const clearObstacles = this.config.obstacles.every(
        (o, k) => Math.hypot(g[0] - o.center[0], g[1] - o.center[1]) > this.controller.effectiveRadii[k] + this.config.goalRadius + 0.5,
      );
      const far = Math.hypot(g[0] - this.state.p[0], g[1] - this.state.p[1]) > 5;
      if (clearObstacles && far) return g;
    }
    return [-this.goal[0], -this.goal[1]];
  }
}
