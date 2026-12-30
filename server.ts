import express from 'express';
import type { NextFunction, Request, Response } from 'express';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { OhlcvBar, RoutineState, TimeframeKey } from './src/types';
import {
  ALLOWED_FINVIZ_TF_CODES,
  getFinvizChartUrl,
  getFinvizTfCode,
  normalizeFinvizSymbol,
} from './src/utils/finviz';
import {
  AuthStore,
  resolveUserStatePath,
  type PublicUser,
  type UserRole,
  type UserStatus,
} from './src/server/authStore';
import {
  fmtBarLabel,
  getYahooBaseSpec,
  resample1hTo4h,
  resample5mToMinutes,
  resampleDailyToWeekly,
  round2,
} from './src/server/resample';

const ROOT_DIR = dirname(fileURLToPath(import.meta.url));
const DATA_DIR = join(ROOT_DIR, 'data');
const STATE_FILE = join(DATA_DIR, 'routine_state.json');
const USERS_FILE = join(DATA_DIR, 'users.json');
const CACHE_FILE = join(DATA_DIR, 'yf_bars_cache.json');

interface AuthedRequest extends Request {
  authUser?: PublicUser;
  authToken?: string;
}

function ensureDataDir(): void {
  if (!existsSync(DATA_DIR)) {
    mkdirSync(DATA_DIR, { recursive: true });
  }
}

interface CacheEntry {
  bars: OhlcvBar[];
  fetchedAt: number;
}

const memBarCache = new Map<string, CacheEntry>();
const attemptCooldown = new Map<string, number>();
const inFlightBaseFetches = new Map<string, Promise<void>>();
let globalRateLimitUntil = 0;

interface FinvizCacheEntry {
  buf: Buffer;
  contentType: string;
  fetchedAt: number;
}
const finvizCache = new Map<string, FinvizCacheEntry>();
const finvizInFlight = new Map<string, Promise<FinvizCacheEntry | null>>();
const FINVIZ_CACHE_TTL_MS = 2 * 60_000;
const FINVIZ_CACHE_MAX = 250;

async function fetchFinvizChartPng(
  sym: string,
  tfCode: string,
): Promise<FinvizCacheEntry | null> {
  const key = `${sym}::${tfCode}`;
  const now = Date.now();
  const cached = finvizCache.get(key);
  if (cached && now - cached.fetchedAt < FINVIZ_CACHE_TTL_MS) {
    return cached;
  }

  const pending = finvizInFlight.get(key);
  if (pending) return pending;

  const work = (async (): Promise<FinvizCacheEntry | null> => {
    const upstreamUrl = getFinvizChartUrl(sym, tfCode);
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 8000);
    try {
      const resp = await fetch(upstreamUrl, {
        signal: ctrl.signal,
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
          Accept: 'image/png,image/*,*/*;q=0.8',
        },
      });
      if (!resp.ok) return null;
      const contentType = resp.headers.get('content-type') || 'image/png';
      if (!contentType.toLowerCase().startsWith('image/')) return null;
      const ab = await resp.arrayBuffer();
      if (!ab || ab.byteLength < 256) return null;
      const entry: FinvizCacheEntry = {
        buf: Buffer.from(ab),
        contentType,
        fetchedAt: Date.now(),
      };
      if (finvizCache.size >= FINVIZ_CACHE_MAX) {
        const oldestKey = finvizCache.keys().next().value;
        if (oldestKey) finvizCache.delete(oldestKey);
      }
      finvizCache.set(key, entry);
      return entry;
    } catch {
      return cached ?? null;
    } finally {
      clearTimeout(timer);
      finvizInFlight.delete(key);
    }
  })();

  finvizInFlight.set(key, work);
  return work;
}

function loadDiskBarCache(): void {
  try {
    if (!existsSync(CACHE_FILE)) return;
    const raw = JSON.parse(readFileSync(CACHE_FILE, 'utf-8')) as Record<string, CacheEntry>;
    if (!raw || typeof raw !== 'object') return;
    for (const [k, v] of Object.entries(raw)) {
      if (v && Array.isArray(v.bars) && v.bars.length >= 6) {
        memBarCache.set(k, v);
      }
    }
  } catch {
    // Ignore corrupt cache file
  }
}

let cacheWriteTimer: ReturnType<typeof setTimeout> | null = null;
function scheduleDiskBarCacheSave(): void {
  if (cacheWriteTimer) clearTimeout(cacheWriteTimer);
  cacheWriteTimer = setTimeout(() => {
    try {
      ensureDataDir();
      const obj: Record<string, CacheEntry> = {};
      // Keep up to 600 most recent cached symbol/tf entries on disk (includes derived 1W, 4H, 15m, 30m)
      const entries = Array.from(memBarCache.entries()).slice(-600);
      for (const [k, v] of entries) obj[k] = v;
      writeFileSync(CACHE_FILE, JSON.stringify(obj), 'utf-8');
    } catch {
      // Ignore write failures
    }
  }, 1500);
}

function normalizeSymbolForYahoo(sym: string): string {
  return sym.trim().toUpperCase().replace(/\./g, '-');
}

function normalizeTf(tf: string): TimeframeKey {
  const low = String(tf || 'Daily').trim().toLowerCase();
  const map: Record<string, TimeframeKey> = {
    '1w': 'Weekly',
    weekly: 'Weekly',
    '1d': 'Daily',
    daily: 'Daily',
    '4h': '4h',
    '1h': '1h',
    '30m': '30min',
    '30min': '30min',
    '15m': '15min',
    '15min': '15min',
    '5m': '5min',
    '5min': '5min',
    '2m': '2min',
    '2min': '2min',
  };
  return map[low] || 'Daily';
}

async function fetchYahooBaseFeed(
  cleanSym: string,
  tf: TimeframeKey,
  forceRefresh: boolean,
): Promise<{ note?: string; status: 'ok' | 'cooldown' | 'unavailable' }> {
  const spec = getYahooBaseSpec(tf);
  const baseKey = `${cleanSym}::${spec.feed}`;
  const now = Date.now();

  if (now < globalRateLimitUntil) {
    return { status: 'cooldown', note: 'Rate-limit guard active' };
  }

  // Deduplicate concurrent requests for sibling timeframes (e.g. Daily+Weekly, 1h+4h, 5m+15m+30m)
  const pending = inFlightBaseFetches.get(baseKey);
  if (pending) {
    await pending;
    return { status: 'ok' };
  }

  const lastTry = attemptCooldown.get(baseKey) || 0;
  if (!forceRefresh && now - lastTry < 5 * 60_000) {
    return { status: 'cooldown' };
  }
  attemptCooldown.set(baseKey, now);

  let outcome: { note?: string; status: 'ok' | 'cooldown' | 'unavailable' } = { status: 'unavailable' };

  const work = (async () => {
    const yfSym = encodeURIComponent(normalizeSymbolForYahoo(cleanSym));
    const url = `https://query1.finance.yahoo.com/v8/finance/chart/${yfSym}?range=${spec.range}&interval=${spec.interval}&includePrePost=false`;

    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 8000);
      const resp = await fetch(url, {
        signal: ctrl.signal,
        headers: {
          'User-Agent': 'Mozilla/5.0 (compatible; FolioTape/1.0)',
          Accept: 'application/json',
        },
      });
      clearTimeout(timer);

      if (resp.status === 429) {
        globalRateLimitUntil = Date.now() + 5 * 60_000;
        outcome = { status: 'cooldown', note: 'Yahoo Finance 429 guard triggered (5m pause)' };
        return;
      }
      if (!resp.ok) {
        outcome = { status: 'unavailable', note: `HTTP ${resp.status}` };
        return;
      }

      const json = (await resp.json()) as {
        chart?: {
          result?: Array<{
            timestamp?: number[];
            indicators?: {
              quote?: Array<{
                open?: Array<number | null>;
                high?: Array<number | null>;
                low?: Array<number | null>;
                close?: Array<number | null>;
                volume?: Array<number | null>;
              }>;
            };
          }>;
        };
      };

      const res = json?.chart?.result?.[0];
      const ts = res?.timestamp || [];
      const q = res?.indicators?.quote?.[0];
      if (!ts.length || !q) {
        outcome = { status: 'unavailable' };
        return;
      }

      const baseTfLabel: TimeframeKey =
        spec.feed === 'daily'
          ? 'Daily'
          : spec.feed === 'hourly'
            ? '1h'
            : spec.feed === 'm5'
              ? '5min'
              : '2min';

      const rawBars: OhlcvBar[] = [];
      for (let i = 0; i < ts.length; i++) {
        const o = q.open?.[i];
        const h = q.high?.[i];
        const l = q.low?.[i];
        const c = q.close?.[i];
        const v = q.volume?.[i] ?? 0;
        if (
          typeof o !== 'number' ||
          typeof h !== 'number' ||
          typeof l !== 'number' ||
          typeof c !== 'number' ||
          !Number.isFinite(o) ||
          !Number.isFinite(c) ||
          c <= 0
        ) {
          continue;
        }
        const ms = ts[i] * 1000;
        rawBars.push({
          time: ms,
          label: fmtBarLabel(ms, baseTfLabel),
          open: round2(o),
          high: round2(Math.max(h, o, c)),
          low: round2(Math.min(l, o, c)),
          close: round2(c),
          volume: Math.max(0, Math.round(v || 0)),
        });
      }

      if (rawBars.length < 8) {
        outcome = { status: 'unavailable' };
        return;
      }

      const nowSaved = Date.now();
      if (spec.feed === 'daily') {
        // 1D base feed -> serves BOTH Daily and Weekly (zero extra Yahoo calls for 1W)
        memBarCache.set(`${cleanSym}::Daily`, { bars: rawBars, fetchedAt: nowSaved });
        const weekly = resampleDailyToWeekly(rawBars);
        if (weekly.length >= 8) {
          memBarCache.set(`${cleanSym}::Weekly`, { bars: weekly, fetchedAt: nowSaved });
        }
      } else if (spec.feed === 'hourly') {
        // 1h base feed -> serves BOTH 1h and 4h (zero extra Yahoo calls for 4H)
        memBarCache.set(`${cleanSym}::1h`, { bars: rawBars, fetchedAt: nowSaved });
        const bars4h = resample1hTo4h(rawBars);
        if (bars4h.length >= 8) {
          memBarCache.set(`${cleanSym}::4h`, { bars: bars4h, fetchedAt: nowSaved });
        }
      } else if (spec.feed === 'm5') {
        // 5min base feed -> serves 5min, 15min, AND 30min from ONE Yahoo call
        const recent5m = rawBars.slice(-390);
        if (recent5m.length >= 8) {
          memBarCache.set(`${cleanSym}::5min`, { bars: recent5m, fetchedAt: nowSaved });
        }
        const m15 = resample5mToMinutes(rawBars, 15);
        if (m15.length >= 8) {
          memBarCache.set(`${cleanSym}::15min`, { bars: m15, fetchedAt: nowSaved });
        }
        const m30 = resample5mToMinutes(rawBars, 30);
        if (m30.length >= 8) {
          memBarCache.set(`${cleanSym}::30min`, { bars: m30, fetchedAt: nowSaved });
        }
      } else {
        // 2min on-demand only
        memBarCache.set(`${cleanSym}::2min`, { bars: rawBars, fetchedAt: nowSaved });
      }

      scheduleDiskBarCacheSave();
      outcome = { status: 'ok' };
    } catch (err) {
      outcome = {
        status: 'unavailable',
        note: err instanceof Error ? err.message : 'Fetch error',
      };
    } finally {
      inFlightBaseFetches.delete(baseKey);
    }
  })();

  inFlightBaseFetches.set(baseKey, work);
  await work;
  return outcome;
}

async function fetchYahooBarsSafe(
  sym: string,
  tf: TimeframeKey,
  forceRefresh = false,
): Promise<{ bars: OhlcvBar[] | null; source: 'yahoo' | 'cooldown' | 'unavailable'; note?: string }> {
  const cleanSym = sym.trim().toUpperCase();
  if (!/^[A-Z0-9.\-^]{1,12}$/.test(cleanSym)) {
    return { bars: null, source: 'unavailable', note: 'Invalid ticker format' };
  }

  const cacheKey = `${cleanSym}::${tf}`;
  const spec = getYahooBaseSpec(tf);
  const cached = memBarCache.get(cacheKey);
  if (!forceRefresh && cached && Date.now() - cached.fetchedAt < spec.ttlMs) {
    return { bars: cached.bars, source: 'yahoo' };
  }

  const result = await fetchYahooBaseFeed(cleanSym, tf, forceRefresh);
  const updated = memBarCache.get(cacheKey);
  if (updated && updated.bars.length >= 8) {
    return { bars: updated.bars, source: 'yahoo', note: result.note };
  }
  return {
    bars: cached?.bars ?? null,
    source: cached ? 'yahoo' : result.status === 'cooldown' ? 'cooldown' : 'unavailable',
    note: result.note,
  };
}

async function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

async function startServer(): Promise<void> {
  loadDiskBarCache();
  ensureDataDir();
  const authStore = new AuthStore({
    usersFilePath: USERS_FILE,
    sessionSecret: process.env.SESSION_SECRET,
    envAdminUsername: process.env.ADMIN_USERNAME,
    envAdminPassword: process.env.ADMIN_PASSWORD,
  });

  const app = express();
  app.use(express.json({ limit: '2mb' }));

  const extractBearer = (req: Request): string => {
    const hdr = String(req.headers.authorization || '').trim();
    if (hdr.toLowerCase().startsWith('bearer ')) {
      return hdr.slice(7).trim();
    }
    return '';
  };

  const requireAuth = (req: AuthedRequest, res: Response, next: NextFunction): void => {
    const token = extractBearer(req);
    if (!token) {
      res.status(401).json({ ok: false, code: 'UNAUTHORIZED', error: 'Sign in required.' });
      return;
    }
    const verified = authStore.verifyToken(token);
    if (!verified.ok) {
      const isDenied = verified.code === 'ACCOUNT_DENIED';
      res.status(isDenied ? 403 : 401).json({
        ok: false,
        code: verified.code,
        error: isDenied
          ? 'Access denied by administrator.'
          : 'Session expired or revoked. Please sign in again.',
      });
      return;
    }
    req.authUser = verified.user;
    req.authToken = token;
    next();
  };

  const requireAdmin = (req: AuthedRequest, res: Response, next: NextFunction): void => {
    requireAuth(req, res, () => {
      if (req.authUser?.role !== 'admin') {
        res.status(403).json({
          ok: false,
          code: 'ADMIN_REQUIRED',
          error: 'Administrator privileges required.',
        });
        return;
      }
      next();
    });
  };

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      app: 'Folio_Tape_Stock_Analysis',
      cachedSeries: memBarCache.size,
      rateLimited: Date.now() < globalRateLimitUntil,
    });
  });

  // ==================== AUTH ROUTES ====================
  app.get('/api/auth/status', (_req, res) => {
    res.json({
      ok: true,
      needsSetup: authStore.needsInitialSetup(),
      envAdminConfigured: authStore.isEnvAdminConfigured(),
    });
  });

  app.post('/api/auth/setup', (req, res) => {
    const body = (req.body || {}) as {
      username?: string;
      password?: string;
      displayName?: string;
    };
    const result = authStore.setupInitialAdmin({
      username: String(body.username || 'admin'),
      password: String(body.password || ''),
      displayName: body.displayName ? String(body.displayName) : undefined,
    });
    if (!result.ok) {
      res.status(result.status).json({ ok: false, error: result.error });
      return;
    }
    res.status(201).json({ ok: true, user: result.user, token: result.token });
  });

  app.post('/api/auth/register', (req, res) => {
    const body = (req.body || {}) as {
      username?: string;
      password?: string;
      displayName?: string;
    };
    const result = authStore.registerUser({
      username: String(body.username || ''),
      password: String(body.password || ''),
      displayName: body.displayName ? String(body.displayName) : undefined,
    });
    if (!result.ok) {
      res.status(result.status).json({ ok: false, error: result.error });
      return;
    }
    res.status(201).json({ ok: true, user: result.user, token: result.token });
  });

  app.post('/api/auth/login', (req, res) => {
    const body = (req.body || {}) as { username?: string; password?: string };
    const ip = String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || 'local')
      .split(',')[0]
      .trim();
    const result = authStore.login(String(body.username || ''), String(body.password || ''), ip);
    if (!result.ok) {
      res.status(result.status).json({ ok: false, error: result.error });
      return;
    }
    res.json({ ok: true, user: result.user, token: result.token });
  });

  app.get('/api/auth/me', requireAuth, (req: AuthedRequest, res) => {
    res.json({ ok: true, user: req.authUser });
  });

  app.post('/api/auth/logout', requireAuth, (req: AuthedRequest, res) => {
    if (req.authToken) authStore.revokeSession(req.authToken);
    res.json({ ok: true });
  });

  app.post('/api/auth/change-password', requireAuth, (req: AuthedRequest, res) => {
    const body = (req.body || {}) as { currentPassword?: string; newPassword?: string };
    const result = authStore.changeOwnPassword(
      req.authUser!.id,
      String(body.currentPassword || ''),
      String(body.newPassword || ''),
    );
    if (!result.ok) {
      res.status(result.status).json({ ok: false, error: result.error });
      return;
    }
    res.json({ ok: true, user: result.user, token: result.token });
  });

  // ==================== ADMIN USER MANAGEMENT ROUTES ====================
  app.get('/api/admin/users', requireAdmin, (_req, res) => {
    res.json({ ok: true, users: authStore.listUsers() });
  });

  app.post('/api/admin/users', requireAdmin, (req, res) => {
    const body = (req.body || {}) as {
      username?: string;
      password?: string;
      displayName?: string;
      role?: UserRole;
    };
    const result = authStore.adminCreateUser({
      username: String(body.username || ''),
      password: String(body.password || ''),
      displayName: body.displayName ? String(body.displayName) : undefined,
      role: body.role === 'admin' ? 'admin' : 'user',
    });
    if (!result.ok) {
      res.status(result.status).json({ ok: false, error: result.error });
      return;
    }
    res.status(201).json({ ok: true, user: result.user });
  });

  app.patch('/api/admin/users/:id/access', requireAdmin, (req: AuthedRequest, res) => {
    const targetId = String(req.params.id || '').trim();
    const body = (req.body || {}) as { status?: UserStatus };
    const result = authStore.adminSetAccess(
      req.authUser!.id,
      targetId,
      body.status === 'denied' ? 'denied' : 'active',
    );
    if (!result.ok) {
      res.status(result.status).json({ ok: false, error: result.error });
      return;
    }
    res.json({ ok: true, user: result.user });
  });

  app.post('/api/admin/users/:id/reset-password', requireAdmin, (req, res) => {
    const targetId = String(req.params.id || '').trim();
    const body = (req.body || {}) as { newPassword?: string; requireChangeOnLogin?: boolean };
    const result = authStore.adminResetPassword(
      targetId,
      String(body.newPassword || ''),
      body.requireChangeOnLogin !== false,
    );
    if (!result.ok) {
      res.status(result.status).json({ ok: false, error: result.error });
      return;
    }
    res.json({ ok: true, user: result.user });
  });

  app.delete('/api/admin/users/:id', requireAdmin, (req: AuthedRequest, res) => {
    const targetId = String(req.params.id || '').trim();
    const result = authStore.adminDeleteUser(req.authUser!.id, targetId);
    if (!result.ok) {
      res.status(result.status).json({ ok: false, error: result.error });
      return;
    }
    res.json({ ok: true });
  });

  app.get('/api/finviz', async (req, res) => {
    const rawSym = String(req.query.sym || '');
    const sym = normalizeFinvizSymbol(rawSym);
    if (!/^[A-Z0-9-]{1,12}$/.test(sym)) {
      res.status(400).send('Invalid symbol');
      return;
    }
    const rawTf = String(req.query.tf || 'd').trim();
    const tfCode = ALLOWED_FINVIZ_TF_CODES.has(rawTf) ? rawTf : getFinvizTfCode(rawTf);
    if (!ALLOWED_FINVIZ_TF_CODES.has(tfCode)) {
      res.status(400).send('Invalid timeframe');
      return;
    }

    const img = await fetchFinvizChartPng(sym, tfCode);
    if (!img) {
      res.status(502).send('Finviz chart unavailable');
      return;
    }
    res.setHeader('Content-Type', img.contentType);
    res.setHeader('Cache-Control', 'public, max-age=120');
    res.send(img.buf);
  });

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, status: 'healthy', cachedBars: memBarCache.size });
  });

  app.get('/api/bars', requireAuth, async (req, res) => {
    const sym = String(req.query.sym || '').trim().toUpperCase();
    const tf = normalizeTf(String(req.query.tf || 'Daily'));
    const refresh = req.query.refresh === 'true' || req.query.refresh === '1';
    if (!sym) {
      res.status(400).json({ ok: false, error: 'Missing sym parameter' });
      return;
    }
    const result = await fetchYahooBarsSafe(sym, tf, refresh);
    res.json({
      ok: Boolean(result.bars),
      sym,
      tf,
      source: result.source,
      note: result.note || '',
      bars: result.bars || [],
    });
  });

  app.post('/api/bars/batch', requireAuth, async (req, res) => {
    const body = req.body as { syms?: string[]; tf?: string; refresh?: boolean; maxBatch?: number };
    const syms = Array.isArray(body?.syms)
      ? Array.from(new Set(body.syms.map((s) => String(s || '').trim().toUpperCase()).filter(Boolean)))
      : [];
    const tf = normalizeTf(String(body?.tf || 'Daily'));
    const refresh = Boolean(body?.refresh);
    const maxBatch = Math.max(1, Math.min(20, Number(body?.maxBatch) || 12));
    const slice = syms.slice(0, maxBatch);

    const out: Record<string, { source: string; bars: OhlcvBar[] }> = {};
    let liveCount = 0;

    for (let i = 0; i < slice.length; i++) {
      const sym = slice[i];
      const cacheKey = `${sym}::${tf}`;
      const preCached = memBarCache.get(cacheKey);
      const ttlMs = tf === 'Daily' || tf === 'Weekly' ? 15 * 60_000 : 5 * 60_000;
      const isWarmHit = !refresh && Boolean(preCached && Date.now() - preCached.fetchedAt < ttlMs);
      const result = await fetchYahooBarsSafe(sym, tf, refresh);
      if (result.bars && result.bars.length) {
        out[sym] = { source: result.source, bars: result.bars };
        if (result.source === 'yahoo') liveCount++;
      }
      if (Date.now() < globalRateLimitUntil) break;
      if (!isWarmHit && i < slice.length - 1) await sleep(130);
    }

    res.json({
      ok: true,
      tf,
      requested: slice.length,
      liveCount,
      rateLimited: Date.now() < globalRateLimitUntil,
      charts: out,
    });
  });

  app.get('/api/state', requireAuth, (req: AuthedRequest, res) => {
    try {
      const userFile = resolveUserStatePath(DATA_DIR, req.authUser!.id);
      const targetFile = existsSync(userFile)
        ? userFile
        : req.authUser?.role === 'admin' && existsSync(STATE_FILE)
          ? STATE_FILE
          : null;
      if (targetFile) {
        const data = JSON.parse(readFileSync(targetFile, 'utf-8')) as RoutineState;
        res.json({ ok: true, state: data });
        return;
      }
    } catch {
      // Fall through to null state
    }
    res.json({ ok: true, state: null });
  });

  app.post('/api/state', requireAuth, (req: AuthedRequest, res) => {
    const body = req.body as { state?: RoutineState };
    if (!body?.state || !Array.isArray(body.state.flagged) || typeof body.state.ratings !== 'object') {
      res.status(400).json({ ok: false, error: 'Invalid routine state payload' });
      return;
    }
    try {
      ensureDataDir();
      const userFile = resolveUserStatePath(DATA_DIR, req.authUser!.id);
      writeFileSync(userFile, JSON.stringify(body.state, null, 2), 'utf-8');
      res.json({ ok: true, flaggedCount: body.state.flagged.length });
    } catch (err) {
      res.status(500).json({ ok: false, error: err instanceof Error ? err.message : 'Save error' });
    }
  });

  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'mpa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = resolve(ROOT_DIR, 'dist');
    app.use(express.static(distDir));
    app.get('/{*splat}', (_req, res) => {
      res.sendFile(join(distDir, 'index.html'));
    });
  }

  const port = Number(process.env.PORT || 3000);
  app.listen(port, '0.0.0.0', () => {
    console.log(`Folio Tape server running on http://0.0.0.0:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Server boot error:', err);
  process.exit(1);
});
