import { Router, type NextFunction, type Request, type Response } from 'express';
import {
  ITEM_LIST,
  MAPS,
  type CastleId,
  type EventBonusConfig,
  type MailAttachmentItem,
  type MapId,
  type UserProfile,
} from '@lineage/shared';
import { verifySupabaseAccessToken } from '../auth/supabaseAuth.js';
import { upsertUserFromAuth } from '../db/supabaseRepo.js';
import { listAllPledgesDoc } from '../db/phase2Repo.js';
import { getEventBonusCache, saveEventBonusDoc } from '../db/phase3Repo.js';
import { auditLogger } from '../game/AuditLogger.js';
import type { GameWorld } from '../game/GameWorld.js';

interface GmRequest extends Request {
  gmProfile?: UserProfile;
}

async function requireGm(req: GmRequest, res: Response, next: NextFunction): Promise<void> {
  const authHeader = req.headers.authorization;
  const accessToken = authHeader?.startsWith('Bearer ') ? authHeader.slice(7).trim() : undefined;
  if (!accessToken) {
    res.status(401).json({ error: '請先使用 GM 管理員帳號登入。', code: 'auth/missing-token' });
    return;
  }

  let decoded: { uid: string; email?: string; name?: string };
  try {
    decoded = await verifySupabaseAccessToken(accessToken);
  } catch (err: unknown) {
    const e = err as { code?: string; message?: string };
    console.error('[admin/requireGm] verifySupabaseAccessToken failed:', {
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
    const profile = await upsertUserFromAuth({
      uid: decoded.uid,
      email: decoded.email,
      name: decoded.name,
    });
    if (profile.isBanned || profile.role !== 'gm') {
      res.status(403).json({ error: '此帳號不具 GM 管理員權限。' });
      return;
    }
    req.gmProfile = profile;
    next();
  } catch (err: unknown) {
    console.error('[admin/requireGm] Supabase profile lookup failed:', {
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
      const rawMap = String(req.body?.mapId ?? 'world') as MapId;
      const mapId: MapId = MAPS[rawMap] ? rawMap : 'world';
      const rawKind = String(req.body?.bossKind ?? 'death_knight');
      const bossKind: 'death_knight' | 'lich_boss' | 'wyvern_boss' =
        rawKind === 'lich_boss' || rawKind === 'wyvern_boss' ? rawKind : 'death_knight';
      const result = await world.adminSpawnDeathKnight(x, y, mapId, bossKind);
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

  // ==================== Phase 4: Audit Logs, Pledges & Siege, Mailbox, Event Bonus ====================

  router.get('/audit', async (req: Request, res: Response) => {
    try {
      const flaggedOnly = req.query.flaggedOnly === 'true' || req.query.flaggedOnly === '1';
      const limit = Math.max(20, Math.min(200, Number(req.query.limit ?? 100)));
      const logs = await auditLogger.getRecent(limit, flaggedOnly);
      res.json({ logs });
    } catch (err) {
      console.error('[admin/audit]', err);
      res.status(500).json({ error: '無法載入經濟稽核日誌。' });
    }
  });

  router.get('/pledges-siege', async (_req: Request, res: Response) => {
    try {
      const pledges = await listAllPledgesDoc();
      const castles = world.siegeManager.getPublicStates();
      res.json({ pledges, castles });
    } catch (err) {
      console.error('[admin/pledges-siege]', err);
      res.status(500).json({ error: '無法載入血盟與攻城狀態。' });
    }
  });

  router.post('/siege/start', async (req: Request, res: Response) => {
    try {
      const castleId: CastleId = req.body?.castleId === 'giran' ? 'giran' : 'kent';
      const durationMinutes = Math.max(5, Math.min(180, Number(req.body?.durationMinutes ?? 30)));
      await world.siegeManager.startSiege(castleId, durationMinutes);
      res.json({ ok: true, castles: world.siegeManager.getPublicStates() });
    } catch (err) {
      console.error('[admin/siege/start]', err);
      res.status(500).json({ error: '開啟攻城戰失敗。' });
    }
  });

  router.post('/siege/end', async (req: Request, res: Response) => {
    try {
      const castleId: CastleId = req.body?.castleId === 'giran' ? 'giran' : 'kent';
      await world.siegeManager.endSiege(castleId);
      res.json({ ok: true, castles: world.siegeManager.getPublicStates() });
    } catch (err) {
      console.error('[admin/siege/end]', err);
      res.status(500).json({ error: '結束攻城戰失敗。' });
    }
  });

  router.post('/siege/tax', async (req: Request, res: Response) => {
    try {
      const castleId: CastleId = req.body?.castleId === 'giran' ? 'giran' : 'kent';
      const taxRate = Math.max(0, Math.min(15, Math.round(Number(req.body?.taxRate ?? 5))));
      await world.siegeManager.setTaxRate(null, castleId, taxRate);
      res.json({ ok: true, castles: world.siegeManager.getPublicStates() });
    } catch (err) {
      console.error('[admin/siege/tax]', err);
      res.status(500).json({ error: '調整城堡稅率失敗。' });
    }
  });

  router.post('/mail/send', async (req: Request, res: Response) => {
    try {
      const targetCharId = String(req.body?.targetCharId ?? 'all').trim();
      const subject = String(req.body?.subject ?? '').trim().slice(0, 80);
      const body = String(req.body?.body ?? '').trim().slice(0, 400);
      const gold = Math.max(0, Math.min(50_000_000, Math.floor(Number(req.body?.gold ?? 0))));
      const rawItems = Array.isArray(req.body?.items) ? req.body.items : [];
      const items: MailAttachmentItem[] = rawItems
        .filter((it: unknown) => it && typeof it === 'object' && typeof (it as { itemTemplateId?: unknown }).itemTemplateId === 'string')
        .map((it: { itemTemplateId: string; quantity?: number; enchantLevel?: number }) => ({
          itemTemplateId: it.itemTemplateId,
          quantity: Math.max(1, Math.min(999, Math.floor(Number(it.quantity ?? 1)))),
          enchantLevel: Math.max(0, Math.min(12, Math.floor(Number(it.enchantLevel ?? 0)))),
        }));

      if (!subject || !body) {
        res.status(400).json({ error: '信件主旨與內文不可為空。' });
        return;
      }

      if (targetCharId === 'all') {
        const sentCount = await world.mailManager.sendServerWideMail({
          senderName: '亞丁王國中樞',
          subject,
          body,
          gold,
          items,
        });
        await world.adminSendAnnouncement(`王國信使已向全服 ${sentCount} 位冒險者寄出獎勵信件：《${subject}》！`);
        res.json({ ok: true, sentCount });
      } else {
        await world.mailManager.sendMailToChar({
          recipientCharId: targetCharId,
          senderName: '亞丁王國中樞',
          subject,
          body,
          gold,
          items,
        });
        res.json({ ok: true, sentCount: 1 });
      }
    } catch (err) {
      console.error('[admin/mail/send]', err);
      res.status(500).json({ error: '寄送王國信件失敗。' });
    }
  });

  router.get('/event-bonus', (_req: Request, res: Response) => {
    res.json({ bonus: getEventBonusCache() });
  });

  router.post('/event-bonus', async (req: Request, res: Response) => {
    try {
      const active = Boolean(req.body?.active);
      const name = String(req.body?.name ?? '亞丁王國慶典加倍活動').trim().slice(0, 60) || '亞丁王國慶典加倍活動';
      const expBonusMult = Math.max(1, Math.min(10, Number(req.body?.expBonusMult ?? 1)));
      const dropBonusMult = Math.max(1, Math.min(10, Number(req.body?.dropBonusMult ?? 1)));
      const durationMinutes = Math.max(0, Math.min(10080, Number(req.body?.durationMinutes ?? 120)));
      const endsAt = active && durationMinutes > 0 ? Date.now() + durationMinutes * 60_000 : 0;

      const bonus: EventBonusConfig = {
        active,
        name,
        expBonusMult,
        dropBonusMult,
        endsAt,
      };
      await saveEventBonusDoc(bonus);
      if (active) {
        await world.adminSendAnnouncement(
          `【${name}】正式啟動！全服活動加倍：經驗 ${expBonusMult}x、掉寶 ${dropBonusMult}x！`,
        );
      } else {
        await world.adminSendAnnouncement(`【${name}】已圓滿結束，全服倍率恢復常態。`);
      }
      res.json({ ok: true, bonus });
    } catch (err) {
      console.error('[admin/event-bonus POST]', err);
      res.status(500).json({ error: '更新活動加倍設定失敗。' });
    }
  });

  return router;
}
