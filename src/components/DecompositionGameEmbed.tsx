import { useEffect, useRef, useState } from "react";
import { Play, RefreshCw, Split } from "lucide-react";
import { drawScene, projection, COLOURS } from "@/lib/decomposition/draw";
import { DecompositionGame, type Phase, type TaskStatus } from "@/lib/decomposition/game";
import { FORMATIONS, TREES } from "@/lib/decomposition/scenario";

const HUD_HZ = 12;
const ITERATION_BUDGET_MS = 9;
/** Iterations per frame: slow enough that the chains can be seen sliding into place. */
const ITERATIONS_PER_FRAME = 2;

interface Hud {
  phase: Phase;
  iteration: number;
  converged: boolean;
  maxPenalty: number;
  critical: number;
  computingEdges: number;
  accuracy: { id: number; source: number; target: number; pathLength: number; value: number }[];
  t: number;
  score: { satisfied: number; violated: number; total: number };
  originals: { label: string; status: TaskStatus; critical: boolean }[];
}

const PHASE_LABEL: Record<Phase, string> = {
  setup: "ready",
  decomposing: "decomposing…",
  decomposed: "decomposed",
  executing: "executing",
  done: "mission over",
};

const STATUS_COLOUR: Record<TaskStatus, string> = {
  pending: COLOURS.pending,
  active: COLOURS.chain,
  satisfied: COLOURS.satisfied,
  violated: COLOURS.violated,
};

interface DecompositionGameEmbedProps {
  /** Canvas, controls and a one-line status, for embedding in a page of prose. */
  compact?: boolean;
}

/**
 * The decomposition demo: a canvas with the rovers, the formation and tree
 * selectors and the decompose / run buttons. Rovers can be dragged at any
 * time. The decomposition iterations run on the main thread inside a small
 * per-frame budget, and the loop pauses while the canvas is off screen.
 */
const DecompositionGameEmbed = ({ compact = false }: DecompositionGameEmbedProps) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const gameRef = useRef<DecompositionGame | null>(null);
  const visibleRef = useRef(true);
  const hoverRef = useRef<number | null>(null);
  const dragRef = useRef<number | null>(null);
  const [hud, setHud] = useState<Hud | null>(null);
  const [formation, setFormation] = useState(FORMATIONS[0].id);
  const [tree, setTree] = useState(TREES[0].id);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const game = new DecompositionGame();
    gameRef.current = game;

    let frame = 0;
    let last = performance.now();
    let hudAcc = 0;
    const loop = (now: number) => {
      frame = requestAnimationFrame(loop);
      const elapsed = Math.min((now - last) / 1000, 0.1);
      last = now;
      if (!visibleRef.current) return;
      game.clock += elapsed;
      if (game.phase === "decomposing") game.iterate(ITERATION_BUDGET_MS, ITERATIONS_PER_FRAME);
      else if (game.phase === "executing") game.stepExecution(elapsed);

      const dpr = window.devicePixelRatio || 1;
      const w = canvas.clientWidth;
      const h = canvas.clientHeight;
      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      drawScene(ctx, game, w, h, hoverRef.current ?? dragRef.current);

      hudAcc += elapsed;
      if (hudAcc >= 1 / HUD_HZ) {
        hudAcc = 0;
        const d = game.decomposition;
        const acc = d ? d.accuracy() : new Map<number, number>();
        setHud({
          phase: game.phase,
          iteration: d?.iteration ?? 0,
          converged: d?.converged ?? false,
          maxPenalty: d?.maxPenalty ?? 0,
          critical: game.criticalTasks.length,
          computingEdges: d?.computing.length ?? 0,
          accuracy: d
            ? d.critical.map((c) => ({ id: c.parent.id, source: c.parent.source, target: c.parent.target, pathLength: c.path.length - 1, value: acc.get(c.parent.id) ?? 0 }))
            : [],
          t: game.t,
          score: game.score,
          originals: game.original.map((r) => ({
            label: `${r.task.op}[${r.task.interval.a},${r.task.interval.b}] ${r.task.source}→${r.task.target}`,
            status: r.status,
            critical: game.criticalTasks.includes(r.task),
          })),
        });
      }
    };
    frame = requestAnimationFrame(loop);

    const world = (e: PointerEvent): [number, number] => {
      const rect = canvas.getBoundingClientRect();
      return projection(game, rect.width, rect.height).toWorld(e.clientX - rect.left, e.clientY - rect.top);
    };
    const pick = (e: PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      const P = projection(game, rect.width, rect.height);
      const px = e.clientX - rect.left;
      const py = e.clientY - rect.top;
      let best: number | null = null;
      let bestD = Math.max(12, 0.45 * P.scale);
      for (const id of game.tree.nodes) {
        const p = game.positions[id];
        const dd = Math.hypot(P.toX(p[0]) - px, P.toY(p[1]) - py);
        if (dd < bestD) {
          bestD = dd;
          best = id;
        }
      }
      return best;
    };
    const onDown = (e: PointerEvent) => {
      const id = pick(e);
      if (id === null) return;
      dragRef.current = id;
      canvas.setPointerCapture(e.pointerId);
      e.preventDefault();
    };
    const onMove = (e: PointerEvent) => {
      if (dragRef.current !== null) {
        game.dragAgent(dragRef.current, world(e));
        e.preventDefault();
      } else {
        hoverRef.current = pick(e);
        canvas.style.cursor = hoverRef.current !== null ? "grab" : "default";
      }
    };
    const onUp = () => {
      dragRef.current = null;
    };
    canvas.addEventListener("pointerdown", onDown);
    canvas.addEventListener("pointermove", onMove);
    canvas.addEventListener("pointerup", onUp);
    canvas.addEventListener("pointercancel", onUp);
    canvas.addEventListener("pointerleave", () => {
      hoverRef.current = null;
    });

    const observer = new IntersectionObserver(([entry]) => {
      visibleRef.current = entry.isIntersecting;
      last = performance.now();
    });
    observer.observe(canvas);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      canvas.removeEventListener("pointerdown", onDown);
      canvas.removeEventListener("pointermove", onMove);
      canvas.removeEventListener("pointerup", onUp);
      canvas.removeEventListener("pointercancel", onUp);
    };
  }, []);

  const game = gameRef.current;
  const phase = hud?.phase ?? "setup";
  const canDecompose = phase === "setup";
  const canRun = phase === "decomposed";

  const select = "rounded-md border border-border bg-background px-2 py-1.5 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/40";
  const button =
    "inline-flex items-center gap-1.5 rounded-md border border-border bg-background px-3 py-1.5 text-sm text-foreground/90 transition-colors hover:border-primary hover:text-primary disabled:opacity-40 disabled:hover:border-border disabled:hover:text-foreground/90 select-none";

  const controls = (
    <div className="flex flex-wrap items-center gap-2 font-body">
      <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
        formation
        <select
          className={select}
          value={formation}
          onChange={(e) => {
            setFormation(e.target.value);
            gameRef.current?.selectFormation(e.target.value);
          }}
        >
          {FORMATIONS.map((f) => (
            <option key={f.id} value={f.id}>{f.label}</option>
          ))}
        </select>
      </label>
      <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
        tree
        <select
          className={select}
          value={tree}
          onChange={(e) => {
            setTree(e.target.value);
            gameRef.current?.selectTree(e.target.value);
          }}
        >
          {TREES.map((t) => (
            <option key={t.id} value={t.id}>{t.label}</option>
          ))}
        </select>
      </label>
      <button type="button" className={button} disabled={!canDecompose} onClick={() => gameRef.current?.startDecomposition()}>
        <Split size={16} /> Decompose
      </button>
      <button type="button" className={button} disabled={!canRun} onClick={() => gameRef.current?.startExecution()}>
        <Play size={16} /> Run mission
      </button>
      <button type="button" className={button} aria-label="Reset" onClick={() => gameRef.current?.reset()}>
        <RefreshCw size={16} /> Reset
      </button>
    </div>
  );

  const statusLine = (
    <div className="flex flex-wrap items-center gap-x-5 gap-y-1 font-body text-xs text-muted-foreground">
      <span>
        status <span className="font-semibold text-foreground">{PHASE_LABEL[phase]}</span>
      </span>
      <span>
        critical tasks <span className="font-mono text-foreground">{hud?.critical ?? 0}</span>
      </span>
      {hud && phase !== "setup" && hud.computingEdges > 0 && (
        <>
          <span>
            iteration <span className="font-mono text-foreground">{hud.iteration}</span>
          </span>
          <span>
            max penalty ρ{" "}
            <span className={`font-mono ${hud.maxPenalty > 1e-2 ? "text-red-500" : "text-foreground"}`}>{hud.maxPenalty.toExponential(1)}</span>
          </span>
        </>
      )}
      {hud && (phase === "executing" || phase === "done") && (
        <span>
          original tasks satisfied{" "}
          <span className="font-mono text-foreground">
            {hud.score.satisfied}/{hud.score.total}
          </span>
          {hud.score.violated > 0 && <span className="font-mono text-red-500"> · {hud.score.violated} violated</span>}
        </span>
      )}
    </div>
  );

  const canvasBox = (
    <canvas
      ref={canvasRef}
      className="w-full aspect-[16/10] rounded-lg border border-border bg-[#1a1412] touch-none"
      aria-label="Distributed STL task decomposition simulation"
    />
  );

  if (compact) {
    return (
      <div className="space-y-3 not-prose">
        {canvasBox}
        {statusLine}
        {controls}
        <p className="font-body text-xs text-muted-foreground">
          Dashed red sets are tasks between rovers that cannot talk to each other. Decompose splits each one into a chain of yellow sets along the tree; the blue sum of the chain must end inside the dashed set. Drag rovers at any time.
        </p>
      </div>
    );
  }

  return (
    <div className="grid gap-4 md:grid-cols-[1fr_260px]">
      <div className="space-y-3">
        {canvasBox}
        {controls}
        {statusLine}
        <p className="font-body text-xs text-muted-foreground">
          {game ? game.formation.description : FORMATIONS[0].description} Drag rovers at any time, also during the mission, to perturb the team.
        </p>
      </div>

      <aside className="rounded-lg border border-border bg-card p-4 font-body text-sm space-y-4">
        <div>
          <p className="text-xs uppercase tracking-wider text-muted-foreground mb-1">Decomposition</p>
          {hud && hud.accuracy.length > 0 ? (
            <ul className="space-y-1 text-xs">
              {hud.accuracy.map((a) => (
                <li key={a.id} className="flex items-center gap-2">
                  <span className="w-14 text-muted-foreground">
                    {a.source}→{a.target} <span className="opacity-60">({a.pathLength} hops)</span>
                  </span>
                  <div className="h-2 flex-1 rounded bg-muted">
                    <div className="h-full rounded" style={{ width: `${Math.min(100, 100 * a.value)}%`, background: COLOURS.chain }} />
                  </div>
                  <span className="w-9 text-right font-mono">{a.value.toFixed(2)}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-xs text-muted-foreground">
              {phase === "setup" ? "Press Decompose to split the dashed tasks along the tree." : "Every task already couples neighbours: nothing to decompose."}
            </p>
          )}
          {hud && hud.accuracy.length > 0 && (
            <p className="mt-1 text-xs text-muted-foreground">Sum of the scales along each chain (eq. 50): 1 means the chain fills the original set.</p>
          )}
        </div>

        <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-xs">
          <dt className="text-muted-foreground">computing edges</dt>
          <dd className="font-mono text-right">{hud?.computingEdges ?? 0}</dd>
          <dt className="text-muted-foreground">iterations</dt>
          <dd className="font-mono text-right">{hud?.iteration ?? 0}</dd>
          <dt className="text-muted-foreground">max penalty ρ</dt>
          <dd className={`font-mono text-right ${hud && hud.maxPenalty > 1e-2 ? "text-red-500" : ""}`}>{hud ? hud.maxPenalty.toExponential(1) : "–"}</dd>
          <dt className="text-muted-foreground">mission time</dt>
          <dd className="font-mono text-right">{hud ? `${hud.t.toFixed(1)} s` : "0.0 s"}</dd>
        </dl>

        <div>
          <p className="text-xs uppercase tracking-wider text-muted-foreground mb-1">Original tasks</p>
          {hud && hud.originals.length > 0 ? (
            <ul className="space-y-0.5 text-xs font-mono">
              {hud.originals.map((o, i) => (
                <li key={i} className="flex items-center gap-2">
                  <span className="inline-block h-2 w-2 rounded-full" style={{ background: STATUS_COLOUR[o.status] }} />
                  <span className={o.critical ? "" : "text-muted-foreground"}>{o.label}</span>
                  <span className="ml-auto text-muted-foreground">{o.status}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-xs text-muted-foreground">Checked while the mission runs, to show that the decomposed tasks imply the original ones.</p>
          )}
        </div>
      </aside>
    </div>
  );
};

export default DecompositionGameEmbed;
