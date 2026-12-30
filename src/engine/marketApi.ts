import type { OhlcvBar, RoutineState, TapeAnalysis, TimeframeKey } from '../types';
import { loadTapeBars } from './ohlcv';
import { analyzeTapeBars, defaultChanLen } from './indicators';
import { authFetch } from './authApi';

interface LiveEntry {
  bars: OhlcvBar[];
  source: 'yahoo' | 'cache';
  fetchedAt: number;
}

const liveBarsMap = new Map<string, LiveEntry>();
const livePriceAnchor = new Map<string, number>();
const analysisCache = new Map<string, TapeAnalysis>();
const autoAttemptedAt = new Map<string, number>();

export const DEFAULT_YF_FRESH_MS = 15 * 60_000;

type LiveBarsListener = (sym: string, tf: TimeframeKey, bars: OhlcvBar[]) => void;
const listeners: LiveBarsListener[] = [];

export function onLiveBarsLoaded(fn: LiveBarsListener): void {
  listeners.push(fn);
}

function storeLiveBars(sym: string, tf: TimeframeKey, bars: OhlcvBar[]): void {
  const su = sym.toUpperCase();
  liveBarsMap.set(`${su}::${tf}`, {
    bars,
    source: 'yahoo',
    fetchedAt: Date.now(),
  });
  const last = bars[bars.length - 1];
  if (last && last.close > 0 && (tf === 'Daily' || !livePriceAnchor.has(su))) {
    livePriceAnchor.set(su, last.close);
  }
  for (const fn of listeners) {
    fn(su, tf, bars);
  }
}

function scaleBarsToAnchor(bars: OhlcvBar[], anchorClose: number): OhlcvBar[] {
  if (!bars.length || anchorClose <= 0) return bars;
  const curClose = bars[bars.length - 1].close;
  if (curClose <= 0 || Math.abs(curClose - anchorClose) / anchorClose < 0.003) return bars;
  const r = anchorClose / curClose;
  const round2 = (v: number) => Math.round(v * 100) / 100;
  return bars.map((b) => ({
    ...b,
    open: round2(b.open * r),
    high: round2(b.high * r),
    low: round2(b.low * r),
    close: round2(b.close * r),
  }));
}

export function getBarsAndSource(sym: string, tf: TimeframeKey): { bars: OhlcvBar[]; source: 'yahoo' | 'cache' } {
  const su = sym.toUpperCase();
  const key = `${su}::${tf}`;
  const live = liveBarsMap.get(key);
  if (live && live.bars.length >= 8) {
    return { bars: live.bars, source: live.source };
  }
  const cached = loadTapeBars(su, tf);
  const anchor = livePriceAnchor.get(su);
  return {
    bars: anchor ? scaleBarsToAnchor(cached, anchor) : cached,
    source: 'cache',
  };
}

export function hasLiveYahoo(sym: string, tf: TimeframeKey): boolean {
  return liveBarsMap.has(`${sym.toUpperCase()}::${tf}`);
}

export function isLiveYahooStale(
  sym: string,
  tf: TimeframeKey,
  maxAgeMs = DEFAULT_YF_FRESH_MS,
): boolean {
  const entry = liveBarsMap.get(`${sym.toUpperCase()}::${tf}`);
  if (!entry) return true;
  return Date.now() - entry.fetchedAt >= maxAgeMs;
}

export function filterStaleSymbols(
  syms: string[],
  tf: TimeframeKey,
  maxAgeMs = DEFAULT_YF_FRESH_MS,
): string[] {
  const now = Date.now();
  const out: string[] = [];
  const seen = new Set<string>();
  for (const raw of syms) {
    const su = raw.trim().toUpperCase();
    if (!su || seen.has(su)) continue;
    seen.add(su);
    const k = `${su}::${tf}`;
    const entry = liveBarsMap.get(k);
    if (entry && now - entry.fetchedAt < maxAgeMs) continue;
    const lastAttempt = autoAttemptedAt.get(k) || 0;
    if (now - lastAttempt < Math.min(maxAgeMs, 3 * 60_000)) continue;
    autoAttemptedAt.set(k, now);
    out.push(su);
  }
  return out;
}

export function shouldAutoFetchYahoo(
  sym: string,
  tf: TimeframeKey,
  maxAgeMs = DEFAULT_YF_FRESH_MS,
): boolean {
  const k = `${sym.toUpperCase()}::${tf}`;
  const now = Date.now();
  const live = liveBarsMap.get(k);
  if (live && now - live.fetchedAt < maxAgeMs) return false;
  const lastAttempt = autoAttemptedAt.get(k) || 0;
  if (now - lastAttempt < Math.min(maxAgeMs, 3 * 60_000)) return false;
  autoAttemptedAt.set(k, now);
  return true;
}

export function getTapeAnalysis(sym: string, tf: TimeframeKey): { analysis: TapeAnalysis; source: 'yahoo' | 'cache' } {
  const key = `${sym.toUpperCase()}::${tf}`;
  const { bars, source } = getBarsAndSource(sym, tf);
  const cacheKey = `${key}::${source}::${bars.length}::${bars[bars.length - 1]?.close ?? 0}`;
  const hit = analysisCache.get(cacheKey);
  if (hit) return { analysis: hit, source };

  const an = analyzeTapeBars(bars, tf, defaultChanLen(tf));
  analysisCache.set(cacheKey, an);
  return { analysis: an, source };
}

export async function fetchLiveYahooForSymbol(
  sym: string,
  tf: TimeframeKey,
  refresh = false,
): Promise<{ ok: boolean; source: 'yahoo' | 'cache'; count: number; note?: string }> {
  try {
    const url = `/api/bars?sym=${encodeURIComponent(sym)}&tf=${encodeURIComponent(tf)}&refresh=${refresh ? '1' : '0'}`;
    const r = await authFetch(url);
    if (!r.ok) return { ok: false, source: 'cache', count: 0, note: `HTTP ${r.status}` };
    const data = (await r.json()) as { ok: boolean; bars?: OhlcvBar[]; source?: string; note?: string };
    if (data.ok && Array.isArray(data.bars) && data.bars.length >= 8) {
      storeLiveBars(sym, tf, data.bars);
      return { ok: true, source: 'yahoo', count: data.bars.length, note: data.note };
    }
    return { ok: false, source: 'cache', count: 0, note: data.note };
  } catch (err) {
    return {
      ok: false,
      source: 'cache',
      count: 0,
      note: err instanceof Error ? err.message : 'Network unavailable',
    };
  }
}

export async function fetchLiveYahooBatch(
  syms: string[],
  tf: TimeframeKey,
  refresh = false,
): Promise<{ liveCount: number; requested: number; rateLimited: boolean }> {
  try {
    const r = await authFetch('/api/bars/batch', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ syms, tf, refresh, maxBatch: 14 }),
    });
    if (!r.ok) return { liveCount: 0, requested: syms.length, rateLimited: false };
    const data = (await r.json()) as {
      liveCount?: number;
      requested?: number;
      rateLimited?: boolean;
      charts?: Record<string, { source: string; bars: OhlcvBar[] }>;
    };
    const charts = data.charts || {};
    let loaded = 0;
    for (const [sym, entry] of Object.entries(charts)) {
      if (entry && Array.isArray(entry.bars) && entry.bars.length >= 8) {
        storeLiveBars(sym, tf, entry.bars);
        loaded++;
      }
    }
    return {
      liveCount: loaded || data.liveCount || 0,
      requested: data.requested || syms.length,
      rateLimited: Boolean(data.rateLimited),
    };
  } catch {
    return { liveCount: 0, requested: syms.length, rateLimited: false };
  }
}

// Debounced viewport auto-fetch queue per timeframe so visible charts upgrade from CACHE -> LIVE YF
const pendingByTf = new Map<TimeframeKey, Set<string>>();
let flushTimer: ReturnType<typeof setTimeout> | null = null;
let activeBatchWorkers = 0;
let queueRateLimitedUntil = 0;

function scheduleQueueFlush(delayMs = 150): void {
  if (flushTimer) return;
  flushTimer = setTimeout(() => {
    flushTimer = null;
    void pumpAutoFetchQueue();
  }, delayMs);
}

async function pumpAutoFetchQueue(): Promise<void> {
  if (Date.now() < queueRateLimitedUntil) return;
  while (activeBatchWorkers < 2) {
    let pickedTf: TimeframeKey | null = null;
    let pickedSyms: string[] = [];
    for (const [tf, set] of pendingByTf.entries()) {
      if (set.size > 0) {
        pickedTf = tf;
        pickedSyms = Array.from(set).slice(0, 12);
        for (const s of pickedSyms) set.delete(s);
        if (set.size === 0) pendingByTf.delete(tf);
        break;
      }
    }
    if (!pickedTf || !pickedSyms.length) return;

    activeBatchWorkers++;
    const tfToFetch = pickedTf;
    const batch = pickedSyms;
    void fetchLiveYahooBatch(batch, tfToFetch, false)
      .then((res) => {
        if (res.rateLimited) {
          queueRateLimitedUntil = Date.now() + 60_000;
          pendingByTf.clear();
        }
      })
      .finally(() => {
        activeBatchWorkers = Math.max(0, activeBatchWorkers - 1);
        if (pendingByTf.size > 0 && Date.now() >= queueRateLimitedUntil) {
          scheduleQueueFlush(80);
        }
      });
  }
}

export function queueAutoFetchYahoo(
  sym: string,
  tf: TimeframeKey,
  maxAgeMs = DEFAULT_YF_FRESH_MS,
): void {
  if (Date.now() < queueRateLimitedUntil) return;
  const su = sym.trim().toUpperCase();
  if (!su) return;
  if (!shouldAutoFetchYahoo(su, tf, maxAgeMs)) return;
  let set = pendingByTf.get(tf);
  if (!set) {
    set = new Set<string>();
    pendingByTf.set(tf, set);
  }
  set.add(su);
  scheduleQueueFlush(140);
}

export function getLiveYahooCount(): number {
  let n = 0;
  for (const v of liveBarsMap.values()) {
    if (v.source === 'yahoo') n++;
  }
  return n;
}

export async function syncStateToServer(state: RoutineState): Promise<void> {
  try {
    await authFetch('/api/state', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ state }),
    });
  } catch {
    // Offline fallback stays in localStorage
  }
}

export async function fetchServerState(): Promise<RoutineState | null> {
  try {
    const r = await authFetch('/api/state');
    if (!r.ok) return null;
    const data = (await r.json()) as { ok: boolean; state: RoutineState | null };
    return data.ok && data.state ? data.state : null;
  } catch {
    return null;
  }
}
