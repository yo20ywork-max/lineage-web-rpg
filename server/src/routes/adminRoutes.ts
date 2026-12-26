import { Router, type NextFunction, type Request, type Response } from 'express';
import { ITEM_LIST } from '@lineage/shared';
import { signToken, verifyPassword, verifyToken } from '../auth/token.js';
import { findAccountById, findAccountByUsername, updateAccountLastLogin } from '../db/repositories.js';
import type { GameWorld } from '../game/GameWorld.js';

function requireGm(req: Request, res: Response, next: NextFunction): void {
  const authHeader = req.headers.authorization;
  const token = authHeader?.startsWith('Bearer ') ? authHeader.slice(7) : undefined;
  const payload = verifyToken(token);
  if (!payload || payload.role !== 'gm') {
    res.status(401).json({ error: '需要 GM 管理員權限。' });
    return;
  }
  const acc = findAccountById(payload.accountId);
  if (!acc || acc.role !== 'gm' || acc.is_banned === 1) {
    res.status(403).json({ error: 'GM 帳號無效。' });
    return;
  }
  next();
}

export function createAdminRouter(world: GameWorld): Router {
  const router = Router();

  router.post('/login', (req: Request, res: Response) => {
    const username = String(req.body?.username ?? '').trim();
    const password = String(req.body?.password ?? '');
    const account = findAccountByUsername(username);
    if (!account || !verifyPassword(password, account.password_hash)) {
      res.status(401).json({ error: 'GM 帳號或密碼錯誤。' });
      return;
    }
    if (account.role !== 'gm') {
      res.status(403).json({ error: '此帳號不具 GM 管理權限。' });
      return;
    }
    updateAccountLastLogin(account.id);
    const token = signToken({ accountId: account.id, username: account.username, role: 'gm' });
    res.json({
      token,
      account: { id: account.id, username: account.username, role: account.role },
    });
  });

  // Protected GM routes
  router.use(requireGm);

  router.get('/dashboard', (_req: Request, res: Response) => {
    res.json(world.getAdminDashboardMetrics());
  });

  router.get('/items', (_req: Request, res: Response) => {
    res.json({ items: ITEM_LIST });
  });

  router.get('/players', (_req: Request, res: Response) => {
    res.json({ players: world.getAdminPlayersList() });
  });

  router.patch('/players/:id', (req: Request, res: Response) => {
    const charId = Number(req.params.id);
    if (!Number.isInteger(charId)) {
      res.status(400).json({ error: '無效的角色 ID。' });
      return;
    }
    const { level, gold, hp, mp, alignment } = req.body ?? {};
    const result = world.adminModifyPlayer(charId, {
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
    res.json({ ok: true, players: world.getAdminPlayersList() });
  });

  router.post('/players/:id/grant-item', (req: Request, res: Response) => {
    const charId = Number(req.params.id);
    const itemTemplateId = String(req.body?.itemTemplateId ?? '');
    const quantity = Number(req.body?.quantity ?? 1);
    const enchantLevel = Number(req.body?.enchantLevel ?? 0);

    const result = world.adminGrantItem(charId, itemTemplateId, quantity, enchantLevel);
    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }
    res.json({ ok: true, players: world.getAdminPlayersList() });
  });

  router.post('/players/:id/kick', (req: Request, res: Response) => {
    const charId = Number(req.params.id);
    const reason = String(req.body?.reason ?? '已被 GM 踢下線。');
    const result = world.adminKickPlayer(charId, reason);
    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }
    res.json({ ok: true });
  });

  router.post('/accounts/:accountId/ban', (req: Request, res: Response) => {
    const accountId = Number(req.params.accountId);
    const isBanned = Boolean(req.body?.isBanned);
    const reason = req.body?.reason ? String(req.body.reason) : undefined;
    world.adminBanAccount(accountId, isBanned, reason);
    res.json({ ok: true, players: world.getAdminPlayersList() });
  });

  router.get('/config', (_req: Request, res: Response) => {
    res.json(world.configManager.get());
  });

  router.put('/config', (req: Request, res: Response) => {
    const { expRate, dropRate, enchantBaseSuccessRate } = req.body ?? {};
    const updated = world.adminUpdateConfig({
      expRate: expRate !== undefined ? Number(expRate) : undefined,
      dropRate: dropRate !== undefined ? Number(dropRate) : undefined,
      enchantBaseSuccessRate:
        enchantBaseSuccessRate !== undefined ? Number(enchantBaseSuccessRate) : undefined,
    });
    res.json(updated);
  });

  router.post('/announce', (req: Request, res: Response) => {
    const message = String(req.body?.message ?? '').trim();
    if (!message) {
      res.status(400).json({ error: '公告內容不可為空。' });
      return;
    }
    world.adminSendAnnouncement(message);
    res.json({ ok: true });
  });

  router.post('/spawn-boss', (req: Request, res: Response) => {
    const x = Number(req.body?.x ?? 30);
    const y = Number(req.body?.y ?? 17);
    const result = world.adminSpawnDeathKnight(x, y);
    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }
    res.json(result);
  });

  return router;
}
