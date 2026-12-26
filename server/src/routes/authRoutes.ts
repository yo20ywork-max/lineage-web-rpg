import { Router, type Request, type Response } from 'express';
import { CLASSES, type ClassType } from '@lineage/shared';
import { hashPassword, signToken, verifyPassword, verifyToken } from '../auth/token.js';
import {
  createAccount,
  createCharacter,
  findAccountById,
  findAccountByUsername,
  findCharacterByName,
  listCharactersByAccount,
  updateAccountLastLogin,
} from '../db/repositories.js';

export function createAuthRouter(): Router {
  const router = Router();

  router.post('/register', (req: Request, res: Response) => {
    const username = String(req.body?.username ?? '').trim();
    const password = String(req.body?.password ?? '');
    if (username.length < 3 || username.length > 20 || !/^[a-zA-Z0-9_]+$/.test(username)) {
      res.status(400).json({ error: '帳號需為 3~20 字元英數字或底線。' });
      return;
    }
    if (password.length < 4) {
      res.status(400).json({ error: '密碼長度至少 4 字元。' });
      return;
    }
    if (findAccountByUsername(username)) {
      res.status(409).json({ error: '此帳號名稱已被註冊。' });
      return;
    }

    const account = createAccount(username, hashPassword(password), 'player');
    updateAccountLastLogin(account.id);
    const token = signToken({ accountId: account.id, username: account.username, role: account.role });
    res.json({
      token,
      account: { id: account.id, username: account.username, role: account.role },
      characters: [],
    });
  });

  router.post('/login', (req: Request, res: Response) => {
    const username = String(req.body?.username ?? '').trim();
    const password = String(req.body?.password ?? '');
    const account = findAccountByUsername(username);
    if (!account || !verifyPassword(password, account.password_hash)) {
      res.status(401).json({ error: '帳號或密碼錯誤。' });
      return;
    }
    if (account.is_banned === 1) {
      res.status(403).json({ error: `此帳號已被封鎖：${account.ban_reason || '違反遊戲規章'}` });
      return;
    }

    updateAccountLastLogin(account.id);
    const token = signToken({ accountId: account.id, username: account.username, role: account.role });
    const characters = listCharactersByAccount(account.id);
    res.json({
      token,
      account: { id: account.id, username: account.username, role: account.role },
      characters,
    });
  });

  router.get('/characters', (req: Request, res: Response) => {
    const authHeader = req.headers.authorization;
    const token = authHeader?.startsWith('Bearer ') ? authHeader.slice(7) : undefined;
    const payload = verifyToken(token);
    if (!payload) {
      res.status(401).json({ error: '登入憑證無效或已過期。' });
      return;
    }
    const account = findAccountById(payload.accountId);
    if (!account || account.is_banned === 1) {
      res.status(403).json({ error: '帳號無法使用或已被封鎖。' });
      return;
    }
    const characters = listCharactersByAccount(account.id);
    res.json({ characters });
  });

  router.post('/characters', (req: Request, res: Response) => {
    const authHeader = req.headers.authorization;
    const token = authHeader?.startsWith('Bearer ') ? authHeader.slice(7) : undefined;
    const payload = verifyToken(token);
    if (!payload) {
      res.status(401).json({ error: '請先登入帳號。' });
      return;
    }
    const account = findAccountById(payload.accountId);
    if (!account || account.is_banned === 1) {
      res.status(403).json({ error: '帳號已被封鎖。' });
      return;
    }

    const existingChars = listCharactersByAccount(account.id);
    if (existingChars.length >= 4) {
      res.status(400).json({ error: '每個帳號最多建立 4 隻角色。' });
      return;
    }

    const name = String(req.body?.name ?? '').trim();
    const classType = String(req.body?.classType ?? '') as ClassType;
    if (name.length < 2 || name.length > 14) {
      res.status(400).json({ error: '角色名稱需為 2~14 字元。' });
      return;
    }
    if (!CLASSES[classType]) {
      res.status(400).json({ error: '請選擇有效職業（王族、騎士、妖精、法師）。' });
      return;
    }
    if (findCharacterByName(name)) {
      res.status(409).json({ error: '角色名稱已被使用，請換一個名稱。' });
      return;
    }

    const character = createCharacter({
      accountId: account.id,
      name,
      classType,
      level: 1,
      gold: 2000,
    });
    res.status(201).json({ character });
  });

  return router;
}
