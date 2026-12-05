/**
 * Control barrier function for a free-floating target and a circular obstacle,
 * the planar version of Sec. III-B and Sec. IV of
 *
 *   G. Marchesini et al., "Multi-Agent Transportation of Free-Flyers in
 *   Microgravity Via Pushing Interaction Under Human-in-the-Loop Control".
 *
 *   b(xi)   = v · d / rho + sqrt(k (rho - r))              (14)
 *   b*(xi)  = min over tau in [0, delta] of b(phi(tau, xi)) (22a)
 *
 * where phi is the unforced flow, along which p(tau) = p + v tau and v is
 * constant. Equation numbers refer to the paper.
 */

export type Vec2 = [number, number];

/** Value reported when the propagated state is inside the obstacle. */
export const INSIDE_OBSTACLE_VALUE = -1e10;
const EPS = 1e-10;

export const dot = (a: Vec2, b: Vec2) => a[0] * b[0] + a[1] * b[1];
export const norm = (a: Vec2) => Math.hypot(a[0], a[1]);

export class CircularObstacleBarrier {
  /**
   * @param center obstacle centre `c`
   * @param radius obstacle radius `r` (already inflated by the target's extent)
   * @param k      barrier gain `k = 2 a_max` (15)
   */
  constructor(
    public center: Vec2,
    public radius: number,
    public k: number,
  ) {}

  d(p: Vec2, v: Vec2, tau: number): Vec2 {
    return [p[0] - this.center[0] + v[0] * tau, p[1] - this.center[1] + v[1] * tau];
  }

  rho(p: Vec2, v: Vec2, tau: number): number {
    return norm(this.d(p, v, tau));
  }

  /** `b(phi(tau, xi))` (14). */
  value(p: Vec2, v: Vec2, tau = 0): number {
    const d = this.d(p, v, tau);
    const rho = norm(d);
    const c = this.k * (rho - this.radius);
    if (c < EPS) return INSIDE_OBSTACLE_VALUE;
    const radial = rho < EPS ? 0 : dot(d, v) / rho;
    return radial + Math.sqrt(c);
  }

  /** `d/dtau b(phi(tau, xi))` (31b). */
  dvalueDtau(p: Vec2, v: Vec2, tau: number): number {
    const d = this.d(p, v, tau);
    const rho = norm(d);
    if (rho < EPS) return 0;
    const alpha = dot(d, v) / (rho * rho);
    const beta = dot(v, v) / (rho * rho);
    const c = Math.max(this.k * (rho - this.radius), EPS);
    return rho * (beta - alpha * alpha + (this.k * alpha) / (2 * Math.sqrt(c)));
  }

  gradP(p: Vec2, v: Vec2, tau: number): Vec2 {
    const d = this.d(p, v, tau);
    const rho = norm(d);
    const c = this.k * (rho - this.radius);
    if (rho < EPS || c < EPS) return [0, 0];
    const dv = dot(d, v);
    const s = this.k / (2 * rho * Math.sqrt(c));
    return [
      v[0] / rho - (d[0] * dv) / rho ** 3 + s * d[0],
      v[1] / rho - (d[1] * dv) / rho ** 3 + s * d[1],
    ];
  }

  gradV(p: Vec2, v: Vec2, tau: number): Vec2 {
    const d = this.d(p, v, tau);
    const rho = norm(d);
    if (rho < EPS) return [0, 0];
    return [d[0] / rho, d[1] / rho];
  }

  /**
   * Terms of the CBF constraint `Lbf + LbG · a + kappa b >= 0`, with the
   * gradient of `b*` (24): `[db/dp, tau* db/dp + db/dv]`. With `tauStar = 0`
   * these are the terms of the plain barrier used by the backup mode.
   */
  constraintTerms(p: Vec2, v: Vec2, tauStar = 0): { drift: number; gradV: Vec2; value: number } {
    const gp = this.gradP(p, v, tauStar);
    const gv = this.gradV(p, v, tauStar);
    return {
      drift: dot(gp, v),
      gradV: [tauStar * gp[0] + gv[0], tauStar * gp[1] + gv[1]],
      value: this.value(p, v, tauStar),
    };
  }

  /**
   * Minimum of `b` along the unforced flow over `[tauLo, tauHi]` (22a).
   * Unimodal on the window by Prop. 1: a coarse grid brackets the minimum and a
   * derivative bisection refines it.
   */
  bStar(p: Vec2, v: Vec2, tauLo: number, tauHi: number, nGrid = 33, tol = 1e-6): { tau: number; value: number } {
    if (tauHi <= tauLo + EPS) return { tau: tauLo, value: this.value(p, v, tauLo) };

    let bestIdx = 0;
    let bestVal = Infinity;
    const step = (tauHi - tauLo) / (nGrid - 1);
    for (let i = 0; i < nGrid; i++) {
      const val = this.value(p, v, tauLo + i * step);
      if (val < bestVal) {
        bestVal = val;
        bestIdx = i;
      }
    }
    let left = tauLo + Math.max(bestIdx - 1, 0) * step;
    let right = tauLo + Math.min(bestIdx + 1, nGrid - 1) * step;

    if (right - left > tol) {
      const dLeft = this.dvalueDtau(p, v, left);
      const dRight = this.dvalueDtau(p, v, right);
      if (dLeft < 0 && dRight > 0) {
        for (let i = 0; i < 100 && right - left > tol; i++) {
          const mid = 0.5 * (left + right);
          if (this.dvalueDtau(p, v, mid) > 0) right = mid;
          else left = mid;
        }
      } else {
        [left, right] = this.goldenSection(p, v, left, right, tol);
      }
    }

    const candidates = [tauLo, tauHi, 0.5 * (left + right)];
    let tau = tauLo;
    let value = Infinity;
    for (const t of candidates) {
      const val = this.value(p, v, t);
      if (val < value) {
        value = val;
        tau = t;
      }
    }
    return { tau, value };
  }

  private goldenSection(p: Vec2, v: Vec2, left: number, right: number, tol: number): [number, number] {
    const invPhi = 0.5 * (Math.sqrt(5) - 1);
    let x1 = right - invPhi * (right - left);
    let x2 = left + invPhi * (right - left);
    let f1 = this.value(p, v, x1);
    let f2 = this.value(p, v, x2);
    for (let i = 0; i < 100 && right - left > tol; i++) {
      if (f1 < f2) {
        right = x2;
        x2 = x1;
        f2 = f1;
        x1 = right - invPhi * (right - left);
        f1 = this.value(p, v, x1);
      } else {
        left = x1;
        x1 = x2;
        f1 = f2;
        x2 = left + invPhi * (right - left);
        f2 = this.value(p, v, x2);
      }
    }
    return [left, right];
  }
}
