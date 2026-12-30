import type { ShortTfKey, TimeframeKey } from '../types';

export type FinvizTimingKey =
  | TimeframeKey
  | ShortTfKey
  | 'Monthly'
  | '2h'
  | '2min'
  | '1m'
  | '2m';

export const FINVIZ_TF_MAP: Record<string, string> = {
  Monthly: 'm',
  Weekly: 'w',
  Daily: 'd',
  '4h': 'h4',
  '2h': 'h2',
  '1h': 'h',
  '30min': 'i30',
  '15min': 'i15',
  '5min': 'i5',
  '2min': 'i2',
  // Short timeframe aliases used by CandleGlance toolbars
  '1m': 'm',
  '1w': 'w',
  '1d': 'd',
  '30m': 'i30',
  '15m': 'i15',
  '5m': 'i5',
  '2m': 'i2',
};

const FINVIZ_OVERLAYS =
  's=linear&ct=candle_stick&tm=d' +
  '&o[0][ot]=sma&o[0][op]=50&o[0][oc]=FF8F33C6' +
  '&o[1][ot]=ema&o[1][op]=10&o[1][oc]=DCB3326D' +
  '&o[2][ot]=ema&o[2][op]=21&o[2][oc]=DC32B363';

/** Normalize tickers for Finviz (e.g. BRK.B -> BRK-B, strip leading ^) */
export function normalizeFinvizSymbol(symbol: string): string {
  return symbol.trim().toUpperCase().replace(/^\^+/, '').replace(/\./g, '-');
}

export const ALLOWED_FINVIZ_TF_CODES = new Set([
  'm',
  'w',
  'd',
  'h4',
  'h2',
  'h',
  'i30',
  'i15',
  'i5',
  'i2',
]);

/** Map app timeframe keys (or existing Finviz codes) to Finviz `tf` query codes */
export function getFinvizTfCode(timing: string): string {
  if (!timing) return 'd';
  const trimmed = timing.trim();
  const low = trimmed.toLowerCase();
  if (ALLOWED_FINVIZ_TF_CODES.has(low)) return low;
  return FINVIZ_TF_MAP[trimmed] ?? FINVIZ_TF_MAP[low] ?? 'd';
}

/** Build a single Finviz candlestick chart image URL with SMA50 / EMA10 / EMA21 overlays */
export function getFinvizChartUrl(symbol: string, timing: FinvizTimingKey | string): string {
  const sym = encodeURIComponent(normalizeFinvizSymbol(symbol));
  const code = getFinvizTfCode(timing);
  return `https://charts-node.finviz.com/chart.ashx?cs=l&t=${sym}&tf=${code}&${FINVIZ_OVERLAYS}`;
}

/** Build the same-origin proxy path so browsers never hit Finviz's Cross-Origin-Resource-Policy block */
export function getFinvizProxyUrl(symbol: string, timing: FinvizTimingKey | string): string {
  const sym = encodeURIComponent(normalizeFinvizSymbol(symbol));
  const code = getFinvizTfCode(timing);
  return `/api/finviz?sym=${sym}&tf=${code}`;
}

/**
 * Multi-mode Finviz URL generator mirroring `get_chart_html(symbol, timing, custom_tfs)`:
 * - `timing === 'Custom'` with `customTfs`: one chart URL per requested timeframe
 * - `timing === 'Multi'`: Weekly (`w`), Daily (`d`), and Hourly (`h`)
 * - Otherwise: single timeframe mapped via `FINVIZ_TF_MAP`
 */
export function getFinvizChartUrls(
  symbol: string,
  timing: string,
  customTfs?: string[],
): string[] {
  if (timing === 'Custom' && Array.isArray(customTfs) && customTfs.length > 0) {
    return customTfs.map((tf) => getFinvizChartUrl(symbol, tf));
  }
  if (timing === 'Multi') {
    return [
      getFinvizChartUrl(symbol, 'Weekly'),
      getFinvizChartUrl(symbol, 'Daily'),
      getFinvizChartUrl(symbol, '1h'),
    ];
  }
  return [getFinvizChartUrl(symbol, timing)];
}
