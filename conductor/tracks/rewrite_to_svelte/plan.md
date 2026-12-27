# Plan: GlassPiano Rewrite (Svelte Migration)

## Objective
Rewrite the GlassPiano application using Svelte to improve performance (no virtual DOM), remove unused dependencies (`@google/genai`, `express`), and configure the build for GitHub Pages deployment.

## Key Changes
1.  **Framework Switch**: React 19 -> Svelte 5.
2.  **Dependency Cleanup**: Remove `express`, `@google/genai`, `framer-motion`, `lucide-react`. Add `svelte`, `lucide-svelte`, `svelte-motion` (or native transitions).
3.  **Build Target**: Configure Vite to build to `../GlassPiano_gh-pages`.
4.  **Component Migration**: Port all React components to Svelte files.

## Phase 1: Environment Setup & Cleanup [checkpoint: 3bec600]
- [x] **Clean Dependencies**: Remove React, Express, GenAI, and related types/plugins from `package.json`. (223358a)
- [x] **Install Svelte**: Add `svelte`, `@sveltejs/vite-plugin-svelte`, `svelte-check`, `tslib`, `typescript`. (595b86d)
- [x] **Install Replacements**: Add `lucide-svelte` (icons). (794a132)
- [x] **Configure Vite**: Update `vite.config.ts` to use Svelte plugin and set `outDir` to `../GlassPiano_gh-pages`. (a3dbace)
- [x] **Update TSConfig**: Configure `tsconfig.json` for Svelte. (88ff822)
- [x] **Update Entry Point**: Rewrite `index.html` and `src/main.ts` for Svelte. (1cebb00)

## Phase 2: Core Services & Types
- [~] **Migrate Types**: Ensure `src/types.ts` is framework-agnostic (it likely is).
- [ ] **Migrate Services**: Verify `midiService.ts`, `mediapipeConfig.ts`, and `vision/` services work as-is or refactor to use Svelte Stores if needed.

## Phase 3: Component Migration
- [ ] **CameraView**: Port `CameraView.tsx` -> `CameraView.svelte`. Handle MediaPipe initialization in `onMount`.
- [ ] **NotationView**: Port `NotationView.tsx` -> `NotationView.svelte`. Use `onMount` for OSMD.
- [ ] **Overlays**:
    - [ ] `CalibrationOverlay.svelte`
    - [ ] `KeyboardOverlay.svelte`
    - [ ] `CalibrationAdjuster.svelte`
- [ ] **Wizards & Settings**:
    - [ ] `CalibrationWizard.svelte`
    - [ ] `MidiSelector.svelte`
    - [ ] `KeyboardSettings.svelte`
- [ ] **Main App**: Port `App.tsx` -> `App.svelte`. Replace `useState`/`useEffect` with Svelte reactivity (`let`, `$:`, `onMount`). Replace `framer-motion` with Svelte transitions.

## Phase 4: Verification & Build
- [ ] **Lint & Type Check**: Run `svelte-check`.
- [ ] **Build**: Run `npm run build` and verify output in `../GlassPiano_gh-pages`.
- [ ] **Test**: Verify core functionality (MIDI connection, Camera feed, Calibration logic).

## Notes
- **Styling**: TailwindCSS is already installed and configured. It works natively with Svelte.
- **State Management**: `App.tsx` has a lot of local state. In Svelte, we can keep this in `App.svelte` or move complex logic (like calibration state machine) to a separate `calibration.store.ts` if it gets too messy.
- **Icons**: `lucide-react` -> `lucide-svelte`. Usage is almost identical.
- **Animations**: `motion/react` -> Svelte `transition:fade`, `transition:slide`.

## Server/Extension Note
The user mentioned a VS Code extension will act as the server. This implies the client logic remains purely client-side (browser APIs) and doesn't need a Node backend in this repo.
