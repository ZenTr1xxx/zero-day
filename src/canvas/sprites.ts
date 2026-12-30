export interface BakedSprite {
  canvas: HTMLCanvasElement;
  cssSize: number;
  half: number;
}

/**
 * Pre-bake a circular glowing dot/spark onto a DPR-scaled offscreen canvas.
 * Allows thousands of glowing particles via drawImage() with ZERO ctx.shadowBlur in rAF.
 */
export function bakeGlowDot(
  coreRadius: number,
  haloRadius: number,
  coreColor: string,
  midColor: string,
  outerColor: string,
  scale = 1,
): BakedSprite {
  const cssSize = Math.ceil(haloRadius * 2 + 4);
  const half = cssSize / 2;
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.ceil(cssSize * scale));
  canvas.height = Math.max(1, Math.ceil(cssSize * scale));
  const ctx = canvas.getContext('2d');
  if (!ctx) return { canvas, cssSize, half };

  ctx.scale(scale, scale);

  const grad = ctx.createRadialGradient(half, half, 0, half, half, haloRadius);
  grad.addColorStop(0, coreColor);
  grad.addColorStop(Math.min(0.42, (coreRadius / haloRadius) * 1.4), midColor);
  grad.addColorStop(1, outerColor);

  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(half, half, haloRadius, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = coreColor;
  ctx.beginPath();
  ctx.arc(half, half, coreRadius, 0, Math.PI * 2);
  ctx.fill();

  return { canvas, cssSize, half };
}

/**
 * Pre-bake a crisp rounded-square dot with optional radial halo onto a DPR-scaled offscreen canvas.
 */
export function bakeRoundedSquare(
  boxSize: number,
  cornerRadius: number,
  fill: string,
  haloColor?: string,
  haloSpread = 0,
  scale = 1,
): BakedSprite {
  const pad = Math.ceil(haloSpread + 2);
  const cssSize = Math.ceil(boxSize + pad * 2);
  const half = cssSize / 2;
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.ceil(cssSize * scale));
  canvas.height = Math.max(1, Math.ceil(cssSize * scale));
  const ctx = canvas.getContext('2d');
  if (!ctx) return { canvas, cssSize, half };

  ctx.scale(scale, scale);

  if (haloColor && haloSpread > 0) {
    const grad = ctx.createRadialGradient(
      half,
      half,
      boxSize * 0.2,
      half,
      half,
      boxSize * 0.5 + haloSpread,
    );
    grad.addColorStop(0, haloColor);
    grad.addColorStop(1, 'rgba(168, 85, 247, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, cssSize, cssSize);
  }

  const x = half - boxSize / 2;
  const y = half - boxSize / 2;
  const r = Math.min(cornerRadius, boxSize / 2);

  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + boxSize - r, y);
  ctx.quadraticCurveTo(x + boxSize, y, x + boxSize, y + r);
  ctx.lineTo(x + boxSize, y + boxSize - r);
  ctx.quadraticCurveTo(x + boxSize, y + boxSize, x + boxSize - r, y + boxSize);
  ctx.lineTo(x + r, y + boxSize);
  ctx.quadraticCurveTo(x, y + boxSize, x, y + boxSize - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
  ctx.fill();

  return { canvas, cssSize, half };
}

/**
 * Pre-bake monospace glyphs into DPR-scaled offscreen sprites across brightness tiers.
 */
export function bakeGlyphTier(
  glyphs: readonly string[],
  font: string,
  color: string,
  haloColor?: string,
  cellSize = 28,
  scale = 1,
): BakedSprite[] {
  const cssSize = cellSize;
  const half = cssSize / 2;
  return glyphs.map((ch) => {
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.ceil(cssSize * scale));
    canvas.height = Math.max(1, Math.ceil(cssSize * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) return { canvas, cssSize, half };

    ctx.scale(scale, scale);

    if (haloColor) {
      const grad = ctx.createRadialGradient(half, half, 1, half, half, half);
      grad.addColorStop(0, haloColor);
      grad.addColorStop(1, 'rgba(168, 85, 247, 0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, cssSize, cssSize);
    }

    ctx.font = font;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = color;
    ctx.fillText(ch, half, half + 0.5);

    return { canvas, cssSize, half };
  });
}
