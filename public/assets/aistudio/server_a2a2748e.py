#!/usr/bin/env python3
"""Daily_Routine_light — Dedicated Ultra-Fast Pure-White Local Web App (FastAPI + Uvicorn).

Zero page reload lag, instant disk persistence (routine_state.json + Flagged_Review.txt +
Rating_*.txt + routine_history.json), on-demand Light Tape Plotly charts (4h+1h / 1D+4h / 1D+1h),
Top/Bottom 20 Performance Movers (1D/1W/1M/3M), EP (+4% 5D/10D) & +25% 1M Movers,
Sector Drill-Down + Auto-Leaders, and Rate-Limit-Safe Auto-Refresh.

Run:
    python daily_routine_light/server.py --port 8505
"""
from __future__ import annotations

import argparse
import os
from pathlib import Path
from typing import Dict, List, Optional

import uvicorn
from fastapi import FastAPI, Query
from fastapi.responses import FileResponse, JSONResponse
from pydantic import BaseModel

import engine as eng
import routine_store as store

APP_DIR = Path(__file__).resolve().parent
STATIC_DIR = APP_DIR / "static"

app = FastAPI(title="Daily Routine Light", version="1.0.0")


class FlagReq(BaseModel):
    sym: str
    flagged: Optional[bool] = None  # None = toggle


class RatingReq(BaseModel):
    sym: str
    grade: str = ""  # "", "A+", "A", "B", "C", "D", "E"


class ChartBatchReq(BaseModel):
    syms: List[str]
    tfs: List[str] = ["4h", "1h"]
    height: int = 460
    palette: str = "Navy"
    show_vol: bool = True
    show_hilo: bool = True
    show_rs: bool = True
    theme: str = "light"
    up_color: Optional[str] = None
    dn_color: Optional[str] = None
    match_vol: bool = True
    show_ep_hve: bool = True


class MiniChartBatchReq(BaseModel):
    syms: List[str]
    tf: str = "4h"
    n_bars: int = 260


class SyncReq(BaseModel):
    mode: str = "missing"  # "missing" | "refresh"
    syms: Optional[List[str]] = None
    max_sync: int = 45
    source: str = "auto"


@app.get("/")
def serve_index():
    return FileResponse(STATIC_DIR / "index.html", media_type="text/html; charset=utf-8")


@app.get("/api/health")
def api_health():
    return {"ok": True, "app": "Daily_Routine_light"}


@app.get("/api/bootstrap")
def api_bootstrap(reload: bool = False):
    if reload:
        eng.ENGINE.invalidate()
    snap = eng.ENGINE.get_snapshot(force_reload=reload)
    state = store.load_state()
    streaks = eng.compute_streak_meta(state)
    return {
        "built_at": snap["built_at"],
        "build_sec": snap["build_sec"],
        "today": store.today_iso(),
        "idx_snap": snap["idx_snap"],
        "steps": snap["steps"],
        "records": snap["records"],
        "flagged": list(state.get("flagged") or []),
        "ratings": dict(state.get("ratings") or {}),
        "streaks": streaks,
        "etf_catalog": snap["etf_catalog"],
        "etf_descs": snap["etf_descs"],
        "sync_status": eng.ENGINE.get_sync_status(),
    }


@app.get("/api/etf-drill")
def api_etf_drill(
    etfs: str = Query(..., description="Comma-separated ETFs, e.g. XLC,RSPC,CIBR,AIQ"),
    alpha: bool = False,
):
    etf_list = store.parse_symbols(etfs)
    return eng.ENGINE.build_etf_drill_payload(etfs=etf_list, sort_alpha=alpha)


@app.get("/api/auto-leaders")
def api_auto_leaders(top_n: int = 4):
    return eng.ENGINE.build_auto_leaders_payload(top_n=top_n)


@app.get("/api/sector-tracker/overview")
def api_sector_tracker_overview(group: str = "spdr", tf: str = "5d"):
    return eng.ENGINE.build_sector_tracker_overview(group=group, tf=tf)


@app.get("/api/sector-tracker/holdings")
def api_sector_tracker_holdings(etf: str = "XLE", tf: str = "5d", mini_tf: str = "4h"):
    return eng.ENGINE.build_sector_tracker_holdings(etf=etf, tf=tf, mini_tf=mini_tf)


@app.get("/api/candleglance/etf")
def api_candleglance_etf(etf: str = "XLC"):
    return eng.ENGINE.build_etf_basket_info(etf=etf)


@app.post("/api/mini-charts/batch")
def api_mini_charts_batch(req: MiniChartBatchReq):
    return eng.ENGINE.build_mini_charts_batch(syms=req.syms, tf=req.tf, n_bars=req.n_bars)


@app.get("/api/performance")
def api_performance(
    tf: str = "1d",
    scope: str = "stocks",
    limit: int = 20,
):
    return eng.ENGINE.build_performance_payload(tf=tf, scope=scope, limit=limit)


@app.get("/api/ep-movers")
def api_ep_movers(
    scope: str = "stocks",
    min_ep: float = 4.0,
    min_m1: float = 25.0,
):
    return eng.ENGINE.build_ep_movers_payload(scope=scope, min_ep=min_ep, min_m1=min_m1)


@app.get("/api/tracker")
def api_tracker(days: int = 10):
    return eng.ENGINE.build_tracker_payload(lookback_days=days)


@app.post("/api/charts/batch")
def api_charts_batch(req: ChartBatchReq):
    out: Dict[str, Dict[str, Optional[Dict]]] = {}
    tfs = [t for t in req.tfs if t][:3] or ["4h", "1h"]
    clean_syms = [str(s or "").strip().upper() for s in req.syms[:16] if str(s or "").strip()]
    for tf in tfs:
        if eng.ENGINE._norm_tf_key(tf) in ("30min", "15min", "5min"):
            eng.ENGINE.prefetch_subhour_bars_safe(clean_syms, tf, max_batch=10)
    for su in clean_syms:
        out[su] = {}
        for tf in tfs:
            out[su][tf] = eng.ENGINE.get_chart_spec(
                sym=su,
                tf=tf,
                height=req.height,
                palette=req.palette,
                show_vol=req.show_vol,
                show_hilo=req.show_hilo,
                show_rs=req.show_rs,
                theme=req.theme,
                up_color=req.up_color,
                dn_color=req.dn_color,
                match_vol=req.match_vol,
                show_ep_hve=req.show_ep_hve,
            )
    return {"charts": out}


@app.post("/api/flag")
def api_flag(req: FlagReq):
    su = str(req.sym or "").strip().upper()
    if not su:
        return JSONResponse({"ok": False, "error": "Invalid symbol"}, status_code=400)
    state = store.load_state()
    flagged = list(state.get("flagged") or [])
    cur = su in flagged
    target = (not cur) if req.flagged is None else bool(req.flagged)
    if target and su not in flagged:
        flagged.append(su)
    elif (not target) and su in flagged:
        flagged = [s for s in flagged if s != su]
    state["flagged"] = flagged
    store.save_state(state, sync_files=True)
    hist = eng.record_today_snapshot(state)
    streaks = eng.compute_streak_meta(state, hist)
    return {
        "ok": True,
        "sym": su,
        "flagged": target,
        "all_flagged": flagged,
        "streak": streaks.get(su),
    }


@app.post("/api/rating")
def api_rating(req: RatingReq):
    su = str(req.sym or "").strip().upper()
    gr = str(req.grade or "").strip()
    if not su:
        return JSONResponse({"ok": False, "error": "Invalid symbol"}, status_code=400)
    state = store.load_state()
    ratings = dict(state.get("ratings") or {})
    rated_at = dict(state.get("rated_at") or {})
    if gr and gr in store.GRADE_BY_KEY:
        ratings[su] = gr
        rated_at[su] = store.today_iso()
    else:
        ratings.pop(su, None)
        rated_at.pop(su, None)
        gr = ""
    state["ratings"] = ratings
    state["rated_at"] = rated_at
    store.save_state(state, sync_files=True)
    hist = eng.record_today_snapshot(state)
    streaks = eng.compute_streak_meta(state, hist)
    return {
        "ok": True,
        "sym": su,
        "grade": gr,
        "all_ratings": ratings,
        "streak": streaks.get(su),
    }


@app.post("/api/flag/clear")
def api_flag_clear():
    state = store.load_state()
    state["flagged"] = []
    store.save_state(state, sync_files=True)
    eng.record_today_snapshot(state)
    return {"ok": True, "all_flagged": []}


@app.post("/api/snapshot/save")
def api_save_snapshot():
    state = store.load_state()
    eng.record_today_snapshot(state)
    return {"ok": True, "today": store.today_iso(), "flagged_count": len(state.get("flagged") or [])}


@app.post("/api/sync")
def api_sync(req: SyncReq):
    ok, msg = eng.ENGINE.start_background_sync(
        mode=req.mode,
        syms=req.syms,
        max_sync=req.max_sync,
        source=req.source,
    )
    return {"ok": ok, "message": msg, "status": eng.ENGINE.get_sync_status()}


@app.get("/api/sync/status")
def api_sync_status():
    return eng.ENGINE.get_sync_status()


def main() -> None:
    ap = argparse.ArgumentParser(description="Daily Routine Light — Pure-White TC2000 Routine Web App")
    ap.add_argument("--host", default=os.environ.get("HOST", "127.0.0.1"))
    ap.add_argument("--port", type=int, default=int(os.environ.get("PORT", "8505")))
    args = ap.parse_args()
    # Warm up snapshot on boot so first browser load is instantaneous!
    eng.ENGINE.get_snapshot(force_reload=False)
    uvicorn.run(app, host=args.host, port=args.port, log_level="warning")


if __name__ == "__main__":
    main()
