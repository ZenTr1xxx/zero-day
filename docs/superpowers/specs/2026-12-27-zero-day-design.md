# Zero Day — Portfolio Website Design Specification

**Date:** 2026-12-27
**Project Root:** `/home/zentrix/Viridiana/Gemini/Zeroday`
**Status:** Design complete — ready for user approval & build chat handoff
**Hosting & Vite config (settled call):** Static build with `base: './'` (safe for both root-domain hosting and GitHub Pages subpaths; no SSR/backend required).

---

## 1. Intent & Why

**Zero Day** is a fictional ethical-hacking (Red Teaming) firm created as a centerpiece portfolio showcase. (Ignore the earlier pilot name "VektorZero".)

- **What Zero Day does:** Real-world cyberattack simulations — breaching servers, corporate networks, and web applications under authorization — followed by detailed remediation reports showing how entry happened and how to lock it down.
- **Target clients:** Banks, large e-commerce platforms, logistics companies, and mid-size businesses guarding against data leaks and ransomware.
- **Brand positioning:** Action, speed, and proactive defense. High-contrast, sharp, and tense — elite cyber special forces you trust with bank vault keys, never movie-cliché underground hackers in hoodies or green Matrix rain.
- **Core visual feeling:** Opening a bright night-mode CRT terminal at high brightness — luminous glowing borders, progress bars, and buttons cutting cleanly through deep obsidian scanlined darkness.

## 2. Goals, Non-Goals & Anti-Goals

### Goals
- Deliver a memorable, English-only single-page portfolio site combining effortless scroll readability with a standout interactive Red Team terminal simulation.
- Keep the visual language anchored on **one** primary neon accent (`Electric Violet`) plus hot near-white bloom cores — zero rainbow multi-color clutter.
- Ship three original, domain-native Canvas 2D dot-matrix / ASCII motion pieces plus a spring-physics tactical reticle cursor.
- Maintain silky-smooth 60fps performance even on mid-range laptops (fixing the lag seen in early prototypes).
- Include subtle, clear portfolio disclosure: Zero Day is a fictional security firm.

### Non-Goals
- No real backend, authentication, email sending, or actual network scanning/hacking code.
- No multi-language switcher (site and terminal are English-only).
- No heavy WebGL / Three.js scenes or bloated runtime animation frameworks.
- No multi-page routing or full CLI-only OS shell replacing normal scroll navigation.

### Anti-Goals (would count as failure even if technically functional)
- Generic Matrix acid-green aesthetics, hoodie/skull clichés, or Hollywood "ACCESS GRANTED" spam.
- Copying the literal subjects of visual inspiration (no medieval castle/seagulls from LMArena, no sword-bearing winged statue from Hermes, no literal Ghostty ghost mascot).
- Sluggish frame rates caused by per-dot `ctx.shadowBlur`, `getBoundingClientRect()` inside `rAF`, or `backdrop-filter: blur()` over animated canvases.
- Rainbow/multi-accent cards or generic rounded SaaS card kits with uniform grey shadows.
- Password-scramble animation overused on body paragraphs or every scroll reveal.
- Forcing users into dead-ends inside the terminal mini-game with no fallback to view the report.

## 3. Constraints

- **Language:** 100% English copy (headlines, body, nav, terminal prompts, case files, footer).
- **Performance:** Strict GPU/Canvas budget (see Section 7). Zero React re-renders inside animation frames.
- **CRT boot duration:** ~1.0–1.1s total, **non-skippable** by click or keypress, smooth and unobtrusive on initial page load.
- **Accessibility & responsiveness:** Responsive from `360px` mobile to `1440px+` desktop. Touch-friendly terminal controls (`≥44px` hit targets). Keyboard focus rings (`:focus-visible`). Custom reticle disabled on `(pointer: coarse)` touch devices. Respect `prefers-reduced-motion` for ambient/looping motion intensity.
- **Privacy / Repo hygiene:** Note `.superpowers/` contains temporary brainstorm mockups — keep it out of production builds and add to `.gitignore` once Git is initialized.

## 4. Approaches Considered

| Approach | Summary | Trade-offs | Decision |
|---|---|---|---|
| **1. Vite + React + TypeScript + Tailwind CSS v4 + Pure Canvas 2D** | Typed single-page app with isolated Canvas engines, GPU-composited reticle, and a clean terminal state machine. | Requires Node build step (`npm run build`). Best balance of maintainability, type safety, fast iteration, and tiny bundle size with zero WebGL overhead. | **Selected** |
| **2. Astro + React Islands + Tailwind** | Static HTML shell hydrating only canvases and terminal. | Extra framework complexity with minimal real gain on a single-page showcase. | Rejected |
| **3. Vanilla HTML / CSS / ES Modules** | Zero build dependencies; opens anywhere directly. | Terminal state machine (`auth → target → [Y/n] → Timing Lock → report/patch`), case drawers, and 3 canvas controllers become fragile to edit later. | Rejected |

## 5. Visual Design System (Two-Pass Token System)

### Color Palette (Single Accent + Obsidian Base)
| Token | Value | Role |
|---|---|---|
| `--bg-void` | `#08060F` | Primary page canvas (violet-tinted obsidian, not pure `#000`) |
| `--bg-surface` | `#0E0A1C` | Elevated terminal/card surfaces (opaque/translucent, no `backdrop-filter` blur) |
| `--accent` | `#A855F7` | Primary Electric Violet glow, borders, highlights (`--accent-rgb: 168, 85, 247`) |
| `--accent-soft` | `#C084FC` | Secondary violet stroke, reticle idle line, hovered borders |
| `--core` | `#F5ECFF` | Hot white-lavender bloom core inside solid CTAs, progress bar, crack core, lidar ping |
| `--text-primary` | `#ECEBF4` | Primary readable copy & headings (high contrast against `#08060F`) |
| `--text-muted` | `#A29DB8` | Secondary labels & metadata (tuned for WCAG AA legibility) |
| `--border-line` | `rgba(168, 85, 247, 0.48)` | Crisp thin glowing card/terminal borders |
| `--glow` | `1.2` | **Global single knob** (`120%` initial night-terminal brightness). Scale all bloom/glow shadows from this variable (recipes below) so intensity can be dialed down in one edit. |

**Exact `--glow` CSS recipes** (all radii/alphas multiply `var(--glow)` via `calc()` so lowering `--glow` to `0.6` cleanly calms the entire site):
- **Glowing hairline card border:** `border: 1px solid rgba(var(--accent-rgb), 0.52); box-shadow: 0 0 calc(18px * var(--glow)) rgba(var(--accent-rgb), calc(0.18 * var(--glow))), inset 0 0 calc(24px * var(--glow)) rgba(var(--accent-rgb), calc(0.07 * var(--glow)));` (boost radius to `26px` / alpha `0.32` on hover/focus).
- **Solid glowing button (primary CTA):** `background: linear-gradient(135deg, #A855F7 0%, #F5ECFF 135%); color: #08060F; box-shadow: 0 0 calc(18px * var(--glow)) rgba(var(--accent-rgb), calc(0.70 * var(--glow))), 0 0 calc(4px * var(--glow)) rgba(245, 236, 255, calc(0.65 * var(--glow)));` (crisp subtle scanlines passing across solid fill keep the CRT terminal feel).
- **Accent text glow:** `text-shadow: 0 0 calc(10px * var(--glow)) rgba(var(--accent-rgb), calc(0.65 * var(--glow)));` (apply ONLY to short headings, terminal active tokens, and status chips — never body prose, to preserve readability).

Surface texture: faint diagonal hatch pattern (`repeating-linear-gradient(-45deg, rgba(168, 85, 247, 0.032) 0 1px, transparent 1px 14px)`) behind sections + one static fixed CRT scanline overlay (`repeating-linear-gradient(to bottom, transparent 0 2px, rgba(0, 0, 0, 0.24) 3px 4px)`, `pointer-events: none`, no animated positions).

*Two-pass calibration note:* Deliberately avoids default Matrix acid-green, terracotta/cream, and multi-color rainbow neons — keeps only a bright single-accent violet glow with hot near-white cores on deep obsidian. Footer lidar threat markers are intentionally pure **white-violet (`#F5ECFF` / `#A855F7`)**, not coral-red.

### Typography
- **Display & Body:** `Space Grotesk` (weights `400`, `500`, `600`, `700` for sharp technical headlines and crisp readable case-study prose `< 70ch` line length).
- **Terminal / UI Data / Buttons:** `JetBrains Mono` (weights `400`, `500`, `600`, `700` for `zeroday@ops` terminal, status badges, glowing buttons, and numeric metrics).
- **Font packaging (settled call):** Bundle via `@fontsource/space-grotesk` and `@fontsource/jetbrains-mono` instead of external CDN links so typography renders with zero FOUT immediately when the non-skippable `~1.05s` CRT boot completes and works offline.
- Typographic discipline: avoid ALL-CAPS eyebrows on every heading, avoid gratuitous `→` suffixes on buttons, avoid single-word mid-headline color splashes, and reserve `01 / 02 / 03` numbering strictly for the sequential Engagement Protocol.

### Layout & Alignment
Left-aligned editorial grid anchored inside `max-width: 1180px` centered container with generous vertical rhythm. Single-column readable flow on mobile; clean asymmetric Hero (text left, Fracture canvas right) and crisp card grids on desktop — no heavy tilted card rotation.

```text
+-------------------------------------------------------------------+
| [ZD // Zero Day]       Ops   Cases   Protocol    [ Run Sim ]      |
+-------------------------------------------------------------------+
|  SIGNAL_LOCKED // ZERO_DAY (scramble)    +---------------------+  |
|  ZERO DAY                                |   #3 PERIMETER      |  |
|  We break in before they do.             |   FRACTURE CANVAS   |  |
|  [ Launch Sim ]  [ Case Files ]          |   (frequent crack)  |  |
|                                          +---------------------+  |
+-------------------------------------------------------------------+
|  [ Interactive Terminal: zeroday@ops ]                            |
|  operator name -> target [1-3] -> [Y/n] -> Timing Lock -> fork    |
+-------------------------------------------------------------------+
|  Capabilities (4 clean glowing-border cards, 2x2 asymmetric grid) |
+-------------------------------------------------------------------+
|  Sanitized Case Files (3 clickable dossiers: Bank / Ecom / Log.)  |
+-------------------------------------------------------------------+
|  Protocol:  01 Recon  ---  02 Simulate  ---  03 Harden            |
+-------------------------------------------------------------------+
|  Request Scope Form (simulated receipt)  + fictional disclosure   |
+-------------------------------------------------------------------+
|  #4 LIDAR SWEEP SKYLINE (full-bleed dot-matrix footer canvas)     |
+-------------------------------------------------------------------+
```

## 6. Features, Motion & Interactive Mechanics

### 6.1 CRT Power-On Boot Sequence (~1.0–1.1s, Non-Skippable)
- Plays automatically on page load; **cannot be skipped** by clicking or pressing keys (user decision).
- GPU-only animation (`transform: scaleX/scaleY` + `opacity`):
  1. `0–150ms`: pure void `#08060F` with a central bright phosphor dot.
  2. `150–450ms`: razor-thin `#F5ECFF` / `#A855F7` horizontal beam expands across width (`scaleX(0 → 1)`).
  3. `450–850ms`: beam expands vertically (`scaleY(0.004 → 1)`) with brief soft bloom wash revealing the Hero.
  4. `850–1050ms`: bloom settles and triggers the Hero status line scramble reveal.
- Under `prefers-reduced-motion: reduce`, use a smooth ~0.6s opacity reveal without harsh flash.

### 6.2 Tactical Reticle Cursor (`[ ┼ ]`)
- Desktop fine-pointer only (`@media (pointer: fine)`). Hidden on touch devices and smoothly hidden (`opacity: 0`) when the pointer leaves the browser window.
- **Native OS cursor (settled call):** Keep the native system cursor **visible** (do NOT apply `cursor: none`). The user tested and approved `[ ┼ ]` as a spring-lagged trailing companion, which preserves instant aiming accuracy, text-selection `I`-beam behavior on inputs, and accessibility.
- **Implementation:** Single fixed DOM/SVG reticle (`pointer-events: none`) updated exclusively via GPU-composited `transform: translate3d(x, y, 0) rotate(deg) scale(...)` — **zero full-screen Canvas redraw**.
- **Exact physics behavior:**
  1. **Spring inertia:** lags slightly behind mouse, overshoots on stop, settles smoothly via damped spring oscillation.
  2. **Velocity squeeze:** moving quickly from point A to B contracts bracket radius dynamically proportional to velocity.
  3. **Hover snap-lock:** hovering interactive elements (`a`, `button`, `[data-interactive]`, cards, terminal options) contracts the brackets tightly AND performs a **single fast one-shot `45°` rotation** (diamond lock, holds while hovered, springs back to `0°` on leave). No continuous idle spinning.

### 6.3 The Three Original Dot-Matrix / ASCII Canvas Engines
*(Note: The previously explored Attack Surface Terrain `#2` was cut.)*

1. **Global Background — Autonomous Probe Field (`#6`)**
   - Full-viewport fixed Canvas behind page content over the diagonal hatch texture.
   - **NO cursor reaction** (explicit user requirement so background motion never competes with the Tactical Reticle).
   - Sparse field of low-opacity monospace glyphs (`·`, `+`, `×`, `/`, `:`).
   - **2–3 invisible focal circles** drift continuously along smooth slow Lissajous/orbital paths, gently pushing nearby glyphs outward and briefly brightening them to `#F5ECFF` / `#A855F7` as they pass.

2. **Hero Centerpiece — Perimeter Fracture (`#3`)**
   - Clean framed dot-matrix firewall grid beside the Hero headline (full-width behind/below on narrow mobile).
   - Cycles **frequently**: calm breathing interval **~1.5–2.2s**, then jagged diagonal white-hot fissure rips across the grid shedding escaping particle sparks, holds briefly, then smoothly heals via a diagonal patch sweep.
   - Also fires on clicking the canvas directly.

3. **Footer — Lidar Sweep Skyline (`#4`)**
   - Full-width serene night skyline of banking towers and datacenter blocks rendered in Arena-style crisp tonal rounded-square dots, plus subtle horizontal packet pulses gliding across the upper sky.
   - Soft angled diagonal lidar beam sweeps slowly left → right.
   - **Strict beam-sync rule:** Hidden exposed-node markers MUST be completely invisible *before* the lidar beam reaches them (`dx = nx - lidarLine > 0`). They ignite right **as** the beam crosses (`dx <= 0`) and decay smoothly in an afterglow trail behind it.
   - **Marker design:** **NO square-inside-square boxes.** Use crisp small glowing **circular `#F5ECFF` dots** with an expanding, fading circular `#A855F7` ping ring (pure white-violet — single accent).

### 6.4 Interactive Red Team Terminal (`zeroday@ops`)
Must support **both keyboard typing and full mouse/touch clicking** at every step:
1. **Operator Sign-In:** `Enter operator name > _` (pressing `Enter` with empty input defaults to `guest`). Captured name appears in the final report header (`Authorized by: <name>`).
2. **Target Selection:** `[1] Bank Core`, `[2] Ecom API`, `[3] Logistics VPN` (press `1`/`2`/`3` + optional `Enter`, or click any row).
3. **Linux `[Y/n]` Confirmation:**
   - Prompt: `Authorize red-team simulation on <Target>? [Y/n]`
   - Helper hint: `Press Y + Enter, or Enter to confirm (n to abort).`
   - Uppercase `Y`, lowercase `n`. Blank `Enter` confirms `Y`. Typing `n` aborts cleanly with a dry status message and returns to target selection.
   - Also expose clickable `[ Y ]` / `[ n ]` buttons.
4. **Timing Lock Micro-Game (~5–7 seconds):**
   - **Visual anatomy:** Thick `18px–22px` flat-edged horizontal CRT track (`background: rgba(255, 255, 255, 0.06)`, `border: 1px solid rgba(var(--accent-rgb), 0.45)`, horizontal scanlines passing over it). Inside sits a glowing **target lock window** (`~22%` width on hit 1, narrowing to `~14%` on hit 2, filled with luminous `#A855F7 → #C084FC` band and crisp bright side ticks). A razor-sharp vertical white-hot **needle/sweeper** (`4px` wide `#F5ECFF` core with tight violet halo) oscillates smoothly left ↔ right.
   - **Goal:** **2 hits** inside the window via `Space`, `Enter`, or clicking/tapping the bar.
   - Hit 1 flashes the bar bright and locks half the scrambled token (`X9$k → AUTH...`); Hit 2 floods the full bar with `#A855F7 → #C084FC → #F5ECFF` hot gradient and unlocks `ACCESS_PATH_CONFIRMED`.
   - **Graceful fallback:** Misses flicker briefly and bounce back (no dead-end game over). Include a subtle `Skip / auto-run` control and auto-resolve after 4 misses so every visitor reaches the outcome smoothly.
5. **Final Outcome Fork (compact, zero bloat):**
   - **`report`** — sanitized brief tailored to the selected industry (entry vector, blast radius, top 3 fixes, `Authorized by: <name>`).
   - **`patch`** — applies simulated fixes, flipping status with scramble animation (`SIMULATED BREACH → HARDENED`) and draining the risk bar to `0%`.
   - **`new target`** — resets back to target selection (keeping operator name).

### 6.5 Password-Scramble Text Reveal (Restrained Usage)
Used ONLY in 3 purposeful places:
1. Hero boot status line (`BOOTING // SIGNAL` → `SIGNAL_LOCKED // ZERO_DAY`) right as CRT power-on settles.
2. Terminal token crack during Timing Lock and state badge flips (`LOCKED → BREACHED → HARDENED`).
3. Case file dossier status/metric badge when hovering or opening a case drawer.

### 6.6 Page Sections & Content Scope
- **Minimal Sticky Header:** `Zero Day` wordmark + `Terminal`, `Capabilities`, `Cases`, `Protocol` + glowing `Run Sim` button.
- **Hero:** Status scramble line, bold `ZERO DAY` display title, crisp value proposition (*"We break in before they do."*), `Launch Sim` (primary glowing) & `Case Files` (ghost border) CTAs, `#3 Perimeter Fracture` canvas.
- **Interactive Terminal:** `zeroday@ops` full interactive module.
- **Capabilities:** 4 glowing hairline-border cards (clean alignment, hover bloom — no heavy tilt):
  - External Red Teaming
  - Ransomware Readiness Drills
  - API & Cloud Breach Audits
  - Executive Remediation Briefings
- **Sanitized Case Files:** 3 fictional dossier cards mapped to Zero Day's clients (**Bank Core**, **Global E-Commerce**, **Freight Logistics**). Clicking opens a sleek modal/drawer (keyboard `Esc` to close, focus trapped) detailing attack chain, time-to-objective, severity, and remediation checklist.
- **Engagement Protocol:** `01 Recon` → `02 Simulate` → `03 Harden`.
- **Contact / Scope Request:** Client-side validated terminal-styled brief form (`name`, `company`, `target surface`, `notes`) producing a simulated confirmation receipt. Quiet disclosure line: *"Concept portfolio project — Zero Day is a fictional security firm."*
- **Footer:** `#4 Lidar Sweep` full-bleed dot-matrix skyline with subtle links & copyright.

## 7. Performance Architecture (Zero-Lag Rules)

Early prototypes lagged due to per-dot `shadowBlur`, per-frame `getBoundingClientRect()`, and simultaneous blurred layers. Production build MUST enforce:

1. **Zero `ctx.shadowBlur` inside per-dot / per-particle loops.** Pre-bake tiny glowing dot, square, and spark sprites once on offscreen `<canvas>` instances (sprite atlas) and blit with `ctx.drawImage()`.
2. **Zero `getBoundingClientRect()` inside `requestAnimationFrame`.** Use `ResizeObserver` to measure and resize canvases only when layout changes.
3. **Zero `backdrop-filter: blur()` over animated canvases or fixed overlays.** Use opaque/translucent dark fills (`rgba(8, 6, 15, 0.9)`).
4. **DPR caps:** `Math.min(window.devicePixelRatio || 1, 2)` for Hero/Footer; cap at `1.5` for full-screen Probe Field background.
5. **Pause off-screen & hidden loops:** `IntersectionObserver` stops Hero Fracture and Footer Lidar `rAF` work when scrolled off-screen; `visibilitychange` pauses all loops when the tab is hidden.
6. **GPU-only Tactical Reticle:** DOM/SVG element animated solely via `transform: translate3d() rotate() scale()`.
7. **Zero React re-renders per frame:** Animation physics live in refs/plain TS controllers; React state updates only on discrete events.
8. **Static scanline layer:** Pure CSS repeating gradient on a single `pointer-events: none` layer (`will-change` only where justified; no animated background positions).

## 8. Left to the Builder

- Exact sprite dimensions, dot spacing, fracture seed patterns, skyline tower coordinates, and Lissajous frequencies for the 3 invisible Probe Field attractors.
- Exact spring stiffness/damping constants (matching inertia + overshoot + velocity squeeze + `45°` hover lock).
- Realistic fictional copy for the 3 case dossiers, capability descriptions, and terminal log lines (no movie-hacker clichés).
- Optional lightweight sound design: **omit audio by default** (unexpected audio on portfolio sites hurts UX).
- Build verification: run `npm run build` + `tsc --noEmit`, inspect desktop/mobile screenshots in browser, verify 60fps smoothness across scroll, reticle, fracture, terminal mini-game, and lidar sweep synchronization.

## 9. Post-Build Iteration Note (Google Stitch Loop)

After the user reviews the finished site and completes requested tweaks, the builder agent should proactively offer to run a follow-up agent with **Google Stitch Loop**:
- Note clearly that **`stitch-loop` is NOT currently installed locally** (while Stitch plugin skills including `code-to-design` and `design-critique` ARE installed).
- Present both paths clearly:
  1. Connecting the repo to Google Labs' **Stitch Loop** product agent (`https://stitch.google.com/loop/`), or installing the `stitch-loop` skill from `google-labs-code/stitch-skills` if local loop iteration is preferred.
  2. Optionally using the already-installed `code-to-design` + `design-critique` skills to audit the live localhost build inside Stitch.
