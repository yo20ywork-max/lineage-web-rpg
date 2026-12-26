import type { Server } from 'socket.io';
import type { ClientToServerEvents, ServerToClientEvents } from '@lineage/shared';
import { verifyToken } from '../auth/token.js';
import { findAccountById } from '../db/repositories.js';
import type { GameWorld } from '../game/GameWorld.js';

export function attachGameSocket(
  io: Server<ClientToServerEvents, ServerToClientEvents>,
  world: GameWorld,
): void {
  io.on('connection', (socket) => {
    socket.on('auth:join', (payload, cb) => {
      const verified = verifyToken(payload?.token);
      if (!verified) {
        cb?.({ ok: false, error: '登入憑證無效，請重新登入。' });
        return;
      }
      const acc = findAccountById(verified.accountId);
      if (!acc || acc.is_banned === 1) {
        cb?.({ ok: false, error: `帳號已被封鎖：${acc?.ban_reason || '違反遊戲規章'}` });
        return;
      }
      const res = world.joinPlayer(socket, acc.id, Number(payload.characterId));
      cb?.(res);
    });

    socket.on('player:move', (payload) => {
      const p = world.getPlayerBySocket(socket.id);
      if (!p) return;
      world.handleMove(p, Number(payload.targetX), Number(payload.targetY));
    });

    socket.on('player:attack', (payload) => {
      const p = world.getPlayerBySocket(socket.id);
      if (!p) return;
      world.handleAttackTarget(p, payload.targetType, payload.targetId);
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
      world.handleEquipItem(p, Number(payload.inventoryItemId));
    });

    socket.on('player:enchant', (payload) => {
      const p = world.getPlayerBySocket(socket.id);
      if (!p) return;
      world.handleEnchantItem(p, Number(payload.scrollItemId), Number(payload.targetItemId));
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
      world.handleShopSell(p, String(payload.npcId), Number(payload.inventoryItemId), Number(payload.quantity ?? 1));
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
