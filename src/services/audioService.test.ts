import { describe, it, expect } from 'vitest';
import { midiToFrequency, velocityToGain } from './audioService';

describe('audioService', () => {
  it('computes accurate MIDI-to-frequency values', () => {
    expect(midiToFrequency(69)).toBeCloseTo(440, 5); // A4
    expect(midiToFrequency(60)).toBeCloseTo(261.6256, 3); // C4
    expect(midiToFrequency(81)).toBeCloseTo(880, 5); // A5
  });

  it('scales output gain monotonically with MIDI velocity', () => {
    const soft = velocityToGain(20);
    const medium = velocityToGain(75);
    const loud = velocityToGain(127);

    expect(soft).toBeGreaterThan(0);
    expect(medium).toBeGreaterThan(soft);
    expect(loud).toBeGreaterThan(medium);
  });
});
