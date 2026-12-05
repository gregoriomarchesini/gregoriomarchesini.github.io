/**
 * Polytopic predicates and the STL fragment of the task-decomposition paper
 * (Marchesini, Liu, Lindemann, Dimarogonas, "A Communication Consistent
 * Approach to Signal Temporal Logic Task Decomposition in Multi-Agent
 * Systems", IEEE TAC 2026), reduced to what the planar demo needs.
 *
 * A collaborative predicate between a source agent s and a target agent t is
 * true when the relative position e = x_t - x_s lies in the polytope
 *     P(A, c, alpha z) = { e : A (e - c) <= alpha z },
 * with A the unit outward normals of a regular polygon, z its distances from
 * the centre, c the centre and alpha a scale. A task is F_[a,b] mu or G_[a,b] mu.
 */

export type Vec2 = [number, number];

export const dot = (a: Vec2, b: Vec2) => a[0] * b[0] + a[1] * b[1];
export const sub = (a: Vec2, b: Vec2): Vec2 => [a[0] - b[0], a[1] - b[1]];
export const add = (a: Vec2, b: Vec2): Vec2 => [a[0] + b[0], a[1] + b[1]];
export const scale = (a: Vec2, s: number): Vec2 => [a[0] * s, a[1] * s];
export const norm = (a: Vec2) => Math.hypot(a[0], a[1]);

/** The shape P(A, 0, z) of a predicate: normals, offsets and vertices. */
export interface Polytope {
  A: Vec2[];
  z: number[];
  /** Vertices of P(A, 0, z); G_k = [I | v_k] maps eta = [c, alpha] to vertex k. */
  vertices: Vec2[];
  /** Distance from the centre to the farthest vertex. */
  vertexRadius: number;
}

/** A regular polygon with `sides` faces at distance `apothem` from the centre. */
export function regularPolytope(sides: number, apothem: number, rotation = 0): Polytope {
  if (sides < 3) throw new Error("a bounded polygon needs at least three sides");
  const A: Vec2[] = [];
  const z: number[] = [];
  for (let k = 0; k < sides; k++) {
    const ang = rotation + (2 * Math.PI * k) / sides;
    A.push([Math.cos(ang), Math.sin(ang)]);
    z.push(apothem);
  }
  const R = apothem / Math.cos(Math.PI / sides);
  const vertices: Vec2[] = [];
  for (let k = 0; k < sides; k++) {
    const ang = rotation + (2 * Math.PI * (k + 0.5)) / sides;
    vertices.push([R * Math.cos(ang), R * Math.sin(ang)]);
  }
  return { A, z, vertices, vertexRadius: R };
}

/** The same shape with every normal and vertex negated: P(-A, 0, z) = -P(A, 0, z). */
export function negate(p: Polytope): Polytope {
  return {
    A: p.A.map((a) => scale(a, -1)),
    z: [...p.z],
    vertices: p.vertices.map((v) => scale(v, -1)),
    vertexRadius: p.vertexRadius,
  };
}

export type Operator = "F" | "G";

export interface TimeInterval {
  a: number;
  b: number;
}

export const intersects = (p: TimeInterval, q: TimeInterval) => Math.max(p.a, q.a) <= Math.min(p.b, q.b);
export const contains = (outer: TimeInterval, inner: TimeInterval) => outer.a <= inner.a && inner.b <= outer.b;

/** A task F_[a,b] mu or G_[a,b] mu over a collaborative predicate. */
export interface Task {
  id: number;
  source: number;
  target: number;
  shape: Polytope;
  center: Vec2;
  scale: number;
  op: Operator;
  interval: TimeInterval;
  /** Set on the sub-tasks created by the decomposition. */
  parent?: number;
}

/** The robustness of the predicate at relative position e: min over faces of alpha z - A (e - c). */
export function robustness(task: Pick<Task, "shape" | "center" | "scale">, e: Vec2) {
  let h = Infinity;
  const d = sub(e, task.center);
  task.shape.A.forEach((a, m) => {
    h = Math.min(h, task.scale * task.shape.z[m] - dot(a, d));
  });
  return h;
}

/** The world-frame vertices of the predicate's set, placed at the source position. */
export function worldVertices(task: Pick<Task, "shape" | "center" | "scale">, sourcePosition: Vec2): Vec2[] {
  return task.shape.vertices.map((v) => add(sourcePosition, add(task.center, scale(v, task.scale))));
}

/** Swaps source and target: A (e_st - c) <= z becomes -A (e_ts + c) <= z. */
export function flipped(task: Task): Task {
  return { ...task, source: task.target, target: task.source, shape: negate(task.shape), center: scale(task.center, -1) };
}
