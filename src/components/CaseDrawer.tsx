import { useEffect, useRef } from 'react';
import type { CaseFile } from '../data/content';
import { ScrambleText } from '../utils/scramble';

interface CaseDrawerProps {
  caseFile: CaseFile | null;
  onClose: () => void;
}

/**
 * Accessible sanitized case-file dossier drawer.
 * Focus-trapped, Esc-dismissible, overscroll-contained, zero backdrop-filter blur.
 */
export function CaseDrawer({ caseFile, onClose }: CaseDrawerProps) {
  const panelRef = useRef<HTMLDivElement | null>(null);
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!caseFile) return;

    const prevFocused = document.activeElement as HTMLElement | null;
    closeBtnRef.current?.focus();

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
        return;
      }

      if (e.key === 'Tab' && panelRef.current) {
        const focusable = panelRef.current.querySelectorAll<HTMLElement>(
          'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])',
        );
        if (focusable.length === 0) return;
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKeyDown);
      prevFocused?.focus();
    };
  }, [caseFile, onClose]);

  if (!caseFile) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-[#08060F]/88"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="zd-case-drawer-title"
        className="zd-card relative flex h-full w-full max-w-xl flex-col overflow-y-auto overscroll-contain border-y-0 border-r-0 p-6 sm:p-8"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-[#A855F7]/30 pb-5">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2.5 font-mono text-xs">
              <span translate="no" className="text-[#C084FC]">
                {caseFile.code}
              </span>
              <span className="text-[#A29DB8]">/</span>
              <span className="text-[#A29DB8]">{caseFile.sector}</span>
            </div>
            <h3
              id="zd-case-drawer-title"
              className="text-balance text-2xl font-semibold tracking-tight text-[#ECEBF4]"
            >
              {caseFile.title}
            </h3>
            <p className="text-sm text-[#A29DB8]">{caseFile.client}</p>
          </div>

          <button
            ref={closeBtnRef}
            type="button"
            data-interactive="true"
            onClick={onClose}
            aria-label="Close case dossier"
            className="zd-btn-ghost flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center font-mono text-sm"
          >
            <span aria-hidden="true">×</span>
          </button>
        </div>

        {/* Scrambled Metric Strip (restrained usage #3) */}
        <div className="my-5 grid grid-cols-3 gap-3 border border-[#A855F7]/30 bg-[#08060F]/85 p-3.5 font-mono text-xs">
          <div>
            <div className="text-[#A29DB8]">Status</div>
            <ScrambleText
              text={caseFile.status}
              trigger={caseFile.id}
              durationMs={460}
              className="zd-core-glow mt-1 inline-block font-semibold text-[#F5ECFF]"
            />
          </div>
          <div>
            <div className="text-[#A29DB8]">Time to Obj.</div>
            <ScrambleText
              text={caseFile.timeToObjective}
              trigger={caseFile.id}
              durationMs={460}
              className="mt-1 inline-block font-semibold tabular-nums text-[#ECEBF4]"
            />
          </div>
          <div>
            <div className="text-[#A29DB8]">Severity</div>
            <div className="mt-1 font-semibold text-[#C084FC]">
              {caseFile.severity}
            </div>
          </div>
        </div>

        {/* Body */}
        <div className="space-y-6 text-sm leading-relaxed text-[#ECEBF4]">
          <div>
            <h4 className="mb-2 font-mono text-xs text-[#C084FC]">
              Engagement Summary
            </h4>
            <p className="max-w-[65ch] text-[#ECEBF4]/90">{caseFile.summary}</p>
          </div>

          <div>
            <h4 className="mb-2.5 font-mono text-xs text-[#C084FC]">
              Simulated Attack Chain
            </h4>
            <ol className="space-y-2.5">
              {caseFile.attackChain.map((step, i) => (
                <li
                  key={i}
                  className="flex gap-3 border-l border-[#A855F7]/45 pl-3.5 text-[#ECEBF4]/90"
                >
                  <span
                    translate="no"
                    className="font-mono text-xs tabular-nums text-[#C084FC]"
                  >
                    {i + 1}.
                  </span>
                  <span>{step}</span>
                </li>
              ))}
            </ol>
          </div>

          <div className="border border-[#A855F7]/30 bg-[#08060F]/75 p-4">
            <h4 className="mb-1.5 font-mono text-xs text-[#C084FC]">
              Potential Business Impact
            </h4>
            <p className="text-[#ECEBF4]/90">{caseFile.impact}</p>
          </div>

          <div>
            <h4 className="mb-2.5 font-mono text-xs text-[#C084FC]">
              Verified Remediation Checklist
            </h4>
            <ul className="space-y-2">
              {caseFile.remediationChecklist.map((item, i) => (
                <li key={i} className="flex items-start gap-2.5 text-[#ECEBF4]/90">
                  <span
                    aria-hidden="true"
                    className="mt-0.5 font-mono text-xs text-[#F5ECFF]"
                  >
                    [✓]
                  </span>
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>

        <div className="mt-8 flex items-center justify-between border-t border-[#A855F7]/25 pt-5">
          <span className="font-mono text-xs text-[#A29DB8]">
            Sanitized portfolio simulation dossier
          </span>
          <button
            type="button"
            data-interactive="true"
            onClick={onClose}
            className="zd-btn-primary min-h-[44px] cursor-pointer px-5 font-mono text-xs font-semibold tracking-wider uppercase"
          >
            Close Dossier
          </button>
        </div>
      </div>
    </div>
  );
}
