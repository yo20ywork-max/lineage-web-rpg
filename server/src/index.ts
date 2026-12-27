import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import cors from 'cors';
import express from 'express';
import { Server } from 'socket.io';
import type {
  AdminServerToClientEvents,
  ClientToServerEvents,
  ServerToClientEvents,
} from '@lineage/shared';
import { getSupabaseAdmin, isSupabaseConfigured } from './db/supabaseClient.js';
import { ConfigManager } from './game/ConfigManager.js';
import { GameWorld } from './game/GameWorld.js';
import { createAdminRouter } from './routes/adminRoutes.js';
import { createAuthRouter } from './routes/authRoutes.js';
import { attachAdminSocket } from './socket/adminSocket.js';
import { attachGameSocket } from './socket/gameSocket.js';

const PORT = Number(process.env.PORT ?? 8080);
const HOST = process.env.PORT || process.env.K_SERVICE || process.env.RAILWAY_ENVIRONMENT || process.env.RENDER
  ? '0.0.0.0'
  : '127.0.0.1';

const EXTRA_ALLOWED_ORIGINS = (process.env.ALLOWED_ORIGIN ?? '')
  .split(',')
  .map((s) => s.trim().replace(/\/+$/, ''))
  .filter(Boolean);

const ALLOWED_HOST_SUFFIXES = [
  '.onrender.com',
  '.up.railway.app',
  '.zeabur.app',
  '.fly.dev',
  '.run.app',
  '.cloud.run',
];

function isOriginAllowed(origin: string | undefined, requestHost?: string): boolean {
  if (!origin) return true;
  const normalized = origin.replace(/\/+$/, '');

  let parsedOrigin: URL;
  try {
    parsedOrigin = new URL(normalized);
  } catch {
    return false;
  }

  const originHost = parsedOrigin.host.toLowerCase();
  const hostname = parsedOrigin.hostname.toLowerCase();

  // Allow same-origin requests on any hosting platform or custom domain
  if (requestHost && originHost === requestHost.toLowerCase()) {
    return true;
  }

  // Allow localhost / loopback development servers on any port
  if (hostname === 'localhost' || hostname === '127.0.0.1') {
    return true;
  }

  // Allow common PaaS hosting suffixes
  if (ALLOWED_HOST_SUFFIXES.some((suffix) => hostname.endsWith(suffix))) {
    return true;
  }

  // Allow explicit entries in process.env.ALLOWED_ORIGIN (full origin URL or host/suffix)
  for (const allowed of EXTRA_ALLOWED_ORIGINS) {
    if (
      normalized === allowed ||
      originHost === allowed.toLowerCase() ||
      (allowed.startsWith('.') && hostname.endsWith(allowed.toLowerCase()))
    ) {
      return true;
    }
  }

  return false;
}

const app = express();
app.set('trust proxy', 1);

const dynamicCors: cors.CorsOptionsDelegate<express.Request> = (req, cb) => {
  const origin = req.headers.origin;
  const reqHostHeader = req.headers['x-forwarded-host'] || req.headers.host;
  const reqHost = Array.isArray(reqHostHeader) ? reqHostHeader[0] : reqHostHeader;
  const allowed = isOriginAllowed(origin, reqHost?.split(',')[0]?.trim());
  cb(null, {
    origin: allowed,
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
    optionsSuccessStatus: 204,
  });
};

app.use(cors(dynamicCors));
app.options('*', cors(dynamicCors));
app.use(express.json());

const httpServer = http.createServer(app);
const io = new Server<ClientToServerEvents, ServerToClientEvents>(httpServer, {
  transports: ['websocket', 'polling'],
  allowUpgrades: true,
  pingInterval: 10000,
  pingTimeout: 15000,
  allowRequest: (req, cb) => {
    const origin = req.headers.origin;
    const reqHostHeader = req.headers['x-forwarded-host'] || req.headers.host;
    const reqHost = Array.isArray(reqHostHeader) ? reqHostHeader[0] : reqHostHeader;
    const allowed = isOriginAllowed(origin, reqHost?.split(',')[0]?.trim());
    cb(null, allowed);
  },
  cors: {
    origin: (origin, cb) => cb(null, isOriginAllowed(origin)),
    credentials: true,
    methods: ['GET', 'POST'],
    allowedHeaders: ['Content-Type', 'Authorization'],
  },
});

const adminNs = io.of('/admin');
const configManager = new ConfigManager();
const world = new GameWorld(
  io,
  adminNs as unknown as import('socket.io').Namespace<Record<string, never>, AdminServerToClientEvents>,
  configManager,
);

let lastSupabaseKeepAlive = 0;
const SUPABASE_KEEPALIVE_MS = 6 * 60 * 60 * 1000;
app.get('/api/health', (_req, res) => {
  const now = Date.now();
  if (isSupabaseConfigured() && now - lastSupabaseKeepAlive >= SUPABASE_KEEPALIVE_MS) {
    lastSupabaseKeepAlive = now;
    // Ultra-light query to keep the free-tier Supabase project from pausing after 7 idle days.
    void Promise.resolve(getSupabaseAdmin().from('server_config').select('*').limit(1)).then(
      (r) => {
        if (r.error) console.warn('[health] supabase keepalive error:', r.error.message);
      },
      (err: unknown) => console.warn('[health] supabase keepalive failed:', err),
    );
  }
  res.json({
    ok: true,
    db: 'supabase',
    auth: 'supabase',
    supabaseConfigured: isSupabaseConfigured(),
    uptime: process.uptime(),
  });
});
app.use('/api/auth', createAuthRouter());
app.use('/api/admin', createAdminRouter(world));

// Serve built production SPAs (Game Client at /, GM Admin at /admin)
const rootDir = fs.existsSync(path.resolve(process.cwd(), 'client-game/dist'))
  ? process.cwd()
  : path.resolve(process.cwd(), '..');
const adminDist = path.resolve(rootDir, 'client-admin/dist');
const gameDist = path.resolve(rootDir, 'client-game/dist');

if (fs.existsSync(adminDist)) {
  app.use('/admin', express.static(adminDist));
  app.get('/admin/*', (_req, res) => {
    res.sendFile(path.join(adminDist, 'index.html'));
  });
}

if (fs.existsSync(gameDist)) {
  app.use(express.static(gameDist));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api/') || req.path.startsWith('/socket.io/') || req.path.startsWith('/admin')) {
      next();
      return;
    }
    res.sendFile(path.join(gameDist, 'index.html'));
  });
}

attachGameSocket(io, world);
attachAdminSocket(
  adminNs as unknown as import('socket.io').Namespace<Record<string, never>, AdminServerToClientEvents>,
  world,
);

async function boot(): Promise<void> {
  try {
    await world.init();
  } catch (err) {
    console.warn('[SERVER] world.init() degraded (Supabase unavailable or unconfigured); starting with defaults:', err);
  }
  world.start();
  httpServer.listen(PORT, HOST, () => {
    console.log(`[SERVER] Lineage Web RPG running on http://${HOST}:${PORT}`);
  });
}

boot().catch((err) => {
  console.error('[SERVER] Fatal boot error:', err);
  process.exit(1);
});

process.on('SIGINT', () => {
  world.stop();
  process.exit(0);
});
process.on('SIGTERM', () => {
  world.stop();
  process.exit(0);
});
