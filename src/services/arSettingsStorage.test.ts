// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from 'vitest';
import {
  AR_SETTINGS_STORAGE_KEY,
  DEFAULT_AR_SETTINGS,
  loadArSettings,
  saveArSettings,
  clearArSettings,
  type PersistedArSettings,
} from './arSettingsStorage';

describe('arSettingsStorage', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('returns defaults when localStorage is empty or corrupted', () => {
    expect(loadArSettings()).toEqual(DEFAULT_AR_SETTINGS);
    window.localStorage.setItem(AR_SETTINGS_STORAGE_KEY, '{not-json');
    expect(loadArSettings()).toEqual(DEFAULT_AR_SETTINGS);
  });

  it('persists and restores AR calibration, lens, fineTune, and overlay settings', () => {
    const sample: PersistedArSettings = {
      calibration: {
        topLeft: { x: 0.1, y: 0.2 },
        topRight: { x: 0.9, y: 0.2 },
        bottomLeft: { x: 0.05, y: 0.7 },
        bottomRight: { x: 0.95, y: 0.7 },
      },
      fineTune: { rotation: 0.02, scale: 1.05, offsetX: -0.01, offsetY: 0.01 },
      lensK1: 0.25,
      mirrorCamera: true,
      keyboardConfig: { totalKeys: 88, startMidi: 21 },
      overlayTransform: { x: 0.1, y: -0.15, scale: 0.85 },
      selectedMidiId: 'midi-1',
    };

    saveArSettings(sample);
    expect(loadArSettings()).toEqual(sample);

    clearArSettings();
    expect(loadArSettings()).toEqual(DEFAULT_AR_SETTINGS);
  });
});
