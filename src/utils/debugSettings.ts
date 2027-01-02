export interface DebugSettings {
  // Background & ambient layers
  showProbeField: boolean;
  probeFieldOpacity: number; // 0..1
  showHatch: boolean;
  hatchOpacity: number; // 0..1
  showHeroFracture: boolean;
  heroFractureOpacity: number; // 0..1
  showFooterLidar: boolean;
  showReticle: boolean;

  // CRT scanlines ("stripes" across page & buttons)
  showScanlines: boolean;
  scanlinesOpacity: number; // 0..1
  scanlinesGap: number; // 2..8 (px)
  showButtonScanlines: boolean;
  buttonScanlinesOpacity: number; // 0..2.2

  // Buttons, shadows, glow & borders
  buttonBrightness: number; // 0.6..1.5
  buttonGlow: number; // 0..2.2
  globalGlow: number; // 0..2.0
  textGlow: number; // 0..2.0
  borderIntensity: number; // 0.2..2.0

  // Hero 8-bit spawn tuning
  heroSpawnDurationMs: number; // 450..1600
  heroGlitchIntensity: number; // 0.3..1.8
}

export const DEFAULT_DEBUG_SETTINGS: DebugSettings = {
  // Background disabled by default per user preference for a cleaner visual field
  showProbeField: false,
  probeFieldOpacity: 0.85,
  showHatch: false,
  hatchOpacity: 1.0,
  showHeroFracture: true,
  heroFractureOpacity: 1.0,
  showFooterLidar: true,
  showReticle: true,

  // CRT scanlines
  showScanlines: true,
  scanlinesOpacity: 0.45,
  scanlinesGap: 4,
  showButtonScanlines: true,
  buttonScanlinesOpacity: 1.0,

  // Buttons & glow
  buttonBrightness: 1.0,
  buttonGlow: 1.2,
  globalGlow: 1.2,
  textGlow: 1.2,
  borderIntensity: 1.0,

  // Hero 8-bit spawn
  heroSpawnDurationMs: 880,
  heroGlitchIntensity: 1.0,
};

export interface DebugPreset {
  id: string;
  label: string;
  patch: Partial<DebugSettings>;
}

export const DEBUG_PRESETS: readonly DebugPreset[] = [
  {
    id: 'clean-ops',
    label: 'Clean Ops',
    patch: { ...DEFAULT_DEBUG_SETTINGS },
  },
  {
    id: 'pure-minimal',
    label: 'Pure Minimal',
    patch: {
      showProbeField: false,
      showHatch: false,
      showScanlines: false,
      showButtonScanlines: false,
      buttonBrightness: 0.96,
      buttonGlow: 0.35,
      globalGlow: 0.55,
      textGlow: 0.4,
      borderIntensity: 0.8,
    },
  },
  {
    id: 'crt-overdrive',
    label: 'CRT Overdrive',
    patch: {
      showProbeField: true,
      probeFieldOpacity: 1.0,
      showHatch: true,
      hatchOpacity: 1.0,
      showScanlines: true,
      scanlinesOpacity: 0.72,
      scanlinesGap: 4,
      showButtonScanlines: true,
      buttonScanlinesOpacity: 1.5,
      buttonBrightness: 1.12,
      buttonGlow: 1.65,
      globalGlow: 1.55,
      textGlow: 1.55,
      borderIntensity: 1.35,
    },
  },
];

const STORAGE_KEY = 'zd-debug-settings-v1';

export function loadDebugSettings(): DebugSettings {
  if (typeof window === 'undefined') return { ...DEFAULT_DEBUG_SETTINGS };
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_DEBUG_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<DebugSettings>;
    return {
      ...DEFAULT_DEBUG_SETTINGS,
      ...parsed,
    };
  } catch {
    return { ...DEFAULT_DEBUG_SETTINGS };
  }
}

export function saveDebugSettings(settings: DebugSettings): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage quota or private-mode errors
  }
}

/**
 * Syncs all CSS-driven visual parameters directly to :root custom properties
 * for instantaneous 60fps live tuning without layout thrash.
 */
export function applyDebugCssVars(settings: DebugSettings): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement.style;

  const effectiveHatch = settings.showHatch ? 0.022 * settings.hatchOpacity : 0;
  const effectiveScanlines = settings.showScanlines ? settings.scanlinesOpacity : 0;
  const effectiveBtnScanlines = settings.showButtonScanlines
    ? 0.14 * settings.buttonScanlinesOpacity
    : 0;
  const gap = Math.max(2, Math.min(8, Math.round(settings.scanlinesGap)));
  const bandStart = Math.max(1, Math.floor(gap * 0.6));

  root.setProperty('--glow', settings.globalGlow.toFixed(2));
  root.setProperty('--text-glow', settings.textGlow.toFixed(2));
  root.setProperty('--btn-glow', settings.buttonGlow.toFixed(2));
  root.setProperty('--btn-brightness', settings.buttonBrightness.toFixed(2));
  root.setProperty('--border-mult', settings.borderIntensity.toFixed(2));
  root.setProperty('--hatch-alpha', effectiveHatch.toFixed(4));
  root.setProperty('--scanlines-opacity', effectiveScanlines.toFixed(2));
  root.setProperty('--scanlines-band', `${bandStart}px`);
  root.setProperty('--scanlines-gap', `${gap}px`);
  root.setProperty('--btn-scanline-alpha', effectiveBtnScanlines.toFixed(3));
}
