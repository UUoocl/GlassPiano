<script lang="ts">
  import type { Calibration, KeyboardConfig, FineTune, Point } from '../types';
  import { applyHomography, distortPoint, getKeyboardToCameraHomography } from '../services/vision/homography';
  import { getWhiteKeys, isBlackKey } from '../services/vision/midi';

  interface Props {
    calibration: Calibration;
    fineTune?: FineTune | null;
    lensK1?: number;
    onChange: (cal: Calibration) => void;
    hoveredNotes: number[];
    activeNotes: number[];
    config: KeyboardConfig;
  }

  let {
    calibration,
    fineTune = null,
    lensK1 = 0,
    onChange,
    hoveredNotes,
    activeNotes,
    config,
  }: Props = $props();

  let containerEl: HTMLDivElement | undefined = $state();
  let canvasEl: HTMLCanvasElement | undefined = $state();
  let draggingPoint = $state<keyof Calibration | null>(null);

  function toCameraPx(u: number, v: number, Hinv: number[], width: number, height: number): Point {
    let fu = u;
    let fv = v;
    if (fineTune) {
      const cos = Math.cos(fineTune.rotation);
      const sin = Math.sin(fineTune.rotation);
      const sx = (u - 0.5) * fineTune.scale;
      const sy = (v - 0.5) * fineTune.scale;
      fu = sx * cos - sy * sin + 0.5 + fineTune.offsetX;
      fv = sx * sin + sy * cos + 0.5 + fineTune.offsetY;
    }
    const rect = applyHomography(Hinv, { x: fu, y: fv });
    const p = distortPoint(rect, lensK1);
    return { x: p.x * width, y: p.y * height };
  }

  function drawQuad(
    ctx: CanvasRenderingContext2D,
    Hinv: number[],
    u0: number, v0: number, u1: number, v1: number,
    w: number, h: number
  ) {
    const p00 = toCameraPx(u0, v0, Hinv, w, h);
    const p10 = toCameraPx(u1, v0, Hinv, w, h);
    const p11 = toCameraPx(u1, v1, Hinv, w, h);
    const p01 = toCameraPx(u0, v1, Hinv, w, h);

    ctx.beginPath();
    ctx.moveTo(p00.x, p00.y);
    ctx.lineTo(p10.x, p10.y);
    ctx.lineTo(p11.x, p11.y);
    ctx.lineTo(p01.x, p01.y);
    ctx.closePath();
  }

  $effect(() => {
    if (!canvasEl || !containerEl) return;
    const ctx = canvasEl.getContext('2d');
    if (!ctx) return;

    const width = containerEl.clientWidth || 1280;
    const height = containerEl.clientHeight || 720;
    canvasEl.width = width;
    canvasEl.height = height;

    ctx.clearRect(0, 0, width, height);
    const Hinv = getKeyboardToCameraHomography(calibration, lensK1);
    const whiteKeys = getWhiteKeys(config);
    const whiteKeyWidth = 1 / Math.max(1, whiteKeys.length);

    whiteKeys.forEach((pitch, i) => {
      const u0 = i * whiteKeyWidth;
      const u1 = u0 + whiteKeyWidth;
      drawQuad(ctx, Hinv, u0, 0, u1, 1, width, height);

      if (activeNotes.includes(pitch)) {
        ctx.fillStyle = 'rgba(34, 197, 94, 0.55)';
      } else if (hoveredNotes.includes(pitch)) {
        ctx.fillStyle = 'rgba(253, 224, 71, 0.55)';
      } else {
        ctx.fillStyle = 'rgba(255, 255, 255, 0.14)';
      }
      ctx.fill();
      ctx.strokeStyle = 'rgba(34, 197, 94, 0.7)';
      ctx.lineWidth = 1.2;
      ctx.stroke();
    });

    const endMidi = config.startMidi + config.totalKeys - 1;
    let whiteIdx = 0;
    for (let pitch = config.startMidi; pitch <= endMidi; pitch++) {
      if (isBlackKey(pitch)) {
        const u0 = whiteIdx * whiteKeyWidth - whiteKeyWidth * 0.3;
        const u1 = u0 + whiteKeyWidth * 0.6;
        drawQuad(ctx, Hinv, u0, 0, u1, 0.62, width, height);
        ctx.fillStyle = activeNotes.includes(pitch)
          ? 'rgba(22, 163, 74, 0.85)'
          : hoveredNotes.includes(pitch)
            ? 'rgba(234, 179, 8, 0.85)'
            : 'rgba(20, 20, 20, 0.65)';
        ctx.fill();
        ctx.strokeStyle = 'rgba(239, 68, 68, 0.7)';
        ctx.lineWidth = 1;
        ctx.stroke();
      } else {
        whiteIdx++;
      }
    }
  });

  function handlePointerMove(e: PointerEvent) {
    if (!draggingPoint || !containerEl) return;
    const rect = containerEl.getBoundingClientRect();
    const x = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const y = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
    onChange({
      ...calibration,
      [draggingPoint]: { x, y },
    });
  }
</script>

<!-- svelte-ignore a11y_no_static_element_interactions -->
<div
  bind:this={containerEl}
  class="absolute inset-0 z-50 touch-none"
  onpointermove={handlePointerMove}
  onpointerup={() => (draggingPoint = null)}
  onpointerleave={() => (draggingPoint = null)}
>
  <canvas bind:this={canvasEl} class="absolute inset-0 pointer-events-none"></canvas>

  {#each Object.keys(calibration) as Array<keyof Calibration> as key}
    {@const p = calibration[key]}
    <button
      type="button"
      aria-label="Adjust {key} corner"
      onpointerdown={(e) => {
        e.preventDefault();
        e.stopPropagation();
        draggingPoint = key;
      }}
      class="absolute w-7 h-7 -ml-3.5 -mt-3.5 bg-white border-4 border-blue-500 rounded-full cursor-move shadow-lg hover:scale-110 transition-transform flex items-center justify-center"
      style="left: {p.x * 100}%; top: {p.y * 100}%"
    >
      <span class="w-2 h-2 bg-blue-500 rounded-full pointer-events-none"></span>
    </button>
  {/each}
</div>
