import { KeyboardConfig } from '../../types';

const BLACK_KEY_CLASSES = new Set([1, 3, 6, 8, 10]);
const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

export function isBlackKey(pitch: number): boolean {
  return BLACK_KEY_CLASSES.has(((pitch % 12) + 12) % 12);
}

export function midiToNoteName(pitch: number): string {
  const octave = Math.floor(pitch / 12) - 1;
  const name = NOTE_NAMES[((pitch % 12) + 12) % 12];
  return `${name}${octave}`;
}

export function getWhiteKeys(config: KeyboardConfig): number[] {
  const whiteKeys: number[] = [];
  const endMidi = config.startMidi + config.totalKeys - 1;
  for (let pitch = config.startMidi; pitch <= endMidi; pitch++) {
    if (!isBlackKey(pitch)) {
      whiteKeys.push(pitch);
    }
  }
  return whiteKeys;
}

/**
 * Legacy 1D pitch estimation (kept for backwards compatibility).
 * Prefer `getPitchFromPoint` for accurate piano key geometry.
 */
export function getPitchFromX(x: number, config: KeyboardConfig): number {
  return Math.floor(x * config.totalKeys) + config.startMidi;
}

/**
 * Determines the MIDI pitch from normalized (x, y) coordinates on the piano
 * using accurate physical white-key and black-key geometry.
 * Black keys occupy the upper 62% of the keyboard height (y < 0.62)
 * and straddle the boundary between adjacent white keys.
 */
export function getPitchFromPoint(x: number, y: number, config: KeyboardConfig): number | null {
  if (x < 0 || x > 1) return null;

  const whiteKeys = getWhiteKeys(config);
  if (whiteKeys.length === 0) return null;

  const whiteKeyWidth = 1 / whiteKeys.length;
  const endMidi = config.startMidi + config.totalKeys - 1;

  // Check black keys first if the point is in the upper 62% of the keybed
  if (y < 0.62) {
    let whiteIdx = 0;
    for (let pitch = config.startMidi; pitch <= endMidi; pitch++) {
      if (isBlackKey(pitch)) {
        const blackCenter = whiteIdx * whiteKeyWidth;
        const halfWidth = whiteKeyWidth * 0.3;
        if (x >= blackCenter - halfWidth && x <= blackCenter + halfWidth) {
          return pitch;
        }
      } else {
        whiteIdx++;
      }
    }
  }

  const whiteIdx = Math.min(whiteKeys.length - 1, Math.max(0, Math.floor(x / whiteKeyWidth)));
  return whiteKeys[whiteIdx];
}
