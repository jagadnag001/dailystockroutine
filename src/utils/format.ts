import type { Grade, PairKey, PeriodKey, ShortTfKey, ThemeCandleColors, TimeframeKey } from '../types';

export const SINGLE_TFS: Array<[TimeframeKey, string]> = [
  ['Weekly', '1W'],
  ['Daily', '1D'],
  ['4h', '4H'],
  ['1h', '1H'],
  ['30min', '30m'],
  ['15min', '15m'],
  ['5min', '5m'],
  ['2min', '2m'],
];

export const VALID_TIMEFRAME_SET = new Set<TimeframeKey>(SINGLE_TFS.map(([k]) => k));

export const TF_SHORT_LABELS: Record<TimeframeKey, string> = {
  Weekly: '1W',
  Daily: '1D',
  '4h': '4H',
  '1h': '1H',
  '30min': '30m',
  '15min': '15m',
  '5min': '5m',
  '2min': '2m',
};

export const PAIR_TFS: Record<PairKey, [TimeframeKey, TimeframeKey]> = {
  '1w1d': ['Weekly', 'Daily'],
  '1d4h': ['Daily', '4h'],
  '1d1h': ['Daily', '1h'],
  '4h1h': ['4h', '1h'],
  '4h30m': ['4h', '30min'],
  '1h15m': ['1h', '15min'],
};

export const PAIR_LABELS: Record<PairKey, string> = {
  '1w1d': '1W+1D',
  '1d4h': '1D+4H',
  '1d1h': '1D+1H',
  '4h1h': '4H+1H',
  '4h30m': '4H+30m',
  '1h15m': '1H+15m',
};

export const PAIR_ORDER: PairKey[] = ['1w1d', '1d4h', '1d1h', '4h1h', '4h30m', '1h15m'];

export const DEFAULT_PAIR_TFS: [TimeframeKey, TimeframeKey] = ['4h', '1h'];
export const DEFAULT_QUAD_TFS: [TimeframeKey, TimeframeKey, TimeframeKey, TimeframeKey] = [
  'Weekly',
  'Daily',
  '4h',
  '1h',
];

export const QUAD_PRESETS: Array<{
  id: string;
  label: string;
  tfs: [TimeframeKey, TimeframeKey, TimeframeKey, TimeframeKey];
}> = [
  { id: 'w-d-4h-1h', label: '1W·1D·4H·1H', tfs: ['Weekly', 'Daily', '4h', '1h'] },
  { id: 'd-4h-1h-15m', label: '1D·4H·1H·15m', tfs: ['Daily', '4h', '1h', '15min'] },
  { id: '4h-1h-15m-5m', label: '4H·1H·15m·5m', tfs: ['4h', '1h', '15min', '5min'] },
  { id: '1h-15m-5m-2m', label: '1H·15m·5m·2m', tfs: ['1h', '15min', '5min', '2min'] },
];

export const MINI_TFS: Array<[ShortTfKey, string, TimeframeKey]> = [
  ['1w', '1W', 'Weekly'],
  ['1d', '1D', 'Daily'],
  ['4h', '4H', '4h'],
  ['1h', '1H', '1h'],
  ['30m', '30m', '30min'],
  ['15m', '15m', '15min'],
  ['5m', '5m', '5min'],
  ['2m', '2m', '2min'],
];

export const PERIOD_TFS: Array<[PeriodKey, string]> = [
  ['1d', '1D'],
  ['5d', '5D'],
  ['1m', '1M'],
  ['3m', '3M'],
  ['6m', '6M'],
  ['ytd', 'YTD'],
  ['1y', '1Y'],
];

export const THEME_CANDLE_DEFAULTS: ThemeCandleColors = {
  light: { up: '#1E3A8A', dn: '#DC2626', matchVol: true, hollowUp: true },
  tv_dark: { up: '#26A69A', dn: '#EF5350', matchVol: true, hollowUp: false },
  tv_hollow: { up: '#FFFFFF', dn: '#EF5350', matchVol: true, hollowUp: true },
};

export const LIGHT_CANDLE_PRESETS: Array<{ name: string; up: string; dn: string }> = [
  { name: 'TC2000 Navy', up: '#1E3A8A', dn: '#DC2626' },
  { name: 'Classic Black', up: '#0F172A', dn: '#DC2626' },
  { name: 'Forest Green', up: '#15803D', dn: '#DC2626' },
  { name: 'Emerald / Rose', up: '#059669', dn: '#E11D48' },
  { name: 'Royal / Orange', up: '#2563EB', dn: '#EA580C' },
  { name: 'Teal / Crimson', up: '#0F766E', dn: '#B91C1C' },
  { name: 'Violet / Coral', up: '#6D28D9', dn: '#F97316' },
  { name: 'Slate / Pink', up: '#334155', dn: '#DB2777' },
];

export const DARK_CANDLE_PRESETS: Array<{ name: string; up: string; dn: string }> = [
  { name: 'TV Classic', up: '#26A69A', dn: '#EF5350' },
  { name: 'Crisp White', up: '#FFFFFF', dn: '#FFFFFF' },
  { name: 'White / Red', up: '#FFFFFF', dn: '#EF5350' },
  { name: 'Green / Red', up: '#22C55E', dn: '#F43F5E' },
  { name: 'Sky / Orange', up: '#38BDF8', dn: '#FB923C' },
  { name: 'Cyan / Pink', up: '#22D3EE', dn: '#F472B6' },
  { name: 'Silver / Blue', up: '#E2E8F0', dn: '#3B82F6' },
  { name: 'Gold / Slate', up: '#FACC15', dn: '#94A3B8' },
];

export function fmtPct(v: number | null | undefined, digits = 1): string {
  if (v == null || !Number.isFinite(v)) return '—';
  return `${v >= 0 ? '+' : ''}${v.toFixed(digits)}%`;
}

export function fmtPx(v: number | null | undefined): string {
  if (v == null || !Number.isFinite(v)) return '—';
  return `$${v.toFixed(2)}`;
}

export function gradePillClass(g: Grade | string | undefined): string {
  if (!g) return 'gp-none';
  if (g === 'A+') return 'gp-Ap';
  return `gp-${g}`;
}

export function heatColor(pct: number | null, maxAbs: number): { bg: string; fg: string } {
  if (pct == null || !Number.isFinite(pct)) return { bg: '#E2E8F0', fg: '#334155' };
  const cap = Math.max(1.5, maxAbs);
  const ratio = Math.max(-1, Math.min(1, pct / cap));
  if (ratio >= 0) {
    if (ratio > 0.65) return { bg: '#15803D', fg: '#FFFFFF' };
    if (ratio > 0.35) return { bg: '#22C55E', fg: '#052E16' };
    if (ratio > 0.12) return { bg: '#86EFAC', fg: '#052E16' };
    return { bg: '#DCFCE7', fg: '#14532D' };
  } else {
    const a = Math.abs(ratio);
    if (a > 0.65) return { bg: '#B91C1C', fg: '#FFFFFF' };
    if (a > 0.35) return { bg: '#EF4444', fg: '#FFFFFF' };
    if (a > 0.12) return { bg: '#FCA5A5', fg: '#450A0A' };
    return { bg: '#FEE2E2', fg: '#7F1D1D' };
  }
}

export async function copyTextToClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fallback below
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    document.body.removeChild(ta);
    return true;
  } catch {
    return false;
  }
}

export function downloadTextFile(filename: string, content: string, mime = 'text/csv;charset=utf-8;'): void {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
