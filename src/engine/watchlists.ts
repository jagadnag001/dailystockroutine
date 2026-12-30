import type { CustomWatchlist } from '../types';

const WATCHLISTS_STORAGE_KEY = 'folio.tape.watchlists.v1';

const DEFAULT_WATCHLISTS: CustomWatchlist[] = [
  {
    id: 'wl_focus',
    name: 'My Watchlist',
    symbols: ['NVDA', 'PLTR', 'META', 'APP', 'TSLA'],
    updatedAt: '2026-12-28',
  },
];

/**
 * Parse comma, whitespace, semicolon, or newline-delimited tickers.
 * Strips leading `$`, uppercases, validates standard US ticker chars, and deduplicates.
 */
export function parseTickersInput(raw: string): string[] {
  const parts = String(raw || '')
    .split(/[\s,;\n\r]+/)
    .map((s) => s.trim().replace(/^\$/, '').toUpperCase())
    .filter((s) => /^[A-Z][A-Z0-9.-]{0,9}$/.test(s));

  const seen = new Set<string>();
  const out: string[] = [];
  for (const p of parts) {
    if (!seen.has(p)) {
      seen.add(p);
      out.push(p);
    }
  }
  return out;
}

export function loadWatchlists(): CustomWatchlist[] {
  if (typeof window === 'undefined' || !window.localStorage) {
    return DEFAULT_WATCHLISTS.map((w) => ({ ...w, symbols: [...w.symbols] }));
  }
  try {
    const raw = window.localStorage.getItem(WATCHLISTS_STORAGE_KEY);
    if (!raw) {
      return DEFAULT_WATCHLISTS.map((w) => ({ ...w, symbols: [...w.symbols] }));
    }
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) {
      return DEFAULT_WATCHLISTS.map((w) => ({ ...w, symbols: [...w.symbols] }));
    }
    return parsed
      .filter(
        (item): item is CustomWatchlist =>
          Boolean(item) &&
          typeof (item as CustomWatchlist).id === 'string' &&
          typeof (item as CustomWatchlist).name === 'string' &&
          Array.isArray((item as CustomWatchlist).symbols),
      )
      .map((item) => ({
        id: item.id,
        name: item.name.trim() || 'Watchlist',
        symbols: parseTickersInput(item.symbols.join(',')),
        updatedAt: item.updatedAt || new Date().toISOString().slice(0, 10),
      }));
  } catch {
    return DEFAULT_WATCHLISTS.map((w) => ({ ...w, symbols: [...w.symbols] }));
  }
}

export function saveWatchlists(lists: CustomWatchlist[]): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(WATCHLISTS_STORAGE_KEY, JSON.stringify(lists));
  } catch {
    // Ignore storage quota errors
  }
}

export function createWatchlist(
  lists: CustomWatchlist[],
  name: string,
  tickersRaw = '',
): { lists: CustomWatchlist[]; created: CustomWatchlist } {
  const cleanName = name.trim() || `Watchlist ${lists.length + 1}`;
  const symbols = parseTickersInput(tickersRaw);
  const created: CustomWatchlist = {
    id: `wl_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    name: cleanName,
    symbols,
    updatedAt: new Date().toISOString().slice(0, 10),
  };
  return {
    lists: [...lists, created],
    created,
  };
}

export function renameWatchlist(
  lists: CustomWatchlist[],
  id: string,
  nextName: string,
): CustomWatchlist[] {
  const clean = nextName.trim();
  if (!clean) return lists;
  const now = new Date().toISOString().slice(0, 10);
  return lists.map((w) => (w.id === id ? { ...w, name: clean, updatedAt: now } : w));
}

export function addSymbolsToWatchlist(
  lists: CustomWatchlist[],
  id: string,
  tickersRaw: string,
): { lists: CustomWatchlist[]; added: string[] } {
  const parsed = parseTickersInput(tickersRaw);
  if (!parsed.length) return { lists, added: [] };
  const added: string[] = [];
  const now = new Date().toISOString().slice(0, 10);
  const next = lists.map((w) => {
    if (w.id !== id) return w;
    const existing = new Set(w.symbols);
    const merged = [...w.symbols];
    for (const sym of parsed) {
      if (!existing.has(sym)) {
        existing.add(sym);
        merged.push(sym);
        added.push(sym);
      }
    }
    return { ...w, symbols: merged, updatedAt: now };
  });
  return { lists: next, added };
}

export function removeSymbolFromWatchlist(
  lists: CustomWatchlist[],
  id: string,
  sym: string,
): CustomWatchlist[] {
  const target = sym.trim().toUpperCase();
  const now = new Date().toISOString().slice(0, 10);
  return lists.map((w) =>
    w.id === id
      ? { ...w, symbols: w.symbols.filter((s) => s !== target), updatedAt: now }
      : w,
  );
}

export function replaceWatchlistSymbols(
  lists: CustomWatchlist[],
  id: string,
  tickersRaw: string,
): CustomWatchlist[] {
  const symbols = parseTickersInput(tickersRaw);
  const now = new Date().toISOString().slice(0, 10);
  return lists.map((w) => (w.id === id ? { ...w, symbols, updatedAt: now } : w));
}

export function deleteWatchlist(lists: CustomWatchlist[], id: string): CustomWatchlist[] {
  return lists.filter((w) => w.id !== id);
}
