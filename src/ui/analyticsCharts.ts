import { MapElitesArchive } from '../pcg/mapElites';

export interface BinCoord {
  binX: number;
  binY: number;
}

function fitnessToColor(fitness: number): string {
  const t = Math.max(0, Math.min(1, fitness / 100));
  if (t < 0.45) {
    const k = t / 0.45;
    const r = Math.round(14 + k * 38);
    const g = Math.round(116 + k * 95);
    const b = Math.round(144 + k * 9);
    return `rgb(${r}, ${g}, ${b})`;
  }
  const k = (t - 0.45) / 0.55;
  const r = Math.round(52 + k * 199);
  const g = Math.round(211 - k * 20);
  const b = Math.round(153 - k * 117);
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
  ctx.fillStyle = '#060a12';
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
        ctx.fillStyle = fitnessToColor(elite.dungeon.metrics.fitness);
        ctx.fillRect(cx + 1, cy + 1, cell - 2, cell - 2);

        if (cell >= 22) {
          ctx.fillStyle = '#060a12';
          ctx.font = 'bold 10px monospace';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(String(Math.round(elite.dungeon.metrics.fitness)), cx + cell * 0.5, cy + cell * 0.5);
        }
      } else {
        ctx.fillStyle = '#0d1526';
        ctx.fillRect(cx + 1, cy + 1, cell - 2, cell - 2);
      }

      if (selectedBin && selectedBin.binX === bx && selectedBin.binY === by) {
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2;
        ctx.strokeRect(cx + 1.5, cy + 1.5, cell - 3, cell - 3);
      } else if (hoverBin && hoverBin.binX === bx && hoverBin.binY === by) {
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 1.5;
        ctx.strokeRect(cx + 1.5, cy + 1.5, cell - 3, cell - 3);
      }
    }
  }

  // Axes labels
  ctx.fillStyle = '#94a3b8';
  ctx.font = 'bold 10px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('LINEARITY (Open Arena -> Winding Maze) →', padLeft + size * 0.5, padTop + size + 16);

  ctx.save();
  ctx.translate(11, padTop + size * 0.5);
  ctx.rotate(-Math.PI / 2);
  ctx.fillText('CHALLENGE →', 0, 0);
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
  ctx.fillStyle = '#060a12';
  ctx.fillRect(0, 0, viewWidth, viewHeight);

  const halfW = (viewWidth - 18) * 0.5;
  const chartTop = 24;
  const chartH = viewHeight - 38;

  // Left: Expressive Range Scatter (Linearity x Challenge)
  const lx = 8;
  ctx.fillStyle = '#0b1222';
  ctx.fillRect(lx, chartTop, halfW, chartH);
  ctx.strokeStyle = '#1e2d4d';
  ctx.strokeRect(lx, chartTop, halfW, chartH);

  ctx.fillStyle = '#38bdf8';
  ctx.font = 'bold 10px sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('EXPRESSIVE RANGE CLOUD', lx + 4, 14);

  for (const s of archive.scatterSamples) {
    const px = lx + 4 + s.linearity * (halfW - 8);
    const py = chartTop + chartH - 4 - s.challenge * (chartH - 8);
    ctx.fillStyle = s.solvable ? fitnessToColor(s.fitness) : 'rgba(244, 63, 94, 0.45)';
    ctx.fillRect(px - 1.5, py - 1.5, 3, 3);
  }

  // Right: QD-Score Convergence Curve
  const rx = lx + halfW + 10;
  ctx.fillStyle = '#0b1222';
  ctx.fillRect(rx, chartTop, halfW, chartH);
  ctx.strokeStyle = '#1e2d4d';
  ctx.strokeRect(rx, chartTop, halfW, chartH);

  ctx.fillStyle = '#34d399';
  ctx.fillText('QD-SCORE CONVERGENCE', rx + 4, 14);

  const hist = archive.history;
  if (hist.length >= 2) {
    const maxEval = Math.max(10, hist[hist.length - 1].evaluations);
    let maxQd = 100;
    for (const h of hist) {
      if (h.qdScore > maxQd) maxQd = h.qdScore;
    }

    ctx.beginPath();
    for (let i = 0; i < hist.length; i++) {
      const px = rx + 4 + (hist[i].evaluations / maxEval) * (halfW - 8);
      const py = chartTop + chartH - 4 - (hist[i].qdScore / maxQd) * (chartH - 12);
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.strokeStyle = '#34d399';
    ctx.lineWidth = 2;
    ctx.stroke();

    const last = hist[hist.length - 1];
    ctx.fillStyle = '#cbd5e1';
    ctx.font = 'bold 10px monospace';
    ctx.textAlign = 'right';
    ctx.fillText(`QD ${Math.round(last.qdScore)}`, rx + halfW - 6, chartTop + 14);
  }

  ctx.restore();
}
