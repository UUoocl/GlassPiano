# Specification: GlassPiano Rewrite (Svelte Migration)

## 1. Goal
The primary objective is to migrate the GlassPiano frontend from React 19 to Svelte 5. This migration aims to improve runtime performance by eliminating the virtual DOM, reduce bundle size by removing unnecessary dependencies, and streamline the development workflow.

## 2. Requirements

### 2.1 Framework & Core Tools
- **Framework**: Svelte 5 (using runes for reactivity).
- **Language**: TypeScript (standardizing on framework-agnostic services).
- **Build Tool**: Vite (configured for GitHub Pages deployment).
- **Styling**: TailwindCSS (retaining existing configuration).

### 2.2 Dependency Updates
- **Remove**: `react`, `react-dom`, `@types/react`, `@types/react-dom`, `framer-motion`, `lucide-react`, `express`, `@google/genai`.
- **Add**: `svelte`, `@sveltejs/vite-plugin-svelte`, `svelte-check`, `lucide-svelte`, `svelte-motion` (or native Svelte transitions).

### 2.3 Component Migration
All existing React components must be ported to Svelte components (`.svelte` files):
- `App.tsx` -> `App.svelte`
- `CameraView.tsx` -> `CameraView.svelte`
- `NotationView.tsx` -> `NotationView.svelte`
- `CalibrationOverlay.tsx` -> `CalibrationOverlay.svelte`
- `KeyboardOverlay.tsx` -> `KeyboardOverlay.svelte`
- `CalibrationAdjuster.tsx` -> `CalibrationAdjuster.svelte`
- `CalibrationWizard.tsx` -> `CalibrationWizard.svelte`
- `MidiSelector.tsx` -> `MidiSelector.svelte`
- `KeyboardSettings.tsx` -> `KeyboardSettings.svelte`

### 2.4 Service & Logic Preservation
The core logic for MIDI processing, MediaPipe integration, and OSMD synchronization must remain functional. Services in `src/services/` should be framework-agnostic where possible.

### 2.5 Build & Deployment
- The build output must be directed to `../GlassPiano_gh-pages` to facilitate deployment via GitHub Pages.

## 3. Success Criteria
- The application builds successfully without React or Express dependencies.
- Core functionality (MIDI, Camera feed, Calibration, Notation rendering) is parity with the React version.
- Performance metrics (especially latency) are equal to or better than the React version.
- The build correctly outputs to the specified directory.
