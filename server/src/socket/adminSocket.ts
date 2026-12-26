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
    const token = String(socket.handshake.auth?.token ?? '').trim();
    if (!token) {
      next(new Error('Unauthorized GM socket'));
      return;
    }

    let decoded: { uid: string };
    try {
      decoded = await adminAuth.verifyIdToken(token);
    } catch (err: unknown) {
      const e = err as { code?: string; message?: string };
      console.error('[adminSocket] verifyIdToken failed:', { code: e?.code, message: e?.message });
      next(new Error('Unauthorized GM socket'));
      return;
    }

    try {
      const profile = await getUserProfile(decoded.uid);
      if (!profile || profile.isBanned || profile.role !== 'gm') {
        next(new Error('Forbidden GM socket'));
        return;
      }
      next();
    } catch (err: unknown) {
      console.error('[adminSocket] getUserProfile failed:', { uid: decoded.uid, err });
      next(new Error('GM database temporarily unavailable'));
    }
  });

  adminNs.on('connection', (socket) => {
    world
      .getAdminDashboardMetrics()
      .then((metrics) => socket.emit('admin:metrics', metrics))
      .catch(() => {});
  });
}
