import type { OhlcvBar, TimeframeKey } from '../types';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export type YahooBaseFeed = 'daily' | 'hourly' | 'm5' | 'm2';

export interface YahooBaseSpec {
  feed: YahooBaseFeed;
  range: string;
  interval: string;
  ttlMs: number;
}

/**
 * Map all 8 chart timeframes onto 3 primary Yahoo Finance base feeds (plus on-demand 2m):
 *  - Daily (2y / 1d)   -> serves Daily + resampled Weekly
 *  - 1h    (60d / 60m) -> serves 1h + resampled 4h
 *  - 5min  (1mo / 5m)  -> serves 5min + resampled 15min + resampled 30min
 *  - 2min  (5d / 2m)   -> on-demand only
 */
export function getYahooBaseSpec(tf: TimeframeKey): YahooBaseSpec {
  if (tf === 'Daily' || tf === 'Weekly') {
    return { feed: 'daily', range: '2y', interval: '1d', ttlMs: 15 * 60_000 };
  }
  if (tf === '1h' || tf === '4h') {
    return { feed: 'hourly', range: '60d', interval: '60m', ttlMs: 10 * 60_000 };
  }
  if (tf === '5min' || tf === '15min' || tf === '30min') {
    return { feed: 'm5', range: '1mo', interval: '5m', ttlMs: 5 * 60_000 };
  }
  return { feed: 'm2', range: '5d', interval: '2m', ttlMs: 5 * 60_000 };
}

const ET_PARTS_FMT = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/New_York',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
});

export interface EtParts {
  year: number;
  month: number;
  day: number;
  dayStr: string;
  hour: number;
  hourStr: string;
  minute: number;
  minuteStr: string;
  dateKey: string;
}

export function getEtParts(ms: number): EtParts {
  const parts = ET_PARTS_FMT.formatToParts(new Date(ms));
  let year = 2026;
  let month = 1;
  let dayStr = '01';
  let hourStr = '09';
  let minuteStr = '30';
  for (const p of parts) {
    if (p.type === 'year') year = Number(p.value);
    else if (p.type === 'month') month = Number(p.value);
    else if (p.type === 'day') dayStr = p.value;
    else if (p.type === 'hour') hourStr = p.value === '24' ? '00' : p.value;
    else if (p.type === 'minute') minuteStr = p.value;
  }
  return {
    year,
    month,
    day: Number(dayStr),
    dayStr,
    hour: Number(hourStr),
    hourStr,
    minute: Number(minuteStr),
    minuteStr,
    dateKey: `${year}-${String(month).padStart(2, '0')}-${dayStr}`,
  };
}

export function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function fmtBarLabel(ms: number, tf: TimeframeKey): string {
  const et = getEtParts(ms);
  const mon = MONTHS[Math.max(0, Math.min(11, et.month - 1))];
  if (tf === 'Weekly') {
    return `${mon} '${String(et.year).slice(-2)}`;
  }
  if (tf === 'Daily') {
    return `${et.dayStr} ${mon}`;
  }
  return `${et.dayStr}${mon} ${et.hourStr}:${et.minuteStr}`;
}

function aggregateBucket(
  bucket: OhlcvBar[],
  targetTf: TimeframeKey,
  labelFromFirst: boolean,
): OhlcvBar {
  const first = bucket[0];
  const last = bucket[bucket.length - 1];
  let hi = -Infinity;
  let lo = Infinity;
  let vol = 0;
  for (const b of bucket) {
    if (b.high > hi) hi = b.high;
    if (b.low < lo) lo = b.low;
    vol += b.volume;
  }
  return {
    time: last.time,
    label: fmtBarLabel(labelFromFirst ? first.time : last.time, targetTf),
    open: round2(first.open),
    high: round2(Math.max(hi, first.open, last.close)),
    low: round2(Math.min(lo, first.open, last.close)),
    close: round2(last.close),
    volume: Math.max(0, Math.round(vol)),
  };
}

/** Resample Daily OHLCV bars into Monday-Friday US trading-week Weekly bars */
export function resampleDailyToWeekly(dailyBars: OhlcvBar[]): OhlcvBar[] {
  if (!dailyBars.length) return [];
  const out: OhlcvBar[] = [];
  let bucket: OhlcvBar[] = [];
  let curWeekKey = '';

  for (const b of dailyBars) {
    const et = getEtParts(b.time);
    // Compute Monday date for this Eastern calendar date using UTC noon to avoid DST drift
    const utcDay = new Date(Date.UTC(et.year, et.month - 1, et.day, 12, 0, 0));
    const dow = utcDay.getUTCDay(); // 0=Sun, 1=Mon, ..., 6=Sat
    const daysSinceMon = (dow + 6) % 7;
    utcDay.setUTCDate(utcDay.getUTCDate() - daysSinceMon);
    const weekKey = utcDay.toISOString().slice(0, 10);

    if (curWeekKey && weekKey !== curWeekKey) {
      out.push(aggregateBucket(bucket, 'Weekly', false));
      bucket = [];
    }
    curWeekKey = weekKey;
    bucket.push(b);
  }
  if (bucket.length) {
    out.push(aggregateBucket(bucket, 'Weekly', false));
  }
  return out;
}

/** Resample 1h OHLCV bars into DST-safe US-session 4h bars (09:30-13:30 ET & 13:30-16:00 ET) */
export function resample1hTo4h(bars1h: OhlcvBar[]): OhlcvBar[] {
  if (!bars1h.length) return [];
  const out: OhlcvBar[] = [];
  let bucket: OhlcvBar[] = [];
  let curKey = '';

  for (const b of bars1h) {
    const et = getEtParts(b.time);
    const etMinutes = et.hour * 60 + et.minute;
    const half = etMinutes < 13 * 60 + 30 ? 'AM' : 'PM';
    const key = `${et.dateKey}-${half}`;

    if (curKey && key !== curKey) {
      out.push(aggregateBucket(bucket, '4h', true));
      bucket = [];
    }
    curKey = key;
    bucket.push(b);
  }
  if (bucket.length) {
    out.push(aggregateBucket(bucket, '4h', true));
  }
  return out;
}

/** Resample 5min OHLCV bars into session-aligned 15min or 30min bars (anchored to :00/:15/:30/:45 ET) */
export function resample5mToMinutes(
  bars5m: OhlcvBar[],
  bucketMins: 15 | 30,
): OhlcvBar[] {
  if (!bars5m.length) return [];
  const targetTf: TimeframeKey = bucketMins === 15 ? '15min' : '30min';
  const out: OhlcvBar[] = [];
  let bucket: OhlcvBar[] = [];
  let curKey = '';

  for (const b of bars5m) {
    const et = getEtParts(b.time);
    const etMinutes = et.hour * 60 + et.minute;
    const slot = Math.floor(etMinutes / bucketMins);
    const key = `${et.dateKey}-${slot}`;

    if (curKey && key !== curKey) {
      out.push(aggregateBucket(bucket, targetTf, true));
      bucket = [];
    }
    curKey = key;
    bucket.push(b);
  }
  if (bucket.length) {
    out.push(aggregateBucket(bucket, targetTf, true));
  }
  return out;
}
