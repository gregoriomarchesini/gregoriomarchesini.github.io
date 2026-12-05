import { describe, expect, it } from "vitest";
import { solveLP } from "@/lib/pushing/lp";
import { CircularObstacleBarrier } from "@/lib/pushing/barrier";
import {
  findBackupAllocation,
  integrate,
  PushingController,
  squareLayout,
  type TargetState,
  type Twist,
} from "@/lib/pushing/controller";

describe("solveLP", () => {
  it("solves a textbook program", () => {
    const r = solveLP([-1, -1], [[1, 2], [3, 1]], [4, 6]);
    expect(r).not.toBeNull();
    expect(r!.x[0]).toBeCloseTo(1.6, 9);
    expect(r!.x[1]).toBeCloseTo(1.2, 9);
    expect(r!.cost).toBeCloseTo(-2.8, 9);
  });

  it("handles >= rows through phase 1 and detects infeasibility", () => {
    const r = solveLP([1], [[-1]], [-2]);
    expect(r!.x[0]).toBeCloseTo(2, 9);
    expect(solveLP([1], [[1], [-1]], [1, -2])).toBeNull();
  });

  it("returns null on an unbounded program", () => {
    expect(solveLP([-1], [[-1]], [0])).toBeNull();
  });
});

describe("CircularObstacleBarrier", () => {
  const b = new CircularObstacleBarrier([0, 0], 2, 1);

  it("equals sqrt(k (rho - r)) at rest", () => {
    expect(b.value([5, 0], [0, 0])).toBeCloseTo(Math.sqrt(3), 12);
  });

  it("has gradients matching finite differences", () => {
    const p: [number, number] = [3, 1.5];
    const v: [number, number] = [-0.8, 0.2];
    const h = 1e-6;
    const gp = b.gradP(p, v, 0);
    const gv = b.gradV(p, v, 0);
    expect(gp[0]).toBeCloseTo((b.value([p[0] + h, p[1]], v) - b.value([p[0] - h, p[1]], v)) / (2 * h), 5);
    expect(gp[1]).toBeCloseTo((b.value([p[0], p[1] + h], v) - b.value([p[0], p[1] - h], v)) / (2 * h), 5);
    expect(gv[0]).toBeCloseTo((b.value(p, [v[0] + h, v[1]]) - b.value(p, [v[0] - h, v[1]])) / (2 * h), 5);
    expect(b.dvalueDtau(p, v, 0.3)).toBeCloseTo((b.value(p, v, 0.3 + h) - b.value(p, v, 0.3 - h)) / (2 * h), 5);
  });

  it("finds the minimum of b along a flow heading at the obstacle", () => {
    const { tau, value } = b.bStar([6, 0.5], [-1, 0], 0, 3);
    expect(tau).toBeCloseTo(3, 6);
    expect(value).toBeLessThan(b.value([6, 0.5], [-1, 0], 0));
  });
});

describe("backup allocation", () => {
  it("positively spans the plane with three or four agents", () => {
    const layout = squareLayout(1);
    expect(findBackupAllocation(layout, 4, 5, 10).aMax).toBeGreaterThan(0);
    expect(findBackupAllocation(layout, 3, 5, 10).aMax).toBeGreaterThan(0);
  });
});

function run(seconds: number, command: (t: number) => Twist, start: TargetState) {
  const mass = 10;
  const inertia = (mass * 1 * 1) / 6;
  const controller = new PushingController(1, mass, inertia, [{ center: [0, 0], radius: 1.5 }]);
  const dt = 0.01;
  let state = start;
  let minClearance = Infinity;
  const modes = new Set<string>();
  const speeds: number[] = [];
  for (let t = 0; t < seconds; t += dt) {
    const out = controller.update(t, dt, state, command(t));
    modes.add(out.mode);
    state = integrate(state, out.wrench, mass, inertia, dt);
    const clearance = Math.hypot(state.p[0], state.p[1]) - controller.effectiveRadii[0];
    minClearance = Math.min(minClearance, clearance);
    speeds.push(Math.hypot(state.v[0], state.v[1]));
  }
  return { controller, state, minClearance, modes, speeds };
}

describe("closed loop", () => {
  it("never enters the inflated obstacle when driven straight at it", () => {
    const { minClearance } = run(25, () => [1, 0, 0], { p: [-6, 0.2], theta: 0, v: [0, 0], omega: 0 });
    expect(minClearance).toBeGreaterThan(-1e-3);
  });

  it("tracks the commanded velocity in free space", () => {
    const { state, speeds } = run(12, () => [0, -0.8, 0], { p: [-6, 6], theta: 0, v: [0, 0], omega: 0 });
    expect(state.v[1]).toBeCloseTo(-0.8, 1);
    expect(Math.abs(state.v[0])).toBeLessThan(0.05);
    expect(speeds[speeds.length - 1]).toBeGreaterThan(0.75);
  });

  it("reconfigures the team when the command changes direction", () => {
    const { modes } = run(20, (t) => (t < 8 ? [1, 0, 0] : [0, 1, 0.4]), { p: [-6, 6], theta: 0, v: [0, 0], omega: 0 });
    expect(modes.has("reconfiguration")).toBe(true);
    expect(modes.has("primary")).toBe(true);
  });
});
