import type { Server } from 'socket.io';
import type { ClientToServerEvents, ServerToClientEvents } from '@lineage/shared';
import { verifySupabaseAccessToken } from '../auth/supabaseAuth.js';
import { upsertUserFromAuth } from '../db/supabaseRepo.js';
import type { GameWorld } from '../game/GameWorld.js';

export function attachGameSocket(
  io: Server<ClientToServerEvents, ServerToClientEvents>,
  world: GameWorld,
): void {
  io.on('connection', (socket) => {
    socket.on('auth:join', async (payload, cb) => {
      let decoded: { uid: string; email?: string; name?: string };
      try {
        decoded = await verifySupabaseAccessToken(String(payload?.idToken ?? '').trim());
      } catch (err: unknown) {
        const e = err as { code?: string; message?: string };
        console.error('[gameSocket/auth:join] verifySupabaseAccessToken failed:', { code: e?.code, message: e?.message });
        cb?.({ ok: false, error: '登入憑證無效或已過期，請重新登入。' });
        return;
      }

      try {
        const profile = await upsertUserFromAuth({
          uid: decoded.uid,
          email: decoded.email,
          name: decoded.name,
        });
        if (!profile || profile.isBanned) {
          cb?.({ ok: false, error: `帳號無法使用或已被封鎖：${profile?.banReason || '違反遊戲規章'}` });
          return;
        }
        const res = await world.joinPlayer(socket, decoded.uid, String(payload.characterId));
        cb?.(res);
      } catch (err: unknown) {
        console.error('[gameSocket/auth:join] joinPlayer/Supabase failed:', { uid: decoded.uid, err });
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

    socket.on('player:polymorph', (payload) => {
      const p = world.getPlayerBySocket(socket.id);
      if (!p) return;
      world.handlePolymorph(p, payload.polyId, payload.scrollItemId);
    });

    socket.on('player:bookmarkAdd', (payload) => {
      const p = world.getPlayerBySocket(socket.id);
      if (!p) return;
      world.handleBookmarkAdd(p, String(payload?.name ?? ''));
    });

    socket.on('player:bookmarkDelete', (payload) => {
      const p = world.getPlayerBySocket(socket.id);
      if (!p) return;
      world.handleBookmarkDelete(p, String(payload?.bookmarkId ?? ''));
    });

    socket.on('player:teleportBookmark', (payload) => {
      const p = world.getPlayerBySocket(socket.id);
      if (!p) return;
      world.handleTeleportBookmark(p, String(payload?.bookmarkId ?? ''), payload?.scrollItemId);
    });

    socket.on('player:redeemExp', (payload) => {
      const p = world.getPlayerBySocket(socket.id);
      if (!p) return;
      world.handleRedeemExp(p, String(payload?.npcId ?? ''));
    });

    socket.on('player:setPssConfig', (payload) => {
      const p = world.getPlayerBySocket(socket.id);
      if (!p) return;
      world.handleSetPssConfig(p, payload ?? {});
    });

    socket.on('player:allocateStat', (payload) => {
      const p = world.getPlayerBySocket(socket.id);
      if (!p) return;
      world.handleAllocateStat(p, payload.stat);
    });

    socket.on('player:repairWeapon', (payload) => {
      const p = world.getPlayerBySocket(socket.id);
      if (!p) return;
      world.handleRepairWeapon(p, payload?.whetstoneItemId, payload?.weaponItemId);
    });

    // Phase 2: Face-to-Face Trade
    socket.on('trade:request', (payload) => {
      const p = world.getPlayerBySocket(socket.id);
      if (!p) return;
      world.tradeManager.requestTrade(p, String(payload?.targetCharId ?? ''));
    });
    socket.on('trade:respond', (payload) => {
      const p = world.getPlayerBySocket(socket.id);
      if (!p) return;
      world.tradeManager.respondTrade(p, String(payload?.fromCharId ?? ''), Boolean(payload?.accept));
    });
    socket.on('trade:addItem', (payload) => {
      const p = world.getPlayerBySocket(socket.id);
      if (!p) return;
      world.tradeManager.addItem(p, String(payload?.inventoryItemId ?? ''), Number(payload?.quantity ?? 1));
    });
    socket.on('trade:removeItem', (payload) => {
      const p = world.getPlayerBySocket(socket.id);
      if (!p) return;
      world.tradeManager.removeItem(p, String(payload?.inventoryItemId ?? ''));
    });
    socket.on('trade:setGold', (payload) => {
      const p = world.getPlayerBySocket(socket.id);
      if (!p) return;
      world.tradeManager.setGold(p, Number(payload?.gold ?? 0));
    });
    socket.on('trade:lock', () => {
      const p = world.getPlayerBySocket(socket.id);
      if (!p) return;
      world.tradeManager.lock(p);
    });
    socket.on('trade:confirm', () => {
      const p = world.getPlayerBySocket(socket.id);
      if (!p) return;
      void world.tradeManager.confirm(p);
    });
    socket.on('trade:cancel', () => {
      const p = world.getPlayerBySocket(socket.id);
      if (!p) return;
      world.tradeManager.cancel(p);
    });

    // Phase 2: Account-Shared Dwarf Warehouse
    socket.on('warehouse:open', () => {
      const p = world.getPlayerBySocket(socket.id);
      if (!p) return;
      void world.warehouseManager.open(p);
    });
    socket.on('warehouse:deposit', (payload) => {
      const p = world.getPlayerBySocket(socket.id);
      if (!p) return;
      void world.warehouseManager.deposit(p, payload ?? {});
    });
    socket.on('warehouse:withdraw', (payload) => {
      const p = world.getPlayerBySocket(socket.id);
      if (!p) return;
      void world.warehouseManager.withdraw(p, payload ?? {});
    });

    // Phase 2: Party System
    socket.on('party:invite', (payload) => {
      const p = world.getPlayerBySocket(socket.id);
      if (!p) return;
      world.partyManager.invite(p, String(payload?.targetCharId ?? ''));
    });
    socket.on('party:respond', (payload) => {
      const p = world.getPlayerBySocket(socket.id);
      if (!p) return;
      world.partyManager.respond(p, String(payload?.fromCharId ?? ''), Boolean(payload?.accept));
    });
    socket.on('party:leave', () => {
      const p = world.getPlayerBySocket(socket.id);
      if (!p) return;
      world.partyManager.leave(p);
    });
    socket.on('party:kick', (payload) => {
      const p = world.getPlayerBySocket(socket.id);
      if (!p) return;
      world.partyManager.kick(p, String(payload?.targetCharId ?? ''));
    });
    socket.on('party:setLootMode', (payload) => {
      const p = world.getPlayerBySocket(socket.id);
      if (!p) return;
      world.partyManager.setLootMode(p, payload.lootMode);
    });

    // Phase 2: Blood Pledge System
    socket.on('pledge:open', () => {
      const p = world.getPlayerBySocket(socket.id);
      if (!p) return;
      void world.pledgeManager.sendPledgeState(p);
    });
    socket.on('pledge:create', (payload) => {
      const p = world.getPlayerBySocket(socket.id);
      if (!p) return;
      void world.pledgeManager.create(p, String(payload?.name ?? ''), String(payload?.emblem ?? ''));
    });
    socket.on('pledge:invite', (payload) => {
      const p = world.getPlayerBySocket(socket.id);
      if (!p) return;
      void world.pledgeManager.invite(p, String(payload?.targetName ?? ''));
    });
    socket.on('pledge:respond', (payload) => {
      const p = world.getPlayerBySocket(socket.id);
      if (!p) return;
      void world.pledgeManager.respond(p, String(payload?.pledgeId ?? ''), Boolean(payload?.accept));
    });
    socket.on('pledge:leave', () => {
      const p = world.getPlayerBySocket(socket.id);
      if (!p) return;
      void world.pledgeManager.leave(p);
    });
    socket.on('pledge:kick', (payload) => {
      const p = world.getPlayerBySocket(socket.id);
      if (!p) return;
      void world.pledgeManager.kick(p, String(payload?.targetCharId ?? ''));
    });
    socket.on('pledge:setRank', (payload) => {
      const p = world.getPlayerBySocket(socket.id);
      if (!p) return;
      void world.pledgeManager.setRank(p, String(payload?.targetCharId ?? ''), payload.rank);
    });
    socket.on('pledge:disband', () => {
      const p = world.getPlayerBySocket(socket.id);
      if (!p) return;
      void world.pledgeManager.disband(p);
    });
    socket.on('pledge:deposit', (payload) => {
      const p = world.getPlayerBySocket(socket.id);
      if (!p) return;
      void world.pledgeManager.deposit(p, payload ?? {});
    });
    socket.on('pledge:withdraw', (payload) => {
      const p = world.getPlayerBySocket(socket.id);
      if (!p) return;
      void world.pledgeManager.withdraw(p, payload ?? {});
    });
    socket.on('pledge:declareWar', (payload) => {
      const p = world.getPlayerBySocket(socket.id);
      if (!p) return;
      void world.pledgeManager.declareWar(p, String(payload?.targetPledgeId ?? ''));
    });
    socket.on('pledge:endWar', (payload) => {
      const p = world.getPlayerBySocket(socket.id);
      if (!p) return;
      void world.pledgeManager.endWar(p, String(payload?.targetPledgeId ?? ''));
    });

    // Phase 3: Portals, Elf Elements, Pets, Stalls, Global Exchange & Castle Siege
    socket.on('portal:enter', (payload) => {
      const p = world.getPlayerBySocket(socket.id);
      if (!p) return;
      world.handleEnterPortal(p, String(payload?.portalId ?? ''));
    });
    socket.on('elf:chooseElement', (payload) => {
      const p = world.getPlayerBySocket(socket.id);
      if (!p) return;
      world.handleChooseElfElement(p, payload.element);
    });
    socket.on('pet:tame', (payload) => {
      const p = world.getPlayerBySocket(socket.id);
      if (!p) return;
      world.handleUseItem(p, {
        inventoryItemId: payload?.whistleItemId,
        itemTemplateId: 'item_pet_whistle',
        targetId: String(payload?.monsterId ?? ''),
      });
    });
    socket.on('pet:command', (payload) => {
      const p = world.getPlayerBySocket(socket.id);
      if (!p) return;
      world.petManager.setCommand(p, payload.command, payload?.petId);
    });
    socket.on('pet:feed', (payload) => {
      const p = world.getPlayerBySocket(socket.id);
      if (!p) return;
      void world.petManager.feedPet(p, payload?.petId, payload?.foodItemId);
    });
    socket.on('pet:dismiss', (payload) => {
      const p = world.getPlayerBySocket(socket.id);
      if (!p) return;
      void world.petManager.dismissPet(p, String(payload?.petId ?? ''));
    });
    socket.on('stall:open', (payload) => {
      const p = world.getPlayerBySocket(socket.id);
      if (!p) return;
      world.marketManager.openStall(p, String(payload?.title ?? ''), payload?.items ?? []);
    });
    socket.on('stall:close', () => {
      const p = world.getPlayerBySocket(socket.id);
      if (!p) return;
      world.marketManager.closeStall(p);
    });
    socket.on('stall:view', (payload) => {
      const p = world.getPlayerBySocket(socket.id);
      if (!p) return;
      world.marketManager.viewStall(p, String(payload?.sellerCharId ?? ''));
    });
    socket.on('stall:buy', (payload) => {
      const p = world.getPlayerBySocket(socket.id);
      if (!p) return;
      void world.marketManager.buyFromStall(
        p,
        String(payload?.sellerCharId ?? ''),
        String(payload?.inventoryItemId ?? ''),
        Number(payload?.quantity ?? 1),
      );
    });
    socket.on('market:list', (payload) => {
      const p = world.getPlayerBySocket(socket.id);
      if (!p) return;
      void world.marketManager.listMarket(p, payload);
    });
    socket.on('market:create', (payload) => {
      const p = world.getPlayerBySocket(socket.id);
      if (!p) return;
      void world.marketManager.createListing(
        p,
        String(payload?.inventoryItemId ?? ''),
        Number(payload?.quantity ?? 1),
        Number(payload?.price ?? 100),
      );
    });
    socket.on('market:buy', (payload) => {
      const p = world.getPlayerBySocket(socket.id);
      if (!p) return;
      void world.marketManager.buyListing(p, String(payload?.listingId ?? ''));
    });
    socket.on('market:cancel', (payload) => {
      const p = world.getPlayerBySocket(socket.id);
      if (!p) return;
      void world.marketManager.cancelListing(p, String(payload?.listingId ?? ''));
    });
    socket.on('siege:attackStructure', (payload) => {
      const p = world.getPlayerBySocket(socket.id);
      if (!p) return;
      void world.siegeManager.attackStructure(p, payload.castleId, payload.target);
    });
    socket.on('siege:captureCrown', (payload) => {
      const p = world.getPlayerBySocket(socket.id);
      if (!p) return;
      void world.siegeManager.captureCrown(p, payload.castleId);
    });
    socket.on('siege:setTax', (payload) => {
      const p = world.getPlayerBySocket(socket.id);
      if (!p) return;
      void world.siegeManager.setTaxRate(p, payload.castleId, Number(payload?.taxRate ?? 5));
    });
    socket.on('siege:withdrawTreasury', (payload) => {
      const p = world.getPlayerBySocket(socket.id);
      if (!p) return;
      void world.siegeManager.withdrawTreasury(p, payload.castleId);
    });

    // Phase 4: In-Game Mailbox
    socket.on('mail:list', () => {
      const p = world.getPlayerBySocket(socket.id);
      if (!p) return;
      void world.mailManager.syncMails(p);
    });
    socket.on('mail:claim', (payload) => {
      const p = world.getPlayerBySocket(socket.id);
      if (!p) return;
      void world.mailManager.claimMail(p, String(payload?.mailId ?? ''));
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
