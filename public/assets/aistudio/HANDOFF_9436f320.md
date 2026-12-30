# Project Handoff — `Daily_Routine_light` & `ibkr_chart_viewer`

> **Generated:** 2026-12-27 (CST)  
> **Workspace Root:** `c:\Users\jag\Desktop\projects\aws_stock_scanner` *(not a git repo)*  
> **Purpose:** Complete context for resuming development, running live (native Windows or Docker), and maintaining both apps without re-discovering architecture, ports, caches, or recent changes.

---

## 1. Quick Snapshot (Current State)

| Item | Current Status |
|---|---|
| **`Daily_Routine_light` (`:8505`)** | FastAPI + Uvicorn + single-file HTML/Canvas/Plotly app. Currently **listening on `127.0.0.1:8505` (PID `21292`)** — **needs restart** to load the latest Python backend updates (`1W`/`30m`/`15m`/`5m` & Plotly EP4/EP9/HVE). |
| **`IBKR Chart Viewer` (`:8501`)** | Sibling Streamlit app (unchanged core, Docker-ready). Currently **not running** locally. |
| **Docker Daemon** | Currently **offline**. Both containers (`daily-routine-light` `:8505` and `ibkr-chart-viewer` `:8501`) were previously built and verified healthy; rebuild with `docker compose up -d --build` to include the `2026-12-27` changes. |
| **Shared Python Stack** | `.venv` running `Python 3.14.5`, `pandas 3.0.3`, `numpy 2.4.6`, `plotly 6.8.0`, `fastapi 0.142.2`, `uvicorn 0.49.0`, `streamlit 1.58.0`, `ib_async 2.1.0`, `yfinance 1.4.1`. *(Note: `httpx` is not installed, so do not use `starlette.testclient.TestClient`.)* |
| **OHLCV Disk Cache (`ibkr_ohlcv_store.pkl`)** | `Daily`: **321**, `1h`: **320**, `Weekly`: **28**, `5min`: **44**, `15min`: **4**, `4h`: **1** *(4h resampled from 1h; Weekly resampled from Daily; 15m/30m resampled from 5m/15m when absent)*. |
| **Routine State (`routine_state.json`)** | **34** flagged symbols, **224** rated symbols. |
| **Streak History (`routine_history.json`)** | Dates recorded: `2026-12-25`, `2026-12-27`. |
| **Local ETF Holdings (`ibkr_chart_viewer/zacks/`)** | **84** CSV files. |

---

## 2. Architecture Overview

```mermaid
flowchart LR
    subgraph Browser["Browser Clients"]
        DRL_UI["Daily Routine Light UI<br/>http://localhost:8505"]
        ST_UI["IBKR Chart Viewer (Streamlit)<br/>http://localhost:8501"]
    end

    subgraph DRL["daily_routine_light/"]
        SRV["server.py<br/>(FastAPI + Uvicorn)"]
        ENG["engine.py<br/>(Snapshot, Charts, Mini-OHLC, Sync)"]
        HTML["static/index.html<br/>(6 Tabs, Canvas, Plotly, Themes)"]
        HIST["data/routine_history.json"]
    end

    subgraph SHARED["ibkr_chart_viewer/ (Shared Engine & Data)"]
        BT["breakout_tape.py<br/>(Light/TV Tape, EP4/9, HVE, LRS/TRS)"]
        IB["ibkr_client.py<br/>(Read-Only TWS API, client_id=220/201)"]
        SYNC["etf_drill_sync.py<br/>(Rate-Limit-Safe Sync + Auto-Leaders)"]
        RHTML["routine_html_report.py<br/>(7-Step CLI HTML Workbook)"]
        RS["routine_store.py<br/>(State + Watchlists)"]
        DATA["data/ibkr_ohlcv_store.pkl<br/>data/routine_state.json<br/>watchlists/ · zacks/ (84 CSVs)"]
    end

    DRL_UI <--> SRV
    SRV --> ENG
    SRV --> HTML
    ENG --> HIST
    ENG --> BT
    ENG --> IB
    ENG --> SYNC
    ENG --> RHTML
    ENG --> RS
    ST_UI <--> SHARED
    BT --> DATA
    IB --> DATA
    RS --> DATA
```

### Core Files & Line Counts

| File | Size / Lines | Responsibility |
|---|---|---|
| [daily_routine_light/server.py](file:///c:/Users/jag/Desktop/projects/aws_stock_scanner/daily_routine_light/server.py) | 229 lines | FastAPI server, 19 endpoints, `HOST`/`PORT` env support, warmup snapshot on boot. |
| [daily_routine_light/engine.py](file:///c:/Users/jag/Desktop/projects/aws_stock_scanner/daily_routine_light/engine.py) | 1,240 lines | RAM-cached snapshot/chart/mini-chart engine, 7-step routine, SSGA Sector Tracker, Performance Top/Bot 20, EP/25% movers, 10-day streak tracker, lazy rate-limit-safe sub-hour fetch (`prefetch_subhour_bars_safe`), background sync (`DRL_CLIENT_ID=220`). |
| [daily_routine_light/static/index.html](file:///c:/Users/jag/Desktop/projects/aws_stock_scanner/daily_routine_light/static/index.html) | 3,342 lines | Single-file UI (6 tabs, Light/TV Dark/TV Hollow themes, `Candles ▾` custom color picker + volume-match toggle, `1x`/`2x` all-TF switcher, `⚡ EP/HVE` toggle, Retina Canvas CandleGlance + Heatmap hover tooltips, Plotly lightbox modal, hotkeys). |
| [ibkr_chart_viewer/breakout_tape.py](file:///c:/Users/jag/Desktop/projects/aws_stock_scanner/ibkr_chart_viewer/breakout_tape.py) | 1,788 lines | Donchian `CHAN(10/20)`, Gap zones, `+CHoCH`/`-CHoCH`/`+BOS`/`-BOS`, LRS/TRS/LWK markers, Swing H/L callouts, two-tier Volume + 50 SMA, `TAPE_THEMES`, `_clean_hex_color`/`_hex_to_rgba`, all-TF `load_tape_bars`, `format_vol_short`, `detect_ep_and_hve_events`. |
| [ibkr_chart_viewer/ibkr_client.py](file:///c:/Users/jag/Desktop/projects/aws_stock_scanner/ibkr_chart_viewer/ibkr_client.py) | 862 lines | Strictly **read-only** (`readonly=True`) IBKR TWS API client (`7496` Live / `7497` Paper), incremental `.pkl` cache, `resolve_ibkr_host()` mapping `127.0.0.1` → `IBKR_HOST` (`host.docker.internal`) in Docker. |
| [ibkr_chart_viewer/etf_drill_sync.py](file:///c:/Users/jag/Desktop/projects/aws_stock_scanner/ibkr_chart_viewer/etf_drill_sync.py) | 532 lines | 5-layer rate-limit-safe sync (`max_sync=45`, 15m disk cooldown `data/sync_cooldown.json`, polite `yfinance` chunks `15` / `2.2s` pause, paced IBKR `client_id=215` cap `<=20` w/ error 162 abort), smart SPDR↔RSP twin mapping, Auto-Leaders detection. |
| [ibkr_chart_viewer/routine_html_report.py](file:///c:/Users/jag/Desktop/projects/aws_stock_scanner/ibkr_chart_viewer/routine_html_report.py) | 1,699 lines | 7-step deduped routine resolver (`resolve_routine_steps`) & static HTML workbook generator. |
| [ibkr_chart_viewer/breakout_4h1h_cli.py](file:///c:/Users/jag/Desktop/projects/aws_stock_scanner/ibkr_chart_viewer/breakout_4h1h_cli.py) | 1,546 lines | CLI scanner (`--routine`, `--add-etfs`, `--etf-drill`, `--auto-leaders`, `--pair 4h1h|1d4h|1d1h`, `--sync-missing`, `--import-flags`, `--html`). |
| [Dockerfile](file:///c:/Users/jag/Desktop/projects/aws_stock_scanner/Dockerfile) / [docker-compose.yml](file:///c:/Users/jag/Desktop/projects/aws_stock_scanner/docker-compose.yml) / [.dockerignore](file:///c:/Users/jag/Desktop/projects/aws_stock_scanner/.dockerignore) | Multi-target | `python:3.14-slim` build (~2.1 MB context, excludes `.venv`, `.pkl`, `.env`, `secrets.toml`), bind-mounts live `data/`, `watchlists/`, `zacks/`, `reports/`. |

---

## 3. FastAPI Endpoints (`daily_routine_light/server.py`)

- `GET /` — serves `static/index.html`
- `GET /api/health` — Docker/liveness check (`{"ok": true, "app": "Daily_Routine_light"}`)
- `GET /api/bootstrap?reload=false` — full snapshot, index chips, 7 steps, records, flags, ratings, streaks, ETF catalog, sync status
- `GET /api/etf-drill?etfs=XLC,RSPC&alpha=false`
- `GET /api/auto-leaders?top_n=4`
- `GET /api/sector-tracker/overview?group=spdr&tf=5d` (`spdr | rsp | tech | all`; `1d | 5d | 1m | 3m | 6m | ytd | 1y`)
- `GET /api/sector-tracker/holdings?etf=XLE&tf=5d&mini_tf=4h`
- `GET /api/candleglance/etf?etf=XLC`
- `POST /api/mini-charts/batch` — `{syms, tf, n_bars}` (all 7 TFs; lazy-fetches missing `30m/15m/5m` safely; includes `ep` codes & `hist_max_vol`)
- `GET /api/performance?tf=1d&scope=stocks&limit=20`
- `GET /api/ep-movers?scope=stocks&min_ep=4.0&min_m1=25.0`
- `GET /api/tracker?days=10`
- `POST /api/charts/batch` — `{syms, tfs, height, palette, show_vol, show_hilo, show_rs, theme, up_color, dn_color, match_vol, show_ep_hve}` (hard cap `16` syms / `3` TFs per call)
- `POST /api/flag` | `POST /api/rating` | `POST /api/flag/clear` | `POST /api/snapshot/save` — atomic persistence to `routine_state.json`, watchlists, and `routine_history.json`
- `POST /api/sync` | `GET /api/sync/status` — background rate-limit-safe sync (`mode: "missing" | "refresh"`)

---

## 4. What Was Completed This Session

### A. Docker Containerization
- Created multi-target [Dockerfile](file:///c:/Users/jag/Desktop/projects/aws_stock_scanner/Dockerfile) (`daily-routine-light` `:8505` and `ibkr-chart-viewer` `:8501`), [docker-compose.yml](file:///c:/Users/jag/Desktop/projects/aws_stock_scanner/docker-compose.yml), allowlist [.dockerignore](file:///c:/Users/jag/Desktop/projects/aws_stock_scanner/.dockerignore), and aligned [daily_routine_light/requirements.txt](file:///c:/Users/jag/Desktop/projects/aws_stock_scanner/daily_routine_light/requirements.txt) + [ibkr_chart_viewer/requirements.txt](file:///c:/Users/jag/Desktop/projects/aws_stock_scanner/ibkr_chart_viewer/requirements.txt) to `pandas>=3.0,<4.0` and `numpy>=2.4,<3.0`.
- Added `resolve_ibkr_host()` to `ibkr_client.py` and `HOST`/`PORT` env defaults to `server.py`.
- Previously built and live-probed both containers healthy (`318` cached symbols, `33` flags at time of test).

### B. Theme & Candle Color Customization (TV Dark & TV Hollow Only)
- Removed `Finviz` theme; **3 themes** available in top bar & hotkey **`T`**:
  - **`☀️ Light`** (TC2000 `#FFFFFF`, palette dropdown `Navy | Black | Green`)
  - **`🌙 TV Dark`** (`#131722` filled candles, default `#26A69A` / `#EF5350`)
  - **`🕯️ TV Hollow`** (`#131722` hollow-up / filled-down candles, updated default to **crisp white `#FFFFFF`** for readability)
- Added main-toolbar **`Candles ▾`** popover (visible only in `TV Dark` / `TV Hollow`, saved separately in `localStorage` `drl_tv_candles_v1`):
  - Custom Up/Down color pickers (`#RRGGBB`), 8 one-click presets (`TV Classic`, `Crisp White`, `White / Red`, `Green / Red`, `Sky / Orange`, `Cyan / Pink`, `Silver / Blue`, `Gold / Slate`), `↺ Reset`.
  - **`☑ Match Volume Bars to Candle Colors`** toggle (keeps two-tier intensity: `85%` above 50-bar Vol SMA vs `28%` below; uncheck for classic Green/Red volume).
  - Instant **0ms client-side Plotly recoloring** (`applyTvColorsToPlotlySpec`, `restyleLivePlotlyCandles`, Plotly 6 `bdata` decoder `decodePlotlyNumArray`) — works without server refetch or zoom jump.

### C. All 7 Timeframes — Single (`1x`) & Multi (`2x`) Layouts
- Added top-bar **`1x` | `2x`** layout switch (persisted in `drl_layout_v1`, synced into CandleGlance Lightbox Modal & Sector Tracker Full Charts, cycled via hotkey **`P`**):
  - **`1x` Single (full-width):** `1W`, `1D`, `4H`, `1H`, `30m`, `15m`, `5m`
  - **`2x` Multi (side-by-side):** `1W+1D`, `1D+4H`, `1D+1H`, `4H+1H`, `4H+30m`, `1H+15m`
- Expanded CandleGlance & Sector Tracker mini-charts to all 7 TFs with tailored Days-range zoom presets (`CG_DAY_PRESETS`).
- Upgraded `breakout_tape.load_tape_bars()` with 0ms session-aligned resampling (`Daily → Weekly W-FRI`, `1h → 4h`, `5m/15m → 15m/30m`).
- Added `engine.prefetch_subhour_bars_safe()` for lazy polite `yfinance` fetches of uncached `30m`/`15m`/`5m` tickers (`max_batch=10`, 10-minute cooldown, persisted into `ibkr_ohlcv_store.pkl`).

### D. EP4 / EP9 Candle Markers & HVE / HV Volume Labels
- Added top-bar **`⚡ EP/HVE`** toggle (persisted in `drl_ep_hve_v1`).
- Timeframe-aware thresholds (`_EP_TF_RULES` in `breakout_tape.py`):
  - **Daily (`1D`):** `EP4 >= ±4%`; `EP9 >= ±9%` OR (`>= ±4%` & `>= 9M` shares)
  - Scaled cleanly for `Weekly` (`8%/15%/30M`), `4h` (`3%/6%/5M`), `1h` (`2%/4.5%/3M`), `30m` (`1.5%/3.2%/2M`), `15m` (`1.1%/2.4%/1.2M`), `5m` (`0.8%/1.6%/600K`)
- **Price Pane:** Green `▲ EP4` / gold-rimmed `▲ EP9` below lows; red `▼ -EP4` / gold-rimmed `▼ -EP9` above highs (auto-shifted when overlapping Swing H/L or LRS/TRS tags).
- **Volume Pane:** Amber **`HVE 14.2M`** (or **`HVE 640K`** if `< 1M`) pill + dotted HVE line, plus top `>= 2.0× Vol 50S` spike labels (`3.8M` / `180K`).
- **Canvas CandleGlance:** Renders compact `▲`/`▼` (`▲9`/`▼9`) EP arrows and `HVE` / peak volume badges.

---

## 5. Run & Restart Commands

### Native Windows (VS Code Terminal)
> **Action needed now:** PID `21292` on `:8505` is running pre-change Python code. Restart it so `1W`/`30m`/`15m`/`5m` and Plotly EP4/EP9/HVE markers serve live.

```powershell
# Restart Daily Routine Light (http://localhost:8505)
.\.venv\Scripts\python.exe daily_routine_light\server.py --port 8505

# Or double-click / run the batch launcher
.\daily_routine_light\start_daily_routine_light.bat

# Optional: IBKR Chart Viewer Streamlit (http://localhost:8501)
.\.venv\Scripts\python.exe -m streamlit run ibkr_chart_viewer\app.py --server.port 8501 --server.headless true
```

### Docker Compose (Once Docker Desktop Is Open)
```powershell
# Rebuild & start both services with the 2026-12-27 changes
docker compose up -d --build

# Or rebuild only Daily Routine Light
docker compose up -d --build daily-routine-light

# Run CLI 4h+1h routine HTML workbook inside container
docker compose run --rm daily-routine-light python ibkr_chart_viewer/breakout_4h1h_cli.py --routine --html

# Status / Logs / Stop
docker compose ps
docker compose logs -f
docker compose down
```

### Local Verification Script
```powershell
.\.venv\Scripts\python.exe C:\Users\jag\.gemini\antigravity\brain\bb7fc5e1-c4d6-4ebf-8c1e-bba75985e904\scratch\verify_daily_routine_light.py
```
**Last run (`2026-12-27`, exit code `0`):**
- `JS_SYNTAX_OK: 0 errors` (`node --check`)
- `BOOTSTRAP_OK: 318 cached symbols | 7 steps (224 routine) | flagged=34`
- `CHARTS_BATCH_OK` & `TV_CUSTOM_COLORS_OK` (`light`, `tv_dark`, `tv_hollow`, custom hex, `match_vol` on/off, bad-hex fallback)
- `ALL_7_TF_AND_EP_HVE_OK`: `SPCX` rendered all 7 TFs (Full + Mini); `NVDA` Daily EP/HVE annotations `29` ON vs `19` OFF
- `SECTOR_OV_OK` (all 7 periods), `SECTOR_HD_OK` (`XLC`, `CIBR`, `XLE`, `RSPC`), `CANDLEGLANCE_OK`, `PERSISTENCE_OK`
- `ALL_DAILY_ROUTINE_LIGHT_TESTS_PASSED`

---

## 6. Keyboard Shortcuts (`Daily_Routine_light`)

`J`/`K` next/prev card · `F`/`Space` flag · `1`–`6` rate `A+..E` (`0` clear) · `P` cycle active TF / pair · `V` Scroll/Focus · `T` cycle theme (`Light → TV Dark → TV Hollow`) · `[`/`]` prev/next step or tab · `Esc` close modal/popover.

---

## 7. Known Gotchas & Constraints

1. **Port Separation:** Keep Streamlit IBKR Chart Viewer on `:8501` (`client_id=201`) and `Daily_Routine_light` on `:8505` (`client_id=220`). Both IBKR connections are **strictly read-only** — never add order placement.
2. **IBKR in Docker (Windows):** TWS → *File → Global Configuration → API → Settings* → uncheck *"Allow connections from localhost only"* (or add Docker gateway subnet to Trusted IPs) so `host.docker.internal:7496` connects.
3. **Rate-Limit Safety:** Preserve `max_sync` caps, 15m disk cooldown (`sync_cooldown.json`), 10m sub-hour fetch cooldown, `threads=False`, and `yfinance` chunking. `etf_drill_sync.py` aborts on 0-row chunk 1 without poisoning cooldowns.
4. **Windows Shell Quirks:** PowerShell 5.1 (`;`, never `&&`). Avoid complex `\"` quoting inside `python -c "..."`; put multi-line assertions in a `.py` file.
5. **No `httpx` in `.venv`:** Test FastAPI endpoints directly via Python function calls rather than `TestClient`.
6. **Secrets:** `.env` exists at root and `ibkr_chart_viewer/.env` (loaded via `docker-compose.yml` `env_file`, excluded by `.dockerignore`). Never print or commit secret values.
7. **Live Test Caveat:** `verify_daily_routine_light.py` passed end-to-end against Python modules and `node --check`, and `index.html` features were probed live on `127.0.0.1:8505`. After restarting PID `21292` (or rebuilding Docker), do a quick visual browser check of `1x`/`2x`, `1W`/`30m`/`15m`/`5m`, EP4/EP9 arrows, and HVE pills.

---

## 8. Suggested Next Steps

1. **Restart `:8505` server** in VS Code (or start Docker Desktop & run `docker compose up -d --build`) to activate the new `2026-12-27` backend endpoints (`1W`/`30m`/`15m`/`5m` + EP4/EP9/HVE).
2. **Visual QA in browser** (`http://localhost:8505`): verify EP4/EP9 arrow spacing on dense volatile charts (`NVDA`, `ALAB`, `TSLA`), HVE pill clarity on `TV Hollow` & `Light`, and lazy sub-hour fetch behavior on an uncached `15m`/`5m` symbol.
3. **Optional polish ideas:**
   - Persist `Candles ▾` presets & layout prefs server-side (e.g., `data/ui_prefs.json`) so settings carry across Docker/browsers.
   - Add a dedicated **HVE / EP9 filter chip** in the top filter bar (next to `LRS | TRS | LWK`).
   - Add a `sync` button for batch-filling `5min`/`30min` bars for your Flagged Watchlist.
   - Move `verify_daily_routine_light.py` from scratch directory into `daily_routine_light/tests/` if you want it permanently in the workspace.
   - Consider initializing `git` (with `.gitignore` covering `.env`, `.venv`, `*.pkl`, `data/`, `reports/`) to track changes safely.
