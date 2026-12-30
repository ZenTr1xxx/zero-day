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
  fixes: string[];
}

export interface CapabilityItem {
  id: string;
  title: string;
  tag: string;
  summary: string;
  deliverable: string;
  spanWide?: boolean;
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
  exposedAssets: string;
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
    subtitle: 'SWIFT Settlement & Core Ledger',
    cidr: '10.44.8.0/24',
    tokenTarget: 'AUTH_LEDGER_RW',
    entryVector: 'Forged SAML assertion accepted by an unpinned settlement proxy on port 8443.',
    blastRadius: 'Read/write access to batch clearing queues and 3 internal service signing keys.',
    timeToObjective: '3h 42m',
    severity: 'Critical',
    initialRisk: 92,
    telemetryLines: [
      'probe 10.44.8.14:8443 — TLS 1.3 handshake nominal',
      'enum /idp/metadata — lax XML signature canonicalization detected',
      'pivot -> clearing-relay-02 — ephemeral token window open',
    ],
    fixes: [
      'Enforce strict IdP certificate pinning and reject unsigned SAML response nodes.',
      'Isolate clearing-relay-02 behind mutual TLS with hardware-backed HSM signing.',
      'Rotate settlement service keys and alert on cross-zone token replay within 15s.',
    ],
  },
  {
    id: 'ecom-api',
    key: '2',
    name: 'Ecom API',
    subtitle: 'Checkout GraphQL & Token Vault',
    cidr: '172.21.14.0/24',
    tokenTarget: 'VAULT_SIGN_KEY',
    entryVector: 'Batched GraphQL alias query bypassed per-IP rate limits to leak staging JWT secrets.',
    blastRadius: 'Customer order history export path plus administrative refund webhook trigger.',
    timeToObjective: '2h 15m',
    severity: 'High',
    initialRisk: 84,
    telemetryLines: [
      'probe api.checkout.internal — GraphQL introspection disabled, field suggestions active',
      'batch-query x128 — rate limiter counted transport frame instead of resolver depth',
      'pivot -> refund-worker-04 — unsigned internal HMAC header accepted',
    ],
    fixes: [
      'Cap GraphQL query cost and alias multiplicity at the API gateway before resolver execution.',
      'Separate staging and production JWT signing keys across isolated KMS policies.',
      'Require signed mTLS identity headers on internal refund and fulfillment webhooks.',
    ],
  },
  {
    id: 'logistics-vpn',
    key: '3',
    name: 'Logistics VPN',
    subtitle: 'Fleet Telemetry & Customs Gateway',
    cidr: '192.168.72.0/24',
    tokenTarget: 'CORP_VPN_PIVOT',
    entryVector: 'Legacy contractor VPN profile allowed split-tunnel pivot into warehouse dispatch subnets.',
    blastRadius: 'Route-manifest modification access and lateral reach to 14 regional depot controllers.',
    timeToObjective: '5h 08m',
    severity: 'Critical',
    initialRisk: 89,
    telemetryLines: [
      'probe vpn-gw-eu03 — IKEv2 group policy permits deprecated contractor cert',
      'route-check — flat /20 subnet bridges dispatch telemetry to ERP staging',
      'pivot -> depot-sync-09 — over-privileged SMB share exposes deploy script',
    ],
    fixes: [
      'Revoke legacy contractor VPN certificates and mandate short-lived FIDO2 device auth.',
      'Segment depot telemetry VLANs with deny-by-default egress rules toward corporate ERP.',
      'Sign warehouse deployment scripts and restrict SMB lateral traffic across depot subnets.',
    ],
  },
];

export const CAPABILITIES: CapabilityItem[] = [
  {
    id: 'external-red-teaming',
    title: 'External Red Teaming',
    tag: 'Full-Scope Adversary Emulation',
    summary:
      'Authorized end-to-end breach exercises targeting your internet perimeter, identity providers, and internal crown-jewel networks without alerting defenders in advance.',
    deliverable: 'Full kill-chain timeline, proof-of-impact evidence, and defender detection gaps.',
    spanWide: true,
  },
  {
    id: 'ransomware-drills',
    title: 'Ransomware Readiness Drills',
    tag: 'Containment Under Pressure',
    summary:
      'Controlled lateral-movement and privilege-escalation exercises that test whether your SOC can isolate a live extortion path before encryption or data exfiltration starts.',
    deliverable: 'Mean-time-to-detect scorecards and hardened domain segmentation rules.',
  },
  {
    id: 'api-cloud-audits',
    title: 'API & Cloud Breach Audits',
    tag: 'Production Architecture Review',
    summary:
      'Deep manual testing of payment APIs, GraphQL gateways, Kubernetes clusters, and IAM trust boundaries where automated scanners miss chained logic flaws.',
    deliverable: 'Reproducible exploit traces paired with pull-request-ready hardening patches.',
  },
  {
    id: 'executive-remediation',
    title: 'Executive Remediation Briefings',
    tag: 'Board & Engineering Alignment',
    summary:
      'Clear, unvarnished readouts that translate technical breach paths into ranked engineering work and verify every critical fix through targeted retesting.',
    deliverable: 'Executive risk brief, 30-day fix sequence, and signed retest attestation.',
    spanWide: true,
  },
];

export const CASE_FILES: CaseFile[] = [
  {
    id: 'case-bank-core',
    code: 'ZD-26-04',
    sector: 'Banking & Clearing',
    client: 'Tier-1 Regional Clearing Bank',
    title: 'Core Settlement Relay Escalation',
    status: 'REMEDIATED',
    timeToObjective: '4h 18m',
    severity: 'Critical',
    exposedAssets: '3 signing nodes',
    summary:
      'Simulated an external adversary probing treasury portals to test isolation between corporate identity and domestic clearing relays.',
    attackChain: [
      'Enumerated an unmonitored pre-production SSO endpoint sharing wildcard session cookies with treasury tooling.',
      'Chained an XML canonicalization flaw to mint a short-lived operator assertion.',
      'Pivoted through a misconfigured jump host lacking egress filtering into the clearing staging relay.',
      'Demonstrated read access to settlement queue metadata without touching live customer balances.',
    ],
    impact:
      'An uncontained attacker could have forged queued transfer instructions or harvested clearing telemetry prior to batch cutoff.',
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
    sector: 'Global E-Commerce',
    client: 'Cross-Border Retail Platform',
    title: 'Checkout Gateway Token Pivot',
    status: 'VERIFIED',
    timeToObjective: '2h 41m',
    severity: 'High',
    exposedAssets: '1.8M order rows',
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
    sector: 'Freight & Logistics',
    client: 'Continental Freight Carrier',
    title: 'Fleet VPN to Customs Dispatch Lateral Path',
    status: 'HARDENED',
    timeToObjective: '6h 05m',
    severity: 'Critical',
    exposedAssets: '14 depot hubs',
    summary:
      'Emulated a ransomware affiliate leveraging third-party vendor VPN credentials to reach customs scheduling and fleet telemetry.',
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
    window: 'Days 1–4',
    description:
      'Map exposed infrastructure, vendor edges, identity flows, and business-critical targets under written rules of engagement.',
    artifact: 'Attack surface dossier & crown-jewel map',
  },
  {
    number: '02',
    title: 'Simulate',
    window: 'Days 5–14',
    description:
      'Execute stealth, objective-driven breach paths against production systems with real-time safety guardrails and zero downtime.',
    artifact: 'Timestamped kill-chain & SOC telemetry log',
  },
  {
    number: '03',
    title: 'Harden',
    window: 'Days 15–21',
    description:
      'Deliver surgical remediation guidance with your engineers, replay every exploit vector, and sign off only once each path is sealed.',
    artifact: 'Verified remediation brief & retest sign-off',
  },
];
