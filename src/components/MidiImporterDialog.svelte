<script lang="ts">
  import { FileMusic, Upload, Download, Play, X, Sparkles } from 'lucide-svelte';
  import {
    convertMidiToMusicXml,
    createSampleMidiBytes,
    type MidiConversionResult,
  } from '../services/midiToMusicXml';

  interface Props {
    open: boolean;
    onClose: () => void;
    onImport: (result: MidiConversionResult) => void;
  }

  let { open, onClose, onImport }: Props = $props();

  let dialogEl: HTMLDialogElement | undefined = $state();
  let error = $state<string | null>(null);
  let preview = $state<MidiConversionResult | null>(null);
  let fileName = $state('');

  $effect(() => {
    if (!dialogEl) return;
    if (open && !dialogEl.open) {
      dialogEl.showModal();
    } else if (!open && dialogEl.open) {
      dialogEl.close();
    }
  });

  async function processBytes(bytes: Uint8Array, name: string) {
    try {
      error = null;
      fileName = name;
      const cleanTitle = name.replace(/\.(mid|midi)$/i, '');
      preview = convertMidiToMusicXml(bytes, cleanTitle);
    } catch (err) {
      preview = null;
      error = err instanceof Error ? err.message : 'Failed to parse MIDI file.';
    }
  }

  async function handleFileChange(e: Event) {
    const input = e.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    const buf = await file.arrayBuffer();
    await processBytes(new Uint8Array(buf), file.name);
  }

  function handleLoadSample() {
    const bytes = createSampleMidiBytes();
    processBytes(bytes, 'Sample_C_Major_Arpeggio.mid');
  }

  function handleDownloadXml() {
    if (!preview) return;
    const blob = new Blob([preview.musicXml], { type: 'application/vnd.recordare.musicxml+xml' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${preview.title.replace(/\s+/g, '_')}.musicxml`;
    a.click();
    URL.revokeObjectURL(url);
  }

  function handleApply() {
    if (!preview) return;
    onImport(preview);
    onClose();
  }
</script>

<dialog
  bind:this={dialogEl}
  aria-labelledby="midi-import-title"
  onclose={onClose}
  class="m-auto p-0 bg-white border-2 border-[#141414] shadow-[12px_12px_0px_0px_#141414] w-[92vw] max-w-lg text-[#141414] backdrop:bg-black/50 backdrop:backdrop-blur-xs"
>
  <div class="p-6 flex flex-col gap-5">
    <div class="flex items-center justify-between border-b border-[#141414] pb-3">
      <div class="flex items-center gap-2">
        <FileMusic class="w-5 h-5" />
        <h1 id="midi-import-title" class="text-lg font-bold uppercase tracking-tight">
          MIDI to Piano Notation
        </h1>
      </div>
      <button
        type="button"
        onclick={onClose}
        aria-label="Close MIDI importer"
        class="p-1.5 hover:bg-[#141414] hover:text-[#E4E3E0] transition-colors"
      >
        <X class="w-4 h-4" />
      </button>
    </div>

    <p class="text-xs opacity-75 leading-relaxed">
      Upload any Standard MIDI File (<code class="font-mono bg-black/5 px-1">.mid</code>) to quantize notes, split into Treble &amp; Bass Grand Staff, render sheet music, and practice it in Learning Mode.
    </p>

    <div class="flex flex-col sm:flex-row gap-3">
      <label class="flex-1 flex items-center justify-center gap-2 border-2 border-dashed border-[#141414] p-4 cursor-pointer hover:bg-[#E4E3E0]/50 transition-colors text-xs font-bold uppercase tracking-wider">
        <Upload class="w-4 h-4" />
        <span>{fileName ? fileName : 'Choose .mid File'}</span>
        <input type="file" accept=".mid,.midi,audio/midi" onchange={handleFileChange} class="sr-only" />
      </label>

      <button
        type="button"
        onclick={handleLoadSample}
        class="flex items-center justify-center gap-2 px-4 py-3 border-2 border-[#141414] text-xs font-bold uppercase tracking-wider hover:bg-[#141414] hover:text-[#E4E3E0] transition-colors"
      >
        <Sparkles class="w-4 h-4" />
        Try Sample MIDI
      </button>
    </div>

    {#if error}
      <div class="p-3 bg-red-50 border border-red-300 text-red-700 text-xs font-medium" role="alert">
        {error}
      </div>
    {/if}

    {#if preview}
      <div class="bg-[#E4E3E0]/60 border border-[#141414] p-4 space-y-2 text-xs">
        <div class="font-bold uppercase tracking-wider text-[11px]">Converted Score Ready</div>
        <div class="grid grid-cols-3 gap-2 font-mono">
          <div>
            <span class="opacity-60 block text-[10px]">TEMPO</span>
            <span>{preview.tempoBpm} BPM</span>
          </div>
          <div>
            <span class="opacity-60 block text-[10px]">TIME</span>
            <span>{preview.timeSignature.numerator}/{preview.timeSignature.denominator}</span>
          </div>
          <div>
            <span class="opacity-60 block text-[10px]">STEPS</span>
            <span>{preview.noteCount} notes</span>
          </div>
        </div>
      </div>

      <div class="flex flex-wrap justify-end gap-3 pt-2">
        <button
          type="button"
          onclick={handleDownloadXml}
          class="flex items-center gap-2 px-4 py-2 border-2 border-[#141414] text-xs font-bold uppercase tracking-wider hover:bg-[#141414] hover:text-[#E4E3E0] transition-colors"
        >
          <Download class="w-4 h-4" />
          Download MusicXML
        </button>
        <button
          type="button"
          onclick={handleApply}
          class="flex items-center gap-2 px-5 py-2 bg-[#141414] text-[#E4E3E0] text-xs font-bold uppercase tracking-wider hover:opacity-90 transition-opacity"
        >
          <Play class="w-4 h-4" />
          Load into Practice
        </button>
      </div>
    {/if}
  </div>
</dialog>
