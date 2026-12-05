import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Pause, RotateCcw, RotateCw, RefreshCw } from "lucide-react";
import FadeUp from "@/components/FadeUp";
import Layout from "@/components/Layout";
import { drawScene, MODE_COLOURS } from "@/lib/pushing/draw";
import { PushingGame } from "@/lib/pushing/game";
import type { Mode, Twist } from "@/lib/pushing/controller";

const PAPER_URL = "https://arxiv.org/abs/2609.24376";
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

const PushingDemo = () => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const keys = useRef(new Set<Key>());
  const gameRef = useRef<PushingGame | null>(null);
  const [hud, setHud] = useState<Hud | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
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
      acc += Math.min((now - last) / 1000, 0.1);
      last = now;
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
      if (e.code === "Space" && down) {
        keys.current.clear();
        e.preventDefault();
        return;
      }
      if (e.code === "KeyR" && down) {
        game.reset();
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
    const blur = () => keys.current.clear();
    window.addEventListener("keydown", keyDown);
    window.addEventListener("keyup", keyUp);
    window.addEventListener("blur", blur);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("keydown", keyDown);
      window.removeEventListener("keyup", keyUp);
      window.removeEventListener("blur", blur);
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
    "flex h-11 w-11 items-center justify-center rounded-md border border-border bg-background text-foreground/80 transition-colors hover:border-primary hover:text-primary active:bg-primary/15 select-none touch-none";

  return (
    <Layout>
      <section className="container py-16 md:py-24 max-w-5xl">
        <FadeUp as="h1" i={0} className="text-4xl font-bold mb-2">
          Push a free-flyer around an obstacle
        </FadeUp>
        <FadeUp as="p" i={1} className="text-muted-foreground font-body mb-3 max-w-3xl">
          A playable, planar version of the controller in{" "}
          <a href={PAPER_URL} target="_blank" rel="noreferrer" className="text-primary hover:underline">
            Multi-Agent Transportation of Free-Flyers in Microgravity Via Pushing Interaction Under Human-in-the-Loop Control
          </a>
          . You are the human operator: you command a velocity for the drifting target. Four chaser robots can only{" "}
          <em>push</em> it, each from a fixed contact on the hull. The controller decides how hard each one pushes and,
          when the team is poorly placed for your command, sends the chasers to new contacts, during which the target
          coasts unactuated. A control barrier function keeps the target out of the obstacle no matter what you ask.
        </FadeUp>
        <FadeUp as="p" i={2} className="text-sm text-muted-foreground font-body mb-8 max-w-3xl">
          Deliver the target into the goal ring and hold it still for a second. Try driving straight at the obstacle: the
          dotted line is where the target would coast in the next two seconds, and it turns red when the barrier takes
          over. Chasers are{" "}
          <span style={{ color: MODE_COLOURS.primary }}>green</span> in the primary mode,{" "}
          <span style={{ color: MODE_COLOURS.backup }}>orange</span> in the backup mode and{" "}
          <span style={{ color: MODE_COLOURS.reconfiguration }}>blue</span> while they relocate.
        </FadeUp>

        <FadeUp i={3} className="grid gap-4 md:grid-cols-[1fr_250px]">
          <div className="space-y-3">
            <canvas
              ref={canvasRef}
              className="w-full aspect-[16/10] rounded-lg border border-border bg-[#0b1020]"
              aria-label="Free-flyer pushing simulation"
            />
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
                Keyboard: arrows or WASD to move, Q/E to rotate, Space to release the command, R to reset.
              </p>
            </div>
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
        </FadeUp>

        <FadeUp as="div" i={4} className="mt-10 max-w-3xl font-body text-sm text-muted-foreground space-y-3">
          <h2 className="text-base font-bold text-foreground">What is running</h2>
          <p>
            Everything in the box is the controller of the paper, reduced to the plane: the reference filter (eq. 8), the
            control Lyapunov constraints on the twist error, the barrier <em>b</em> (eq. 14) and its predictive version{" "}
            <em>b*</em> (eq. 22), the fixed-allocation thrust program (eq. 35–36) and the three-mode hybrid automaton of
            Sec. V. The mixed-integer allocation program (eq. 20) is solved exactly by enumerating all 495 placements of
            four chasers over the twelve contacts, which is cheap in two dimensions. The controller runs at 100 Hz in your
            browser; nothing is sent to a server.
          </p>
          <p>
            The code lives with the rest of this site. See the{" "}
            <Link to="/publications" className="text-primary hover:underline">publications</Link> page for the paper and the
            full three-dimensional implementation.
          </p>
        </FadeUp>
      </section>
    </Layout>
  );
};

export default PushingDemo;
