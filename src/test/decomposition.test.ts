import { describe, expect, it } from "vitest";
import { solveLP } from "@/lib/pushing/lp";
import { Decomposition, conflictSets, Container, treePath } from "@/lib/decomposition/decomposition";
import { regularPolytope, robustness, type Task } from "@/lib/decomposition/stl";
import { FORMATIONS, TREES } from "@/lib/decomposition/scenario";
import { DecompositionGame } from "@/lib/decomposition/game";

describe("LP duals", () => {
  it("returns the multiplier of the active row", () => {
    // min -x s.t. x <= 3: dual 1 on the only row.
    const r = solveLP([-1], [[1]], [3])!;
    expect(r.x[0]).toBeCloseTo(3, 9);
    expect(r.duals[0]).toBeCloseTo(1, 9);
    // min x s.t. -x <= -2 (x >= 2, flipped row): dual 1.
    const q = solveLP([1], [[-1]], [-2])!;
    expect(q.duals[0]).toBeCloseTo(1, 9);
  });
});

const shape = regularPolytope(5, 0.5);
let id = 1;
const mk = (source: number, target: number, op: "F" | "G", a: number, b: number): Task => ({
  id: id++,
  source,
  target,
  shape,
  center: [1, 0],
  scale: 1,
  op,
  interval: { a, b },
});

describe("conflict sets", () => {
  it("groups overlapping always tasks and eventually tasks covered by them", () => {
    const cs = [mk(1, 2, "G", 0, 10), mk(1, 2, "G", 5, 15), mk(1, 2, "F", 6, 9), mk(1, 2, "G", 20, 30)].map((t) => new Container(t, null, []));
    const sets = conflictSets(cs).map((s) => s.map((c) => c.task.id).join(","));
    expect(sets).toContain("1,2"); // overlapping always tasks
    expect(sets).toContain("1,2,3"); // the eventually task is covered by the union and by the intersection
    expect(sets.some((s) => s.includes("4"))).toBe(false);
  });
});

describe("tree path", () => {
  it("follows the unique path", () => {
    expect(treePath(TREES[0].tree, 4, 6)).toEqual([4, 2, 1, 3, 6]);
  });
});

describe("decomposition", () => {
  const wedge = FORMATIONS.find((f) => f.id === "wedge")!;

  it("has nothing to do on a star tree for a leader-centred formation", () => {
    const d = new Decomposition(TREES[2].tree, wedge.tasks);
    expect(d.critical).toHaveLength(0);
    d.step();
    expect(d.converged).toBe(true);
    expect(d.finalize()).toHaveLength(wedge.tasks.length);
  });

  it("converges to an included chain on the branching tree", () => {
    const d = new Decomposition(TREES[0].tree, wedge.tasks);
    expect(d.critical).toHaveLength(3); // tasks 1-4, 1-5, 1-6 go through 2 or 3
    while (!d.converged) d.step();
    console.log(`wedge on branching: ${d.iteration} iterations`);
    expect(d.iteration).toBeLessThan(1500);
    expect(d.maxPenalty).toBeLessThan(1e-2);
    for (const c of d.critical) expect(d.inclusionViolation(c)).toBeLessThan(1e-2);
    for (const [, acc] of d.accuracy()) {
      expect(acc).toBeGreaterThan(0.5);
      expect(acc).toBeLessThanOrEqual(1 + 1e-6);
    }
    // The new tasks only couple tree neighbours, and on every edge the tasks that hold at the same
    // time share a relative position zeta (the conflicting-conjunction constraint).
    const edges = new Set(TREES[0].tree.edges.map(([i, j]) => `${Math.min(i, j)}-${Math.max(i, j)}`));
    for (const t of d.finalize()) expect(edges.has(`${Math.min(t.source, t.target)}-${Math.max(t.source, t.target)}`)).toBe(true);
    for (const agent of d.computing) {
      agent.conflicts.forEach((set, q) => {
        const ref = set[0].task;
        for (const c of set) {
          const same = c.task.source === ref.source;
          const e: [number, number] = same ? agent.zeta[q] : [-agent.zeta[q][0], -agent.zeta[q][1]];
          expect(robustness(c.deparametrized(), e)).toBeGreaterThan(-1e-6);
        }
      });
    }
  });

  it("decomposes the ring formation along a chain", () => {
    const ring = FORMATIONS.find((f) => f.id === "ring")!;
    const d = new Decomposition(TREES[1].tree, ring.tasks);
    while (!d.converged) d.step();
    console.log(`ring on chain: ${d.iteration} iterations, accuracies ${[...d.accuracy().values()].map((a) => a.toFixed(2)).join(" ")}`);
    expect(d.maxPenalty).toBeLessThan(1e-2);
    for (const c of d.critical) expect(d.inclusionViolation(c)).toBeLessThan(1e-2);
  });
});

describe("execution", () => {
  it("meets every original task of the scout mission after decomposing it over the chain", () => {
    const g = new DecompositionGame();
    g.selectTree("chain");
    g.selectFormation("scout");
    g.startDecomposition();
    while (g.phase === "decomposing") g.iterate(1000);
    g.startExecution();
    while (g.phase === "executing") g.stepExecution(0.02);
    expect(g.phase).toBe("done");
    expect(g.score).toEqual({ satisfied: 6, violated: 0, total: 6 });
    expect(g.executed.every((r) => r.status === "satisfied")).toBe(true);
  }, 60000);
});
