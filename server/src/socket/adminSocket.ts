import type { Namespace } from 'socket.io';
import type { AdminServerToClientEvents } from '@lineage/shared';
import { verifyToken } from '../auth/token.js';
import type { GameWorld } from '../game/GameWorld.js';

export function attachAdminSocket(
  adminNs: Namespace<Record<string, never>, AdminServerToClientEvents>,
  world: GameWorld,
): void {
  adminNs.use((socket, next) => {
    const token = socket.handshake.auth?.token as string | undefined;
    const payload = verifyToken(token);
    if (!payload || payload.role !== 'gm') {
      next(new Error('Unauthorized GM socket'));
      return;
    }
    next();
  });

  adminNs.on('connection', (socket) => {
    socket.emit('admin:metrics', world.getAdminDashboardMetrics());
  });
}
