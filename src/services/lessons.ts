import type { DemoNoteEvent } from './audioService';

export interface LessonStep {
  /** Primary pitch (first note) for backward compatibility */
  pitch: number;
  /** All simultaneous pitches for this step (single note or chord) */
  pitches: number[];
  /** Duration in quarter-note beats (default 1) */
  durationBeats?: number;
  finger: 1 | 2 | 3 | 4 | 5;
  /** Optional per-note finger numbers matching `pitches` */
  fingers?: Array<1 | 2 | 3 | 4 | 5>;
  hand: 'Right' | 'Left' | 'Both';
  chordName?: string;
  hint: string;
}

export function lessonToDemoEvents(lesson: Lesson): DemoNoteEvent[] {
  const secPerBeat = 60 / (lesson.bpm || 90);
  const events: DemoNoteEvent[] = [];
  let currentBeat = 0;

  for (const step of lesson.steps) {
    const beats = step.durationBeats ?? 1;
    const durSec = Math.max(0.15, beats * secPerBeat * 0.94);
    for (const pitch of step.pitches) {
      events.push({
        pitch,
        startSec: currentBeat * secPerBeat,
        durationSec: durSec,
        velocity: 95,
      });
    }
    currentBeat += beats;
  }

  return events;
}

export interface Lesson {
  id: string;
  title: string;
  subtitle: string;
  difficulty: 'Beginner' | 'Intermediate';
  bpm: number;
  description: string;
  steps: LessonStep[];
  /** Inline MusicXML or URL to a MusicXML file */
  musicXml?: string;
  xmlUrl?: string;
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

function pitchXml(pitch: number): string {
  const pc = ((pitch % 12) + 12) % 12;
  const octave = Math.floor(pitch / 12) - 1;
  const { step, alter } = STEP_MAP[pc];
  return `<pitch><step>${step}</step>${alter !== 0 ? `<alter>${alter}</alter>` : ''}<octave>${octave}</octave></pitch>`;
}

function renderStepNotes(pitches: number[], staff?: 1 | 2, voice = 1): string {
  if (pitches.length === 0) {
    return `<note><rest/><duration>1</duration><voice>${voice}</voice><type>quarter</type>${staff ? `<staff>${staff}</staff>` : ''}</note>`;
  }
  return pitches
    .map(
      (p, idx) =>
        `<note>${idx > 0 ? '<chord/>' : ''}${pitchXml(p)}<duration>1</duration><voice>${voice}</voice><type>quarter</type>${staff ? `<staff>${staff}</staff>` : ''}</note>`
    )
    .join('');
}

function buildLessonXml(
  title: string,
  steps: Array<number[]>,
  bpm: number,
  clefMode: 'treble' | 'bass' | 'grand' = 'treble'
): string {
  const divisions = 1;
  const measures: string[] = [];

  for (let i = 0; i < steps.length; i += 4) {
    const slice = steps.slice(i, i + 4);
    const padCount = 4 - slice.length;

    let attrs = '';
    if (i === 0) {
      if (clefMode === 'grand') {
        attrs = `<attributes><divisions>${divisions}</divisions><key><fifths>0</fifths></key><time><beats>4</beats><beat-type>4</beat-type></time><staves>2</staves><clef number="1"><sign>G</sign><line>2</line></clef><clef number="2"><sign>F</sign><line>4</line></clef></attributes><direction placement="above"><direction-type><metronome><beat-unit>quarter</beat-unit><per-minute>${bpm}</per-minute></metronome></direction-type></direction>`;
      } else {
        const sign = clefMode === 'bass' ? 'F' : 'G';
        const line = clefMode === 'bass' ? '4' : '2';
        attrs = `<attributes><divisions>${divisions}</divisions><key><fifths>0</fifths></key><time><beats>4</beats><beat-type>4</beat-type></time><clef><sign>${sign}</sign><line>${line}</line></clef></attributes><direction placement="above"><direction-type><metronome><beat-unit>quarter</beat-unit><per-minute>${bpm}</per-minute></metronome></direction-type></direction>`;
      }
    }

    if (clefMode === 'grand') {
      const trebleXml = slice.map((ch) => renderStepNotes(ch.filter((p) => p >= 60), 1, 1)).join('');
      const bassXml = slice.map((ch) => renderStepNotes(ch.filter((p) => p < 60), 2, 2)).join('');
      const padT = Array.from({ length: padCount }).map(() => renderStepNotes([], 1, 1)).join('');
      const padB = Array.from({ length: padCount }).map(() => renderStepNotes([], 2, 2)).join('');
      measures.push(
        `<measure number="${i / 4 + 1}">${attrs}${trebleXml}${padT}<backup><duration>4</duration></backup>${bassXml}${padB}</measure>`
      );
    } else {
      const notesXml = slice.map((ch) => renderStepNotes(ch)).join('');
      const padXml = Array.from({ length: padCount }).map(() => renderStepNotes([])).join('');
      measures.push(`<measure number="${i / 4 + 1}">${attrs}${notesXml}${padXml}</measure>`);
    }
  }

  return `<?xml version="1.0" encoding="UTF-8"?>
<score-partwise version="3.1">
  <work><work-title>${title}</work-title></work>
  <part-list><score-part id="P1"><part-name>Piano</part-name></score-part></part-list>
  <part id="P1">${measures.join('')}</part>
</score-partwise>`;
}

function singleStep(
  pitch: number,
  finger: 1 | 2 | 3 | 4 | 5,
  hand: 'Right' | 'Left',
  hint: string
): LessonStep {
  return { pitch, pitches: [pitch], finger, fingers: [finger], hand, hint };
}

function chordStep(
  pitches: number[],
  fingers: Array<1 | 2 | 3 | 4 | 5>,
  hand: 'Right' | 'Left' | 'Both',
  chordName: string,
  hint: string,
  durationBeats = 2
): LessonStep {
  return {
    pitch: pitches[0],
    pitches,
    durationBeats,
    finger: fingers[0],
    fingers,
    hand,
    chordName,
    hint,
  };
}

export const BEGINNER_LESSONS: Lesson[] = [
  {
    id: 'middle-c-position',
    title: 'Lesson 1: Middle C Position',
    subtitle: '5-Finger Right Hand Warmup',
    difficulty: 'Beginner',
    bpm: 80,
    description: 'Place your right thumb (1) on Middle C (C4) and one finger on each consecutive white key up to G4.',
    steps: [
      singleStep(60, 1, 'Right', 'Press Middle C (C4) with your Right Thumb (1).'),
      singleStep(62, 2, 'Right', 'Step up to D4 with your Index finger (2).'),
      singleStep(64, 3, 'Right', 'Press E4 with your Middle finger (3).'),
      singleStep(65, 4, 'Right', 'Press F4 with your Ring finger (4).'),
      singleStep(67, 5, 'Right', 'Reach G4 with your Pinky (5).'),
      singleStep(65, 4, 'Right', 'Step back down to F4 with Ring finger (4).'),
      singleStep(64, 3, 'Right', 'Press E4 with Middle finger (3).'),
      singleStep(60, 1, 'Right', 'Finish home on Middle C (C4) with Thumb (1)!'),
    ],
    musicXml: buildLessonXml(
      'Lesson 1: Middle C Position',
      [[60], [62], [64], [65], [67], [65], [64], [60]],
      80,
      'treble'
    ),
  },
  {
    id: 'ode-to-joy',
    title: 'Lesson 2: Ode to Joy',
    subtitle: 'Beethoven — Symphony No. 9',
    difficulty: 'Beginner',
    bpm: 96,
    description: 'Play Beethoven’s famous melody using the exact same 5-finger C position (C4–G4).',
    steps: [
      singleStep(64, 3, 'Right', 'Start on E4 with Middle finger (3).'),
      singleStep(64, 3, 'Right', 'Repeat E4 with Middle finger (3).'),
      singleStep(65, 4, 'Right', 'Step up to F4 with Ring finger (4).'),
      singleStep(67, 5, 'Right', 'Step up to G4 with Pinky (5).'),
      singleStep(67, 5, 'Right', 'Repeat G4 with Pinky (5).'),
      singleStep(65, 4, 'Right', 'Step down to F4 with Ring finger (4).'),
      singleStep(64, 3, 'Right', 'Step down to E4 with Middle finger (3).'),
      singleStep(62, 2, 'Right', 'Step down to D4 with Index finger (2).'),
      singleStep(60, 1, 'Right', 'Land on Middle C (C4) with Thumb (1).'),
      singleStep(60, 1, 'Right', 'Repeat C4 with Thumb (1).'),
      singleStep(62, 2, 'Right', 'Step up to D4 with Index finger (2).'),
      singleStep(64, 3, 'Right', 'Step up to E4 with Middle finger (3).'),
      singleStep(64, 3, 'Right', 'Press E4 with Middle finger (3).'),
      singleStep(62, 2, 'Right', 'Step down to D4 with Index finger (2).'),
      singleStep(62, 2, 'Right', 'Hold D4 to end the phrase!'),
    ],
    musicXml: buildLessonXml(
      'Lesson 2: Ode to Joy',
      [[64], [64], [65], [67], [67], [65], [64], [62], [60], [60], [62], [64], [64], [62], [62]],
      96,
      'treble'
    ),
  },
  {
    id: 'c-major-scale',
    title: 'Lesson 3: C Major Scale',
    subtitle: 'Thumb-Under Technique',
    difficulty: 'Beginner',
    bpm: 84,
    description: 'Learn the essential thumb-under crossover (1-2-3, thumb under to 1-2-3-4-5) to play a full octave.',
    steps: [
      singleStep(60, 1, 'Right', 'C4 — Thumb (1).'),
      singleStep(62, 2, 'Right', 'D4 — Index (2).'),
      singleStep(64, 3, 'Right', 'E4 — Middle (3). Prepare thumb tuck!'),
      singleStep(65, 1, 'Right', 'F4 — Tuck Thumb (1) underneath to F4!'),
      singleStep(67, 2, 'Right', 'G4 — Index (2).'),
      singleStep(69, 3, 'Right', 'A4 — Middle (3).'),
      singleStep(71, 4, 'Right', 'B4 — Ring (4).'),
      singleStep(72, 5, 'Right', 'C5 — Pinky (5)! Octave complete.'),
    ],
    musicXml: buildLessonXml(
      'Lesson 3: C Major Scale',
      [[60], [62], [64], [65], [67], [69], [71], [72]],
      84,
      'treble'
    ),
  },
  {
    id: 'left-hand-bass',
    title: 'Lesson 4: Left Hand Bass Basics',
    subtitle: 'Bass Clef 5-Finger C3 Position',
    difficulty: 'Beginner',
    bpm: 76,
    description: 'Build left-hand independence! Place your Left Pinky (5) on C3 and Thumb (1) on G3.',
    steps: [
      singleStep(48, 5, 'Left', 'Press C3 with your Left Pinky (5).'),
      singleStep(50, 4, 'Left', 'Step up to D3 with Left Ring finger (4).'),
      singleStep(52, 3, 'Left', 'Press E3 with Left Middle finger (3).'),
      singleStep(53, 2, 'Left', 'Press F3 with Left Index finger (2).'),
      singleStep(55, 1, 'Left', 'Land on G3 with Left Thumb (1).'),
      singleStep(53, 2, 'Left', 'Step down to F3 with Left Index finger (2).'),
      singleStep(52, 3, 'Left', 'Press E3 with Left Middle finger (3).'),
      singleStep(48, 5, 'Left', 'Finish on C3 with Left Pinky (5)!'),
    ],
    musicXml: buildLessonXml(
      'Lesson 4: Left Hand Bass Basics',
      [[48], [50], [52], [53], [55], [53], [52], [48]],
      76,
      'bass'
    ),
  },
  {
    id: 'left-hand-arpeggios',
    title: 'Lesson 5: Left Hand Broken Chords',
    subtitle: 'C – F – G – C Accompaniment',
    difficulty: 'Beginner',
    bpm: 84,
    description: 'Practice classic left-hand broken triad patterns (5-3-1) across C, F, and G.',
    steps: [
      singleStep(48, 5, 'Left', 'C Major root: C3 with Pinky (5).'),
      singleStep(52, 3, 'Left', 'C Major 3rd: E3 with Middle (3).'),
      singleStep(55, 1, 'Left', 'C Major 5th: G3 with Thumb (1).'),
      singleStep(53, 5, 'Left', 'Shift up to F3 with Pinky (5).'),
      singleStep(57, 3, 'Left', 'F Major 3rd: A3 with Middle (3).'),
      singleStep(60, 1, 'Left', 'F Major 5th: C4 with Thumb (1).'),
      singleStep(55, 5, 'Left', 'G Major root: G3 with Pinky (5).'),
      singleStep(48, 5, 'Left', 'Resolve home to C3 with Pinky (5)!'),
    ],
    musicXml: buildLessonXml(
      'Lesson 5: Left Hand Broken Chords',
      [[48], [52], [55], [53], [57], [60], [55], [48]],
      84,
      'bass'
    ),
  },
  {
    id: 'essential-triads',
    title: 'Lesson 6: Essential Piano Chords',
    subtitle: 'Right Hand C, F, G & C Triads',
    difficulty: 'Beginner',
    bpm: 72,
    description: 'Play full 3-note block chords simultaneously using fingers 1-3-5.',
    steps: [
      chordStep([60, 64, 67], [1, 3, 5], 'Right', 'C Major', 'Hold C Major (C4 + E4 + G4) with fingers 1-3-5.'),
      chordStep([65, 69, 72], [1, 3, 5], 'Right', 'F Major', 'Shift up to F Major (F4 + A4 + C5) with 1-3-5.'),
      chordStep([67, 71, 74], [1, 3, 5], 'Right', 'G Major', 'Shift up to G Major (G4 + B4 + D5) with 1-3-5.'),
      chordStep([60, 64, 67], [1, 3, 5], 'Right', 'C Major', 'Return home to C Major (C4 + E4 + G4)!'),
    ],
    musicXml: buildLessonXml(
      'Lesson 6: Essential Piano Chords',
      [
        [60, 64, 67],
        [65, 69, 72],
        [67, 71, 74],
        [60, 64, 67],
      ],
      72,
      'treble'
    ),
  },
  {
    id: 'two-hand-pop-chords',
    title: 'Lesson 7: Two-Hand Pop Chords',
    subtitle: 'Grand Staff: C – G – Am – F',
    difficulty: 'Intermediate',
    bpm: 68,
    description: 'Combine a Left Hand bass root with Right Hand triads across the famous I–V–vi–IV progression.',
    steps: [
      chordStep([48, 60, 64, 67], [5, 1, 3, 5], 'Both', 'C / C', 'LH C3 + RH C Major (C4-E4-G4).'),
      chordStep([43, 62, 67, 71], [5, 1, 3, 5], 'Both', 'G / G', 'LH G2 + RH G Major (D4-G4-B4).'),
      chordStep([45, 60, 64, 69], [5, 1, 3, 5], 'Both', 'Am / A', 'LH A2 + RH A Minor (C4-E4-A4).'),
      chordStep([41, 60, 65, 69], [5, 1, 3, 5], 'Both', 'F / F', 'LH F2 + RH F Major (C4-F4-A4).'),
    ],
    musicXml: buildLessonXml(
      'Lesson 7: Two-Hand Pop Chords',
      [
        [48, 60, 64, 67],
        [43, 62, 67, 71],
        [45, 60, 64, 69],
        [41, 60, 65, 69],
      ],
      68,
      'grand'
    ),
  },
  {
    id: 'clementi-op36',
    title: 'Clementi Sonatina Op. 36 No. 1',
    subtitle: 'Classical Repertoire',
    difficulty: 'Intermediate',
    bpm: 112,
    description: 'Classic beginner-intermediate sonatina opening phrase.',
    steps: [
      singleStep(60, 1, 'Right', 'C4 — Thumb (1).'),
      singleStep(64, 3, 'Right', 'E4 — Middle (3).'),
      singleStep(60, 1, 'Right', 'C4 — Thumb (1).'),
      singleStep(67, 5, 'Right', 'G4 — Pinky (5).'),
      singleStep(60, 1, 'Right', 'C4 — Thumb (1).'),
      singleStep(72, 5, 'Right', 'C5 — Stretch Pinky (5).'),
      singleStep(67, 3, 'Right', 'G4 — Middle (3).'),
      singleStep(64, 2, 'Right', 'E4 — Index (2).'),
      singleStep(60, 1, 'Right', 'C4 — Thumb (1).'),
      singleStep(64, 3, 'Right', 'E4 — Middle (3).'),
      singleStep(60, 1, 'Right', 'C4 — Thumb (1).'),
      singleStep(67, 5, 'Right', 'G4 — Pinky (5).'),
    ],
    xmlUrl: 'OpenSheetMusic/MuzioClementi_SonatinaOp36No1_Part1.xml',
  },
];
