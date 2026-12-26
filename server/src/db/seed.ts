import { hashPassword } from '../auth/token.js';
import {
  createAccount,
  createCharacter,
  findAccountByUsername,
  getServerConfigDb,
  insertEventLogDb,
  listCharactersByAccount,
  setServerConfigDb,
} from './repositories.js';
import { db } from './database.js';

export function seedDatabase(): void {
  // 1. Default hot-reload server config
  const configCount = (db.prepare('SELECT COUNT(*) AS cnt FROM server_config').get() as { cnt: number }).cnt;
  if (configCount === 0) {
    setServerConfigDb({
      expRate: 1.0,
      dropRate: 1.0,
      enchantBaseSuccessRate: 33,
    });
  } else {
    // Ensure all keys exist
    setServerConfigDb(getServerConfigDb());
  }

  // 2. Default GM account (gm / gm1234)
  let gmAcc = findAccountByUsername('gm');
  if (!gmAcc) {
    gmAcc = createAccount('gm', hashPassword('gm1234'), 'gm');
    createCharacter({
      accountId: gmAcc.id,
      name: '亞丁守護者GM',
      classType: 'royal',
      level: 20,
      gold: 99999,
      x: 16,
      y: 14,
    });
  }

  // 3. Default Player 1 (player1 / 123456)
  let p1 = findAccountByUsername('player1');
  if (!p1) {
    p1 = createAccount('player1', hashPassword('123456'), 'player');
  }
  if (listCharactersByAccount(p1.id).length === 0) {
    createCharacter({
      accountId: p1.id,
      name: '亞丁騎士',
      classType: 'knight',
      level: 5,
      gold: 5000,
      x: 16,
      y: 16,
    });
  }

  // 4. Default Player 2 (player2 / 123456)
  let p2 = findAccountByUsername('player2');
  if (!p2) {
    p2 = createAccount('player2', hashPassword('123456'), 'player');
  }
  if (listCharactersByAccount(p2.id).length === 0) {
    createCharacter({
      accountId: p2.id,
      name: '妖森精靈',
      classType: 'elf',
      level: 5,
      gold: 5000,
      x: 17,
      y: 16,
    });
  }

  const logCount = (db.prepare('SELECT COUNT(*) AS cnt FROM event_logs').get() as { cnt: number }).cnt;
  if (logCount === 0) {
    insertEventLogDb('system', '亞丁世界伺服器初始化完成，資料庫已就緒。');
  }
}
