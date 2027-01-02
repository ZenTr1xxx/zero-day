import type { TerminalTarget } from '../../data/content';

export type TerminalGameId = 'pac-breach' | 'firewall-breaker' | 'worm-route';

export interface TerminalGameMeta {
  id: TerminalGameId;
  title: string;
  genreLabel: string;
  difficultyLabel: 'MEDIUM' | 'HARD' | 'EXPERT';
  specSummary: string;
  shortBrief: string;
}

export interface TerminalGameResult {
  gameId: TerminalGameId;
  gameTitle: string;
  outcomeSummary: string;
  badgeSummary: string;
  reason: 'complete' | 'partial' | 'auto-skip';
  scoreRatio: number; // 0..1
}

export interface TerminalGameProps {
  targetName: string;
  onComplete: (result: TerminalGameResult) => void;
  onReset: () => void;
  onBackToTargets: () => void;
  onActivityPulse?: (intensity: number) => void;
  onKeyPress?: (code: string) => void;
}

export const TARGET_GAMES: Record<TerminalTarget['id'], TerminalGameMeta> = {
  'bank-core': {
    id: 'pac-breach',
    title: 'PAC BREACH',
    genreLabel: 'PAC-MAN',
    difficultyLabel: 'HARD',
    specSummary: '109 packets · 3 sentinels · arcade',
    shortBrief: 'Drain every data packet in the core maze while evading 3 hunting Sentinels.',
  },
  'ecom-api': {
    id: 'firewall-breaker',
    title: 'FIREWALL BREAKER',
    genreLabel: 'ARKANOID',
    difficultyLabel: 'HARD',
    specSummary: '39 blocks · 3 lives · arcade',
    shortBrief: 'Shatter fortified multi-HP firewall layers with power-ups to breach the vault.',
  },
  'logistics-vpn': {
    id: 'worm-route',
    title: 'WORM ROUTE',
    genreLabel: 'SNAKE',
    difficultyLabel: 'HARD',
    specSummary: '14 depots · ICE walls · reflex',
    shortBrief: 'Harvest 14 encrypted depot payloads while dodging accelerating speed and live ICE barriers.',
  },
};
