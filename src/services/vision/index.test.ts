import { describe, test, expect, beforeEach } from 'vitest';
import {
  mapPointToPiano,
  getPitchFromX,
  getPitchFromPoint,
  isBlackKey,
  isKeyPress,
  KeystrokeDetector,
  LandmarkSmoother,
} from './index';

describe('Vision Service - Mapping & MIDI', () => {
  const mockCalibration = {
    topLeft: { x: 0, y: 0 },
    topRight: { x: 1, y: 0 },
    bottomLeft: { x: 0, y: 1 },
    bottomRight: { x: 1, y: 1 }
  };

  test('mapPointToPiano maps correctly within normalized bounds', () => {
    const p = { x: 0.5, y: 0.5 };
    const mapped = mapPointToPiano(p, mockCalibration);
    expect(mapped.x).toBeCloseTo(0.5);
    expect(mapped.y).toBeCloseTo(0.5);
  });

  test('getPitchFromX returns correct MIDI pitch', () => {
    const config = { totalKeys: 88, startMidi: 21, keyWidth: 10 };
    expect(getPitchFromX(0, config)).toBe(21);
    expect(getPitchFromX(0.5, config)).toBe(21 + 44);
  });
});

describe('Vision Service - Gesture Detection', () => {
  test('isKeyPress detects deep Y presses (legacy)', () => {
    expect(isKeyPress({ x: 0.5, y: 0.7 })).toBe(false);
    expect(isKeyPress({ x: 0.5, y: 0.85 })).toBe(true);
  });

  describe('KeystrokeDetector', () => {
    let detector: KeystrokeDetector;

    beforeEach(() => {
      detector = new KeystrokeDetector();
    });

    test('applies hysteresis to prevent flickering', () => {
      const pitch = 60;
      
      // Not pressed yet (y is below press threshold 0.85)
      expect(detector.processPoint({ x: 0.5, y: 0.8 }, pitch)).toBe(false);
      
      // Pressed (y crosses press threshold 0.85)
      expect(detector.processPoint({ x: 0.5, y: 0.86 }, pitch)).toBe(true);
      
      // Still pressed (y drops below 0.85 but stays above release threshold 0.75)
      expect(detector.processPoint({ x: 0.5, y: 0.8 }, pitch)).toBe(true);
      
      // Released (y drops below release threshold 0.75)
      expect(detector.processPoint({ x: 0.5, y: 0.7 }, pitch)).toBe(false);
    });

    test('wasJustPressed returns true only for the initial press transition', () => {
      const pitch = 60;
      
      // Initial state: not pressed
      expect(detector.wasJustPressed({ x: 0.5, y: 0.8 }, pitch)).toBe(false);
      
      // Press transition: returns true
      expect(detector.wasJustPressed({ x: 0.5, y: 0.86 }, pitch)).toBe(true);
      
      // Subsequent frames while still pressed: returns false
      expect(detector.wasJustPressed({ x: 0.5, y: 0.86 }, pitch)).toBe(false);
      expect(detector.wasJustPressed({ x: 0.5, y: 0.8 }, pitch)).toBe(false);
      
      // Release transition
      expect(detector.wasJustPressed({ x: 0.5, y: 0.7 }, pitch)).toBe(false);
      
      // New press transition: returns true again
      expect(detector.wasJustPressed({ x: 0.5, y: 0.86 }, pitch)).toBe(true);
    });

    test('updateFinger distinguishes white/black key strikes without double-mutation', () => {
      const strike1 = detector.updateFinger('0:8', { x: 0.1, y: 0.55, z: 0 }, 60, false);
      expect(strike1.active).toBe(false);

      const strike2 = detector.updateFinger('0:8', { x: 0.1, y: 0.65, z: -0.02 }, 60, false);
      expect(strike2.active).toBe(true);
      expect(strike2.justPressed).toBe(true);

      // Held frame: still active, not justPressed
      const hold = detector.updateFinger('0:8', { x: 0.1, y: 0.66, z: -0.02 }, 60, false);
      expect(hold.active).toBe(true);
      expect(hold.justPressed).toBe(false);
    });

    test('updateFinger does NOT trigger on static hover without downward strike', () => {
      const hover1 = detector.updateFinger('0:8', { x: 0.1, y: 0.85, z: 0 }, 60, false);
      expect(hover1.active).toBe(false);
      expect(hover1.justPressed).toBe(false);

      const hover2 = detector.updateFinger('0:8', { x: 0.1, y: 0.86, z: 0 }, 60, false);
      expect(hover2.active).toBe(false);
      expect(hover2.justPressed).toBe(false);
    });
  });

  test('getPitchFromPoint uses accurate white and black key geometry', () => {
    const oneOctave = { totalKeys: 12, startMidi: 60 }; // C4..B4 (7 white keys)
    // First white key center (x ~ 1/14) -> C4 (60)
    expect(getPitchFromPoint(1 / 14, 0.8, oneOctave)).toBe(60);
    // Boundary between C4 and D4 (x = 1/7) in upper black-key zone (y = 0.3) -> C#4 (61)
    expect(getPitchFromPoint(1 / 7, 0.3, oneOctave)).toBe(61);
    expect(isBlackKey(61)).toBe(true);
    // Same X in lower white-key zone (y = 0.85) -> D4 (62)
    expect(getPitchFromPoint(1 / 7 + 0.01, 0.85, oneOctave)).toBe(62);
  });

  test('LandmarkSmoother dampens jitter', () => {
    const smoother = new LandmarkSmoother(0.5);
    const frame1 = [[{ x: 0.5, y: 0.5, z: 0 }]];
    const frame2 = [[{ x: 0.6, y: 0.5, z: 0 }]];
    smoother.smooth(frame1);
    const out2 = smoother.smooth(frame2);
    expect(out2[0][0].x).toBeGreaterThan(0.5);
    expect(out2[0][0].x).toBeLessThan(0.6);
  });
});