import { describe, it, expect } from 'vitest';
import {
  computeHomography,
  applyHomography,
  getCameraToKeyboardHomography,
  getKeyboardToCameraHomography,
  undistortPoint,
  distortPoint,
} from './homography';
import type { Calibration } from '../../types';

describe('Perspective Homography', () => {
  it('maps trapezoidal camera corners cleanly to the unit square [0,1]x[0,1]', () => {
    const cal: Calibration = {
      topLeft: { x: 0.2, y: 0.3 },
      topRight: { x: 0.8, y: 0.3 },
      bottomRight: { x: 0.95, y: 0.7 },
      bottomLeft: { x: 0.05, y: 0.7 },
    };

    const H = getCameraToKeyboardHomography(cal);
    const Hinv = getKeyboardToCameraHomography(cal);

    const tl = applyHomography(H, cal.topLeft);
    const tr = applyHomography(H, cal.topRight);
    const br = applyHomography(H, cal.bottomRight);
    const bl = applyHomography(H, cal.bottomLeft);

    expect(tl.x).toBeCloseTo(0, 5);
    expect(tl.y).toBeCloseTo(0, 5);
    expect(tr.x).toBeCloseTo(1, 5);
    expect(tr.y).toBeCloseTo(0, 5);
    expect(br.x).toBeCloseTo(1, 5);
    expect(br.y).toBeCloseTo(1, 5);
    expect(bl.x).toBeCloseTo(0, 5);
    expect(bl.y).toBeCloseTo(1, 5);

    // Round-trip an interior point
    const testPt = { x: 0.5, y: 0.5 };
    const camPt = applyHomography(Hinv, testPt);
    const back = applyHomography(H, camPt);
    expect(back.x).toBeCloseTo(testPt.x, 5);
    expect(back.y).toBeCloseTo(testPt.y, 5);
  });

  it('handles arbitrary quad-to-quad homography', () => {
    const H = computeHomography(
      [
        { x: 0, y: 0 },
        { x: 2, y: 0 },
        { x: 2, y: 2 },
        { x: 0, y: 2 },
      ],
      [
        { x: 0, y: 0 },
        { x: 1, y: 0 },
        { x: 1, y: 1 },
        { x: 0, y: 1 },
      ]
    );
    const mid = applyHomography(H, { x: 1, y: 1 });
    expect(mid.x).toBeCloseTo(0.5, 5);
    expect(mid.y).toBeCloseTo(0.5, 5);
  });

  it('undistorts and re-distorts wide-angle fisheye points accurately', () => {
    const k1 = 0.35;
    const raw = { x: 0.12, y: 0.2 };
    const flat = undistortPoint(raw, k1);
    // Undistorting barrel distortion pushes outer points further from center (0.5, 0.5)
    expect(flat.x).toBeLessThan(raw.x);
    expect(flat.y).toBeLessThan(raw.y);

    const roundTrip = distortPoint(flat, k1);
    expect(roundTrip.x).toBeCloseTo(raw.x, 4);
    expect(roundTrip.y).toBeCloseTo(raw.y, 4);
  });
});
