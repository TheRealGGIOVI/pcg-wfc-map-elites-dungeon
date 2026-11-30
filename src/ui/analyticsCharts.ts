import { MapElitesArchive } from '../pcg/mapElites';
import { BiomeTheme, RgbStop } from './biomes';

export interface BinCoord {
  binX: number;
  binY: number;
}

function lerpStop(a: RgbStop, b: RgbStop, k: number): string {
  const r = Math.round(a[0] + (b[0] - a[0]) * k);
  const g = Math.round(a[1] + (b[1] - a[1]) * k);
  const bl = Math.round(a[2] + (b[2] - a[2]) * k);
  return `rgb(${r}, ${g}, ${bl})`;
}

function fitnessToColor(fitness: number, stops: BiomeTheme['heatmapStops']): string {
  const t = Math.max(0, Math.min(1, fitness / 100));
  if (t < 0.4) return lerpStop(stops[0], stops[1], t / 0.4);
  if (t < 0.78) return lerpStop(stops[1], stops[2], (t - 0.4) / 0.38);
  return lerpStop(stops[2], stops[3], (t - 0.78) / 0.22);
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
  hoverBin: BinCoord | null,
  biome: BiomeTheme
): void {
  ctx.save();
  ctx.scale(dpr, dpr);
  ctx.fillStyle = biome.chartBg;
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
        ctx.fillStyle = fitnessToColor(fit, biome.heatmapStops);
        ctx.fillRect(cx + 1, cy + 1, cell - 2, cell - 2);

        if (cell >= 22) {
          ctx.fillStyle = fit >= 52 ? '#fcf9f2' : '#1f1b16';
          ctx.font = '700 10px "IBM Plex Mono", monospace';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(String(Math.round(fit)), cx + cell * 0.5, cy + cell * 0.5);
        }
      } else {
        ctx.fillStyle = biome.chartEmptyCell;
        ctx.fillRect(cx + 1, cy + 1, cell - 2, cell - 2);
        ctx.strokeStyle = biome.chartEmptyBorder;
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
        ctx.strokeStyle = biome.chartScatterTitle;
        ctx.lineWidth = 1.8;
        ctx.strokeRect(cx + 1.5, cy + 1.5, cell - 3, cell - 3);
      }
    }
  }

  ctx.fillStyle = biome.chartAxisText;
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
  archive: MapElitesArchive,
  biome: BiomeTheme
): void {
  ctx.save();
  ctx.scale(dpr, dpr);
  ctx.fillStyle = biome.chartBg;
  ctx.fillRect(0, 0, viewWidth, viewHeight);

  const halfW = (viewWidth - 22) * 0.5;
  const chartTop = 24;
  const chartH = viewHeight - 36;

  // Left: Expressive Range Scatter (Linearity x Challenge)
  const lx = 8;
  drawChartWell(ctx, lx, chartTop, halfW, chartH, biome);

  ctx.fillStyle = biome.chartScatterTitle;
  ctx.font = '700 9.5px "IBM Plex Mono", monospace';
  ctx.textAlign = 'left';
  ctx.fillText('EXPRESSIVE RANGE CLOUD', lx + 2, 15);

  for (const s of archive.scatterSamples) {
    const px = lx + 4 + s.linearity * (halfW - 8);
    const py = chartTop + chartH - 4 - s.challenge * (chartH - 8);
    ctx.fillStyle = s.solvable ? fitnessToColor(s.fitness, biome.heatmapStops) : 'rgba(89, 80, 69, 0.35)';
    ctx.fillRect(px - 1.75, py - 1.75, 3.5, 3.5);
  }

  // Right: QD-Score Convergence Curve
  const rx = lx + halfW + 8;
  drawChartWell(ctx, rx, chartTop, halfW, chartH, biome);

  ctx.fillStyle = biome.chartCurveColor;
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

    ctx.strokeStyle = biome.chartCurveColor;
    ctx.lineWidth = 2.2;
    ctx.stroke();

    const lastPx = rx + 4 + (hist[hist.length - 1].evaluations / maxEval) * (halfW - 8);
    const lastPy = baseY - (hist[hist.length - 1].qdScore / maxQd) * (chartH - 14);
    ctx.lineTo(lastPx, baseY);
    ctx.lineTo(rx + 4 + (hist[0].evaluations / maxEval) * (halfW - 8), baseY);
    ctx.closePath();
    ctx.fillStyle = biome.chartCurveFill;
    ctx.fill();

    ctx.fillStyle = biome.chartCurveColor;
    ctx.beginPath();
    ctx.arc(lastPx, lastPy, 3, 0, Math.PI * 2);
    ctx.fill();

    // Top-left crisp parchment badge so it never overlaps the rising top-right curve
    const last = hist[hist.length - 1];
    const label = `QD ${Math.round(last.qdScore)}`;
    ctx.font = '700 10px "IBM Plex Mono", monospace';
    const textW = ctx.measureText(label).width;
    const badgeX = rx + 6;
    const badgeY = chartTop + 6;
    ctx.fillStyle = biome.chartWell;
    ctx.fillRect(badgeX, badgeY, textW + 10, 16);
    ctx.strokeStyle = biome.chartBorder;
    ctx.lineWidth = 1;
    ctx.strokeRect(badgeX + 0.5, badgeY + 0.5, textW + 9, 15);
    ctx.fillStyle = '#1f1b16';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, badgeX + 5, badgeY + 8.5);
  }

  ctx.restore();
}

function drawChartWell(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, biome: BiomeTheme): void {
  ctx.fillStyle = biome.chartWell;
  ctx.fillRect(x, y, w, h);

  ctx.strokeStyle = biome.chartGrid;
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

  ctx.strokeStyle = biome.chartBorder;
  ctx.lineWidth = 1;
  ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
}
