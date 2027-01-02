import { useCallback, useEffect, useRef, useState, type MouseEvent } from 'react';
import { LidarSkyline } from './canvas/LidarSkyline';
import {
  PerimeterFracture,
  type PerimeterFractureHandle,
} from './canvas/PerimeterFracture';
import { ProbeField } from './canvas/ProbeField';
import { CapabilitiesSection } from './components/CapabilitiesSection';
import { CaseDrawer } from './components/CaseDrawer';
import { DebugMenu } from './components/DebugMenu';
import { HeroSpawnStage } from './components/HeroSpawnStage';
import { ProtocolSection } from './components/ProtocolSection';
import { ScopeForm } from './components/ScopeForm';
import { TacticalReticle } from './components/TacticalReticle';
import { TerminalStage } from './components/TerminalStage';
import { CASE_FILES, type CaseFile } from './data/content';
import {
  applyDebugCssVars,
  loadDebugSettings,
  saveDebugSettings,
  type DebugSettings,
} from './utils/debugSettings';
import { ScrambleText } from './utils/scramble';

const NAV_ITEMS = [
  { href: '#terminal', label: 'Terminal' },
  { href: '#capabilities', label: 'Capabilities' },
  { href: '#cases', label: 'Case files' },
  { href: '#protocol', label: 'Protocol' },
  { href: '#scope', label: 'Scope' },
] as const;

export function App() {
  const [bootSettled, setBootSettled] = useState(false);
  const [heroSpawnKey, setHeroSpawnKey] = useState(1);
  const [protocolReplayKey, setProtocolReplayKey] = useState(0);
  const [shutterReplayKey, setShutterReplayKey] = useState(0);
  const [activeCase, setActiveCase] = useState<CaseFile | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [caseScrambleTicks, setCaseScrambleTicks] = useState<
    Record<string, number>
  >({});
  const [debugSettings, setDebugSettings] = useState<DebugSettings>(() =>
    loadDebugSettings(),
  );

  const fractureRef = useRef<PerimeterFractureHandle | null>(null);
  const mobileMenuBtnRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    applyDebugCssVars(debugSettings);
    saveDebugSettings(debugSettings);
  }, [debugSettings]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setBootSettled(true);
    }, 340);
    return () => window.clearTimeout(timer);
  }, []);

  const handleCloseCase = useCallback(() => {
    setActiveCase(null);
  }, []);

  const handleHeroClick = (e: MouseEvent<HTMLElement>) => {
    if ((e.target as Element | null)?.closest('a, button')) return;
    fractureRef.current?.triggerAt(e.clientX, e.clientY);
  };

  const triggerCaseScramble = (id: string) => {
    setCaseScrambleTicks((prev) => ({ ...prev, [id]: (prev[id] ?? 0) + 1 }));
  };

  const handleReplayHeroSpawn = useCallback(() => {
    if (window.scrollY > 120) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
    setHeroSpawnKey((k) => k + 1);
  }, []);

  const handleTriggerHeroFracture = useCallback(() => {
    if (window.scrollY > 260) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
    fractureRef.current?.triggerRandom();
  }, []);

  const handleReplayProtocolSignal = useCallback(() => {
    const protoEl = document.getElementById('protocol');
    if (protoEl) {
      protoEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
    window.setTimeout(() => {
      setProtocolReplayKey((k) => k + 1);
    }, 220);
  }, []);

  const handleReplayTerminalShutter = useCallback(() => {
    const termEl = document.getElementById('terminal');
    if (termEl) {
      termEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
    window.setTimeout(() => {
      setShutterReplayKey((k) => k + 1);
    }, 220);
  }, []);

  // Manage Esc dismiss and scroll lock for the opaque mobile navigation drawer
  useEffect(() => {
    if (!mobileMenuOpen) return;
    // Manage Esc dismiss, scroll lock, and auto-close when resizing to desktop (>= 768px)
    const mq = window.matchMedia('(min-width: 768px)');
    if (mq.matches) {
      setMobileMenuOpen(false);
      return;
    }

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const onMediaChange = (e: MediaQueryListEvent) => {
      if (e.matches) {
        setMobileMenuOpen(false);
      }
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMobileMenuOpen(false);
        mobileMenuBtnRef.current?.focus();
      }
    };
    mq.addEventListener('change', onMediaChange);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      mq.removeEventListener('change', onMediaChange);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [mobileMenuOpen]);

  return (
    <div className="zd-hatch relative min-h-dvh bg-[#050B07] text-[#EBF4EE]">
      {/* Skip to main content for keyboard navigation */}
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[60] focus:bg-[#ECFFF2] focus:px-4 focus:py-2 focus:font-mono focus:text-xs focus:font-semibold focus:text-[#050B07]"
      >
        Skip to main content
      </a>

      {/* Global Background #6: Autonomous Probe Field (OFF by default, live toggleable via Debug Menu) */}
      {debugSettings.showProbeField && (
        <ProbeField opacity={debugSettings.probeFieldOpacity} />
      )}

      {/* Single static CRT scanline overlay — pointer-events none, zero blur, live tunable */}
      <div
        aria-hidden="true"
        className="zd-scanlines pointer-events-none fixed inset-0 z-30"
      />

      {/* Tactical Reticle [ ┼ ] — fine-pointer desktop only, OS cursor remains visible */}
      {debugSettings.showReticle && <TacticalReticle />}

      {/* Quiet Single-Line Sticky Header (opaque dark fill, NO backdrop-filter) */}
      <header className="sticky top-0 z-[35] border-b border-[#22C55E]/18 bg-[#050B07]/95">
        <div className="mx-auto flex h-16 max-w-[1180px] items-center justify-between gap-6 px-5 sm:px-8">
          <a
            href="#top"
            translate="no"
            className="zd-text-glow inline-flex min-h-[44px] items-center font-mono text-sm font-semibold tracking-wider text-[#EBF4EE] transition-colors duration-150 hover:text-[#ECFFF2]"
          >
            Zero&nbsp;Day
          </a>

          <nav
            aria-label="Primary navigation"
            className="hidden items-center gap-8 text-sm text-[#96AD9E] md:flex"
          >
            {NAV_ITEMS.map((item) => (
              <a
                key={item.href}
                href={item.href}
                className="py-2 transition-colors duration-150 hover:text-[#ECFFF2]"
              >
                {item.label}
              </a>
            ))}
          </nav>

          {/* Animated 2-bar mobile menu button */}
          <button
            ref={mobileMenuBtnRef}
            type="button"
            aria-expanded={mobileMenuOpen}
            aria-controls="mobile-nav-drawer"
            aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
            onClick={() => setMobileMenuOpen((open) => !open)}
            className="relative -mr-3 flex h-11 w-11 cursor-pointer items-center justify-center md:hidden"
          >
            <span
              aria-hidden="true"
              className={`absolute h-[1.5px] w-5 bg-[#EBF4EE] transition-transform duration-200 ease-out motion-reduce:transition-none ${
                mobileMenuOpen ? 'translate-y-0 rotate-45' : '-translate-y-1.5'
              }`}
            />
            <span
              aria-hidden="true"
              className={`absolute h-[1.5px] w-5 bg-[#EBF4EE] transition-transform duration-200 ease-out motion-reduce:transition-none ${
                mobileMenuOpen ? 'translate-y-0 -rotate-45' : 'translate-y-1.5'
              }`}
            />
          </button>
        </div>
      </header>

      {/* Continuously mounted opaque mobile navigation drawer (GPU opacity + transform, zero backdrop-filter) */}
      <nav
        id="mobile-nav-drawer"
        aria-label="Mobile navigation"
        aria-hidden={!mobileMenuOpen}
        inert={!mobileMenuOpen}
        className={`zd-mobile-drawer fixed inset-x-0 top-16 bottom-0 z-[34] flex flex-col bg-[#050B07] px-5 py-8 transition-[opacity,transform] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] sm:px-8 md:hidden ${
          mobileMenuOpen
            ? 'pointer-events-auto translate-y-0 opacity-100'
            : 'pointer-events-none -translate-y-3 opacity-0'
        }`}
      >
        <ul className="flex flex-col divide-y divide-[#22C55E]/18 border-t border-b border-[#22C55E]/18">
          {NAV_ITEMS.map((item, index) => (
            <li
              key={item.href}
              style={{
                transitionDelay: mobileMenuOpen ? `${index * 45 + 60}ms` : '0ms',
              }}
              className={`zd-mobile-drawer-item transition-[opacity,transform] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                mobileMenuOpen
                  ? 'translate-y-0 opacity-100'
                  : 'translate-y-4 opacity-0'
              }`}
            >
              <a
                href={item.href}
                onClick={() => setMobileMenuOpen(false)}
                className="flex min-h-14 items-center text-xl font-medium text-[#EBF4EE] transition-colors duration-150 hover:text-[#ECFFF2]"
              >
                {item.label}
              </a>
            </li>
          ))}
        </ul>
      </nav>

      {/* Main Content */}
      <main id="main-content" className="relative">
        {/* HERO SECTION: Full-bleed right-weighted stage on lg+, dedicated unobstructed stage below CTAs on < lg */}
        <section
          id="top"
          onClick={handleHeroClick}
          className="relative flex flex-col justify-center overflow-hidden lg:min-h-[min(82dvh,860px)]"
        >
          <div className="relative z-10 mx-auto w-full max-w-[1180px] px-5 pt-16 pb-8 sm:px-8 sm:pt-20 sm:pb-10 lg:py-24">
            <HeroSpawnStage
              spawnKey={heroSpawnKey}
              durationMs={debugSettings.heroSpawnDurationMs}
              glitchIntensity={debugSettings.heroGlitchIntensity}
            >
              {/* Restrained Scramble Usage #1: Bare mono boot line */}
              <div className="font-mono text-xs tracking-[0.16em] text-[#4ADE80]">
                <ScrambleText
                  text={bootSettled ? 'SIGNAL LOCKED' : 'CALIBRATING'}
                  trigger={`${bootSettled}-${heroSpawnKey}`}
                  durationMs={580}
                  className="zd-text-glow text-[#ECFFF2]"
                />
              </div>

              <div className="space-y-4">
                <h1
                  translate="no"
                  className="text-balance text-5xl font-bold tracking-[-0.03em] text-[#EBF4EE] sm:text-6xl lg:text-[74px] lg:leading-[1.0]"
                >
                  ZERO DAY
                </h1>
                <p className="text-pretty text-2xl font-medium tracking-tight text-[#4ADE80] sm:text-[28px] sm:leading-snug">
                  We break in before they do.
                </p>
                <p className="max-w-[46ch] text-base leading-relaxed text-[#96AD9E] sm:text-lg">
                  Authorized offensive security for financial and infrastructure
                  teams, paired with verified engineering remediation.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-6 pt-3">
                <a
                  href="#terminal"
                  className="zd-btn-primary inline-flex min-h-[44px] items-center justify-center px-6 font-mono text-xs font-semibold"
                >
                  Launch simulation
                </a>
                <a
                  href="#cases"
                  className="inline-flex min-h-[44px] items-center font-mono text-xs text-[#EBF4EE] underline decoration-[#22C55E]/70 underline-offset-8 transition-colors duration-150 hover:text-[#ECFFF2] hover:decoration-[#ECFFF2]"
                >
                  Read case files
                </a>
              </div>
            </HeroSpawnStage>
          </div>

          {debugSettings.showHeroFracture && (
            <div
              style={{ opacity: debugSettings.heroFractureOpacity }}
              className="relative h-[210px] w-full sm:h-[250px] lg:pointer-events-none lg:absolute lg:inset-y-0 lg:right-0 lg:left-[34%] lg:h-full lg:w-[66%]"
            >
              <PerimeterFracture ref={fractureRef} />
            </div>
          )}
        </section>

        {/* INTERACTIVE TERMINAL SECTION */}
        <section
          id="terminal"
          className="zd-anchor mx-auto max-w-[1180px] px-5 py-16 sm:px-8 sm:py-24"
        >
          <h2 className="mb-8 text-balance text-3xl font-semibold tracking-tight text-[#EBF4EE] sm:text-4xl">
            Interactive simulation
          </h2>

          <TerminalStage shutterReplayKey={shutterReplayKey} />
        </section>

        {/* CAPABILITIES SECTION — Interactive 4-vector briefing console with SVG schematics */}
        <CapabilitiesSection />

        {/* CASE FILES SECTION — Declassified Operations Ledger */}
        <section
          id="cases"
          className="zd-anchor mx-auto max-w-[1180px] px-5 py-16 sm:px-8 sm:py-24"
        >
          <h2 className="mb-10 text-balance text-3xl font-semibold tracking-tight text-[#EBF4EE] sm:text-4xl">
            Case files
          </h2>

          {/* Unified bleed wrapper ensures top, middle, and bottom borders span the exact same full width */}
          <div className="-mx-2 w-[calc(100%+1rem)] divide-y divide-[#22C55E]/20 border-t border-b border-[#22C55E]/20 sm:-mx-4 sm:w-[calc(100%+2rem)]">
            {CASE_FILES.map((file) => (
              <button
                key={file.id}
                type="button"
                data-interactive="true"
                onClick={() => setActiveCase(file)}
                onMouseEnter={() => triggerCaseScramble(file.id)}
                onFocus={() => triggerCaseScramble(file.id)}
                className="group grid w-full cursor-pointer grid-cols-1 gap-3 px-2 py-6 text-left transition-colors duration-150 hover:bg-[#22C55E]/[0.06] sm:px-4 lg:grid-cols-12 lg:items-center lg:gap-4"
              >
                <span
                  translate="no"
                  className="font-mono text-xs tabular-nums text-[#96AD9E] lg:col-span-2"
                >
                  {file.code}
                </span>

                <div className="space-y-0.5 lg:col-span-5">
                  <div className="text-lg font-semibold tracking-tight text-[#EBF4EE] transition-colors duration-150 group-hover:text-[#ECFFF2]">
                    {file.title}
                  </div>
                  <div className="text-sm text-[#96AD9E]">{file.sector}</div>
                </div>

                {/* Restrained Scramble Usage #3: Hover-enter-only status scramble */}
                <div className="font-mono text-xs lg:col-span-2">
                  <ScrambleText
                    text={file.status}
                    trigger={caseScrambleTicks[file.id] ?? 0}
                    skipInitial
                    durationMs={360}
                    className="zd-text-glow font-semibold tracking-wider text-[#ECFFF2]"
                  />
                </div>

                <div className="flex items-center justify-between gap-4 font-mono text-xs lg:col-span-3 lg:justify-end lg:gap-6">
                  <span className="tabular-nums text-[#EBF4EE]">
                    {file.timeToObjective}
                  </span>
                  <svg
                    viewBox="0 0 16 16"
                    fill="none"
                    aria-hidden="true"
                    className="h-4 w-4 shrink-0 text-[#4ADE80] transition-transform duration-150 ease-out group-hover:translate-x-1 group-hover:text-[#ECFFF2]"
                  >
                    <path
                      d="M6 3.5L10.5 8L6 12.5"
                      stroke="currentColor"
                      strokeWidth="1.5"
                      strokeLinecap="square"
                    />
                  </svg>
                </div>
              </button>
            ))}
          </div>
        </section>

        {/* PROTOCOL SECTION — Open Signal Rail with scroll-triggered 01 -> 02 -> 03 signal propagation */}
        <ProtocolSection replayKey={protocolReplayKey} />

        {/* SCOPE REQUEST SECTION — Flows seamlessly into footer LidarSkyline with zero border-t seam */}
        <section
          id="scope"
          className="zd-anchor mx-auto max-w-[1180px] px-5 pt-16 pb-10 sm:px-8 sm:pt-24 sm:pb-12"
        >
          <h2 className="mb-10 text-balance text-3xl font-semibold tracking-tight text-[#EBF4EE] sm:text-4xl">
            Request scope
          </h2>

          <ScopeForm />
        </section>
      </main>

      {/* FOOTER: Full-Bleed #4 Lidar Sweep Skyline (zero top border seam) */}
      <footer className="relative z-10">
        {debugSettings.showFooterLidar && <LidarSkyline />}

        <div className="border-t border-[#22C55E]/18 bg-[#050B07]">
          <div className="mx-auto flex max-w-[1180px] flex-col gap-4 px-5 py-6 font-mono text-xs text-[#96AD9E] sm:flex-row sm:items-center sm:justify-between sm:px-8">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
              <span translate="no" className="font-semibold text-[#EBF4EE]">
                Zero&nbsp;Day
              </span>
              <span>Fictional ethical hacking portfolio concept.</span>
            </div>

            <div className="flex flex-wrap items-center gap-5">
              {NAV_ITEMS.map((item) => (
                <a
                  key={item.href}
                  href={item.href}
                  className="transition-colors duration-150 hover:text-[#ECFFF2]"
                >
                  {item.label}
                </a>
              ))}
              <span translate="no" className="tabular-nums text-[#96AD9E]/75">
                © 2026 Zero&nbsp;Day
              </span>
            </div>
          </div>
        </div>
      </footer>

      {/* Sanitized Case Dossier Drawer */}
      <CaseDrawer caseFile={activeCase} onClose={handleCloseCase} />

      {/* Developer Visual Inspection & Tuning Menu (collapsed by default, Shift+D) */}
      <DebugMenu
        settings={debugSettings}
        onChange={setDebugSettings}
        onReplayHeroSpawn={handleReplayHeroSpawn}
        onTriggerHeroFracture={handleTriggerHeroFracture}
        onReplayProtocolSignal={handleReplayProtocolSignal}
        onReplayTerminalShutter={handleReplayTerminalShutter}
      />
    </div>
  );
}

export default App;
