import type { Namespace } from 'socket.io';
import type { AdminServerToClientEvents } from '@lineage/shared';
import { verifySupabaseAccessToken } from '../auth/supabaseAuth.js';
import { upsertUserFromAuth } from '../db/supabaseRepo.js';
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

    let decoded: { uid: string; email?: string; name?: string };
    try {
      decoded = await verifySupabaseAccessToken(token);
    } catch (err: unknown) {
      const e = err as { code?: string; message?: string };
      console.error('[adminSocket] verifySupabaseAccessToken failed:', { code: e?.code, message: e?.message });
      next(new Error('Unauthorized GM socket'));
      return;
    }

    try {
      const profile = await upsertUserFromAuth({
        uid: decoded.uid,
        email: decoded.email,
        name: decoded.name,
      });
      if (!profile || profile.isBanned || profile.role !== 'gm') {
        next(new Error('Forbidden GM socket'));
        return;
      }
      next();
    } catch (err: unknown) {
      console.error('[adminSocket] upsertUserFromAuth failed:', { uid: decoded.uid, err });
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
