import type { TerminalTarget } from '../data/content.ts';

export type MatrixTargetId = TerminalTarget['id'];

export const HEX_ALPHABET = ['1C', 'BD', '55', 'E9', '7A', 'FF'] as const;

export interface MatrixConfig {
  size: number;
  bufferSize: number;
  timeLimitSec: number;
  sequenceLengths: readonly number[];
  difficultyLabel: 'MEDIUM' | 'HARD' | 'EXPERT';
}

export const MATRIX_CONFIGS: Record<MatrixTargetId, MatrixConfig> = {
  'bank-core': {
    size: 6,
    bufferSize: 8,
    timeLimitSec: 30,
    sequenceLengths: [2, 3, 4],
    difficultyLabel: 'EXPERT',
  },
  'ecom-api': {
    size: 5,
    bufferSize: 7,
    timeLimitSec: 25,
    sequenceLengths: [2, 3],
    difficultyLabel: 'MEDIUM',
  },
  'logistics-vpn': {
    size: 5,
    bufferSize: 8,
    timeLimitSec: 28,
    sequenceLengths: [2, 3, 3],
    difficultyLabel: 'HARD',
  },
};

export interface MatrixCoord {
  row: number;
  col: number;
}

export interface MatrixSequence {
  id: string;
  label: string;
  bytes: string[];
}

export interface BufferPuzzle {
  targetId: MatrixTargetId;
  size: number;
  bufferSize: number;
  timeLimitSec: number;
  difficultyLabel: MatrixConfig['difficultyLabel'];
  grid: string[][];
  sequences: MatrixSequence[];
  solutionPath: MatrixCoord[];
}

export type SequenceStatus = 'pending' | 'partial' | 'matched' | 'failed';

export interface SequenceEvaluation {
  id: string;
  status: SequenceStatus;
  progress: number;
}

export function coordKey(row: number, col: number): string {
  return `${row},${col}`;
}

function randomInt(max: number, rng: () => number): number {
  return Math.floor(rng() * max);
}

function shuffle<T>(items: T[], rng: () => number): T[] {
  const out = items.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = randomInt(i + 1, rng);
    const tmp = out[i];
    out[i] = out[j];
    out[j] = tmp;
  }
  return out;
}

export function getAvailableMoves(
  size: number,
  axis: 'row' | 'col',
  activeIndex: number,
  usedKeys: ReadonlySet<string>,
): MatrixCoord[] {
  const moves: MatrixCoord[] = [];
  if (axis === 'row') {
    for (let col = 0; col < size; col++) {
      if (!usedKeys.has(coordKey(activeIndex, col))) {
        moves.push({ row: activeIndex, col });
      }
    }
  } else {
    for (let row = 0; row < size; row++) {
      if (!usedKeys.has(coordKey(row, activeIndex))) {
        moves.push({ row, col: activeIndex });
      }
    }
  }
  return moves;
}

function buildAlternatingPath(
  size: number,
  length: number,
  rng: () => number,
): MatrixCoord[] | null {
  const path: MatrixCoord[] = [];
  const used = new Set<string>();

  const dfs = (step: number, axis: 'row' | 'col', activeIndex: number): boolean => {
    if (step === length) return true;
    const candidates = shuffle(getAvailableMoves(size, axis, activeIndex, used), rng);
    for (const move of candidates) {
      const key = coordKey(move.row, move.col);
      used.add(key);
      path.push(move);
      const nextAxis: 'row' | 'col' = axis === 'row' ? 'col' : 'row';
      const nextIndex = axis === 'row' ? move.col : move.row;
      if (dfs(step + 1, nextAxis, nextIndex)) {
        return true;
      }
      path.pop();
      used.delete(key);
    }
    return false;
  };

  return dfs(0, 'row', 0) ? path : null;
}

function computeSliceRanges(
  bufferSize: number,
  lengths: readonly number[],
  rng: () => number,
): Array<[number, number]> {
  const totalLen = lengths.reduce((sum, len) => sum + len, 0);
  const ranges: Array<[number, number]> = [];

  if (totalLen <= bufferSize) {
    // Place non-overlapping slices with up to slack gap distributed randomly
    let slack = bufferSize - totalLen;
    let cursor = 0;
    for (let i = 0; i < lengths.length; i++) {
      const maxGap = i === 0 ? Math.min(1, slack) : slack;
      const gap = maxGap > 0 ? randomInt(maxGap + 1, rng) : 0;
      cursor += gap;
      slack -= gap;
      ranges.push([cursor, lengths[i]]);
      cursor += lengths[i];
    }
    return ranges;
  }

  // Overlap minimally (1 byte per seam as needed) so every sequence fits contiguously
  let neededOverlap = totalLen - bufferSize;
  let cursor = 0;
  for (let i = 0; i < lengths.length; i++) {
    if (i > 0) {
      const maxOverlap = Math.min(neededOverlap, lengths[i - 1] - 1, lengths[i] - 1, 2);
      const remainingSeams = lengths.length - 1 - i;
      const minOverlap = Math.max(0, neededOverlap - remainingSeams);
      const overlap =
        minOverlap < maxOverlap
          ? minOverlap + randomInt(maxOverlap - minOverlap + 1, rng)
          : Math.max(minOverlap, Math.min(1, neededOverlap));
      cursor -= overlap;
      neededOverlap -= overlap;
    }
    if (cursor + lengths[i] > bufferSize) {
      cursor = bufferSize - lengths[i];
    }
    ranges.push([cursor, lengths[i]]);
    cursor += lengths[i];
  }
  return ranges;
}

function containsSubsequence(haystack: readonly string[], needle: readonly string[]): boolean {
  if (needle.length === 0) return true;
  if (needle.length > haystack.length) return false;
  for (let i = 0; i <= haystack.length - needle.length; i++) {
    let match = true;
    for (let j = 0; j < needle.length; j++) {
      if (haystack[i + j] !== needle[j]) {
        match = false;
        break;
      }
    }
    if (match) return true;
  }
  return false;
}

function pickDistinctPathAndSequences(
  cfg: MatrixConfig,
  rng: () => number,
): { pathBytes: string[]; sequences: MatrixSequence[] } {
  const ranges = computeSliceRanges(cfg.bufferSize, cfg.sequenceLengths, rng);

  for (let attempt = 0; attempt < 200; attempt++) {
    const pathBytes = Array.from(
      { length: cfg.bufferSize },
      () => HEX_ALPHABET[randomInt(HEX_ALPHABET.length, rng)],
    );

    const seqs: MatrixSequence[] = [];
    const seen = new Set<string>();
    let valid = true;

    for (let i = 0; i < ranges.length; i++) {
      const [start, len] = ranges[i];
      const bytes = pathBytes.slice(start, start + len);
      const uniqBytes = new Set(bytes);
      const key = bytes.join('-');
      if (uniqBytes.size < 2 || seen.has(key)) {
        valid = false;
        break;
      }
      seen.add(key);
      seqs.push({
        id: `d${i + 1}`,
        label: `D${i + 1}`,
        bytes,
      });
    }

    if (valid) {
      return { pathBytes, sequences: seqs };
    }
  }

  // Deterministic guaranteed-valid fallback cycling through the alphabet
  const pathBytes = Array.from(
    { length: cfg.bufferSize },
    (_, idx) => HEX_ALPHABET[idx % HEX_ALPHABET.length],
  );
  const seqs = ranges.map(([start, len], idx) => ({
    id: `d${idx + 1}`,
    label: `D${idx + 1}`,
    bytes: pathBytes.slice(start, start + len),
  }));
  return { pathBytes, sequences: seqs };
}

/**
 * Generates a guaranteed-solvable Breach-Protocol-style hex puzzle for the target.
 * Walks a valid alternating row -> col path starting on row 0, embeds all daemon
 * sequences contiguously along that path, and fills remaining cells with decoys.
 */
export function generateBufferPuzzle(
  targetId: MatrixTargetId,
  rng: () => number = Math.random,
): BufferPuzzle {
  const cfg = MATRIX_CONFIGS[targetId];
  let solutionPath: MatrixCoord[] | null = null;

  for (let attempt = 0; attempt < 16; attempt++) {
    solutionPath = buildAlternatingPath(cfg.size, cfg.bufferSize, rng);
    if (solutionPath) break;
  }

  if (!solutionPath) {
    // Guaranteed deterministic zig-zag alternating path for any grid >= 4x4
    solutionPath = [];
    let row = 0;
    let col = 0;
    for (let i = 0; i < cfg.bufferSize; i++) {
      solutionPath.push({ row, col });
      if (i % 2 === 0) {
        row = (row + 1) % cfg.size;
      } else {
        col = (col + 1) % cfg.size;
      }
    }
  }

  const { pathBytes, sequences } = pickDistinctPathAndSequences(cfg, rng);

  const grid: string[][] = Array.from({ length: cfg.size }, () =>
    Array.from({ length: cfg.size }, () => HEX_ALPHABET[randomInt(HEX_ALPHABET.length, rng)]),
  );

  for (let i = 0; i < solutionPath.length; i++) {
    const { row, col } = solutionPath[i];
    grid[row][col] = pathBytes[i];
  }

  return {
    targetId,
    size: cfg.size,
    bufferSize: cfg.bufferSize,
    timeLimitSec: cfg.timeLimitSec,
    difficultyLabel: cfg.difficultyLabel,
    grid,
    sequences,
    solutionPath,
  };
}

/**
 * Evaluates every daemon sequence against the current buffer using longest
 * matching suffix-prefix fallback so partial streaks degrade accurately.
 */
export function evaluateSequences(
  buffer: readonly string[],
  sequences: readonly MatrixSequence[],
  remainingSlots: number,
): SequenceEvaluation[] {
  return sequences.map((seq) => {
    const target = seq.bytes;
    if (containsSubsequence(buffer, target)) {
      return { id: seq.id, status: 'matched', progress: target.length };
    }

    const maxPrefix = Math.min(buffer.length, target.length - 1);
    let progress = 0;
    for (let len = maxPrefix; len >= 1; len--) {
      let ok = true;
      for (let i = 0; i < len; i++) {
        if (buffer[buffer.length - len + i] !== target[i]) {
          ok = false;
          break;
        }
      }
      if (ok) {
        progress = len;
        break;
      }
    }

    const needed = target.length - progress;
    if (remainingSlots < needed) {
      return { id: seq.id, status: 'failed', progress };
    }

    return {
      id: seq.id,
      status: progress > 0 ? 'partial' : 'pending',
      progress,
    };
  });
}
