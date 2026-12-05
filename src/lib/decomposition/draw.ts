/** Canvas renderer for the decomposition demo. World units are metres, y up. */

import { edgeKey, type CriticalTask } from "./decomposition";
import type { DecompositionGame, TaskRecord } from "./game";
import { LEADER } from "./scenario";
import { add, scale, worldVertices, type Task, type Vec2 } from "./stl";

export const COLOURS = {
  ground: "#1a1412",
  groundLight: "#2b201b",
  crater: "rgba(255, 220, 190, 0.07)",
  arena: "rgba(255, 230, 210, 0.18)",
  link: "rgba(255, 255, 255, 0.8)",
  critical: "#ff6b6b",
  parent: "rgba(255, 107, 107, 0.9)",
  chain: "#ffd166",
  chainFill: "rgba(255, 209, 102, 0.22)",
  composite: "#4ea1ff",
  compositeFill: "rgba(78, 161, 255, 0.25)",
  consistent: "rgba(160, 200, 255, 0.55)",
  rover: "#e8e2d9",
  roverEdge: "#1a1412",
  leader: "#f6c343",
  packet: "#4ea1ff",
  satisfied: "#3fb950",
  satisfiedFill: "rgba(63, 185, 80, 0.2)",
  violated: "#ff6b6b",
  violatedFill: "rgba(255, 107, 107, 0.25)",
  pending: "rgba(232, 226, 217, 0.35)",
  text: "#e8e2d9",
  muted: "rgba(232, 226, 217, 0.6)",
};

/** Fixed craters so the ground does not change between frames. */
const CRATERS: [number, number, number][] = (() => {
  let seed = 11;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };
  return Array.from({ length: 14 }, () => [rand(), rand(), 0.02 + rand() * 0.06] as [number, number, number]);
})();

export interface Projection {
  toX: (x: number) => number;
  toY: (y: number) => number;
  scale: number;
  toWorld: (px: number, py: number) => Vec2;
}

export function projection(game: DecompositionGame, width: number, height: number): Projection {
  const s = Math.min(width / game.arena.width, height / game.arena.height);
  return {
    scale: s,
    toX: (x) => width / 2 + x * s,
    toY: (y) => height / 2 - y * s,
    toWorld: (px, py) => [(px - width / 2) / s, (height / 2 - py) / s],
  };
}

function polygon(ctx: CanvasRenderingContext2D, P: Projection, pts: Vec2[], stroke: string, fill: string | null, lineWidth: number, dash: number[] = []) {
  ctx.beginPath();
  pts.forEach((p, i) => (i ? ctx.lineTo(P.toX(p[0]), P.toY(p[1])) : ctx.moveTo(P.toX(p[0]), P.toY(p[1]))));
  ctx.closePath();
  if (fill) {
    ctx.fillStyle = fill;
    ctx.fill();
  }
  ctx.strokeStyle = stroke;
  ctx.lineWidth = lineWidth;
  ctx.setLineDash(dash);
  ctx.stroke();
  ctx.setLineDash([]);
}

function line(ctx: CanvasRenderingContext2D, P: Projection, a: Vec2, b: Vec2, colour: string, width: number, dash: number[] = []) {
  ctx.strokeStyle = colour;
  ctx.lineWidth = width;
  ctx.setLineDash(dash);
  ctx.beginPath();
  ctx.moveTo(P.toX(a[0]), P.toY(a[1]));
  ctx.lineTo(P.toX(b[0]), P.toY(b[1]));
  ctx.stroke();
  ctx.setLineDash([]);
}

const mid = (a: Vec2, b: Vec2): Vec2 => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];

function drawTaskSet(ctx: CanvasRenderingContext2D, P: Projection, game: DecompositionGame, task: Task, stroke: string, fill: string | null, width: number, dash: number[] = []) {
  polygon(ctx, P, worldVertices(task, game.positions[task.source]), stroke, fill, width, dash);
}

function drawChain(ctx: CanvasRenderingContext2D, P: Projection, game: DecompositionGame, critical: CriticalTask) {
  const d = game.decomposition!;
  const { parent, chain } = critical;
  const origin = game.positions[parent.source];
  // Original set, dashed, and the chain of sub-sets laid one after the other from the source.
  drawTaskSet(ctx, P, game, parent, COLOURS.parent, null, 1.5, [6, 4]);
  let p = origin;
  for (const c of chain) {
    const verts = c.task.shape.vertices.map((v) => add(p, add(c.center, scale(v, c.scale))));
    polygon(ctx, P, verts, COLOURS.chain, COLOURS.chainFill, 1);
    const next = add(p, c.center);
    line(ctx, P, p, next, COLOURS.chain, 1, [2, 3]);
    p = next;
  }
  // The Minkowski sum of the chain: it has to fit inside the dashed set.
  const sum = d.chainSum(critical);
  const verts = parent.shape.vertices.map((v) => add(origin, add(sum.center, scale(v, sum.scale))));
  polygon(ctx, P, verts, COLOURS.composite, COLOURS.compositeFill, 1.5);
}

function statusColours(rec: TaskRecord): { stroke: string; fill: string | null } {
  switch (rec.status) {
    case "satisfied":
      return { stroke: COLOURS.satisfied, fill: COLOURS.satisfiedFill };
    case "violated":
      return { stroke: COLOURS.violated, fill: COLOURS.violatedFill };
    case "active":
      return { stroke: COLOURS.chain, fill: COLOURS.chainFill };
    default:
      return { stroke: COLOURS.pending, fill: null };
  }
}

export function drawScene(ctx: CanvasRenderingContext2D, game: DecompositionGame, width: number, height: number, hover: number | null) {
  const P = projection(game, width, height);
  const { positions, tree } = game;

  // Ground
  const g = ctx.createRadialGradient(width * 0.5, height * 0.4, 10, width * 0.5, height * 0.5, width * 0.8);
  g.addColorStop(0, COLOURS.groundLight);
  g.addColorStop(1, COLOURS.ground);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, width, height);
  for (const [cx, cy, r] of CRATERS) {
    ctx.strokeStyle = COLOURS.crater;
    ctx.lineWidth = Math.max(1, r * width * 0.25);
    ctx.beginPath();
    ctx.arc(cx * width, cy * height, r * width, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.strokeStyle = COLOURS.arena;
  ctx.lineWidth = 1;
  ctx.setLineDash([6, 6]);
  ctx.strokeRect(P.toX(-game.arena.width / 2), P.toY(game.arena.height / 2), game.arena.width * P.scale, game.arena.height * P.scale);
  ctx.setLineDash([]);

  // Communication links
  for (const [i, j] of tree.edges) line(ctx, P, positions[i], positions[j], COLOURS.link, 1.5);

  const d = game.decomposition;
  if (game.phase === "setup") {
    // Task graph: consistent tasks as sets, critical tasks as dashed red couplings.
    const edges = new Set(tree.edges.map(([i, j]) => edgeKey(i, j)));
    for (const task of game.formation.tasks) {
      if (edges.has(edgeKey(task.source, task.target))) drawTaskSet(ctx, P, game, task, COLOURS.consistent, null, 1);
      else {
        line(ctx, P, positions[task.source], positions[task.target], COLOURS.critical, 1.2, [5, 5]);
        drawTaskSet(ctx, P, game, task, COLOURS.parent, null, 1.2, [6, 4]);
      }
    }
  } else if (d && (game.phase === "decomposing" || game.phase === "decomposed")) {
    for (const task of d.consistent) drawTaskSet(ctx, P, game, task, COLOURS.consistent, null, 1);
    for (const c of d.critical) drawChain(ctx, P, game, c);
    if (game.phase === "decomposing") {
      // Messages travelling between neighbouring edges of the computing graph.
      const phase = (game.clock * 1.2) % 1;
      for (const ex of d.exchanges) {
        const [a1, a2] = ex.from.split("-").map(Number);
        const [b1, b2] = ex.to.split("-").map(Number);
        const from = mid(positions[a1], positions[a2]);
        const to = mid(positions[b1], positions[b2]);
        const p: Vec2 = [from[0] + (to[0] - from[0]) * phase, from[1] + (to[1] - from[1]) * phase];
        ctx.fillStyle = COLOURS.packet;
        ctx.globalAlpha = 0.9;
        ctx.beginPath();
        ctx.arc(P.toX(p[0]), P.toY(p[1]), 3, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;
      }
    }
  } else {
    // Execution: decomposed tasks coloured by status, original tasks dashed on top.
    for (const rec of game.executed) {
      const { stroke, fill } = statusColours(rec);
      drawTaskSet(ctx, P, game, rec.task, stroke, rec.status === "pending" ? null : fill, 1.2);
    }
    for (const rec of game.original) {
      const edges = new Set(tree.edges.map(([i, j]) => edgeKey(i, j)));
      if (edges.has(edgeKey(rec.task.source, rec.task.target))) continue;
      const { stroke } = statusColours(rec);
      drawTaskSet(ctx, P, game, rec.task, rec.status === "pending" ? COLOURS.parent : stroke, null, 1.5, [6, 4]);
    }
  }

  // Rovers
  const r = Math.max(7, 0.32 * P.scale);
  for (const id of tree.nodes) {
    const p = positions[id];
    const x = P.toX(p[0]);
    const y = P.toY(p[1]);
    if (hover === id) {
      ctx.strokeStyle = COLOURS.chain;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(x, y, r + 4, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.fillStyle = id === LEADER ? COLOURS.leader : COLOURS.rover;
    ctx.strokeStyle = COLOURS.roverEdge;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = COLOURS.roverEdge;
    ctx.font = `bold ${Math.max(10, 0.3 * P.scale)}px sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(String(id), x, y + 0.5);
    ctx.textBaseline = "alphabetic";
  }

  // Penalty sparkline during and after the decomposition
  if (d && d.computing.length && game.phase !== "setup") drawPenalties(ctx, game, width, height);

  // Mission timeline during execution
  if (game.phase === "executing" || game.phase === "done") drawTimeline(ctx, game, width, height);
}

function drawPenalties(ctx: CanvasRenderingContext2D, game: DecompositionGame, width: number, height: number) {
  const d = game.decomposition!;
  const w = Math.min(180, width * 0.28);
  const h = 54;
  const x0 = width - w - 10;
  const y0 = 10;
  ctx.fillStyle = "rgba(26, 20, 18, 0.75)";
  ctx.fillRect(x0, y0, w, h);
  ctx.strokeStyle = COLOURS.arena;
  ctx.lineWidth = 1;
  ctx.strokeRect(x0, y0, w, h);
  const n = Math.max(1, d.iteration);
  const span = Math.max(n, 100);
  const lo = -4;
  const hi = 1;
  const toY = (v: number) => y0 + h - 4 - ((Math.max(lo, Math.min(hi, Math.log10(Math.max(v, 1e-6)))) - lo) / (hi - lo)) * (h - 10);
  d.computing.forEach((agent, k) => {
    ctx.strokeStyle = `hsla(${(k * 67) % 360}, 80%, 65%, 0.9)`;
    ctx.lineWidth = 1;
    ctx.beginPath();
    agent.penaltyHistory.forEach((v, i) => {
      const x = x0 + 4 + (i / span) * (w - 8);
      const y = toY(v);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.stroke();
  });
  ctx.fillStyle = COLOURS.muted;
  ctx.font = "10px sans-serif";
  ctx.textAlign = "left";
  ctx.fillText(`penalty ρ per edge, log · it ${d.iteration}`, x0 + 5, y0 + 11);
}

function drawTimeline(ctx: CanvasRenderingContext2D, game: DecompositionGame, width: number, height: number) {
  const T = game.formation.duration;
  const x0 = 12;
  const w = width - 24;
  const y = height - 14;
  ctx.fillStyle = "rgba(26, 20, 18, 0.75)";
  ctx.fillRect(x0 - 4, y - 8, w + 8, 18);
  ctx.strokeStyle = COLOURS.arena;
  ctx.beginPath();
  ctx.moveTo(x0, y);
  ctx.lineTo(x0 + w, y);
  ctx.stroke();
  // Intervals of the original tasks
  const seen = new Set<string>();
  for (const rec of game.original) {
    const key = `${rec.task.op}${rec.task.interval.a}-${rec.task.interval.b}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const a = x0 + (rec.task.interval.a / T) * w;
    const b = x0 + (rec.task.interval.b / T) * w;
    ctx.strokeStyle = rec.task.op === "G" ? COLOURS.chain : COLOURS.composite;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(a, y);
    ctx.lineTo(Math.max(b, a + 2), y);
    ctx.stroke();
    ctx.fillStyle = COLOURS.muted;
    ctx.font = "10px sans-serif";
    ctx.textAlign = "left";
    ctx.fillText(`${rec.task.op}[${rec.task.interval.a},${rec.task.interval.b}]`, a, y - 3);
  }
  const tx = x0 + (Math.min(game.t, T) / T) * w;
  ctx.fillStyle = COLOURS.text;
  ctx.beginPath();
  ctx.moveTo(tx, y - 6);
  ctx.lineTo(tx - 4, y + 2);
  ctx.lineTo(tx + 4, y + 2);
  ctx.closePath();
  ctx.fill();
  ctx.textAlign = "right";
  ctx.fillText(`t = ${game.t.toFixed(1)} s`, x0 + w, y - 3);
}
