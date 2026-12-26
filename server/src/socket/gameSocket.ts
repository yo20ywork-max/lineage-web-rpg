import type { Server } from 'socket.io';
import type { ClientToServerEvents, ServerToClientEvents } from '@lineage/shared';
import { getUserProfile } from '../db/firestoreRepo.js';
import { adminAuth } from '../firebase.js';
import type { GameWorld } from '../game/GameWorld.js';

export function attachGameSocket(
  io: Server<ClientToServerEvents, ServerToClientEvents>,
  world: GameWorld,
): void {
  io.on('connection', (socket) => {
    socket.on('auth:join', async (payload, cb) => {
      let decoded: { uid: string; email?: string; name?: string };
      try {
        decoded = await adminAuth.verifyIdToken(String(payload?.idToken ?? '').trim());
      } catch (err: unknown) {
        const e = err as { code?: string; message?: string };
        console.error('[gameSocket/auth:join] verifyIdToken failed:', { code: e?.code, message: e?.message });
        cb?.({ ok: false, error: '登入憑證無效或已過期，請重新使用 Google 帳號登入。' });
        return;
      }

      try {
        const profile = await getUserProfile(decoded.uid);
        if (!profile || profile.isBanned) {
          cb?.({ ok: false, error: `帳號無法使用或已被封鎖：${profile?.banReason || '違反遊戲規章'}` });
          return;
        }
        const res = await world.joinPlayer(socket, decoded.uid, String(payload.characterId));
        cb?.(res);
      } catch (err: unknown) {
        console.error('[gameSocket/auth:join] joinPlayer/Firestore failed:', { uid: decoded.uid, err });
        cb?.({ ok: false, error: '伺服器資料庫暫時忙碌，請稍候數秒再重試。' });
      }
    });

    socket.on('player:move', (payload) => {
      const p = world.getPlayerBySocket(socket.id);
      if (!p) return;
      world.handleMove(p, Number(payload.targetX), Number(payload.targetY));
    });

    socket.on('player:attack', (payload) => {
      const p = world.getPlayerBySocket(socket.id);
      if (!p) return;
      world.handleAttackTarget(p, payload.targetType, String(payload.targetId));
    });

    socket.on('player:skill', (payload) => {
      const p = world.getPlayerBySocket(socket.id);
      if (!p) return;
      world.handleUseSkill(p, payload);
    });

    socket.on('player:useItem', (payload) => {
      const p = world.getPlayerBySocket(socket.id);
      if (!p) return;
      world.handleUseItem(p, payload);
    });

    socket.on('player:equip', (payload) => {
      const p = world.getPlayerBySocket(socket.id);
      if (!p) return;
      world.handleEquipItem(p, String(payload.inventoryItemId));
    });

    socket.on('player:enchant', (payload) => {
      const p = world.getPlayerBySocket(socket.id);
      if (!p) return;
      world.handleEnchantItem(p, String(payload.scrollItemId), String(payload.targetItemId));
    });

    socket.on('player:pickup', (payload) => {
      const p = world.getPlayerBySocket(socket.id);
      if (!p) return;
      world.handlePickup(p, String(payload.groundItemId));
    });

    socket.on('player:shopBuy', (payload) => {
      const p = world.getPlayerBySocket(socket.id);
      if (!p) return;
      world.handleShopBuy(p, String(payload.npcId), String(payload.itemTemplateId), Number(payload.quantity ?? 1));
    });

    socket.on('player:shopSell', (payload) => {
      const p = world.getPlayerBySocket(socket.id);
      if (!p) return;
      world.handleShopSell(p, String(payload.npcId), String(payload.inventoryItemId), Number(payload.quantity ?? 1));
    });

    socket.on('player:setAutoPotion', (payload) => {
      const p = world.getPlayerBySocket(socket.id);
      if (!p) return;
      world.handleSetAutoPotion(p, Boolean(payload.enabled), Number(payload.threshold));
    });

    socket.on('player:setHotbar', (payload) => {
      const p = world.getPlayerBySocket(socket.id);
      if (!p) return;
      world.handleSetHotbar(p, payload.hotbar);
    });

    socket.on('player:togglePvp', (payload) => {
      const p = world.getPlayerBySocket(socket.id);
      if (!p) return;
      world.handleTogglePvp(p, Boolean(payload.enabled));
    });

    socket.on('player:teleport', (payload) => {
      const p = world.getPlayerBySocket(socket.id);
      if (!p) return;
      world.handleTeleport(p, String(payload?.destinationId ?? ''));
    });

    socket.on('player:respawn', () => {
      const p = world.getPlayerBySocket(socket.id);
      if (!p) return;
      world.handleRespawn(p);
    });

    socket.on('chat:send', (payload) => {
      const p = world.getPlayerBySocket(socket.id);
      if (!p) return;
      world.handleChat(p, String(payload?.message ?? ''));
    });

    socket.on('disconnect', () => {
      world.handleDisconnect(socket.id);
    });
  });
}
