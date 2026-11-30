import { MapElitesArchive } from '../pcg/mapElites';

export interface BinCoord {
  binX: number;
  binY: number;
}

/**
 * Warm mineral topographic relief ramp:
 * Pale Sand (#eee2bc) -> Warm Ochre (#dfa03c) -> Terracotta Vermilion (#c44b2c) -> Carmine Wax (#7a1e24)
 */
function fitnessToColor(fitness: number): string {
  const t = Math.max(0, Math.min(1, fitness / 100));
  if (t < 0.45) {
    const k = t / 0.45;
    const r = Math.round(238 + k * (223 - 238));
    const g = Math.round(226 + k * (160 - 226));
    const b = Math.round(188 + k * (60 - 188));
    return `rgb(${r}, ${g}, ${b})`;
  }
  if (t < 0.8) {
    const k = (t - 0.45) / 0.35;
    const r = Math.round(223 + k * (196 - 223));
    const g = Math.round(160 + k * (75 - 160));
    const b = Math.round(60 + k * (44 - 60));
    return `rgb(${r}, ${g}, ${b})`;
  }
  const k = (t - 0.8) / 0.2;
  const r = Math.round(196 + k * (122 - 196));
  const g = Math.round(75 + k * (30 - 75));
  const b = Math.round(44 + k * (36 - 44));
  return `rgb(${r}, ${g}, ${b})`;
}

export function getHeatmapLayout(viewWidth: number, viewHeight: number, bins: number) {
  const padLeft = 28;
  const padBottom = 24;
  const padTop = 10;
  const padRight = 10;
  const size = Math.max(60, Math.min(viewWidth - padLeft - padRight, viewHeight - padTop - padBottom));
  const cell = size / bins;
  return { padLeft, padTop, size, cell };
}

export function binFromCanvasPoint(
  px: number,
  py: number,
  viewWidth: number,
  viewHeight: number,
  bins: number
): BinCoord | null {
  const { padLeft, padTop, size, cell } = getHeatmapLayout(viewWidth, viewHeight, bins);
  if (px < padLeft || px > padLeft + size || py < padTop || py > padTop + size) return null;
  const binX = Math.min(bins - 1, Math.max(0, Math.floor((px - padLeft) / cell)));
  const rowFromTop = Math.min(bins - 1, Math.max(0, Math.floor((py - padTop) / cell)));
  const binY = bins - 1 - rowFromTop;
  return { binX, binY };
}

export function renderMapElitesHeatmap(
  ctx: CanvasRenderingContext2D,
  viewWidth: number,
  viewHeight: number,
  dpr: number,
  archive: MapElitesArchive,
  selectedBin: BinCoord | null,
  hoverBin: BinCoord | null
): void {
  ctx.save();
  ctx.scale(dpr, dpr);
  ctx.fillStyle = '#f6f1e6';
  ctx.fillRect(0, 0, viewWidth, viewHeight);

  const bins = archive.binsPerAxis;
  const { padLeft, padTop, size, cell } = getHeatmapLayout(viewWidth, viewHeight, bins);

  for (let by = 0; by < bins; by++) {
    for (let bx = 0; bx < bins; bx++) {
      const rowFromTop = bins - 1 - by;
      const cx = padLeft + bx * cell;
      const cy = padTop + rowFromTop * cell;
      const elite = archive.getCell(bx, by);

      if (elite) {
        const fit = elite.dungeon.metrics.fitness;
        ctx.fillStyle = fitnessToColor(fit);
        ctx.fillRect(cx + 1, cy + 1, cell - 2, cell - 2);

        if (cell >= 22) {
          ctx.fillStyle = fit >= 52 ? '#fcf9f2' : '#1f1b16';
          ctx.font = '700 10px "IBM Plex Mono", monospace';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(String(Math.round(fit)), cx + cell * 0.5, cy + cell * 0.5);
        }
      } else {
        ctx.fillStyle = '#eae2d1';
        ctx.fillRect(cx + 1, cy + 1, cell - 2, cell - 2);
        ctx.strokeStyle = '#d7ccb8';
        ctx.lineWidth = 1;
        ctx.strokeRect(cx + 1, cy + 1, cell - 2, cell - 2);
      }

      if (selectedBin && selectedBin.binX === bx && selectedBin.binY === by) {
        ctx.strokeStyle = '#1f1b16';
        ctx.lineWidth = 2.2;
        ctx.strokeRect(cx + 1, cy + 1, cell - 2, cell - 2);
        ctx.strokeStyle = '#fcf9f2';
        ctx.lineWidth = 1;
        ctx.strokeRect(cx + 2.5, cy + 2.5, cell - 5, cell - 5);
      } else if (hoverBin && hoverBin.binX === bx && hoverBin.binY === by) {
        ctx.strokeStyle = '#24527a';
        ctx.lineWidth = 1.8;
        ctx.strokeRect(cx + 1.5, cy + 1.5, cell - 3, cell - 3);
      }
    }
  }

  // Archival axes labels
  ctx.fillStyle = '#4a4238';
  ctx.font = '700 9.5px "IBM Plex Mono", monospace';
  ctx.textAlign = 'center';
  ctx.fillText('LINEARITY (Open Vault -> Winding Maze) ->', padLeft + size * 0.5, padTop + size + 16);

  ctx.save();
  ctx.translate(12, padTop + size * 0.5);
  ctx.rotate(-Math.PI / 2);
  ctx.fillText('CHALLENGE ->', 0, 0);
  ctx.restore();

  ctx.restore();
}

export function renderAnalyticsCharts(
  ctx: CanvasRenderingContext2D,
  viewWidth: number,
  viewHeight: number,
  dpr: number,
  archive: MapElitesArchive
): void {
  ctx.save();
  ctx.scale(dpr, dpr);
  ctx.fillStyle = '#f6f1e6';
  ctx.fillRect(0, 0, viewWidth, viewHeight);

  const halfW = (viewWidth - 22) * 0.5;
  const chartTop = 24;
  const chartH = viewHeight - 36;

  // Left: Expressive Range Scatter (Linearity x Challenge)
  const lx = 8;
  drawChartWell(ctx, lx, chartTop, halfW, chartH);

  ctx.fillStyle = '#24527a';
  ctx.font = '700 9.5px "IBM Plex Mono", monospace';
  ctx.textAlign = 'left';
  ctx.fillText('EXPRESSIVE RANGE CLOUD', lx + 2, 15);

  for (const s of archive.scatterSamples) {
    const px = lx + 4 + s.linearity * (halfW - 8);
    const py = chartTop + chartH - 4 - s.challenge * (chartH - 8);
    ctx.fillStyle = s.solvable ? fitnessToColor(s.fitness) : 'rgba(89, 80, 69, 0.35)';
    ctx.fillRect(px - 1.75, py - 1.75, 3.5, 3.5);
  }

  // Right: QD-Score Convergence Curve
  const rx = lx + halfW + 8;
  drawChartWell(ctx, rx, chartTop, halfW, chartH);

  ctx.fillStyle = '#2a6f56';
  ctx.font = '700 9.5px "IBM Plex Mono", monospace';
  ctx.fillText('QD-SCORE CONVERGENCE', rx + 2, 15);

  const hist = archive.history;
  if (hist.length >= 2) {
    const maxEval = Math.max(10, hist[hist.length - 1].evaluations);
    let maxQd = 100;
    for (const h of hist) {
      if (h.qdScore > maxQd) maxQd = h.qdScore;
    }

    const baseY = chartTop + chartH - 4;
    ctx.beginPath();
    for (let i = 0; i < hist.length; i++) {
      const px = rx + 4 + (hist[i].evaluations / maxEval) * (halfW - 8);
      const py = baseY - (hist[i].qdScore / maxQd) * (chartH - 14);
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }

    ctx.strokeStyle = '#2a6f56';
    ctx.lineWidth = 2.2;
    ctx.stroke();

    // Subtle botanical wash beneath the curve
    const lastPx = rx + 4 + (hist[hist.length - 1].evaluations / maxEval) * (halfW - 8);
    const lastPy = baseY - (hist[hist.length - 1].qdScore / maxQd) * (chartH - 14);
    ctx.lineTo(lastPx, baseY);
    ctx.lineTo(rx + 4 + (hist[0].evaluations / maxEval) * (halfW - 8), baseY);
    ctx.closePath();
    ctx.fillStyle = 'rgba(42, 111, 86, 0.14)';
    ctx.fill();

    // Terminal marker + inked readout
    ctx.fillStyle = '#2a6f56';
    ctx.beginPath();
    ctx.arc(lastPx, lastPy, 3, 0, Math.PI * 2);
    ctx.fill();

    const last = hist[hist.length - 1];
    ctx.fillStyle = '#1f1b16';
    ctx.font = '700 10px "IBM Plex Mono", monospace';
    ctx.textAlign = 'right';
    ctx.fillText(`QD ${Math.round(last.qdScore)}`, rx + halfW - 6, chartTop + 14);
  }

  ctx.restore();
}

function drawChartWell(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number): void {
  ctx.fillStyle = '#fcf9f2';
  ctx.fillRect(x, y, w, h);

  ctx.strokeStyle = '#ebe3d3';
  ctx.lineWidth = 1;
  for (let i = 1; i <= 3; i++) {
    const gx = x + (w * i) / 4;
    const gy = y + (h * i) / 4;
    ctx.beginPath();
    ctx.moveTo(gx, y);
    ctx.lineTo(gx, y + h);
    ctx.moveTo(x, gy);
    ctx.lineTo(x + w, gy);
    ctx.stroke();
  }

  ctx.strokeStyle = '#cfc3ae';
  ctx.lineWidth = 1;
  ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
}
