<script lang="ts">
  import { onDestroy } from 'svelte';
  import type { Calibration, FineTune, KeyboardConfig, Point } from '../types';
  import { applyHomography, distortPoint, getKeyboardToCameraHomography } from '../services/vision/homography';
  import { getWhiteKeys, isBlackKey } from '../services/vision/midi';

  interface Props {
    videoEl: HTMLVideoElement | null;
    calibration: Calibration;
    fineTune: FineTune;
    lensK1?: number;
    config: KeyboardConfig;
    mirrored?: boolean;
  }

  let { videoEl, calibration, fineTune, lensK1 = 0, config, mirrored = false }: Props = $props();

  let canvasEl: HTMLCanvasElement | undefined = $state();
  let rafId = 0;

  function drawTexturedTriangle(
    ctx: CanvasRenderingContext2D,
    img: HTMLVideoElement,
    s0: Point, s1: Point, s2: Point,
    d0: Point, d1: Point, d2: Point
  ) {
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(d0.x, d0.y);
    ctx.lineTo(d1.x, d1.y);
    ctx.lineTo(d2.x, d2.y);
    ctx.closePath();
    ctx.clip();

    const denom = s0.x * (s1.y - s2.y) + s1.x * (s2.y - s0.y) + s2.x * (s0.y - s1.y);
    if (Math.abs(denom) < 1e-6) {
      ctx.restore();
      return;
    }

    const a = (d0.x * (s1.y - s2.y) + d1.x * (s2.y - s0.y) + d2.x * (s0.y - s1.y)) / denom;
    const b = (d0.y * (s1.y - s2.y) + d1.y * (s2.y - s0.y) + d2.y * (s0.y - s1.y)) / denom;
    const c = (d0.x * (s2.x - s1.x) + d1.x * (s0.x - s2.x) + d2.x * (s1.x - s0.x)) / denom;
    const d = (d0.y * (s2.x - s1.x) + d1.y * (s0.x - s2.x) + d2.y * (s1.x - s0.x)) / denom;
    const e = (d0.x * (s1.x * s2.y - s2.x * s1.y) + d1.x * (s2.x * s0.y - s0.x * s2.y) + d2.x * (s0.x * s1.y - s1.x * s0.y)) / denom;
    const f = (d0.y * (s1.x * s2.y - s2.x * s1.y) + d1.y * (s2.x * s0.y - s0.x * s2.y) + d2.y * (s0.x * s1.y - s1.x * s0.y)) / denom;

    ctx.setTransform(a, b, c, d, e, f);
    ctx.drawImage(img, 0, 0);
    ctx.restore();
  }

  function applyFineTuneToFlat(u: number, v: number): Point {
    const cos = Math.cos(fineTune.rotation);
    const sin = Math.sin(fineTune.rotation);
    const sx = (u - 0.5) * fineTune.scale;
    const sy = (v - 0.5) * fineTune.scale;
    return {
      x: sx * cos - sy * sin + 0.5 + fineTune.offsetX,
      y: sx * sin + sy * cos + 0.5 + fineTune.offsetY,
    };
  }

  $effect(() => {
    cancelAnimationFrame(rafId);

    const renderLoop = () => {
      if (canvasEl && videoEl && videoEl.readyState >= 2) {
        const ctx = canvasEl.getContext('2d');
        if (ctx) {
          const w = canvasEl.width;
          const h = canvasEl.height;
          const vw = videoEl.videoWidth || 1280;
          const vh = videoEl.videoHeight || 720;
          const Hinv = getKeyboardToCameraHomography(calibration, lensK1);

          ctx.clearRect(0, 0, w, h);

          // Subdivide into 20x4 quad strip for smooth projective + radial lens warp
          const cols = 20;
          const rows = 4;

          const projectSrc = (u: number, v: number): Point => {
            const ft = applyFineTuneToFlat(u, v);
            const rect = applyHomography(Hinv, ft);
            const cam = distortPoint(rect, lensK1);
            const cx = mirrored ? 1 - cam.x : cam.x;
            return { x: cx * vw, y: cam.y * vh };
          };

          for (let r = 0; r < rows; r++) {
            const v0 = r / rows;
            const v1 = (r + 1) / rows;
            for (let c = 0; c < cols; c++) {
              const u0 = c / cols;
              const u1 = (c + 1) / cols;

              const s00 = projectSrc(u0, v0);
              const s10 = projectSrc(u1, v0);
              const s11 = projectSrc(u1, v1);
              const s01 = projectSrc(u0, v1);

              const d00 = { x: u0 * w, y: v0 * h };
              const d10 = { x: u1 * w, y: v0 * h };
              const d11 = { x: u1 * w, y: v1 * h };
              const d01 = { x: u0 * w, y: v1 * h };

              drawTexturedTriangle(ctx, videoEl, s00, s10, s11, d00, d10, d11);
              drawTexturedTriangle(ctx, videoEl, s00, s11, s01, d00, d11, d01);
            }
          }

          // Overlay virtual key-grid alignment guides
          const whiteKeys = getWhiteKeys(config);
          const wkWidth = w / Math.max(1, whiteKeys.length);

          ctx.strokeStyle = 'rgba(34, 197, 94, 0.85)';
          ctx.lineWidth = 1.5;
          whiteKeys.forEach((_, idx) => {
            const x = idx * wkWidth;
            ctx.strokeRect(x, 0, wkWidth, h);
          });

          const endMidi = config.startMidi + config.totalKeys - 1;
          let whiteIdx = 0;
          ctx.strokeStyle = 'rgba(239, 68, 68, 0.9)';
          ctx.fillStyle = 'rgba(239, 68, 68, 0.22)';
          for (let pitch = config.startMidi; pitch <= endMidi; pitch++) {
            if (isBlackKey(pitch)) {
              const x = whiteIdx * wkWidth - wkWidth * 0.3;
              ctx.fillRect(x, 0, wkWidth * 0.6, h * 0.62);
              ctx.strokeRect(x, 0, wkWidth * 0.6, h * 0.62);
            } else {
              whiteIdx++;
            }
          }
        }
      }
      rafId = requestAnimationFrame(renderLoop);
    };

    rafId = requestAnimationFrame(renderLoop);
    return () => cancelAnimationFrame(rafId);
  });

  onDestroy(() => {
    cancelAnimationFrame(rafId);
  });
</script>

<div class="w-full bg-black border-2 border-[#141414] overflow-hidden">
  <div class="bg-[#141414] text-[#E4E3E0] px-3 py-1 text-[10px] font-mono uppercase tracking-widest flex justify-between">
    <span>Step 2: Perspective-Corrected (Flattened) Preview</span>
    <span>Green = White Keys • Red = Black Keys</span>
  </div>
  <canvas
    bind:this={canvasEl}
    width={960}
    height={160}
    class="w-full h-28 object-fill block"
    aria-label="Perspective-corrected flattened piano preview"
  ></canvas>
</div>
