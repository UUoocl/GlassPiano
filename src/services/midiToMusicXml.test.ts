import { describe, it, expect } from 'vitest';
import {
  parseMidiFile,
  convertMidiToMusicXml,
  createSampleMidiBytes,
} from './midiToMusicXml';

describe('MIDI to MusicXML Converter', () => {
  it('generates and parses a valid sample MIDI file', () => {
    const bytes = createSampleMidiBytes();
    const parsed = parseMidiFile(bytes);

    expect(parsed.format).toBe(0);
    expect(parsed.ticksPerQuarter).toBe(480);
    expect(parsed.notes.length).toBe(7);
    expect(parsed.notes.map((n) => n.pitch)).toEqual([60, 64, 67, 72, 67, 64, 60]);
  });

  it('converts MIDI bytes into valid Grand Staff MusicXML 3.1', () => {
    const bytes = createSampleMidiBytes();
    const result = convertMidiToMusicXml(bytes, 'Test Arpeggio');

    expect(result.title).toBe('Test Arpeggio');
    expect(result.noteCount).toBe(7);
    expect(result.targetPitches).toEqual([60, 64, 67, 72, 67, 64, 60]);
    expect(result.demoEvents.length).toBe(7);
    expect(result.demoEvents[0].durationSec).toBeCloseTo(0.5, 2); // 1 quarter at 120 BPM
    expect(result.musicXml).toContain('<score-partwise version="3.1">');
    expect(result.musicXml).toContain('<staves>2</staves>');
    expect(result.musicXml).toContain('<work-title>Test Arpeggio</work-title>');
    expect(result.musicXml).toContain('<step>C</step>');
  });

  it('throws on invalid MIDI header', () => {
    const bad = new Uint8Array([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14]);
    expect(() => parseMidiFile(bad)).toThrow(/missing MThd/i);
  });
});
