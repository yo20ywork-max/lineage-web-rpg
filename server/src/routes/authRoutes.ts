import { Router, type NextFunction, type Request, type Response } from 'express';
import { CLASSES, type ClassType, type UserProfile } from '@lineage/shared';
import { verifySupabaseAccessToken } from '../auth/supabaseAuth.js';
import { getSupabaseAdmin } from '../db/supabaseClient.js';
import {
  createCharacterDoc,
  findCharacterByName,
  listCharactersByOwner,
  upsertUserFromAuth,
} from '../db/supabaseRepo.js';

interface AuthedRequest extends Request {
  userProfile?: UserProfile;
}

async function requireSupabaseUser(req: AuthedRequest, res: Response, next: NextFunction): Promise<void> {
  const authHeader = req.headers.authorization;
  const accessToken = authHeader?.startsWith('Bearer ') ? authHeader.slice(7).trim() : undefined;
  if (!accessToken) {
    res.status(401).json({ error: '請先登入冒險者帳號。', code: 'auth/missing-token' });
    return;
  }

  let decoded: { uid: string; email?: string; name?: string };
  try {
    decoded = await verifySupabaseAccessToken(accessToken);
  } catch (err: unknown) {
    const e = err as { code?: string; message?: string };
    console.error('[auth/requireSupabaseUser] token verify failed:', {
      path: req.path,
      code: e?.code,
      message: e?.message,
    });
    res.status(401).json({
      error: '登入憑證無效或已過期，請重新登入。',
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
    if (profile.isBanned) {
      res.status(403).json({ error: `此帳號已被封鎖：${profile.banReason || '違反遊戲規章'}` });
      return;
    }
    req.userProfile = profile;
    next();
  } catch (err: unknown) {
    console.error('[auth/requireSupabaseUser] Supabase profile lookup failed:', {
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

export function createAuthRouter(): Router {
  const router = Router();

  router.get('/config', (_req: Request, res: Response) => {
    const supabaseUrl = process.env.SUPABASE_URL?.trim() ?? '';
    const supabaseAnonKey =
      process.env.SUPABASE_ANON_KEY?.trim() || process.env.SUPABASE_PUBLISHABLE_KEY?.trim() || '';
    res.json({
      supabaseUrl,
      supabaseAnonKey,
    });
  });

  router.post('/register', async (req: Request, res: Response) => {
    try {
      const email = String(req.body?.email ?? '').trim().toLowerCase();
      const password = String(req.body?.password ?? '');
      const displayName = String(req.body?.displayName ?? '').trim().slice(0, 32);

      if (!email || !email.includes('@') || email.length > 160) {
        res.status(400).json({ error: '請輸入有效的 Email 信箱。' });
        return;
      }
      if (password.length < 6 || password.length > 128) {
        res.status(400).json({ error: '密碼長度需為 6~128 字元。' });
        return;
      }

      const db = getSupabaseAdmin();
      const name = displayName || email.split('@')[0] || '冒險者';
      const { data, error } = await db.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
        user_metadata: {
          name,
          display_name: name,
        },
      });

      if (error || !data?.user) {
        const msg = String(error?.message ?? '');
        if (msg.toLowerCase().includes('already') || msg.toLowerCase().includes('exists')) {
          res.status(409).json({ error: '此 Email 已經註冊，請直接登入。' });
          return;
        }
        res.status(400).json({ error: msg || '帳號註冊失敗，請稍後再試。' });
        return;
      }

      const profile = await upsertUserFromAuth({
        uid: data.user.id,
        email: data.user.email ?? email,
        name,
      });

      res.status(201).json({ ok: true, user: profile });
    } catch (err) {
      console.error('[auth/register]', err);
      res.status(500).json({ error: '帳號註冊失敗，請稍後再試。' });
    }
  });

  router.post('/session', requireSupabaseUser, async (req: AuthedRequest, res: Response) => {
    try {
      const profile = req.userProfile!;
      let characters = await listCharactersByOwner(profile.uid);
      // Auto-create a starter Lv.5 Knight on first sign-in so players can jump right in!
      if (characters.length === 0) {
        const baseName = (profile.displayName || '亞丁勇者').replace(/\s+/g, '').slice(0, 8) || '亞丁勇者';
        const suffix = profile.uid.slice(0, 3);
        const existing = await findCharacterByName(baseName);
        const charName = existing ? `${baseName}_${suffix}` : baseName;
        const starter = await createCharacterDoc({
          ownerId: profile.uid,
          ownerEmail: profile.email,
          name: charName,
          classType: 'knight',
          level: 5,
          gold: 5000,
        });
        characters = [starter];
      }
      res.json({ user: profile, characters });
    } catch (err) {
      console.error('[auth/session]', err);
      res.status(500).json({ error: '初始化冒險者資料失敗，請稍後再試。' });
    }
  });

  router.get('/characters', requireSupabaseUser, async (req: AuthedRequest, res: Response) => {
    try {
      const characters = await listCharactersByOwner(req.userProfile!.uid);
      res.json({ user: req.userProfile, characters });
    } catch (err) {
      console.error('[auth/characters GET]', err);
      res.status(500).json({ error: '無法載入角色列表。' });
    }
  });

  router.post('/characters', requireSupabaseUser, async (req: AuthedRequest, res: Response) => {
    try {
      const profile = req.userProfile!;
      const existingChars = await listCharactersByOwner(profile.uid);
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
      if (await findCharacterByName(name)) {
        res.status(409).json({ error: '角色名稱已被使用，請換一個名稱。' });
        return;
      }

      const character = await createCharacterDoc({
        ownerId: profile.uid,
        ownerEmail: profile.email,
        name,
        classType,
        level: 1,
        gold: 3000,
      });
      res.status(201).json({ character });
    } catch (err) {
      console.error('[auth/characters POST]', err);
      res.status(500).json({ error: '建立角色失敗。' });
    }
  });

  return router;
}
