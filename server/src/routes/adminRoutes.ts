import { Router, type NextFunction, type Request, type Response } from 'express';
import { ITEM_LIST, type UserProfile } from '@lineage/shared';
import { upsertUserFromFirebase } from '../db/firestoreRepo.js';
import { adminAuth } from '../firebase.js';
import type { GameWorld } from '../game/GameWorld.js';

interface GmRequest extends Request {
  gmProfile?: UserProfile;
}

async function requireGm(req: GmRequest, res: Response, next: NextFunction): Promise<void> {
  const authHeader = req.headers.authorization;
  const idToken = authHeader?.startsWith('Bearer ') ? authHeader.slice(7).trim() : undefined;
  if (!idToken) {
    res.status(401).json({ error: '請先使用 GM 管理員 Google 帳號登入。', code: 'auth/missing-token' });
    return;
  }

  let decoded: { uid: string; email?: string; name?: string };
  try {
    decoded = await adminAuth.verifyIdToken(idToken);
  } catch (err: unknown) {
    const e = err as { code?: string; message?: string };
    console.error('[admin/requireGm] verifyIdToken failed:', {
      path: req.path,
      code: e?.code,
      message: e?.message,
    });
    res.status(401).json({
      error: 'GM 憑證無效或已過期，請重新登入。',
      code: e?.code || 'auth/invalid-token',
    });
    return;
  }

  try {
    const profile = await upsertUserFromFirebase({
      uid: decoded.uid,
      email: decoded.email,
      name: decoded.name,
    });
    if (profile.isBanned || profile.role !== 'gm') {
      res.status(403).json({ error: '此 Google 帳號不具 GM 管理員權限。' });
      return;
    }
    req.gmProfile = profile;
    next();
  } catch (err: unknown) {
    console.error('[admin/requireGm] Firestore profile lookup failed:', {
      uid: decoded.uid,
      path: req.path,
      err,
    });
    res.status(503).json({
      error: '伺服器資料庫暫時忙碌，請稍候數秒後再試。',
      code: 'db/temporarily-unavailable',
    });
  }
}

export function createAdminRouter(world: GameWorld): Router {
  const router = Router();
  router.use(requireGm);

  router.get('/me', (req: GmRequest, res: Response) => {
    res.json({ user: req.gmProfile });
  });

  router.get('/dashboard', async (_req: Request, res: Response) => {
    try {
      res.json(await world.getAdminDashboardMetrics());
    } catch (err) {
      console.error('[admin/dashboard]', err);
      res.status(500).json({ error: '無法載入儀表板數據。' });
    }
  });

  router.get('/items', (_req: Request, res: Response) => {
    res.json({ items: ITEM_LIST });
  });

  router.get('/players', async (_req: Request, res: Response) => {
    try {
      res.json({ players: await world.getAdminPlayersList() });
    } catch (err) {
      console.error('[admin/players]', err);
      res.status(500).json({ error: '無法載入玩家列表。' });
    }
  });

  router.patch('/players/:id', async (req: Request, res: Response) => {
    try {
      const charId = String(req.params.id);
      const { level, gold, hp, mp, alignment } = req.body ?? {};
      const result = await world.adminModifyPlayer(charId, {
        level: level !== undefined && level !== '' ? Number(level) : undefined,
        gold: gold !== undefined && gold !== '' ? Number(gold) : undefined,
        hp: hp !== undefined && hp !== '' ? Number(hp) : undefined,
        mp: mp !== undefined && mp !== '' ? Number(mp) : undefined,
        alignment: alignment !== undefined && alignment !== '' ? Number(alignment) : undefined,
      });
      if (!result.ok) {
        res.status(404).json({ error: result.error });
        return;
      }
      res.json({ ok: true, players: await world.getAdminPlayersList() });
    } catch (err) {
      console.error('[admin/players PATCH]', err);
      res.status(500).json({ error: '修改玩家數值失敗。' });
    }
  });

  router.post('/players/:id/grant-item', async (req: Request, res: Response) => {
    try {
      const charId = String(req.params.id);
      const itemTemplateId = String(req.body?.itemTemplateId ?? '');
      const quantity = Number(req.body?.quantity ?? 1);
      const enchantLevel = Number(req.body?.enchantLevel ?? 0);

      const result = await world.adminGrantItem(charId, itemTemplateId, quantity, enchantLevel);
      if (!result.ok) {
        res.status(400).json({ error: result.error });
        return;
      }
      res.json({ ok: true, players: await world.getAdminPlayersList() });
    } catch (err) {
      console.error('[admin/grant-item]', err);
      res.status(500).json({ error: '派發道具失敗。' });
    }
  });

  router.post('/players/:id/teleport', async (req: Request, res: Response) => {
    try {
      const charId = String(req.params.id);
      const x = Number(req.body?.x);
      const y = Number(req.body?.y);
      if (!Number.isFinite(x) || !Number.isFinite(y)) {
        res.status(400).json({ error: '請提供有效的 X 與 Y 目標座標。' });
        return;
      }
      const result = await world.adminTeleportPlayer(charId, x, y);
      if (!result.ok) {
        res.status(400).json({ error: result.error });
        return;
      }
      res.json({ ok: true, x: result.x, y: result.y, players: await world.getAdminPlayersList() });
    } catch (err) {
      console.error('[admin/teleport]', err);
      res.status(500).json({ error: '傳送玩家失敗。' });
    }
  });

  router.post('/players/:id/kick', async (req: Request, res: Response) => {
    try {
      const charId = String(req.params.id);
      const reason = String(req.body?.reason ?? '已被 GM 踢下線。');
      const result = await world.adminKickPlayer(charId, reason);
      if (!result.ok) {
        res.status(400).json({ error: result.error });
        return;
      }
      res.json({ ok: true });
    } catch (err) {
      console.error('[admin/kick]', err);
      res.status(500).json({ error: '踢除玩家失敗。' });
    }
  });

  router.post('/accounts/:uid/ban', async (req: Request, res: Response) => {
    try {
      const uid = String(req.params.uid);
      const isBanned = Boolean(req.body?.isBanned);
      const reason = req.body?.reason ? String(req.body.reason) : undefined;
      await world.adminBanAccount(uid, isBanned, reason);
      res.json({ ok: true, players: await world.getAdminPlayersList() });
    } catch (err) {
      console.error('[admin/ban]', err);
      res.status(500).json({ error: '封鎖操作失敗。' });
    }
  });

  router.get('/config', (_req: Request, res: Response) => {
    res.json(world.configManager.get());
  });

  router.put('/config', async (req: Request, res: Response) => {
    try {
      const { expRate, dropRate, enchantBaseSuccessRate } = req.body ?? {};
      const updated = await world.adminUpdateConfig({
        expRate: expRate !== undefined ? Number(expRate) : undefined,
        dropRate: dropRate !== undefined ? Number(dropRate) : undefined,
        enchantBaseSuccessRate:
          enchantBaseSuccessRate !== undefined ? Number(enchantBaseSuccessRate) : undefined,
      });
      res.json(updated);
    } catch (err) {
      console.error('[admin/config PUT]', err);
      res.status(500).json({ error: '更新設定失敗。' });
    }
  });

  router.post('/announce', async (req: Request, res: Response) => {
    try {
      const message = String(req.body?.message ?? '').trim();
      if (!message) {
        res.status(400).json({ error: '公告內容不可為空。' });
        return;
      }
      await world.adminSendAnnouncement(message);
      res.json({ ok: true });
    } catch (err) {
      console.error('[admin/announce]', err);
      res.status(500).json({ error: '發送公告失敗。' });
    }
  });

  router.post('/spawn-boss', async (req: Request, res: Response) => {
    try {
      const x = Number(req.body?.x ?? 10036);
      const y = Number(req.body?.y ?? 10000);
      const result = await world.adminSpawnDeathKnight(x, y);
      if (!result.ok) {
        res.status(400).json({ error: result.error });
        return;
      }
      res.json(result);
    } catch (err) {
      console.error('[admin/spawn-boss]', err);
      res.status(500).json({ error: '召喚 Boss 失敗。' });
    }
  });

  return router;
}
