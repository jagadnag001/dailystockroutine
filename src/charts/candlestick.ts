import type { ChartVisualConfig, OhlcvBar, TapeAnalysis } from '../types';
import { formatVolShort } from '../engine/indicators';

export function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.trim().replace('#', '');
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return `rgba(38, 166, 154, ${alpha})`;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

export interface ChartDrawOptions {
  sym: string;
  analysis: TapeAnalysis;
  config: ChartVisualConfig;
  maxBars?: number;
  compact?: boolean;
  sourceTag?: 'yahoo' | 'cache';
  hoverIndex?: number | null;
}

export interface ChartRenderMeta {
  startOff: number;
  visibleCount: number;
  padL: number;
  padR: number;
  plotW: number;
  bars: OhlcvBar[];
}

/**
 * Retina HTML5 Canvas Candlestick Breakout Tape renderer matching Daily Routine Light:
 * - Supports custom Up/Down candle colors, hollow-up toggle, and volume-bar color matching
 *   across Light (#FFFFFF), TV Dark (#131722), and TV Hollow (#131722).
 * - Renders interactive OHLCV hover crosshair, Donchian CHAN(N), +BOS/-BOS/+CHoCH/-CHoCH,
 *   Gap zones, EP4/EP9 arrows, and two-tier Volume + 50 SMA + HVE.
 */
export function drawCandlestickChart(
  canvas: HTMLCanvasElement,
  opts: ChartDrawOptions,
): ChartRenderMeta | null {
  const { analysis, config, compact = false, hoverIndex = null } = opts;
  const fullBars = analysis.bars;
  if (!fullBars.length) return null;

  const dpr = window.devicePixelRatio || 1;
  const cssW = Math.max(160, canvas.clientWidth || (compact ? 290 : 620));
  const cssH = Math.max(120, canvas.clientHeight || (compact ? 185 : 400));
  if (canvas.width !== Math.round(cssW * dpr) || canvas.height !== Math.round(cssH * dpr)) {
    canvas.width = Math.round(cssW * dpr);
    canvas.height = Math.round(cssH * dpr);
  }
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.save();
  ctx.scale(dpr, dpr);

  const isDark = config.theme === 'tv_dark' || config.theme === 'tv_hollow';
  const bg = isDark ? '#131722' : '#FFFFFF';
  const gridCol = isDark ? 'rgba(54, 60, 78, 0.55)' : '#E2E8F0';
  const axisCol = isDark ? '#363C4E' : '#CBD5E1';
  const textCol = isDark ? '#E2E8F0' : '#0F172A';
  const mutedCol = isDark ? '#94A3B8' : '#64748B';

  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, cssW, cssH);

  const defaultBars = compact ? 52 : 90;
  const maxBars = Math.min(fullBars.length, Math.max(15, opts.maxBars ?? defaultBars));
  const startOff = Math.max(0, fullBars.length - maxBars);
  const bars = fullBars.slice(startOff);
  const n = bars.length;

  const colorTheme = config.theme === 'finviz' ? 'light' : config.theme;
  const cc = config.candleColors[colorTheme];
  const upHex = cc.up;
  const dnHex = cc.dn;
  const isHollowUp = cc.hollowUp;
  const matchVol = cc.matchVol;
  const chanHex = isDark ? '#3B82F6' : '#2563EB';

  const vUpBase = matchVol ? upHex : (isDark ? '#26A69A' : '#15803D');
  const vDnBase = matchVol ? dnHex : (isDark ? '#EF5350' : '#DC2626');

  // Price & volume ranges
  let minY = Infinity;
  let maxY = -Infinity;
  const vols: number[] = [];
  for (let i = 0; i < n; i++) {
    const b = bars[i];
    if (b.low < minY) minY = b.low;
    if (b.high > maxY) maxY = b.high;
    if (config.showDonchian) {
      const ch = analysis.chanHi[startOff + i];
      const cl = analysis.chanLo[startOff + i];
      if (ch !== null && ch > maxY) maxY = ch;
      if (cl !== null && cl < minY) minY = cl;
    }
    if (b.volume > 0) vols.push(b.volume);
  }
  const padPrice = Math.max((maxY - minY) * (compact ? 0.08 : 0.11), maxY * 0.004);
  minY -= padPrice;
  maxY += padPrice;
  const spanY = Math.max(1e-6, maxY - minY);

  let volCap = 0;
  if (vols.length) {
    vols.sort((a, b) => a - b);
    volCap = vols[Math.min(vols.length - 1, Math.floor(vols.length * 0.96))] * 1.15;
  }
  const showVol = config.showVolume && volCap > 0;

  const padL = compact ? 6 : 12;
  const padR = compact ? 44 : 60;
  const padT = compact ? 18 : 26;
  const padB = compact ? 16 : 24;
  const volGap = showVol ? (compact ? 6 : 10) : 0;
  const volH = showVol ? Math.max(compact ? 24 : 54, Math.round((cssH - padT - padB) * 0.22)) : 0;
  const plotW = Math.max(40, cssW - padL - padR);
  const priceH = Math.max(48, cssH - padT - padB - volH - volGap);
  const stepX = plotW / n;

  const toX = (i: number) => padL + ((i + 0.5) / n) * plotW;
  const toY = (p: number) => padT + ((maxY - p) / spanY) * priceH;

  // Hairline horizontal grid
  const gridTicks = compact ? 4 : 5;
  ctx.strokeStyle = gridCol;
  ctx.lineWidth = 0.75;
  ctx.fillStyle = mutedCol;
  ctx.font = `500 ${compact ? 9.5 : 10.5}px "JetBrains Mono", ui-monospace, monospace`;
  ctx.textAlign = 'left';

  for (let g = 0; g <= gridTicks; g++) {
    const val = minY + (spanY * g) / gridTicks;
    const y = Math.round(toY(val)) + 0.5;
    ctx.beginPath();
    ctx.moveTo(padL, y);
    ctx.lineTo(cssW - padR, y);
    ctx.stroke();
    ctx.fillText(val >= 1000 ? val.toFixed(0) : val >= 100 ? val.toFixed(1) : val.toFixed(2), cssW - padR + 5, y + 3);
  }

  // Right price axis border
  ctx.strokeStyle = axisCol;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(cssW - padR + 0.5, padT);
  ctx.lineTo(cssW - padR + 0.5, cssH - padB);
  ctx.stroke();

  // Unfilled Gap Zones
  if (!compact && analysis.gaps.length) {
    for (const gap of analysis.gaps) {
      const gxIdx = gap.startIndex - startOff;
      if (gxIdx >= n) continue;
      const x1 = Math.max(padL, toX(Math.max(0, gxIdx)));
      const y1 = toY(gap.top);
      const y2 = toY(gap.bottom);
      ctx.fillStyle =
        gap.direction === 'up'
          ? hexToRgba(isDark ? '#26A69A' : '#16A34A', isDark ? 0.13 : 0.11)
          : hexToRgba(isDark ? '#EF5350' : '#DC2626', isDark ? 0.13 : 0.11);
      ctx.fillRect(x1, Math.min(y1, y2), cssW - padR - x1, Math.max(2, Math.abs(y2 - y1)));
    }
  }

  // Subtle latest-bar highlight band
  const lastX = toX(n - 1);
  const hlW = Math.max(5, Math.min(16, stepX * 1.25));
  ctx.fillStyle = isDark ? 'rgba(41, 98, 255, 0.14)' : 'rgba(37, 99, 235, 0.08)';
  ctx.fillRect(lastX - hlW / 2, padT, hlW, cssH - padT - padB);

  // Two-tier Volume pane + 50-bar Vol SMA + HVE pill
  if (showVol) {
    const volBase = cssH - padB;
    const volTop = volBase - volH;

    ctx.strokeStyle = axisCol;
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.moveTo(padL, volTop - volGap / 2);
    ctx.lineTo(cssW - padR, volTop - volGap / 2);
    ctx.stroke();

    const vw = Math.max(1.5, Math.min(10, stepX * 0.72));
    for (let i = 0; i < n; i++) {
      const b = bars[i];
      if (b.volume <= 0) continue;
      const ratio = Math.min(1, b.volume / volCap);
      const bh = Math.max(2, ratio * volH);
      const isUp = b.close >= b.open;
      const sma = analysis.volSma50[startOff + i] ?? 0;
      const aboveAvg = sma > 0 && b.volume > sma;
      ctx.fillStyle = isUp
        ? hexToRgba(vUpBase, aboveAvg ? 0.84 : 0.28)
        : hexToRgba(vDnBase, aboveAvg ? 0.8 : 0.26);
      ctx.fillRect(toX(i) - vw / 2, volBase - bh, vw, bh);
    }

    // 50-bar Volume SMA
    ctx.save();
    ctx.strokeStyle = isDark ? '#F59E0B' : '#EA580C';
    ctx.lineWidth = compact ? 1.0 : 1.3;
    ctx.beginPath();
    let started = false;
    for (let i = 0; i < n; i++) {
      const sma = analysis.volSma50[startOff + i];
      if (sma === null || sma <= 0) continue;
      const vy = volBase - Math.min(1, sma / volCap) * volH;
      if (!started) {
        ctx.moveTo(toX(i), vy);
        started = true;
      } else {
        ctx.lineTo(toX(i), vy);
      }
    }
    ctx.stroke();
    ctx.restore();

    // HVE & High-Volume Spike labels
    if (config.showEpHve && analysis.volEvents.length) {
      for (const ve of analysis.volEvents) {
        const vi = ve.index - startOff;
        if (vi < 0 || vi >= n) continue;
        if (compact && !ve.isHve) continue;
        const bx = Math.max(padL + 28, Math.min(cssW - padR - 28, toX(vi)));
        const by = volBase - Math.min(1, ve.volume / volCap) * volH;
        if (ve.isHve) {
          ctx.save();
          ctx.strokeStyle = isDark ? 'rgba(245,158,11,0.68)' : 'rgba(217,119,6,0.58)';
          ctx.setLineDash([3, 3]);
          ctx.lineWidth = 0.9;
          ctx.beginPath();
          ctx.moveTo(padL, by);
          ctx.lineTo(cssW - padR, by);
          ctx.stroke();
          ctx.restore();
        }
        ctx.save();
        ctx.font = `700 ${compact ? 8.5 : 9.5}px "JetBrains Mono", ui-monospace, monospace`;
        ctx.textAlign = 'center';
        const tw = ctx.measureText(ve.label).width + 8;
        const labelY = Math.max(volTop + 10, by - 3);
        ctx.fillStyle = ve.isHve ? '#F59E0B' : (isDark ? '#1E222D' : '#F8FAFC');
        ctx.fillRect(bx - tw / 2, labelY - 9, tw, 12);
        if (!ve.isHve) {
          ctx.strokeStyle = axisCol;
          ctx.lineWidth = 0.8;
          ctx.strokeRect(bx - tw / 2, labelY - 9, tw, 12);
        }
        ctx.fillStyle = ve.isHve ? '#0F172A' : textCol;
        ctx.fillText(ve.label, bx, labelY);
        ctx.restore();
      }
    }
  }

  // Donchian Channel CHAN(N)
  if (config.showDonchian) {
    const drawChanLine = (arr: Array<number | null>, color: string, lw: number, dash?: number[]) => {
      ctx.save();
      ctx.strokeStyle = color;
      ctx.lineWidth = lw;
      if (dash) ctx.setLineDash(dash);
      ctx.beginPath();
      let started = false;
      for (let i = 0; i < n; i++) {
        const v = arr[startOff + i];
        if (v === null) continue;
        const x = toX(i);
        const y = toY(v);
        if (!started) {
          ctx.moveTo(x, y);
          started = true;
        } else {
          ctx.lineTo(x, y);
        }
      }
      ctx.stroke();
      ctx.restore();
    };
    drawChanLine(analysis.chanHi, chanHex, compact ? 1.1 : 1.35);
    drawChanLine(analysis.chanLo, chanHex, compact ? 1.1 : 1.35);
    drawChanLine(analysis.chanMid, mutedCol, compact ? 0.9 : 1.05, [3, 3]);
  }

  // Candlesticks
  const cw = Math.max(1.8, Math.min(compact ? 7.5 : 10.5, stepX * 0.66));
  for (let i = 0; i < n; i++) {
    const b = bars[i];
    const x = toX(i);
    const yo = toY(b.open);
    const yh = toY(b.high);
    const yl = toY(b.low);
    const yc = toY(b.close);
    const isUp = b.close >= b.open;

    ctx.strokeStyle = isUp ? upHex : dnHex;
    ctx.lineWidth = n > 110 ? 1.0 : 1.25;
    ctx.beginPath();
    ctx.moveTo(x, yh);
    ctx.lineTo(x, yl);
    ctx.stroke();

    const topY = Math.min(yo, yc);
    const bodyH = Math.max(1.4, Math.abs(yc - yo));
    if (isUp) {
      ctx.fillStyle = isHollowUp ? bg : upHex;
      ctx.fillRect(x - cw / 2, topY, cw, bodyH);
      if (isHollowUp) {
        ctx.strokeRect(x - cw / 2, topY, cw, bodyH);
      }
    } else {
      ctx.fillStyle = dnHex;
      ctx.fillRect(x - cw / 2, topY, cw, bodyH);
    }
  }

  // Market Structure (+BOS / -BOS / +CHoCH / -CHoCH)
  if (!compact && config.showStructure && analysis.structure.length) {
    ctx.save();
    ctx.font = '700 9.5px "JetBrains Mono", ui-monospace, monospace';
    ctx.textAlign = 'center';
    for (const ev of analysis.structure) {
      const idx = ev.index - startOff;
      if (idx < 2 || idx >= n) continue;
      const isBull = ev.kind.startsWith('+');
      const x = toX(idx);
      const y = toY(ev.price);
      const xStart = Math.max(padL, x - Math.min(54, stepX * 6));
      const stCol = isBull ? (isDark ? '#26A69A' : '#15803D') : (isDark ? '#EF5350' : '#DC2626');
      ctx.strokeStyle = stCol;
      ctx.lineWidth = 1;
      ctx.setLineDash([2, 2]);
      ctx.beginPath();
      ctx.moveTo(xStart, y);
      ctx.lineTo(x, y);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = stCol;
      ctx.fillText(ev.kind, (xStart + x) / 2, isBull ? y - 4 : y + 11);
    }
    ctx.restore();
  }

  // EP4 / EP9 Candle Markers
  if (config.showEpHve && analysis.epEvents.length) {
    ctx.save();
    ctx.textAlign = 'center';
    for (const ep of analysis.epEvents) {
      const idx = ep.index - startOff;
      if (idx < 0 || idx >= n) continue;
      const b = bars[idx];
      const x = toX(idx);
      const isUp = ep.code > 0;
      const is9 = Math.abs(ep.code) >= 9;
      ctx.font = `${is9 ? 800 : 700} ${compact ? 8.5 : 9.5}px "JetBrains Mono", ui-monospace, monospace`;
      const col = is9
        ? (isDark ? '#FACC15' : '#B45309')
        : isUp
          ? (isDark ? '#22C55E' : '#15803D')
          : (isDark ? '#F87171' : '#DC2626');
      ctx.fillStyle = col;
      if (isUp) {
        const y = Math.min(padT + priceH - 2, toY(b.low) + (compact ? 9 : 12));
        ctx.fillText(compact ? (is9 ? '▲9' : '▲') : (is9 ? '▲ EP9' : '▲ EP4'), x, y);
      } else {
        const y = Math.max(padT + 10, toY(b.high) - (compact ? 4 : 6));
        ctx.fillText(compact ? (is9 ? '▼9' : '▼') : (is9 ? '▼ -EP9' : '▼ -EP4'), x, y);
      }
    }
    ctx.restore();
  }

  // Current price dashed line & right-axis price tag
  const lastB = bars[n - 1];
  const curY = toY(lastB.close);
  ctx.save();
  ctx.strokeStyle = isDark ? '#60A5FA' : '#2563EB';
  ctx.lineWidth = 0.9;
  ctx.setLineDash([3, 2]);
  ctx.beginPath();
  ctx.moveTo(padL, curY);
  ctx.lineTo(cssW - padR, curY);
  ctx.stroke();
  ctx.setLineDash([]);

  const tagTxt = lastB.close >= 1000 ? lastB.close.toFixed(0) : lastB.close.toFixed(2);
  ctx.fillStyle = isDark ? '#2962FF' : '#0F172A';
  ctx.fillRect(cssW - padR + 1, curY - 8, padR - 2, 16);
  ctx.fillStyle = '#FFFFFF';
  ctx.font = `700 ${compact ? 9.5 : 10}px "JetBrains Mono", ui-monospace, monospace`;
  ctx.textAlign = 'left';
  ctx.fillText(tagTxt, cssW - padR + 5, curY + 3.5);
  ctx.restore();

  // Bottom date ticks
  const tickCount = compact ? 3 : 5;
  ctx.fillStyle = mutedCol;
  ctx.font = `500 ${compact ? 9 : 10}px "JetBrains Mono", ui-monospace, monospace`;
  ctx.textAlign = 'center';
  for (let t = 0; t < tickCount; t++) {
    const idx = Math.min(n - 1, Math.round((t * (n - 1)) / Math.max(1, tickCount - 1)));
    const tx = Math.max(padL + 22, Math.min(cssW - padR - 22, toX(idx)));
    ctx.fillText(bars[idx].label, tx, cssH - (compact ? 3 : 6));
  }

  // Top-left chart legend / header
  ctx.textAlign = 'left';
  ctx.fillStyle = textCol;
  ctx.font = `700 ${compact ? 10 : 11}px "JetBrains Mono", ui-monospace, monospace`;
  const tfShort = analysis.tf === 'Weekly' ? '1W' : analysis.tf === 'Daily' ? '1D' : analysis.tf;
  const srcTxt = !compact && opts.sourceTag ? ` · ${opts.sourceTag === 'yahoo' ? 'LIVE YF' : 'CACHE'}` : '';
  const hdrTxt = compact
    ? `${tfShort} · CHAN(${analysis.chanLen}) · ${n}b`
    : `${opts.sym} ${tfShort} · CHAN(${analysis.chanLen}) · ${analysis.structSummary}${srcTxt}`;
  ctx.fillText(hdrTxt, padL + 2, compact ? 11 : 15);

  // Interactive hover crosshair & OHLCV readout bar
  if (hoverIndex !== null && hoverIndex >= 0 && hoverIndex < n) {
    const hb = bars[hoverIndex];
    const hx = toX(hoverIndex);
    const hy = toY(hb.close);
    ctx.save();
    ctx.strokeStyle = isDark ? 'rgba(226, 232, 240, 0.45)' : 'rgba(15, 23, 42, 0.42)';
    ctx.lineWidth = 1;
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    ctx.moveTo(hx, padT);
    ctx.lineTo(hx, cssH - padB);
    ctx.moveTo(padL, hy);
    ctx.lineTo(cssW - padR, hy);
    ctx.stroke();
    ctx.restore();

    if (!compact) {
      const prevClose = hoverIndex > 0 ? bars[hoverIndex - 1].close : hb.open;
      const chgPct = prevClose > 0 ? ((hb.close / prevClose) - 1) * 100 : 0;
      const readout = `${hb.label}  O ${hb.open.toFixed(2)}  H ${hb.high.toFixed(2)}  L ${hb.low.toFixed(2)}  C ${hb.close.toFixed(2)} (${chgPct >= 0 ? '+' : ''}${chgPct.toFixed(2)}%)  V ${formatVolShort(hb.volume)}`;
      ctx.save();
      ctx.font = '600 10.5px "JetBrains Mono", ui-monospace, monospace';
      ctx.textAlign = 'right';
      ctx.fillStyle = mutedCol;
      ctx.fillText(readout, cssW - padR - 6, 15);
      ctx.restore();
    }
  }

  ctx.restore();
  return { startOff, visibleCount: n, padL, padR, plotW, bars };
}

/** Attach interactive mousemove crosshair listener to a rendered chart canvas */
export function attachChartCrosshair(
  canvas: HTMLCanvasElement,
  opts: Omit<ChartDrawOptions, 'hoverIndex'>,
): () => void {
  let meta = drawCandlestickChart(canvas, { ...opts, hoverIndex: null });
  if (!meta) return () => {};

  const onMove = (ev: MouseEvent) => {
    if (!meta) return;
    const rect = canvas.getBoundingClientRect();
    const x = ev.clientX - rect.left;
    const rel = (x - meta.padL) / Math.max(1, meta.plotW);
    const idx = Math.floor(rel * meta.visibleCount);
    if (idx >= 0 && idx < meta.visibleCount) {
      meta = drawCandlestickChart(canvas, { ...opts, hoverIndex: idx });
    }
  };
  const onLeave = () => {
    meta = drawCandlestickChart(canvas, { ...opts, hoverIndex: null });
  };

  canvas.addEventListener('mousemove', onMove);
  canvas.addEventListener('mouseleave', onLeave);
  return () => {
    canvas.removeEventListener('mousemove', onMove);
    canvas.removeEventListener('mouseleave', onLeave);
  };
}
