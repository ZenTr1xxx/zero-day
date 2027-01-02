import { useEffect, useRef, useState } from 'react';
import { PROTOCOL_STEPS } from '../data/content';
import { prefersReducedMotion } from '../utils/scramble';

interface ProtocolSectionProps {
  replayKey: number;
}

// Choreographed timing offsets (ms) so signal departs 01 -> arrives at 02 -> relays -> arrives at 03
const NODE_DELAYS_MS = [0, 860, 1740] as const;
const RAIL_DELAYS_MS = [200, 1080, 1860] as const;

/**
 * Protocol Section — Open Signal Rail with scroll-triggered 01 -> 02 -> 03
 * phosphor signal wave choreography (desktop horizontal and mobile vertical).
 */
export function ProtocolSection({ replayKey }: ProtocolSectionProps) {
  const sectionRef = useRef<HTMLElement | null>(null);
  const hasPlayedRef = useRef(false);
  const [signalActive, setSignalActive] = useState<boolean>(() =>
    prefersReducedMotion(),
  );
  const [animCycle, setAnimCycle] = useState(0);

  // Trigger once when scrolled into view
  useEffect(() => {
    if (prefersReducedMotion()) {
      setSignalActive(true);
      hasPlayedRef.current = true;
      return;
    }

    const el = sectionRef.current;
    if (!el || hasPlayedRef.current) return;

    const fire = () => {
      if (hasPlayedRef.current) return;
      hasPlayedRef.current = true;
      setSignalActive(true);
      setAnimCycle((c) => c + 1);
      io.disconnect();
    };

    const io = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (entry && entry.isIntersecting && entry.intersectionRatio >= 0.28) {
          fire();
        }
      },
      { threshold: [0.28, 0.5] },
    );
    io.observe(el);

    return () => io.disconnect();
  }, []);

  // Support manual replay from Debug Menu
  useEffect(() => {
    if (replayKey === 0) return;
    hasPlayedRef.current = true;
    setSignalActive(true);
    setAnimCycle((c) => c + 1);
  }, [replayKey]);

  const nodeGlowStyle = {
    boxShadow:
      '0 0 calc(10px * var(--glow)) rgba(236, 255, 242, 0.92), 0 0 calc(22px * var(--glow)) rgba(34, 197, 94, 0.88)',
  };

  return (
    <section
      ref={sectionRef}
      id="protocol"
      className="zd-anchor mx-auto max-w-[1180px] px-5 py-16 sm:px-8 sm:py-24"
    >
      <h2 className="mb-12 text-balance text-3xl font-semibold tracking-tight text-[#EBF4EE] sm:text-4xl">
        Protocol
      </h2>

      <div key={animCycle} className="relative">
        {/* Desktop continuous base dim hairline axis */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute top-[3.5px] right-0 left-0 hidden h-px bg-[#22C55E]/22 md:block"
        />
        {/* Mobile continuous base dim vertical axis */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute top-3 bottom-3 left-[3.5px] w-px bg-[#22C55E]/22 md:hidden"
        />

        <ol className="grid gap-10 md:grid-cols-3 md:gap-10">
          {PROTOCOL_STEPS.map((step, idx) => {
            const nodeDelay = `${NODE_DELAYS_MS[idx]}ms`;
            const railDelay = `${RAIL_DELAYS_MS[idx]}ms`;
            const isLast = idx === PROTOCOL_STEPS.length - 1;
            const isMiddle = idx === 1;

            return (
              <li
                key={step.number}
                className="relative pl-8 md:pt-8 md:pl-0"
              >
                {/* DESKTOP HORIZONTAL SIGNAL RAIL SEGMENT (from this square node to the next node) */}
                <span
                  aria-hidden="true"
                  className={`pointer-events-none absolute -top-[2px] left-[4px] hidden h-[12px] overflow-hidden md:block ${
                    isLast ? 'right-0' : 'w-[calc(100%+2.5rem)]'
                  }`}
                >
                  {signalActive && (
                    <>
                      {/* Charged glowing rail trace */}
                      <span
                        className="zd-proto-rail-h-active absolute top-[5px] right-0 left-0 h-[2px] bg-[#4ADE80]/80"
                        style={{
                          animationDelay: railDelay,
                          animationDuration: isLast ? '420ms' : '660ms',
                          boxShadow:
                            '0 0 calc(8px * var(--glow)) rgba(74, 222, 128, 0.7)',
                        }}
                      />
                      {/* Traveling white-hot signal packet comet (GPU translate3d only) */}
                      {!isLast && (
                        <span
                          className="zd-proto-packet-h-active absolute inset-0"
                          style={{ animationDelay: railDelay }}
                        >
                          <span
                            className="absolute top-[4.5px] right-0 h-[3px] w-16"
                            style={{
                              background:
                                'linear-gradient(90deg, rgba(34,197,94,0) 0%, rgba(74,222,128,0.88) 58%, #ECFFF2 100%)',
                              boxShadow:
                                '0 0 calc(10px * var(--glow)) rgba(236, 255, 242, 0.95)',
                            }}
                          />
                        </span>
                      )}
                    </>
                  )}
                </span>

                {/* MOBILE VERTICAL SIGNAL RAIL SEGMENT (from this square node down to next node) */}
                {!isLast && (
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute top-[15px] -left-[2px] h-[calc(100%+2.5rem)] w-[12px] overflow-hidden md:hidden"
                  >
                    {signalActive && (
                      <>
                        <span
                          className="zd-proto-rail-v-active absolute top-0 bottom-0 left-[5px] w-[2px] bg-[#4ADE80]/80"
                          style={{
                            animationDelay: railDelay,
                            boxShadow:
                              '0 0 calc(8px * var(--glow)) rgba(74, 222, 128, 0.7)',
                          }}
                        />
                        <span
                          className="zd-proto-packet-v-active absolute inset-0"
                          style={{ animationDelay: railDelay }}
                        >
                          <span
                            className="absolute bottom-0 left-[4.5px] h-14 w-[3px]"
                            style={{
                              background:
                                'linear-gradient(180deg, rgba(34,197,94,0) 0%, rgba(74,222,128,0.88) 58%, #ECFFF2 100%)',
                              boxShadow:
                                '0 0 calc(10px * var(--glow)) rgba(236, 255, 242, 0.95)',
                            }}
                          />
                        </span>
                      </>
                    )}
                  </span>
                )}

                {/* Crisp square phosphor node on the continuous signal rail */}
                <span
                  aria-hidden="true"
                  className="absolute top-[11px] left-0 z-10 h-2 w-2 md:top-0"
                >
                  {/* Primary expanding square signal pulse ring */}
                  {signalActive && (
                    <span
                      className="zd-proto-ring-active pointer-events-none absolute inset-0 border border-[#ECFFF2]"
                      style={{ animationDelay: nodeDelay }}
                    />
                  )}
                  {/* Secondary relay pulse ring on Node 02 (receive + re-transmit beat) */}
                  {signalActive && isMiddle && (
                    <span
                      className="zd-proto-ring-active pointer-events-none absolute inset-0 border border-[#4ADE80]"
                      style={{ animationDelay: `${NODE_DELAYS_MS[1] + 140}ms` }}
                    />
                  )}
                  {/* Square phosphor core */}
                  <span
                    className={`block h-full w-full rounded-none ${
                      signalActive
                        ? 'zd-proto-node-active bg-[#ECFFF2]'
                        : 'bg-[#22C55E]/35 opacity-45'
                    }`}
                    style={
                      signalActive
                        ? { ...nodeGlowStyle, animationDelay: nodeDelay }
                        : undefined
                    }
                  />
                </span>

                {/* Step typography illuminates sequentially as signal hits each node */}
                <div
                  className={`space-y-3 ${
                    signalActive ? 'zd-proto-step-active' : 'opacity-35'
                  }`}
                  style={
                    signalActive ? { animationDelay: nodeDelay } : undefined
                  }
                >
                  <div className="flex items-baseline gap-4">
                    <span
                      translate="no"
                      className="zd-core-glow font-mono text-3xl font-semibold leading-none tabular-nums text-[#ECFFF2] sm:text-4xl"
                    >
                      {step.number}
                    </span>
                    <span className="font-mono text-xs tabular-nums text-[#4ADE80]">
                      {step.window}
                    </span>
                  </div>

                  <h3 className="text-xl font-semibold tracking-tight text-[#EBF4EE]">
                    {step.title}
                  </h3>

                  <p className="max-w-[34ch] text-sm leading-relaxed text-[#96AD9E]">
                    {step.description}
                  </p>

                  <p className="pt-1 text-sm text-[#EBF4EE]/80">
                    {step.artifact}
                  </p>
                </div>
              </li>
            );
          })}
        </ol>
      </div>
    </section>
  );
}
