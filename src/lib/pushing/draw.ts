/** Canvas renderer for the pushing game. World units are metres, y up. */

import type { Vec2 } from "./barrier";
import { rotate, rotation, type Mode } from "./controller";
import type { PushingGame } from "./game";

export const MODE_COLOURS: Record<Mode, string> = {
  primary: "#3fb950",
  backup: "#f0a030",
  reconfiguration: "#4ea1ff",
};

const COLOURS = {
  space: "#0b1020",
  star: "#c9d1e3",
  arena: "rgba(201, 209, 227, 0.18)",
  obstacle: "#6b6f7a",
  obstacleEdge: "#9aa0ad",
  inflated: "rgba(255, 99, 99, 0.65)",
  goal: "#2dd4bf",
  target: "#d7dbe6",
  targetEdge: "#5d6577",
  slot: "rgba(93, 101, 119, 0.9)",
  thrust: "#ffd166",
  velocity: "#ffffff",
  reference: "rgba(255, 255, 255, 0.45)",
  safe: "rgba(45, 212, 191, 0.8)",
  unsafe: "rgba(255, 99, 99, 0.9)",
};

/** A fixed starfield so the background does not twinkle between frames. */
const STARS: [number, number, number][] = (() => {
  let seed = 7;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };
  return Array.from({ length: 140 }, () => [rand(), rand(), 0.4 + rand() * 1.1] as [number, number, number]);
})();

export function drawScene(ctx: CanvasRenderingContext2D, game: PushingGame, width: number, height: number) {
  const { arena } = game.config;
  const scale = Math.min(width / arena.width, height / arena.height);
  const toX = (x: number) => width / 2 + x * scale;
  const toY = (y: number) => height / 2 - y * scale;
  const ctrl = game.controller;
  const out = game.output;
  const { p, theta, v } = game.state;
  const R = rotation(theta);
  const world = (b: Vec2): Vec2 => {
    const r = rotate(R, b);
    return [p[0] + r[0], p[1] + r[1]];
  };

  ctx.fillStyle = COLOURS.space;
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = COLOURS.star;
  for (const [sx, sy, r] of STARS) {
    ctx.globalAlpha = 0.35 + 0.5 * (r - 0.4);
    ctx.beginPath();
    ctx.arc(sx * width, sy * height, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  // Arena boundary
  ctx.strokeStyle = COLOURS.arena;
  ctx.lineWidth = 1;
  ctx.setLineDash([6, 6]);
  ctx.strokeRect(toX(-arena.width / 2), toY(arena.height / 2), arena.width * scale, arena.height * scale);
  ctx.setLineDash([]);

  // Goal ring
  const goalPulse = 0.5 + 0.5 * Math.sin(game.t * 3);
  ctx.strokeStyle = COLOURS.goal;
  ctx.lineWidth = 2;
  ctx.setLineDash([8, 6]);
  ctx.globalAlpha = 0.55 + 0.35 * goalPulse;
  ctx.beginPath();
  ctx.arc(toX(game.goal[0]), toY(game.goal[1]), game.config.goalRadius * scale, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);
  if (game.settleProgress > 0) {
    ctx.globalAlpha = 0.9;
    ctx.beginPath();
    ctx.arc(toX(game.goal[0]), toY(game.goal[1]), game.config.goalRadius * scale, -Math.PI / 2, -Math.PI / 2 + game.settleProgress * Math.PI * 2);
    ctx.lineWidth = 4;
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  ctx.fillStyle = COLOURS.goal;
  ctx.font = `${Math.max(10, 0.28 * scale)}px sans-serif`;
  ctx.textAlign = "center";
  ctx.fillText("goal", toX(game.goal[0]), toY(game.goal[1] - game.config.goalRadius - 0.25));

  // Obstacles with their inflated radius
  game.config.obstacles.forEach((o, k) => {
    const cx = toX(o.center[0]);
    const cy = toY(o.center[1]);
    const grad = ctx.createRadialGradient(cx - o.radius * scale * 0.3, cy - o.radius * scale * 0.3, o.radius * scale * 0.1, cx, cy, o.radius * scale);
    grad.addColorStop(0, "#8d93a1");
    grad.addColorStop(1, "#4a4f5b");
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(cx, cy, o.radius * scale, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = COLOURS.obstacleEdge;
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.strokeStyle = COLOURS.inflated;
    ctx.globalAlpha = out && out.activeObstacle === k ? 0.9 : 0.4;
    ctx.setLineDash([4, 5]);
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(cx, cy, ctrl.effectiveRadii[k] * scale, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.globalAlpha = 1;
  });

  // Coasting prediction over the look-ahead window, coloured by b*
  if (out) {
    const delta = ctrl.config.reconfigDelta;
    const safe = out.barrierStar >= 0;
    ctx.strokeStyle = safe ? COLOURS.safe : COLOURS.unsafe;
    ctx.lineWidth = 1.5;
    ctx.setLineDash([3, 4]);
    ctx.beginPath();
    ctx.moveTo(toX(p[0]), toY(p[1]));
    ctx.lineTo(toX(p[0] + v[0] * delta), toY(p[1] + v[1] * delta));
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = ctx.strokeStyle;
    ctx.beginPath();
    ctx.arc(toX(p[0] + v[0] * out.tauStar), toY(p[1] + v[1] * out.tauStar), 3, 0, Math.PI * 2);
    ctx.fill();
  }

  // Target square
  const h = game.config.side / 2;
  const corners: Vec2[] = [[-h, -h], [h, -h], [h, h], [-h, h]].map((c) => world(c as Vec2));
  ctx.fillStyle = COLOURS.target;
  ctx.strokeStyle = COLOURS.targetEdge;
  ctx.lineWidth = 2;
  ctx.beginPath();
  corners.forEach((c, i) => (i ? ctx.lineTo(toX(c[0]), toY(c[1])) : ctx.moveTo(toX(c[0]), toY(c[1]))));
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  // Heading mark and a panel line so rotation reads clearly
  const nose = world([h * 0.55, 0]);
  const tailL = world([h * 0.1, h * 0.3]);
  const tailR = world([h * 0.1, -h * 0.3]);
  ctx.fillStyle = COLOURS.targetEdge;
  ctx.beginPath();
  ctx.moveTo(toX(nose[0]), toY(nose[1]));
  ctx.lineTo(toX(tailL[0]), toY(tailL[1]));
  ctx.lineTo(toX(tailR[0]), toY(tailR[1]));
  ctx.closePath();
  ctx.fill();

  // Contact slots on the hull
  ctrl.layout.positions.forEach((r, i) => {
    const d = ctrl.layout.directions[i];
    const a = world(r);
    const b = world([r[0] - d[0] * 0.08, r[1] - d[1] * 0.08]);
    ctx.strokeStyle = COLOURS.slot;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(toX(a[0]), toY(a[1]));
    ctx.lineTo(toX(b[0]), toY(b[1]));
    ctx.stroke();
  });

  // Velocity (solid) and filtered reference (dashed) arrows from the centre
  const drawArrow = (from: Vec2, to: Vec2, colour: string, widthPx: number, dash?: number[]) => {
    const dx = toX(to[0]) - toX(from[0]);
    const dy = toY(to[1]) - toY(from[1]);
    const len = Math.hypot(dx, dy);
    if (len < 2) return;
    ctx.strokeStyle = colour;
    ctx.fillStyle = colour;
    ctx.lineWidth = widthPx;
    ctx.setLineDash(dash ?? []);
    ctx.beginPath();
    ctx.moveTo(toX(from[0]), toY(from[1]));
    ctx.lineTo(toX(to[0]), toY(to[1]));
    ctx.stroke();
    ctx.setLineDash([]);
    const ux = dx / len;
    const uy = dy / len;
    const head = Math.min(8, len);
    ctx.beginPath();
    ctx.moveTo(toX(to[0]), toY(to[1]));
    ctx.lineTo(toX(to[0]) - head * ux + head * 0.5 * uy, toY(to[1]) - head * uy - head * 0.5 * ux);
    ctx.lineTo(toX(to[0]) - head * ux - head * 0.5 * uy, toY(to[1]) - head * uy + head * 0.5 * ux);
    ctx.closePath();
    ctx.fill();
  };
  if (out) {
    const ref = out.reference;
    drawArrow(p, [p[0] + ref[0] * 1.2, p[1] + ref[1] * 1.2], COLOURS.reference, 1.5, [4, 3]);
  }
  drawArrow(p, [p[0] + v[0] * 1.2, p[1] + v[1] * 1.2], COLOURS.velocity, 2);

  // Chasers and their pushes
  if (out) {
    const colour = MODE_COLOURS[out.mode];
    out.columns.forEach((column, j) => {
      let body = ctrl.attachPoints[column];
      if (out.mode === "reconfiguration") {
        const to = ctrl.attachPoints[out.targetColumns[j]];
        const s = 0.5 - 0.5 * Math.cos(Math.PI * out.progress); // ease in-out
        body = [body[0] + (to[0] - body[0]) * s, body[1] + (to[1] - body[1]) * s];
      }
      const w = world(body);
      const u = out.thrusts[j] ?? 0;
      if (u > 1e-3) {
        const d = rotate(R, ctrl.layout.directions[column]);
        const len = 0.25 + (0.6 * u) / ctrl.config.uMax;
        drawArrow([w[0] - d[0] * len, w[1] - d[1] * len], [w[0] - d[0] * 0.05, w[1] - d[1] * 0.05], COLOURS.thrust, 2.5);
      }
      ctx.fillStyle = colour;
      ctx.strokeStyle = COLOURS.space;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(toX(w[0]), toY(w[1]), 0.13 * scale, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = COLOURS.space;
      ctx.font = `bold ${Math.max(9, 0.17 * scale)}px sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(String(j + 1), toX(w[0]), toY(w[1]) + 0.5);
      ctx.textBaseline = "alphabetic";
    });
  }

  // Banners
  if (game.status !== "playing") {
    ctx.fillStyle = "rgba(11, 16, 32, 0.7)";
    ctx.fillRect(0, height / 2 - 28, width, 56);
    ctx.fillStyle = game.status === "delivered" ? COLOURS.goal : COLOURS.unsafe;
    ctx.font = `bold ${Math.max(16, 0.5 * scale)}px sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(game.status === "delivered" ? `Delivered! (${game.deliveries})` : "Lost in space, resetting…", width / 2, height / 2);
    ctx.textBaseline = "alphabetic";
  }
}
