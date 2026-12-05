import { useEffect, useRef, useState } from "react";
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Pause, RotateCcw, RotateCw, RefreshCw } from "lucide-react";
import { drawScene, MODE_COLOURS } from "@/lib/pushing/draw";
import { PushingGame } from "@/lib/pushing/game";
import type { Mode, Twist } from "@/lib/pushing/controller";

const DT = 0.01; // control period, as in the ROS node (100 Hz)
const HUD_HZ = 12;

type Key = "up" | "down" | "left" | "right" | "ccw" | "cw";
const KEY_MAP: Record<string, Key> = {
  ArrowUp: "up", KeyW: "up",
  ArrowDown: "down", KeyS: "down",
  ArrowLeft: "left", KeyA: "left",
  ArrowRight: "right", KeyD: "right",
  KeyQ: "ccw", KeyE: "cw",
};

interface Hud {
  mode: Mode;
  barrier: number;
  barrierStar: number;
  speed: number;
  refSpeed: number;
  omega: number;
  thrusts: number[];
  uMax: number;
  deliveries: number;
  time: number;
  note: string;
  log: { t: number; text: string }[];
  progress: number;
}

const MODE_LABEL: Record<Mode, string> = {
  primary: "primary q*",
  backup: "backup q^bak",
  reconfiguration: "reconfiguring q^rec",
};

interface PushingGameEmbedProps {
  /** Canvas with controls and a one-line status, for embedding in a page of prose. */
  compact?: boolean;
}

/**
 * The playable simulation: canvas, on-screen controls and a readout of the
 * controller. The keyboard is captured only after the visitor clicks into the
 * game, so arrow keys keep scrolling the page until then, and the simulation
 * pauses while the canvas is scrolled out of view.
 */
const PushingGameEmbed = ({ compact = false }: PushingGameEmbedProps) => {
  const boxRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const keys = useRef(new Set<Key>());
  const gameRef = useRef<PushingGame | null>(null);
  const activeRef = useRef(false);
  const visibleRef = useRef(true);
  const [active, setActive] = useState(false);
  const [hud, setHud] = useState<Hud | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const box = boxRef.current;
    if (!canvas || !box) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const game = new PushingGame();
    gameRef.current = game;

    const command = (): Twist => {
      const k = keys.current;
      let x = (k.has("right") ? 1 : 0) - (k.has("left") ? 1 : 0);
      let y = (k.has("up") ? 1 : 0) - (k.has("down") ? 1 : 0);
      const n = Math.hypot(x, y) || 1;
      x /= n;
      y /= n;
      const w = (k.has("ccw") ? 1 : 0) - (k.has("cw") ? 1 : 0);
      return [x * game.config.speed, y * game.config.speed, w * game.config.turnRate];
    };

    let frame = 0;
    let last = performance.now();
    let acc = 0;
    let hudAcc = 0;
    const loop = (now: number) => {
      frame = requestAnimationFrame(loop);
      const elapsed = Math.min((now - last) / 1000, 0.1);
      last = now;
      if (!visibleRef.current) return;
      acc += elapsed;
      while (acc >= DT) {
        game.step(DT, command());
        acc -= DT;
        hudAcc += DT;
      }
      const dpr = window.devicePixelRatio || 1;
      const w = canvas.clientWidth;
      const h = canvas.clientHeight;
      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      drawScene(ctx, game, w, h);

      if (hudAcc >= 1 / HUD_HZ) {
        hudAcc = 0;
        const out = game.output;
        if (out) {
          setHud({
            mode: out.mode,
            barrier: out.barrier,
            barrierStar: out.barrierStar,
            speed: Math.hypot(...game.state.v),
            refSpeed: Math.hypot(out.reference[0], out.reference[1]),
            omega: game.state.omega,
            thrusts: out.thrusts,
            uMax: game.controller.config.uMax,
            deliveries: game.deliveries,
            time: game.t,
            note: out.note,
            log: [...game.log].reverse(),
            progress: out.progress,
          });
        }
      }
    };
    frame = requestAnimationFrame(loop);

    const onKey = (down: boolean) => (e: KeyboardEvent) => {
      if (!activeRef.current) return;
      if (e.code === "Space" && down) {
        keys.current.clear();
        e.preventDefault();
        return;
      }
      if (e.code === "KeyR" && down) {
        game.reset();
        return;
      }
      if (e.code === "Escape" && down) {
        deactivate();
        return;
      }
      const key = KEY_MAP[e.code];
      if (!key) return;
      e.preventDefault();
      if (down) keys.current.add(key);
      else keys.current.delete(key);
    };
    const keyDown = onKey(true);
    const keyUp = onKey(false);
    const deactivate = () => {
      activeRef.current = false;
      keys.current.clear();
      setActive(false);
    };
    const onPointerDown = (e: PointerEvent) => {
      const inside = box.contains(e.target as Node);
      if (inside && !activeRef.current) {
        activeRef.current = true;
        setActive(true);
      } else if (!inside && activeRef.current) {
        deactivate();
      }
    };
    const observer = new IntersectionObserver(([entry]) => {
      visibleRef.current = entry.isIntersecting;
      if (!entry.isIntersecting) keys.current.clear();
    });
    observer.observe(canvas);

    window.addEventListener("keydown", keyDown);
    window.addEventListener("keyup", keyUp);
    window.addEventListener("blur", deactivate);
    window.addEventListener("pointerdown", onPointerDown);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      window.removeEventListener("keydown", keyDown);
      window.removeEventListener("keyup", keyUp);
      window.removeEventListener("blur", deactivate);
      window.removeEventListener("pointerdown", onPointerDown);
    };
  }, []);

  const hold = (key: Key) => ({
    onPointerDown: (e: React.PointerEvent) => {
      e.preventDefault();
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      keys.current.add(key);
    },
    onPointerUp: () => keys.current.delete(key),
    onPointerCancel: () => keys.current.delete(key),
    onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
  });

  const padButton =
    "flex h-10 w-10 items-center justify-center rounded-md border border-border bg-background text-foreground/80 transition-colors hover:border-primary hover:text-primary active:bg-primary/15 select-none touch-none";

  const controls = (
    <div className="flex flex-wrap items-center gap-4 font-body text-sm">
      <div className="grid grid-cols-3 gap-1">
        <span />
        <button type="button" className={padButton} aria-label="Move up" {...hold("up")}><ArrowUp size={18} /></button>
        <span />
        <button type="button" className={padButton} aria-label="Move left" {...hold("left")}><ArrowLeft size={18} /></button>
        <button type="button" className={padButton} aria-label="Move down" {...hold("down")}><ArrowDown size={18} /></button>
        <button type="button" className={padButton} aria-label="Move right" {...hold("right")}><ArrowRight size={18} /></button>
      </div>
      <div className="flex gap-1">
        <button type="button" className={padButton} aria-label="Rotate counter-clockwise" {...hold("ccw")}><RotateCcw size={18} /></button>
        <button type="button" className={padButton} aria-label="Rotate clockwise" {...hold("cw")}><RotateCw size={18} /></button>
      </div>
      <div className="flex gap-1">
        <button type="button" className={padButton} aria-label="Stop command" onClick={() => keys.current.clear()}><Pause size={18} /></button>
        <button type="button" className={padButton} aria-label="Reset" onClick={() => gameRef.current?.reset()}><RefreshCw size={18} /></button>
      </div>
      <p className="text-xs text-muted-foreground">
        Keyboard: arrows or WASD to move, Q/E to rotate, Space to release, R to reset, Esc to leave.
      </p>
    </div>
  );

  const canvasBox = (
    <div className="relative">
      <canvas
        ref={canvasRef}
        className="w-full aspect-[16/10] rounded-lg border border-border bg-[#0b1020]"
        aria-label="Free-flyer pushing simulation"
      />
      {!active && (
        <div className="pointer-events-none absolute inset-x-0 bottom-3 flex justify-center">
          <span className="rounded-full bg-background/85 px-3 py-1 text-xs font-body text-foreground/80 shadow">
            Click the game to take the controls
          </span>
        </div>
      )}
    </div>
  );

  if (compact) {
    return (
      <div ref={boxRef} className="space-y-3 not-prose">
        {canvasBox}
        <div className="flex flex-wrap items-center gap-x-5 gap-y-1 font-body text-xs text-muted-foreground">
          <span>
            mode{" "}
            <span className="font-semibold" style={{ color: hud ? MODE_COLOURS[hud.mode] : undefined }}>
              {hud ? MODE_LABEL[hud.mode] : "starting…"}
            </span>
          </span>
          <span>
            barrier b* <span className={`font-mono ${hud && hud.barrierStar < 0 ? "text-red-500" : "text-foreground"}`}>{hud ? hud.barrierStar.toFixed(2) : "–"}</span>
          </span>
          <span>
            speed <span className="font-mono text-foreground">{hud ? `${hud.speed.toFixed(2)} / ${hud.refSpeed.toFixed(2)} m/s` : "–"}</span>
          </span>
          <span>
            delivered <span className="font-mono text-foreground">{hud?.deliveries ?? 0}</span>
          </span>
        </div>
        {controls}
      </div>
    );
  }

  return (
    <div ref={boxRef} className="grid gap-4 md:grid-cols-[1fr_250px]">
      <div className="space-y-3">
        {canvasBox}
        {controls}
      </div>

      <aside className="rounded-lg border border-border bg-card p-4 font-body text-sm space-y-4">
        <div>
          <p className="text-xs uppercase tracking-wider text-muted-foreground mb-1">Mode</p>
          <p className="font-semibold" style={{ color: hud ? MODE_COLOURS[hud.mode] : undefined }}>
            {hud ? MODE_LABEL[hud.mode] : "starting…"}
          </p>
          {hud?.mode === "reconfiguration" && (
            <div className="mt-1 h-1.5 w-full rounded bg-muted">
              <div className="h-full rounded" style={{ width: `${hud.progress * 100}%`, background: MODE_COLOURS.reconfiguration }} />
            </div>
          )}
          {hud?.note && <p className="mt-1 text-xs text-muted-foreground">{hud.note}</p>}
        </div>

        <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-xs">
          <dt className="text-muted-foreground">barrier b</dt>
          <dd className={`font-mono text-right ${hud && hud.barrier < 0 ? "text-red-500" : ""}`}>{hud ? hud.barrier.toFixed(2) : "–"}</dd>
          <dt className="text-muted-foreground">predictive b*</dt>
          <dd className={`font-mono text-right ${hud && hud.barrierStar < 0 ? "text-red-500" : ""}`}>{hud ? hud.barrierStar.toFixed(2) : "–"}</dd>
          <dt className="text-muted-foreground">speed / ref</dt>
          <dd className="font-mono text-right">{hud ? `${hud.speed.toFixed(2)} / ${hud.refSpeed.toFixed(2)} m/s` : "–"}</dd>
          <dt className="text-muted-foreground">spin</dt>
          <dd className="font-mono text-right">{hud ? `${hud.omega.toFixed(2)} rad/s` : "–"}</dd>
        </dl>

        <div>
          <p className="text-xs uppercase tracking-wider text-muted-foreground mb-1">Thrust per chaser</p>
          <div className="space-y-1">
            {(hud?.thrusts ?? [0, 0, 0, 0]).map((u, j) => (
              <div key={j} className="flex items-center gap-2 text-xs">
                <span className="w-3 text-muted-foreground">{j + 1}</span>
                <div className="h-2 flex-1 rounded bg-muted">
                  <div className="h-full rounded bg-[#ffd166]" style={{ width: `${hud ? (100 * u) / hud.uMax : 0}%` }} />
                </div>
                <span className="w-10 text-right font-mono">{u.toFixed(1)} N</span>
              </div>
            ))}
          </div>
        </div>

        <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-xs">
          <dt className="text-muted-foreground">delivered</dt>
          <dd className="font-mono text-right">{hud?.deliveries ?? 0}</dd>
          <dt className="text-muted-foreground">time</dt>
          <dd className="font-mono text-right">{hud ? `${hud.time.toFixed(0)} s` : "0 s"}</dd>
        </dl>

        <div>
          <p className="text-xs uppercase tracking-wider text-muted-foreground mb-1">Transitions</p>
          <ul className="space-y-0.5 text-xs text-muted-foreground font-mono">
            {hud && hud.log.length > 0 ? (
              hud.log.map((entry, i) => (
                <li key={i}>
                  <span className="text-foreground/70">{entry.t.toFixed(0).padStart(3)}s</span> {entry.text}
                </li>
              ))
            ) : (
              <li>none yet</li>
            )}
          </ul>
        </div>
      </aside>
    </div>
  );
};

export default PushingGameEmbed;
