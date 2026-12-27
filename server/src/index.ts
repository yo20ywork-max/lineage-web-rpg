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
import { isSupabaseConfigured } from './db/supabaseClient.js';
import { firebaseConfig } from './firebase.js';
import { ConfigManager } from './game/ConfigManager.js';
import { GameWorld } from './game/GameWorld.js';
import { createAdminRouter } from './routes/adminRoutes.js';
import { createAuthRouter } from './routes/authRoutes.js';
import { attachAdminSocket } from './socket/adminSocket.js';
import { attachGameSocket } from './socket/gameSocket.js';

const PORT = Number(process.env.PORT ?? 8080);
const HOST = process.env.K_SERVICE ? '0.0.0.0' : '127.0.0.1';

const ALLOWED_ORIGINS = new Set([
  'http://localhost:5173',
  'http://localhost:5174',
  'http://localhost:8080',
  'http://127.0.0.1:5173',
  'http://127.0.0.1:5174',
  'http://127.0.0.1:8080',
]);

function checkOrigin(origin: string | undefined, cb: (err: Error | null, allow?: boolean) => void): void {
  if (!origin) {
    cb(null, true);
    return;
  }
  const normalized = origin.replace(/\/+$/, '');
  if (
    ALLOWED_ORIGINS.has(normalized) ||
    normalized.endsWith('.run.app') ||
    normalized.endsWith('.cloud.run')
  ) {
    cb(null, true);
  } else {
    cb(null, false);
  }
}

const corsOptions: cors.CorsOptions = {
  origin: checkOrigin,
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization'],
  optionsSuccessStatus: 204,
};

const app = express();
app.use(cors(corsOptions));
app.options('*', cors(corsOptions));
app.use(express.json());

const httpServer = http.createServer(app);
const io = new Server<ClientToServerEvents, ServerToClientEvents>(httpServer, {
  transports: ['websocket', 'polling'],
  allowUpgrades: true,
  pingInterval: 10000,
  pingTimeout: 15000,
  cors: {
    origin: checkOrigin,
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

app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    projectId: firebaseConfig.projectId,
    db: 'supabase',
    supabaseConfigured: isSupabaseConfigured(),
    uptime: process.uptime(),
  });
});
app.use('/api/auth', createAuthRouter());
app.use('/api/admin', createAdminRouter(world));

// Serve built production SPAs on Cloud Run (Game Client at /, GM Admin at /admin)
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
    console.log(`[SERVER] Lineage Web RPG running on http://localhost:${PORT}`);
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
