import type { DemoNoteEvent } from './audioService';

export interface MidiNoteEvent {
  pitch: number;
  startTick: number;
  durationTicks: number;
  velocity: number;
  track: number;
}

export interface ParsedMidi {
  format: number;
  ticksPerQuarter: number;
  tempoBpm: number;
  timeSignature: { numerator: number; denominator: number };
  title: string;
  notes: MidiNoteEvent[];
}

export interface MidiConversionResult {
  musicXml: string;
  title: string;
  tempoBpm: number;
  timeSignature: { numerator: number; denominator: number };
  /** Ordered target MIDI pitches matching OSMD cursor steps (earliest voice/treble priority) */
  targetPitches: number[];
  /** All simultaneous pitches (chords) at each step */
  targetChords: number[][];
  /** Exact timed note events (with sustain durations & velocities) for Listen mode */
  demoEvents: DemoNoteEvent[];
  noteCount: number;
}

const STEP_MAP: Array<{ step: string; alter: number }> = [
  { step: 'C', alter: 0 },
  { step: 'C', alter: 1 },
  { step: 'D', alter: 0 },
  { step: 'E', alter: -1 },
  { step: 'E', alter: 0 },
  { step: 'F', alter: 0 },
  { step: 'F', alter: 1 },
  { step: 'G', alter: 0 },
  { step: 'G', alter: 1 },
  { step: 'A', alter: 0 },
  { step: 'B', alter: -1 },
  { step: 'B', alter: 0 },
];

function readUint16BE(data: Uint8Array, offset: number): number {
  return (data[offset] << 8) | data[offset + 1];
}

function readUint32BE(data: Uint8Array, offset: number): number {
  return (
    ((data[offset] << 24) |
      (data[offset + 1] << 16) |
      (data[offset + 2] << 8) |
      data[offset + 3]) >>>
    0
  );
}

function readVarLen(data: Uint8Array, state: { offset: number }): number {
  let value = 0;
  let byte = 0;
  do {
    if (state.offset >= data.length) break;
    byte = data[state.offset++];
    value = (value << 7) | (byte & 0x7f);
  } while (byte & 0x80);
  return value;
}

/**
 * Parses a Standard MIDI File (.mid) binary buffer (Format 0 or Format 1).
 */
export function parseMidiFile(buffer: ArrayBuffer | Uint8Array): ParsedMidi {
  const data = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  if (data.length < 14) {
    throw new Error('Invalid MIDI file: too short.');
  }

  const headerId = String.fromCharCode(data[0], data[1], data[2], data[3]);
  if (headerId !== 'MThd') {
    throw new Error('Invalid MIDI file: missing MThd header.');
  }

  const headerLength = readUint32BE(data, 4);
  const format = readUint16BE(data, 8);
  const numTracks = readUint16BE(data, 10);
  const division = readUint16BE(data, 12);

  if (division & 0x8000) {
    throw new Error('SMPTE timecode MIDI files are not supported.');
  }
  const ticksPerQuarter = division || 480;

  let offset = 8 + headerLength;
  let tempoBpm = 120;
  let timeSignature = { numerator: 4, denominator: 4 };
  let title = 'Imported MIDI';
  const notes: MidiNoteEvent[] = [];

  for (let trackIdx = 0; trackIdx < numTracks && offset + 8 <= data.length; trackIdx++) {
    const chunkId = String.fromCharCode(
      data[offset],
      data[offset + 1],
      data[offset + 2],
      data[offset + 3]
    );
    const chunkLength = readUint32BE(data, offset + 4);
    offset += 8;
    const trackEnd = Math.min(data.length, offset + chunkLength);

    if (chunkId !== 'MTrk') {
      offset = trackEnd;
      continue;
    }

    const state = { offset };
    let tick = 0;
    let runningStatus = 0;
    const activeNotes = new Map<string, { startTick: number; velocity: number }>();

    while (state.offset < trackEnd) {
      const delta = readVarLen(data, state);
      tick += delta;
      if (state.offset >= trackEnd) break;

      let status = data[state.offset];
      if (status < 0x80) {
        status = runningStatus;
      } else {
        state.offset++;
        if (status < 0xf0) {
          runningStatus = status;
        }
      }

      if (status === 0xff) {
        // Meta event
        const metaType = data[state.offset++];
        const len = readVarLen(data, state);
        if (metaType === 0x51 && len === 3 && state.offset + 3 <= trackEnd) {
          const usPerQuarter =
            (data[state.offset] << 16) |
            (data[state.offset + 1] << 8) |
            data[state.offset + 2];
          if (usPerQuarter > 0) {
            tempoBpm = Math.round(60_000_000 / usPerQuarter);
          }
        } else if (metaType === 0x58 && len >= 2 && state.offset + 2 <= trackEnd) {
          const numerator = data[state.offset];
          const denominator = Math.pow(2, data[state.offset + 1]);
          timeSignature = { numerator, denominator };
        } else if (metaType === 0x03 && trackIdx === 0 && len > 0) {
          const bytes = data.slice(state.offset, Math.min(trackEnd, state.offset + len));
          const decoded = new TextDecoder().decode(bytes).trim();
          if (decoded) title = decoded;
        }
        state.offset += len;
      } else if (status === 0xf0 || status === 0xf7) {
        // SysEx event
        const len = readVarLen(data, state);
        state.offset += len;
      } else {
        const type = status & 0xf0;
        const channel = status & 0x0f;
        const data1 = data[state.offset++] ?? 0;
        const needsTwoBytes = type !== 0xc0 && type !== 0xd0;
        const data2 = needsTwoBytes ? (data[state.offset++] ?? 0) : 0;

        if (type === 0x90 && data2 > 0) {
          const key = `${channel}:${data1}`;
          activeNotes.set(key, { startTick: tick, velocity: data2 });
        } else if (type === 0x80 || (type === 0x90 && data2 === 0)) {
          const key = `${channel}:${data1}`;
          const start = activeNotes.get(key);
          if (start) {
            notes.push({
              pitch: data1,
              startTick: start.startTick,
              durationTicks: Math.max(1, tick - start.startTick),
              velocity: start.velocity,
              track: trackIdx,
            });
            activeNotes.delete(key);
          }
        }
      }
    }

    // Close any hanging notes at track end
    activeNotes.forEach((start, key) => {
      const pitch = parseInt(key.split(':')[1], 10);
      notes.push({
        pitch,
        startTick: start.startTick,
        durationTicks: Math.max(Math.round(ticksPerQuarter / 2), tick - start.startTick),
        velocity: start.velocity,
        track: trackIdx,
      });
    });

    offset = trackEnd;
  }

  notes.sort((a, b) => a.startTick - b.startTick || a.pitch - b.pitch);

  return {
    format,
    ticksPerQuarter,
    tempoBpm,
    timeSignature,
    title,
    notes,
  };
}

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

interface QuantizedNote {
  pitch: number;
  startDiv: number;
  durDiv: number;
  staff: 1 | 2;
}

function durationToMusicXmlType(durDiv: number): { type: string; dot: boolean } {
  // divisions = 4 (1 division = 16th note, 4 = quarter, 8 = half, 16 = whole)
  if (durDiv >= 16) return { type: 'whole', dot: false };
  if (durDiv >= 12) return { type: 'half', dot: true };
  if (durDiv >= 8) return { type: 'half', dot: false };
  if (durDiv >= 6) return { type: 'quarter', dot: true };
  if (durDiv >= 4) return { type: 'quarter', dot: false };
  if (durDiv >= 3) return { type: 'eighth', dot: true };
  if (durDiv >= 2) return { type: 'eighth', dot: false };
  return { type: '16th', dot: false };
}

function decomposeDuration(remaining: number): number[] {
  const valid = [16, 12, 8, 6, 4, 3, 2, 1];
  const parts: number[] = [];
  let left = remaining;
  while (left > 0) {
    const pick = valid.find((v) => v <= left) ?? 1;
    parts.push(pick);
    left -= pick;
  }
  return parts;
}

function renderPitchXml(pitch: number): string {
  const pc = ((pitch % 12) + 12) % 12;
  const octave = Math.floor(pitch / 12) - 1;
  const { step, alter } = STEP_MAP[pc];
  return `<pitch><step>${step}</step>${alter !== 0 ? `<alter>${alter}</alter>` : ''}<octave>${octave}</octave></pitch>`;
}

function renderMeasureStaff(
  notesInMeasure: QuantizedNote[],
  measureStartDiv: number,
  measureLengthDiv: number,
  staff: 1 | 2,
  voice: number
): string {
  let xml = '';
  let cursorDiv = 0;

  // Group notes by startDiv
  const byStart = new Map<number, QuantizedNote[]>();
  for (const n of notesInMeasure) {
    const relStart = Math.max(0, Math.min(measureLengthDiv - 1, n.startDiv - measureStartDiv));
    const list = byStart.get(relStart) ?? [];
    list.push(n);
    byStart.set(relStart, list);
  }

  const sortedStarts = Array.from(byStart.keys()).sort((a, b) => a - b);

  for (const start of sortedStarts) {
    if (start > cursorDiv) {
      for (const restDur of decomposeDuration(start - cursorDiv)) {
        const { type, dot } = durationToMusicXmlType(restDur);
        xml += `<note><rest/><duration>${restDur}</duration><voice>${voice}</voice><type>${type}</type>${dot ? '<dot/>' : ''}<staff>${staff}</staff></note>`;
      }
      cursorDiv = start;
    } else if (start < cursorDiv) {
      // Overlapping previous note; skip to keep single-voice integrity cleanly
      continue;
    }

    const chord = byStart.get(start)!;
    const maxAllowed = measureLengthDiv - start;
    const dur = Math.max(1, Math.min(maxAllowed, chord[0].durDiv));
    // Snap to clean single XML duration
    const snappedDur = decomposeDuration(dur)[0];
    const { type, dot } = durationToMusicXmlType(snappedDur);

    chord.forEach((n, idx) => {
      xml += `<note>${idx > 0 ? '<chord/>' : ''}${renderPitchXml(n.pitch)}<duration>${snappedDur}</duration><voice>${voice}</voice><type>${type}</type>${dot ? '<dot/>' : ''}<staff>${staff}</staff></note>`;
    });

    cursorDiv = start + snappedDur;
  }

  if (cursorDiv < measureLengthDiv) {
    for (const restDur of decomposeDuration(measureLengthDiv - cursorDiv)) {
      const { type, dot } = durationToMusicXmlType(restDur);
      xml += `<note><rest/><duration>${restDur}</duration><voice>${voice}</voice><type>${type}</type>${dot ? '<dot/>' : ''}<staff>${staff}</staff></note>`;
    }
  }

  return xml;
}

/**
 * Converts a Standard MIDI File buffer into a Grand Staff MusicXML 3.1 document
 * ready for OpenSheetMusicDisplay, plus an ordered list of target pitches.
 */
export function convertMidiToMusicXml(
  buffer: ArrayBuffer | Uint8Array,
  overrideTitle?: string
): MidiConversionResult {
  const parsed = parseMidiFile(buffer);
  const title = overrideTitle || parsed.title;
  const divisions = 4; // 16th-note grid
  const ticksPerDiv = parsed.ticksPerQuarter / divisions;
  const measureLengthDiv = Math.max(
    4,
    Math.round((parsed.timeSignature.numerator * 4 * divisions) / parsed.timeSignature.denominator)
  );

  const quantized: QuantizedNote[] = parsed.notes.map((n) => ({
    pitch: n.pitch,
    startDiv: Math.round(n.startTick / ticksPerDiv),
    durDiv: Math.max(1, Math.round(n.durationTicks / ticksPerDiv)),
    staff: n.pitch >= 60 ? 1 : 2,
  }));

  const maxDiv = quantized.reduce((max, n) => Math.max(max, n.startDiv + n.durDiv), measureLengthDiv);
  const totalMeasures = Math.max(1, Math.ceil(maxDiv / measureLengthDiv));

  // Build ordered target chords & primary pitches by startDiv
  const stepMap = new Map<number, number[]>();
  for (const n of quantized) {
    const arr = stepMap.get(n.startDiv) ?? [];
    if (!arr.includes(n.pitch)) arr.push(n.pitch);
    stepMap.set(n.startDiv, arr);
  }
  const sortedKeys = Array.from(stepMap.keys()).sort((a, b) => a - b);
  const targetChords = sortedKeys.map((k) => stepMap.get(k)!.slice().sort((a, b) => a - b));
  const targetPitches = targetChords.map((ch) => Math.max(...ch));

  let measuresXml = '';
  for (let m = 0; m < totalMeasures; m++) {
    const mStart = m * measureLengthDiv;
    const mEnd = mStart + measureLengthDiv;
    const staff1Notes = quantized.filter((n) => n.staff === 1 && n.startDiv >= mStart && n.startDiv < mEnd);
    const staff2Notes = quantized.filter((n) => n.staff === 2 && n.startDiv >= mStart && n.startDiv < mEnd);

    measuresXml += `<measure number="${m + 1}">`;
    if (m === 0) {
      measuresXml += `<attributes>
        <divisions>${divisions}</divisions>
        <key><fifths>0</fifths></key>
        <time><beats>${parsed.timeSignature.numerator}</beats><beat-type>${parsed.timeSignature.denominator}</beat-type></time>
        <staves>2</staves>
        <clef number="1"><sign>G</sign><line>2</line></clef>
        <clef number="2"><sign>F</sign><line>4</line></clef>
      </attributes>
      <direction placement="above"><direction-type><metronome><beat-unit>quarter</beat-unit><per-minute>${parsed.tempoBpm}</per-minute></metronome></direction-type><sound tempo="${parsed.tempoBpm}"/></direction>`;
    }

    measuresXml += renderMeasureStaff(staff1Notes, mStart, measureLengthDiv, 1, 1);
    measuresXml += `<backup><duration>${measureLengthDiv}</duration></backup>`;
    measuresXml += renderMeasureStaff(staff2Notes, mStart, measureLengthDiv, 2, 2);
    measuresXml += `</measure>`;
  }

  const musicXml = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE score-partwise PUBLIC "-//Recordare//DTD MusicXML 3.1 Partwise//EN" "http://www.musicxml.org/dtds/partwise.dtd">
<score-partwise version="3.1">
  <work><work-title>${escapeXml(title)}</work-title></work>
  <part-list>
    <score-part id="P1"><part-name>Piano</part-name></score-part>
  </part-list>
  <part id="P1">
    ${measuresXml}
  </part>
</score-partwise>`;

  const secPerTick = 60 / (parsed.tempoBpm * parsed.ticksPerQuarter);
  const demoEvents: DemoNoteEvent[] = parsed.notes.map((n) => ({
    pitch: n.pitch,
    startSec: n.startTick * secPerTick,
    durationSec: Math.max(0.08, n.durationTicks * secPerTick),
    velocity: n.velocity,
  }));

  return {
    musicXml,
    title,
    tempoBpm: parsed.tempoBpm,
    timeSignature: parsed.timeSignature,
    targetPitches,
    targetChords,
    demoEvents,
    noteCount: targetPitches.length,
  };
}

/**
 * Generates a valid Format 0 Standard MIDI File (.mid) in memory for testing or demo import
 * (plays a simple C Major arpeggio + cadence).
 */
export function createSampleMidiBytes(): Uint8Array {
  // Notes: C4(60), E4(64), G4(67), C5(72), G4(67), E4(64), C4(60)
  const pitches = [60, 64, 67, 72, 67, 64, 60];
  const trackEvents: number[] = [];

  const pushVarLen = (val: number) => {
    const bytes = [val & 0x7f];
    let v = val >> 7;
    while (v > 0) {
      bytes.unshift((v & 0x7f) | 0x80);
      v >>= 7;
    }
    trackEvents.push(...bytes);
  };

  pitches.forEach((pitch) => {
    pushVarLen(0); // delta 0
    trackEvents.push(0x90, pitch, 96); // Note On
    pushVarLen(480); // delta 480 (1 quarter note)
    trackEvents.push(0x80, pitch, 0); // Note Off
  });

  // End of track meta event
  trackEvents.push(0x00, 0xff, 0x2f, 0x00);

  const header = [
    0x4d, 0x54, 0x68, 0x64, // MThd
    0x00, 0x00, 0x00, 0x06, // length 6
    0x00, 0x00, // format 0
    0x00, 0x01, // 1 track
    0x01, 0xe0, // 480 ticks per quarter
  ];

  const len = trackEvents.length;
  const trackHeader = [
    0x4d, 0x54, 0x72, 0x6b, // MTrk
    (len >> 24) & 0xff,
    (len >> 16) & 0xff,
    (len >> 8) & 0xff,
    len & 0xff,
  ];

  return new Uint8Array([...header, ...trackHeader, ...trackEvents]);
}
