<script lang="ts">
  import { onDestroy } from 'svelte';
  import type { Results } from '@mediapipe/hands';
  import type { KeyboardConfig, Calibration, FineTune } from '../types';
  import { mapCameraToKeyboard } from '../services/vision/alignmentService';
  import { getPitchFromPoint, getWhiteKeys, isBlackKey, midiToNoteName } from '../services/vision/midi';

  export interface OverlayTransform {
    x: number;
    y: number;
    scale: number;
  }

  interface Props {
    activeNotes: number[];
    activeVelocities?: Record<number, number>;
    hoveredNotes: number[];
    targetNote?: number | null;
    targetNotes?: number[];
    targetFinger?: number | null;
    targetFingers?: number[];
    handResults: Results | null;
    hideKeyboard?: boolean;
    interactive?: boolean;
    showLabels?: boolean;
    editLayout?: boolean;
    overlayTransform?: OverlayTransform;
    config: KeyboardConfig;
    calibration?: Calibration | null;
    fineTune?: FineTune | null;
    lensK1?: number;
    onKeyPress?: (pitch: number) => void;
    onKeyRelease?: (pitch: number) => void;
    onOverlayTransformChange?: (transform: OverlayTransform) => void;
  }

  let {
    activeNotes,
    activeVelocities = {},
    hoveredNotes,
    targetNote = null,
    targetNotes = [],
    targetFinger = null,
    targetFingers = [],
    handResults,
    hideKeyboard = false,
    interactive = true,
    showLabels = true,
    editLayout = false,
    overlayTransform = { x: 0, y: 0, scale: 1 },
    config,
    calibration = null,
    fineTune = null,
    lensK1 = 0,
    onKeyPress,
    onKeyRelease,
    onOverlayTransformChange,
  }: Props = $props();

  let canvasEl: HTMLCanvasElement | undefined = $state();
  let pressedPointerPitch = $state<number | null>(null);
  let dragMode = $state<'move' | 'scale' | null>(null);
  let dragStart = $state<{ clientX: number; clientY: number; initial: OverlayTransform } | null>(null);
  let animPhase = $state(0);
  let rafId = 0;

  const HAND_CONNECTIONS: Array<[number, number]> = [
    [0, 1], [1, 2], [2, 3], [3, 4],
    [0, 5], [5, 6], [6, 7], [7, 8],
    [5, 9], [9, 10], [10, 11], [11, 12],
    [9, 13], [13, 14], [14, 15], [15, 16],
    [13, 17], [0, 17], [17, 18], [18, 19], [19, 20],
  ];

  function velocityToGreen(velocity: number, isBlack: boolean): string {
    const norm = Math.max(0, Math.min(1, (velocity || 100) / 127));
    // Soft press -> light mint green; hard press -> deep emerald green
    const lightness = isBlack ? 62 - norm * 36 : 78 - norm * 46;
    return `hsl(142, 76%, ${lightness.toFixed(1)}%)`;
  }

  function getLayout(width: number, height: number) {
    const kbdHeightPixels = Math.min(height * 0.24, 165);
    const kbdY = height - kbdHeightPixels - 12;
    return {
      kbdY,
      kbdHeightPixels,
      kbdHeightUniform: kbdHeightPixels / width,
    };
  }

  function clientToCanvas(e: PointerEvent | WheelEvent): { cx: number; cy: number; renderedW: number; renderedH: number } | null {
    if (!canvasEl) return null;
    const rect = canvasEl.getBoundingClientRect();
    const fitScale = Math.min(rect.width / canvasEl.width, rect.height / canvasEl.height);
    const renderedW = canvasEl.width * fitScale;
    const renderedH = canvasEl.height * fitScale;
    const offsetX = (rect.width - renderedW) / 2;
    const offsetY = (rect.height - renderedH) / 2;

    return {
      cx: ((e.clientX - rect.left - offsetX) / renderedW) * canvasEl.width,
      cy: ((e.clientY - rect.top - offsetY) / renderedH) * canvasEl.height,
      renderedW,
      renderedH,
    };
  }

  function pointerToPitch(e: PointerEvent): number | null {
    if (!canvasEl) return null;
    const pt = clientToCanvas(e);
    if (!pt) return null;

    const { kbdY, kbdHeightPixels } = getLayout(canvasEl.width, canvasEl.height);
    const s = overlayTransform.scale || 1;
    const originX = canvasEl.width * (0.5 + overlayTransform.x);
    const originY = kbdY + overlayTransform.y * canvasEl.height;

    const localX = (pt.cx - originX) / (canvasEl.width * s) + 0.5;
    const localY = (pt.cy - originY) / (kbdHeightPixels * s);

    if (localX < 0 || localX > 1 || localY < 0 || localY > 1) return null;
    return getPitchFromPoint(localX, localY, config);
  }

  function handlePointerDown(e: PointerEvent) {
    if (editLayout) {
      e.preventDefault();
      const pt = clientToCanvas(e);
      if (pt && canvasEl) {
        const { kbdY, kbdHeightPixels } = getLayout(canvasEl.width, canvasEl.height);
        const s = overlayTransform.scale || 1;
        const rightEdge = canvasEl.width * (0.5 + overlayTransform.x + 0.5 * s);
        const bottomEdge = kbdY + overlayTransform.y * canvasEl.height + kbdHeightPixels * s;
        const nearCorner = Math.hypot(pt.cx - rightEdge, pt.cy - bottomEdge) < 36;
        dragMode = nearCorner ? 'scale' : 'move';
      } else {
        dragMode = 'move';
      }
      dragStart = { clientX: e.clientX, clientY: e.clientY, initial: { ...overlayTransform } };
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      return;
    }

    if (!interactive || hideKeyboard) return;
    const pitch = pointerToPitch(e);
    if (pitch !== null) {
      pressedPointerPitch = pitch;
      onKeyPress?.(pitch);
    }
  }

  function handlePointerMove(e: PointerEvent) {
    if (!editLayout || !dragMode || !dragStart || !onOverlayTransformChange || !canvasEl) return;
    const rect = canvasEl.getBoundingClientRect();
    const fitScale = Math.min(rect.width / canvasEl.width, rect.height / canvasEl.height);
    const renderedW = Math.max(1, canvasEl.width * fitScale);
    const renderedH = Math.max(1, canvasEl.height * fitScale);

    const dx = (e.clientX - dragStart.clientX) / renderedW;
    const dy = (e.clientY - dragStart.clientY) / renderedH;

    if (dragMode === 'move') {
      onOverlayTransformChange({
        ...dragStart.initial,
        x: Math.max(-0.45, Math.min(0.45, dragStart.initial.x + dx)),
        y: Math.max(-0.75, Math.min(0.25, dragStart.initial.y + dy)),
      });
    } else {
      const nextScale = Math.max(0.4, Math.min(1.6, dragStart.initial.scale + dx * 1.5));
      onOverlayTransformChange({
        ...dragStart.initial,
        scale: nextScale,
      });
    }
  }

  function handlePointerUp() {
    if (dragMode) {
      dragMode = null;
      dragStart = null;
    }
    if (pressedPointerPitch !== null) {
      onKeyRelease?.(pressedPointerPitch);
      pressedPointerPitch = null;
    }
  }

  function handleWheel(e: WheelEvent) {
    if (!editLayout || !onOverlayTransformChange) return;
    e.preventDefault();
    const delta = e.deltaY < 0 ? 0.04 : -0.04;
    onOverlayTransformChange({
      ...overlayTransform,
      scale: Math.max(0.4, Math.min(1.6, overlayTransform.scale + delta)),
    });
  }

  // Smooth hover / target collision pulse loop
  $effect(() => {
    cancelAnimationFrame(rafId);
    const hasTargets = targetNotes.length > 0 || targetNote !== null;
    if (hoveredNotes.length === 0 && !hasTargets) {
      animPhase = 0;
      return;
    }

    const tick = (now: number) => {
      animPhase = 0.5 + 0.5 * Math.sin(now / 180);
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  });

  onDestroy(() => {
    cancelAnimationFrame(rafId);
  });

  $effect(() => {
    if (!canvasEl) return;
    const ctx = canvasEl.getContext('2d');
    if (!ctx) return;

    const width = canvasEl.width;
    const height = canvasEl.height;
    const { kbdY, kbdHeightUniform } = getLayout(width, height);
    const pulse = animPhase;
    const s = overlayTransform.scale || 1;

    ctx.clearRect(0, 0, width, height);
    ctx.save();
    ctx.translate(width * (0.5 + overlayTransform.x), kbdY + overlayTransform.y * height);
    ctx.scale(width * s, width * s);
    ctx.translate(-0.5, 0);

    const targets = targetNotes.length > 0 ? targetNotes : targetNote !== null ? [targetNote] : [];
    const getTargetFingerForPitch = (pitch: number): number | null => {
      const idx = targets.indexOf(pitch);
      if (idx === -1) return null;
      if (targetFingers[idx] !== undefined) return targetFingers[idx];
      return idx === 0 ? targetFinger : null;
    };

    if (!hideKeyboard) {
      const { totalKeys, startMidi } = config;
      const endMidi = startMidi + totalKeys - 1;
      const whiteKeys = getWhiteKeys(config);
      const whiteKeyWidth = 1 / Math.max(1, whiteKeys.length);

      // White keys
      whiteKeys.forEach((pitch, idx) => {
        const x = idx * whiteKeyWidth;
        const isActive = activeNotes.includes(pitch);
        const isTarget = targets.includes(pitch);
        const isHovered = hoveredNotes.includes(pitch);
        const isTargetCollision = isTarget && isHovered;
        const fingerLabel = getTargetFingerForPitch(pitch);

        ctx.save();
        if (isActive) {
          ctx.fillStyle = velocityToGreen(activeVelocities[pitch] ?? 100, false);
        } else if (isTarget) {
          ctx.fillStyle = isTargetCollision
            ? `rgba(249, 115, 22, ${0.65 + pulse * 0.25})`
            : 'rgba(239, 68, 68, 0.85)';
        } else if (isHovered) {
          ctx.fillStyle = `rgba(253, 224, 71, ${0.55 + pulse * 0.35})`;
        } else {
          ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
        }

        ctx.fillRect(x, 0, whiteKeyWidth, kbdHeightUniform);

        if (isTargetCollision) {
          ctx.shadowColor = '#22c55e';
          ctx.shadowBlur = 10 + pulse * 6;
          ctx.strokeStyle = '#22c55e';
          ctx.lineWidth = (3 + pulse * 2) / width;
          ctx.strokeRect(x, 0, whiteKeyWidth, kbdHeightUniform);
        } else if (isHovered) {
          ctx.shadowColor = 'rgba(250, 204, 21, 0.8)';
          ctx.shadowBlur = 6 + pulse * 4;
          ctx.strokeStyle = '#eab308';
          ctx.lineWidth = (2 + pulse) / width;
          ctx.strokeRect(x, 0, whiteKeyWidth, kbdHeightUniform);
        } else {
          ctx.strokeStyle = 'rgba(20, 20, 20, 0.45)';
          ctx.lineWidth = 1.2 / width;
          ctx.strokeRect(x, 0, whiteKeyWidth, kbdHeightUniform);
        }
        ctx.restore();

        // Labels (C notes, or target key)
        if (showLabels && (pitch % 12 === 0 || isTarget)) {
          ctx.fillStyle = isTarget || isActive ? '#ffffff' : '#141414';
          ctx.font = `bold ${Math.max(9, Math.min(13, whiteKeyWidth * width * 0.45)) / width}px monospace`;
          ctx.textAlign = 'center';
          const label = isTarget && fingerLabel ? `${midiToNoteName(pitch)} (${fingerLabel})` : midiToNoteName(pitch);
          ctx.fillText(label, x + whiteKeyWidth / 2, kbdHeightUniform * 0.88);
        }
      });

      // Black keys
      let whiteIdx = 0;
      for (let pitch = startMidi; pitch <= endMidi; pitch++) {
        if (isBlackKey(pitch)) {
          const x = whiteIdx * whiteKeyWidth - whiteKeyWidth * 0.3;
          const bw = whiteKeyWidth * 0.6;
          const bh = kbdHeightUniform * 0.62;
          const isActive = activeNotes.includes(pitch);
          const isTarget = targets.includes(pitch);
          const isHovered = hoveredNotes.includes(pitch);
          const isTargetCollision = isTarget && isHovered;
          const fingerLabel = getTargetFingerForPitch(pitch);

          ctx.save();
          if (isActive) {
            ctx.fillStyle = velocityToGreen(activeVelocities[pitch] ?? 100, true);
          } else if (isTarget) {
            ctx.fillStyle = isTargetCollision
              ? `rgba(249, 115, 22, ${0.75 + pulse * 0.2})`
              : '#dc2626';
          } else if (isHovered) {
            ctx.fillStyle = `rgba(234, 179, 8, ${0.7 + pulse * 0.25})`;
          } else {
            ctx.fillStyle = '#141414';
          }

          ctx.fillRect(x, 0, bw, bh);

          if (isTargetCollision) {
            ctx.shadowColor = '#22c55e';
            ctx.shadowBlur = 10 + pulse * 6;
            ctx.strokeStyle = '#22c55e';
            ctx.lineWidth = (3 + pulse * 2) / width;
            ctx.strokeRect(x, 0, bw, bh);
          } else if (isHovered) {
            ctx.strokeStyle = '#facc15';
            ctx.lineWidth = (1.8 + pulse) / width;
            ctx.strokeRect(x, 0, bw, bh);
          }
          ctx.restore();

          if (showLabels && isTarget && fingerLabel) {
            ctx.fillStyle = '#ffffff';
            ctx.font = `bold ${10 / width}px monospace`;
            ctx.textAlign = 'center';
            ctx.fillText(`${fingerLabel}`, x + bw * 0.5, kbdHeightUniform * 0.52);
          }
        } else {
          whiteIdx++;
        }
      }
    }

    // Hand landmarks in identical calibrated coordinate space + chord highlighting
    if (handResults?.multiHandLandmarks?.length) {
      const chordMatchedTips: Array<{ x: number; y: number; pitch: number }> = [];

      handResults.multiHandLandmarks.forEach((rawLandmarks, handIndex) => {
        const landmarks = calibration
          ? rawLandmarks.map((p) => mapCameraToKeyboard(p, calibration, fineTune || undefined, lensK1))
          : rawLandmarks.map((p) => ({ x: p.x, y: p.y }));

        ctx.strokeStyle = handIndex === 0 ? '#22c55e' : '#06b6d4';
        ctx.lineWidth = 4 / width;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';

        ctx.beginPath();
        HAND_CONNECTIONS.forEach(([i, j]) => {
          const p1 = landmarks[i];
          const p2 = landmarks[j];
          ctx.moveTo(p1.x, p1.y * kbdHeightUniform);
          ctx.lineTo(p2.x, p2.y * kbdHeightUniform);
        });
        ctx.stroke();

        landmarks.forEach((p, idx) => {
          const isTip = [4, 8, 12, 16, 20].includes(idx);
          let tipPitch: number | null = null;
          if (isTip && p.x >= -0.02 && p.x <= 1.02 && p.y >= -0.1 && p.y <= 1.15) {
            tipPitch = getPitchFromPoint(
              Math.max(0, Math.min(1, p.x)),
              Math.max(0, Math.min(1, p.y)),
              config
            );
          }
          const isChordTargetTip = tipPitch !== null && targets.includes(tipPitch);

          if (isChordTargetTip && tipPitch !== null) {
            chordMatchedTips.push({ x: p.x, y: p.y * kbdHeightUniform, pitch: tipPitch });
          }

          ctx.save();
          if (isChordTargetTip) {
            ctx.shadowColor = '#22c55e';
            ctx.shadowBlur = 10 + pulse * 6;
            ctx.fillStyle = '#22c55e';
            ctx.beginPath();
            ctx.arc(p.x, p.y * kbdHeightUniform, (8.5 + pulse * 1.5) / width, 0, Math.PI * 2);
            ctx.fill();
            ctx.strokeStyle = '#ffffff';
            ctx.lineWidth = 2 / width;
            ctx.stroke();
          } else {
            ctx.fillStyle = isTip ? '#ef4444' : '#ffffff';
            ctx.beginPath();
            ctx.arc(p.x, p.y * kbdHeightUniform, (isTip ? 6 : 3.5) / width, 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.restore();
        });
      });

      // Draw glowing chord-connector arc when multiple target chord fingertips are aligned
      if (targets.length > 1 && chordMatchedTips.length >= 2) {
        const sortedTips = [...chordMatchedTips].sort((a, b) => a.x - b.x);
        const allCovered = targets.every((t) => sortedTips.some((tip) => tip.pitch === t));
        ctx.save();
        ctx.strokeStyle = allCovered ? '#22c55e' : '#f97316';
        ctx.shadowColor = allCovered ? '#22c55e' : '#f97316';
        ctx.shadowBlur = 12;
        ctx.lineWidth = (allCovered ? 4 : 2.5) / width;
        ctx.setLineDash(allCovered ? [] : [6 / width, 4 / width]);
        ctx.beginPath();
        sortedTips.forEach((pt, i) => {
          if (i === 0) ctx.moveTo(pt.x, pt.y);
          else ctx.lineTo(pt.x, pt.y);
        });
        ctx.stroke();
        ctx.restore();
      }
    }

    // Draw move/scale bounding box & corner handle when in layout edit mode
    if (editLayout) {
      ctx.strokeStyle = '#2563eb';
      ctx.lineWidth = 2.5 / (width * s);
      ctx.setLineDash([8 / (width * s), 6 / (width * s)]);
      ctx.strokeRect(0, 0, 1, kbdHeightUniform);
      ctx.setLineDash([]);

      // Bottom-right scale handle
      const handleSize = 14 / (width * s);
      ctx.fillStyle = '#2563eb';
      ctx.fillRect(1 - handleSize / 2, kbdHeightUniform - handleSize / 2, handleSize, handleSize);
    }

    ctx.restore();
  });
</script>

<canvas
  bind:this={canvasEl}
  width={1280}
  height={720}
  onpointerdown={handlePointerDown}
  onpointermove={handlePointerMove}
  onpointerup={handlePointerUp}
  onpointerleave={handlePointerUp}
  onwheel={handleWheel}
  class="w-full h-full object-contain {editLayout
    ? 'pointer-events-auto cursor-move'
    : interactive && !hideKeyboard
      ? 'pointer-events-auto cursor-pointer'
      : 'pointer-events-none'}"
  aria-label="Interactive virtual piano keyboard"
></canvas>
