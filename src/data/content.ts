export interface TerminalTarget {
  id: 'bank-core' | 'ecom-api' | 'logistics-vpn';
  key: '1' | '2' | '3';
  name: string;
  subtitle: string;
  cidr: string;
  tokenTarget: string;
  entryVector: string;
  blastRadius: string;
  timeToObjective: string;
  severity: 'Critical' | 'High';
  initialRisk: number;
  telemetryLines: string[];
  attackChainNodes: readonly [string, string, string, string];
  fixes: string[];
  patchChecks: readonly [string, string, string];
}

export interface CapabilityItem {
  id: string;
  title: string;
  summary: string;
  deliverable: string;
}

export interface CaseFile {
  id: string;
  code: string;
  sector: string;
  client: string;
  title: string;
  status: 'REMEDIATED' | 'VERIFIED' | 'HARDENED';
  timeToObjective: string;
  severity: 'Critical' | 'High';
  summary: string;
  attackChain: string[];
  impact: string;
  remediationChecklist: string[];
}

export interface ProtocolStep {
  number: '01' | '02' | '03';
  title: string;
  window: string;
  description: string;
  artifact: string;
}

export const TERMINAL_TARGETS: TerminalTarget[] = [
  {
    id: 'bank-core',
    key: '1',
    name: 'Bank Core',
    subtitle: 'SWIFT settlement and core ledger',
    cidr: '10.44.8.0/24',
    tokenTarget: 'AUTH_LEDGER_RW',
    entryVector:
      'Forged SAML assertion accepted by an unpinned settlement proxy on port 8443.',
    blastRadius:
      'Read/write access to batch clearing queues and 3 internal service signing keys.',
    timeToObjective: '3h 42m',
    severity: 'Critical',
    initialRisk: 92,
    telemetryLines: [
      'probe 10.44.8.14:8443: TLS 1.3 handshake nominal',
      'enum /idp/metadata: lax XML signature canonicalization detected',
      'pivot -> clearing-relay-02: ephemeral token window open',
    ],
    attackChainNodes: ['EXTERNAL', 'PROXY:8443', 'RELAY-02', 'CORE LEDGER'],
    fixes: [
      'Enforce strict IdP certificate pinning and reject unsigned SAML response nodes.',
      'Isolate clearing-relay-02 behind mutual TLS with hardware-backed HSM signing.',
      'Rotate settlement service keys and alert on cross-zone token replay within 15s.',
    ],
    patchChecks: [
      'retest proxy:8443 -> 403 unsigned SAML rejected',
      'verify clearing-relay-02 -> mTLS HSM enforced',
      'replay check -> expired token blocked in 8ms',
    ],
  },
  {
    id: 'ecom-api',
    key: '2',
    name: 'Ecom API',
    subtitle: 'Checkout GraphQL and token vault',
    cidr: '172.21.14.0/24',
    tokenTarget: 'VAULT_SIGN_KEY',
    entryVector:
      'Batched GraphQL alias query bypassed per-IP rate limits to leak staging JWT secrets.',
    blastRadius:
      'Customer order history export path plus administrative refund webhook trigger.',
    timeToObjective: '2h 15m',
    severity: 'High',
    initialRisk: 84,
    telemetryLines: [
      'probe api.checkout.internal: GraphQL introspection disabled, field suggestions active',
      'batch-query x128: rate limiter counted transport frame instead of resolver depth',
      'pivot -> refund-worker-04: unsigned internal HMAC header accepted',
    ],
    attackChainNodes: ['EXTERNAL', 'GQL EDGE', 'WORKER-04', 'TOKEN VAULT'],
    fixes: [
      'Cap GraphQL query cost and alias multiplicity at the API gateway before resolver execution.',
      'Separate staging and production JWT signing keys across isolated KMS policies.',
      'Require signed mTLS identity headers on internal refund and fulfillment webhooks.',
    ],
    patchChecks: [
      'retest /graphql -> 429 alias budget capped at 8',
      'verify kms-prod -> staging key decoupled',
      'replay refund webhook -> 401 unsigned header dropped',
    ],
  },
  {
    id: 'logistics-vpn',
    key: '3',
    name: 'Logistics VPN',
    subtitle: 'Fleet telemetry and customs gateway',
    cidr: '192.168.72.0/24',
    tokenTarget: 'CORP_VPN_PIVOT',
    entryVector:
      'Legacy contractor VPN profile allowed split-tunnel pivot into warehouse dispatch subnets.',
    blastRadius:
      'Route-manifest modification access and lateral reach to 14 regional depot controllers.',
    timeToObjective: '5h 08m',
    severity: 'Critical',
    initialRisk: 89,
    telemetryLines: [
      'probe vpn-gw-eu03: IKEv2 group policy permits deprecated contractor cert',
      'route-check: flat /20 subnet bridges dispatch telemetry to ERP staging',
      'pivot -> depot-sync-09: over-privileged SMB share exposes deploy script',
    ],
    attackChainNodes: ['PARTNER CERT', 'VPN-GW-EU03', 'DEPOT-09', 'DISPATCH ERP'],
    fixes: [
      'Revoke legacy contractor VPN certificates and mandate short-lived FIDO2 device auth.',
      'Segment depot telemetry VLANs with deny-by-default egress rules toward corporate ERP.',
      'Sign warehouse deployment scripts and restrict SMB lateral traffic across depot subnets.',
    ],
    patchChecks: [
      'retest vpn-gw-eu03 -> revoked cert denied',
      'route probe -> depot VLAN isolated from ERP',
      'exec check -> unsigned deploy script blocked',
    ],
  },
];

export const CAPABILITIES: CapabilityItem[] = [
  {
    id: 'external-red-teaming',
    title: 'External Red Teaming',
    summary:
      'Authorized breach exercises targeting your internet perimeter and internal production networks without alerting defenders in advance.',
    deliverable: 'Full kill-chain timeline with proof-of-impact evidence and detection gaps.',
  },
  {
    id: 'ransomware-drills',
    title: 'Ransomware Readiness Drills',
    summary:
      'Controlled lateral-movement exercises that test whether your SOC can isolate a live extortion path before encryption or data exfiltration starts.',
    deliverable: 'Mean-time-to-detect scorecards and hardened domain segmentation rules.',
  },
  {
    id: 'api-cloud-audits',
    title: 'API and Cloud Breach Audits',
    summary:
      'Manual offensive review of payment APIs and cloud trust boundaries where automated scanners miss chained authorization flaws.',
    deliverable: 'Reproducible exploit traces paired with pull-request-ready hardening patches.',
  },
  {
    id: 'executive-remediation',
    title: 'Executive Remediation Briefings',
    summary:
      'Direct technical readouts that convert confirmed breach paths into ranked engineering work and verify every critical fix through targeted retesting.',
    deliverable: 'Ranked 30-day fix sequence and signed retest attestation.',
  },
];

export const CASE_FILES: CaseFile[] = [
  {
    id: 'case-bank-core',
    code: 'ZD-26-04',
    sector: 'Banking and clearing',
    client: 'Tier-1 Regional Clearing Bank',
    title: 'Settlement relay escalation',
    status: 'REMEDIATED',
    timeToObjective: '4h 18m',
    severity: 'Critical',
    summary:
      'Simulated an external adversary probing treasury portals to test isolation between corporate identity and domestic clearing relays.',
    attackChain: [
      'Enumerated an unmonitored pre-production SSO endpoint sharing wildcard session cookies with treasury tooling.',
      'Chained an XML canonicalization flaw to mint a short-lived operator assertion.',
      'Pivoted through a misconfigured jump host lacking egress filtering into the clearing staging relay.',
      'Demonstrated read access to settlement queue metadata without touching live customer balances.',
    ],
    impact:
      'An uncontained attacker could have forged queued transfer instructions or harvested clearing telemetry before batch cutoff.',
    remediationChecklist: [
      'Isolated pre-production domains onto dedicated cookie scopes and separate IdP tenants.',
      'Deployed strict certificate pinning and schema validation on all SAML assertions.',
      'Enforced hardware-key MFA and session recording on treasury jump hosts.',
      'Verified full path closure during a 48-hour follow-up retest.',
    ],
  },
  {
    id: 'case-global-ecom',
    code: 'ZD-26-09',
    sector: 'Global e-commerce',
    client: 'Cross-Border Retail Platform',
    title: 'Checkout token pivot',
    status: 'VERIFIED',
    timeToObjective: '2h 41m',
    severity: 'High',
    summary:
      'Targeted high-throughput checkout microservices ahead of peak holiday volume to expose chained authorization flaws under load.',
    attackChain: [
      'Bypassed edge throttling by packing 90 aliased mutations inside a single GraphQL request envelope.',
      'Extracted an internal tracing header from verbose gateway error telemetry.',
      'Replayed the internal trust header against an unauthenticated refund reconciliation service.',
      'Proved bulk exportability of historical order records in a controlled sandbox replay.',
    ],
    impact:
      'Exposed customer PII and created an unauthorized refund abuse vector during peak traffic spikes.',
    remediationChecklist: [
      'Implemented query-cost complexity budgeting and alias limits at the edge proxy.',
      'Stripped internal diagnostic headers from all external error responses.',
      'Migrated service-to-service trust to short-lived SPIFFE mTLS identities.',
      'Added automated anomaly alerts for high-fanout order export queries.',
    ],
  },
  {
    id: 'case-freight-logistics',
    code: 'ZD-26-14',
    sector: 'Freight and logistics',
    client: 'Continental Freight Carrier',
    title: 'Fleet VPN lateral breach',
    status: 'HARDENED',
    timeToObjective: '6h 05m',
    severity: 'Critical',
    summary:
      'Emulated a ransomware affiliate using third-party vendor VPN credentials to reach customs scheduling and fleet telemetry.',
    attackChain: [
      'Identified an expired partner VPN group whose client certificates had not been revoked.',
      'Reached a flat management VLAN linking regional warehouse scanners to central dispatch.',
      'Escalated privileges via an unsigned maintenance script running on a shared depot controller.',
      'Mapped full write access to route-manifest queues while triggering zero SIEM alerts.',
    ],
    impact:
      'A live extortion group could have halted regional freight dispatch across 14 distribution hubs within one shift.',
    remediationChecklist: [
      'Decommissioned static partner VPN profiles in favor of zero-trust device posture checks.',
      'Micro-segmented warehouse scanner networks from dispatch and ERP backplanes.',
      'Required cryptographic code signing for all scheduled depot automation scripts.',
      'Tuned SOC detections to flag lateral SMB enumeration in under 60 seconds.',
    ],
  },
];

export const PROTOCOL_STEPS: ProtocolStep[] = [
  {
    number: '01',
    title: 'Recon',
    window: 'Days 1-4',
    description:
      'Map exposed infrastructure and identity flows under written rules of engagement.',
    artifact: 'Attack surface dossier and target map',
  },
  {
    number: '02',
    title: 'Simulate',
    window: 'Days 5-14',
    description:
      'Execute stealth, objective-driven breach paths against production systems with live safety guardrails.',
    artifact: 'Timestamped kill-chain and SOC telemetry log',
  },
  {
    number: '03',
    title: 'Harden',
    window: 'Days 15-21',
    description:
      'Work with your engineers to patch every exploit vector and sign off once each path is sealed.',
    artifact: 'Verified remediation brief and retest sign-off',
  },
];
