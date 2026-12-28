<script lang="ts">
  import { onMount, onDestroy } from 'svelte';
  import type { Results } from '@mediapipe/hands';
  import confetti from 'canvas-confetti';
  import {
    Piano,
    Play,
    Pause,
    RotateCcw,
    Camera,
    Keyboard,
    Eye,
    EyeOff,
    FileMusic,
    Volume2,
    VolumeX,
    Headphones,
    X,
    Sparkles,
    Move,
    Trophy,
    ArrowRight,
  } from 'lucide-svelte';

  import CameraView from './components/CameraView.svelte';
  import NotationView from './components/NotationView.svelte';
  import KeyboardOverlay from './components/KeyboardOverlay.svelte';
  import CalibrationWizard from './components/CalibrationWizard.svelte';
  import CalibrationAdjuster from './components/CalibrationAdjuster.svelte';
  import RectifiedPreview from './components/RectifiedPreview.svelte';
  import MidiSelector from './components/MidiSelector.svelte';
  import MidiImporterDialog from './components/MidiImporterDialog.svelte';

  import type { Calibration, FineTune, KeyboardConfig } from './types';
  import { BEGINNER_LESSONS, lessonToDemoEvents, type Lesson } from './services/lessons';
  import type { MidiConversionResult } from './services/midiToMusicXml';
  import { midiService } from './services/midiService';
  import { audioService } from './services/audioService';
  import { loadArSettings, saveArSettings } from './services/arSettingsStorage';
  import { mapCameraToKeyboard } from './services/vision/alignmentService';
  import { getPitchFromPoint, isBlackKey, midiToNoteName } from './services/vision/midi';
  import { KeystrokeDetector } from './services/vision/gesture';

  // QWERTY keyboard mapping for immediate practice without hardware MIDI
  const QWERTY_TO_MIDI: Record<string, number> = {
    a: 60, // C4
    w: 61, // C#4
    s: 62, // D4
    e: 63, // D#4
    d: 64, // E4
    f: 65, // F4
    t: 66, // F#4
    g: 67, // G4
    y: 68, // G#4
    h: 69, // A4
    u: 70, // A#4
    j: 71, // B4
    k: 72, // C5
  };

  const FINGER_NAMES: Record<number, string> = {
    1: 'Thumb (1)',
    2: 'Index (2)',
    3: 'Middle (3)',
    4: 'Ring (4)',
    5: 'Pinky (5)',
  };

  // App mode & lesson state
  let mode = $state<'learn' | 'ar-calibrate'>('learn');
  let lessons = $state<Lesson[]>(BEGINNER_LESSONS);
  let selectedLessonId = $state<string>(BEGINNER_LESSONS[0].id);
  let importedScore = $state<MidiConversionResult | null>(null);

  let currentNoteIndex = $state(0);
  let isPlaying = $state(true);
  let lessonCompleted = $state(false);
  let hits = $state(0);
  let misses = $state(0);
  let feedbackText = $state('Play the highlighted red key to begin!');

  // Audio & UI toggles
  let isMuted = $state(false);
  let audioRunning = $state(false);
  let showKeyboardOverlay = $state(true);
  let editOverlayLayout = $state(false);
  let showMidiDialog = $state(false);
  let showMidiImporter = $state(false);
  let arCameraEnabled = $state(false);

  // Hardware & Vision state (hydrated from localStorage)
  const initialAr = loadArSettings();
  let selectedMidiId = $state(initialAr.selectedMidiId);
  let keyboardConfig = $state<KeyboardConfig>(initialAr.keyboardConfig);
  let calibration = $state<Calibration | null>(initialAr.calibration);
  let calibrationStep = $state<'wizard' | 'verify' | 'complete'>(
    initialAr.calibration ? 'complete' : 'wizard'
  );
  let fineTune = $state<FineTune>(initialAr.fineTune);
  let lensK1 = $state(initialAr.lensK1);
  let mirrorCamera = $state(initialAr.mirrorCamera);
  let overlayTransform = $state(initialAr.overlayTransform);
  let handResults = $state<Results | null>(null);
  let activeNotes = $state<number[]>([]);
  let activeVelocities = $state<Record<number, number>>({});
  let hoveredNotes = $state<number[]>([]);
  let isFingerOver = $state(false);

  let midiDialogEl: HTMLDialogElement | undefined = $state();
  let cameraVideoEl = $state<HTMLVideoElement | null>(null);
  let cancelDemo: (() => void) | null = null;
  let isListeningDemo = $state(false);
  const keystrokeDetector = new KeystrokeDetector();

  let currentLesson = $derived(
    lessons.find((l) => l.id === selectedLessonId) ?? lessons[0]
  );

  let nextLesson = $derived.by(() => {
    if (importedScore) return lessons[0];
    const idx = lessons.findIndex((l) => l.id === selectedLessonId);
    return lessons[(idx + 1) % lessons.length];
  });

  let targetPitches = $derived(
    importedScore
      ? importedScore.targetPitches
      : currentLesson.steps.map((s) => s.pitch)
  );

  let totalSteps = $derived(Math.max(1, targetPitches.length));
  let currentStepMeta = $derived(
    !importedScore ? currentLesson.steps[currentNoteIndex] ?? null : null
  );
  let targetNotes = $derived.by((): number[] => {
    if (lessonCompleted) return [];
    if (importedScore) {
      return importedScore.targetChords?.[currentNoteIndex] ?? [];
    }
    if (currentStepMeta) return currentStepMeta.pitches;
    const single = targetPitches[currentNoteIndex];
    return single !== undefined ? [single] : [];
  });
  let targetNote = $derived(targetNotes[0] ?? null);
  let targetFingers = $derived(currentStepMeta?.fingers ?? []);

  let accuracyPercent = $derived(
    hits + misses === 0 ? 100 : Math.round((hits / (hits + misses)) * 100)
  );

  $effect(() => {
    if (!midiDialogEl) return;
    if (showMidiDialog && !midiDialogEl.open) {
      midiDialogEl.showModal();
    } else if (!showMidiDialog && midiDialogEl.open) {
      midiDialogEl.close();
    }
  });

  function resetLessonProgress() {
    cancelDemo?.();
    cancelDemo = null;
    isListeningDemo = false;
    activeNotes = [];
    currentNoteIndex = 0;
    lessonCompleted = false;
    hits = 0;
    misses = 0;
    isPlaying = true;
    feedbackText = 'Play the highlighted red key to begin!';
  }

  function handleSelectLesson(id: string) {
    importedScore = null;
    selectedLessonId = id;
    resetLessonProgress();
  }

  function handleMidiImport(result: MidiConversionResult) {
    importedScore = result;
    resetLessonProgress();
    feedbackText = `Loaded "${result.title}" (${result.noteCount} steps). Play the first note!`;
  }

  function handleNoteInput(pitch: number, velocity = 100) {
    const nextActive = activeNotes.includes(pitch) ? activeNotes : [...activeNotes, pitch];
    activeNotes = nextActive;
    activeVelocities = { ...activeVelocities, [pitch]: velocity };
    audioService.noteOn(pitch, velocity);

    if (!isPlaying || lessonCompleted || targetNotes.length === 0) return;

    const isChordComplete =
      targetNotes.length === 1
        ? pitch === targetNotes[0]
        : targetNotes.every((p) => nextActive.includes(p));

    if (isChordComplete) {
      hits += 1;
      if (currentNoteIndex + 1 >= totalSteps) {
        lessonCompleted = true;
        currentNoteIndex = totalSteps;
        feedbackText = `Lesson complete! Accuracy: ${Math.round((hits / (hits + misses)) * 100)}%`;
        confetti({
          particleCount: 90,
          spread: 70,
          origin: { y: 0.65 },
          colors: ['#10b981', '#34d399', '#141414'],
        });
      } else {
        currentNoteIndex += 1;
        const nextStep = !importedScore ? currentLesson.steps[currentNoteIndex] : null;
        if (nextStep?.chordName) {
          feedbackText = `Nice! Next: ${nextStep.chordName}`;
        } else {
          const nextPitch = targetPitches[currentNoteIndex];
          feedbackText = `Nice! Next: ${midiToNoteName(nextPitch)}`;
        }
      }
    } else if (targetNotes.length > 1 && targetNotes.includes(pitch)) {
      const remaining = targetNotes
        .filter((p) => !nextActive.includes(p))
        .map((p) => midiToNoteName(p))
        .join(', ');
      feedbackText = `Holding ${midiToNoteName(pitch)} — add ${remaining}`;
    } else {
      misses += 1;
      const expected = targetNotes.map((p) => midiToNoteName(p)).join(' + ');
      feedbackText = `Played ${midiToNoteName(pitch)} — try ${expected}`;
    }
  }

  function handleNoteRelease(pitch: number) {
    activeNotes = activeNotes.filter((p) => p !== pitch);
    audioService.noteOff(pitch);
  }

  async function handleListenDemo() {
    if (isListeningDemo) {
      cancelDemo?.();
      cancelDemo = null;
      isListeningDemo = false;
      activeNotes = [];
      feedbackText = 'Demo stopped.';
      return;
    }

    cancelDemo?.();
    const events = importedScore
      ? importedScore.demoEvents
      : lessonToDemoEvents(currentLesson);

    isListeningDemo = true;
    activeNotes = [];
    feedbackText = 'Listening to demo (sustaining notes as written)...';

    cancelDemo = await audioService.playDemoEvents(
      events,
      (ev) => {
        if (!activeNotes.includes(ev.pitch)) {
          activeNotes = [...activeNotes, ev.pitch];
        }
        activeVelocities = { ...activeVelocities, [ev.pitch]: ev.velocity ?? 95 };
      },
      (ev) => {
        activeNotes = activeNotes.filter((p) => p !== ev.pitch);
      },
      () => {
        isListeningDemo = false;
        activeNotes = [];
        feedbackText = 'Your turn! Play the highlighted keys.';
      }
    );
  }

  function handleHandUpdate(results: Results) {
    handResults = results;
    if (!calibration) {
      isFingerOver = false;
      return;
    }

    const newActive: number[] = [];
    const newHovered: number[] = [];
    let fingerOverTarget = false;
    const useVisionKeypress = !selectedMidiId;

    const fingerTips = [4, 8, 12, 16, 20];
    if (results.multiHandLandmarks) {
      results.multiHandLandmarks.forEach((landmarks, handIdx) => {
        for (const tipIdx of fingerTips) {
          const tip = landmarks[tipIdx];
          const mapped = mapCameraToKeyboard({ x: tip.x, y: tip.y }, calibration, fineTune, lensK1);
          if (mapped.x >= -0.02 && mapped.x <= 1.02 && mapped.y >= -0.1 && mapped.y <= 1.15) {
            const pitch = getPitchFromPoint(mapped.x, mapped.y, keyboardConfig);
            if (pitch !== null) {
              newHovered.push(pitch);
              if (targetNotes.includes(pitch)) {
                fingerOverTarget = true;
              }
              if (useVisionKeypress) {
                const fingerId = `${handIdx}:${tipIdx}`;
                const stroke = keystrokeDetector.updateFinger(
                  fingerId,
                  { x: mapped.x, y: mapped.y, z: tip.z },
                  pitch,
                  isBlackKey(pitch)
                );
                if (stroke.active) {
                  newActive.push(pitch);
                  activeVelocities = { ...activeVelocities, [pitch]: stroke.velocity };
                }
                if (stroke.justPressed) {
                  handleNoteInput(pitch, stroke.velocity);
                }
              }
            }
          }
        }
      });
    }

    hoveredNotes = newHovered;
    isFingerOver = fingerOverTarget;
    if (useVisionKeypress) {
      const nextActive = Array.from(new Set(newActive));
      for (const prevPitch of activeNotes) {
        if (!nextActive.includes(prevPitch)) {
          audioService.noteOff(prevPitch);
        }
      }
      activeNotes = nextActive;
    }
  }

  function handleKeyDown(e: KeyboardEvent) {
    if (e.repeat) return;
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return;
    const pitch = QWERTY_TO_MIDI[e.key.toLowerCase()];
    if (pitch !== undefined) {
      handleNoteInput(pitch);
    }
  }

  function handleKeyUp(e: KeyboardEvent) {
    const pitch = QWERTY_TO_MIDI[e.key.toLowerCase()];
    if (pitch !== undefined) {
      handleNoteRelease(pitch);
    }
  }

  onMount(() => {
    audioService.initGestureUnlock();
    const unsubAudio = audioService.onRunningChange((running) => {
      audioRunning = running;
    });
    midiService.setCallbacks(
      (pitch, velocity) => handleNoteInput(pitch, velocity),
      (pitch) => handleNoteRelease(pitch)
    );
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    return () => unsubAudio();
  });

  // Ensure Learning Mode always owns MIDI callbacks (CalibrationWizard overrides them during step 2)
  $effect(() => {
    if (mode === 'learn') {
      midiService.setCallbacks(
        (pitch, velocity) => handleNoteInput(pitch, velocity),
        (pitch) => handleNoteRelease(pitch)
      );
    }
  });

  // Persist AR Hands & keyboard configuration to localStorage
  $effect(() => {
    saveArSettings({
      calibration,
      fineTune,
      lensK1,
      mirrorCamera,
      keyboardConfig,
      overlayTransform,
      selectedMidiId,
    });
  });

  onDestroy(() => {
    cancelDemo?.();
    window.removeEventListener('keydown', handleKeyDown);
    window.removeEventListener('keyup', handleKeyUp);
  });
</script>

<div class="h-screen overflow-hidden bg-[#E4E3E0] text-[#141414] font-sans flex flex-col">
  <!-- Header -->
  <header class="border-b-2 border-[#141414] px-4 py-3 flex flex-wrap gap-3 justify-between items-center shrink-0 bg-[#E4E3E0]">
    <div class="flex items-center gap-3">
      <Piano class="w-7 h-7" aria-hidden="true" />
      <div>
        <h1 class="text-xl font-bold tracking-tighter uppercase italic font-serif leading-none">
          GlassPiano
        </h1>
        <span class="sr-only">GlassPiano (Svelte)</span>
      </div>
    </div>

    <div class="flex flex-wrap items-center gap-2">
      <!-- Lesson Picker -->
      <label class="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider">
        <span class="hidden sm:inline opacity-60">Lesson:</span>
        <select
          aria-label="Select lesson"
          value={importedScore ? 'imported' : selectedLessonId}
          onchange={(e) => {
            const val = (e.target as HTMLSelectElement).value;
            if (val !== 'imported') handleSelectLesson(val);
          }}
          class="border-2 border-[#141414] bg-white px-2.5 py-1.5 font-mono text-xs cursor-pointer"
        >
          {#each lessons as lesson (lesson.id)}
            <option value={lesson.id}>{lesson.title}</option>
          {/each}
          {#if importedScore}
            <option value="imported">MIDI: {importedScore.title}</option>
          {/if}
        </select>
      </label>

      <button
        type="button"
        onclick={() => (showMidiImporter = true)}
        class="flex items-center gap-1.5 px-3 py-1.5 border-2 border-[#141414] bg-white hover:bg-[#141414] hover:text-[#E4E3E0] transition-colors text-xs font-bold uppercase tracking-wider"
      >
        <FileMusic class="w-4 h-4" />
        <span class="hidden md:inline">MIDI to Sheet</span>
      </button>

      <button
        type="button"
        onclick={() => {
          arCameraEnabled = !arCameraEnabled;
          if (arCameraEnabled && !calibration) {
            mode = 'ar-calibrate';
            calibrationStep = 'wizard';
          } else if (!arCameraEnabled) {
            mode = 'learn';
          }
        }}
        aria-pressed={arCameraEnabled}
        class="flex items-center gap-1.5 px-3 py-1.5 border-2 border-[#141414] transition-colors text-xs font-bold uppercase tracking-wider {arCameraEnabled
          ? 'bg-[#141414] text-[#E4E3E0]'
          : 'bg-white hover:bg-[#141414] hover:text-[#E4E3E0]'}"
      >
        <Camera class="w-4 h-4" />
        <span class="hidden md:inline">AR Hands</span>
      </button>

      {#if arCameraEnabled && mode === 'learn'}
        <button
          type="button"
          onclick={() => {
            mode = 'ar-calibrate';
            calibrationStep = calibration ? 'verify' : 'wizard';
          }}
          class="px-2.5 py-1.5 border-2 border-[#141414] bg-white hover:bg-[#141414] hover:text-[#E4E3E0] transition-colors text-xs font-bold uppercase tracking-wider"
        >
          Recalibrate
        </button>
      {/if}

      <button
        type="button"
        onclick={() => (showMidiDialog = true)}
        aria-label="MIDI Device Settings"
        class="p-2 border-2 border-[#141414] bg-white hover:bg-[#141414] hover:text-[#E4E3E0] transition-colors"
      >
        <Keyboard class="w-4 h-4" />
      </button>

      {#if !audioRunning && !isMuted}
        <button
          type="button"
          onclick={async () => {
            await audioService.unlock();
            audioService.playNote(60, 0.25);
          }}
          class="px-3 py-1.5 bg-amber-400 border-2 border-[#141414] text-xs font-bold uppercase tracking-wider animate-pulse"
        >
          Enable Sound
        </button>
      {/if}

      <button
        type="button"
        onclick={() => {
          isMuted = !isMuted;
          audioService.setMuted(isMuted);
        }}
        aria-label={isMuted ? 'Unmute audio' : 'Mute audio'}
        aria-pressed={isMuted}
        class="p-2 border-2 border-[#141414] bg-white hover:bg-[#141414] hover:text-[#E4E3E0] transition-colors"
      >
        {#if isMuted}
          <VolumeX class="w-4 h-4" />
        {:else}
          <Volume2 class="w-4 h-4" />
        {/if}
      </button>

      <button
        type="button"
        onclick={() => (editOverlayLayout = !editOverlayLayout)}
        aria-pressed={editOverlayLayout}
        title="Move & Scale AR Hands + Keys"
        class="flex items-center gap-1.5 px-3 py-1.5 border-2 border-[#141414] transition-colors text-xs font-bold uppercase tracking-wider {editOverlayLayout
          ? 'bg-blue-600 text-white'
          : 'bg-white hover:bg-[#141414] hover:text-[#E4E3E0]'}"
      >
        <Move class="w-4 h-4" />
        <span class="hidden md:inline">Move/Scale</span>
      </button>

      <button
        type="button"
        onclick={() => (showKeyboardOverlay = !showKeyboardOverlay)}
        aria-label={showKeyboardOverlay ? 'Hide virtual keyboard' : 'Show virtual keyboard'}
        aria-pressed={!showKeyboardOverlay}
        class="p-2 border-2 border-[#141414] bg-white hover:bg-[#141414] hover:text-[#E4E3E0] transition-colors"
      >
        {#if showKeyboardOverlay}
          <Eye class="w-4 h-4" />
        {:else}
          <EyeOff class="w-4 h-4" />
        {/if}
      </button>
    </div>
  </header>

  <main class="p-3 md:p-5 flex flex-col gap-3 md:gap-4 flex-1 min-h-0 relative">
    {#if arCameraEnabled}
      <div class="{mode === 'ar-calibrate' ? 'flex-1 flex flex-col items-center justify-center gap-3 min-h-0' : 'fixed opacity-0 pointer-events-none -z-50'}">
        <div class="w-full max-w-4xl aspect-video relative bg-black rounded-xl overflow-hidden shadow-[10px_10px_0px_0px_#141414] border-4 border-[#141414]">
          <CameraView
            onHandUpdate={handleHandUpdate}
            onVideoReady={(vid) => (cameraVideoEl = vid)}
            showVideo={mode === 'ar-calibrate'}
            mirrored={mirrorCamera}
          />

          {#if mode === 'ar-calibrate' && calibrationStep === 'wizard'}
            <CalibrationWizard
              onCancel={() => {
                mode = 'learn';
                arCameraEnabled = false;
              }}
              onComplete={(cfg) => {
                selectedMidiId = cfg.midiId;
                keyboardConfig = cfg.keyboard;
                calibration = cfg.calibration;
                calibrationStep = 'verify';
              }}
            />
          {:else if mode === 'ar-calibrate' && calibrationStep === 'verify' && calibration}
            <CalibrationAdjuster
              {calibration}
              {fineTune}
              {lensK1}
              onChange={(cal) => (calibration = cal)}
              {activeNotes}
              {hoveredNotes}
              config={keyboardConfig}
            />
          {/if}
        </div>

        {#if mode === 'ar-calibrate' && calibrationStep === 'verify' && calibration}
          <div class="w-full max-w-4xl flex flex-col gap-3">
            <RectifiedPreview
              videoEl={cameraVideoEl}
              {calibration}
              {fineTune}
              {lensK1}
              config={keyboardConfig}
              mirrored={mirrorCamera}
            />
            <div class="bg-white p-3 border-2 border-[#141414] shadow-[6px_6px_0px_0px_#141414] flex flex-wrap items-center justify-between gap-3">
              <div class="flex flex-wrap items-center gap-4 text-[10px] font-bold uppercase">
                <label class="flex items-center gap-1.5">
                  <input type="checkbox" bind:checked={mirrorCamera} />
                  Mirror
                </label>
                <label class="flex items-center gap-1.5" title="Correct wide-angle / fisheye lens curve">
                  Fisheye
                  <input type="range" min="-0.3" max="0.6" step="0.01" bind:value={lensK1} class="w-20 accent-[#141414]" />
                  <span class="font-mono w-8">{lensK1.toFixed(2)}</span>
                </label>
                <label class="flex items-center gap-1.5">
                  Rotation
                  <input type="range" min="-0.15" max="0.15" step="0.005" bind:value={fineTune.rotation} class="w-20 accent-[#141414]" />
                </label>
                <label class="flex items-center gap-1.5">
                  Scale
                  <input type="range" min="0.85" max="1.15" step="0.005" bind:value={fineTune.scale} class="w-20 accent-[#141414]" />
                </label>
                <label class="flex items-center gap-1.5">
                  X
                  <input type="range" min="-0.08" max="0.08" step="0.002" bind:value={fineTune.offsetX} class="w-16 accent-[#141414]" />
                </label>
                <label class="flex items-center gap-1.5">
                  Y
                  <input type="range" min="-0.08" max="0.08" step="0.002" bind:value={fineTune.offsetY} class="w-16 accent-[#141414]" />
                </label>
              </div>
              <div class="flex items-center gap-2">
                <button
                  type="button"
                  onclick={() => {
                    calibrationStep = 'wizard';
                    calibration = null;
                    fineTune = { rotation: 0, scale: 1, offsetX: 0, offsetY: 0 };
                  }}
                  class="px-3 py-1.5 border border-[#141414] text-xs font-bold uppercase"
                >
                  Re-mark Corners
                </button>
                <button
                  type="button"
                  onclick={() => {
                    calibrationStep = 'complete';
                    mode = 'learn';
                  }}
                  class="px-4 py-1.5 bg-[#141414] text-[#E4E3E0] text-xs font-bold uppercase"
                >
                  Confirm &amp; Practice
                </button>
              </div>
            </div>
          </div>
        {/if}
      </div>
    {/if}

    {#if mode === 'learn'}
      <!-- Guided Beginner Lesson Banner -->
      <section
        aria-label="Lesson guidance"
        class="bg-white border-2 border-[#141414] px-4 py-2.5 shadow-[4px_4px_0px_0px_#141414] flex flex-wrap items-center justify-between gap-3 shrink-0"
      >
        <div class="flex items-center gap-3 min-w-0">
          <div class="w-auto min-w-9 px-2 h-9 bg-[#141414] text-[#E4E3E0] flex items-center justify-center font-mono font-bold text-sm shrink-0">
            {#if currentStepMeta?.chordName}
              {currentStepMeta.chordName}
            {:else if targetNote !== null}
              {midiToNoteName(targetNote)}
            {:else}
              <Sparkles class="w-4 h-4" />
            {/if}
          </div>
          <div class="min-w-0">
            <div class="flex items-center gap-2 text-[10px] font-bold uppercase tracking-widest opacity-60">
              <span>{importedScore ? 'Imported MIDI Score' : currentLesson.difficulty}</span>
              {#if currentStepMeta}
                <span>•</span>
                <span>
                  {currentStepMeta.hand === 'Both' ? 'Both Hands' : `${currentStepMeta.hand} Hand`}
                  {#if currentStepMeta.chordName}
                    — {currentStepMeta.pitches.map((p) => midiToNoteName(p)).join(' + ')}
                  {:else}
                    — {FINGER_NAMES[currentStepMeta.finger]}
                  {/if}
                </span>
              {/if}
            </div>
            <p class="text-xs md:text-sm font-medium truncate" aria-live="polite">
              {currentStepMeta && !lessonCompleted ? currentStepMeta.hint : feedbackText}
            </p>
          </div>
        </div>

        <div class="flex items-center gap-2 text-[11px] font-mono">
          <span class="hidden lg:inline opacity-60">Keys: A S D F G H J K</span>
          <button
            type="button"
            onclick={handleListenDemo}
            aria-pressed={isListeningDemo}
            class="flex items-center gap-1.5 px-3 py-1.5 border border-[#141414] transition-colors font-sans text-xs font-bold uppercase {isListeningDemo
              ? 'bg-[#141414] text-[#E4E3E0]'
              : 'hover:bg-[#141414] hover:text-[#E4E3E0]'}"
          >
            <Headphones class="w-3.5 h-3.5" />
            {isListeningDemo ? 'Stop' : 'Listen'}
          </button>
        </div>
      </section>

      <!-- Main Notation + Virtual Keyboard Stage -->
      <div class="flex-1 relative bg-white border-4 border-[#141414] shadow-[10px_10px_0px_0px_#141414] overflow-hidden rounded-xl min-h-0 flex flex-col">
        <div class="flex-1 min-h-0 pb-28">
          <NotationView
            xmlUrl={!importedScore ? currentLesson.xmlUrl ?? '' : ''}
            xmlContent={importedScore ? importedScore.musicXml : currentLesson.musicXml ?? ''}
            {currentNoteIndex}
            {isFingerOver}
          />
        </div>

        {#if showKeyboardOverlay}
          {#if editOverlayLayout}
            <div class="absolute top-3 right-3 z-20 bg-white/95 border-2 border-[#141414] px-3 py-2 shadow-[4px_4px_0px_0px_#141414] flex flex-wrap items-center gap-3 text-[10px] font-bold uppercase">
              <span>Drag to Move • Corner/Scroll to Scale</span>
              <label class="flex items-center gap-1.5">
                Scale
                <input
                  type="range"
                  min="0.4"
                  max="1.6"
                  step="0.02"
                  bind:value={overlayTransform.scale}
                  class="w-20 accent-[#141414]"
                />
                <span class="font-mono w-9">{overlayTransform.scale.toFixed(2)}x</span>
              </label>
              <button
                type="button"
                onclick={() => (overlayTransform = { x: 0, y: 0, scale: 1 })}
                class="px-2 py-0.5 border border-[#141414] hover:bg-[#141414] hover:text-white"
              >
                Reset
              </button>
              <button
                type="button"
                onclick={() => (editOverlayLayout = false)}
                class="px-2 py-0.5 bg-[#141414] text-white"
              >
                Done
              </button>
            </div>
          {/if}
          <div class="absolute inset-0 z-20 pointer-events-none">
            <KeyboardOverlay
              {activeNotes}
              {activeVelocities}
              {hoveredNotes}
              {targetNote}
              {targetNotes}
              targetFinger={currentStepMeta?.finger ?? null}
              {targetFingers}
              {handResults}
              editLayout={editOverlayLayout}
              {overlayTransform}
              onOverlayTransformChange={(t) => (overlayTransform = t)}
              config={keyboardConfig}
              {calibration}
              {fineTune}
              {lensK1}
              onKeyPress={handleNoteInput}
              onKeyRelease={handleNoteRelease}
            />
          </div>
        {/if}

        {#if lessonCompleted}
          <div
            role="status"
            aria-live="polite"
            class="absolute inset-0 z-30 pb-36 bg-black/20 flex items-center justify-center p-4 pointer-events-none"
          >
            <div class="bg-white border-4 border-[#141414] shadow-[12px_12px_0px_0px_#141414] p-5 md:p-6 max-w-md w-full text-center flex flex-col items-center gap-3 pointer-events-auto">
              <div class="w-14 h-14 bg-emerald-500 text-white border-2 border-[#141414] flex items-center justify-center shadow-[4px_4px_0px_0px_#141414]">
                <Trophy class="w-7 h-7" />
              </div>
              <div>
                <p class="text-[10px] font-bold uppercase tracking-widest text-emerald-700 mb-1">Lesson Complete</p>
                <h2 class="text-2xl font-serif italic font-bold">Congratulations!</h2>
                <p class="text-xs opacity-75 mt-1">
                  You finished <span class="font-semibold">{importedScore ? importedScore.title : currentLesson.title}</span>.
                </p>
              </div>

              <div class="grid grid-cols-2 gap-3 w-full bg-[#E4E3E0]/70 border-2 border-[#141414] p-3">
                <div>
                  <span class="block text-[10px] font-bold uppercase opacity-60">Accuracy</span>
                  <span class="text-2xl font-mono font-bold">{accuracyPercent}%</span>
                </div>
                <div>
                  <span class="block text-[10px] font-bold uppercase opacity-60">Notes</span>
                  <span class="text-2xl font-mono font-bold">{totalSteps} / {totalSteps}</span>
                </div>
              </div>

              <div class="flex flex-wrap justify-center gap-3 w-full pt-1">
                <button
                  type="button"
                  onclick={resetLessonProgress}
                  class="flex-1 flex items-center justify-center gap-2 px-4 py-2.5 border-2 border-[#141414] font-bold uppercase tracking-wider text-xs hover:bg-[#141414] hover:text-[#E4E3E0] transition-colors"
                >
                  <RotateCcw class="w-4 h-4" />
                  Repeat
                </button>
                <button
                  type="button"
                  onclick={() => handleSelectLesson(nextLesson.id)}
                  class="flex-1 flex items-center justify-center gap-2 px-4 py-2.5 bg-[#141414] text-[#E4E3E0] font-bold uppercase tracking-wider text-xs hover:opacity-90 transition-opacity"
                >
                  <span>Next Lesson</span>
                  <ArrowRight class="w-4 h-4" />
                </button>
              </div>
              <p class="text-[11px] opacity-60">
                Up next: <span class="font-semibold">{nextLesson.title}</span>
              </p>
            </div>
          </div>
        {/if}
      </div>

      <!-- Bottom Transport & Stats -->
      <div class="grid grid-cols-1 lg:grid-cols-12 gap-3 items-stretch shrink-0">
        <div class="lg:col-span-8 bg-white border-2 border-[#141414] p-3 flex flex-wrap items-center justify-between gap-3 shadow-[4px_4px_0px_0px_#141414]">
          <div class="flex items-center gap-2">
            <button
              type="button"
              onclick={() => (isPlaying = !isPlaying)}
              class="flex items-center gap-2 px-5 py-2 bg-[#141414] text-[#E4E3E0] font-bold uppercase tracking-widest text-xs hover:opacity-90 transition-opacity"
            >
              {#if isPlaying}
                <Pause class="w-4 h-4" />
                Pause
              {:else}
                <Play class="w-4 h-4" />
                Resume
              {/if}
            </button>
            <button
              type="button"
              onclick={resetLessonProgress}
              class="flex items-center gap-1.5 px-4 py-2 border-2 border-[#141414] font-bold uppercase tracking-widest text-xs hover:bg-[#141414] hover:text-[#E4E3E0] transition-colors"
            >
              <RotateCcw class="w-3.5 h-3.5" />
              Restart
            </button>
          </div>

          <div class="text-right">
            <p class="text-[10px] uppercase font-bold opacity-50 tracking-widest">Now Practicing</p>
            <p class="font-serif italic text-base md:text-lg leading-tight">
              {importedScore ? importedScore.title : currentLesson.title}
            </p>
          </div>
        </div>

        <div class="lg:col-span-4 grid grid-cols-2 gap-3">
          <div class="bg-white border-2 border-[#141414] p-3 shadow-[4px_4px_0px_0px_#141414]">
            <p class="text-[10px] uppercase font-bold opacity-50 tracking-widest">Accuracy</p>
            <p class="text-2xl font-mono font-bold">{accuracyPercent}%</p>
          </div>
          <div class="bg-white border-2 border-[#141414] p-3 shadow-[4px_4px_0px_0px_#141414]">
            <p class="text-[10px] uppercase font-bold opacity-50 tracking-widest">Progress</p>
            <p class="text-2xl font-mono font-bold">{currentNoteIndex} / {totalSteps}</p>
          </div>
        </div>
      </div>
    {/if}
  </main>

  <!-- Native <dialog> for MIDI Device Selection -->
  <dialog
    bind:this={midiDialogEl}
    aria-labelledby="midi-dialog-title"
    onclose={() => (showMidiDialog = false)}
    class="m-auto p-0 bg-white border-2 border-[#141414] shadow-[12px_12px_0px_0px_#141414] w-[92vw] max-w-md text-[#141414] backdrop:bg-black/50"
  >
    <div class="p-5 space-y-4">
      <div class="flex items-center justify-between border-b border-[#141414] pb-2">
        <h1 id="midi-dialog-title" class="text-base font-bold uppercase tracking-tight">MIDI &amp; Keyboard Range</h1>
        <button
          type="button"
          onclick={() => (showMidiDialog = false)}
          aria-label="Close MIDI settings"
          class="p-1 hover:bg-[#141414] hover:text-[#E4E3E0]"
        >
          <X class="w-4 h-4" />
        </button>
      </div>
      <MidiSelector
        selectedId={selectedMidiId}
        onDeviceSelect={(id) => {
          selectedMidiId = id;
          showMidiDialog = false;
        }}
      />
      <label class="flex flex-col gap-1 text-xs">
        <span class="font-bold uppercase tracking-wider opacity-70 text-[10px]">Virtual Keyboard Range</span>
        <select
          class="border-2 border-[#141414] p-2 bg-white font-mono text-xs"
          value={keyboardConfig.totalKeys}
          onchange={(e) => {
            const total = parseInt((e.target as HTMLSelectElement).value, 10);
            const startMap: Record<number, number> = { 88: 21, 76: 28, 61: 36, 49: 36, 37: 48, 25: 48 };
            keyboardConfig = { totalKeys: total, startMidi: startMap[total] ?? 48 };
          }}
        >
          <option value={25}>25 Keys (C3–C5 Beginner)</option>
          <option value={37}>37 Keys (C3–C6 Default)</option>
          <option value={49}>49 Keys (C2–C6)</option>
          <option value={61}>61 Keys (C2–C7)</option>
          <option value={88}>88 Keys (A0–C8 Full)</option>
        </select>
      </label>
    </div>
  </dialog>

  <MidiImporterDialog
    open={showMidiImporter}
    onClose={() => (showMidiImporter = false)}
    onImport={handleMidiImport}
  />
</div>
