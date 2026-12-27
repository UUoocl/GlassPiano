<script lang="ts">
  import type { Point, Calibration } from '../types';
  import { Crosshair } from 'lucide-svelte';

  interface Props {
    onComplete: (calibration: Calibration) => void;
  }

  let { onComplete }: Props = $props();

  let points = $state<Point[]>([]);
  const labels = ['Top Left', 'Top Right', 'Bottom Right', 'Bottom Left'];

  function handleClick(e: MouseEvent) {
    const el = e.currentTarget as HTMLDivElement;
    const rect = el.getBoundingClientRect();
    const x = (e.clientX - rect.left) / rect.width;
    const y = (e.clientY - rect.top) / rect.height;

    const newPoints = [...points, { x, y }];
    if (newPoints.length === 4) {
      onComplete({
        topLeft: newPoints[0],
        topRight: newPoints[1],
        bottomRight: newPoints[2],
        bottomLeft: newPoints[3],
      });
      points = [];
    } else {
      points = newPoints;
    }
  }
</script>

<!-- svelte-ignore a11y_click_events_have_key_events -->
<!-- svelte-ignore a11y_no_static_element_interactions -->
<div
  class="absolute inset-0 z-50 cursor-crosshair bg-black/25 backdrop-blur-[2px] flex flex-col items-center justify-center"
  onclick={handleClick}
  data-testid="calibration-container"
>
  <!-- svelte-ignore a11y_click_events_have_key_events -->
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <div
    onclick={(e) => e.stopPropagation()}
    class="bg-white p-6 border-2 border-[#141414] shadow-[8px_8px_0px_0px_#141414] max-w-md text-center pointer-events-auto cursor-default z-50"
  >
    <h2 class="text-xl font-bold uppercase tracking-tighter mb-2">Piano Corner Calibration</h2>
    <p class="text-sm opacity-75 mb-4">
      Click the four corners of your physical keyboard in order:
      <br />
      <span class="font-bold text-[#141414]">{labels[points.length] || 'Done!'}</span>
    </p>
    <div class="flex justify-center gap-2">
      {#each labels as _, i}
        <div
          class="w-3 h-3 rounded-full border border-[#141414] {i < points.length ? 'bg-[#141414]' : 'bg-transparent'}"
        ></div>
      {/each}
    </div>
  </div>

  {#each points as p, i}
    <div
      class="absolute w-8 h-8 -ml-4 -mt-4 text-[#141414] pointer-events-none"
      style="left: {p.x * 100}%; top: {p.y * 100}%"
    >
      <Crosshair class="w-full h-full text-emerald-400 drop-shadow" />
      <span class="absolute top-full left-1/2 -translate-x-1/2 bg-[#141414] text-[#E4E3E0] text-[10px] px-1.5 py-0.5 font-bold whitespace-nowrap">
        {labels[i]}
      </span>
    </div>
  {/each}
</div>
