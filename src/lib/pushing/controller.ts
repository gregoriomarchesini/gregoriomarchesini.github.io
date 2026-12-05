/**
 * Planar port of the hybrid CLF/CBF pushing controller of
 *
 *   G. Marchesini et al., "Multi-Agent Transportation of Free-Flyers in
 *   Microgravity Via Pushing Interaction Under Human-in-the-Loop Control".
 *
 * The target is a square in the plane with state (p, theta, v, omega). Each
 * agent pushes with a non-negative force along a fixed inward direction at a
 * fixed contact on the hull. The controller decides the push magnitudes every
 * cycle through a small linear program and, on a slower timescale, where the
 * agents should stand, through the three-mode hybrid automaton of Sec. V:
 *
 *   primary          optimised allocation, predictive barrier Q* >= 0  (23)
 *   backup           fixed allocation M^bak, plain barrier Q >= 0       (17)
 *   reconfiguration  target unactuated for delta seconds while the agents travel
 *
 * The mixed-integer allocation program (20) is replaced by exhaustive
 * enumeration: with a dozen contacts and four agents there are only 495
 * allocations, each scored by the same thrust program, so the result is the
 * exact optimum of the paper's program.
 */

import { CircularObstacleBarrier, dot, norm, type Vec2 } from "./barrier";
import { solveLP } from "./lp";

// ---------------------------------------------------------------------------
// Geometry
// ---------------------------------------------------------------------------

export interface Layout {
  /** Body-frame contact points on the hull. */
  positions: Vec2[];
  /** Unit push directions, pointing into the target. */
  directions: Vec2[];
  /** Wrench matrix (3 x n): force x, force y, torque per unit thrust. */
  B: [number[], number[], number[]];
}

/**
 * Twelve contacts on a square of the given side: two per face, offset by a
 * quarter side so that a face push can also turn the target, plus the four
 * corners pushing along the diagonals, which let a small team positively span
 * the plane (Assumption 2). Faces first, corners last.
 */
export function squareLayout(side: number): Layout {
  const h = side / 2;
  const q = side / 4;
  const positions: Vec2[] = [];
  const directions: Vec2[] = [];
  const faces: [Vec2, Vec2][] = [
    [[1, 0], [0, 1]],
    [[-1, 0], [0, 1]],
    [[0, 1], [1, 0]],
    [[0, -1], [1, 0]],
  ];
  for (const [normal, along] of faces) {
    for (const s of [-1, 1]) {
      positions.push([normal[0] * h + along[0] * s * q, normal[1] * h + along[1] * s * q]);
      directions.push([-normal[0], -normal[1]]);
    }
  }
  const r2 = Math.SQRT1_2;
  for (const sx of [-1, 1]) {
    for (const sy of [-1, 1]) {
      positions.push([sx * h, sy * h]);
      directions.push([-sx * r2, -sy * r2]);
    }
  }
  const B: [number[], number[], number[]] = [[], [], []];
  positions.forEach((r, i) => {
    const d = directions[i];
    B[0].push(d[0]);
    B[1].push(d[1]);
    B[2].push(r[0] * d[1] - r[1] * d[0]);
  });
  return { positions, directions, B };
}

export function rotation(theta: number): [Vec2, Vec2] {
  const c = Math.cos(theta);
  const s = Math.sin(theta);
  return [
    [c, -s],
    [s, c],
  ];
}

export const rotate = (R: [Vec2, Vec2], a: Vec2): Vec2 => [
  R[0][0] * a[0] + R[0][1] * a[1],
  R[1][0] * a[0] + R[1][1] * a[1],
];
export const rotateT = (R: [Vec2, Vec2], a: Vec2): Vec2 => [
  R[0][0] * a[0] + R[1][0] * a[1],
  R[0][1] * a[0] + R[1][1] * a[1],
];

function combinations(n: number, k: number): number[][] {
  const out: number[][] = [];
  const pick: number[] = [];
  const visit = (start: number) => {
    if (pick.length === k) {
      out.push([...pick]);
      return;
    }
    for (let i = start; i <= n - (k - pick.length); i++) {
      pick.push(i);
      visit(i + 1);
      pick.pop();
    }
  };
  visit(0);
  return out;
}

function permutations(n: number): number[][] {
  const out: number[][] = [];
  const used = new Array(n).fill(false);
  const cur: number[] = [];
  const visit = () => {
    if (cur.length === n) {
      out.push([...cur]);
      return;
    }
    for (let i = 0; i < n; i++) {
      if (used[i]) continue;
      used[i] = true;
      cur.push(i);
      visit();
      cur.pop();
      used[i] = false;
    }
  };
  visit();
  return out;
}

// ---------------------------------------------------------------------------
// Backup allocation and a_max (Eq. 7)
// ---------------------------------------------------------------------------

/**
 * `min over unit e of sum_i max(0, e · d_i)`, exactly: on the circle the
 * function is a sum of clipped cosines whose minimum lies where one term
 * switches on or off, i.e. at `e` orthogonal to one of the directions.
 */
export function worstCaseAuthority(directions: Vec2[]): number {
  if (directions.length === 0) return 0;
  let best = Infinity;
  for (const d of directions) {
    for (const e of [[-d[1], d[0]] as Vec2, [d[1], -d[0]] as Vec2]) {
      let total = 0;
      for (const di of directions) total += Math.max(0, dot(e, di));
      best = Math.min(best, total);
    }
  }
  return best;
}

/**
 * The backup allocation `M^bak` of Assumption 2: the team placement with the
 * largest worst-case linear acceleration `a_max`, ties broken by torque
 * authority in both senses.
 */
export function findBackupAllocation(layout: Layout, nAgents: number, uMax: number, mass: number) {
  let bestColumns: number[] = [];
  let bestAMax = -Infinity;
  let bestTorque = -Infinity;
  for (const columns of combinations(layout.positions.length, nAgents)) {
    const aMax = (uMax / mass) * worstCaseAuthority(columns.map((c) => layout.directions[c]));
    let plus = 0;
    let minus = 0;
    for (const c of columns) {
      const tau = layout.B[2][c];
      plus += Math.max(0, tau);
      minus += Math.max(0, -tau);
    }
    const torque = Math.min(plus, minus);
    if (aMax > bestAMax + 1e-12 || (Math.abs(aMax - bestAMax) <= 1e-12 && torque > bestTorque + 1e-12)) {
      bestAMax = aMax;
      bestTorque = torque;
      bestColumns = columns;
    }
  }
  return { columns: bestColumns, aMax: bestAMax };
}

/** Matches agents to new contacts minimising the total travel (Hungarian, by enumeration). */
export function assignAgents(current: number[], target: number[], points: Vec2[]): number[] {
  let best: number[] = target;
  let bestCost = Infinity;
  for (const perm of permutations(current.length)) {
    let cost = 0;
    for (let j = 0; j < current.length; j++) {
      const a = points[current[j]];
      const b = points[target[perm[j]]];
      cost += Math.hypot(a[0] - b[0], a[1] - b[1]);
    }
    if (cost < bestCost - 1e-12) {
      bestCost = cost;
      best = perm.map((k) => target[k]);
    }
  }
  return best;
}

// ---------------------------------------------------------------------------
// Thrust program (35)/(36) with a frozen allocation
// ---------------------------------------------------------------------------

export interface ConstraintRow {
  row: number[];
  c: number;
}

export interface ThrustSolution {
  feasible: boolean;
  thrusts: number[];
  shortfallLinear: number;
  shortfallAngular: number;
  cost: number;
}

const INFEASIBLE: ThrustSolution = { feasible: false, thrusts: [], shortfallLinear: NaN, shortfallAngular: NaN, cost: NaN };

/**
 * minimise  sum(u) + w_lin s_lin + w_ang s_ang
 * subject to 0 <= u <= u_max, s >= 0,
 *            clf_const + clf_row · u <= rho_min + s      (one row per channel)
 *            cbf_const + cbf_row · u >= 0                (hard)
 */
export function solveThrust(
  uMax: number,
  weights: [number, number],
  clfLinear: ConstraintRow,
  clfAngular: ConstraintRow,
  cbf: ConstraintRow,
  rhoMin: [number, number],
): ThrustSolution {
  const n = cbf.row.length;
  const c = [...new Array(n).fill(1), weights[0], weights[1]];
  const A: number[][] = [];
  const b: number[] = [];
  for (let i = 0; i < n; i++) {
    const row = new Array(n + 2).fill(0);
    row[i] = 1;
    A.push(row);
    b.push(uMax);
  }
  A.push([...clfLinear.row, -1, 0]);
  b.push(rhoMin[0] - clfLinear.c);
  A.push([...clfAngular.row, 0, -1]);
  b.push(rhoMin[1] - clfAngular.c);
  A.push([...cbf.row.map((x) => -x), 0, 0]);
  b.push(cbf.c);

  const result = solveLP(c, A, b);
  if (!result) return INFEASIBLE;
  const thrusts = result.x.slice(0, n).map((u) => Math.min(Math.max(u, 0), uMax));
  let residual = cbf.c;
  for (let i = 0; i < n; i++) residual += cbf.row[i] * thrusts[i];
  if (residual < -1e-7) return INFEASIBLE;
  return {
    feasible: true,
    thrusts,
    shortfallLinear: Math.max(result.x[n], 0),
    shortfallAngular: Math.max(result.x[n + 1], 0),
    cost: result.cost,
  };
}

// ---------------------------------------------------------------------------
// Hybrid supervisor (Sec. V)
// ---------------------------------------------------------------------------

export type Mode = "primary" | "backup" | "reconfiguration";

export interface Guards {
  inSafeSet: boolean;
  inPredictiveSafeSet: boolean;
  flowStaysInPredictiveSafeSet: boolean;
  decayDemandLinear: number;
  decayDemandAngular: number;
  trackingErrorLinear: number;
  trackingErrorAngular: number;
}

export interface CycleResult {
  mode: Mode;
  columns: number[];
  thrusts: number[];
  applyWrench: boolean;
  feasible: boolean;
  usedPredictiveBarrier: boolean;
  progress: number;
  targetColumns: number[];
  transition: string;
  note: string;
  shortfallLinear: number;
  shortfallAngular: number;
}

export interface SupervisorOptions {
  reoptPeriod: number;
  trackingDeficitTrigger: number;
  trackingErrorFloorLinear: number;
  trackingErrorFloorAngular: number;
  deficitWeightLinear: number;
  deficitWeightAngular: number;
}

type SolveThrust = (columns: number[], predictive: boolean) => ThrustSolution;
type SolveAllocation = () => { feasible: boolean; columns: number[] };

export class HybridSupervisor {
  mode: Mode = "backup";
  columns: number[];
  targetColumns: number[];
  transitFrom: number[];
  nextMode: Mode = "backup";
  timer = 0;
  lastReoptTime = -Infinity;

  constructor(
    readonly backupColumns: number[],
    readonly points: Vec2[],
    readonly delta: number,
    readonly opts: SupervisorOptions,
  ) {
    this.columns = [...backupColumns];
    this.targetColumns = [...backupColumns];
    this.transitFrom = [...backupColumns];
  }

  step(t: number, dt: number, guards: Guards, solveThrust: SolveThrust, solveAllocation: SolveAllocation): CycleResult {
    if (this.mode === "reconfiguration") {
      const result = this.stepReconfiguration(t, dt);
      if (result) return result;
    }
    if (this.mode === "primary") return this.stepPrimary(t, guards, solveThrust, solveAllocation);
    return this.stepBackup(t, guards, solveThrust, solveAllocation);
  }

  private stepReconfiguration(t: number, dt: number): CycleResult | null {
    this.timer += dt;
    if (this.timer < this.delta - 1e-9) {
      return this.transitResult("", Math.min(this.timer / this.delta, 1));
    }
    // Reset map: the physical state is unchanged, the agents are at their new contacts.
    this.columns = [...this.targetColumns];
    this.transitFrom = [...this.columns];
    this.timer = 0;
    this.mode = this.nextMode;
    this.lastReoptTime = t;
    return null;
  }

  private stepPrimary(t: number, guards: Guards, solveThrust: SolveThrust, solveAllocation: SolveAllocation): CycleResult {
    // A numerical excursion out of B* cannot be repaired by a reconfiguration
    // (its guard needs B*): hold the allocation on the plain constraint Q.
    const predictive = guards.inPredictiveSafeSet;
    const solution = solveThrust(this.columns, predictive);
    let note = predictive ? "" : "outside B*: plain barrier on the current allocation";

    let transition = "";
    if (!solution.feasible) {
      transition = this.requestReconfiguration(guards, solveAllocation, "primary program infeasible");
    } else if (t - this.lastReoptTime >= this.opts.reoptPeriod) {
      this.lastReoptTime = t;
      transition = this.maybeImprove(guards, solveAllocation, solution);
    }

    if (transition && this.mode === "backup") {
      const result = this.stepBackup(t, guards, solveThrust, solveAllocation);
      result.transition = transition;
      return result;
    }
    if (transition) return this.transitResult(transition, 0);

    if (!solution.feasible) note = "hard CBF infeasible; no wrench applied";
    return {
      mode: "primary",
      columns: [...this.columns],
      thrusts: this.thrustsOf(solution),
      applyWrench: solution.feasible,
      feasible: solution.feasible,
      usedPredictiveBarrier: predictive,
      progress: 0,
      targetColumns: [...this.columns],
      transition: "",
      note,
      shortfallLinear: solution.shortfallLinear,
      shortfallAngular: solution.shortfallAngular,
    };
  }

  private stepBackup(t: number, guards: Guards, solveThrust: SolveThrust, solveAllocation: SolveAllocation): CycleResult {
    const solution = solveThrust(this.columns, false);
    let transition = "";
    if (t - this.lastReoptTime >= this.opts.reoptPeriod && guards.inPredictiveSafeSet) {
      this.lastReoptTime = t;
      transition = this.maybeImprove(guards, solveAllocation, solution);
    }
    if (transition) return this.transitResult(transition, 0);
    return {
      mode: "backup",
      columns: [...this.columns],
      thrusts: this.thrustsOf(solution),
      applyWrench: solution.feasible,
      feasible: solution.feasible,
      usedPredictiveBarrier: false,
      progress: 0,
      targetColumns: [...this.columns],
      transition: "",
      note: solution.feasible ? "" : "hard backup CBF infeasible; no wrench applied",
      shortfallLinear: solution.shortfallLinear,
      shortfallAngular: solution.shortfallAngular,
    };
  }

  private static channelDeficit(shortfall: number, demand: number, error: number, floor: number): number {
    if (error < floor || demand <= 1e-12 || !Number.isFinite(shortfall)) return 0;
    return shortfall / demand;
  }

  /** How much of the demanded Lyapunov decay the flown allocation misses, in [0, 1]. */
  trackingDeficit(guards: Guards, solution: ThrustSolution): number {
    const o = this.opts;
    const lin = HybridSupervisor.channelDeficit(
      solution.shortfallLinear, guards.decayDemandLinear, guards.trackingErrorLinear, o.trackingErrorFloorLinear);
    const ang = HybridSupervisor.channelDeficit(
      solution.shortfallAngular, guards.decayDemandAngular, guards.trackingErrorAngular, o.trackingErrorFloorAngular);
    return o.deficitWeightLinear * lin + o.deficitWeightAngular * ang;
  }

  private maybeImprove(guards: Guards, solveAllocation: SolveAllocation, current: ThrustSolution): string {
    if (!guards.inPredictiveSafeSet || !guards.flowStaysInPredictiveSafeSet) return "";
    const deficit = this.trackingDeficit(guards, current);
    if (deficit <= this.opts.trackingDeficitTrigger) return "";
    const proposal = solveAllocation();
    if (!proposal.feasible || proposal.columns.length === 0) return "";
    if (sameAllocation(proposal.columns, this.columns)) return "";
    const previous = this.mode;
    this.enterReconfiguration(proposal.columns, "primary");
    return `${previous === "backup" ? "q^bak" : "q*"} → q^rec → q* (deficit ${deficit.toFixed(2)})`;
  }

  private requestReconfiguration(guards: Guards, solveAllocation: SolveAllocation, reason: string): string {
    // G(q -> q^rec) = B*: coasting for delta is only safe from B*.
    if (!guards.inPredictiveSafeSet) return "";
    if (guards.flowStaysInPredictiveSafeSet) {
      const proposal = solveAllocation();
      if (proposal.feasible && proposal.columns.length && !sameAllocation(proposal.columns, this.columns)) {
        this.enterReconfiguration(proposal.columns, "primary");
        return `q* → q^rec → q* (${reason})`;
      }
    }
    if (sameAllocation(this.backupColumns, this.columns)) {
      this.mode = "backup";
      return `q* → q^bak (${reason}; backup allocation already occupied)`;
    }
    this.enterReconfiguration(this.backupColumns, "backup");
    return `q* → q^rec → q^bak (${reason})`;
  }

  private enterReconfiguration(target: number[], nextMode: Mode) {
    const assignment = assignAgents(this.columns, target, this.points);
    this.transitFrom = [...this.columns];
    this.targetColumns = assignment;
    this.nextMode = nextMode;
    this.timer = 0;
    this.mode = "reconfiguration";
  }

  private transitResult(transition: string, progress: number): CycleResult {
    return {
      mode: "reconfiguration",
      columns: [...this.transitFrom],
      thrusts: new Array(this.columns.length).fill(0),
      applyWrench: false,
      feasible: true,
      usedPredictiveBarrier: false,
      progress,
      targetColumns: [...this.targetColumns],
      transition,
      note: "agents in transit, target unactuated",
      shortfallLinear: NaN,
      shortfallAngular: NaN,
    };
  }

  private thrustsOf(solution: ThrustSolution): number[] {
    if (!solution.feasible || solution.thrusts.length !== this.columns.length) {
      return new Array(this.columns.length).fill(0);
    }
    return solution.thrusts;
  }
}

function sameAllocation(a: number[], b: number[]): boolean {
  const sa = new Set(a);
  return a.length === b.length && b.every((x) => sa.has(x));
}

// ---------------------------------------------------------------------------
// Controller
// ---------------------------------------------------------------------------

export interface TargetState {
  p: Vec2;
  theta: number;
  v: Vec2;
  omega: number;
}

export interface Obstacle {
  center: Vec2;
  radius: number;
}

export interface ControllerConfig {
  numAgents: number;
  uMax: number;
  reconfigDelta: number;
  clfGainLinear: number;
  clfGainAngular: number;
  barrierGain: number;
  barrierEpsilon: number;
  reconfigurationBarrierMargin: number;
  clfSlackWeightLinear: number;
  clfSlackWeightAngular: number;
  /** Price of moving one agent in the allocation program (20): keeps ties in place. */
  switchCost: number;
  filterGain: number;
  etaBar: number;
  reoptPeriod: number;
  trackingDeficitTrigger: number;
  deficitWeightLinear: number;
  deficitWeightAngular: number;
  trackingErrorFloorLinear: number;
  trackingErrorFloorAngular: number;
  chaserStandoff: number;
}

export const DEFAULT_CONFIG: ControllerConfig = {
  numAgents: 4,
  uMax: 5,
  reconfigDelta: 2,
  clfGainLinear: 2,
  clfGainAngular: 2,
  barrierGain: 1,
  barrierEpsilon: 0.03,
  reconfigurationBarrierMargin: 0.03,
  clfSlackWeightLinear: 1000,
  clfSlackWeightAngular: 1000,
  switchCost: 0.1,
  filterGain: 10,
  etaBar: 1,
  reoptPeriod: 1,
  trackingDeficitTrigger: 0.25,
  deficitWeightLinear: 0.5,
  deficitWeightAngular: 0.5,
  trackingErrorFloorLinear: 0.05,
  trackingErrorFloorAngular: 0.01,
  chaserStandoff: 0.15,
};

/** Twist of the planar target: `[v_x, v_y, omega]`. */
export type Twist = [number, number, number];

export interface ControlOutput extends CycleResult {
  /** Body-frame wrench `[F_x, F_y, tau]` to apply this cycle. */
  wrench: [number, number, number];
  barrier: number;
  barrierStar: number;
  tauStar: number;
  reference: Twist;
  activeObstacle: number;
}

/** `ssat(eta, eta_bar) = eta_bar tanh(||eta|| / eta_bar) eta / ||eta||` (8). */
function smoothSaturation(x: Twist, bound: number): Twist {
  const n = Math.hypot(x[0], x[1], x[2]);
  if (n < 1e-9 || bound <= 0) return [...x];
  const s = (bound * Math.tanh(n / bound)) / n;
  return [x[0] * s, x[1] * s, x[2] * s];
}

interface Rows {
  clfLinear: ConstraintRow;
  clfAngular: ConstraintRow;
  cbf: ConstraintRow;
  rhoMin: [number, number];
}

export class PushingController {
  readonly config: ControllerConfig;
  readonly layout: Layout;
  readonly attachPoints: Vec2[];
  readonly backupColumns: number[];
  readonly aMax: number;
  readonly targetRadius: number;
  readonly effectiveRadii: number[];
  readonly barriers: CircularObstacleBarrier[];
  readonly supervisor: HybridSupervisor;
  readonly allocations: number[][];

  etaF: Twist = [0, 0, 0];
  etaFDot: Twist = [0, 0, 0];
  activeObstacle = 0;

  private clfRows: [ConstraintRow, ConstraintRow] = [{ row: [], c: 0 }, { row: [], c: 0 }];
  private cbfRows: { predictive: ConstraintRow; plain: ConstraintRow } = { predictive: { row: [], c: 0 }, plain: { row: [], c: 0 } };
  private rhoMin: [number, number] = [0, 0];
  private cycle: { state: TargetState; etaD: Twist } | null = null;
  private arrival: Rows | null = null;

  constructor(
    readonly side: number,
    readonly mass: number,
    readonly inertia: number,
    readonly obstacles: Obstacle[],
    config: Partial<ControllerConfig> = {},
  ) {
    this.config = { ...DEFAULT_CONFIG, ...config };
    this.layout = squareLayout(side);
    const so = this.config.chaserStandoff;
    this.attachPoints = this.layout.positions.map((r, i) => [
      r[0] - so * this.layout.directions[i][0],
      r[1] - so * this.layout.directions[i][1],
    ]);
    const backup = findBackupAllocation(this.layout, this.config.numAgents, this.config.uMax, mass);
    this.backupColumns = backup.columns;
    this.aMax = backup.aMax > 0 ? backup.aMax : 1;
    this.targetRadius = Math.SQRT2 * (side / 2);
    this.effectiveRadii = obstacles.map((o) => o.radius + this.targetRadius);
    this.barriers = obstacles.map((o, i) => new CircularObstacleBarrier(o.center, this.effectiveRadii[i], 2 * this.aMax));
    this.allocations = combinations(this.layout.positions.length, this.config.numAgents);
    this.supervisor = new HybridSupervisor(this.backupColumns, this.attachPoints, this.config.reconfigDelta, {
      reoptPeriod: this.config.reoptPeriod,
      trackingDeficitTrigger: this.config.trackingDeficitTrigger,
      trackingErrorFloorLinear: this.config.trackingErrorFloorLinear,
      trackingErrorFloorAngular: this.config.trackingErrorFloorAngular,
      deficitWeightLinear: this.config.deficitWeightLinear,
      deficitWeightAngular: this.config.deficitWeightAngular,
    });
  }

  get barrier(): CircularObstacleBarrier {
    return this.barriers[this.activeObstacle];
  }

  /** Body-frame wrench `B M u` (6). */
  wrench(columns: number[], thrusts: number[]): [number, number, number] {
    const w: [number, number, number] = [0, 0, 0];
    columns.forEach((c, j) => {
      w[0] += this.layout.B[0][c] * thrusts[j];
      w[1] += this.layout.B[1][c] * thrusts[j];
      w[2] += this.layout.B[2][c] * thrusts[j];
    });
    return w;
  }

  /** One control cycle: the human command `etaD` in, the wrench to apply out. */
  update(t: number, dt: number, state: TargetState, etaD: Twist): ControlOutput {
    const cfg = this.config;
    const delta = cfg.reconfigDelta;
    const { p, v, theta, omega } = state;
    const R = rotation(theta);

    // Enforce the obstacle with the smallest surface clearance.
    let bestClearance = Infinity;
    this.obstacles.forEach((o, i) => {
      const clearance = Math.hypot(p[0] - o.center[0], p[1] - o.center[1]) - this.effectiveRadii[i];
      if (clearance < bestClearance) {
        bestClearance = clearance;
        this.activeObstacle = i;
      }
    });
    const barrier = this.barrier;

    // Reference filter (8).
    this.etaFDot = smoothSaturation(
      [cfg.filterGain * (this.etaF[0] - etaD[0]), cfg.filterGain * (this.etaF[1] - etaD[1]), cfg.filterGain * (this.etaF[2] - etaD[2])],
      cfg.etaBar,
    ).map((x) => -x) as Twist;
    this.etaF = [this.etaF[0] + this.etaFDot[0] * dt, this.etaF[1] + this.etaFDot[1] * dt, this.etaF[2] + this.etaFDot[2] * dt];

    this.clfRows = this.clfTerms(v, omega, R, this.etaF, this.etaFDot);
    this.rhoMin = this.nominalDecay(v, omega, this.etaF);
    const now = barrier.bStar(p, v, 0, delta);
    const arrival = barrier.bStar(p, v, delta, 2 * delta);
    this.cbfRows = {
      predictive: this.cbfTerms(barrier, p, v, R, now.tau, cfg.barrierEpsilon),
      plain: this.cbfTerms(barrier, p, v, R, 0, cfg.barrierEpsilon),
    };
    const bValue = barrier.value(p, v, 0);
    this.cycle = { state, etaD };
    this.arrival = null;

    const margin = Math.max(cfg.reconfigurationBarrierMargin, cfg.barrierEpsilon);
    const guards: Guards = {
      inSafeSet: bValue >= 0,
      inPredictiveSafeSet: now.value >= margin,
      flowStaysInPredictiveSafeSet: arrival.value >= margin,
      decayDemandLinear: -this.rhoMin[0],
      decayDemandAngular: -this.rhoMin[1],
      trackingErrorLinear: norm([v[0] - this.etaF[0], v[1] - this.etaF[1]]),
      trackingErrorAngular: Math.abs(omega - this.etaF[2]),
    };

    const result = this.supervisor.step(
      t, dt, guards,
      (columns, predictive) => this.solveThrustAt(columns, predictive, false),
      () => this.solveAllocation(),
    );

    return {
      ...result,
      wrench: result.applyWrench ? this.wrench(result.columns, result.thrusts) : [0, 0, 0],
      barrier: bValue,
      barrierStar: now.value,
      tauStar: now.tau,
      reference: [...this.etaF],
      activeObstacle: this.activeObstacle,
    };
  }

  /** Rows of the two CLF constraints (11)-(12), one per channel, over all contacts. */
  private clfTerms(v: Vec2, omega: number, R: [Vec2, Vec2], etaF: Twist, etaFDot: Twist): [ConstraintRow, ConstraintRow] {
    const B = this.layout.B;
    const eV: Vec2 = [v[0] - etaF[0], v[1] - etaF[1]];
    const eW = omega - etaF[2];
    const a = rotateT(R, eV); // e_v^T R
    const linear = B[0].map((_, j) => (a[0] * B[0][j] + a[1] * B[1][j]) / this.mass);
    const angular = B[2].map((bj) => (eW * bj) / this.inertia);
    return [
      { row: linear, c: -(eV[0] * etaFDot[0] + eV[1] * etaFDot[1]) },
      { row: angular, c: -eW * etaFDot[2] },
    ];
  }

  private nominalDecay(v: Vec2, omega: number, etaF: Twist): [number, number] {
    const eV: Vec2 = [v[0] - etaF[0], v[1] - etaF[1]];
    const eW = omega - etaF[2];
    return [-this.config.clfGainLinear * dot(eV, eV), -this.config.clfGainAngular * eW * eW];
  }

  /** Row of the barrier constraint `Q >= 0` (17) or `Q* >= 0` (23). */
  private cbfTerms(barrier: CircularObstacleBarrier, p: Vec2, v: Vec2, R: [Vec2, Vec2], tau: number, epsilon: number): ConstraintRow {
    const { drift, gradV, value } = barrier.constraintTerms(p, v, tau);
    const g = rotateT(R, gradV);
    const B = this.layout.B;
    return {
      row: B[0].map((_, j) => (g[0] * B[0][j] + g[1] * B[1][j]) / this.mass),
      c: drift + this.config.barrierGain * (value - epsilon),
    };
  }

  /**
   * CLF and CBF rows at `phi(delta, xi)`, where a new allocation would start
   * pushing. The coast is exact (no force in q^rec); the reference filter keeps
   * running with the operator's command held.
   */
  private arrivalRows(): Rows {
    if (this.arrival) return this.arrival;
    const cfg = this.config;
    const delta = cfg.reconfigDelta;
    const { state, etaD } = this.cycle!;
    const pD: Vec2 = [state.p[0] + state.v[0] * delta, state.p[1] + state.v[1] * delta];
    const thetaD = state.theta + state.omega * delta;

    let etaF: Twist = [...this.etaF];
    let etaFDot: Twist = [...this.etaFDot];
    const steps = Math.max(1, Math.ceil(delta / 0.01));
    const step = delta / steps;
    for (let i = 0; i < steps; i++) {
      etaFDot = smoothSaturation(
        [cfg.filterGain * (etaF[0] - etaD[0]), cfg.filterGain * (etaF[1] - etaD[1]), cfg.filterGain * (etaF[2] - etaD[2])],
        cfg.etaBar,
      ).map((x) => -x) as Twist;
      etaF = [etaF[0] + etaFDot[0] * step, etaF[1] + etaFDot[1] * step, etaF[2] + etaFDot[2] * step];
    }

    const R = rotation(thetaD);
    const [clfLinear, clfAngular] = this.clfTerms(state.v, state.omega, R, etaF, etaFDot);
    const rhoMin = this.nominalDecay(state.v, state.omega, etaF);
    const { tau } = this.barrier.bStar(state.p, state.v, delta, 2 * delta);
    const cbf = this.cbfTerms(this.barrier, pD, state.v, R, Math.max(tau - delta, 0), cfg.barrierEpsilon);
    this.arrival = { clfLinear, clfAngular, cbf, rhoMin };
    return this.arrival;
  }

  private rows(predictive: boolean, atArrival: boolean): Rows {
    if (atArrival) return this.arrivalRows();
    return {
      clfLinear: this.clfRows[0],
      clfAngular: this.clfRows[1],
      cbf: predictive ? this.cbfRows.predictive : this.cbfRows.plain,
      rhoMin: this.rhoMin,
    };
  }

  private solveThrustAt(columns: number[], predictive: boolean, atArrival: boolean): ThrustSolution {
    const r = this.rows(predictive, atArrival);
    const pick = (row: ConstraintRow): ConstraintRow => ({ row: columns.map((c) => row.row[c]), c: row.c });
    return solveThrust(
      this.config.uMax,
      [this.config.clfSlackWeightLinear, this.config.clfSlackWeightAngular],
      pick(r.clfLinear), pick(r.clfAngular), pick(r.cbf), r.rhoMin,
    );
  }

  /** The allocation program (20), solved exactly by enumeration at the arrival state. */
  private solveAllocation(): { feasible: boolean; columns: number[] } {
    let best: number[] = [];
    let bestCost = Infinity;
    const current = new Set(this.supervisor.columns);
    for (const columns of this.allocations) {
      const s = this.solveThrustAt(columns, true, true);
      if (!s.feasible) continue;
      const moved = columns.filter((c) => !current.has(c)).length;
      const cost = s.cost + this.config.switchCost * moved;
      if (cost < bestCost - 1e-9) {
        bestCost = cost;
        best = columns;
      }
    }
    return { feasible: best.length > 0, columns: best };
  }
}

// ---------------------------------------------------------------------------
// Target dynamics (1)-(3), planar
// ---------------------------------------------------------------------------

/** One RK4 step of the free-floating square under a body-frame wrench. */
export function integrate(state: TargetState, wrench: [number, number, number], mass: number, inertia: number, dt: number): TargetState {
  type S = [number, number, number, number, number, number];
  const pack = (s: TargetState): S => [s.p[0], s.p[1], s.theta, s.v[0], s.v[1], s.omega];
  const deriv = (s: S): S => {
    const R = rotation(s[2]);
    const f = rotate(R, [wrench[0], wrench[1]]);
    return [s[3], s[4], s[5], f[0] / mass, f[1] / mass, wrench[2] / inertia];
  };
  const add = (a: S, b: S, h: number): S => a.map((x, i) => x + h * b[i]) as S;
  const s0 = pack(state);
  const k1 = deriv(s0);
  const k2 = deriv(add(s0, k1, dt / 2));
  const k3 = deriv(add(s0, k2, dt / 2));
  const k4 = deriv(add(s0, k3, dt));
  const s = s0.map((x, i) => x + (dt / 6) * (k1[i] + 2 * k2[i] + 2 * k3[i] + k4[i])) as S;
  return { p: [s[0], s[1]], theta: s[2], v: [s[3], s[4]], omega: s[5] };
}
