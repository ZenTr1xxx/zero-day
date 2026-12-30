# 3D Bulky CRT Terminal Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Wrap the existing `TerminalSim` mini-game inside a lightweight, mouse-reactive 3D 1980s mainframe CRT terminal with an integrated keyboard, convex glowing green glass screen, hardware reactions, and a state-preserving `3D / Flat` toggle.

**Architecture:** Procedural low-poly Three.js hardware (`crtChassis.ts`) + custom convex CRT glass shader (`crtGlassShader.ts`) rendered in a transparent `WebGLRenderer` (`pointer-events: none`) layered above a 1:1-scaled `CSS3DRenderer` hosting a single persistent `<TerminalSim />` React portal (`TerminalStage.tsx`). A depth-tested `NoBlending` alpha-cutout plane punches through the WebGL canvas inside the recessed bezel so the 3D hood and keyboard naturally occlude the live interactive DOM screen at every angle while keeping native inputs, Timing Lock, and `TacticalReticle` 100% functional.

**Tech Stack:** Vite 6 + React 19 + TypeScript 5.8 + Tailwind CSS v4 + `three` (lazy-loaded code-split chunk with `CSS3DRenderer`).

**Spec:** `docs/superpowers/specs/2026-12-30-3d-crt-terminal-design.md`

## Global Constraints

- Brand: `Zero Day`, 100% English UI copy inside the app.
- Live phosphor-green tokens: `--bg-void: #050B07`, `--bg-surface: #09140D`, `--accent: #22C55E`, `--accent-soft: #4ADE80`, `--core: #ECFFF2`, `--glow: 1.2`.
- `base: './'` in `vite.config.ts`; zero external `.glb` downloads.
- Zero `backdrop-filter: blur()` over animated canvases; zero `getBoundingClientRect()` or React `setState` inside `rAF`.
- DPR capped at `Math.min(window.devicePixelRatio || 1, 1.5)`; `shadowMap.enabled = false`; total triangle budget ≤ 8,000; all keyboard keycaps in one `InstancedMesh`.
- Pause `rAF` completely via `IntersectionObserver` (`rootMargin: '120px'`) and `document.hidden`; respect `prefers-reduced-motion: reduce`.
- OS cursor remains visible; `TacticalReticle` continues locking onto `[data-interactive="true"]` buttons inside the terminal.

## Review Focus

- **Mode switch & resize state persistence:** Toggling `[ 3D view ]` ↔ `[ Flat view ]` or resizing across `768px` mid-session must preserve operator name, stage, Timing Lock progress, and open report without unmounting `TerminalSim` (pinned in Task 5).
- **WebGL unavailability & `webglcontextlost`:** Missing WebGL or context loss must automatically switch to the Flat CRT fallback without blanking the screen or throwing uncaught errors (pinned in Task 4 & Task 5).
- **Scroll & Timing Lock ergonomics:** Moving the mouse or scrolling over the 3D stage must not trap page scroll when the screen isn't overflowing, and Timing Lock `Space`/`Enter`/click must stay centered and crisp (pinned in Task 1 & Task 4).
- **Mid-desktop (`768px–1099px`) clipping:** Narrow desktop windows must pull the Three.js camera back proportionally so the keyboard + `±9°` yaw rotation never clips horizontally (pinned in Task 4).
- **GPU & DOM resource cleanup:** Unmounting `TerminalCrt3D` (e.g., when switching to Flat view) must dispose every geometry, material, texture, observer, and WebGL context cleanly without leaving orphaned DOM nodes or leaking GPU memory (pinned in Task 2, 3, 4).

---

### Task 1: Install Three.js & Add Embedded CRT Mode + Hardware Callbacks to `TerminalSim`

**Files:**
- Modify: `package.json`
- Modify: `src/index.css`
- Modify: `src/components/TerminalSim.tsx`

**Interfaces:**
- Produces: `export type TerminalStage = 'auth' | 'target' | 'confirm' | 'timing' | 'outcome'` and `export interface TerminalSimProps { embedded?: boolean; onStageChange?: (stage: TerminalStage) => void; onInputFocusChange?: (focused: boolean) => void; onActivityPulse?: (intensity: number) => void; onKeyPress?: (code: string) => void; }`

- [ ] **Step 1: Install `three` and `@types/three`**
  Run: `npm install three && npm install -D @types/three`
- [ ] **Step 2: Add CRT screen background, slim phosphor scrollbar, and flat-CRT bezel classes to `src/index.css`**
  Add `.zd-crt-screen-bg`, `.zd-crt-screen-scroll`, and `.zd-crt-flat-chassis` using the `#050B07` / `#09140D` / `#22C55E` / `#4ADE80` / `#ECFFF2` tokens (zero `backdrop-filter`).
- [ ] **Step 3: Update `TerminalSim` in `src/components/TerminalSim.tsx`**
  Export `TerminalStage` and `TerminalSimProps`. Support `embedded` layout (fills `h-full w-full` with internal `.zd-crt-screen-scroll` and tighter spacing for `680 × 510`), fire `onStageChange`, `onInputFocusChange` (`onFocusCapture`/`onBlurCapture` on inputs), `onKeyPress(e.code)` on terminal keydown, and `onActivityPulse(intensity)` on Timing Lock hit (`0.6`), full lock (`1.0`), miss (`0.25`), and each patch control sealed (`0.7` / `1.0`).
- [ ] **Step 4: Verify TypeScript and production build**
  Run: `npm run build`
  Expected: `tsc --noEmit` and `vite build` exit 0.

---

### Task 2: Procedural 3D Vintage Mainframe CRT Hardware (`crtChassis.ts`)

**Files:**
- Create: `src/three/crtChassis.ts`

**Interfaces:**
- Produces: `export const CRT_SCREEN_WIDTH = 680`, `export const CRT_SCREEN_HEIGHT = 510`, `export interface CrtTerminalRig { rootGroup: THREE.Group; screenCenter: THREE.Vector3; bounceLight: THREE.PointLight; ledMaterial: THREE.MeshBasicMaterial; triggerKeyDip: (code: string) => void; updateKeyDips: (dt: number) => boolean; dispose: () => void; }`, `export function buildCrtTerminalRig(): CrtTerminalRig`

- [ ] **Step 1: Build procedural matte-plastic bump/roughness texture and `ZERO DAY` chin nameplate canvas texture**
  Generate 256×256 tileable subtle plastic grain `CanvasTexture` and low-contrast embossed nameplate `CanvasTexture` in memory.
- [ ] **Step 2: Construct 1980s DEC VT100 / IBM 3278 monitor housing & rear CRT bulge ("пузо")**
  Assemble rounded-corner front shell around the `680 × 510` aperture (`scale = 1 unit = 1 CSS px`), angled deep recessed inner bezel funnel (4 trapezoidal bevels catching green bounce light), stepped tapering rear CRT tube housing, side ventilation louver recesses, bottom-left nameplate, bottom-right glowing green power LED, and decorative ridged brightness dial.
- [ ] **Step 3: Construct integrated angled keyboard deck + single-`InstancedMesh` keycap array**
  Build angled wedge keyboard base with side vents and ~76 sculpted keycaps in one `InstancedMesh` (dark charcoal alphas + muted warm-grey function/modifier/numpad accents matching the approved render). Implement `triggerKeyDip(code)` mapping common key codes to rows/columns (with deterministic fallback index) and `updateKeyDips(dt)` smooth spring depression/return.
- [ ] **Step 4: Add `renderOrder = 1` depth-tested `NoBlending` alpha-cutout plane inside the screen aperture**
  Exact `680 × 510` plane recessed behind the front bezel lip (`opacity: 0, blending: THREE.NoBlending, depthTest: true, depthWrite: true`) so rear geometry is erased inside the aperture while front bezel and keyboard naturally occlude the `CSS3DRenderer` screen.
- [ ] **Step 5: Implement `dispose()` and verify `tsc --noEmit`**
  Dispose all geometries, materials, and procedural `CanvasTexture` instances. Run `npx tsc --noEmit`.

---

### Task 3: Convex Bulging 3D CRT Glass Dome Shader (`crtGlassShader.ts`)

**Files:**
- Create: `src/three/crtGlassShader.ts`

**Interfaces:**
- Consumes: `CRT_SCREEN_WIDTH`, `CRT_SCREEN_HEIGHT` from `src/three/crtChassis.ts`
- Produces: `export interface CrtGlassDome { mesh: THREE.Mesh; uniforms: CrtGlassUniforms; dispose: () => void; }`, `export function buildCrtGlassDome(width: number, height: number): CrtGlassDome`

- [ ] **Step 1: Build subdivided bulging convex `BufferGeometry` (`24 × 18`)**
  Displace vertex `z` outward using smooth superellipse bulge `z = bulge * (1 - u²)(1 - v²)` with gently tucked rounded CRT corners matching the inner bezel lip; recompute vertex normals for authentic curved glass reflections.
- [ ] **Step 2: Write lightweight custom GLSL vertex/fragment `ShaderMaterial` (`renderOrder = 2`, `transparent: true`, `depthWrite: false`)**
  Render: moving Fresnel & dual studio specular highlights across the curved normals, curved glass-rim dark vignette, faint horizontal scanline modulation, slow rolling refresh bar (`~6s`), subtle ≤2.5% phosphor hum, and `uPulse` rim bloom boost — cleanly frozen when `uReducedMotion > 0.5`.
- [ ] **Step 3: Verify `tsc --noEmit`**
  Run: `npx tsc --noEmit`.

---

### Task 4: Lazy-Loaded 3D CRT Scene Renderer (`TerminalCrt3D.tsx`)

**Files:**
- Create: `src/components/TerminalCrt3D.tsx`

**Interfaces:**
- Consumes: `buildCrtTerminalRig`, `CRT_SCREEN_WIDTH`, `CRT_SCREEN_HEIGHT` from `src/three/crtChassis.ts`; `buildCrtGlassDome` from `src/three/crtGlassShader.ts`; `TerminalStage` from `src/components/TerminalSim.tsx`
- Produces: `export interface CrtHardwareBridge { pulse: (intensity: number) => void; dipKey: (code: string) => void; }`, `export interface TerminalCrt3DProps { screenHostEl: HTMLDivElement; stageRef: React.RefObject<TerminalStage>; inputFocusedRef: React.RefObject<boolean>; bridgeRef: React.MutableRefObject<CrtHardwareBridge | null>; onWebGLFailure: () => void; }`, default export `TerminalCrt3D`

- [ ] **Step 1: Initialize `WebGLRenderer` (`alpha: true`, `pointer-events: none`, `shadowMap.enabled = false`, DPR ≤ 1.5) layered above `CSS3DRenderer` (`scale = 1.0`)**
  Mount `CSS3DObject(screenHostEl)` aligned to `rig.screenCenter`, add 3-point studio lighting + `rig.bounceLight`, and handle WebGL creation failure + `webglcontextlost` by invoking `onWebGLFailure()`.
- [ ] **Step 2: Implement responsive `ResizeObserver` camera framing (`768px–1440px+`)**
  Compute camera `z` dynamically from container width & height so `≥ 1100px` sits at nominal `1:1` CSS pixel distance and `768px–1099px` pulls back smoothly without clipping the chassis, keyboard, or `±9°` yaw sweep.
- [ ] **Step 3: Implement mouse-reactive damped rotation + gameplay comfort mode + `IntersectionObserver` / `document.hidden` pause**
  Track pointer across the stage container (`±9°` yaw / `±4.5°` pitch; right moves right, up tilts up), dampening to `±2.5° / ±1.5°` when `inputFocusedRef.current` is true and `±1°` centered when `stageRef.current === 'timing'`. Update glass shader uniforms (`uTime`, `uPulse`, `uReducedMotion`), phosphor bounce light decay, and `rig.updateKeyDips(dt)` inside `rAF` with zero React state updates and zero `getBoundingClientRect()` calls inside `rAF`.
- [ ] **Step 4: Full unmount disposal & type-check**
  Remove listeners, disconnect observers, detach `screenHostEl` cleanly (without destroying it), dispose rig/glass/renderer. Run `npx tsc --noEmit`.

---

### Task 5: Persistent Portal Orchestrator (`TerminalStage.tsx`) & `App.tsx` Integration

**Files:**
- Create: `src/components/TerminalStage.tsx`
- Modify: `src/App.tsx`

**Interfaces:**
- Consumes: `TerminalSim`, `TerminalStage` from `src/components/TerminalSim.tsx`; lazy `TerminalCrt3D` & `CrtHardwareBridge` from `src/components/TerminalCrt3D.tsx`
- Produces: `export function TerminalStage()`

- [ ] **Step 1: Build `TerminalStage` with single persistent portal host `screenHostEl`**
  Create one `HTMLDivElement` on mount (`className="h-full w-full"`), portal `<TerminalSim embedded={...} />` into it via `createPortal`, and move `screenHostEl` seamlessly between the 3D `CSS3DObject` and the Flat CRT bezel slot so toggling `[ 3D view ]` ↔ `[ Flat view ]` or crossing `768px` preserves 100% of terminal session state.
- [ ] **Step 2: Implement automatic desktop/WebGL detection, lazy `Suspense` loading, Flat CRT fallback, and quiet `[ 3D view / Flat view ]` toggle**
  Default to 3D on fine-pointer viewports `≥ 768px` with WebGL available; fall back cleanly to `.zd-crt-flat-chassis` on `< 768px`, coarse pointer, or WebGL failure. Include quiet monospace mode toggle below the monitor on capable desktops.
- [ ] **Step 3: Wire `TerminalStage` into `src/App.tsx` `#terminal` section**
  Replace `<TerminalSim />` in `src/App.tsx` with `<TerminalStage />`.
- [ ] **Step 4: Verify production build & code-splitting**
  Run: `npm run build`
  Expected: exits 0, `three` emits as a separate lazy-loaded chunk in `dist/assets/`.

---

### Task 6: Live Browser Visual, Interactive & Performance Verification

- [ ] **Step 1: Start local preview server (`IsDaemon: true`) and inspect in browser subagent**
  Verify on desktop (`1280px`), mid-desktop (`900px`), and mobile (`390px`):
  - 3D vintage mainframe terminal silhouette, integrated keyboard, convex glowing green glass screen, zero clipping.
  - Mouse movement gently rotates the 3D terminal right/left/up/down.
  - Full interactive playthrough (`auth` → `target [1-3]` → `[Y/n]` → `Timing Lock` → `[ report ]` → `[ patch ]` → `[ new target ]`), confirming typing dips 3D keys and Timing Lock stabilizes smoothly.
  - Toggling `[ Flat view ]` ↔ `[ 3D view ]` mid-session preserves operator name & stage.
  - Zero console errors or WebGL warnings.
- [ ] **Step 2: Fix any visual/proportion/alignment tweaks found during browser inspection, re-verify `npm run build`, and commit cleanly.**
