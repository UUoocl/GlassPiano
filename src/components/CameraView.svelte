<script lang="ts">
  import { onMount, onDestroy } from 'svelte';
  import { Hands, type Results } from '@mediapipe/hands';
  import { drawConnectors, drawLandmarks } from '@mediapipe/drawing_utils';
  import { getOptimizedMediaPipeConfig, getOptimalCameraConstraints } from '../services/mediapipeConfig';
  import { LandmarkSmoother } from '../services/vision/gesture';

  interface Props {
    onHandUpdate: (results: Results) => void;
    onVideoReady?: (video: HTMLVideoElement) => void;
    showVideo?: boolean;
    mirrored?: boolean;
    facingMode?: 'user' | 'environment';
  }

  let {
    onHandUpdate,
    onVideoReady,
    showVideo = true,
    mirrored = false,
    facingMode = 'environment',
  }: Props = $props();

  let videoEl: HTMLVideoElement | undefined = $state();
  let canvasEl: HTMLCanvasElement | undefined = $state();
  let isLoading = $state(true);
  let cameraError = $state<string | null>(null);

  let hands: Hands | null = null;
  let stream: MediaStream | null = null;
  let rafId = 0;
  let isMounted = true;
  let isProcessing = false;
  const smoother = new LandmarkSmoother(0.45);

  const HAND_CONNECTIONS: Array<[number, number]> = [
    [0, 1], [1, 2], [2, 3], [3, 4],
    [0, 5], [5, 6], [6, 7], [7, 8],
    [5, 9], [9, 10], [10, 11], [11, 12],
    [9, 13], [13, 14], [14, 15], [15, 16],
    [13, 17], [0, 17], [17, 18], [18, 19], [19, 20],
  ];

  onMount(async () => {
    isMounted = true;
    hands = new Hands({
      locateFile: (file) => `https://cdn.jsdelivr.net/npm/@mediapipe/hands@0.4.1675469240/${file}`,
    });

    hands.setOptions(getOptimizedMediaPipeConfig());

    hands.onResults((results: Results) => {
      if (!isMounted) return;

      // Apply temporal smoothing and optional horizontal mirroring
      const rawHands = results.multiHandLandmarks ?? [];
      const orientedHands = mirrored
        ? rawHands.map((hand) => hand.map((lm) => ({ ...lm, x: 1 - lm.x })))
        : rawHands;
      const smoothedHands = smoother.smooth(orientedHands);

      const processedResults: Results = {
        ...results,
        multiHandLandmarks: smoothedHands as Results['multiHandLandmarks'],
      };

      onHandUpdate(processedResults);

      if (showVideo && canvasEl && videoEl) {
        const ctx = canvasEl.getContext('2d');
        if (ctx) {
          ctx.save();
          ctx.clearRect(0, 0, canvasEl.width, canvasEl.height);
          if (mirrored) {
            ctx.translate(canvasEl.width, 0);
            ctx.scale(-1, 1);
          }
          ctx.drawImage(results.image, 0, 0, canvasEl.width, canvasEl.height);
          ctx.restore();

          if (smoothedHands.length > 0) {
            for (const landmarks of smoothedHands) {
              drawConnectors(ctx, landmarks as any, HAND_CONNECTIONS, {
                color: '#22c55e',
                lineWidth: 2,
              });
              drawLandmarks(ctx, landmarks as any, {
                color: '#ef4444',
                lineWidth: 1,
                radius: 3,
              });
            }
          }
        }
      }
    });

    if (!navigator.mediaDevices?.getUserMedia) {
      cameraError = 'Camera API is not supported in this browser.';
      isLoading = false;
      return;
    }

    try {
      stream = await navigator.mediaDevices.getUserMedia(getOptimalCameraConstraints(facingMode));
      if (!isMounted || !videoEl) return;

      videoEl.srcObject = stream;
      videoEl.onloadedmetadata = () => {
        if (!videoEl || !isMounted) return;
        videoEl.play();
        onVideoReady?.(videoEl);
        isLoading = false;

        const processFrame = async () => {
          if (!isMounted) return;
          if (videoEl && hands) {
            if (videoEl.paused && videoEl.readyState >= 2) {
              void videoEl.play().catch(() => {});
            }
            if (videoEl.readyState >= 2 && !isProcessing) {
              isProcessing = true;
              try {
                await hands.send({ image: videoEl });
              } catch (err) {
                console.error('MediaPipe hands.send error:', err);
              } finally {
                isProcessing = false;
              }
            }
          }
          if (isMounted) {
            rafId = requestAnimationFrame(processFrame);
          }
        };

        rafId = requestAnimationFrame(processFrame);
      };
    } catch (err) {
      cameraError = err instanceof Error ? err.message : 'Unable to access camera.';
      isLoading = false;
    }
  });

  onDestroy(() => {
    isMounted = false;
    cancelAnimationFrame(rafId);
    if (stream) {
      stream.getTracks().forEach((track) => track.stop());
      stream = null;
    }
    if (hands) {
      hands.close();
      hands = null;
    }
    smoother.reset();
  });
</script>

<div class="relative w-full h-full bg-black flex items-center justify-center">
  <video bind:this={videoEl} class="hidden" playsinline muted></video>
  <canvas bind:this={canvasEl} class="max-w-full max-h-full object-contain" width={1280} height={720}></canvas>

  {#if isLoading}
    <div class="absolute inset-0 flex items-center justify-center bg-black/70 text-white font-mono text-xs tracking-widest">
      INITIALIZING VISION ENGINE...
    </div>
  {/if}

  {#if cameraError}
    <div class="absolute inset-0 flex flex-col items-center justify-center bg-black/85 text-white p-6 text-center gap-2">
      <p class="font-bold uppercase tracking-wider text-red-400 text-sm">Camera Unavailable</p>
      <p class="text-xs opacity-75 max-w-sm">{cameraError}</p>
    </div>
  {/if}
</div>
