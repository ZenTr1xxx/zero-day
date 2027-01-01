# Buffer Matrix, Terminal CRT Shutter, Faster Fracture & Reticle Smoothness Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the boring Timing Lock & `guest`/`[Y/n]` terminal flow with a blinking `start` prompt + guaranteed-solvable `Buffer Matrix` hex mini-game, move the parting CRT shutter onto the terminal screen on scroll-into-center, make Hero lightning strike twice as often, and eliminate Firefox/Zen hover-lock jitter on `TacticalReticle`.

**Architecture:** Extract pure puzzle generation and sequence evaluation into `src/utils/bufferMatrix.ts` and render the board in `src/components/BufferMatrixGame.tsx`, keeping `TerminalSim.tsx` focused on stage orchestration (`start → target → matrix → outcome`). Scope the parting CRT shutter inside `screenHostEl` via `CrtScreenShutter` (`IntersectionObserver` one-shot) so both 3D CRT and Flat CRT clip it naturally. Rebuild `TacticalReticle`'s corner brackets with pure CSS DOM geometry and kink-free matched damped springs.

**Tech Stack:** Vite 6, React 19, TypeScript 5.8, Tailwind CSS v4, Three.js (`CSS3DRenderer` + `WebGLRenderer`), pure Canvas 2D, Node 22 (`--experimental-strip-types` for unit checks).

**Spec:** [`docs/superpowers/specs/2027-01-01-buffer-matrix-and-polish-design.md`](../specs/2027-01-01-buffer-matrix-and-polish-design.md)

## Global Constraints
- Live palette: Void `#050B07`, Surface `#09140D`, Accent `#22C55E` (`34, 197, 94`), Soft `#4ADE80`, Core `#ECFFF2`, Primary `#EBF4EE`, Muted `#96AD9E`, `--glow: 1.2`.
- 100% English copy across UI, terminal, and metadata.
- `screenHostEl` fixed size in 3D CRT: `680×510px` (`~632×430px` usable below header) — zero internal desktop scrollbars on `'start'`, `'target'`, or `'matrix'`.
- `≥ 44px` tap targets on mobile Flat CRT (`< 640px`).
- Never use `ctx.shadowBlur` in loops, `getBoundingClientRect()` in `rAF`, `backdrop-filter: blur()`, or React `setState` per animation frame.
- Respect `prefers-reduced-motion: reduce`.
- Keep native OS cursor visible (`@media (pointer: fine)` only).
- `npm run build` (`tsc --noEmit && vite build`) must pass with zero errors.

## Review Focus
1. **Unreachable/trapped matrix path during generation:** Random alternating walks can revisit cells or stall; generator must retry cleanly and mathematically guarantee `solutionPath` contains all target sequences contiguously within `bufferSize`.
2. **Overlapping suffix sequence progress & premature failure:** If a player picks `1C, BD` and sequence is `1C, BD, 55`, then picks `1C` (breaks partial match), progress must accurately fall back to `1` (the trailing `1C` matches prefix index 0), and a sequence must only be marked `failed` when `remainingSlots < (seq.length - currentProgress)`.
3. **Timer fairness & cleanup on reset/unmount:** `TRACE` countdown must stay paused until the first cell click/pick, pause cleanly when `document.hidden` is true, and clear `rAF` / timers on reset, skip, or unmount.
4. **Anchor-jump `#terminal` & short viewports `< 640px` height:** `rootMargin: '-22% 0px -22% 0px'` alone can miss triggers on very short viewports; pair with a scroll/resize fallback that triggers when intersection ratio `>= 0.55` OR viewport center lies within element bounds.
5. **Typing capture on `'start'` without breaking page scroll or `ScopeForm`:** Unfocused desktop ASCII letter capture (`a–z`) must ignore `Space`, `Tab`, `Enter`, arrows, Ctrl/Meta/Alt shortcuts, and events originating inside inputs/textareas/selects/contentEditable.

---

### Task 1: Pure `BufferMatrix` Engine (`src/utils/bufferMatrix.ts`)

**Files:**
- Create: `src/utils/bufferMatrix.ts`
- Test (scratch, outside `src/` so `tsc --noEmit` stays clean without `@types/node`): run via `node --experimental-strip-types`

**Interfaces:**
- Consumes: `TerminalTarget['id']` (`'bank-core' | 'ecom-api' | 'logistics-vpn'`) from `src/data/content.ts`.
- Produces:
  - `HEX_ALPHABET: readonly string[]` (`['1C', 'BD', '55', 'E9', '7A', 'FF']`)
  - `export interface MatrixConfig { size: number; bufferSize: number; timeLimitSec: number; sequenceLengths: readonly number[]; difficultyLabel: 'MEDIUM' | 'HARD' | 'EXPERT'; }`
  - `export const MATRIX_CONFIGS: Record<'bank-core' | 'ecom-api' | 'logistics-vpn', MatrixConfig>`
  - `export interface MatrixCoord { row: number; col: number }`
  - `export interface MatrixSequence { id: string; label: string; bytes: string[] }`
  - `export interface BufferPuzzle { targetId: 'bank-core' | 'ecom-api' | 'logistics-vpn'; size: number; bufferSize: number; timeLimitSec: number; difficultyLabel: MatrixConfig['difficultyLabel']; grid: string[][]; sequences: MatrixSequence[]; solutionPath: MatrixCoord[] }`
  - `export type SequenceStatus = 'pending' | 'partial' | 'matched' | 'failed'`
  - `export interface SequenceEvaluation { id: string; status: SequenceStatus; progress: number }`
  - `export function generateBufferPuzzle(targetId: 'bank-core' | 'ecom-api' | 'logistics-vpn', rng?: () => number): BufferPuzzle`
  - `export function evaluateSequences(buffer: readonly string[], sequences: readonly MatrixSequence[], remainingSlots: number): SequenceEvaluation[]`
  - `export function getAvailableMoves(size: number, axis: 'row' | 'col', activeIndex: number, usedKeys: ReadonlySet<string>): MatrixCoord[]`
  - `export function coordKey(row: number, col: number): string`

- [ ] **Step 1: Write unit verification script in artifact scratch directory** covering 1,000 generated puzzles per target (`bank-core`, `ecom-api`, `logistics-vpn`), checking strict row→col alternation starting on row `0`, unique coordinates, in-bounds indices, contiguous presence of every target sequence inside the hidden path byte stream, no duplicate sequences, no all-identical-byte sequences, overlapping suffix fallback in `evaluateSequences`, premature-failure boundary, and `getAvailableMoves`.
- [ ] **Step 2: Run the verification script to confirm failure** (`Cannot find module`).
- [ ] **Step 3: Implement `src/utils/bufferMatrix.ts`** with exact configs:
  - `'bank-core'`: `size: 6, bufferSize: 8, timeLimitSec: 30, sequenceLengths: [2, 3, 4], difficultyLabel: 'EXPERT'`
  - `'ecom-api'`: `size: 5, bufferSize: 7, timeLimitSec: 25, sequenceLengths: [2, 3], difficultyLabel: 'MEDIUM'`
  - `'logistics-vpn'`: `size: 5, bufferSize: 8, timeLimitSec: 28, sequenceLengths: [2, 3, 3], difficultyLabel: 'HARD'`
  Place non-trivial byte runs along a valid alternating walk (with retry loop up to 200 attempts + deterministic fallback), embed sequences as contiguous slices (allowing overlap up to 1 byte so 2+3+4=9 fits cleanly inside 8 slots for `bank-core`!), and fill remaining grid cells uniformly from `HEX_ALPHABET`.
- [ ] **Step 4: Run the verification script to confirm PASS** across 3,000 puzzles + all edge cases.

### Task 2: `BufferMatrixGame` Component (`src/components/BufferMatrixGame.tsx`)

**Files:**
- Create: `src/components/BufferMatrixGame.tsx`

**Interfaces:**
- Consumes: `BufferPuzzle`, `coordKey`, `evaluateSequences`, `getAvailableMoves` from `../utils/bufferMatrix`.
- Produces:
  - `export interface BufferMatrixResult { matchedCount: number; totalCount: number; reason: 'complete' | 'partial' | 'auto-skip'; bufferUsed: number }`
  - `export function BufferMatrixGame(props: { puzzle: BufferPuzzle; targetName: string; onComplete: (result: BufferMatrixResult) => void; onReset: () => void; onBackToTargets: () => void; onActivityPulse?: (intensity: number) => void; onKeyPress?: (code: string) => void }): JSX.Element`

- [ ] **Step 1: Build `BufferMatrixGame.tsx`** with:
  - Top bar: `BUFFER` fixed-width slots (`[ 1C ] [ -- ] ...`) + `TRACE` countdown (`25.0s` / `scaleX` bar mutated directly via `rAF`, starting strictly on first move, pausing on `document.hidden`).
  - Side-by-side desktop CRT layout (`flex-col sm:flex-row`) sized so `6×6` matrix (`40px` square cells, `4px` gap → `260px` total) and `5×5` (`44px` cells, `5px` gap → `240px`) sit cleanly beside `SEQUENCES` + action controls inside `632×430px` with zero overflow/scrollbars; mobile Flat CRT scales cells to `min-h-[44px]`.
  - Visual cues: active row or active column softly backlit with green band, available cells crisp clickable borders, consumed cells dimmed with subtle strike/hollow dot, sequence bytes highlighting matched prefixes live, `✓` core glow when matched, `×` muted when impossible.
  - Keyboard control: Arrow keys move cursor focus across available cells in active row/col, `Enter`/`Space` picks focused cell, `R` resets matrix, `Escape` invokes auto-skip.
  - End states: all matched → `~700ms` completion banner (`ACCESS_PATH_CONFIRMED`) → `onComplete({ ..., reason: 'complete' })`; buffer full or timer expired with `>= 1` match → `~650ms` banner (`PARTIAL BREACH`) → `onComplete({ ..., reason: 'partial' })`; `0` matches → inline `TRACE EXHAUSTED — 0/Y MATCHED` with `[ Retry matrix ]` and `[ Open brief anyway ]` (zero dead-ends).
  - Respect `prefers-reduced-motion` (shorten/skip cascade delays).

### Task 3: Terminal Flow Refactor, In-Screen CRT Shutter & `App.tsx` / `TerminalCrt3D.tsx`

**Files:**
- Modify: `src/components/CrtBoot.tsx` (replace full-viewport `CrtBoot` with scoped `CrtScreenShutter` using `absolute inset-0`)
- Modify: `src/App.tsx` (remove full-viewport `<CrtBoot />`, trigger Hero `bootSettled` cleanly on mount)
- Modify: `src/components/TerminalStage.tsx` (track `shutterState: 'armed' | 'playing' | 'done'` via `IntersectionObserver` with `rootMargin: '-22% 0px -22% 0px'`, `threshold: 0.35` + short-viewport/anchor-jump fallback; pass to `TerminalSim`; mount `CrtScreenShutter` inside `screenHostEl`; update caption)
- Modify: `src/components/TerminalSim.tsx` (new `TerminalStage = 'start' | 'target' | 'matrix' | 'outcome'`; remove `auth`, `guest`, `Continue`, `operatorName`, `[Y/n]`, and Timing Lock; hide multi-line log on `'start'`/`'target'`/`'matrix'`; blinking block cursor + desktop letter capture + `start`/`print start` parser + `[ START ]` CTA on `'start'`; difficulty metadata in `1→2→3` order on `'target'`; mount `BufferMatrixGame` on `'matrix'`; show `Session: zeroday@ops` and `Matched: X/Y daemons` on `'outcome'`)
- Modify: `src/components/TerminalCrt3D.tsx` (`stage === 'matrix'` stabilizes 3D tilt near `0°`)
- Modify: `src/index.css` (add `.zd-cursor-blink` step animation + ensure reduced-motion disables cursor blink and handles `.crt-shutter-screen` fade)

- [ ] **Step 1: Update `src/components/CrtBoot.tsx`** to export `CrtScreenShutter({ active, onOpened }: { active: boolean; onOpened: () => void })` using `absolute inset-0 z-40` inside the CRT aperture, dark `#030805` curtain while idle/armed, exact ignition spark → razor line → two parting shutters with green ionization trails & `2px #ECFFF2` scan-edges once `active` turns `true`, `onAnimationEnd` + `1150ms` fallback timer, and reduced-motion fade.
- [ ] **Step 2: Update `src/App.tsx`** removing `<CrtBoot />` and setting `bootSettled = true` via `requestAnimationFrame` / short `120ms` timer so Hero `CALIBRATING → SIGNAL LOCKED` scrambles cleanly right on arrival.
- [ ] **Step 3: Update `src/components/TerminalStage.tsx` & `src/components/TerminalCrt3D.tsx`** to trigger `CrtScreenShutter` once when terminal scrolls into center band, pulse hardware bezel LED when opened, update caption to `Move cursor to tilt 3D terminal · auto-stabilizes while typing or breaching`, and stabilize tilt on `stage === 'matrix'`.
- [ ] **Step 4: Update `src/components/TerminalSim.tsx`** implementing `'start'`, `'target'` (`1 → 2 → 3` with `EXPERT`/`MEDIUM`/`HARD` metadata), `'matrix'` (`BufferMatrixGame`), and `'outcome'` (`Session: zeroday@ops`, scaled risk on partial breach, `Matched: X/Y daemons` / `auto-run`, existing `[ report ] / [ patch ] / [ new target ]`).
- [ ] **Step 5: Update `src/index.css`** for `.zd-cursor-blink` and confirm shutter CSS rules work cleanly inside `absolute inset-0`.

### Task 4: Faster Hero Lightning (`src/canvas/PerimeterFracture.tsx`)

**Files:**
- Modify: `src/canvas/PerimeterFracture.tsx`

- [ ] **Step 1: Tune fracture timing constants** to `CRACK_ZIP_SEC = 0.42`, `CRACK_HOLD_SEC = 0.38`, `HEAL_TOTAL_SEC = 0.62`, initial `calmDuration = 0.45`, loop `calmDuration = 0.38 + Math.random() * 0.37` (total cycle `~1.8–2.2s`).

### Task 5: Smooth Firefox/Zen `TacticalReticle` Fix (`src/components/TacticalReticle.tsx` + math check)

**Files:**
- Modify: `src/components/TacticalReticle.tsx`

- [ ] **Step 1: Run a Node math check** comparing old kinked `velSqueeze` vs new smoothstep-attenuated `velSqueeze` and matched `zeta = 0.60, omegaN = 0.28` / `zeta = 0.72, omegaN = 0.30` springs across 60fps, 120fps, and dropped-frame `dt = 0.033s`.
- [ ] **Step 2: Rewrite `TacticalReticle.tsx` rendering & loop**:
  - Replace 5 nested `overflow-visible` SVGs + 10 `<path>` CSS `transition-opacity`/`transition-colors` nodes with crisp pure CSS DOM corner L-brackets (`border-t`/`border-l`, static subtle `box-shadow` glow) and a 2-bar CSS center `+`.
  - Keep `will-change: transform` strictly on the outer moving wrapper (drop excessive nested `will-change` and drop CSS `transition-colors` on rotating container; swap bright core state with GPU-friendly `opacity` crossfade or direct class).
  - Replace sharp `freeWeight = Math.max(0, 1 - hoverFactor)` with smoothstep `const u = Math.min(1, Math.max(0, hoverFactor)); const freeWeight = 1 - u * u * (3 - 2 * u);`.
  - Tune matched silky springs (`ANGLE_IN_SPRING` & `HOVER_IN_SPRING`: `createZetaSpring(0.60, 0.28)`; `ANGLE_OUT_SPRING` & `HOVER_OUT_SPRING`: `createZetaSpring(0.72, 0.30)`), clamping `dt <= 0.033`.
  - Remove synchronous `elementFromPoint()` listeners from `pointerdown`, `pointerup`, and `click`; keep `elementFromPoint()` throttled strictly to `scroll` and `wheel`.

### Task 6: Build, Live Browser Verification & Report

- [ ] **Step 1: Run `npm run build`** (`tsc --noEmit && vite build`) and verify zero errors/warnings.
- [ ] **Step 2: Start local dev/preview server (`IsDaemon: true`)** and inspect with `browser` subagent at desktop (`1280×800`, `1440×900`) and mobile (`390×844`):
  - No full-page boot shutter on load; Hero `SIGNAL LOCKED` resolves cleanly; `PerimeterFracture` strikes briskly.
  - Scroll down to `#terminal`; confirm CRT shutter opens inside the screen and settles on blinking `start` prompt.
  - Test typing `start` / `print start` / invalid command / clicking `[ START ]`, plus verifying `Bank Core` (`6×6`) fits cleanly inside the 3D CRT without scrollbars.
  - Play through `Buffer Matrix` (partial match, reset, skip, full outcome report/patch flow).
  - Hover interactive links/buttons and verify zero console errors and clean reticle visual geometry.
- [ ] **Step 3: Report results clearly** (including asking the user to confirm the reticle feel on Zen Browser since Gecko rendering cannot be fully reproduced in headless Chromium, plus keeping the post-build Stitch Loop offer brief).
