/**
 * The playable scene around the task decomposition: pick a formation and a
 * communication tree, watch the distributed decomposition run, then let the
 * rovers execute the decomposed tasks with a decentralised controller.
 */

import { solveLP } from "@/lib/pushing/lp";
import { Decomposition, DEFAULT_PARAMETERS, edgeKey, type DecompositionParameters, type EdgeKey } from "./decomposition";
import { ARENA, FORMATIONS, START_POSITIONS, TREES, type FormationOption, type TreeOption } from "./scenario";
import { add, dot, intersects, norm, robustness, scale, sub, type Task, type Vec2 } from "./stl";

export type Phase = "setup" | "decomposing" | "decomposed" | "executing" | "done";
export type TaskStatus = "pending" | "active" | "satisfied" | "violated";

export interface ExecutionConfig {
  /** Maximum rover speed in m/s. */
  maxSpeed: number;
  gain: number;
  /** Seconds before the start of a task's interval at which the rovers begin to work on it. */
  leadTime: number;
  rampTime: number;
  /** Simulated seconds per real second during execution. */
  timeScale: number;
}

export const DEFAULT_EXECUTION: ExecutionConfig = {
  maxSpeed: 3,
  gain: 6,
  leadTime: 8,
  rampTime: 1,
  timeScale: 1.5,
};

/** Seconds past the midpoint of its window for which an eventually task is still pursued. */
const F_HOLD = 0.4;

/** Share of the correction taken by the follower rover when the edge's tasks all point away from one rover. */
const FOLLOWER_SHARE = 0.8;

interface EdgeTarget {
  /** Desired relative position x_j - x_i for the edge (i, j), i < j. */
  e: Vec2;
  /** The rover the active tasks are relative to, when they all share a source. */
  anchor: number | null;
  signature: string;
}

export interface TaskRecord {
  task: Task;
  status: TaskStatus;
  /** Mission time at which an eventually task was first satisfied. */
  satisfiedAt: number | null;
}

export class DecompositionGame {
  formation: FormationOption = FORMATIONS[0];
  treeOption: TreeOption = TREES[0];
  positions: Record<number, Vec2> = clonePositions(START_POSITIONS);
  decomposition: Decomposition | null = null;
  phase: Phase = "setup";
  /** The tasks the rovers execute: the decomposed task set. */
  executed: TaskRecord[] = [];
  /** The original tasks, checked during execution to show that the decomposition is sufficient. */
  original: TaskRecord[] = [];
  /** Mission time during execution. */
  t = 0;
  /** Wall-clock seconds since the scene was created; drives small animations. */
  clock = 0;
  private edgeTargets = new Map<EdgeKey, EdgeTarget>();
  readonly arena = ARENA;

  constructor(
    readonly params: DecompositionParameters = DEFAULT_PARAMETERS,
    readonly exec: ExecutionConfig = DEFAULT_EXECUTION,
  ) {}

  get tree() {
    return this.treeOption.tree;
  }

  selectFormation(id: string) {
    const f = FORMATIONS.find((o) => o.id === id);
    if (f) this.formation = f;
    this.backToSetup();
  }

  selectTree(id: string) {
    const o = TREES.find((t) => t.id === id);
    if (o) this.treeOption = o;
    this.backToSetup();
  }

  /** Drops any decomposition and execution; keeps the rover positions. */
  backToSetup() {
    this.decomposition = null;
    this.phase = "setup";
    this.executed = [];
    this.original = [];
    this.t = 0;
  }

  reset() {
    this.backToSetup();
    this.positions = clonePositions(START_POSITIONS);
  }

  /** The original tasks that couple agents which are not neighbours in the tree. */
  get criticalTasks(): Task[] {
    const edges = new Set(this.tree.edges.map(([i, j]) => edgeKey(i, j)));
    return this.formation.tasks.filter((t) => !edges.has(edgeKey(t.source, t.target)));
  }

  startDecomposition() {
    this.decomposition = new Decomposition(this.tree, this.formation.tasks, this.params);
    this.phase = "decomposing";
    this.executed = [];
    this.original = [];
    this.t = 0;
    if (this.decomposition.critical.length === 0) {
      this.decomposition.step();
      this.phase = "decomposed";
    }
  }

  /** Runs up to `maxSteps` decomposition iterations, within `budgetMs` milliseconds. */
  iterate(budgetMs: number, maxSteps = Infinity) {
    const d = this.decomposition;
    if (!d || this.phase !== "decomposing") return;
    const until = performance.now() + budgetMs;
    let steps = 0;
    do {
      d.step();
      steps += 1;
    } while (!d.converged && steps < maxSteps && performance.now() < until);
    if (d.converged) this.phase = "decomposed";
  }

  startExecution() {
    const d = this.decomposition;
    if (!d || !d.converged) return;
    this.executed = d.finalize().map((task) => ({ task, status: "pending", satisfiedAt: null }));
    this.original = this.formation.tasks.map((task) => ({ task, status: "pending", satisfiedAt: null }));
    this.edgeTargets = new Map();
    this.t = 0;
    this.phase = "executing";
  }

  /** Moves a rover, at any time: during execution this perturbs the team. */
  dragAgent(id: number, p: Vec2) {
    const hw = this.arena.width / 2 - 0.3;
    const hh = this.arena.height / 2 - 0.3;
    this.positions[id] = [Math.max(-hw, Math.min(hw, p[0])), Math.max(-hh, Math.min(hh, p[1]))];
  }

  /**
   * Activation weight of a task at mission time t: ramps in before the interval and switches off
   * after it. An eventually task is pursued until shortly after the midpoint of its window, so that
   * the sub-tasks of one decomposed F task are met at a common time (eq. 32 of the paper).
   */
  weight(record: TaskRecord, t: number) {
    const { a, b } = record.task.interval;
    const end = record.task.op === "F" ? (a + b) / 2 + F_HOLD : b;
    if (t > end) return 0;
    const start = a - this.exec.leadTime;
    return Math.max(0, Math.min(1, (t - start) / this.exec.rampTime));
  }

  relative(task: Task): Vec2 {
    return sub(this.positions[task.target], this.positions[task.source]);
  }

  /** Advances the execution by dt real seconds. */
  stepExecution(dt: number) {
    if (this.phase !== "executing") return;
    const h = dt * this.exec.timeScale;
    const t = this.t;

    // Decentralised control: each edge of the tree aims its relative position at a point inside
    // every set it currently has to satisfy, and only its two rovers move for it.
    const velocity = new Map<number, Vec2>();
    for (const id of this.tree.nodes) velocity.set(id, [0, 0]);
    for (const [i, j] of this.tree.edges) {
      const lo = Math.min(i, j);
      const hi = Math.max(i, j);
      const candidates = this.executed.filter((r) => edgeKey(r.task.source, r.task.target) === edgeKey(i, j) && this.weight(r, t) > 0);
      if (!candidates.length) continue;
      // Work on the most urgent task and on those that must hold together with it; later windows wait.
      const urgent = candidates.reduce((u, r) => (r.task.interval.b < u.task.interval.b ? r : u));
      const active = candidates.filter((r) => intersects(r.task.interval, urgent.task.interval));
      const w = Math.max(...active.map((r) => this.weight(r, t)));
      const target = this.edgeTarget(lo, hi, active);
      const err = sub(target.e, sub(this.positions[hi], this.positions[lo]));
      const push = scale(err, w * this.exec.gain);
      const hiShare = target.anchor === lo ? FOLLOWER_SHARE : target.anchor === hi ? 1 - FOLLOWER_SHARE : 0.5;
      velocity.set(hi, add(velocity.get(hi)!, scale(push, hiShare)));
      velocity.set(lo, sub(velocity.get(lo)!, scale(push, 1 - hiShare)));
    }
    for (const id of this.tree.nodes) {
      let v = velocity.get(id)!;
      const s = norm(v);
      if (s > this.exec.maxSpeed) v = scale(v, this.exec.maxSpeed / s);
      this.positions[id] = add(this.positions[id], scale(v, h));
    }
    this.t += h;

    for (const rec of [...this.executed, ...this.original]) this.updateStatus(rec, this.t);
    if (this.t >= this.formation.duration + 0.5) this.phase = "done";
  }

  /**
   * The Chebyshev centre of the intersection of the active sets of edge (lo, hi): the point of
   * relative position x_hi - x_lo deepest inside all of them. Recomputed only when the active set changes.
   */
  private edgeTarget(lo: number, hi: number, active: TaskRecord[]): EdgeTarget {
    const key = edgeKey(lo, hi);
    const signature = active.map((r) => r.task.id).join(",");
    const cached = this.edgeTargets.get(key);
    if (cached && cached.signature === signature) return cached;

    const B = Math.max(this.arena.width, this.arena.height);
    const rows: number[][] = [];
    const rhs: number[] = [];
    for (const { task } of active) {
      const sgn = task.source === lo ? 1 : -1; // e_task = sgn * (x_hi - x_lo)
      task.shape.A.forEach((a, m) => {
        // a · (sgn e - c) + r <= alpha z  =>  sgn a · e + r <= alpha z + a · c
        rows.push([sgn * a[0], sgn * a[1], 1]);
        rhs.push(task.scale * task.shape.z[m] + dot(a, task.center));
      });
    }
    rows.push([0, 0, 1]);
    rhs.push(B);
    // Shift e = e' - B so that the LP variables are non-negative.
    const shifted = rhs.map((b, k) => b + B * (rows[k][0] + rows[k][1]));
    const sol = solveLP([0, 0, -1], rows, shifted);
    let e: Vec2;
    if (sol) e = [sol.x[0] - B, sol.x[1] - B];
    else {
      // Should not happen for a valid decomposition: fall back to the mean of the centres.
      e = [0, 0];
      for (const { task } of active) e = add(e, scale(task.center, (task.source === lo ? 1 : -1) / active.length));
    }
    const sources = new Set(active.map((r) => r.task.source));
    const anchor = sources.size === 1 ? [...sources][0] : null;
    const target = { e, anchor, signature };
    this.edgeTargets.set(key, target);
    return target;
  }

  private updateStatus(rec: TaskRecord, t: number) {
    const { a, b } = rec.task.interval;
    if (rec.status === "violated" || rec.status === "satisfied") return;
    if (t < a) {
      rec.status = "pending";
      return;
    }
    const sat = robustness(rec.task, this.relative(rec.task)) >= -1e-2;
    if (rec.task.op === "G") {
      if (!sat) rec.status = "violated";
      else rec.status = t >= b ? "satisfied" : "active";
    } else {
      if (sat) {
        rec.status = "satisfied";
        rec.satisfiedAt = t;
      } else rec.status = t > b ? "violated" : "active";
    }
  }

  /** Summary counts over the original tasks. */
  get score() {
    const satisfied = this.original.filter((r) => r.status === "satisfied").length;
    const violated = this.original.filter((r) => r.status === "violated").length;
    return { satisfied, violated, total: this.original.length };
  }
}

function clonePositions(p: Record<number, Vec2>): Record<number, Vec2> {
  const out: Record<number, Vec2> = {};
  for (const k of Object.keys(p)) out[Number(k)] = [...p[Number(k)]];
  return out;
}
