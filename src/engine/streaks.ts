import type { Grade, HistoryDay, RoutineState, StreakMeta, SymbolRecord } from '../types';
import {
  INITIAL_CORE_SYMS,
  INITIAL_FLAGGED,
  INITIAL_HISTORY_DAYS,
  INITIAL_RATINGS,
} from '../data/universe';
import { parseTickersInput } from './watchlists';

const STORAGE_KEY = 'folio.tape.routine.v1';
const GRADE_RANK: Record<string, number> = {
  'A+': 6,
  A: 5,
  B: 4,
  C: 3,
  D: 2,
  E: 1,
};

export function todayIso(): string {
  return '2026-12-28';
}

export function createSeedRoutineState(): RoutineState {
  const days: Record<string, HistoryDay> = {};
  for (const [k, v] of Object.entries(INITIAL_HISTORY_DAYS)) {
    days[k] = {
      flagged: [...v.flagged],
      ratings: { ...v.ratings },
      updatedAt: v.updatedAt,
    };
  }
  return {
    flagged: [...INITIAL_FLAGGED],
    ratings: { ...INITIAL_RATINGS },
    days,
    notes: {},
    coreSymbols: [...INITIAL_CORE_SYMS],
  };
}

export function loadRoutineState(): RoutineState {
  const seed = createSeedRoutineState();
  if (typeof window === 'undefined' || !window.localStorage) return seed;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return seed;
    const parsed = JSON.parse(raw) as Partial<RoutineState>;
    if (!parsed || !Array.isArray(parsed.flagged) || typeof parsed.ratings !== 'object') {
      return seed;
    }
    const notes: Record<string, string> = {};
    if (parsed.notes && typeof parsed.notes === 'object') {
      for (const [k, v] of Object.entries(parsed.notes)) {
        if (typeof v === 'string' && v.trim()) {
          notes[k.trim().toUpperCase()] = v;
        }
      }
    }
    const coreSymbols = Array.isArray(parsed.coreSymbols)
      ? parseTickersInput(parsed.coreSymbols.join(','))
      : [...INITIAL_CORE_SYMS];
    return {
      flagged: parsed.flagged,
      ratings: { ...seed.ratings, ...(parsed.ratings as Record<string, Grade>) },
      days: { ...seed.days, ...(parsed.days || {}) },
      notes,
      coreSymbols,
    };
  } catch {
    return seed;
  }
}

export function saveRoutineState(state: RoutineState): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota issues
  }
}

export function recordTodaySnapshot(state: RoutineState, dateIso = todayIso()): RoutineState {
  const nextDays: Record<string, HistoryDay> = {
    ...state.days,
    [dateIso]: {
      flagged: [...state.flagged],
      ratings: { ...state.ratings },
      updatedAt: `${dateIso} Live`,
    },
  };
  return {
    ...state,
    days: nextDays,
  };
}

export function toggleFlagInState(state: RoutineState, sym: string, dateIso = todayIso()): RoutineState {
  const su = sym.trim().toUpperCase();
  const exists = state.flagged.includes(su);
  const flagged = exists ? state.flagged.filter((s) => s !== su) : [...state.flagged, su];
  return recordTodaySnapshot({ ...state, flagged }, dateIso);
}

export function setRatingInState(
  state: RoutineState,
  sym: string,
  grade: Grade,
  dateIso = todayIso(),
): RoutineState {
  const su = sym.trim().toUpperCase();
  const ratings = { ...state.ratings };
  if (!grade || ratings[su] === grade) {
    delete ratings[su];
  } else {
    ratings[su] = grade;
  }
  return recordTodaySnapshot({ ...state, ratings }, dateIso);
}

export function setNoteInState(state: RoutineState, sym: string, noteRaw: string): RoutineState {
  const su = sym.trim().toUpperCase();
  if (!su) return state;
  const clean = String(noteRaw || '').replace(/[\r\n]+/g, ' ').slice(0, 240);
  const notes = { ...(state.notes || {}) };
  if (!clean.trim()) {
    delete notes[su];
  } else {
    notes[su] = clean;
  }
  return { ...state, notes };
}

export function addCoreSymbolsInState(
  state: RoutineState,
  tickersRaw: string,
): { state: RoutineState; added: string[] } {
  const parsed = parseTickersInput(tickersRaw);
  const cur = Array.isArray(state.coreSymbols) ? state.coreSymbols : [...INITIAL_CORE_SYMS];
  const existing = new Set(cur);
  const added: string[] = [];
  const next = [...cur];
  for (const s of parsed) {
    if (!existing.has(s)) {
      existing.add(s);
      next.push(s);
      added.push(s);
    }
  }
  return {
    state: { ...state, coreSymbols: next },
    added,
  };
}

export function removeCoreSymbolInState(state: RoutineState, sym: string): RoutineState {
  const su = sym.trim().toUpperCase();
  const cur = Array.isArray(state.coreSymbols) ? state.coreSymbols : [...INITIAL_CORE_SYMS];
  return {
    ...state,
    coreSymbols: cur.filter((s) => s !== su),
  };
}

export function replaceCoreSymbolsInState(state: RoutineState, tickersRaw: string): RoutineState {
  const parsed = parseTickersInput(tickersRaw);
  return {
    ...state,
    coreSymbols: parsed,
  };
}

export function computeStreakMeta(
  state: RoutineState,
  dateIso = todayIso(),
): Record<string, StreakMeta> {
  const days: Record<string, HistoryDay> = {
    ...state.days,
    [dateIso]: {
      flagged: [...state.flagged],
      ratings: { ...state.ratings },
      updatedAt: `${dateIso} Live`,
    },
  };

  const datesAsc = Object.keys(days).sort();
  const recent10 = datesAsc.slice(-10);
  const prevDates = datesAsc.filter((d) => d < dateIso);
  const prevDay = prevDates.length ? prevDates[prevDates.length - 1] : null;

  const allSyms = new Set<string>([...state.flagged, ...Object.keys(state.ratings)]);
  for (const d of recent10) {
    for (const s of days[d].flagged) allSyms.add(s);
  }

  const out: Record<string, StreakMeta> = {};
  for (const sym of allSyms) {
    let streak = 0;
    for (let i = datesAsc.length - 1; i >= 0; i--) {
      if (days[datesAsc[i]].flagged.includes(sym)) {
        streak++;
      } else {
        break;
      }
    }

    const days10 = recent10.filter((d) => days[d].flagged.includes(sym)).length;
    const inToday = days[dateIso].flagged.includes(sym);
    const inPrev = Boolean(prevDay && days[prevDay].flagged.includes(sym));
    const isNewToday = Boolean(inToday && !inPrev && prevDay !== null);

    const curG: Grade = days[dateIso].ratings[sym] || '';
    const prevG: Grade = prevDay ? days[prevDay].ratings[sym] || '' : '';
    const upgraded = Boolean(curG && prevG && (GRADE_RANK[curG] || 0) > (GRADE_RANK[prevG] || 0));

    out[sym] = {
      streak,
      days10,
      isNewToday,
      prevGrade: prevG,
      upgraded,
    };
  }
  return out;
}

export interface TrackerRow {
  sym: string;
  inToday: boolean;
  grade: Grade;
  streak: number;
  daysShown: number;
  isNewToday: boolean;
  upgraded: boolean;
  prevGrade: Grade;
  lastPx: number | null;
  perf1d: number | null;
  perf1w: number | null;
  perf1m: number | null;
  setupLabel: string;
  cells: Array<{ date: string; flagged: boolean; grade: Grade }>;
}

export interface TrackerPayload {
  today: string;
  dates: string[];
  rows: TrackerRow[];
  survivorsCount: number;
  newTodayCount: number;
  upgradedCount: number;
}

export function buildTrackerPayload(
  state: RoutineState,
  records: Record<string, SymbolRecord>,
  dateIso = todayIso(),
): TrackerPayload {
  const days: Record<string, HistoryDay> = {
    ...state.days,
    [dateIso]: {
      flagged: [...state.flagged],
      ratings: { ...state.ratings },
      updatedAt: `${dateIso} Live`,
    },
  };
  const dates = Object.keys(days).sort().slice(-10);
  const streaks = computeStreakMeta(state, dateIso);

  const syms = new Set<string>();
  for (const d of dates) {
    for (const s of days[d].flagged) syms.add(s);
  }

  const rows: TrackerRow[] = [];
  for (const sym of syms) {
    const sm = streaks[sym] || {
      streak: 0,
      days10: 0,
      isNewToday: false,
      prevGrade: '' as Grade,
      upgraded: false,
    };
    const cells = dates.map((d) => ({
      date: d,
      flagged: days[d].flagged.includes(sym),
      grade: (days[d].ratings[sym] || '') as Grade,
    }));
    const rec = records[sym];
    rows.push({
      sym,
      inToday: state.flagged.includes(sym),
      grade: (state.ratings[sym] || '') as Grade,
      streak: sm.streak,
      daysShown: cells.filter((c) => c.flagged).length,
      isNewToday: sm.isNewToday,
      upgraded: sm.upgraded,
      prevGrade: sm.prevGrade,
      lastPx: rec ? rec.lastPx : null,
      perf1d: rec ? rec.perf1d : null,
      perf1w: rec ? rec.perf1w : null,
      perf1m: rec ? rec.perf1m : null,
      setupLabel: rec ? rec.setupLabel : '',
      cells,
    });
  }

  rows.sort(
    (a, b) =>
      Number(b.inToday) - Number(a.inToday) ||
      b.streak - a.streak ||
      b.daysShown - a.daysShown ||
      a.sym.localeCompare(b.sym),
  );

  return {
    today: dateIso,
    dates,
    rows,
    survivorsCount: rows.filter((r) => r.inToday && r.streak >= 2).length,
    newTodayCount: rows.filter((r) => r.isNewToday).length,
    upgradedCount: rows.filter((r) => r.upgraded).length,
  };
}
