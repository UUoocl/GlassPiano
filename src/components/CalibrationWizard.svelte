<script lang="ts">
  import MidiSelector from './MidiSelector.svelte';
  import CalibrationOverlay from './CalibrationOverlay.svelte';
  import { midiService } from '../services/midiService';
  import type { KeyboardConfig, Calibration } from '../types';

  type WizardStep = 'midi' | 'detection' | 'config' | 'corners';

  interface Props {
    onComplete: (config: { midiId: string; keyboard: KeyboardConfig; calibration: Calibration }) => void;
    onCancel?: () => void;
  }

  let { onComplete, onCancel }: Props = $props();

  let step = $state<WizardStep>('midi');
  let selectedMidiId = $state('');
  let detectedPitch = $state<number | null>(null);
  let keyboardConfig = $state<KeyboardConfig>({ totalKeys: 88, startMidi: 21 });

  $effect(() => {
    if (step === 'detection') {
      midiService.setCallbacks(
        (pitch) => {
          detectedPitch = pitch;
          keyboardConfig = { ...keyboardConfig, startMidi: pitch };
        },
        () => {}
      );
    }
  });

  function handleCalibrationComplete(cal: Calibration) {
    onComplete({
      midiId: selectedMidiId,
      keyboard: keyboardConfig,
      calibration: cal,
    });
  }
</script>

<div class="calibration-wizard absolute inset-0 z-50 flex items-center justify-center p-4 {step !== 'corners' ? 'bg-black/50 backdrop-blur-sm' : ''}">
  {#if step !== 'corners'}
    <div class="bg-white p-6 md:p-8 border-2 border-[#141414] shadow-[12px_12px_0px_0px_#141414] w-full max-w-lg">
      {#if step === 'midi'}
        <div class="flex flex-col gap-5">
          <div class="flex justify-between items-start">
            <h2 class="text-xl font-bold uppercase tracking-tighter">Step 1: MIDI Device (Optional)</h2>
            {#if onCancel}
              <button type="button" onclick={onCancel} class="text-xs underline opacity-70 hover:opacity-100">
                Back to Learning Mode
              </button>
            {/if}
          </div>
          <MidiSelector onDeviceSelect={(id) => (selectedMidiId = id)} selectedId={selectedMidiId} />
          <div class="flex justify-between items-center mt-2">
            <button
              type="button"
              onclick={() => (step = 'config')}
              class="px-4 py-2 border-2 border-[#141414] font-bold uppercase tracking-wider text-xs hover:bg-[#141414] hover:text-[#E4E3E0] transition-colors"
            >
              Skip MIDI (Camera Only)
            </button>
            <button
              type="button"
              onclick={() => (step = 'detection')}
              disabled={!selectedMidiId}
              class="px-6 py-2.5 font-bold uppercase tracking-widest text-xs transition-all {selectedMidiId
                ? 'bg-[#141414] text-[#E4E3E0] hover:opacity-90'
                : 'bg-gray-200 text-gray-400 cursor-not-allowed'}"
            >
              Next
            </button>
          </div>
        </div>
      {:else if step === 'detection'}
        <div class="flex flex-col gap-5">
          <h2 class="text-xl font-bold uppercase tracking-tighter">Step 2: Press Leftmost Key</h2>
          <p class="opacity-75 text-sm">Press the lowest key on your physical MIDI keyboard to detect its starting pitch.</p>
          <div class="flex items-center justify-center h-24 border-2 border-dashed border-[#141414]/25 rounded-lg">
            {#if detectedPitch !== null}
              <div class="text-center">
                <div class="text-emerald-600 font-bold uppercase text-xs mb-1">Key Detected!</div>
                <div class="text-3xl font-mono font-bold">MIDI {detectedPitch}</div>
              </div>
            {:else}
              <div class="text-sm opacity-50 italic">Waiting for MIDI key press...</div>
            {/if}
          </div>
          <div class="flex justify-between">
            <button type="button" onclick={() => (step = 'midi')} class="px-4 py-2 border border-[#141414] text-xs font-bold uppercase">
              Back
            </button>
            <button
              type="button"
              onclick={() => (step = 'config')}
              disabled={detectedPitch === null}
              class="px-6 py-2.5 font-bold uppercase tracking-widest text-xs {detectedPitch !== null
                ? 'bg-[#141414] text-[#E4E3E0]'
                : 'bg-gray-200 text-gray-400 cursor-not-allowed'}"
            >
              Next
            </button>
          </div>
        </div>
      {:else if step === 'config'}
        <div class="flex flex-col gap-5">
          <h2 class="text-xl font-bold uppercase tracking-tighter">Step 3: Keyboard Size</h2>
          <label class="flex flex-col gap-1">
            <span class="opacity-70 text-[10px] font-bold uppercase tracking-widest">Number of Keys</span>
            <select
              class="border-2 border-[#141414] p-2 bg-white font-mono text-xs"
              value={keyboardConfig.totalKeys}
              onchange={(e) => {
                const total = parseInt((e.target as HTMLSelectElement).value, 10);
                const startMap: Record<number, number> = { 88: 21, 76: 28, 61: 36, 49: 36, 25: 48 };
                keyboardConfig = {
                  totalKeys: total,
                  startMidi: detectedPitch ?? startMap[total] ?? 36,
                };
              }}
            >
              <option value={88}>88 Keys (Full Piano, A0–C8)</option>
              <option value={76}>76 Keys (E1–G7)</option>
              <option value={61}>61 Keys (C2–C7)</option>
              <option value={49}>49 Keys (C2–C6)</option>
              <option value={25}>25 Keys (C3–C5)</option>
            </select>
          </label>
          <div class="flex justify-between mt-2">
            <button type="button" onclick={() => (step = 'midi')} class="px-4 py-2 border border-[#141414] text-xs font-bold uppercase">
              Back
            </button>
            <button
              type="button"
              onclick={() => (step = 'corners')}
              class="px-6 py-2.5 bg-[#141414] text-[#E4E3E0] font-bold uppercase tracking-widest text-xs"
            >
              Mark Corners
            </button>
          </div>
        </div>
      {/if}
    </div>
  {:else}
    <CalibrationOverlay onComplete={handleCalibrationComplete} />
  {/if}
</div>
