import { useRef, useState, type KeyboardEvent } from 'react';
import { CAPABILITIES, type CapabilityItem } from '../data/content';
import { ScrambleText } from '../utils/scramble';

const TAB_LABELS: Record<string, string> = {
  'external-red-teaming': 'External Red Teaming',
  'ransomware-drills': 'Ransomware Drills',
  'api-cloud-audits': 'API & Cloud Audits',
  'executive-remediation': 'Executive Remediation',
};

const SIGNAL_TAGS: Record<string, string> = {
  'external-red-teaming': 'PERIMETER VECTOR',
  'ransomware-drills': 'CONTAINMENT DRILL',
  'api-cloud-audits': 'TRUST BOUNDARY',
  'executive-remediation': 'FIX ATTESTATION',
};

function NodeDot({
  cx,
  cy,
  label,
  hot = false,
  labelY,
}: {
  cx: number;
  cy: number;
  label: string;
  hot?: boolean;
  labelY: number;
}) {
  return (
    <g>
      {hot && (
        <circle
          cx={cx}
          cy={cy}
          r={12}
          fill="rgba(34, 197, 94, 0.14)"
          stroke="rgba(74, 222, 128, 0.52)"
          strokeWidth={1}
        />
      )}
      <circle
        cx={cx}
        cy={cy}
        r={hot ? 4.5 : 3.5}
        fill={hot ? '#ECFFF2' : '#4ADE80'}
      />
      <text
        x={cx}
        y={labelY}
        textAnchor="middle"
        fill={hot ? '#ECFFF2' : '#96AD9E'}
        fontSize="10"
        fontFamily="JetBrains Mono, ui-monospace, monospace"
        letterSpacing="0.08em"
      >
        {label}
      </text>
    </g>
  );
}

function CapabilitySchematic({ id }: { id: string }) {
  return (
    <svg
      key={id}
      viewBox="0 0 480 230"
      fill="none"
      aria-hidden="true"
      className="h-auto w-full select-none"
    >
      {/* Subtle corner registration ticks (open blueprint feel, zero frame box) */}
      <path
        d="M10 22V10H22M470 22V10H458M10 208V220H22M470 208V220H458"
        stroke="rgba(34, 197, 94, 0.28)"
        strokeWidth="1"
      />
      {/* Faint horizontal baseline reference */}
      <path
        d="M28 115H452"
        stroke="rgba(34, 197, 94, 0.11)"
        strokeWidth="1"
        strokeDasharray="3 6"
      />

      {id === 'external-red-teaming' && (
        <g>
          {/* Perimeter dashed firewall plane */}
          <path
            d="M174 36V194"
            stroke="rgba(34, 197, 94, 0.34)"
            strokeWidth="1"
            strokeDasharray="4 4"
          />
          <text
            x="174"
            y="26"
            textAnchor="middle"
            fill="rgba(150, 173, 158, 0.72)"
            fontSize="9"
            fontFamily="JetBrains Mono, ui-monospace, monospace"
            letterSpacing="0.12em"
          >
            EDGE
          </text>
          {/* Alternate blocked surface */}
          <path
            d="M66 115L154 166"
            stroke="rgba(150, 173, 158, 0.22)"
            strokeWidth="1.2"
          />
          <path
            d="M168 160L180 172M180 160L168 172"
            stroke="rgba(150, 173, 158, 0.45)"
            strokeWidth="1.2"
          />
          {/* Active breach path piercing edge and pivoting to core */}
          <path
            pathLength={1}
            d="M66 115 C118 115 128 68 174 68 C222 68 238 115 292 115 L408 115"
            stroke="#4ADE80"
            strokeWidth="1.6"
            className="zd-cap-trace"
          />
          <path
            pathLength={1}
            d="M66 115 C118 115 128 68 174 68 C222 68 238 115 292 115 L408 115"
            stroke="rgba(236, 255, 242, 0.35)"
            strokeWidth="4"
            className="zd-cap-trace"
          />
          <NodeDot cx={66} cy={115} label="EXTERNAL" labelY={140} />
          <NodeDot cx={174} cy={68} label="ENTRY" labelY={52} />
          <NodeDot cx={292} cy={115} label="PIVOT" labelY={140} />
          <NodeDot cx={408} cy={115} label="OBJECTIVE" labelY={146} hot />
        </g>
      )}

      {id === 'ransomware-drills' && (
        <g>
          {/* Containment segmentation barriers */}
          <path
            d="M326 42V188"
            stroke="#ECFFF2"
            strokeWidth="1.4"
            strokeDasharray="6 4"
            pathLength={1}
            className="zd-cap-trace"
          />
          <text
            x="326"
            y="28"
            textAnchor="middle"
            fill="#4ADE80"
            fontSize="9"
            fontFamily="JetBrains Mono, ui-monospace, monospace"
            letterSpacing="0.12em"
          >
            ISOLATED
          </text>
          {/* Lateral spread branches halted before domain core */}
          <path
            pathLength={1}
            d="M68 115H172 L248 64 H316"
            stroke="#4ADE80"
            strokeWidth="1.5"
            className="zd-cap-trace"
          />
          <path
            pathLength={1}
            d="M172 115H316"
            stroke="#4ADE80"
            strokeWidth="1.5"
            className="zd-cap-trace"
          />
          <path
            pathLength={1}
            d="M172 115 L248 166 H316"
            stroke="rgba(74, 222, 128, 0.72)"
            strokeWidth="1.3"
            className="zd-cap-trace"
          />
          {/* Quiet shielded connection beyond barrier */}
          <path
            d="M336 115H412"
            stroke="rgba(150, 173, 158, 0.25)"
            strokeWidth="1"
            strokeDasharray="3 5"
          />
          <NodeDot cx={68} cy={115} label="FOOTHOLD" labelY={140} />
          <NodeDot cx={172} cy={115} label="RELAY" labelY={140} />
          <NodeDot cx={248} cy={64} label="SUBNET A" labelY={48} />
          <NodeDot cx={248} cy={166} label="SUBNET B" labelY={190} />
          <NodeDot cx={412} cy={115} label="CORE AD" labelY={146} hot />
        </g>
      )}

      {id === 'api-cloud-audits' && (
        <g>
          {/* Layered trust boundary seams */}
          <rect
            x="138"
            y="50"
            width="204"
            height="130"
            stroke="rgba(34, 197, 94, 0.24)"
            strokeWidth="1"
            strokeDasharray="4 4"
          />
          <text
            x="240"
            y="40"
            textAnchor="middle"
            fill="rgba(150, 173, 158, 0.72)"
            fontSize="9"
            fontFamily="JetBrains Mono, ui-monospace, monospace"
            letterSpacing="0.12em"
          >
            CLOUD TRUST ZONE
          </text>
          {/* Request / token chain */}
          <path
            pathLength={1}
            d="M66 115H174 C210 115 212 82 248 82 C284 82 288 148 316 148 L410 115"
            stroke="#4ADE80"
            strokeWidth="1.6"
            className="zd-cap-trace"
          />
          <path
            pathLength={1}
            d="M174 115 C208 115 214 148 248 148 H316"
            stroke="rgba(74, 222, 128, 0.4)"
            strokeWidth="1.2"
            strokeDasharray="3 4"
            className="zd-cap-trace"
          />
          <NodeDot cx={66} cy={115} label="CLIENT" labelY={140} />
          <NodeDot cx={174} cy={115} label="API EDGE" labelY={140} />
          <NodeDot cx={248} cy={82} label="JWT" labelY={68} />
          <NodeDot cx={316} cy={148} label="IAM" labelY={172} />
          <NodeDot cx={410} cy={115} label="PATCH PR" labelY={146} hot />
        </g>
      )}

      {id === 'executive-remediation' && (
        <g>
          {/* Three finding streams converging into ranked fix queue */}
          <path
            pathLength={1}
            d="M74 62 C136 62 146 115 204 115 H310 L406 115"
            stroke="#4ADE80"
            strokeWidth="1.4"
            className="zd-cap-trace"
          />
          <path
            pathLength={1}
            d="M74 115H204"
            stroke="#4ADE80"
            strokeWidth="1.6"
            className="zd-cap-trace"
          />
          <path
            pathLength={1}
            d="M74 168 C136 168 146 115 204 115"
            stroke="rgba(74, 222, 128, 0.72)"
            strokeWidth="1.3"
            className="zd-cap-trace"
          />
          {/* Verification retest loop */}
          <path
            pathLength={1}
            d="M310 115 C310 176 204 176 204 128"
            stroke="rgba(236, 255, 242, 0.5)"
            strokeWidth="1.2"
            strokeDasharray="4 4"
            className="zd-cap-trace"
          />
          <text
            x="257"
            y="188"
            textAnchor="middle"
            fill="#96AD9E"
            fontSize="9"
            fontFamily="JetBrains Mono, ui-monospace, monospace"
            letterSpacing="0.1em"
          >
            RETEST LOOP
          </text>
          <NodeDot cx={74} cy={62} label="CRIT" labelY={48} />
          <NodeDot cx={74} cy={115} label="HIGH" labelY={140} />
          <NodeDot cx={74} cy={168} label="MED" labelY={190} />
          <NodeDot cx={204} cy={115} label="QUEUE" labelY={98} />
          <NodeDot cx={310} cy={115} label="PATCH" labelY={98} />
          <NodeDot cx={406} cy={115} label="VERIFIED" labelY={146} hot />
        </g>
      )}
    </svg>
  );
}

/**
 * Interactive 4-vector Capabilities briefing console.
 * Replaces the templated sticky-left-rail list with a calm horizontal selector,
 * sliding phosphor active indicator, and per-discipline kill-chain schematics.
 */
export function CapabilitiesSection() {
  const [activeIndex, setActiveIndex] = useState(0);
  const [switchTick, setSwitchTick] = useState(0);
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const active: CapabilityItem = CAPABILITIES[activeIndex];

  const selectIndex = (nextIdx: number, moveFocus = false) => {
    const normalized = (nextIdx + CAPABILITIES.length) % CAPABILITIES.length;
    if (normalized !== activeIndex) {
      setActiveIndex(normalized);
      setSwitchTick((t) => t + 1);
    }
    if (moveFocus) {
      tabRefs.current[normalized]?.focus();
    }
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLButtonElement>, idx: number) => {
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      selectIndex(idx + 1, true);
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      selectIndex(idx - 1, true);
    } else if (e.key === 'Home') {
      e.preventDefault();
      selectIndex(0, true);
    } else if (e.key === 'End') {
      e.preventDefault();
      selectIndex(CAPABILITIES.length - 1, true);
    }
  };

  return (
    <section
      id="capabilities"
      className="zd-anchor mx-auto max-w-[1180px] px-5 py-16 sm:px-8 sm:py-24"
    >
      <div className="mb-10 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <h2 className="text-balance text-3xl font-semibold tracking-tight text-[#EBF4EE] sm:text-4xl">
          Capabilities
        </h2>
        <p className="font-mono text-xs tracking-[0.12em] text-[#96AD9E]">
          Select an engagement track
        </p>
      </div>

      {/* Horizontal 4-vector hairline selector rail (zero boxes) */}
      <div className="relative border-b border-[#22C55E]/22">
        <div
          role="tablist"
          aria-label="Zero Day capabilities"
          className="grid grid-cols-2 md:grid-cols-4"
        >
          {CAPABILITIES.map((cap, idx) => {
            const isSelected = idx === activeIndex;
            return (
              <button
                key={cap.id}
                ref={(el) => {
                  tabRefs.current[idx] = el;
                }}
                id={`cap-tab-${cap.id}`}
                type="button"
                role="tab"
                data-interactive="true"
                aria-selected={isSelected}
                aria-controls={`cap-panel-${cap.id}`}
                tabIndex={isSelected ? 0 : -1}
                onClick={() => selectIndex(idx)}
                onKeyDown={(e) => handleKeyDown(e, idx)}
                className={`relative min-h-[52px] cursor-pointer py-4 pr-3 pl-0 text-left font-mono text-xs tracking-wide transition-colors duration-150 sm:pr-4 sm:text-[13px] ${
                  idx < 2 ? 'border-b border-[#22C55E]/14 md:border-b-0' : ''
                } ${
                  isSelected
                    ? 'text-[#ECFFF2]'
                    : 'text-[#96AD9E] hover:text-[#EBF4EE]'
                }`}
              >
                <span className="block leading-snug">
                  {TAB_LABELS[cap.id] ?? cap.title}
                </span>
                {/* Mobile per-tab active underline */}
                <span
                  aria-hidden="true"
                  className={`zd-cap-indicator pointer-events-none absolute right-3 bottom-0 left-0 h-[2px] bg-[#ECFFF2] transition-opacity duration-200 md:hidden ${
                    isSelected ? 'opacity-100' : 'opacity-0'
                  }`}
                />
              </button>
            );
          })}
        </div>

        {/* Desktop sliding phosphor active bar (GPU translate3d only) */}
        <span
          aria-hidden="true"
          className="zd-cap-indicator pointer-events-none absolute bottom-[-1px] left-0 hidden h-[2px] w-1/4 bg-[#ECFFF2] transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none md:block"
          style={{
            transform: `translate3d(${activeIndex * 100}%, 0, 0)`,
          }}
        />
      </div>

      {/* Open briefing stage */}
      <div
        id={`cap-panel-${active.id}`}
        role="tabpanel"
        aria-labelledby={`cap-tab-${active.id}`}
        className="grid gap-10 border-b border-[#22C55E]/18 py-10 sm:py-14 lg:grid-cols-12 lg:items-center lg:gap-12"
      >
        <div className="space-y-5 lg:col-span-6">
          <div className="font-mono text-xs tracking-[0.16em] text-[#4ADE80]">
            <ScrambleText
              text={SIGNAL_TAGS[active.id] ?? 'ENGAGEMENT TRACK'}
              trigger={switchTick}
              skipInitial
              durationMs={340}
              className="zd-text-glow text-[#ECFFF2]"
            />
          </div>

          <div key={active.id} className="zd-cap-panel space-y-5">
            <h3 className="text-balance text-2xl font-semibold tracking-tight text-[#EBF4EE] sm:text-3xl">
              {active.title}
            </h3>

            <p className="max-w-[56ch] text-base leading-relaxed text-[#96AD9E] sm:text-lg">
              {active.summary}
            </p>

            <div className="border-t border-[#22C55E]/18 pt-5 text-sm text-[#EBF4EE]/85">
              <span className="font-mono text-xs tracking-wider text-[#4ADE80] uppercase">
                Deliverable:{' '}
              </span>
              <span>{active.deliverable}</span>
            </div>

            <div className="pt-1">
              <a
                href="#scope"
                className="inline-flex min-h-[44px] items-center font-mono text-xs text-[#EBF4EE] underline decoration-[#22C55E]/70 underline-offset-8 transition-colors duration-150 hover:text-[#ECFFF2] hover:decoration-[#ECFFF2]"
              >
                Scope this engagement
              </a>
            </div>
          </div>
        </div>

        <div className="lg:col-span-6">
          <CapabilitySchematic id={active.id} />
        </div>
      </div>
    </section>
  );
}
