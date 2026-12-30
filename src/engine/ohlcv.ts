import type { Grade, OhlcvBar, TimeframeKey } from '../types';
import { ALL_ETF_SET, INITIAL_FLAGGED, INITIAL_RATINGS, PRICE_ANCHORS } from '../data/universe';

const FLAGGED_SET = new Set(INITIAL_FLAGGED);

/** Deterministic PRNG (Mulberry32) keyed by symbol string */
function hashString(s: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function randNorm(rng: () => number): number {
  const u1 = Math.max(1e-7, rng());
  const u2 = rng();
  return Math.sqrt(-2.0 * Math.log(u1)) * Math.cos(2.0 * Math.PI * u2);
}

interface RegimeProfile {
  annualDrift: number;
  dailyVol: number;
  recentBoost: number;
  epProb: number;
  baseVol: number;
}

function getProfile(sym: string): RegimeProfile {
  const grade: Grade = INITIAL_RATINGS[sym] || 'C';
  const isFl = FLAGGED_SET.has(sym);
  const isEtf = ALL_ETF_SET.has(sym);

  let annualDrift = 0.14;
  let recentBoost = 0.0012;
  let dailyVol = isEtf ? 0.0115 : 0.021;
  let epProb = isEtf ? 0.008 : 0.022;

  if (grade === 'A+') {
    annualDrift = 0.42;
    recentBoost = 0.0052;
    dailyVol = isEtf ? 0.013 : 0.026;
    epProb = isEtf ? 0.014 : 0.042;
  } else if (grade === 'A') {
    annualDrift = 0.28;
    recentBoost = 0.0032;
    dailyVol = isEtf ? 0.012 : 0.022;
    epProb = isEtf ? 0.01 : 0.028;
  } else if (grade === 'B') {
    annualDrift = 0.16;
    recentBoost = 0.0015;
  } else if (grade === 'C') {
    annualDrift = 0.06;
    recentBoost = 0.0002;
  } else if (grade === 'D') {
    annualDrift = -0.05;
    recentBoost = -0.0018;
    epProb = 0.018;
  } else if (grade === 'E') {
    annualDrift = -0.14;
    recentBoost = -0.0035;
    epProb = 0.02;
  }

  if (isFl && grade !== 'A+' && grade !== 'A') {
    recentBoost += 0.0022;
  }

  // Distinct signature leaders for realistic EP/25% showcase
  if (['APP', 'PLTR', 'AXON', 'SHOP', 'META', 'MRNA', 'AMZN', 'PANW', 'FTNT', 'XLC', 'RSPC', 'CIBR'].includes(sym)) {
    annualDrift += 0.16;
    recentBoost += 0.003;
  }
  if (['INTC', 'MRK', 'NKE', 'PYPL', 'MSTR', 'SQQQ', 'SOXS', 'SDS'].includes(sym)) {
    annualDrift -= 0.14;
    recentBoost -= 0.003;
  }

  const baseVol = isEtf
    ? (sym === 'SPY' || sym === 'QQQ' ? 48_000_000 : 6_500_000)
    : (['NVDA', 'TSLA', 'AAPL', 'AMZN', 'AMD', 'PLTR', 'MSFT', 'META'].includes(sym) ? 32_000_000 : 4_800_000);

  return { annualDrift, dailyVol, recentBoost, epProb, baseVol };
}

function getTradingDates(count: number, endDateIso = '2026-12-28'): Date[] {
  const dates: Date[] = [];
  const d = new Date(`${endDateIso}T16:00:00Z`);
  while (dates.length < count) {
    const dow = d.getUTCDay();
    if (dow !== 0 && dow !== 6) {
      dates.push(new Date(d.getTime()));
    }
    d.setUTCDate(d.getUTCDate() - 1);
  }
  dates.reverse();
  return dates;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function fmtDayLabel(d: Date): string {
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${day} ${MONTHS[d.getUTCMonth()]}`;
}

function fmtWeekLabel(d: Date): string {
  const yy = String(d.getUTCFullYear()).slice(-2);
  return `${MONTHS[d.getUTCMonth()]} '${yy}`;
}

function fmtIntradayLabel(d: Date): string {
  const day = String(d.getUTCDate()).padStart(2, '0');
  const hh = String(d.getUTCHours()).padStart(2, '0');
  const mm = String(d.getUTCMinutes()).padStart(2, '0');
  return `${day}${MONTHS[d.getUTCMonth()]} ${hh}:${mm}`;
}

const DAILY_CACHE = new Map<string, OhlcvBar[]>();
const TF_CACHE = new Map<string, OhlcvBar[]>();

export function generateDailyBars(sym: string, nBars = 265): OhlcvBar[] {
  const hit = DAILY_CACHE.get(sym);
  if (hit && hit.length >= nBars) return hit;

  const rng = mulberry32(hashString(`DAILY::${sym}`));
  const prof = getProfile(sym);
  const dates = getTradingDates(nBars);
  const anchor = PRICE_ANCHORS[sym] ?? (35 + Math.round(rng() * 240));

  // Generate log-returns forward, then scale so final close aligns smoothly with anchor
  const rawCloses: number[] = [100];
  const rawBars: Array<{ o: number; h: number; l: number; c: number; v: number }> = [];
  let prevC = 100;

  // Deterministic episodic pivot placement in last 10 trading days for top leaders / weak laggards
  const epTargetIdx = nBars - 1 - Math.floor(rng() * 8);
  const grade = INITIAL_RATINGS[sym] || 'C';
  const forceBullEp = (grade === 'A+' || ['APP', 'PLTR', 'MRNA', 'SHOP', 'AXON', 'PANW', 'FTNT', 'AMZN', 'META'].includes(sym)) && rng() < 0.72;
  const forceBearEp = (grade === 'E' || ['INTC', 'NKE', 'MSTR', 'SQQQ', 'SOXS'].includes(sym)) && rng() < 0.65;
  const hveBarIdx = nBars - 1 - Math.floor(rng() * 24);

  for (let i = 0; i < nBars; i++) {
    const isRecent21 = i >= nBars - 22;
    const isRecent5 = i >= nBars - 6;
    const drift = prof.annualDrift / 252 + (isRecent21 ? prof.recentBoost : 0) + (isRecent5 ? prof.recentBoost * 0.45 : 0);

    // Occasional gap open
    const gapShock = rng() < 0.08 ? randNorm(rng) * prof.dailyVol * 0.85 : randNorm(rng) * prof.dailyVol * 0.22;
    let bodyShock = randNorm(rng) * prof.dailyVol;
    let volMult = 0.65 + rng() * 0.85;

    if (i === epTargetIdx && forceBullEp) {
      const mag = 0.048 + rng() * 0.068;
      bodyShock = mag;
      volMult = 2.6 + rng() * 2.2;
    } else if (i === epTargetIdx && forceBearEp) {
      const mag = -(0.046 + rng() * 0.055);
      bodyShock = mag;
      volMult = 2.4 + rng() * 1.8;
    } else if (rng() < prof.epProb) {
      const dir = (prof.annualDrift >= 0 ? (rng() < 0.68 ? 1 : -1) : (rng() < 0.35 ? 1 : -1));
      bodyShock = dir * (0.042 + rng() * 0.055);
      volMult = 2.1 + rng() * 1.9;
    }

    if (i === hveBarIdx && (grade === 'A+' || grade === 'A' || FLAGGED_SET.has(sym))) {
      volMult = Math.max(volMult, 3.8 + rng() * 1.4);
    }

    const open = prevC * Math.exp(gapShock);
    const close = Math.max(1, open * Math.exp(drift + bodyShock));
    const hiExt = Math.abs(randNorm(rng)) * prof.dailyVol * 0.55;
    const loExt = Math.abs(randNorm(rng)) * prof.dailyVol * 0.55;
    const high = Math.max(open, close) * (1 + hiExt);
    const low = Math.max(0.5, Math.min(open, close) * (1 - loExt));
    const volume = Math.round(prof.baseVol * volMult);

    rawBars.push({ o: open, h: high, l: low, c: close, v: volume });
    rawCloses.push(close);
    prevC = close;
  }

  const finalRaw = rawBars[rawBars.length - 1].c;
  const scale = anchor / Math.max(0.01, finalRaw);

  const out: OhlcvBar[] = rawBars.map((b, i) => {
    const open = round2(b.o * scale);
    const close = round2(b.c * scale);
    const high = round2(Math.max(b.h * scale, open, close));
    const low = round2(Math.min(b.l * scale, open, close));
    return {
      time: dates[i].getTime(),
      label: fmtDayLabel(dates[i]),
      open,
      high,
      low,
      close,
      volume: Math.max(10_000, b.v),
    };
  });

  DAILY_CACHE.set(sym, out);
  return out;
}

/** Resample Daily bars to Weekly (W-FRI) */
export function resampleDailyToWeekly(daily: OhlcvBar[]): OhlcvBar[] {
  if (!daily.length) return [];
  const out: OhlcvBar[] = [];
  let bucket: OhlcvBar[] = [];
  let curWeekKey = '';

  const weekKey = (ms: number): string => {
    const d = new Date(ms);
    const day = d.getUTCDay();
    const diff = d.getUTCDate() - day + (day === 0 ? -6 : 1);
    const mon = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), diff));
    return mon.toISOString().slice(0, 10);
  };

  const flush = () => {
    if (!bucket.length) return;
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
    out.push({
      time: last.time,
      label: fmtWeekLabel(new Date(last.time)),
      open: first.open,
      high: round2(hi),
      low: round2(lo),
      close: last.close,
      volume: Math.round(vol),
    });
    bucket = [];
  };

  for (const b of daily) {
    const wk = weekKey(b.time);
    if (curWeekKey && wk !== curWeekKey) {
      flush();
    }
    curWeekKey = wk;
    bucket.push(b);
  }
  flush();
  return out;
}

/** Synthesize intraday bars anchored exactly to Daily OHLCV so 4h/1h/30m/15m/5m agree with Daily close */
function expandDailyToIntraday(
  sym: string,
  daily: OhlcvBar[],
  barsPerDay: number,
  daysCount: number,
  stepMinutes: number,
): OhlcvBar[] {
  const slice = daily.slice(-Math.min(daily.length, daysCount));
  const rng = mulberry32(hashString(`INTRA::${sym}::${barsPerDay}`));
  const out: OhlcvBar[] = [];

  for (const dayBar of slice) {
    const baseDate = new Date(dayBar.time);
    const y = baseDate.getUTCFullYear();
    const m = baseDate.getUTCMonth();
    const dt = baseDate.getUTCDate();

    // Random bridge from dayBar.open to dayBar.close staying within [dayBar.low, dayBar.high]
    const weights: number[] = [];
    let wSum = 0;
    for (let k = 0; k < barsPerDay; k++) {
      // U-shaped intraday volume profile (heavier at open & close)
      const u = k === 0 || k === barsPerDay - 1 ? 1.55 : 0.75 + rng() * 0.45;
      weights.push(u);
      wSum += u;
    }

    let cur = dayBar.open;
    const range = Math.max(0.01, dayBar.high - dayBar.low);
    for (let k = 0; k < barsPerDay; k++) {
      const fracLeft = (barsPerDay - 1 - k) / Math.max(1, barsPerDay - 1);
      const target = dayBar.close;
      const noise = (rng() - 0.5) * range * 0.42;
      const nextClose = k === barsPerDay - 1
        ? target
        : clamp(cur + (target - cur) / Math.max(1, barsPerDay - k) + noise * fracLeft, dayBar.low, dayBar.high);

      const barOpen = cur;
      const wickHi = Math.min(dayBar.high, Math.max(barOpen, nextClose) + rng() * range * 0.16);
      const wickLo = Math.max(dayBar.low, Math.min(barOpen, nextClose) - rng() * range * 0.16);

      const startMin = 9 * 60 + 30 + k * stepMinutes;
      const hh = Math.floor(startMin / 60);
      const mm = startMin % 60;
      const ts = new Date(Date.UTC(y, m, dt, hh, mm, 0));

      out.push({
        time: ts.getTime(),
        label: fmtIntradayLabel(ts),
        open: round2(barOpen),
        high: round2(k === 0 ? Math.max(wickHi, dayBar.high * 0.999) : wickHi),
        low: round2(k === barsPerDay - 1 ? Math.min(wickLo, dayBar.low * 1.001) : wickLo),
        close: round2(nextClose),
        volume: Math.max(5_000, Math.round((dayBar.volume * weights[k]) / wSum)),
      });
      cur = nextClose;
    }
  }
  return out;
}

export function loadTapeBars(sym: string, tf: TimeframeKey): OhlcvBar[] {
  const key = `${sym}::${tf}`;
  const hit = TF_CACHE.get(key);
  if (hit) return hit;

  const daily = generateDailyBars(sym, 265);
  let bars: OhlcvBar[];

  if (tf === 'Daily') {
    bars = daily;
  } else if (tf === 'Weekly') {
    bars = resampleDailyToWeekly(daily);
  } else if (tf === '4h') {
    bars = expandDailyToIntraday(sym, daily, 2, 70, 195);
  } else if (tf === '1h') {
    bars = expandDailyToIntraday(sym, daily, 7, 26, 55);
  } else if (tf === '30min') {
    bars = expandDailyToIntraday(sym, daily, 13, 14, 30);
  } else if (tf === '15min') {
    bars = expandDailyToIntraday(sym, daily, 26, 8, 15);
  } else if (tf === '5min') {
    bars = expandDailyToIntraday(sym, daily, 39, 5, 10);
  } else {
    bars = expandDailyToIntraday(sym, daily, 65, 3, 2);
  }

  TF_CACHE.set(key, bars);
  return bars;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}
