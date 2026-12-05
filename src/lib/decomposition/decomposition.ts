/**
 * Distributed STL task decomposition over a communication tree, ported from
 * `dist_stl_dec/stlddec/decomposition.py` of the paper's repository.
 *
 * Tasks between agents that are not neighbours in the communication tree are
 * split along the tree path into a chain of parametric sub-tasks, one per
 * edge, each with its own centre c and scale alpha. The Minkowski sum of the
 * chain has to fit inside the original set (Lemma 1, Prop. 4 of the paper),
 * which couples the edges of the path. The coupling is handled by the
 * consensus-based dual decomposition of Algorithm 1: every edge solves a
 * local problem with a penalty variable rho, exchanges consensus vectors
 * lambda and multipliers mu with the neighbouring edges of the path, and
 * steps lambda with a diminishing learning rate. The local problem is the
 * paper's (55) with one change: the quadratic communication-radius
 * constraint on the vertices is replaced by the conservative, linear
 * condition ||c|| + alpha R_v <= r_c, so that every local problem is a linear
 * program and the same simplex solver as the pushing demo can be used.
 */

import { solveLP } from "@/lib/pushing/lp";
import {
  add,
  contains,
  dot,
  flipped,
  intersects,
  scale as vscale,
  type Task,
  type TimeInterval,
  type Vec2,
} from "./stl";

export interface DecompositionParameters {
  /** Learning rate at the first iteration; the rate at iteration t is lr0 / t^decay. */
  learningRate0: number;
  decayRate: number;
  /** Weight of the penalty variable rho in the local cost. */
  penaltyCoefficient: number;
  /** Communication radius r_c that every sub-task must respect. */
  communicationRadius: number;
  maxIterations: number;
  /** The decomposition is declared converged after this many consecutive iterations with every penalty below `tolerance`. */
  tolerance: number;
  settleIterations: number;
}

export const DEFAULT_PARAMETERS: DecompositionParameters = {
  learningRate0: 0.3,
  decayRate: 0.7,
  penaltyCoefficient: 100,
  communicationRadius: 12,
  maxIterations: 1500,
  tolerance: 1e-3,
  settleIterations: 25,
};

export interface Tree {
  nodes: number[];
  edges: [number, number][];
}

export type EdgeKey = string;
export const edgeKey = (i: number, j: number): EdgeKey => (i < j ? `${i}-${j}` : `${j}-${i}`);

const SCALE_EPS = 1e-3;
const COMM_DIRECTIONS = 8;

function adjacency(tree: Tree) {
  const adj = new Map<number, number[]>();
  tree.nodes.forEach((n) => adj.set(n, []));
  tree.edges.forEach(([i, j]) => {
    adj.get(i)!.push(j);
    adj.get(j)!.push(i);
  });
  return adj;
}

/** The unique path between two nodes of a tree (BFS). */
export function treePath(tree: Tree, from: number, to: number): number[] {
  const adj = adjacency(tree);
  const prev = new Map<number, number>([[from, from]]);
  const queue = [from];
  while (queue.length) {
    const n = queue.shift()!;
    if (n === to) break;
    for (const m of adj.get(n) ?? []) {
      if (!prev.has(m)) {
        prev.set(m, n);
        queue.push(m);
      }
    }
  }
  if (!prev.has(to)) throw new Error(`no path between ${from} and ${to}`);
  const path = [to];
  while (path[0] !== from) path.unshift(prev.get(path[0])!);
  return path;
}

export function isTree(tree: Tree) {
  if (tree.edges.length !== tree.nodes.length - 1) return false;
  const seen = new Set<number>();
  const adj = adjacency(tree);
  const stack = [tree.nodes[0]];
  while (stack.length) {
    const n = stack.pop()!;
    if (seen.has(n)) continue;
    seen.add(n);
    stack.push(...(adj.get(n) ?? []));
  }
  return seen.size === tree.nodes.length;
}

/**
 * A task stored by an edge agent (the `TaskOptiContainer` of the Python
 * code). Parametric containers carry the consensus state exchanged with the
 * neighbouring edges of the decomposition path.
 */
export class Container {
  readonly neighbourEdges: EdgeKey[] = [];
  readonly lambdaSelf = new Map<EdgeKey, Float64Array>();
  readonly lambdaFrom = new Map<EdgeKey, Float64Array>();
  readonly muFrom = new Map<EdgeKey, Float64Array>();
  muSelf: Float64Array;
  /** Current value of the parametric centre and scale. */
  center: Vec2;
  scale: number;
  readonly rows: number;

  constructor(
    readonly task: Task,
    readonly parent: Task | null,
    readonly path: number[],
  ) {
    this.rows = task.shape.A.length;
    this.muSelf = new Float64Array(this.rows);
    this.center = parent ? vscale(parent.center, 1 / (path.length - 1)) : [...task.center];
    this.scale = parent ? 1 / (path.length - 1) : task.scale;
    if (parent) {
      const own = edgeKey(task.source, task.target);
      for (let k = 0; k + 1 < path.length; k++) {
        const e = edgeKey(path[k], path[k + 1]);
        if (e === own) continue;
        if ([path[k], path[k + 1]].some((n) => n === task.source || n === task.target)) this.neighbourEdges.push(e);
      }
      for (const e of this.neighbourEdges) {
        this.lambdaSelf.set(e, new Float64Array(this.rows));
        this.lambdaFrom.set(e, new Float64Array(this.rows));
        this.muFrom.set(e, new Float64Array(this.rows));
      }
    }
  }

  get parametric() {
    return this.parent !== null;
  }

  get interval(): TimeInterval {
    return this.task.interval;
  }

  /** sum_j (lambda_ij - lambda_ji) over the neighbouring edges. */
  consensusAverage(): Float64Array {
    const avg = new Float64Array(this.rows);
    for (const e of this.neighbourEdges) {
      const self = this.lambdaSelf.get(e)!;
      const from = this.lambdaFrom.get(e)!;
      for (let r = 0; r < this.rows; r++) avg[r] += self[r] - from[r];
    }
    return avg;
  }

  stepConsensus(learningRate: number) {
    for (const e of this.neighbourEdges) {
      const lam = this.lambdaSelf.get(e)!;
      const muFrom = this.muFrom.get(e)!;
      for (let r = 0; r < this.rows; r++) lam[r] -= (this.muSelf[r] - muFrom[r]) * learningRate;
    }
  }

  /** The task with the current parameters substituted. */
  deparametrized(): Task {
    return this.parametric ? { ...this.task, center: [...this.center], scale: this.scale } : this.task;
  }
}

// ---------------------------------------------------------------------------
// Conflicting conjunctions (Sec. VI-B): sets of tasks on one edge that must be
// satisfied at a common time, hence whose sets must share a point zeta.

const always = (cs: Container[]) => cs.filter((c) => c.task.op === "G");
const eventually = (cs: Container[]) => cs.filter((c) => c.task.op === "F");

/** Maximal sets, of at least two elements, of always tasks whose intervals have a common point. */
export function maximalIntersectingAlways(containers: Container[]): Container[][] {
  const G = always(containers);
  const candidates = new Map<string, number[]>();
  for (const ci of G) {
    const idx = G.map((ck, k) => (ck.interval.a <= ci.interval.a && ci.interval.a <= ck.interval.b ? k : -1)).filter((k) => k >= 0);
    candidates.set(idx.join(","), idx);
  }
  const all = [...candidates.values()];
  return all
    .filter((c) => c.length >= 2 && !all.some((o) => o.length > c.length && c.every((k) => o.includes(k))))
    .map((c) => c.map((k) => G[k]));
}

function unionCovers(target: TimeInterval, parts: Container[]) {
  const sorted = parts.map((p) => p.interval).sort((p, q) => p.a - q.a);
  let union = { ...sorted[0] };
  for (const iv of sorted.slice(1)) {
    if (iv.a > union.b) return false;
    union = { a: union.a, b: Math.max(union.b, iv.b) };
  }
  return contains(union, target);
}

/** Minimal sets {F task} ∪ {always tasks} whose union of intervals covers the eventually task. */
export function minimalAlwaysCoveringByUnion(containers: Container[]): Container[][] {
  const G = always(containers);
  const sets: Container[][] = [];
  for (const f of eventually(containers)) {
    const inter = G.filter((g) => intersects(g.interval, f.interval));
    const n = inter.length;
    for (let mask = 1; mask < 1 << n; mask++) {
      const subset = inter.filter((_, k) => mask & (1 << k));
      if (unionCovers(f.interval, subset)) sets.push([...subset, f]);
    }
  }
  return sets.filter((s) => !sets.some((o) => o !== s && o.length < s.length && o.every((c) => s.includes(c))));
}

/** For each eventually task, all the always tasks whose interval contains its interval. */
export function alwaysCoveringByIntersection(containers: Container[]): Container[][] {
  const G = always(containers);
  const sets: Container[][] = [];
  for (const f of eventually(containers)) {
    const covering = G.filter((g) => contains(g.interval, f.interval));
    if (covering.length) sets.push([...covering, f]);
  }
  return sets;
}

export function conflictSets(containers: Container[]): Container[][] {
  const all = [...maximalIntersectingAlways(containers), ...minimalAlwaysCoveringByUnion(containers), ...alwaysCoveringByIntersection(containers)];
  const seen = new Set<string>();
  const out: Container[][] = [];
  for (const s of all) {
    const sorted = [...s].sort((p, q) => p.task.id - q.task.id);
    const key = sorted.map((c) => c.task.id).join(",");
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(sorted);
  }
  return out;
}

// ---------------------------------------------------------------------------

interface LocalProgram {
  cost: number[];
  A: number[][];
  /** Right-hand side before the consensus terms are subtracted, already shifted. */
  b0: number[];
  /** x = x' + shift maps the non-negative LP variables back to the problem's. */
  shift: number[];
  etaIndex: Map<Container, number>;
  sharedRow: Map<Container, number>;
  rhoIndex: number;
  zetaIndex: number[];
  zetaSets: Container[][];
}

export interface Exchange {
  from: EdgeKey;
  to: EdgeKey;
  parent: number;
}

/** The computing agent of one communication edge (Sec. VI-C). */
export class EdgeAgent {
  readonly key: EdgeKey;
  readonly containers: Container[] = [];
  readonly parametric: Container[] = [];
  readonly penaltyHistory: number[] = [];
  penalty = 0;
  cost = 0;
  iteration = 0;
  zeta: Vec2[] = [];
  conflicts: Container[][] = [];
  private program: LocalProgram | null = null;

  constructor(
    readonly i: number,
    readonly j: number,
    readonly params: DecompositionParameters,
  ) {
    this.key = edgeKey(i, j);
  }

  get computing() {
    return this.parametric.length > 0;
  }

  add(container: Container) {
    this.containers.push(container);
    if (container.parametric) this.parametric.push(container);
  }

  containerOf(parentId: number) {
    return this.parametric.find((c) => c.parent!.id === parentId) ?? null;
  }

  /** Builds the local program (55): variables [c_k, alpha_k]_k, zeta_q, rho. */
  setup() {
    if (!this.computing) return;
    const B = this.params.communicationRadius;
    const etaIndex = new Map<Container, number>();
    let n = 0;
    for (const c of this.parametric) {
      etaIndex.set(c, n);
      n += 3;
    }
    this.conflicts = conflictSets(this.containers).filter((s) => s.some((c) => c.parametric));
    const zetaIndex = this.conflicts.map(() => {
      const k = n;
      n += 2;
      return k;
    });
    const rhoIndex = n++;

    const shift = new Array(n).fill(0);
    const upper = new Array(n).fill(Infinity);
    for (const [, k] of etaIndex) {
      shift[k] = shift[k + 1] = -B;
      upper[k] = upper[k + 1] = 2 * B;
      shift[k + 2] = SCALE_EPS;
      upper[k + 2] = 1 - SCALE_EPS;
    }
    for (const k of zetaIndex) {
      shift[k] = shift[k + 1] = -B;
      upper[k] = upper[k + 1] = 2 * B;
    }

    const cost = new Array(n).fill(0);
    for (const [, k] of etaIndex) cost[k + 2] = -10;
    cost[rhoIndex] = this.params.penaltyCoefficient;

    const A: number[][] = [];
    const b: number[] = [];
    const row = () => new Array(n).fill(0);

    // Shared inclusion constraints (34)-(35): for every vertex k and face m of the parent,
    //   A_m c + alpha A_m v_k - rho <= (A_m c_P + z_m) / |path edges|  - avg.
    // The sub-sets are homothetic copies of the parent, so for each face only the vertex that
    // sticks out the most along its normal can bind: one row per face is the same constraint.
    const sharedRow = new Map<Container, number>();
    for (const c of this.parametric) {
      sharedRow.set(c, A.length);
      const k0 = etaIndex.get(c)!;
      const P = c.parent!;
      const edges = c.path.length - 1;
      P.shape.A.forEach((a, m) => {
        const r = row();
        r[k0] = a[0];
        r[k0 + 1] = a[1];
        r[k0 + 2] = Math.max(...P.shape.vertices.map((v) => dot(a, v)));
        r[rhoIndex] = -1;
        A.push(r);
        b.push((dot(a, P.center) + P.scale * P.shape.z[m]) / edges);
      });
    }

    // Conflicting conjunctions (47): a common relative position zeta in every set of the conflict.
    this.conflicts.forEach((set, q) => {
      const zq = zetaIndex[q];
      const ref = set[0].task;
      for (const c of set) {
        const same = c.task.source === ref.source && c.task.target === ref.target;
        const sgn = same ? 1 : -1;
        const t = c.task;
        t.shape.A.forEach((a, m) => {
          const r = row();
          r[zq] = sgn * a[0];
          r[zq + 1] = sgn * a[1];
          if (c.parametric) {
            const k0 = etaIndex.get(c)!;
            r[k0] = -a[0];
            r[k0 + 1] = -a[1];
            r[k0 + 2] = -t.shape.z[m];
            A.push(r);
            b.push(0);
          } else {
            A.push(r);
            b.push(dot(a, t.center) + t.scale * t.shape.z[m]);
          }
        });
      }
    });

    // Communication consistency, conservative linear form of (48)-(49):
    //   d · c + alpha R_v <= r_c for directions d on the unit circle.
    for (const c of this.parametric) {
      const k0 = etaIndex.get(c)!;
      const Rv = c.parent!.shape.vertexRadius * c.parent!.scale;
      for (let d = 0; d < COMM_DIRECTIONS; d++) {
        const ang = (2 * Math.PI * d) / COMM_DIRECTIONS;
        const r = row();
        r[k0] = Math.cos(ang);
        r[k0 + 1] = Math.sin(ang);
        r[k0 + 2] = Rv;
        A.push(r);
        b.push(this.params.communicationRadius);
      }
    }

    // Upper bounds on the shifted variables.
    for (let k = 0; k < n; k++) {
      if (!Number.isFinite(upper[k])) continue;
      const r = row();
      r[k] = 1;
      A.push(r);
      b.push(upper[k] + shift[k]);
    }

    // Shift: A (x' + shift) <= b  =>  A x' <= b - A shift.
    const b0 = b.map((bi, i) => bi - A[i].reduce((s, aij, j) => s + aij * shift[j], 0));

    this.program = { cost, A, b0, shift, etaIndex, sharedRow, rhoIndex, zetaIndex, zetaSets: this.conflicts };
  }

  /** Solves the local problem with the current consensus terms and stores the multipliers. */
  solve() {
    this.iteration += 1;
    const p = this.program;
    if (!p) return;
    const b = [...p.b0];
    for (const c of this.parametric) {
      const avg = c.consensusAverage();
      const r0 = p.sharedRow.get(c)!;
      for (let r = 0; r < c.rows; r++) b[r0 + r] -= avg[r];
    }
    const sol = solveLP(p.cost, p.A, b);
    if (!sol) throw new Error(`local problem of edge ${this.key} is infeasible`);
    const x = sol.x.map((v, k) => v + p.shift[k]);
    for (const c of this.parametric) {
      const k0 = p.etaIndex.get(c)!;
      c.center = [x[k0], x[k0 + 1]];
      c.scale = x[k0 + 2];
      const r0 = p.sharedRow.get(c)!;
      for (let r = 0; r < c.rows; r++) c.muSelf[r] = sol.duals[r0 + r];
    }
    this.zeta = p.zetaIndex.map((k) => [x[k], x[k + 1]] as Vec2);
    this.penalty = x[p.rhoIndex];
    this.cost = sol.cost;
    this.penaltyHistory.push(this.penalty);
  }

  stepConsensus() {
    const lr = this.params.learningRate0 / Math.pow(this.iteration, this.params.decayRate);
    for (const c of this.parametric) c.stepConsensus(lr);
  }
}

export interface CriticalTask {
  parent: Task;
  path: number[];
  /** The sub-task containers along the path, in path order. */
  chain: Container[];
}

/**
 * The decomposition of a task set over a communication tree. `step()` runs
 * one iteration of Algorithm 1 on every edge; `finalize()` returns the new,
 * communication-consistent task set.
 */
export class Decomposition {
  readonly agents = new Map<EdgeKey, EdgeAgent>();
  readonly computing: EdgeAgent[];
  readonly critical: CriticalTask[] = [];
  /** Tasks that already live on a communication edge and are kept as they are. */
  readonly consistent: Task[] = [];
  readonly exchanges: Exchange[] = [];
  iteration = 0;
  converged = false;
  private settled = 0;

  constructor(
    readonly tree: Tree,
    readonly tasks: Task[],
    readonly params: DecompositionParameters = DEFAULT_PARAMETERS,
  ) {
    if (!isTree(tree)) throw new Error("the communication graph must be a tree");
    for (const [i, j] of tree.edges) this.agents.set(edgeKey(i, j), new EdgeAgent(i, j, params));
    let nextId = Math.max(0, ...tasks.map((t) => t.id)) + 1;

    for (const task of tasks) {
      const key = edgeKey(task.source, task.target);
      const agent = this.agents.get(key);
      if (agent) {
        this.consistent.push(task);
        agent.add(new Container(task, null, []));
        continue;
      }
      const path = treePath(tree, task.source, task.target);
      const parent = task.source === path[0] ? task : flipped(task);
      const chain: Container[] = [];
      for (let k = 0; k + 1 < path.length; k++) {
        const sub: Task = {
          id: nextId++,
          source: path[k],
          target: path[k + 1],
          shape: parent.shape,
          center: [0, 0],
          scale: 0,
          op: parent.op,
          interval: parent.interval,
          parent: parent.id,
        };
        const container = new Container(sub, parent, path);
        this.agents.get(edgeKey(path[k], path[k + 1]))!.add(container);
        chain.push(container);
      }
      this.critical.push({ parent, path, chain });
    }

    this.computing = [...this.agents.values()].filter((a) => a.computing);
    for (const a of this.computing) a.setup();
    for (const a of this.computing) {
      for (const c of a.parametric) for (const e of c.neighbourEdges) this.exchanges.push({ from: a.key, to: e, parent: c.parent!.id });
    }
  }

  get maxPenalty() {
    return Math.max(0, ...this.computing.map((a) => a.penalty));
  }

  /** sum of the scales along the chain of each critical task: 1 means the chain fills the original set. */
  accuracy(): Map<number, number> {
    const acc = new Map<number, number>();
    for (const { parent, chain } of this.critical) acc.set(parent.id, chain.reduce((s, c) => s + c.scale, 0));
    return acc;
  }

  /** One iteration of Algorithm 1 on every computing edge. */
  step() {
    if (this.converged || !this.computing.length) {
      this.converged = true;
      return;
    }
    // Everyone shares the consensus variables with the neighbouring edges of each path.
    for (const a of this.computing) {
      for (const c of a.parametric) {
        for (const e of c.neighbourEdges) {
          const other = this.agents.get(e)!.containerOf(c.parent!.id)!;
          other.lambdaFrom.set(a.key, Float64Array.from(c.lambdaSelf.get(e)!));
        }
      }
    }
    for (const a of this.computing) a.solve();
    for (const a of this.computing) {
      for (const c of a.parametric) {
        for (const e of c.neighbourEdges) {
          const other = this.agents.get(e)!.containerOf(c.parent!.id)!;
          other.muFrom.set(a.key, Float64Array.from(c.muSelf));
        }
      }
    }
    for (const a of this.computing) a.stepConsensus();
    this.iteration += 1;

    this.settled = this.maxPenalty < this.params.tolerance ? this.settled + 1 : 0;
    if (this.settled >= this.params.settleIterations || this.iteration >= this.params.maxIterations) this.converged = true;
  }

  /** Current sum of the chain of a critical task: centre and scale of the Minkowski sum (Prop. 3). */
  chainSum(critical: CriticalTask): { center: Vec2; scale: number } {
    let center: Vec2 = [0, 0];
    let s = 0;
    for (const c of critical.chain) {
      center = add(center, c.center);
      s += c.scale;
    }
    return { center, scale: s };
  }

  /** The new task graph: consistent tasks plus the de-parametrised sub-tasks. */
  finalize(): Task[] {
    const out = [...this.consistent];
    for (const { chain } of this.critical) for (const c of chain) out.push(c.deparametrized());
    return out;
  }

  /** How far the chain of a critical task sticks out of the original set, in metres (0 when included). */
  inclusionViolation(critical: CriticalTask) {
    const { parent } = critical;
    const { center, scale } = this.chainSum(critical);
    let worst = 0;
    for (const v of parent.shape.vertices) {
      const x = add(center, vscale(v, scale));
      parent.shape.A.forEach((a, m) => {
        worst = Math.max(worst, dot(a, x) - dot(a, parent.center) - parent.scale * parent.shape.z[m]);
      });
    }
    return worst;
  }
}
