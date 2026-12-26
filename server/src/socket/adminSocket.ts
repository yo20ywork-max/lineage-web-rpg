import type { Namespace } from 'socket.io';
import type { AdminServerToClientEvents } from '@lineage/shared';
import { getUserProfile } from '../db/firestoreRepo.js';
import { adminAuth } from '../firebase.js';
import type { GameWorld } from '../game/GameWorld.js';

export function attachAdminSocket(
  adminNs: Namespace<Record<string, never>, AdminServerToClientEvents>,
  world: GameWorld,
): void {
  adminNs.use(async (socket, next) => {
    try {
      const token = socket.handshake.auth?.token as string | undefined;
      if (!token) {
        next(new Error('Unauthorized GM socket'));
        return;
      }
      const decoded = await adminAuth.verifyIdToken(token);
      const profile = await getUserProfile(decoded.uid);
      if (!profile || profile.isBanned || profile.role !== 'gm') {
        next(new Error('Forbidden GM socket'));
        return;
      }
      next();
    } catch {
      next(new Error('Unauthorized GM socket'));
    }
  });

  adminNs.on('connection', (socket) => {
    world
      .getAdminDashboardMetrics()
      .then((metrics) => socket.emit('admin:metrics', metrics))
      .catch(() => {});
  });
}
