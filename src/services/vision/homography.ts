import type { Calibration, Point } from '../../types';

export type Quad = [Point, Point, Point, Point];

/**
 * Solves an 8x8 linear system Ax = b using Gaussian elimination with partial pivoting.
 */
function solveLinearSystem8(A: number[][], b: number[]): number[] {
  const n = 8;
  const M = A.map((row, i) => [...row, b[i]]);

  for (let col = 0; col < n; col++) {
    let pivotRow = col;
    let maxVal = Math.abs(M[col][col]);
    for (let r = col + 1; r < n; r++) {
      const val = Math.abs(M[r][col]);
      if (val > maxVal) {
        maxVal = val;
        pivotRow = r;
      }
    }

    if (maxVal < 1e-12) {
      // Degenerate quad; return identity-like fallback
      return [1, 0, 0, 0, 1, 0, 0, 0];
    }

    if (pivotRow !== col) {
      [M[col], M[pivotRow]] = [M[pivotRow], M[col]];
    }

    const pivot = M[col][col];
    for (let j = col; j <= n; j++) {
      M[col][j] /= pivot;
    }

    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const factor = M[r][col];
      if (factor === 0) continue;
      for (let j = col; j <= n; j++) {
        M[r][j] -= factor * M[col][j];
      }
    }
  }

  return M.map((row) => row[n]);
}

/**
 * Computes a 3x3 projective homography matrix H (row-major 9-element array)
 * mapping 4 source points `src` to 4 destination points `dst`.
 */
export function computeHomography(src: Quad, dst: Quad): number[] {
  const A: number[][] = [];
  const b: number[] = [];

  for (let i = 0; i < 4; i++) {
    const { x, y } = src[i];
    const { x: u, y: v } = dst[i];

    A.push([x, y, 1, 0, 0, 0, -u * x, -u * y]);
    b.push(u);

    A.push([0, 0, 0, x, y, 1, -v * x, -v * y]);
    b.push(v);
  }

  const h = solveLinearSystem8(A, b);
  return [h[0], h[1], h[2], h[3], h[4], h[5], h[6], h[7], 1];
}

/**
 * Applies a 3x3 row-major homography matrix H to a 2D point.
 */
export function applyHomography(H: number[], p: Point): Point {
  const w = H[6] * p.x + H[7] * p.y + H[8];
  const safeW = Math.abs(w) < 1e-12 ? 1e-12 : w;
  return {
    x: (H[0] * p.x + H[1] * p.y + H[2]) / safeW,
    y: (H[3] * p.x + H[4] * p.y + H[5]) / safeW,
  };
}

/**
 * Inverts a 3x3 row-major matrix.
 */
export function invertMatrix3x3(m: number[]): number[] {
  const [a, b, c, d, e, f, g, h, i] = m;
  const A = e * i - f * h;
  const B = -(d * i - f * g);
  const C = d * h - e * g;
  const D = -(b * i - c * h);
  const E = a * i - c * g;
  const F = -(a * h - b * g);
  const G = b * f - c * e;
  const H = -(a * f - c * d);
  const I = a * e - b * d;

  const det = a * A + b * B + c * C;
  if (Math.abs(det) < 1e-12) {
    return [1, 0, 0, 0, 1, 0, 0, 0, 1];
  }
  const invDet = 1 / det;
  return [
    A * invDet, D * invDet, G * invDet,
    B * invDet, E * invDet, H * invDet,
    C * invDet, F * invDet, I * invDet,
  ];
}

const UNIT_QUAD: Quad = [
  { x: 0, y: 0 },
  { x: 1, y: 0 },
  { x: 1, y: 1 },
  { x: 0, y: 1 },
];

/**
 * Applies radial lens undistortion centered at (0.5, 0.5).
 * Positive k1 corrects wide-angle/fisheye barrel distortion (pushes outer pixels outward).
 */
export function undistortPoint(p: Point, k1 = 0): Point {
  if (Math.abs(k1) < 1e-6) return p;
  const dx = p.x - 0.5;
  const dy = p.y - 0.5;
  const r2 = dx * dx + dy * dy;
  const factor = 1 + k1 * r2;
  return {
    x: 0.5 + dx * factor,
    y: 0.5 + dy * factor,
  };
}

/**
 * Inverse of `undistortPoint`: maps a rectilinear point back into distorted camera space
 * using fixed-point iteration.
 */
export function distortPoint(p: Point, k1 = 0): Point {
  if (Math.abs(k1) < 1e-6) return p;
  const tx = p.x - 0.5;
  const ty = p.y - 0.5;
  let dx = tx;
  let dy = ty;

  for (let i = 0; i < 6; i++) {
    const r2 = dx * dx + dy * dy;
    const factor = 1 + k1 * r2;
    if (Math.abs(factor) < 1e-4) break;
    dx = tx / factor;
    dy = ty / factor;
  }

  return {
    x: 0.5 + dx,
    y: 0.5 + dy,
  };
}

export function getCameraToKeyboardHomography(cal: Calibration, lensK1 = 0): number[] {
  return computeHomography(
    [
      undistortPoint(cal.topLeft, lensK1),
      undistortPoint(cal.topRight, lensK1),
      undistortPoint(cal.bottomRight, lensK1),
      undistortPoint(cal.bottomLeft, lensK1),
    ],
    UNIT_QUAD
  );
}

export function getKeyboardToCameraHomography(cal: Calibration, lensK1 = 0): number[] {
  return computeHomography(
    UNIT_QUAD,
    [
      undistortPoint(cal.topLeft, lensK1),
      undistortPoint(cal.topRight, lensK1),
      undistortPoint(cal.bottomRight, lensK1),
      undistortPoint(cal.bottomLeft, lensK1),
    ]
  );
}
