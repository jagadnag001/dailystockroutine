"""Core Data, Routine, Performance Movers, EP/25% Scanner, Streak Tracker, and Chart Engine
for the dedicated pure-white `Daily_Routine_light` web application.

Shares the exact OHLCV bar cache (`ibkr_ohlcv_store.pkl`), 82 ETF holdings CSVs (`zacks/`),
and persistent flags/ratings (`routine_state.json`, `watchlists/`) with `ibkr_chart_viewer`,
while maintaining its own lightweight daily streak log (`daily_routine_light/data/routine_history.json`)
and dedicated IBKR client_id=220 so it never collides with port 8501.
"""
from __future__ import annotations

import datetime
import json
import sys
import threading
import time
from collections import OrderedDict
from pathlib import Path
from typing import Dict, List, Optional, Tuple

import numpy as np
import pandas as pd
from rich.console import Console

APP_DIR = Path(__file__).resolve().parent
PROJECT_ROOT = APP_DIR.parent
IBKR_VIEWER_DIR = PROJECT_ROOT / "ibkr_chart_viewer"
if str(IBKR_VIEWER_DIR) not in sys.path:
    sys.path.insert(0, str(IBKR_VIEWER_DIR))

import breakout_tape as btape
import etf_drill_sync as esync
import holdings
import ibkr_client as ibc
import market_data as mdata
import routine_html_report as rhtml
import routine_store as store

LOCAL_DATA_DIR = APP_DIR / "data"
HISTORY_FILE = LOCAL_DATA_DIR / "routine_history.json"
DRL_CLIENT_ID = 220

_console = Console(quiet=True)


def _ensure_local_dirs() -> None:
    LOCAL_DATA_DIR.mkdir(parents=True, exist_ok=True)


# --- Daily Routine Streak & Persistence History (`routine_history.json`) ---

_HIST_LOCK = threading.RLock()


def load_history() -> Dict:
    _ensure_local_dirs()
    with _HIST_LOCK:
        if not HISTORY_FILE.exists():
            return {"days": {}}
        try:
            raw = json.loads(HISTORY_FILE.read_text(encoding="utf-8"))
            if isinstance(raw, dict) and isinstance(raw.get("days"), dict):
                return raw
        except Exception:
            pass
        return {"days": {}}


def save_history(hist: Dict) -> None:
    _ensure_local_dirs()
    with _HIST_LOCK:
        tmp = HISTORY_FILE.with_suffix(".tmp")
        tmp.write_text(json.dumps(hist, indent=2), encoding="utf-8")
        tmp.replace(HISTORY_FILE)


def record_today_snapshot(state: Dict) -> Dict:
    """Persist today's flagged tickers & ratings into `routine_history.json` (idempotent)."""
    today = store.today_iso()
    hist = load_history()
    days = hist.setdefault("days", {})
    days[today] = {
        "flagged": list(state.get("flagged") or []),
        "ratings": dict(state.get("ratings") or {}),
        "updated_at": datetime.datetime.now().strftime("%Y-%m-%d %H:%M"),
    }
    # Retain up to 45 most recent routine dates
    all_dates = sorted(days.keys())
    if len(all_dates) > 45:
        for old_d in all_dates[:-45]:
            days.pop(old_d, None)
    save_history(hist)
    return hist


def compute_streak_meta(state: Dict, hist: Optional[Dict] = None) -> Dict[str, Dict]:
    """Compute per-symbol routine persistence streaks & grade upgrades from `routine_history.json`."""
    h = hist if hist is not None else load_history()
    days: Dict[str, Dict] = dict(h.get("days") or {})
    today = store.today_iso()
    # Always overlay live state for today so streaks update instantaneously
    days[today] = {
        "flagged": list(state.get("flagged") or []),
        "ratings": dict(state.get("ratings") or {}),
    }
    dates_asc = sorted(days.keys())
    recent_10 = dates_asc[-10:]
    prev_dates = [d for d in dates_asc if d < today]
    prev_day = prev_dates[-1] if prev_dates else None

    grade_rank = {"A+": 6, "A": 5, "B": 4, "C": 3, "D": 2, "E": 1}
    all_syms = set(state.get("flagged") or []) | set((state.get("ratings") or {}).keys())
    for d in recent_10:
        all_syms.update(days[d].get("flagged") or [])

    out: Dict[str, Dict] = {}
    for sym in all_syms:
        # Consecutive days flagged ending today (or ending yesterday if not yet reviewed today)
        streak = 0
        for d in reversed(dates_asc):
            fl_set = set(days[d].get("flagged") or [])
            if sym in fl_set:
                streak += 1
            else:
                break
        days_10 = sum(1 for d in recent_10 if sym in set(days[d].get("flagged") or []))
        in_today = sym in set(days[today].get("flagged") or [])
        in_prev = bool(prev_day and sym in set(days[prev_day].get("flagged") or []))
        is_new_today = bool(in_today and not in_prev and prev_day is not None)

        cur_g = (days[today].get("ratings") or {}).get(sym, "")
        prev_g = (days[prev_day].get("ratings") or {}).get(sym, "") if prev_day else ""
        upgraded = bool(cur_g and prev_g and grade_rank.get(cur_g, 0) > grade_rank.get(prev_g, 0))

        out[sym] = {
            "streak": streak,
            "days_10": days_10,
            "is_new_today": is_new_today,
            "prev_grade": prev_g,
            "upgraded": upgraded,
        }
    return out


# --- Fast Daily Performance + EP (4% in 5D/10D) + 25% 1M Mover Analytics ---

_SECTOR_FULL_NAMES: Dict[str, str] = {
    "XLK": "Information Technology",
    "XLC": "Communication Services",
    "XLY": "Consumer Discretionary",
    "XLP": "Consumer Staples",
    "XLF": "Financials",
    "XLV": "Health Care",
    "XLI": "Industrials",
    "XLE": "Energy",
    "XLU": "Utilities",
    "XLB": "Materials",
    "XLRE": "Real Estate",
    "XBI": "Biotechnology",
    "XRT": "Retail",
    "SPY": "S&P 500 Benchmark ETF",
    "RSPC": "Equal-Wt Communication Services",
    "RSPD": "Equal-Wt Consumer Discretionary",
    "RSPF": "Equal-Wt Financials",
    "RSPG": "Equal-Wt Energy",
    "RSPH": "Equal-Wt Health Care",
    "RSPM": "Equal-Wt Materials",
    "RSPN": "Equal-Wt Industrials",
    "RSPR": "Equal-Wt Real Estate",
    "RSPS": "Equal-Wt Consumer Staples",
    "RSPT": "Equal-Wt Technology",
    "RSPU": "Equal-Wt Utilities",
    "SMH": "Semiconductors",
    "IGV": "Software & Tech",
    "CIBR": "Cybersecurity",
    "VGT": "Vanguard Info Tech",
    "FTEC": "Fidelity Info Tech",
    "SKYY": "Cloud Computing",
    "WCLD": "WisdomTree Cloud",
    "AIQ": "Artificial Intelligence & Tech",
    "BOTZ": "Robotics & AI",
    "ARTY": "Future AI & Tech",
    "BAI": "AI Innovation Active",
    "FFTY": "IBD Innovator 50",
    "ARKK": "ARK Innovation",
    "FDN": "Dow Jones Internet",
    "IBIT": "Bitcoin Spot ETF",
}

_SSGA_TF_BARS: Dict[str, Optional[int]] = {
    "1d": 1,
    "5d": 5,
    "1m": 21,
    "3m": 63,
    "6m": 126,
    "ytd": None,
    "1y": 252,
}


def _compute_daily_perf_and_ep(sym: str, df_daily: Optional[pd.DataFrame]) -> Dict:
    """Compute exact 1D / 5D / 1M / 3M / 6M / YTD / 1Y returns (with start_px, chg_px, start_date),
    +4%/-4% EP triggers within last 5D & 10D, and +25%/-25% 1-Month movers from cached Daily OHLCV."""
    empty = {
        "perf_1d": None,
        "perf_1w": None,
        "perf_1m": None,
        "perf_3m": None,
        "perf_6m": None,
        "perf_ytd": None,
        "perf_1y": None,
        "periods": {},
        "run_4w_from_low": None,
        "ep_up_5d": 0,
        "ep_up_5d_max": None,
        "ep_up_5d_ago": None,
        "ep_up_5d_date": "",
        "ep_up_5d_rvol": None,
        "ep_up_10d": 0,
        "ep_up_10d_max": None,
        "ep_up_10d_ago": None,
        "ep_up_10d_date": "",
        "ep_up_10d_rvol": None,
        "ep_dn_5d": 0,
        "ep_dn_5d_min": None,
        "ep_dn_5d_ago": None,
        "ep_dn_10d": 0,
        "ep_dn_10d_min": None,
        "ep_dn_10d_ago": None,
        "last_date": "",
        "last_date_disp": "",
    }
    if df_daily is None or df_daily.empty or "Close" not in df_daily.columns:
        return empty

    d = df_daily.dropna(subset=["Close"]).sort_index()
    d = d[~d.index.duplicated(keep="last")]
    n = len(d)
    if n < 2:
        return empty

    cl = pd.to_numeric(d["Close"], errors="coerce").to_numpy(dtype=np.float64)
    lo = pd.to_numeric(d["Low"], errors="coerce").to_numpy(dtype=np.float64) if "Low" in d.columns else cl
    vol = pd.to_numeric(d["Volume"], errors="coerce").fillna(0.0).to_numpy(dtype=np.float64) if "Volume" in d.columns else np.zeros(n)

    last_px = float(cl[-1]) if np.isfinite(cl[-1]) else None
    try:
        last_ts = pd.Timestamp(d.index[-1])
        last_dt = last_ts.strftime("%Y-%m-%d")
        last_dt_disp = last_ts.strftime("%b %d, %Y")
        cur_year = last_ts.year
    except Exception:
        last_dt = str(d.index[-1])[:10]
        last_dt_disp = last_dt
        cur_year = datetime.date.today().year

    def _period_from_idx(base_idx: int) -> Optional[Dict]:
        if last_px is None or base_idx < 0 or base_idx >= n - 1:
            return None
        sp = float(cl[base_idx])
        if not np.isfinite(sp) or sp <= 0:
            return None
        try:
            s_disp = pd.Timestamp(d.index[base_idx]).strftime("%b %d, %Y")
        except Exception:
            s_disp = str(d.index[base_idx])[:10]
        return {
            "start_px": round(sp, 2),
            "chg_px": round(last_px - sp, 2),
            "pct": round(((last_px / sp) - 1.0) * 100.0, 2),
            "start_date": s_disp,
        }

    periods: Dict[str, Dict] = {}
    for pk, bars_back in _SSGA_TF_BARS.items():
        if pk == "ytd":
            # Prefer last trading day of prior year; fallback to first available bar in current year
            base_i = -1
            try:
                yrs = pd.DatetimeIndex(d.index).year
                prior = np.where(yrs < cur_year)[0]
                if len(prior) > 0:
                    base_i = int(prior[-1])
                else:
                    same_y = np.where(yrs == cur_year)[0]
                    if len(same_y) > 0:
                        base_i = int(same_y[0])
            except Exception:
                base_i = 0
            p_obj = _period_from_idx(base_i)
        else:
            b_need = int(bars_back or 1)
            if n > b_need:
                base_i = n - 1 - b_need
            elif pk == "1y" and n >= 180:
                base_i = 0  # gracefully use earliest bar (~1Y window) when cache has 245-251 trading days
            else:
                base_i = -1
            p_obj = _period_from_idx(base_i)
        if p_obj is not None:
            periods[pk] = p_obj

    p1d = periods["1d"]["pct"] if "1d" in periods else None
    p1w = periods["5d"]["pct"] if "5d" in periods else None
    p1m = periods["1m"]["pct"] if "1m" in periods else None
    p3m = periods["3m"]["pct"] if "3m" in periods else None
    p6m = periods["6m"]["pct"] if "6m" in periods else None
    pytd = periods["ytd"]["pct"] if "ytd" in periods else None
    p1y = periods["1y"]["pct"] if "1y" in periods else None

    # 4-week (21 trading day) low-to-current surge (catches 25%+ power runs off a base low too)
    run_4w = None
    if n >= 10:
        win_lo = float(np.nanmin(lo[-min(21, n) :]))
        if np.isfinite(win_lo) and win_lo > 0 and np.isfinite(cl[-1]):
            run_4w = round(float((cl[-1] / win_lo - 1.0) * 100.0), 2)

    # Daily % change & 20-day avg volume ratio
    pct = np.full(n, np.nan, dtype=np.float64)
    pct[1:] = np.where(cl[:-1] > 0, (cl[1:] / cl[:-1] - 1.0) * 100.0, np.nan)
    vol20 = pd.Series(vol).rolling(20, min_periods=5).mean().shift(1).to_numpy(dtype=np.float64)

    def _scan_ep_window(win: int, up: bool, thresh: float = 4.0):
        start = max(1, n - win)
        hits = []
        for idx_i in range(start, n):
            v = pct[idx_i]
            if not np.isfinite(v):
                continue
            if (up and v >= thresh) or ((not up) and v <= -thresh):
                ago = (n - 1) - idx_i
                rv = round(float(vol[idx_i] / vol20[idx_i]), 2) if (np.isfinite(vol20[idx_i]) and vol20[idx_i] > 0) else None
                try:
                    dt_s = pd.Timestamp(d.index[idx_i]).strftime("%b %d")
                except Exception:
                    dt_s = str(d.index[idx_i])[:10]
                hits.append((float(v), int(ago), dt_s, rv))
        if not hits:
            return 0, None, None, "", None
        # Pick the strongest single-day EP inside the window (tie-break by most recent)
        best = max(hits, key=lambda x: (abs(x[0]), -x[1]))
        return len(hits), round(best[0], 2), best[1], best[2], best[3]

    u5_c, u5_m, u5_a, u5_dt, u5_rv = _scan_ep_window(5, up=True, thresh=4.0)
    u10_c, u10_m, u10_a, u10_dt, u10_rv = _scan_ep_window(10, up=True, thresh=4.0)
    d5_c, d5_m, d5_a, _, _ = _scan_ep_window(5, up=False, thresh=4.0)
    d10_c, d10_m, d10_a, _, _ = _scan_ep_window(10, up=False, thresh=4.0)

    return {
        "perf_1d": p1d,
        "perf_1w": p1w,
        "perf_1m": p1m,
        "perf_3m": p3m,
        "perf_6m": p6m,
        "perf_ytd": pytd,
        "perf_1y": p1y,
        "periods": periods,
        "run_4w_from_low": run_4w,
        "ep_up_5d": u5_c,
        "ep_up_5d_max": u5_m,
        "ep_up_5d_ago": u5_a,
        "ep_up_5d_date": u5_dt,
        "ep_up_5d_rvol": u5_rv,
        "ep_up_10d": u10_c,
        "ep_up_10d_max": u10_m,
        "ep_up_10d_ago": u10_a,
        "ep_up_10d_date": u10_dt,
        "ep_up_10d_rvol": u10_rv,
        "ep_dn_5d": d5_c,
        "ep_dn_5d_min": d5_m,
        "ep_dn_5d_ago": d5_a,
        "ep_dn_10d": d10_c,
        "ep_dn_10d_min": d10_m,
        "ep_dn_10d_ago": d10_a,
        "last_date": last_dt,
        "last_date_disp": last_dt_disp,
    }


# --- Core Cached Engine Singleton ---

class DailyRoutineEngine:
    """Thread-safe RAM-cached data, analytics, chart-JSON, and safe-sync engine."""

    def __init__(self) -> None:
        self._lock = threading.RLock()
        self._snap: Optional[Dict] = None
        self._snap_ts: float = 0.0
        self._chart_cache: OrderedDict[Tuple, Dict] = OrderedDict()
        self._chart_max = 1200
        self._mini_cache: OrderedDict[Tuple, Optional[Dict]] = OrderedDict()
        self._mini_max = 1800
        self._subhour_lock = threading.Lock()
        self._subhour_attempt: Dict[Tuple[str, str], float] = {}

        # Background rate-limit-safe sync state
        self._sync_lock = threading.Lock()
        self._sync_running = False
        self._last_sync_at: float = 0.0
        self._sync_status: Dict = {
            "running": False,
            "last_msg": "Ready (Local IBKR Cache)",
            "last_at": "",
            "last_mode": "",
        }

    def invalidate(self) -> None:
        with self._lock:
            self._snap = None
            self._snap_ts = 0.0
            self._chart_cache.clear()
            self._mini_cache.clear()
            btape._BENCH_TAPE_CACHE.clear()

    def _build_snapshot(self) -> Dict:
        t0 = time.perf_counter()
        state = store.load_state()
        steps_meta, routine_syms = rhtml.resolve_routine_steps()

        # Core 54 ETFs set (for Stocks vs ETFs scope filtering on Performance & EP pages)
        core_etf_set = set()
        for st in steps_meta[:4]:
            core_etf_set.update(st["symbols"])
        all_known_etfs = core_etf_set | set(esync.list_local_etf_catalog())

        # Scan union of routine symbols + all other locally cached 1h symbols (e.g. synced XLC/CIBR/AIQ holdings!)
        h_bars_map = ibc.get_cached_bars_map("1h")
        d_bars_map = ibc.get_cached_bars_map("Daily")
        all_cached_syms = list(dict.fromkeys(list(routine_syms) + sorted(h_bars_map.keys())))

        daily_metrics = (mdata.load_cache("Daily") or {}).get("symbols") or {}
        hourly_metrics = (mdata.load_cache("1h") or {}).get("symbols") or {}

        rows = btape.scan_universe_breakout_tape(
            syms=all_cached_syms,
            state=state,
            daily_syms=daily_metrics,
            hourly_syms=hourly_metrics,
            tf="4h",
            chan_len=20,
            n_bars=85,
            benchmark="SPY",
            parent_idx_override=None,
        )

        # Build compact JSON-ready symbol records + keep raw rows for fast chart callouts
        sym_records: Dict[str, Dict] = {}
        raw_by_sym: Dict[str, Dict] = {}

        for r in rows:
            su = r["sym"]
            raw_by_sym[su] = r
            cf = r.get("conf") or {}
            an = r["an"]
            pe = _compute_daily_perf_and_ep(su, d_bars_map.get(su))
            is_etf = su in all_known_etfs
            sym_records[su] = {
                "sym": su,
                "is_etf": is_etf,
                "last_px": round(float(an["last_px"]), 2),
                "bo_label": r["bo_label"],
                "setup_label": cf.get("label") or r["bo_label"],
                "rs_mode": str(cf.get("rs_mode") or ""),
                "is_lrs": bool(cf.get("is_lrs")),
                "is_trs": bool(cf.get("is_trs")),
                "is_lwk": bool(cf.get("is_lwk")),
                "is_long": bool(cf.get("is_long")),
                "is_short": bool(cf.get("is_short")),
                "valid_conf": bool(cf.get("valid")),
                "rs_lead": bool(r.get("rs_lead")),
                "rs_rank": r.get("rs_rank"),
                "bkt": int(r.get("bkt") or 0),
                "atr50": round(float(r["atr50"]), 2) if r.get("atr50") is not None else None,
                "tape_score": round(float(r.get("tape_score") or 0.0), 1),
                "struct_str": r.get("struct_str") or "—",
                "gap_label": r.get("gap_label") or "—",
                "parent_idx": cf.get("parent_idx") or btape.get_parent_index_etf(su),
                "mid_stop_1h": round(float(cf["mid_stop_1h"]), 2) if cf.get("mid_stop_1h") is not None else None,
                "mid_trail_4h": round(float(cf["mid_trail_4h"]), 2) if cf.get("mid_trail_4h") is not None else None,
                "entry_trigger": round(float(cf["entry_trigger"]), 2) if cf.get("entry_trigger") is not None else None,
                "risk_pct": round(float(cf["risk_mid_pct"]), 2) if cf.get("risk_mid_pct") is not None else None,
                "risk_tight": bool(cf.get("risk_tight")),
                "trail_hint": cf.get("trail_hint") or "",
                "callout_txt": r.get("callout_txt") or "",
                "sector_etf": mdata.get_parent_sector_etf(su),
                **pe,
            }

        # Index 4h snapshot
        idx_snap: Dict[str, Dict] = {}
        for ix in ("SPY", "QQQ", "DIA", "IWM"):
            bst = btape._get_bench_tape_state(ix, "4h")
            df4_ix, _ = btape.load_tape_bars(ix, "4h")
            last_ix = round(float(df4_ix["Close"].iloc[-1]), 2) if (df4_ix is not None and len(df4_ix)) else None
            ix_rec = sym_records.get(ix) or {}
            idx_snap[ix] = {
                "last": last_ix,
                "perf_1d": ix_rec.get("perf_1d"),
                "pos4": round(float(bst["last_pos"]), 1) if bst else None,
                "bo4": bool(bst["last_bo_rec"]) if bst else False,
                "bd4": bool(bst["last_bd_rec"]) if bst else False,
            }

        # Clean step definitions with only symbols that have bars (plus missing list)
        steps_out: List[Dict] = []
        for st in steps_meta:
            present = [s for s in st["symbols"] if s in sym_records]
            missing = [s for s in st["symbols"] if s not in sym_records]
            steps_out.append(
                {
                    "step_num": st["step_num"],
                    "id": st["id"],
                    "short_label": st["short_label"],
                    "label": st["label"],
                    "hint": st["hint"],
                    "kind": st["kind"],
                    "order_note": st["order_note"],
                    "raw_count": st["raw_count"],
                    "dups_removed": st["dups_removed"],
                    "dup_note": st["dup_note"],
                    "symbols": present,
                    "missing": missing,
                }
            )

        elapsed = round(time.perf_counter() - t0, 2)
        return {
            "built_at": datetime.datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
            "build_sec": elapsed,
            "steps": steps_out,
            "records": sym_records,
            "raw_by_sym": raw_by_sym,
            "idx_snap": idx_snap,
            "etf_catalog": esync.list_local_etf_catalog(),
            "etf_descs": esync.ETF_DESC_MAP,
            "core_etfs": sorted(core_etf_set),
        }

    def get_snapshot(self, force_reload: bool = False) -> Dict:
        with self._lock:
            if force_reload or self._snap is None:
                self._snap = self._build_snapshot()
                self._snap_ts = time.time()
            return self._snap

    # --- On-Demand Cached Light Tape Plotly Chart JSON (All 7 Timeframes + EP4/EP9/HVE) ---

    @staticmethod
    def _norm_tf_key(tf: str) -> str:
        low = str(tf or "4h").strip().lower()
        mp = {
            "1w": "Weekly", "w": "Weekly", "wk": "Weekly", "1wk": "Weekly", "weekly": "Weekly",
            "1d": "Daily",  "d": "Daily",  "daily": "Daily",
            "4h": "4h",     "4hr": "4h",   "240m": "4h",
            "1h": "1h",     "1hr": "1h",   "60m": "1h",
            "30m": "30min", "30min": "30min",
            "15m": "15min", "15min": "15min",
            "5m": "5min",   "5min": "5min",
        }
        return mp.get(low, "4h")

    def prefetch_subhour_bars_safe(self, syms: List[str], tf: str, max_batch: int = 10) -> int:
        """Rate-limit-safe lazy batch fetch for missing 30min / 15min / 5min bars via yfinance.
        Uses 10-minute per-(sym, tf) cooldown and persists into `ibkr_ohlcv_store.pkl` so repeat views are 0ms.
        """
        tf_norm = self._norm_tf_key(tf)
        if tf_norm not in ("30min", "15min", "5min"):
            return 0
        now = time.time()
        need: List[str] = []
        with self._subhour_lock:
            for raw_s in syms:
                su = str(raw_s or "").strip().upper()
                if not su or su in need:
                    continue
                if btape.load_tape_bars(su, tf_norm)[0] is not None:
                    continue
                last_try = self._subhour_attempt.get((su, tf_norm), 0.0)
                if (now - last_try) < 600.0:
                    continue
                self._subhour_attempt[(su, tf_norm)] = now
                need.append(su)
                if len(need) >= max(1, min(12, int(max_batch))):
                    break
        if not need:
            return 0

        try:
            import yfinance as yf
        except Exception:
            return 0

        iv_map = {"30min": ("1mo", "30m"), "15min": ("1mo", "15m"), "5min": ("5d", "5m")}
        yf_per, yf_iv = iv_map[tf_norm]
        fetched: Dict[str, pd.DataFrame] = {}
        try:
            dl = yf.download(
                tickers=need if len(need) > 1 else need[0],
                period=yf_per,
                interval=yf_iv,
                group_by="ticker",
                auto_adjust=False,
                progress=False,
                threads=False,
            )
            if dl is None or dl.empty:
                return 0
            if isinstance(dl.columns, pd.MultiIndex):
                lv0 = set(dl.columns.get_level_values(0))
                for s in need:
                    if s in lv0:
                        sub = dl[s].dropna(subset=["Close"]).copy()
                        if len(sub) >= 12:
                            fetched[s] = sub
                    elif len(need) == 1:
                        # Single-ticker MultiIndex fallback (Price, Ticker)
                        try:
                            sub = dl.xs(s, axis=1, level=1).dropna(subset=["Close"]).copy()
                            if len(sub) >= 12:
                                fetched[s] = sub
                        except Exception:
                            pass
            elif len(need) == 1:
                sub = dl.dropna(subset=["Close"]).copy()
                if len(sub) >= 12:
                    fetched[need[0]] = sub
        except Exception:
            return 0

        if fetched:
            ibc.merge_bars_into_store(tf_norm, fetched, persist=True)
            with self._lock:
                # Clear cached None entries for newly fetched symbols across sub-hour mini/full caches
                for k_c in list(self._mini_cache.keys()):
                    if k_c[0] in fetched and k_c[1] in ("30m", "15m", "5m"):
                        self._mini_cache.pop(k_c, None)
        return len(fetched)

    def get_chart_spec(
        self,
        sym: str,
        tf: str = "4h",
        height: int = 460,
        palette: str = "Navy",
        show_vol: bool = True,
        show_hilo: bool = True,
        show_rs: bool = True,
        theme: str = "light",
        up_color: Optional[str] = None,
        dn_color: Optional[str] = None,
        match_vol: bool = True,
        show_ep_hve: bool = True,
    ) -> Optional[Dict]:
        su = str(sym or "").strip().upper()
        tf_norm = self._norm_tf_key(tf)
        pal = palette if palette in btape.CANDLE_PALETTES else "Navy"
        th_key = str(theme or "light").strip().lower()
        if th_key not in btape.TAPE_THEMES:
            th_key = "light"
        eff_h = max(300, min(800, int(height)))
        up_hex = btape._clean_hex_color(up_color) if th_key in ("tv_dark", "tv_hollow") else None
        dn_hex = btape._clean_hex_color(dn_color) if th_key in ("tv_dark", "tv_hollow") else None
        mv_flag = bool(match_vol) if th_key in ("tv_dark", "tv_hollow") else False
        ep_flag = bool(show_ep_hve)

        key = (su, tf_norm, eff_h, pal, bool(show_vol), bool(show_hilo), bool(show_rs), th_key, up_hex, dn_hex, mv_flag, ep_flag)
        with self._lock:
            hit = self._chart_cache.get(key)
            if hit is not None:
                self._chart_cache.move_to_end(key)
                return hit

        snap = self.get_snapshot()
        raw = snap["raw_by_sym"].get(su)

        if tf_norm == "4h" and raw is not None:
            fig = btape.build_light_tape_figure(
                sym=su,
                df=raw["df"],
                tf_label="4h",
                chan_len=20,
                candle_style=pal,
                height=eff_h,
                n_bars=85,
                show_gaps=True,
                show_structure=True,
                show_callout=True,
                callout_text=raw.get("callout_txt") or "",
                analysis=raw.get("an"),
                compact_right=False,
                show_volume=show_vol,
                show_hilo=show_hilo,
                show_rs_markers=show_rs,
                theme=th_key,
                up_color=up_hex,
                dn_color=dn_hex,
                match_vol=mv_flag,
                show_ep_hve=ep_flag,
            )
        else:
            df, _ = btape.load_tape_bars(su, tf_norm)
            if df is None or len(df) < 12:
                return None
            ch_len = btape.default_chan_len(tf_norm)
            nb_map = {"Weekly": 75, "Daily": 85, "4h": 85, "1h": 80, "30min": 90, "15min": 95, "5min": 100}
            nb = nb_map.get(tf_norm, 85)
            fig = btape.build_light_tape_figure(
                sym=su,
                df=df,
                tf_label=tf_norm,
                chan_len=ch_len,
                candle_style=pal,
                height=eff_h,
                n_bars=nb,
                show_gaps=True,
                show_structure=True,
                show_callout=False,
                compact_right=False,
                show_volume=show_vol,
                show_hilo=show_hilo,
                show_rs_markers=(show_rs and tf_norm in ("4h", "1h")),
                theme=th_key,
                up_color=up_hex,
                dn_color=dn_hex,
                match_vol=mv_flag,
                show_ep_hve=ep_flag,
            )

        spec = json.loads(fig.to_json())
        with self._lock:
            self._chart_cache[key] = spec
            while len(self._chart_cache) > self._chart_max:
                self._chart_cache.popitem(last=False)
        return spec

    # --- Sector / Theme Drill-Down & Auto-Leaders ---

    def build_etf_drill_payload(
        self,
        etfs: List[str],
        leader_reasons: Optional[Dict[str, str]] = None,
        sort_alpha: bool = False,
    ) -> Dict:
        snap = self.get_snapshot()
        recs = snap["records"]
        steps_meta, all_syms = rhtml.resolve_etf_drill_steps(
            etf_list=etfs,
            leader_reasons=leader_reasons,
            sort_alpha=sort_alpha,
        )
        steps_out: List[Dict] = []
        alpha_map: Dict[str, Dict] = {}
        all_missing: List[str] = []

        for st in steps_meta:
            p_etf = str(st.get("parent_etf") or "").strip().upper()
            p_rec = recs.get(p_etf) or {}
            p_1w = p_rec.get("perf_1w")
            p_1m = p_rec.get("perf_1m")

            present = []
            missing = []
            for sym in st["symbols"]:
                r = recs.get(sym)
                if r is None:
                    missing.append(sym)
                    all_missing.append(sym)
                    continue
                if p_etf and sym != p_etf:
                    a1w = round(float(r["perf_1w"]) - float(p_1w), 1) if (r.get("perf_1w") is not None and p_1w is not None) else None
                    a1m = round(float(r["perf_1m"]) - float(p_1m), 1) if (r.get("perf_1m") is not None and p_1m is not None) else None
                    alpha_map[f"{st['id']}::{sym}"] = {"etf": p_etf, "a1w": a1w, "a1m": a1m}
                present.append(sym)

            if st.get("default_sort") == "leaders":
                def _lkey(s: str):
                    rr = recs[s]
                    am = alpha_map.get(f"{st['id']}::{s}") or {}
                    a1w = am.get("a1w")
                    a1m = am.get("a1m")
                    ac = (float(a1w) * 0.6 if a1w is not None else 0.0) + (float(a1m) * 0.4 if a1m is not None else 0.0)
                    pri = 0 if rr["is_lrs"] else (1 if rr["is_trs"] else (2 if rr["is_long"] else (3 if rr["rs_lead"] else 4)))
                    return (pri, -round(ac, 2), -rr["tape_score"], -rr["bkt"], -(rr.get("rs_rank") or 0), s)
                present.sort(key=_lkey)

            steps_out.append(
                {
                    "step_num": st["step_num"],
                    "id": st["id"],
                    "short_label": st["short_label"],
                    "label": st["label"],
                    "hint": st["hint"],
                    "kind": st["kind"],
                    "parent_etf": p_etf,
                    "order_note": st["order_note"],
                    "raw_count": st["raw_count"],
                    "dups_removed": st["dups_removed"],
                    "dup_note": st["dup_note"],
                    "symbols": present,
                    "missing": missing,
                }
            )

        return {
            "etfs": [holdings.clean_etf(e) for e in etfs if holdings.clean_etf(e)],
            "steps": steps_out,
            "alpha_map": alpha_map,
            "missing_symbols": list(dict.fromkeys(all_missing)),
            "missing_count": len(set(all_missing)),
        }

    def build_auto_leaders_payload(self, top_n: int = 4) -> Dict:
        state = store.load_state()
        leaders = esync.detect_leading_sector_etfs(state=state, top_n=max(1, min(8, int(top_n))))
        etfs = [ld["etf"] for ld in leaders]
        reasons = {ld["etf"]: ld["reasons"] for ld in leaders}
        drill = self.build_etf_drill_payload(etfs=etfs, leader_reasons=reasons, sort_alpha=False)
        return {"leaders": leaders, **drill}

    # --- SSGA-Style Sector Tracker (Overview Table + Holdings List / Treemap Heatmap + Hover Mini-Charts + Light Charts) ---

    @staticmethod
    def _build_mini_ohlc_payload(sym: str, mini_tf: str = "4h", n_bars: int = 160) -> Optional[Dict]:
        """Build ultra-compact OHLC + Donchian + Volume + EP4/EP9 + HVE payload across ALL 7 timeframes
        for instant 0ms client-side Days-range zooming on CandleGlance & Heatmap hover charts."""
        tf_key = DailyRoutineEngine._norm_tf_key(mini_tf)
        ch_len = btape.default_chan_len(tf_key)
        df, _ = btape.load_tape_bars(sym, tf_key)
        if df is None or len(df) < 10:
            return None
        d = df.dropna(subset=["Open", "High", "Low", "Close"]).sort_index()
        d = d[~d.index.duplicated(keep="last")]
        hi_s = pd.to_numeric(d["High"], errors="coerce")
        lo_s = pd.to_numeric(d["Low"], errors="coerce")
        cl_s = pd.to_numeric(d["Close"], errors="coerce")
        vol_full = pd.to_numeric(d["Volume"], errors="coerce").fillna(0.0) if "Volume" in d.columns else pd.Series(0.0, index=d.index)
        vol50_full = vol_full.rolling(50, min_periods=10).mean()
        pct_full = cl_s.pct_change() * 100.0
        hist_max_vol = float(vol_full.max()) if len(vol_full) else 0.0

        ch_hi = hi_s.rolling(ch_len, min_periods=5).max().shift(1)
        ch_lo = lo_s.rolling(ch_len, min_periods=5).min().shift(1)
        ch_mid = (ch_hi + ch_lo) / 2.0

        cap_map = {"Weekly": 120, "Daily": 260, "4h": 160, "1h": 220, "30min": 220, "15min": 260, "5min": 320}
        max_cap = cap_map.get(tf_key, 180)
        tail_d = d.tail(max(12, min(max_cap, int(n_bars))))
        tail_hi = ch_hi.reindex(tail_d.index)
        tail_lo = ch_lo.reindex(tail_d.index)
        tail_mid = ch_mid.reindex(tail_d.index)
        tail_pct = pct_full.reindex(tail_d.index)
        tail_v50 = vol50_full.reindex(tail_d.index)
        has_vol = "Volume" in tail_d.columns

        ep4_pct, ep9_pct, ep9_vol, ep4_min_rvol = btape._EP_TF_RULES.get(tf_key, btape._EP_TF_RULES["Daily"])
        is_subhour = tf_key in ("30min", "15min", "5min")
        tf_disp_map = {"Weekly": "1W", "Daily": "1D", "4h": "4H", "1h": "1H", "30min": "30m", "15min": "15m", "5min": "5m"}

        bars = []
        dates: List[str] = []
        ep_arr: List[int] = []
        for i in range(len(tail_d)):
            r = tail_d.iloc[i]
            o, h, l, c = float(r["Open"]), float(r["High"]), float(r["Low"]), float(r["Close"])
            if not (np.isfinite(o) and np.isfinite(h) and np.isfinite(l) and np.isfinite(c)):
                continue
            uh = round(float(tail_hi.iloc[i]), 2) if np.isfinite(tail_hi.iloc[i]) else None
            ul = round(float(tail_lo.iloc[i]), 2) if np.isfinite(tail_lo.iloc[i]) else None
            um = round(float(tail_mid.iloc[i]), 2) if np.isfinite(tail_mid.iloc[i]) else None
            v_raw = float(r["Volume"]) if (has_vol and np.isfinite(float(r["Volume"]))) else 0.0
            bars.append([round(o, 2), round(h, 2), round(l, 2), round(c, 2), uh, ul, um, int(max(0.0, v_raw))])

            # Compact per-bar EP code: +9, +4, -4, -9, or 0
            p_v = float(tail_pct.iloc[i]) if np.isfinite(tail_pct.iloc[i]) else 0.0
            v50_v = float(tail_v50.iloc[i]) if np.isfinite(tail_v50.iloc[i]) else 0.0
            rvol_v = (v_raw / v50_v) if v50_v > 0 else 0.0
            abs_p = abs(p_v)
            ep_code = 0
            if abs_p >= ep4_pct:
                is_ep9 = (abs_p >= ep9_pct) or (abs_p >= ep4_pct and v_raw >= ep9_vol)
                if is_ep9:
                    ep_code = 9 if p_v >= 0 else -9
                elif ep4_min_rvol <= 0 or v50_v <= 0 or rvol_v >= ep4_min_rvol:
                    ep_code = 4 if p_v >= 0 else -4
            ep_arr.append(ep_code)

            try:
                ts_v = pd.Timestamp(tail_d.index[i])
                if is_subhour:
                    dates.append(ts_v.strftime("%d%b %H:%M"))
                elif tf_key == "Weekly":
                    dates.append(ts_v.strftime("%b'%y"))
                else:
                    dates.append(ts_v.strftime("%d%b"))
            except Exception:
                dates.append(str(tail_d.index[i])[:10])
        if len(bars) < 6:
            return None
        return {
            "tf": tf_disp_map.get(tf_key, tf_key),
            "chan": ch_len,
            "bars": bars,
            "dates": dates,
            "ep": ep_arr,
            "hist_max_vol": int(max(0.0, hist_max_vol)),
            "last_dt": dates[-1] if dates else "",
        }

    def get_mini_chart_cached(self, sym: str, tf: str = "4h", n_bars: int = 260) -> Optional[Dict]:
        su = str(sym or "").strip().upper()
        tf_norm = self._norm_tf_key(tf)
        short_map = {"Weekly": "1w", "Daily": "1d", "4h": "4h", "1h": "1h", "30min": "30m", "15min": "15m", "5min": "5m"}
        tf_n = short_map.get(tf_norm, "4h")
        cap_map = {"1w": 120, "1d": 260, "4h": 160, "1h": 220, "30m": 220, "15m": 260, "5m": 320}
        nb = cap_map.get(tf_n, 180)
        key = (su, tf_n, nb)
        with self._lock:
            if key in self._mini_cache:
                self._mini_cache.move_to_end(key)
                return self._mini_cache[key]
        obj = self._build_mini_ohlc_payload(su, mini_tf=tf_norm, n_bars=nb)
        with self._lock:
            self._mini_cache[key] = obj
            while len(self._mini_cache) > self._mini_max:
                self._mini_cache.popitem(last=False)
        return obj

    def build_mini_charts_batch(self, syms: List[str], tf: str = "4h", n_bars: int = 260) -> Dict:
        tf_norm = self._norm_tf_key(tf)
        clean_syms = list(dict.fromkeys(str(s or "").strip().upper() for s in syms[:180] if str(s or "").strip()))
        if tf_norm in ("30min", "15min", "5min"):
            self.prefetch_subhour_bars_safe(clean_syms, tf_norm, max_batch=10)
        out: Dict[str, Optional[Dict]] = {}
        for su in clean_syms:
            out[su] = self.get_mini_chart_cached(su, tf=tf_norm, n_bars=n_bars)
        return {"tf": tf, "n_bars": n_bars, "charts": out}

    def build_etf_basket_info(self, etf: str) -> Dict:
        snap = self.get_snapshot()
        recs = snap["records"]
        su = holdings.clean_etf(etf)
        hinfo = esync.get_etf_holdings_smart(su, allow_live_fetch=False)
        raw_syms = list(dict.fromkeys(str(s).strip().upper() for s in (hinfo.get("symbols") or []) if str(s).strip()))
        present = [s for s in raw_syms if s in recs]
        missing = [s for s in raw_syms if s not in recs]
        return {
            "etf": su,
            "name": _SECTOR_FULL_NAMES.get(su, esync.ETF_DESC_MAP.get(su, su)),
            "symbols": present,
            "missing": missing,
            "total": len(raw_syms),
            "note": hinfo.get("note") or "",
        }

    def build_sector_tracker_overview(self, group: str = "spdr", tf: str = "5d") -> Dict:
        """SSGA-style ranked Sector / Theme ETF table for 1d | 5d | 1m | 3m | 6m | ytd | 1y."""
        snap = self.get_snapshot()
        recs = snap["records"]
        tf_k = (tf or "5d").strip().lower()
        if tf_k not in _SSGA_TF_BARS:
            tf_k = "5d"

        grp_low = (group or "spdr").strip().lower()
        step_map = {s["id"]: s["symbols"] for s in store.DAILY_STEPS if s.get("kind") == "group"}
        if grp_low == "rsp":
            etf_syms = list(step_map.get("step_rsp") or [])
        elif grp_low == "tech":
            etf_syms = list(step_map.get("step_tech") or [])
        elif grp_low == "all":
            etf_syms = list(dict.fromkeys(
                list(step_map.get("step_spdr") or [])
                + list(step_map.get("step_rsp") or [])
                + list(step_map.get("step_tech") or [])
            ))
        else:
            grp_low = "spdr"
            etf_syms = list(step_map.get("step_spdr") or [])

        def _row_for(su: str) -> Optional[Dict]:
            r = recs.get(su)
            if not r:
                return None
            p_obj = (r.get("periods") or {}).get(tf_k) or {}
            hinfo = esync.get_etf_holdings_smart(su, allow_live_fetch=False)
            h_syms = hinfo.get("symbols") or []
            cached_c = sum(1 for s in h_syms if s in recs)
            return {
                "sym": su,
                "name": _SECTOR_FULL_NAMES.get(su, esync.ETF_DESC_MAP.get(su, su)),
                "last_px": r["last_px"],
                "last_date": r.get("last_date_disp") or r.get("last_date") or "",
                "start_px": p_obj.get("start_px"),
                "start_date": p_obj.get("start_date") or "",
                "chg_px": p_obj.get("chg_px"),
                "chg_pct": p_obj.get("pct"),
                "holdings_count": len(h_syms),
                "cached_count": cached_c,
                "missing_count": max(0, len(h_syms) - cached_c),
                "bkt": r["bkt"],
                "rs_rank": r.get("rs_rank"),
                "setup_label": r.get("setup_label") or "",
                "is_lrs": r["is_lrs"],
                "is_trs": r["is_trs"],
            }

        rows = [x for x in (_row_for(s) for s in etf_syms) if x is not None]
        rows.sort(key=lambda x: (-(float(x["chg_pct"]) if x["chg_pct"] is not None else -999.0), x["sym"]))
        bench = _row_for("SPY")
        max_abs = max([abs(float(r["chg_pct"])) for r in rows if r["chg_pct"] is not None] + [abs(float(bench["chg_pct"])) if (bench and bench["chg_pct"] is not None) else 1.0, 1.0])

        return {
            "group": grp_low,
            "tf": tf_k,
            "rows": rows,
            "benchmark": bench,
            "max_abs_pct": round(max_abs, 2),
        }

    def build_sector_tracker_holdings(
        self,
        etf: str = "XLE",
        tf: str = "5d",
        mini_tf: str = "4h",
    ) -> Dict:
        """SSGA-style Holdings & Performance drill-down for ANY SPDR / RSP / Tech&AI ETF,
        including compact mini-OHLC arrays for instant 0ms Heatmap hover charts."""
        snap = self.get_snapshot()
        recs = snap["records"]
        su = holdings.clean_etf(etf) or "XLE"
        tf_k = (tf or "5d").strip().lower()
        if tf_k not in _SSGA_TF_BARS:
            tf_k = "5d"

        etf_rec = recs.get(su) or {}
        etf_p = (etf_rec.get("periods") or {}).get(tf_k) or {}
        spy_rec = recs.get("SPY") or {}
        spy_p = (spy_rec.get("periods") or {}).get(tf_k) or {}
        etf_pct = etf_p.get("pct")
        spy_pct = spy_p.get("pct")
        vs_spy = round(float(etf_pct) - float(spy_pct), 2) if (etf_pct is not None and spy_pct is not None) else None

        hinfo = esync.get_etf_holdings_smart(su, allow_live_fetch=False)
        raw_syms = list(dict.fromkeys(str(s).strip().upper() for s in (hinfo.get("symbols") or []) if str(s).strip()))

        h_rows: List[Dict] = []
        missing_syms: List[str] = []
        mini_charts: Dict[str, Dict] = {}

        # Position rank in Zacks CSV acts as natural top-heavy weight proxy for treemap sizing!
        n_raw = max(1, len(raw_syms))
        for raw_idx, sym in enumerate(raw_syms):
            r = recs.get(sym)
            if r is None:
                missing_syms.append(sym)
                continue
            p_obj = (r.get("periods") or {}).get(tf_k) or {}
            c_pct = p_obj.get("pct")
            alpha = round(float(c_pct) - float(etf_pct), 2) if (c_pct is not None and etf_pct is not None) else None
            # Smooth decaying weight proxy (top holdings in CSV get larger tiles like SSGA treemap!)
            tile_weight = round(1.0 + 3.2 * ((1.0 - (raw_idx / n_raw)) ** 1.8), 2)
            h_rows.append(
                {
                    "sym": sym,
                    "last_px": r["last_px"],
                    "last_date": r.get("last_date_disp") or r.get("last_date") or "",
                    "start_px": p_obj.get("start_px"),
                    "start_date": p_obj.get("start_date") or "",
                    "chg_px": p_obj.get("chg_px"),
                    "chg_pct": c_pct,
                    "alpha_vs_etf": alpha,
                    "tile_weight": tile_weight,
                    "setup_label": r.get("setup_label") or "",
                    "is_lrs": r["is_lrs"],
                    "is_trs": r["is_trs"],
                    "is_lwk": r["is_lwk"],
                    "rs_lead": r["rs_lead"],
                    "mid_stop_1h": r.get("mid_stop_1h"),
                    "risk_pct": r.get("risk_pct"),
                    "bkt": r["bkt"],
                    "rs_rank": r.get("rs_rank"),
                    "perf_1d": r.get("perf_1d"),
                    "perf_1w": r.get("perf_1w"),
                    "perf_1m": r.get("perf_1m"),
                    "perf_3m": r.get("perf_3m"),
                    "perf_ytd": r.get("perf_ytd"),
                }
            )
            mc = self.get_mini_chart_cached(sym, tf=mini_tf, n_bars=260)
            if mc is not None:
                mini_charts[sym] = mc

        h_rows.sort(key=lambda x: (-(float(x["chg_pct"]) if x["chg_pct"] is not None else -999.0), x["sym"]))
        max_abs = max([abs(float(x["chg_pct"])) for x in h_rows if x["chg_pct"] is not None] + [1.0])

        return {
            "etf": su,
            "name": _SECTOR_FULL_NAMES.get(su, esync.ETF_DESC_MAP.get(su, su)),
            "twin_note": hinfo.get("note") or "",
            "tf": tf_k,
            "mini_tf": mini_tf,
            "last_px": etf_rec.get("last_px"),
            "last_date": etf_rec.get("last_date_disp") or etf_rec.get("last_date") or "",
            "perf_1d": etf_rec.get("perf_1d"),
            "day_chg_px": ((etf_rec.get("periods") or {}).get("1d") or {}).get("chg_px"),
            "period_pct": etf_pct,
            "period_chg_px": etf_p.get("chg_px"),
            "period_start_px": etf_p.get("start_px"),
            "period_start_date": etf_p.get("start_date") or "",
            "vs_spy": vs_spy,
            "holdings_total": len(raw_syms),
            "cached_count": len(h_rows),
            "missing_symbols": missing_syms,
            "max_abs_pct": round(max_abs, 2),
            "holdings": h_rows,
            "mini_charts": mini_charts,
        }

    # --- Page 2: Performance Movers (Top 20 & Bottom 20 across 1D / 1W / 1M / 3M) ---

    def build_performance_payload(
        self,
        tf: str = "1d",
        scope: str = "stocks",
        limit: int = 20,
    ) -> Dict:
        snap = self.get_snapshot()
        recs = snap["records"]
        tf_low = (tf or "1d").strip().lower()
        key_map = {"1d": "perf_1d", "daily": "perf_1d", "1w": "perf_1w", "1m": "perf_1m", "3m": "perf_3m"}
        p_key = key_map.get(tf_low, "perf_1d")
        sc_low = (scope or "stocks").strip().lower()
        n_lim = max(5, min(50, int(limit)))

        pool = []
        for su, r in recs.items():
            val = r.get(p_key)
            if val is None:
                continue
            if sc_low == "stocks" and r["is_etf"]:
                continue
            if sc_low == "etfs" and not r["is_etf"]:
                continue
            pool.append((float(val), su))

        top_list = [s for _, s in sorted(pool, key=lambda x: (-x[0], x[1]))[:n_lim]]
        bot_list = [s for _, s in sorted(pool, key=lambda x: (x[0], x[1]))[:n_lim]]

        return {
            "tf": tf_low,
            "perf_key": p_key,
            "scope": sc_low,
            "pool_size": len(pool),
            "top": top_list,
            "bottom": bot_list,
        }

    # --- Page 3: EP (+4% in 5D/10D) & +25% 1M Power Movers ---

    def build_ep_movers_payload(
        self,
        scope: str = "stocks",
        min_ep: float = 4.0,
        min_m1: float = 25.0,
    ) -> Dict:
        snap = self.get_snapshot()
        recs = snap["records"]
        sc_low = (scope or "stocks").strip().lower()
        ep_thr = max(1.0, float(min_ep))
        m1_thr = max(5.0, float(min_m1))

        ep5_up, ep10_up, m25_up, bear_ep = [], [], [], []
        for su, r in recs.items():
            if sc_low == "stocks" and r["is_etf"]:
                continue
            if sc_low == "etfs" and not r["is_etf"]:
                continue

            if r.get("ep_up_5d_max") is not None and float(r["ep_up_5d_max"]) >= ep_thr:
                ep5_up.append((float(r["ep_up_5d_max"]), -(r.get("ep_up_5d_ago") or 9), r["bkt"], su))
            if r.get("ep_up_10d_max") is not None and float(r["ep_up_10d_max"]) >= ep_thr:
                ep10_up.append((int(r.get("ep_up_10d") or 0), float(r["ep_up_10d_max"]), -(r.get("ep_up_10d_ago") or 9), su))

            p1m = r.get("perf_1m")
            r4w = r.get("run_4w_from_low")
            if (p1m is not None and float(p1m) >= m1_thr) or (r4w is not None and float(r4w) >= m1_thr):
                # Primary rank by net 1M %, flagging strict >=25% net vs 4W low-to-now surge
                sort_v = float(p1m) if p1m is not None else float(r4w or 0.0)
                strict_net = bool(p1m is not None and float(p1m) >= m1_thr)
                m25_up.append((1 if strict_net else 0, sort_v, float(r4w or 0.0), su))

            is_bear_ep = (r.get("ep_dn_10d_min") is not None and float(r["ep_dn_10d_min"]) <= -ep_thr)
            is_bear_25 = (p1m is not None and float(p1m) <= -m1_thr)
            if is_bear_ep or is_bear_25:
                sev = min(float(r["ep_dn_10d_min"]) if r.get("ep_dn_10d_min") is not None else 0.0, float(p1m) / 3.0 if p1m is not None else 0.0)
                bear_ep.append((sev, su))

        ep5_syms = [x[-1] for x in sorted(ep5_up, key=lambda x: (-x[0], -x[1], -x[2], x[3]))]
        ep10_syms = [x[-1] for x in sorted(ep10_up, key=lambda x: (-x[0], -x[1], -x[2], x[3]))]
        m25_syms = [x[-1] for x in sorted(m25_up, key=lambda x: (-x[0], -x[1], -x[2], x[3]))]
        bear_syms = [x[-1] for x in sorted(bear_ep, key=lambda x: (x[0], x[1]))]

        return {
            "scope": sc_low,
            "min_ep": ep_thr,
            "min_m1": m1_thr,
            "ep5": ep5_syms,
            "ep10": ep10_syms,
            "m25": m25_syms,
            "bear": bear_syms,
        }

    # --- Page 4: Routine Tracker Matrix ---

    def build_tracker_payload(self, lookback_days: int = 10) -> Dict:
        state = store.load_state()
        hist = load_history()
        days = dict(hist.get("days") or {})
        today = store.today_iso()
        days[today] = {
            "flagged": list(state.get("flagged") or []),
            "ratings": dict(state.get("ratings") or {}),
            "updated_at": datetime.datetime.now().strftime("%Y-%m-%d %H:%M"),
        }
        dates = sorted(days.keys())[-max(3, min(20, int(lookback_days))):]
        streaks = compute_streak_meta(state, hist)
        snap = self.get_snapshot()
        recs = snap["records"]

        all_syms = set()
        for d in dates:
            all_syms.update(days[d].get("flagged") or [])

        rows = []
        for sym in all_syms:
            st_m = streaks.get(sym) or {"streak": 0, "days_10": 0, "is_new_today": False, "prev_grade": "", "upgraded": False}
            cells = []
            for d in dates:
                fl = sym in set(days[d].get("flagged") or [])
                gr = (days[d].get("ratings") or {}).get(sym, "")
                cells.append({"date": d, "flagged": fl, "grade": gr})
            r = recs.get(sym) or {}
            rows.append(
                {
                    "sym": sym,
                    "in_today": sym in set(state.get("flagged") or []),
                    "grade": (state.get("ratings") or {}).get(sym, ""),
                    "streak": st_m["streak"],
                    "days_shown": sum(1 for c in cells if c["flagged"]),
                    "is_new_today": st_m["is_new_today"],
                    "upgraded": st_m["upgraded"],
                    "prev_grade": st_m["prev_grade"],
                    "last_px": r.get("last_px"),
                    "perf_1d": r.get("perf_1d"),
                    "perf_1w": r.get("perf_1w"),
                    "perf_1m": r.get("perf_1m"),
                    "setup_label": r.get("setup_label") or "",
                    "bkt": r.get("bkt"),
                    "cells": cells,
                }
            )

        rows.sort(key=lambda x: (-int(x["in_today"]), -x["streak"], -x["days_shown"], x["sym"]))
        return {
            "today": today,
            "dates": dates,
            "rows": rows,
            "survivors_count": sum(1 for r in rows if r["in_today"] and r["streak"] >= 2),
            "new_today_count": sum(1 for r in rows if r["is_new_today"]),
            "upgraded_count": sum(1 for r in rows if r["upgraded"]),
        }

    # --- Rate-Limit-Safe Background Sync / Auto-Refresh ---

    def get_sync_status(self) -> Dict:
        with self._sync_lock:
            return dict(self._sync_status)

    def start_background_sync(
        self,
        mode: str = "missing",
        syms: Optional[List[str]] = None,
        max_sync: int = 45,
        source: str = "auto",
    ) -> Tuple[bool, str]:
        """Kick off a rate-limit-safe background sync without blocking the UI.
        - `mode="missing"`: backfills ONLY uncached tickers (15m cooldown, max_sync=45, polite chunks)
        - `mode="refresh"`: polite incremental refresh of recent bars (strictly guarded by 5-min min interval!)
        """
        with self._sync_lock:
            if self._sync_running:
                return False, "Sync already running..."
            # Minimum 4-minute guard on full recent refresh so rapid clicks/timers never hammer APIs
            if mode == "refresh" and (time.time() - self._last_sync_at) < 240.0:
                rem = int(240.0 - (time.time() - self._last_sync_at))
                return False, f"Rate-limit guard: refreshed recently — wait {rem}s before next full refresh"
            self._sync_running = True
            self._sync_status = {
                "running": True,
                "last_msg": f"Starting safe {mode} sync...",
                "last_at": datetime.datetime.now().strftime("%H:%M:%S"),
                "last_mode": mode,
            }

        def _worker():
            try:
                if mode == "missing":
                    target_syms = list(syms or [])
                    if not target_syms:
                        _, target_syms = rhtml.resolve_routine_steps()
                    msg = esync.sync_missing_bars_safe(
                        syms=target_syms,
                        console=_console,
                        max_sync=max(1, min(60, int(max_sync))),
                        source=source,
                        client_id=DRL_CLIENT_ID,
                        cooldown_min=15.0,
                    )
                else:
                    # Polite recent refresh: prioritize core benchmarks + flagged + requested/routine subset
                    target_syms = list(dict.fromkeys(["SPY", "QQQ", "DIA", "IWM"] + list(syms or [])))
                    if len(target_syms) <= 4:
                        state = store.load_state()
                        # Refresh 54 core ETFs + flagged symbols (compact, polite, zero bans!)
                        steps_meta, _ = rhtml.resolve_routine_steps()
                        core_etfs = [s for st in steps_meta[:4] for s in st["symbols"]]
                        target_syms = list(dict.fromkeys(core_etfs + list(state.get("flagged") or [])))
                    cap_syms = target_syms[: max(1, min(65, int(max_sync)))]
                    f1, rl1 = esync._fetch_yf_polite(cap_syms, "1h", _console, chunk_size=15, pause_sec=2.3)
                    fd, rl2 = ({}, False)
                    if f1 and not rl1:
                        time.sleep(2.0)
                        fd, rl2 = esync._fetch_yf_polite(cap_syms, "Daily", _console, chunk_size=15, pause_sec=2.3)
                    if f1:
                        ibc.merge_bars_into_store("1h", f1, persist=True)
                        esync._recompute_offline_metrics(list(f1.keys()), "1h")
                    if fd:
                        ibc.merge_bars_into_store("Daily", fd, persist=True)
                        esync._recompute_offline_metrics(list(fd.keys()), "Daily")
                    msg = f"Polite Refresh (+{len(f1)} 1h / +{len(fd)} 1D)" + (" [429 guarded]" if (rl1 or rl2) else "")

                self.invalidate()
                self.get_snapshot(force_reload=True)
                with self._sync_lock:
                    self._last_sync_at = time.time()
                    self._sync_status = {
                        "running": False,
                        "last_msg": msg,
                        "last_at": datetime.datetime.now().strftime("%H:%M:%S"),
                        "last_mode": mode,
                    }
            except Exception as exc:
                with self._sync_lock:
                    self._sync_status = {
                        "running": False,
                        "last_msg": f"Sync warning: {exc}",
                        "last_at": datetime.datetime.now().strftime("%H:%M:%S"),
                        "last_mode": mode,
                    }
            finally:
                with self._sync_lock:
                    self._sync_running = False

        threading.Thread(target=_worker, daemon=True, name="drl-safe-sync").start()
        return True, f"Safe {mode} sync started in background"


ENGINE = DailyRoutineEngine()
