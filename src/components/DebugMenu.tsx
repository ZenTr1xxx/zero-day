import { useEffect, useRef, useState } from 'react';
import {
  DEBUG_PRESETS,
  DEFAULT_DEBUG_SETTINGS,
  type DebugSettings,
} from '../utils/debugSettings';

interface DebugMenuProps {
  settings: DebugSettings;
  onChange: (next: DebugSettings) => void;
  onReplayHeroSpawn: () => void;
  onTriggerHeroFracture: () => void;
  onReplayProtocolSignal: () => void;
  onReplayTerminalShutter: () => void;
}

type TabKey = 'visual' | 'glow' | 'motion';

function ToggleRow({
  label,
  hint,
  checked,
  onToggle,
}: {
  label: string;
  hint?: string;
  checked: boolean;
  onToggle: (next: boolean) => void;
}) {
  return (
    <div className="flex items-center justify-between gap-3 py-1">
      <div className="min-w-0">
        <div className="text-[11px] font-medium text-[#EBF4EE]">{label}</div>
        {hint && <div className="text-[10px] text-[#96AD9E]/80">{hint}</div>}
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onToggle(!checked)}
        className={`shrink-0 cursor-pointer border px-2.5 py-1 font-mono text-[10px] font-semibold tracking-wider transition-colors ${
          checked
            ? 'border-[#ECFFF2]/80 bg-[#22C55E]/28 text-[#ECFFF2]'
            : 'border-[#22C55E]/25 bg-[#050B07] text-[#96AD9E]'
        }`}
      >
        {checked ? 'ON' : 'OFF'}
      </button>
    </div>
  );
}

function SliderRow({
  label,
  value,
  min,
  max,
  step,
  display,
  disabled = false,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  display: string;
  disabled?: boolean;
  onChange: (val: number) => void;
}) {
  return (
    <label
      className={`block space-y-1 py-1 ${disabled ? 'opacity-40' : ''}`}
    >
      <div className="flex items-center justify-between gap-2 text-[10px]">
        <span className="text-[#96AD9E]">{label}</span>
        <span className="font-semibold tabular-nums text-[#ECFFF2]">
          {display}
        </span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(parseFloat(e.target.value))}
        className="zd-debug-slider h-1.5 w-full cursor-pointer appearance-none bg-[#22C55E]/22 accent-[#4ADE80] disabled:cursor-default"
      />
    </label>
  );
}

/**
 * Unobtrusive floating developer inspection & visual tuning drawer.
 * Toggle via bottom-right [ DEV // TUNER ] trigger or Shift+D.
 * Live FPS readout runs strictly while open (zero cost when collapsed).
 */
export function DebugMenu({
  settings,
  onChange,
  onReplayHeroSpawn,
  onTriggerHeroFracture,
  onReplayProtocolSignal,
  onReplayTerminalShutter,
}: DebugMenuProps) {
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<TabKey>('visual');
  const [copied, setCopied] = useState(false);
  const fpsSpanRef = useRef<HTMLSpanElement | null>(null);

  const patch = (partial: Partial<DebugSettings>) => {
    onChange({ ...settings, ...partial });
  };

  // Global shortcut: Shift + D toggles tuning panel when not typing in an input
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!e.shiftKey || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key !== 'D' && e.key !== 'd') return;
      const tag = (document.activeElement as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      e.preventDefault();
      setOpen((prev) => !prev);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // Zero-re-render FPS readout strictly while panel is open
  useEffect(() => {
    if (!open) return;
    let rafId = 0;
    let frames = 0;
    let lastSample = performance.now();

    const tick = (now: number) => {
      rafId = 0;
      if (document.hidden) return;
      frames += 1;
      const elapsed = now - lastSample;
      if (elapsed >= 400) {
        const fps = Math.round((frames * 1000) / elapsed);
        if (fpsSpanRef.current) {
          fpsSpanRef.current.textContent = `${fps} FPS`;
        }
        frames = 0;
        lastSample = now;
      }
      rafId = requestAnimationFrame(tick);
    };

    const handleVis = () => {
      if (document.hidden) {
        if (rafId) {
          cancelAnimationFrame(rafId);
          rafId = 0;
        }
      } else if (!rafId) {
        frames = 0;
        lastSample = performance.now();
        rafId = requestAnimationFrame(tick);
      }
    };

    document.addEventListener('visibilitychange', handleVis);
    rafId = requestAnimationFrame(tick);
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      document.removeEventListener('visibilitychange', handleVis);
    };
  }, [open]);

  const handleCopyConfig = async () => {
    const payload = JSON.stringify(settings, null, 2);
    try {
      await navigator.clipboard.writeText(payload);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      // Fallback copy if clipboard API blocked
      const ta = document.createElement('textarea');
      ta.value = payload;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    }
  };

  return (
    <div
      data-debug-ui="true"
      className="fixed right-4 bottom-4 z-[55] flex flex-col items-end font-mono"
    >
      {open && (
        <aside
          aria-label="Visual debug and tuning menu"
          className="mb-2.5 flex max-h-[min(78dvh,640px)] w-[min(340px,calc(100vw-2rem))] flex-col border border-[#22C55E]/45 bg-[#060F09]/96 shadow-[0_18px_50px_rgba(0,0,0,0.82)]"
        >
          {/* Header */}
          <div className="flex items-center justify-between gap-2 border-b border-[#22C55E]/25 bg-[#040906] px-3.5 py-2.5">
            <div className="flex items-center gap-2">
              <span
                aria-hidden="true"
                className="h-2 w-2 bg-[#4ADE80]"
              />
              <span className="text-[11px] font-semibold tracking-[0.14em] text-[#ECFFF2]">
                DEV // TUNER
              </span>
            </div>
            <div className="flex items-center gap-2.5">
              <span
                ref={fpsSpanRef}
                className="text-[10px] tabular-nums text-[#4ADE80]"
              >
                -- FPS
              </span>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close debug menu"
                className="flex h-6 w-6 cursor-pointer items-center justify-center border border-[#22C55E]/30 text-xs text-[#96AD9E] hover:border-[#ECFFF2] hover:text-[#ECFFF2]"
              >
                ×
              </button>
            </div>
          </div>

          {/* Presets strip */}
          <div className="flex items-center gap-1.5 border-b border-[#22C55E]/18 px-3 py-2">
            {DEBUG_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => patch(preset.patch)}
                className="flex-1 cursor-pointer border border-[#22C55E]/28 bg-[#09140D] px-2 py-1 text-[10px] font-medium text-[#EBF4EE] transition-colors hover:border-[#4ADE80] hover:bg-[#22C55E]/16 hover:text-[#ECFFF2]"
              >
                {preset.label}
              </button>
            ))}
          </div>

          {/* Section tabs */}
          <div
            role="tablist"
            aria-label="Debug categories"
            className="grid grid-cols-3 border-b border-[#22C55E]/20 bg-[#050B07]"
          >
            {(
              [
                ['visual', 'BG & Lines'],
                ['glow', 'Buttons & Glow'],
                ['motion', 'FX & Replay'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={tab === key}
                onClick={() => setTab(key)}
                className={`cursor-pointer border-b-2 px-2 py-2 text-[10px] font-semibold tracking-wider uppercase transition-colors ${
                  tab === key
                    ? 'border-[#ECFFF2] bg-[#22C55E]/14 text-[#ECFFF2]'
                    : 'border-transparent text-[#96AD9E] hover:text-[#EBF4EE]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {/* Scrollable body */}
          <div className="zd-crt-screen-scroll min-h-0 flex-1 space-y-3 overflow-y-auto px-3.5 py-3">
            {tab === 'visual' && (
              <>
                <div className="space-y-1.5 border-b border-[#22C55E]/16 pb-3">
                  <div className="text-[10px] font-semibold tracking-[0.14em] text-[#4ADE80] uppercase">
                    Background Layers
                  </div>
                  <ToggleRow
                    label="Probe Field (glyphs)"
                    hint="Drifting monospace background canvas"
                    checked={settings.showProbeField}
                    onToggle={(v) => patch({ showProbeField: v })}
                  />
                  <SliderRow
                    label="Probe Field opacity"
                    value={settings.probeFieldOpacity}
                    min={0.1}
                    max={1}
                    step={0.05}
                    disabled={!settings.showProbeField}
                    display={`${Math.round(settings.probeFieldOpacity * 100)}%`}
                    onChange={(v) => patch({ probeFieldOpacity: v })}
                  />
                  <ToggleRow
                    label="Diagonal Hatch"
                    hint="Subtle -45deg background stripes"
                    checked={settings.showHatch}
                    onToggle={(v) => patch({ showHatch: v })}
                  />
                  <SliderRow
                    label="Hatch intensity"
                    value={settings.hatchOpacity}
                    min={0.2}
                    max={2.5}
                    step={0.1}
                    disabled={!settings.showHatch}
                    display={`${Math.round(settings.hatchOpacity * 100)}%`}
                    onChange={(v) => patch({ hatchOpacity: v })}
                  />
                  <ToggleRow
                    label="Hero Fracture Wall"
                    checked={settings.showHeroFracture}
                    onToggle={(v) => patch({ showHeroFracture: v })}
                  />
                  <SliderRow
                    label="Hero Fracture opacity"
                    value={settings.heroFractureOpacity}
                    min={0.15}
                    max={1}
                    step={0.05}
                    disabled={!settings.showHeroFracture}
                    display={`${Math.round(settings.heroFractureOpacity * 100)}%`}
                    onChange={(v) => patch({ heroFractureOpacity: v })}
                  />
                  <ToggleRow
                    label="Footer Lidar Skyline"
                    checked={settings.showFooterLidar}
                    onToggle={(v) => patch({ showFooterLidar: v })}
                  />
                  <ToggleRow
                    label="Tactical Reticle [ + ]"
                    checked={settings.showReticle}
                    onToggle={(v) => patch({ showReticle: v })}
                  />
                </div>

                <div className="space-y-1.5">
                  <div className="text-[10px] font-semibold tracking-[0.14em] text-[#4ADE80] uppercase">
                    CRT Scanlines
                  </div>
                  <ToggleRow
                    label="Global Scanlines"
                    hint="Terminal lines over text & page"
                    checked={settings.showScanlines}
                    onToggle={(v) => patch({ showScanlines: v })}
                  />
                  <SliderRow
                    label="Scanline strength"
                    value={settings.scanlinesOpacity}
                    min={0}
                    max={1}
                    step={0.05}
                    disabled={!settings.showScanlines}
                    display={`${Math.round(settings.scanlinesOpacity * 100)}%`}
                    onChange={(v) => patch({ scanlinesOpacity: v })}
                  />
                  <SliderRow
                    label="Scanline spacing"
                    value={settings.scanlinesGap}
                    min={2}
                    max={8}
                    step={1}
                    disabled={!settings.showScanlines}
                    display={`${settings.scanlinesGap}px`}
                    onChange={(v) => patch({ scanlinesGap: v })}
                  />
                  <ToggleRow
                    label="Button Scanlines"
                    hint="Stripes inside solid CTA fills"
                    checked={settings.showButtonScanlines}
                    onToggle={(v) => patch({ showButtonScanlines: v })}
                  />
                  <SliderRow
                    label="Button stripe contrast"
                    value={settings.buttonScanlinesOpacity}
                    min={0}
                    max={2.2}
                    step={0.1}
                    disabled={!settings.showButtonScanlines}
                    display={`${Math.round(settings.buttonScanlinesOpacity * 100)}%`}
                    onChange={(v) => patch({ buttonScanlinesOpacity: v })}
                  />
                </div>
              </>
            )}

            {tab === 'glow' && (
              <div className="space-y-2">
                <div className="text-[10px] font-semibold tracking-[0.14em] text-[#4ADE80] uppercase">
                  Buttons & Phosphor Bloom
                </div>
                <SliderRow
                  label="Button brightness"
                  value={settings.buttonBrightness}
                  min={0.6}
                  max={1.5}
                  step={0.02}
                  display={`${Math.round(settings.buttonBrightness * 100)}%`}
                  onChange={(v) => patch({ buttonBrightness: v })}
                />
                <SliderRow
                  label="Button shadow / glow"
                  value={settings.buttonGlow}
                  min={0}
                  max={2.2}
                  step={0.05}
                  display={`${Math.round(settings.buttonGlow * 100)}%`}
                  onChange={(v) => patch({ buttonGlow: v })}
                />
                <SliderRow
                  label="Global phosphor glow"
                  value={settings.globalGlow}
                  min={0}
                  max={2.0}
                  step={0.05}
                  display={`${Math.round(settings.globalGlow * 100)}%`}
                  onChange={(v) => patch({ globalGlow: v })}
                />
                <SliderRow
                  label="Text & heading glow"
                  value={settings.textGlow}
                  min={0}
                  max={2.0}
                  step={0.05}
                  display={`${Math.round(settings.textGlow * 100)}%`}
                  onChange={(v) => patch({ textGlow: v })}
                />
                <SliderRow
                  label="Border glow contrast"
                  value={settings.borderIntensity}
                  min={0.2}
                  max={2.0}
                  step={0.05}
                  display={`${Math.round(settings.borderIntensity * 100)}%`}
                  onChange={(v) => patch({ borderIntensity: v })}
                />

                {/* Live button preview inside tuner so user sees edits anywhere on page */}
                <div className="mt-3 border-t border-[#22C55E]/16 pt-3">
                  <div className="mb-2 text-[10px] text-[#96AD9E]">
                    Live sample
                  </div>
                  <div className="flex items-center gap-2.5">
                    <button
                      type="button"
                      className="zd-btn-primary min-h-[34px] flex-1 cursor-pointer px-3 text-[11px] font-semibold"
                    >
                      Primary CTA
                    </button>
                    <button
                      type="button"
                      className="zd-btn-ghost min-h-[34px] flex-1 cursor-pointer px-3 text-[11px]"
                    >
                      Ghost CTA
                    </button>
                  </div>
                </div>
              </div>
            )}

            {tab === 'motion' && (
              <div className="space-y-3">
                <div className="space-y-1.5 border-b border-[#22C55E]/16 pb-3">
                  <div className="text-[10px] font-semibold tracking-[0.14em] text-[#4ADE80] uppercase">
                    Hero 8-Bit Spawn
                  </div>
                  <SliderRow
                    label="Spawn duration"
                    value={settings.heroSpawnDurationMs}
                    min={200}
                    max={1200}
                    step={20}
                    display={`${settings.heroSpawnDurationMs}ms`}
                    onChange={(v) => patch({ heroSpawnDurationMs: v })}
                  />
                  <SliderRow
                    label="Glitch static intensity"
                    value={settings.heroGlitchIntensity}
                    min={0.3}
                    max={1.8}
                    step={0.1}
                    display={`${Math.round(settings.heroGlitchIntensity * 100)}%`}
                    onChange={(v) => patch({ heroGlitchIntensity: v })}
                  />
                </div>

                <div className="space-y-2">
                  <div className="text-[10px] font-semibold tracking-[0.14em] text-[#4ADE80] uppercase">
                    Replay Animations
                  </div>
                  <button
                    type="button"
                    onClick={onReplayHeroSpawn}
                    className="zd-btn-ghost flex min-h-[34px] w-full cursor-pointer items-center justify-between px-3 text-[11px]"
                  >
                    <span>Replay Hero 8-bit spawn</span>
                    <span className="text-[#4ADE80]">RUN</span>
                  </button>
                  <button
                    type="button"
                    onClick={onTriggerHeroFracture}
                    className="zd-btn-ghost flex min-h-[34px] w-full cursor-pointer items-center justify-between px-3 text-[11px]"
                  >
                    <span>Trigger Hero fracture crack</span>
                    <span className="text-[#4ADE80]">FIRE</span>
                  </button>
                  <button
                    type="button"
                    onClick={onReplayProtocolSignal}
                    className="zd-btn-ghost flex min-h-[34px] w-full cursor-pointer items-center justify-between px-3 text-[11px]"
                  >
                    <span>Replay Protocol 01→02→03</span>
                    <span className="text-[#4ADE80]">PULSE</span>
                  </button>
                  <button
                    type="button"
                    onClick={onReplayTerminalShutter}
                    className="zd-btn-ghost flex min-h-[34px] w-full cursor-pointer items-center justify-between px-3 text-[11px]"
                  >
                    <span>Replay CRT terminal shutter</span>
                    <span className="text-[#4ADE80]">BOOT</span>
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Footer actions */}
          <div className="flex items-center justify-between gap-2 border-t border-[#22C55E]/20 bg-[#040906] px-3 py-2">
            <button
              type="button"
              onClick={handleCopyConfig}
              className="cursor-pointer border border-[#22C55E]/35 bg-[#09140D] px-2.5 py-1.5 text-[10px] font-semibold text-[#EBF4EE] hover:border-[#ECFFF2] hover:text-[#ECFFF2]"
            >
              {copied ? 'COPIED JSON' : '[ Copy config ]'}
            </button>
            <button
              type="button"
              onClick={() => onChange({ ...DEFAULT_DEBUG_SETTINGS })}
              className="cursor-pointer border border-[#22C55E]/25 px-2.5 py-1.5 text-[10px] text-[#96AD9E] hover:border-[#4ADE80] hover:text-[#ECFFF2]"
            >
              [ Reset ]
            </button>
          </div>
        </aside>
      )}

      {/* Compact unobtrusive trigger pill */}
      <button
        type="button"
        data-interactive="true"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        title="Toggle Visual Debug Tuner (Shift+D)"
        className={`flex min-h-[36px] cursor-pointer items-center gap-2 border px-3 text-[11px] font-semibold tracking-[0.12em] transition-colors ${
          open
            ? 'border-[#ECFFF2] bg-[#09140D] text-[#ECFFF2]'
            : 'border-[#22C55E]/40 bg-[#050B07]/92 text-[#4ADE80] hover:border-[#ECFFF2] hover:text-[#ECFFF2]'
        }`}
      >
        <span
          aria-hidden="true"
          className={`h-1.5 w-1.5 ${open ? 'bg-[#ECFFF2]' : 'bg-[#4ADE80]'}`}
        />
        <span>{open ? 'CLOSE TUNER' : 'DEV // TUNER'}</span>
      </button>
    </div>
  );
}
