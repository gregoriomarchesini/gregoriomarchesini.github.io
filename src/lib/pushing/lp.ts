/**
 * A small dense linear-program solver: two-phase simplex with Bland's rule.
 *
 *     minimise  c · x   subject to   A x <= b,   x >= 0
 *
 * It replaces cvxpy for the thrust program of the pushing controller, which
 * has at most six variables and seven rows, so a textbook tableau is both fast
 * enough to run hundreds of times per frame and easy to audit. Bland's rule
 * guarantees termination on the degenerate programs the controller produces
 * (several thrusters idle at zero).
 */

const TOL = 1e-9;
const MAX_PIVOTS = 2000;

export interface LPResult {
  x: number[];
  cost: number;
  /**
   * Lagrange multipliers of the rows, one per constraint, non-negative: the
   * reduced costs of the slack columns at the optimum, so that
   * cost = c · x and d(cost)/d(b_i) = -duals[i].
   */
  duals: number[];
}

function pivot(T: number[][], basis: number[], r: number, c: number, N: number) {
  const p = T[r][c];
  for (let j = 0; j <= N; j++) T[r][j] /= p;
  for (let i = 0; i < T.length; i++) {
    if (i === r) continue;
    const f = T[i][c];
    if (Math.abs(f) < TOL) continue;
    for (let j = 0; j <= N; j++) T[i][j] -= f * T[r][j];
  }
  basis[r] = c;
}

/** Writes the reduced-cost row for cost vector `cost(j)` into the last tableau row. */
function setObjective(T: number[][], basis: number[], cost: (j: number) => number, m: number, N: number) {
  const obj = T[m];
  for (let j = 0; j < N; j++) obj[j] = cost(j);
  obj[N] = 0;
  for (let i = 0; i < m; i++) {
    const cb = cost(basis[i]);
    if (cb === 0) continue;
    for (let j = 0; j <= N; j++) obj[j] -= cb * T[i][j];
  }
}

/**
 * Runs simplex iterations to optimality; false when the program is unbounded.
 * The entering column is the most negative reduced cost (Dantzig's rule),
 * which needs few pivots in practice; after many pivots it switches to Bland's
 * rule, which cannot cycle.
 */
function iterate(T: number[][], basis: number[], allowed: boolean[], m: number, N: number): boolean {
  const blandAfter = 3 * (m + N);
  for (let iter = 0; iter < MAX_PIVOTS; iter++) {
    let enter = -1;
    let most = -TOL;
    for (let j = 0; j < N; j++) {
      if (!allowed[j] || T[m][j] >= -TOL) continue;
      if (iter >= blandAfter) {
        enter = j;
        break;
      }
      if (T[m][j] < most) {
        most = T[m][j];
        enter = j;
      }
    }
    if (enter < 0) return true;

    let leave = -1;
    let best = Infinity;
    for (let i = 0; i < m; i++) {
      const a = T[i][enter];
      if (a <= TOL) continue;
      const ratio = T[i][N] / a;
      if (ratio < best - TOL || (Math.abs(ratio - best) <= TOL && basis[i] < basis[leave])) {
        best = ratio;
        leave = i;
      }
    }
    if (leave < 0) return false;
    pivot(T, basis, leave, enter, N);
  }
  return false;
}

/** Solves the LP; returns null when it is infeasible or unbounded. */
export function solveLP(c: number[], A: number[][], b: number[]): LPResult | null {
  const n = c.length;
  const m = b.length;
  // Columns: x (n) | slack or surplus (m) | artificial (m) | right-hand side.
  const N = n + 2 * m;
  const T: number[][] = [];
  const basis: number[] = new Array(m).fill(0);
  let needPhase1 = false;

  for (let i = 0; i < m; i++) {
    const row = new Array(N + 1).fill(0);
    const sign = b[i] < 0 ? -1 : 1;
    for (let j = 0; j < n; j++) row[j] = sign * A[i][j];
    row[n + i] = sign; // slack when the row was kept, surplus when it was flipped
    row[N] = sign * b[i];
    if (sign < 0) {
      row[n + m + i] = 1;
      basis[i] = n + m + i;
      needPhase1 = true;
    } else {
      basis[i] = n + i;
    }
    T.push(row);
  }
  T.push(new Array(N + 1).fill(0));
  const allowed = new Array(N).fill(true);

  if (needPhase1) {
    setObjective(T, basis, (j) => (j >= n + m ? 1 : 0), m, N);
    iterate(T, basis, allowed, m, N);
    if (-T[m][N] > 1e-7) return null; // artificials cannot be driven to zero: infeasible
    for (let i = 0; i < m; i++) {
      if (basis[i] < n + m) continue;
      // Degenerate artificial still basic at level zero: swap it out if possible.
      for (let j = 0; j < n + m; j++) {
        if (Math.abs(T[i][j]) > TOL) {
          pivot(T, basis, i, j, N);
          break;
        }
      }
    }
    for (let j = n + m; j < N; j++) allowed[j] = false;
  }

  setObjective(T, basis, (j) => (j < n ? c[j] : 0), m, N);
  if (!iterate(T, basis, allowed, m, N)) return null;

  const x = new Array(n).fill(0);
  for (let i = 0; i < m; i++) if (basis[i] < n) x[basis[i]] = T[i][N];
  const duals = new Array(m);
  for (let i = 0; i < m; i++) duals[i] = Math.max(0, T[m][n + i]);
  return { x, cost: -T[m][N], duals };
}
