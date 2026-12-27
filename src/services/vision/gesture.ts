import { Point } from '../../types';

export interface Landmark3D extends Point {
  z?: number;
}

/**
 * Checks if a fingertip is "pressing" a key.
 * Legacy function.
 */
export function isKeyPress(p: Point): boolean {
  return p.y > 0.8;
}

/**
 * Exponential Moving Average (EMA) smoother for MediaPipe 21-landmark hand arrays.
 * Reduces high-frequency jitter while remaining responsive to fast finger strikes.
 */
export class LandmarkSmoother {
  private prevHands: Landmark3D[][] = [];
  private alpha: number;

  constructor(alpha = 0.45) {
    this.alpha = alpha;
  }

  public smooth(hands: Landmark3D[][]): Landmark3D[][] {
    if (hands.length === 0) {
      this.prevHands = [];
      return [];
    }

    const smoothed = hands.map((landmarks, handIdx) => {
      const prev = this.prevHands[handIdx];
      if (!prev || prev.length !== landmarks.length) {
        return landmarks.map((l) => ({ ...l }));
      }
      return landmarks.map((l, i) => {
        const p = prev[i];
        // Velocity-adaptive alpha: move faster when finger moves fast, smoother when steady
        const dist = Math.hypot(l.x - p.x, l.y - p.y);
        const dynamicAlpha = Math.min(0.85, this.alpha + dist * 4);
        return {
          x: p.x + dynamicAlpha * (l.x - p.x),
          y: p.y + dynamicAlpha * (l.y - p.y),
          z: l.z !== undefined && p.z !== undefined
            ? p.z + dynamicAlpha * (l.z - p.z)
            : l.z,
        };
      });
    });

    this.prevHands = smoothed;
    return smoothed;
  }

  public reset(): void {
    this.prevHands = [];
  }
}

export interface KeystrokeResult {
  active: boolean;
  justPressed: boolean;
  velocity: number;
}

interface FingerHistory {
  lastY: number;
  lastZ: number;
  activePitch: number | null;
}

/**
 * Stateful detector for keystrokes to prevent flickering.
 * Supports both legacy y-threshold hysteresis and per-finger velocity + Z-depth strike detection.
 */
export class KeystrokeDetector {
  private activePitches = new Set<number>();
  private fingerState = new Map<string, FingerHistory>();

  public processPoint(p: Point, pitch: number): boolean {
    const isCurrentlyActive = this.activePitches.has(pitch);

    if (!isCurrentlyActive && p.y > 0.85) {
      this.activePitches.add(pitch);
      return true;
    } else if (isCurrentlyActive && p.y < 0.75) {
      this.activePitches.delete(pitch);
      return false;
    }

    return isCurrentlyActive;
  }

  /**
   * Returns true only for the first frame a pitch is detected as pressed.
   */
  public wasJustPressed(p: Point, pitch: number): boolean {
    const isCurrentlyActive = this.activePitches.has(pitch);

    if (!isCurrentlyActive && p.y > 0.85) {
      this.activePitches.add(pitch);
      return true;
    } else if (isCurrentlyActive && p.y < 0.75) {
      this.activePitches.delete(pitch);
    }

    return false;
  }

  /**
   * Unified per-finger keystroke detector combining calibrated press-zone depth
   * with downward strike velocity (dy) and MediaPipe Z-depth (dz).
   * Safe to call once per finger per frame without mutating state twice.
   */
  public updateFinger(
    fingerId: string,
    p: Landmark3D,
    pitch: number | null,
    isBlack: boolean
  ): KeystrokeResult {
    const prev = this.fingerState.get(fingerId);
    const z = p.z ?? 0;
    const dy = prev ? p.y - prev.lastY : 0;
    const dz = prev ? z - prev.lastZ : 0;

    // Require a prior frame and an actual downward strike (dy > 0.03 or dz < -0.018)
    // so hovering statically over a key never plays a tone or advances a note.
    const inPressZone = isBlack ? (p.y > 0.2 && p.y < 0.62) : (p.y > 0.35 && p.y <= 1.05);
    const strikeDetected = Boolean(prev) && (dy > 0.03 || dz < -0.018);

    const wasActivePitch = prev?.activePitch ?? null;
    let nextActivePitch: number | null = wasActivePitch;
    let justPressed = false;

    if (pitch === null) {
      nextActivePitch = null;
    } else if (wasActivePitch === null) {
      if (inPressZone && strikeDetected) {
        nextActivePitch = pitch;
        justPressed = true;
      }
    } else {
      // Release when finger lifts upward or moves off the key
      const lifted = dy < -0.02 || dz > 0.015 || wasActivePitch !== pitch;
      if (lifted) {
        nextActivePitch = null;
      }
    }

    this.fingerState.set(fingerId, {
      lastY: p.y,
      lastZ: z,
      activePitch: nextActivePitch,
    });

    const velocity = Math.min(
      127,
      Math.max(40, Math.round(Math.max(dy * 1800, -dz * 3000)))
    );

    return {
      active: nextActivePitch !== null,
      justPressed,
      velocity,
    };
  }

  public reset(): void {
    this.activePitches.clear();
    this.fingerState.clear();
  }
}
