import http from 'node:http';
import cors from 'cors';
import express from 'express';
import { Server } from 'socket.io';
import type {
  AdminServerToClientEvents,
  ClientToServerEvents,
  ServerToClientEvents,
} from '@lineage/shared';
import { DB_FILE_PATH } from './db/database.js';
import { initSchema } from './db/schema.js';
import { seedDatabase } from './db/seed.js';
import { ConfigManager } from './game/ConfigManager.js';
import { GameWorld } from './game/GameWorld.js';
import { createAdminRouter } from './routes/adminRoutes.js';
import { createAuthRouter } from './routes/authRoutes.js';
import { attachAdminSocket } from './socket/adminSocket.js';
import { attachGameSocket } from './socket/gameSocket.js';

const PORT = Number(process.env.PORT ?? 3001);
const ALLOWED_ORIGINS = new Set([
  'http://localhost:5173',
  'http://localhost:5174',
  'http://127.0.0.1:5173',
  'http://127.0.0.1:5174',
]);

function checkOrigin(origin: string | undefined, cb: (err: Error | null, allow?: boolean) => void): void {
  if (!origin) {
    cb(null, true);
    return;
  }
  const normalized = origin.replace(/\/+$/, '');
  if (ALLOWED_ORIGINS.has(normalized)) {
    cb(null, true);
  } else {
    console.warn(`[CORS] Rejected origin: ${origin}`);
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

// 1. Initialize SQLite schema & default seed accounts
initSchema();
seedDatabase();

// 2. Setup Express + HTTP + Socket.IO with explicit CORS
const app = express();
app.use(cors(corsOptions));
app.options('*', cors(corsOptions));
app.use(express.json());

const httpServer = http.createServer(app);
const io = new Server<ClientToServerEvents, ServerToClientEvents>(httpServer, {
  cors: {
    origin: checkOrigin,
    credentials: true,
    methods: ['GET', 'POST'],
    allowedHeaders: ['Content-Type', 'Authorization'],
  },
});

const adminNs = io.of('/admin');
const configManager = new ConfigManager();
const world = new GameWorld(io, adminNs as unknown as import('socket.io').Namespace<Record<string, never>, AdminServerToClientEvents>, configManager);

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, dbPath: DB_FILE_PATH, uptime: process.uptime() });
});
app.use('/api/auth', createAuthRouter());
app.use('/api/admin', createAdminRouter(world));

attachGameSocket(io, world);
attachAdminSocket(adminNs as unknown as import('socket.io').Namespace<Record<string, never>, AdminServerToClientEvents>, world);

world.start();

httpServer.listen(PORT, () => {
  console.log(`[SERVER] Lineage Web RPG core running on http://localhost:${PORT}`);
  console.log(`[SERVER] SQLite database ready at ${DB_FILE_PATH}`);
});

process.on('SIGINT', () => {
  world.stop();
  process.exit(0);
});
process.on('SIGTERM', () => {
  world.stop();
  process.exit(0);
});
