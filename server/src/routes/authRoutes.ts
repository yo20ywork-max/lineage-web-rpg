import { Router, type NextFunction, type Request, type Response } from 'express';
import { CLASSES, type ClassType, type UserProfile } from '@lineage/shared';
import {
  createCharacterDoc,
  findCharacterByName,
  isFirestoreQuotaLimited,
  listCharactersByOwner,
  upsertUserFromFirebase,
} from '../db/firestoreRepo.js';
import { adminAuth } from '../firebase.js';

interface AuthedRequest extends Request {
  userProfile?: UserProfile;
}

async function requireFirebaseUser(req: AuthedRequest, res: Response, next: NextFunction): Promise<void> {
  const authHeader = req.headers.authorization;
  const idToken = authHeader?.startsWith('Bearer ') ? authHeader.slice(7).trim() : undefined;
  if (!idToken) {
    res.status(401).json({ error: '請先使用 Google 帳號登入。', code: 'auth/missing-token' });
    return;
  }

  let decoded: { uid: string; email?: string; name?: string };
  try {
    decoded = await adminAuth.verifyIdToken(idToken);
  } catch (err: unknown) {
    const e = err as { code?: string; message?: string };
    console.error('[auth/requireFirebaseUser] verifyIdToken failed:', {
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
    const profile = await upsertUserFromFirebase({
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
    console.error('[auth/requireFirebaseUser] Firestore profile lookup failed:', {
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

  router.post('/session', requireFirebaseUser, async (req: AuthedRequest, res: Response) => {
    try {
      const profile = req.userProfile!;
      let characters = await listCharactersByOwner(profile.uid);
      // Never auto-create a phantom starter character when Firestore daily quota is exhausted
      if (characters.length === 0 && isFirestoreQuotaLimited()) {
        res.status(503).json({
          error:
            '資料庫免費方案今日配額已達上限（每日將於台灣時間下午 16:00 重置），暫時無法讀取角色資料。您原本的角色皆安全保存於雲端資料庫中，為避免產生重複臨時角色已暫停自動創角，請待配額重置或升級方案後再試。',
          code: 'db/quota-exhausted',
        });
        return;
      }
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

  router.get('/characters', requireFirebaseUser, async (req: AuthedRequest, res: Response) => {
    try {
      const characters = await listCharactersByOwner(req.userProfile!.uid);
      res.json({ user: req.userProfile, characters });
    } catch (err) {
      console.error('[auth/characters GET]', err);
      res.status(500).json({ error: '無法載入角色列表。' });
    }
  });

  router.post('/characters', requireFirebaseUser, async (req: AuthedRequest, res: Response) => {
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
