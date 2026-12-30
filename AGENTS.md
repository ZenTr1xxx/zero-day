# AGENTS.md — Zero Day Portfolio

This repository houses the portfolio concept site for **Zero Day**, a fictional ethical hacking (Red Teaming) firm built to feel like a bright nocturnal CRT terminal paired with elite special-forces restraint.

Read the full specification before building or making significant changes:
- [docs/superpowers/specs/2026-12-27-zero-day-design.md](docs/superpowers/specs/2026-12-27-zero-day-design.md)

## Quick Project Facts
- **Brand:** `Zero Day` (never use the legacy pilot name "VektorZero").
- **Language:** 100% English copy across UI, terminal, case files, and metadata.
- **Stack:** Vite + React + TypeScript + Tailwind CSS v4 + pure Canvas 2D (no Three.js / WebGL bloat).
- **Format:** Single-page scrollable landing + interactive `zeroday@ops` terminal with Timing Lock mini-game.
- **Disclosure:** Clearly include a quiet footer note that Zero Day is a fictional portfolio concept.
- **Ignore:** `.superpowers/` holds temporary brainstorm mockups; keep it excluded from Git (`.gitignore`) and never import from it.

## Non-Negotiable Visual Tokens
- Canvas void: `#08060F` | Elevated surface: `#0E0A1C`
- Single accent: **Electric Violet** `#A855F7` (`168, 85, 247`), soft `#C084FC`
- Hot bloom core: `#F5ECFF` (used inside solid buttons, progress bar, crack core, lidar ping dots)
- Text: `#ECEBF4` primary, `#A29DB8` muted
- Global brightness knob: `--glow: 1.2;` on `:root` (all bloom/glow shadows derive from `--glow` so brightness can be tuned in one place).
- Typography: `Space Grotesk` (display/body) + `JetBrains Mono` (terminal/UI/buttons), bundled locally via `@fontsource` (zero FOUT / offline-safe).
- Vite config: use `base: './'` so static builds work on root domains and subpaths.
- Anti-patterns: NO Matrix green, NO rainbow multi-accent cards, NO coral-red lidar markers (use white-violet), NO movie-hacker clichés, NO copied castle/knight/ghost art.

## Non-Negotiable Behavior
1. **CRT Power-On (~1.0–1.1s):** Plays once automatically on load. **Must NOT be skippable** via click or keypress (GPU-only `transform` + `opacity`).
2. **Tactical Reticle (`[ ┼ ]`):** Fine-pointer desktop only; keep native OS cursor **visible** (do NOT set `cursor: none`). Spring inertia + overshoot + **velocity squeeze on fast movement** + **tight squeeze and one-shot `45°` rotation lock on hovering interactive elements** (no idle spinning).
3. **3 Original Canvas Layers (exact roles):**
   - **Global background (`ProbeField`):** Sparse `· + × / :` glyphs driven by **2–3 invisible drifting focal circles** — **NO mouse/cursor reaction**.
   - **Hero (`PerimeterFracture`):** Frequent breach cycle (~1.5–2.2s calm → diagonal white-hot crack + sparks → self-heal) + click trigger.
   - **Footer (`LidarSkyline`):** Banking/datacenter dot-matrix skyline + angled lidar beam. **Strict beam sync:** circular white-violet ping nodes appear **only at or after** the beam touches them (never before).
4. **Interactive Terminal (`zeroday@ops`):** Supports keyboard AND mouse/touch click at every step:
   `operator name` (blank → `guest`) → target `[1-3]` (`Bank Core` / `Ecom API` / `Logistics VPN`) → Linux `[Y/n]` prompt (`Enter` = confirm `Y`, `n` = abort) → **Timing Lock micro-game** (2 hits on glowing bar + `Skip / auto-run` fallback) → `[ report ]` / `[ patch ]` / `[ new target ]`.
5. **Password-Scramble Reveal:** Use sparingly — Hero boot line, terminal token/status transitions, and case study status/metric reveals.

## Mandatory Performance Rules (Zero Lag)
- **NEVER call `ctx.shadowBlur` inside per-dot / per-particle Canvas loops.** Pre-bake glowing dot/spark sprites onto offscreen canvases and draw with `drawImage()`.
- **NEVER call `getBoundingClientRect()` inside `requestAnimationFrame`.** Measure canvases via `ResizeObserver`.
- **NEVER layer `backdrop-filter: blur()` over animated canvases or fixed overlays.**
- Cap DPR at `Math.min(window.devicePixelRatio || 1, 2)` (`1.5` for full-screen `ProbeField`).
- Pause off-screen canvases with `IntersectionObserver`, and pause all loops when `document.hidden` is true.
- Implement Tactical Reticle as a GPU-composited DOM/SVG element (`transform: translate3d() rotate() scale()`), NOT a full-viewport canvas.
- Zero React state updates inside `rAF` loops.

## Recommended Installed Skills
Invoke when relevant during build and review:
- `frontend-design` — cohesive typography, layout hierarchy, and anti-template craft.
- `karpathy-guidelines` — minimal, surgical, clean code without over-engineering.
- `web-design-guidelines` — responsive, contrast, keyboard focus, and accessibility review.
- `verification-before-completion` — verify `tsc --noEmit`, `npm run build`, and visual/perf checks in browser before claiming done.

## Post-Build Follow-Up (Google Stitch Loop)
After presenting the finished build and applying the user's feedback edits, proactively offer to run a follow-up iteration via **Google Stitch Loop**:
- `stitch-loop` is **not** currently installed locally; the Stitch plugin IS installed (`code-to-design`, `design-critique`, `stitch-plugin`).
- Offer: (a) **Stitch Loop** (`https://stitch.google.com/loop/` for autonomous GitHub PR iteration, or installing `stitch-loop` from `google-labs-code/stitch-skills`), and/or (b) running the installed `code-to-design` + `design-critique` skills against the running localhost app.
