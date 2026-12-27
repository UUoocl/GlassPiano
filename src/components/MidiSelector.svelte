<script lang="ts">
  import { onMount } from 'svelte';
  import { midiService, type MidiDevice } from '../services/midiService';
  import { Keyboard, Check, AlertCircle } from 'lucide-svelte';

  interface Props {
    onDeviceSelect: (deviceId: string) => void;
    selectedId?: string;
  }

  let { onDeviceSelect, selectedId = '' }: Props = $props();

  let devices = $state<MidiDevice[]>([]);
  let isSupported = $state(true);

  onMount(async () => {
    const supported = await midiService.requestAccess();
    isSupported = supported;
    if (supported) {
      devices = midiService.getInputs();
      midiService.onStateChange(() => {
        devices = midiService.getInputs();
      });
    }
  });

  function handleSelect(id: string) {
    midiService.connect(id);
    onDeviceSelect(id);
  }
</script>

{#if !isSupported}
  <div class="bg-red-50 border border-red-200 p-4 rounded-xl flex items-start gap-3">
    <AlertCircle class="w-5 h-5 text-red-500 mt-0.5 shrink-0" />
    <div>
      <p class="text-sm font-bold text-red-800 uppercase tracking-tight">MIDI Not Supported</p>
      <p class="text-xs text-red-600">Your browser does not support the Web MIDI API. Try Chrome or Edge.</p>
    </div>
  </div>
{:else}
  <div class="bg-white border-2 border-[#141414] p-4 shadow-[4px_4px_0px_0px_#141414]">
    <div class="flex items-center gap-2 mb-4">
      <Keyboard class="w-5 h-5" />
      <h3 class="text-xs font-bold uppercase tracking-widest">MIDI Input Device</h3>
    </div>

    {#if devices.length === 0}
      <p class="text-xs opacity-60 italic">No MIDI devices detected. Connect a USB/Bluetooth MIDI keyboard and refresh.</p>
    {:else}
      <div class="space-y-2">
        {#each devices as device (device.id)}
          <button
            type="button"
            onclick={() => handleSelect(device.id)}
            class="w-full flex items-center justify-between p-3 text-left border-2 transition-all {selectedId === device.id
              ? 'border-[#141414] bg-[#141414] text-[#E4E3E0]'
              : 'border-gray-200 hover:border-[#141414]'}"
          >
            <div>
              <p class="text-sm font-bold leading-none mb-1">{device.name}</p>
              <p class="text-[10px] uppercase tracking-wider {selectedId === device.id ? 'opacity-70' : 'opacity-50'}">
                {device.manufacturer}
              </p>
            </div>
            {#if selectedId === device.id}
              <Check class="w-4 h-4" />
            {/if}
          </button>
        {/each}
      </div>
    {/if}
  </div>
{/if}
