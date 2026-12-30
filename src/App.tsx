import { useCallback, useState } from 'react';
import { LidarSkyline } from './canvas/LidarSkyline';
import { PerimeterFracture } from './canvas/PerimeterFracture';
import { ProbeField } from './canvas/ProbeField';
import { CaseDrawer } from './components/CaseDrawer';
import { CrtBoot } from './components/CrtBoot';
import { ScopeForm } from './components/ScopeForm';
import { TacticalReticle } from './components/TacticalReticle';
import { TerminalSim } from './components/TerminalSim';
import {
  CAPABILITIES,
  CASE_FILES,
  PROTOCOL_STEPS,
  type CaseFile,
} from './data/content';
import { ScrambleText } from './utils/scramble';

export function App() {
  const [bootSettled, setBootSettled] = useState(false);
  const [activeCase, setActiveCase] = useState<CaseFile | null>(null);
  const [hoveredCaseId, setHoveredCaseId] = useState<string | null>(null);

  const handleBootSettled = useCallback(() => {
    setBootSettled(true);
  }, []);

  const handleCloseCase = useCallback(() => {
    setActiveCase(null);
  }, []);

  return (
    <div className="zd-hatch relative min-h-dvh bg-[#08060F] text-[#ECEBF4]">
      {/* Skip to main content for keyboard navigation */}
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[60] focus:bg-[#F5ECFF] focus:px-4 focus:py-2 focus:font-mono focus:text-xs focus:font-semibold focus:text-[#08060F]"
      >
        Skip to main content
      </a>

      {/* Global Background #6: Autonomous Probe Field (zero cursor reaction) */}
      <ProbeField />

      {/* Single static CRT scanline overlay — pointer-events none, zero blur */}
      <div
        aria-hidden="true"
        className="zd-scanlines pointer-events-none fixed inset-0 z-30 opacity-65"
      />

      {/* Tactical Reticle [ ┼ ] — fine-pointer desktop only, OS cursor remains visible */}
      <TacticalReticle />

      {/* Non-skippable CRT Power-On Sequence (~1.05s) */}
      <CrtBoot onSettled={handleBootSettled} />

      {/* Minimal Sticky Header (opaque dark fill, NO backdrop-filter blur) */}
      <header className="sticky top-0 z-20 border-b border-[#A855F7]/30 bg-[#08060F]/94">
        <div className="mx-auto flex h-16 max-w-[1180px] items-center justify-between gap-4 px-5 sm:px-8">
          <a
            href="#top"
            translate="no"
            className="flex min-h-[44px] items-center gap-2.5 font-mono text-sm font-semibold tracking-wider text-[#ECEBF4] transition-colors duration-150 hover:text-[#F5ECFF]"
          >
            <span
              aria-hidden="true"
              className="inline-flex h-6 w-6 items-center justify-center border border-[#A855F7]/75 bg-[#A855F7]/15 text-[11px] text-[#F5ECFF]"
            >
              ZD
            </span>
            <span className="zd-text-glow">Zero&nbsp;Day</span>
          </a>

          <nav
            aria-label="Primary navigation"
            className="hidden items-center gap-7 font-mono text-xs text-[#A29DB8] md:flex"
          >
            <a
              href="#terminal"
              className="py-2 transition-colors duration-150 hover:text-[#F5ECFF]"
            >
              Terminal
            </a>
            <a
              href="#capabilities"
              className="py-2 transition-colors duration-150 hover:text-[#F5ECFF]"
            >
              Capabilities
            </a>
            <a
              href="#cases"
              className="py-2 transition-colors duration-150 hover:text-[#F5ECFF]"
            >
              Cases
            </a>
            <a
              href="#protocol"
              className="py-2 transition-colors duration-150 hover:text-[#F5ECFF]"
            >
              Protocol
            </a>
          </nav>

          <a
            href="#terminal"
            className="zd-btn-primary inline-flex min-h-[40px] items-center px-4 font-mono text-xs font-semibold tracking-wider uppercase"
          >
            Run Sim
          </a>
        </div>
      </header>

      {/* Main Content */}
      <main id="main-content" className="relative z-10">
        {/* HERO SECTION */}
        <section
          id="top"
          className="mx-auto max-w-[1180px] px-5 pt-14 pb-20 sm:px-8 sm:pt-20 sm:pb-24 lg:pt-24"
        >
          <div className="grid items-center gap-10 lg:grid-cols-12 lg:gap-12">
            {/* Left Copy Column */}
            <div className="space-y-6 lg:col-span-6">
              {/* Restrained Scramble Usage #1: Hero boot status line */}
              <div className="inline-flex items-center gap-2.5 border border-[#A855F7]/45 bg-[#0E0A1C]/90 px-3 py-1.5 font-mono text-xs text-[#C084FC]">
                <span
                  aria-hidden="true"
                  className="h-2 w-2 rounded-full bg-[#F5ECFF] shadow-[0_0_8px_rgba(168,85,247,0.95)]"
                />
                <ScrambleText
                  text={
                    bootSettled
                      ? 'SIGNAL_LOCKED // ZERO_DAY'
                      : 'BOOTING // SIGNAL'
                  }
                  trigger={bootSettled}
                  durationMs={620}
                  className="zd-text-glow tracking-wider text-[#F5ECFF]"
                />
              </div>

              <div className="space-y-4">
                <h1
                  translate="no"
                  className="text-balance text-5xl font-bold tracking-[-0.03em] text-[#ECEBF4] sm:text-6xl lg:text-[68px] lg:leading-[1.02]"
                >
                  ZERO DAY
                </h1>
                <p className="text-pretty text-2xl font-medium tracking-tight text-[#C084FC] sm:text-[28px] sm:leading-snug">
                  We break in before they do.
                </p>
                <p className="max-w-[54ch] text-base leading-relaxed text-[#A29DB8] sm:text-lg">
                  Authorized offensive security for banks, global commerce, and
                  critical logistics. We breach live production paths under strict
                  rules of engagement, then hand your engineers the exact blueprint
                  to seal every entry point.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-3.5 pt-2">
                <a
                  href="#terminal"
                  className="zd-btn-primary inline-flex min-h-[46px] items-center justify-center px-6 font-mono text-xs font-semibold tracking-wider uppercase"
                >
                  Launch Sim
                </a>
                <a
                  href="#cases"
                  className="zd-btn-ghost inline-flex min-h-[46px] items-center justify-center px-6 font-mono text-xs font-medium tracking-wider uppercase"
                >
                  Case Files
                </a>
              </div>
            </div>

            {/* Right Canvas Column: #3 Perimeter Fracture */}
            <div className="lg:col-span-6">
              <PerimeterFracture />
            </div>
          </div>
        </section>

        {/* INTERACTIVE TERMINAL SECTION */}
        <section
          id="terminal"
          className="zd-anchor mx-auto max-w-[1180px] px-5 py-14 sm:px-8 sm:py-20"
        >
          <div className="mb-8 max-w-[64ch] space-y-2.5">
            <h2 className="text-balance text-3xl font-semibold tracking-tight text-[#ECEBF4] sm:text-4xl">
              Run a Red Team Simulation
            </h2>
            <p className="text-base leading-relaxed text-[#A29DB8]">
              Step through an authorized breach path from operator sign-in to
              verified remediation. Use your keyboard or click every control.
            </p>
          </div>

          <TerminalSim />
        </section>

        {/* CAPABILITIES SECTION (4 glowing-border cards, 2x2 asymmetric grid) */}
        <section
          id="capabilities"
          className="zd-anchor mx-auto max-w-[1180px] px-5 py-14 sm:px-8 sm:py-20"
        >
          <div className="mb-10 max-w-[64ch] space-y-2.5">
            <h2 className="text-balance text-3xl font-semibold tracking-tight text-[#ECEBF4] sm:text-4xl">
              Offensive Capabilities
            </h2>
            <p className="text-base leading-relaxed text-[#A29DB8]">
              Every engagement focuses on chained, real-world adversary paths rather
              than automated vulnerability checklists.
            </p>
          </div>

          <div className="grid gap-5 md:grid-cols-12">
            {CAPABILITIES.map((cap) => (
              <article
                key={cap.id}
                data-interactive="true"
                className={`zd-card zd-card-interactive flex flex-col justify-between p-6 sm:p-7 ${
                  cap.spanWide ? 'md:col-span-7' : 'md:col-span-5'
                }`}
              >
                <div className="space-y-3">
                  <div className="font-mono text-xs text-[#C084FC]">{cap.tag}</div>
                  <h3 className="text-xl font-semibold tracking-tight text-[#ECEBF4]">
                    {cap.title}
                  </h3>
                  <p className="max-w-[58ch] text-sm leading-relaxed text-[#A29DB8] sm:text-[15px]">
                    {cap.summary}
                  </p>
                </div>

                <div className="mt-6 border-t border-[#A855F7]/25 pt-4 font-mono text-xs text-[#ECEBF4]/85">
                  <span className="text-[#C084FC]">Output: </span>
                  {cap.deliverable}
                </div>
              </article>
            ))}
          </div>
        </section>

        {/* SANITIZED CASE FILES SECTION */}
        <section
          id="cases"
          className="zd-anchor mx-auto max-w-[1180px] px-5 py-14 sm:px-8 sm:py-20"
        >
          <div className="mb-10 max-w-[64ch] space-y-2.5">
            <h2 className="text-balance text-3xl font-semibold tracking-tight text-[#ECEBF4] sm:text-4xl">
              Sanitized Case Files
            </h2>
            <p className="text-base leading-relaxed text-[#A29DB8]">
              Representative breach dossiers across clearing banks, high-volume
              commerce, and continental freight networks. Select a file to inspect
              the full attack chain and verified fixes.
            </p>
          </div>

          <div className="grid gap-5 lg:grid-cols-3">
            {CASE_FILES.map((file) => {
              const isHovered = hoveredCaseId === file.id;
              return (
                <button
                  key={file.id}
                  type="button"
                  data-interactive="true"
                  onClick={() => setActiveCase(file)}
                  onMouseEnter={() => setHoveredCaseId(file.id)}
                  onMouseLeave={() => setHoveredCaseId(null)}
                  onFocus={() => setHoveredCaseId(file.id)}
                  onBlur={() => setHoveredCaseId(null)}
                  className="zd-card zd-card-interactive group flex h-full cursor-pointer flex-col justify-between p-6 text-left"
                >
                  <div className="space-y-4">
                    <div className="flex items-center justify-between gap-2 font-mono text-xs">
                      <span translate="no" className="text-[#A29DB8]">
                        {file.code}
                      </span>
                      {/* Restrained Scramble Usage #3: Case dossier status badge */}
                      <ScrambleText
                        text={file.status}
                        trigger={isHovered ? `${file.id}-on` : `${file.id}-off`}
                        durationMs={380}
                        className="zd-text-glow border border-[#A855F7]/55 bg-[#A855F7]/15 px-2 py-0.5 text-[11px] font-semibold tracking-wider text-[#F5ECFF]"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <div className="font-mono text-xs text-[#C084FC]">
                        {file.sector}
                      </div>
                      <h3 className="text-lg font-semibold tracking-tight text-[#ECEBF4] group-hover:text-[#F5ECFF]">
                        {file.title}
                      </h3>
                      <p className="text-sm leading-relaxed text-[#A29DB8]">
                        {file.summary}
                      </p>
                    </div>
                  </div>

                  <div className="mt-6 space-y-3 border-t border-[#A855F7]/25 pt-4 font-mono text-xs">
                    <div className="flex items-center justify-between tabular-nums">
                      <span className="text-[#A29DB8]">Time to objective</span>
                      <span className="font-semibold text-[#ECEBF4]">
                        {file.timeToObjective}
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-[#A29DB8]">Exposed path</span>
                      <span className="text-[#C084FC]">{file.exposedAssets}</span>
                    </div>
                    <div className="pt-1 text-[#F5ECFF] underline-offset-4 group-hover:underline">
                      Open Dossier
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        {/* ENGAGEMENT PROTOCOL SECTION (01 / 02 / 03 strictly for this sequence) */}
        <section
          id="protocol"
          className="zd-anchor mx-auto max-w-[1180px] px-5 py-14 sm:px-8 sm:py-20"
        >
          <div className="mb-10 max-w-[64ch] space-y-2.5">
            <h2 className="text-balance text-3xl font-semibold tracking-tight text-[#ECEBF4] sm:text-4xl">
              Engagement Protocol
            </h2>
            <p className="text-base leading-relaxed text-[#A29DB8]">
              Three tight phases built for speed, zero production disruption, and
              provable risk closure.
            </p>
          </div>

          <ol className="grid gap-5 md:grid-cols-3">
            {PROTOCOL_STEPS.map((step) => (
              <li
                key={step.number}
                className="zd-card relative flex flex-col justify-between p-6"
              >
                <div className="space-y-3.5">
                  <div className="flex items-center justify-between font-mono text-xs">
                    <span
                      translate="no"
                      className="zd-core-glow text-lg font-bold tabular-nums text-[#F5ECFF]"
                    >
                      {step.number}
                    </span>
                    <span className="tabular-nums text-[#C084FC]">
                      {step.window}
                    </span>
                  </div>
                  <h3 className="text-xl font-semibold tracking-tight text-[#ECEBF4]">
                    {step.title}
                  </h3>
                  <p className="text-sm leading-relaxed text-[#A29DB8]">
                    {step.description}
                  </p>
                </div>

                <div className="mt-6 border-t border-[#A855F7]/25 pt-3.5 font-mono text-xs text-[#ECEBF4]/85">
                  {step.artifact}
                </div>
              </li>
            ))}
          </ol>
        </section>

        {/* CONTACT / SCOPE REQUEST SECTION */}
        <section
          id="scope"
          className="zd-anchor mx-auto max-w-[1180px] px-5 pt-14 pb-16 sm:px-8 sm:pt-20 sm:pb-24"
        >
          <div className="grid gap-10 lg:grid-cols-12 lg:items-start">
            <div className="space-y-4 lg:col-span-5">
              <h2 className="text-balance text-3xl font-semibold tracking-tight text-[#ECEBF4] sm:text-4xl">
                Request Engagement Scope
              </h2>
              <p className="max-w-[46ch] text-base leading-relaxed text-[#A29DB8]">
                Define your target perimeter, critical systems, and readiness goals.
                We reply with a scoped rules-of-engagement brief and fixed testing
                window.
              </p>
              <div className="border-l-2 border-[#A855F7]/65 pl-4 font-mono text-xs leading-relaxed text-[#A29DB8]">
                Concept portfolio project — Zero&nbsp;Day is a fictional security
                firm. No messages are transmitted from this site.
              </div>
            </div>

            <div className="lg:col-span-7">
              <ScopeForm />
            </div>
          </div>
        </section>
      </main>

      {/* FOOTER: Full-Bleed #4 Lidar Sweep Skyline */}
      <footer className="relative z-10 border-t border-[#A855F7]/35 bg-[#08060F]/95">
        <LidarSkyline />

        <div className="border-t border-[#A855F7]/20">
          <div className="mx-auto flex max-w-[1180px] flex-col gap-4 px-5 py-6 font-mono text-xs text-[#A29DB8] sm:flex-row sm:items-center sm:justify-between sm:px-8">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
              <span translate="no" className="font-semibold text-[#ECEBF4]">
                Zero&nbsp;Day
              </span>
              <span>Concept portfolio project — fictional ethical-hacking firm.</span>
            </div>

            <div className="flex flex-wrap items-center gap-5">
              <a
                href="#terminal"
                className="transition-colors duration-150 hover:text-[#F5ECFF]"
              >
                Terminal
              </a>
              <a
                href="#capabilities"
                className="transition-colors duration-150 hover:text-[#F5ECFF]"
              >
                Capabilities
              </a>
              <a
                href="#cases"
                className="transition-colors duration-150 hover:text-[#F5ECFF]"
              >
                Cases
              </a>
              <a
                href="#scope"
                className="transition-colors duration-150 hover:text-[#F5ECFF]"
              >
                Scope
              </a>
              <span translate="no" className="tabular-nums text-[#A29DB8]/75">
                © 2026 Zero&nbsp;Day
              </span>
            </div>
          </div>
        </div>
      </footer>

      {/* Sanitized Case Dossier Drawer */}
      <CaseDrawer caseFile={activeCase} onClose={handleCloseCase} />
    </div>
  );
}
export default App;
