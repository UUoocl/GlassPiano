<script lang="ts">
  import { onMount, onDestroy } from 'svelte';
  import { OpenSheetMusicDisplay } from 'opensheetmusicdisplay';
  import { OSMDSyncManager } from '../services/osmdSync';

  interface Props {
    xmlUrl?: string;
    xmlContent?: string;
    currentNoteIndex: number;
    isFingerOver: boolean;
  }

  let { xmlUrl = '', xmlContent = '', currentNoteIndex, isFingerOver }: Props = $props();

  let containerEl: HTMLDivElement | undefined = $state();
  let osmd: OpenSheetMusicDisplay | null = null;
  let syncManager = new OSMDSyncManager();
  let error = $state<string | null>(null);
  let isLoaded = $state(false);
  let resizeObserver: ResizeObserver | null = null;

  async function loadScore(source: string) {
    if (!containerEl || !source) return;
    try {
      error = null;
      isLoaded = false;
      syncManager = new OSMDSyncManager();

      if (!osmd) {
        osmd = new OpenSheetMusicDisplay(containerEl, {
          autoResize: true,
          drawTitle: false,
          followCursor: true,
        });
      }

      await osmd.load(source);
      osmd.render();
      osmd.cursor.show();
      isLoaded = true;
    } catch (err) {
      console.error('Failed to load MusicXML:', err);
      error = 'Failed to render sheet music. Please check the MusicXML/MIDI source.';
    }
  }

  onMount(() => {
    if (containerEl) {
      resizeObserver = new ResizeObserver(() => {
        if (osmd && isLoaded) {
          try {
            osmd.render();
          } catch {
            // Ignore transient resize errors
          }
        }
      });
      resizeObserver.observe(containerEl);
    }
  });

  onDestroy(() => {
    resizeObserver?.disconnect();
  });

  $effect(() => {
    const source = xmlContent || xmlUrl;
    if (source && containerEl) {
      loadScore(source);
    }
  });

  $effect(() => {
    if (osmd && isLoaded && osmd.cursor) {
      const cursor = osmd.cursor;
      syncManager.syncCursor(cursor as any, currentNoteIndex);
      syncManager.updateNoteColor(cursor as any, isFingerOver);

      if (containerEl) {
        const offset = syncManager.getVerticalOffset(cursor as any, containerEl);
        if (offset !== null) {
          containerEl.scrollTo({
            top: Math.max(0, offset - 40),
            behavior: 'smooth',
          });
        }
      }
    }
  });
</script>

<div class="w-full h-full bg-white relative overflow-y-auto overflow-x-hidden">
  {#if error}
    <div class="absolute inset-0 flex items-center justify-center bg-white/95 z-10 p-6 text-center">
      <p class="text-red-600 font-medium text-sm">{error}</p>
    </div>
  {/if}
  <div bind:this={containerEl} class="w-full min-h-full p-2" id="osmd-container"></div>
</div>
