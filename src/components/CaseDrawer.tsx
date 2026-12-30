import { useEffect, useRef } from 'react';
import type { CaseFile } from '../data/content';
import { ScrambleText } from '../utils/scramble';

interface CaseDrawerProps {
  caseFile: CaseFile | null;
  onClose: () => void;
}

/**
 * Accessible sanitized case-file dossier slide-over sheet.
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
      className="fixed inset-0 z-50 flex justify-end bg-[#08060F]/86"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="zd-case-drawer-title"
        className="relative flex h-full w-full max-w-xl flex-col overflow-y-auto overscroll-contain border-l border-[#A855F7]/35 bg-[#0E0A1C] p-6 sm:p-8"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-[#A855F7]/20 pb-5">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-3 font-mono text-xs">
              <span translate="no" className="text-[#C084FC]">
                {caseFile.code}
              </span>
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
            className="zd-btn-ghost flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center font-mono text-base"
          >
            <span aria-hidden="true">×</span>
          </button>
        </div>

        {/* Recessed Metric Band (zero nested borders) */}
        <div className="my-6 grid grid-cols-3 gap-4 bg-[#08060F]/65 p-4 font-mono text-xs">
          <div className="flex flex-col justify-between">
            <div className="text-[#A29DB8]">Status</div>
            <ScrambleText
              text={caseFile.status}
              trigger={caseFile.id}
              durationMs={460}
              className="zd-core-glow mt-2 inline-block font-semibold text-[#F5ECFF]"
            />
          </div>
          <div className="flex flex-col justify-between">
            <div className="text-[#A29DB8]">Time to objective</div>
            <ScrambleText
              text={caseFile.timeToObjective}
              trigger={caseFile.id}
              durationMs={460}
              className="mt-2 inline-block font-semibold tabular-nums text-[#ECEBF4]"
            />
          </div>
          <div className="flex flex-col justify-between">
            <div className="text-[#A29DB8]">Severity</div>
            <div className="mt-2 font-semibold text-[#C084FC]">
              {caseFile.severity}
            </div>
          </div>
        </div>

        {/* Body */}
        <div className="space-y-6 text-sm leading-relaxed text-[#ECEBF4]">
          <div>
            <h4 className="mb-2 text-sm font-semibold text-[#ECEBF4]">
              Engagement summary
            </h4>
            <p className="max-w-[65ch] text-[#ECEBF4]/90">{caseFile.summary}</p>
          </div>

          <div>
            <h4 className="mb-3 text-sm font-semibold text-[#ECEBF4]">
              Simulated attack chain
            </h4>
            <ol className="space-y-3">
              {caseFile.attackChain.map((step, i) => (
                <li key={i} className="flex gap-3 text-[#ECEBF4]/90">
                  <span
                    translate="no"
                    className="mt-0.5 shrink-0 font-mono text-xs tabular-nums text-[#C084FC]"
                  >
                    {i + 1}.
                  </span>
                  <span>{step}</span>
                </li>
              ))}
            </ol>
          </div>

          <div className="bg-[#08060F]/65 p-4">
            <h4 className="mb-2 text-sm font-semibold text-[#ECEBF4]">
              Business impact
            </h4>
            <p className="text-[#ECEBF4]/90">{caseFile.impact}</p>
          </div>

          <div>
            <h4 className="mb-3 text-sm font-semibold text-[#ECEBF4]">
              Verified remediation
            </h4>
            <ul className="space-y-2">
              {caseFile.remediationChecklist.map((item, i) => (
                <li key={i} className="flex items-start gap-3 text-[#ECEBF4]/90">
                  <span
                    aria-hidden="true"
                    className="mt-0.5 font-mono text-xs text-[#F5ECFF]"
                  >
                    ✓
                  </span>
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>

        <div className="mt-8 flex items-center justify-between gap-4 border-t border-[#A855F7]/20 pt-5">
          <span className="font-mono text-xs text-[#A29DB8]">
            Sanitized portfolio dossier
          </span>
          <button
            type="button"
            data-interactive="true"
            onClick={onClose}
            className="zd-btn-ghost min-h-[44px] cursor-pointer px-5 font-mono text-xs font-medium tracking-wider"
          >
            Close dossier
          </button>
        </div>
      </div>
    </div>
  );
}
