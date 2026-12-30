# Zero Day — 3D Bulky CRT Terminal Design Specification

**Date:** 2026-12-30  
**Status:** Approved  
**Target Area:** `#terminal` section in [`src/App.tsx`](../../../src/App.tsx) wrapping [`src/components/TerminalSim.tsx`](../../../src/components/TerminalSim.tsx)

---

## 1. Intent & Why

Zero Day's signature interactive centerpiece is the `zeroday@ops` Red Team terminal mini-game (`auth` → `target [1-3]` → `[Y/n]` → `Timing Lock` → `[ report ] / [ patch ] / [ new target ]`). Currently, it renders as a flat bordered rectangle (`.zd-console`).

Replacing that flat container with a **real 3D bulky vintage CRT mainframe terminal with an integrated keyboard** turns the mini-game into a tactile physical artifact on the page:
- Visitors immediately feel like they are sitting in front of a real glowing nocturnal operations console rather than a styled web card.
- Subtle mouse-reactive 3D rotation lets visitors perceive the genuine physical depth of the rear CRT tube ("пузо"), recessed hood bezel, sculpted keyboard, and curved convex glass — while keeping the experience calm, legible, and playable on low-end machines.

---

## 2. Goals, Non-Goals, and Anti-Goals

### Goals
1. **Authentic 1980s mainframe terminal silhouette (DEC VT100 / IBM 3278 inspired):** Dark matte charcoal-graphite bulky CRT monitor housing with rear cathode-ray tube taper, side ventilation grilles, deep recessed screen bezel, tiny green power LED, physical brightness knob, and an attached angled mechanical keyboard base with dark charcoal + muted warm-grey accent keycaps.
2. **Real 3D interactive rotation:** Gently follows mouse movement (moving cursor right rotates the terminal right, up tilts up, etc.) with smooth spring inertia — strictly restrained so it feels weighty and refined, never dizzying.
3. **Bulging convex CRT screen & retro phosphor character:** Curved 3D glass dome over the screen with moving specular reflection, curved edge vignette, green phosphor bounce light on the inner plastic bezel, fine scanlines, and subtle authentic CRT shimmer/refresh sweep — matched to the site's current tactical phosphor green palette (`#050B07`, `#09140D`, `#22C55E`, `#4ADE80`, `#ECFFF2`).
4. **100% live interactive mini-game preserved:** All existing [`TerminalSim`](../../../src/components/TerminalSim.tsx) mechanics (keyboard input, mouse/touch click targets, Timing Lock `rAF` bar, expandable sanitized brief, live 3-step patching, accessibility) continue working natively without rewriting the game state machine.
5. **Lightweight on any machine:** Runs smoothly on integrated-GPU laptops and older hardware via low-poly procedural geometry, zero dynamic shadow maps, capped DPR, lazy code-splitting, off-screen `IntersectionObserver` pausing, and an automatic non-WebGL / narrow-mobile fallback.

### Non-Goals
- Full 360° orbit camera inspection (showing the rear cables/ports).
- Photorealistic raytraced room environment, desk props, or ambient dust particles (the terminal floats cleanly in Zero Day's existing void + `ProbeField`).
- Audio synthesis or loud mechanical keyboard sound effects.
- Rewriting `TerminalSim` onto a 2D `<canvas>` or adding new mini-game stages/storylines.

### Anti-Goals (Failure Modes to Avoid)
- **Flat photo / fake 2D card:** User explicitly rejected static image mockups — the chassis must be true 3D geometry that reveals real depth when tilted.
- **Unreadable or nauseating gameplay:** Excessive rotation, heavy screen distortion, or aggressive glitching/flicker that makes reading the brief or hitting the Timing Lock needle frustrating.
- **Potato-PC lag or slow initial load:** Multi-megabyte `.glb` downloads, real-time shadow maps, Three.js blocking the hero CRT boot sequence, or running WebGL `rAF` while scrolled away.
- **Scroll hijacking:** Trapping page wheel scrolling when the cursor passes over the 3D canvas.

---

## 3. Constraints

- **Palette & Visual Tokens (live repo state, commit `ba04c65`):**
  - Void: `#050B07` | Surface: `#09140D`
  - Accent: `#22C55E` (`34, 197, 94`), soft `#4ADE80`, hot bloom core `#ECFFF2`
  - Text: `#EBF4EE` primary, `#96AD9E` muted
  - Global brightness knob: `--glow: 1.2`
  - Matte dark charcoal-graphite chassis (`#1a1f1c` – `#2c322e` range) so the physical hardware reads clearly against `#050B07` via clean rim lighting without looking cartoonishly bright or beige.
- **Existing Site Constraints (`AGENTS.md`):**
  - `base: './'` in Vite (static subpath-safe).
  - Never use `backdrop-filter: blur()` over animated canvases.
  - Never call `getBoundingClientRect()` inside `rAF`; measure via `ResizeObserver`.
  - Pause loops via `IntersectionObserver` and `document.hidden`.
  - Respect `prefers-reduced-motion: reduce` (disable idle shimmer/refresh sweep and reduce/disable mouse tilt).
  - Keep OS cursor visible; global [`TacticalReticle`](../../../src/components/TacticalReticle.tsx) must keep reacting to `[data-interactive="true"]` buttons inside the terminal.
  - 100% English UI copy inside the site and terminal.

---

## 4. Approaches Considered & Chosen Approach

### Approach A — Pre-rendered Static 3D Photo + CSS Overlay *(Rejected)*
- **Trade-offs:** Zero GPU cost, photorealistic chassis, but fixed viewing angle — cannot genuinely rotate in 3D when moving the mouse.
- **Decision:** Explicitly rejected by user.

### Approach B — Procedural Layered CSS / SVG 3D Box *(Rejected)*
- **Trade-offs:** Tiny bundle (~10 KB), zero WebGL, but rotating reveals flat layered planes rather than a real sculpted CRT housing, rounded rear tube, and 3D keycaps.
- **Decision:** Rejected in favor of higher visual realism and authentic 3D volume.

### Approach C — Ultra-Lightweight Procedural Three.js + 1:1 `CSS3DRenderer` Screen + Convex 3D Glass Dome *(Selected)*
- **How it works:**
  - Builds the entire 1980s mainframe CRT terminal and integrated keyboard as clean, low-poly procedural Three.js geometry (~4,000–6,500 triangles total, zero external `.glb` download) textured with lightweight procedural canvas roughness/grain maps generated once on mount.
  - Projects the real React [`TerminalSim`](../../../src/components/TerminalSim.tsx) into the recessed screen aperture via `CSS3DRenderer` synchronized 1:1 with the WebGL camera, using a **1 Three.js world unit = 1 CSS pixel** scale so DOM text stays 100% razor-sharp with zero browser subpixel blur.
  - Places the transparent WebGL `<canvas>` (`pointer-events: none`) above the `CSS3DRenderer` layer and uses a depth-tested `NoBlending` alpha-cutout plane (`renderOrder = 1`) at the screen aperture so the deep 3D bezel hood and front keyboard naturally occlude the screen at every angle, while a genuine **convex curved 3D glass dome mesh** (`renderOrder = 2`) renders moving reflections, curved glass edge vignette, and subtle CRT phosphor shimmer on top.
- **Why selected:** Delivers genuine 3D hardware depth, smooth mouse-driven rotation, and an authentic convex glass CRT look with minimal bundle/GPU footprint (~150 KB lazy-loaded `three` chunk, zero shadow maps, zero rewrite of `TerminalSim`).

---

## 5. Hardware Silhouette & Visual Design

Reference archetype: **1980s DEC VT100 / IBM 3278 dark tactical mainframe terminal** (selected by user).

### Physical Anatomy (Procedural 3D Assembly)
1. **Monitor Upper Housing & Rear CRT Tube ("пузо"):**
   - Rounded-box front body tapering backward into a classic stepped narrower CRT neck/tube enclosure.
   - Deep recessed inner bezel funnel (angled inward toward the screen opening) that catches green phosphor bounce light from the screen.
   - Sculpted side ventilation louvers (left and right flanks) and subtle recessed seam lines.
   - Lower front chin strip with:
     - Tiny embossed nameplate recess on the left (`ZERO DAY` subtle low-contrast badge texture).
     - Glowing green power LED indicator (`#4ADE80` / `#ECFFF2`) on the bottom-right.
     - Tactile cylindrical brightness/CRT dial next to the LED.
2. **Integrated Angled Mechanical Keyboard Base:**
   - Wide low-profile wedge base sitting cleanly beneath the monitor neck, slightly wider and extending forward like a real VT100/IBM terminal.
   - Side vent slots matching the monitor housing.
   - Sculpted 3D keycap array (instanced `InstancedMesh` for 1 single draw call!) arranged in a classic retro layout (main QWERTY block + dark charcoal alphas + muted warm-grey modifier/function/numpad accents matching the reference render).
3. **Materials & Studio Lighting (Zero Shadow Maps):**
   - Procedural 256×256 or 512×512 matte textured-plastic roughness/bump canvas map (generated once in memory, ~2ms).
   - 3 lightweight lights: cool-neutral soft hemisphere light, crisp top-left studio rim directional light (defines the 3D silhouette against `#050B07`), subtle back-right edge rim light, and a soft green `PointLight` positioned just in front of the CRT screen that illuminates the inner beveled hood and upper keyboard edge with real phosphor bounce!

---

## 6. Bulging Convex Screen & Retro CRT Feel

To make the screen unmistakably feel like a **bulging glass cathode-ray tube** without making text blurry or heavy:

1. **Physical Convex 3D Glass Dome (`renderOrder = 2`):**
   - A subdivided curved surface (`~24×18` grid) whose center bulges forward smoothly (`z = bulge * (1 - u²)(1 - v²)`) and meets the rounded inner CRT bezel rim seamlessly.
   - Lightweight custom `ShaderMaterial` (`transparent: true, depthWrite: false`):
     - **Dynamic specular highlight:** Soft curved studio sheen that glides naturally across the bulging glass as the terminal rotates with the mouse.
     - **Curved edge vignette & glass thickness:** Smooth dark shadow band right around the curved glass perimeter where the convex tube tucks into the deep bezel.
     - **Subtle horizontal scanlines + slow rolling CRT refresh sweep:** Very faint phosphor scanline texture and a gentle, low-opacity vertical refresh band (`~5–7s` cycle) + micro-organic brightness hum (≤2–3% amplitude — looks alive like real vintage phosphor, never flashy or distracting).
     - **Reduced motion:** Freezes refresh sweep and brightness hum when `prefers-reduced-motion: reduce` is enabled.
2. **Screen Content Styling (`TerminalSim` in `crt` / embedded mode):**
   - Sized to a crisp fixed 4:3 internal screen viewport (e.g., `680 × 510` CSS px mapped 1:1 in 3D world space), rounded corners tucked cleanly behind the 3D CRT bezel mask.
   - Subtle phosphor radial glow from center (`#0a1d11` center fading to `#040a06` corners) + faint green text bloom on headings/tokens.
   - Internal vertical scrolling (`overflow-y: auto`) with a slim custom phosphor-green scrollbar when stages expand (such as `[ report ]`), plus `overscroll-behavior: auto` so mouse-wheel scrolling outside overflow never traps page scroll.
   - **Reactive hardware feedback (Approved):** `TerminalSim` exposes lightweight callbacks (`onActivityPulse`, `onKeyPress`, `onStageChange`, `onInputFocusChange`) so Timing Lock hits, breach completion, and patch seals briefly boost the green inner-bezel bounce light, and typing on the user's real keyboard visibly dips a keycap on the 3D `InstancedMesh` keyboard.

---

## 7. Mouse Interaction & Gameplay Ergonomics

- **Mouse-reactive 3D rotation (Approved):**
  - Moving the pointer over the terminal section gently rotates the entire 3D terminal assembly in the same direction (cursor right → terminal rotates right; cursor left → left; cursor up → tilts up; cursor down → tilts down).
  - **Restrained range:** Maximum `±9°` horizontal (`rotation.y`) and `±4.5°` vertical (`rotation.x`) with smooth exponential damping (`lerp`), returning gently to a subtle resting angle near `0°` when the cursor leaves.
- **Gameplay comfort mode (Approved):**
  - When the user focuses an `<input>` inside the terminal, the tilt range smoothly dampens down (`±2.5°` yaw / `±1.5°` pitch).
  - During the active **Timing Lock** stage, the terminal smoothly centers near `0°` (`±1°` max) so reading the screen and hitting the fast-moving Timing Lock needle remain rock-solid and never disorienting.
- **Physical brightness knob (Approved — decorative only):**
  - Rendered as a sculpted 3D tactile detail on the lower-right bezel next to the glowing green power LED. No WebGL click raycasting is added so pointer events never compete with the live DOM screen.

---

## 8. Performance, Responsive Scaling & Fallback Strategy ("Any Machine")

1. **Lazy Code-Splitting:** The Three.js 3D scene (`TerminalCrt3D.tsx`) is loaded via `React.lazy` + `Suspense` (with the lightweight 2D CRT fallback rendered while loading) so the initial bundle and hero CRT power-on animation stay instant.
2. **Ultra-Low Draw Calls & Geometry Budget:**
   - Total triangle budget: ≤ 8,000 triangles.
   - All ~75 keyboard keys rendered in a single `InstancedMesh` (1 draw call).
   - Total draw calls: ~12–18.
   - `renderer.shadowMap.enabled = false`, `antialias: true`, `powerPreference: 'default'`, DPR capped at `Math.min(window.devicePixelRatio || 1, 1.5)`.
3. **Strict Loop Lifecycle:**
   - `IntersectionObserver` (`rootMargin: '120px'`) completely stops the `rAF` loop when the terminal section is off-screen.
   - `document.hidden` pauses the loop when the tab is backgrounded.
   - Zero `getBoundingClientRect()` inside `rAF`; canvas & CSS3D viewport resize exclusively via `ResizeObserver`.
   - Zero React `setState` calls inside `rAF`.
4. **Responsive Camera Scaling (`768px+`) & 1:1 Crispness (Builder-Check Resolution):**
   - `CSS3DObject` always stays mounted at `scale = 1.0` with a native `680 × 510` CSS px screen viewport (1 world unit = 1 CSS px), preventing low-res browser DOM rasterization.
   - At desktop widths `≥ 1100px`, the camera sits at the nominal 1:1 focal distance so projected screen pixels match CSS pixels 1:1.
   - Between `768px` and `1100px`, the camera dynamically pulls back proportionally via `ResizeObserver` so the entire 3D chassis + keyboard + `±9°` yaw clearance fits inside the container without horizontal clipping while preserving GPU-accelerated sharpness.
5. **Automatic Fallback & State-Preserving Manual `3D / 2D` Toggle (Approved):**
   - On narrow viewports (`< 768px`), coarse-pointer-only devices, or if WebGL context creation fails / is lost (`webglcontextlost`), automatically renders a clean **flat-CRT recessed bezel wrapper** around `TerminalSim` (same green phosphor screen glow, curved corners, scanlines, power LED bar) with zero WebGL overhead.
   - On desktop viewports (`≥ 768px` with WebGL available), a quiet monospace `[ 3D view ]` / `[ Flat view ]` toggle control below the monitor lets users manually switch between 3D and 2D CRT mode at any time.
   - **Single Persistent Instance:** To ensure toggling `3D ↔ Flat` (or viewport resize across `768px`) NEVER loses the operator name, target selection, Timing Lock hits, or expanded report, a single mounted `<TerminalSim />` instance is rendered via a React portal (`createPortal`) into whichever host element (`3D CSS3D screen slot` or `Flat CRT screen slot`) is currently active.

---

## 9. Left to the Builder

- Exact proportions, bevel radii, and camera FOV/distance formulas for `768px–1440px` desktop widths.
- Exact GLSL shader math for the convex glass Fresnel highlight, curved vignette, and faint scanline/refresh sweep.
- Exact keycap row/column layout and per-instance key-dip spring decay on `InstancedMesh`.
- Exact internal `TerminalSim` typography/padding tightening for `embedded` (CRT) mode so all 5 stages fit comfortably inside the `680 × 510` 4:3 screen without cramped controls.
- Handling `webglcontextlost` / full disposal of all Three.js geometries, materials, textures, and DOM renderers on unmount.
