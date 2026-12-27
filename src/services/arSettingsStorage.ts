import type { Calibration, FineTune, KeyboardConfig } from '../types';
import type { OverlayTransform } from '../components/KeyboardOverlay.svelte';

export const AR_SETTINGS_STORAGE_KEY = 'glasspiano.arConfig.v1';

export interface PersistedArSettings {
  calibration: Calibration | null;
  fineTune: FineTune;
  lensK1: number;
  mirrorCamera: boolean;
  keyboardConfig: KeyboardConfig;
  overlayTransform: OverlayTransform;
  selectedMidiId: string;
}

export const DEFAULT_AR_SETTINGS: PersistedArSettings = {
  calibration: null,
  fineTune: { rotation: 0, scale: 1, offsetX: 0, offsetY: 0 },
  lensK1: 0,
  mirrorCamera: false,
  keyboardConfig: { totalKeys: 49, startMidi: 36 },
  overlayTransform: { x: 0, y: 0, scale: 1 },
  selectedMidiId: '',
};

function isPoint(v: unknown): v is { x: number; y: number } {
  return (
    typeof v === 'object' &&
    v !== null &&
    typeof (v as { x?: unknown }).x === 'number' &&
    typeof (v as { y?: unknown }).y === 'number'
  );
}

function isCalibration(v: unknown): v is Calibration {
  if (typeof v !== 'object' || v === null) return false;
  const c = v as Record<string, unknown>;
  return isPoint(c.topLeft) && isPoint(c.topRight) && isPoint(c.bottomLeft) && isPoint(c.bottomRight);
}

export function loadArSettings(): PersistedArSettings {
  if (typeof window === 'undefined' || !window.localStorage) {
    return { ...DEFAULT_AR_SETTINGS };
  }
  try {
    const raw = window.localStorage.getItem(AR_SETTINGS_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_AR_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<PersistedArSettings>;

    return {
      calibration: isCalibration(parsed.calibration) ? parsed.calibration : null,
      fineTune: {
        rotation: typeof parsed.fineTune?.rotation === 'number' ? parsed.fineTune.rotation : 0,
        scale: typeof parsed.fineTune?.scale === 'number' ? parsed.fineTune.scale : 1,
        offsetX: typeof parsed.fineTune?.offsetX === 'number' ? parsed.fineTune.offsetX : 0,
        offsetY: typeof parsed.fineTune?.offsetY === 'number' ? parsed.fineTune.offsetY : 0,
      },
      lensK1: typeof parsed.lensK1 === 'number' ? parsed.lensK1 : 0,
      mirrorCamera: typeof parsed.mirrorCamera === 'boolean' ? parsed.mirrorCamera : false,
      keyboardConfig: {
        totalKeys:
          typeof parsed.keyboardConfig?.totalKeys === 'number'
            ? parsed.keyboardConfig.totalKeys
            : DEFAULT_AR_SETTINGS.keyboardConfig.totalKeys,
        startMidi:
          typeof parsed.keyboardConfig?.startMidi === 'number'
            ? parsed.keyboardConfig.startMidi
            : DEFAULT_AR_SETTINGS.keyboardConfig.startMidi,
      },
      overlayTransform: {
        x: typeof parsed.overlayTransform?.x === 'number' ? parsed.overlayTransform.x : 0,
        y: typeof parsed.overlayTransform?.y === 'number' ? parsed.overlayTransform.y : 0,
        scale: typeof parsed.overlayTransform?.scale === 'number' ? parsed.overlayTransform.scale : 1,
      },
      selectedMidiId: typeof parsed.selectedMidiId === 'string' ? parsed.selectedMidiId : '',
    };
  } catch {
    return { ...DEFAULT_AR_SETTINGS };
  }
}

export function saveArSettings(settings: PersistedArSettings): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(AR_SETTINGS_STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage quota / private-browsing errors
  }
}

export function clearArSettings(): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.removeItem(AR_SETTINGS_STORAGE_KEY);
  } catch {
    // Ignore
  }
}
