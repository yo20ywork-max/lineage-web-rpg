import { db } from './database.js';

export function initSchema(): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS accounts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'player',
      is_banned INTEGER NOT NULL DEFAULT 0,
      ban_reason TEXT,
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      last_login_at DATETIME
    );

    CREATE TABLE IF NOT EXISTS characters (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      account_id INTEGER NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
      name TEXT NOT NULL UNIQUE,
      class_type TEXT NOT NULL,
      level INTEGER NOT NULL DEFAULT 1,
      exp INTEGER NOT NULL DEFAULT 0,
      hp INTEGER NOT NULL,
      max_hp INTEGER NOT NULL,
      mp INTEGER NOT NULL,
      max_mp INTEGER NOT NULL,
      gold INTEGER NOT NULL DEFAULT 500,
      alignment INTEGER NOT NULL DEFAULT 0,
      pos_x REAL NOT NULL DEFAULT 16,
      pos_y REAL NOT NULL DEFAULT 16,
      auto_potion_enabled INTEGER NOT NULL DEFAULT 1,
      auto_potion_threshold INTEGER NOT NULL DEFAULT 60,
      hotbar_json TEXT NOT NULL DEFAULT '[]',
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS inventory_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      character_id INTEGER NOT NULL REFERENCES characters(id) ON DELETE CASCADE,
      item_template_id TEXT NOT NULL,
      quantity INTEGER NOT NULL DEFAULT 1,
      enchant_level INTEGER NOT NULL DEFAULT 0,
      is_equipped INTEGER NOT NULL DEFAULT 0,
      equip_slot TEXT,
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS server_config (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS event_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      category TEXT NOT NULL,
      message TEXT NOT NULL,
      metadata_json TEXT,
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE INDEX IF NOT EXISTS idx_characters_account ON characters(account_id);
    CREATE INDEX IF NOT EXISTS idx_inventory_character ON inventory_items(character_id);
    CREATE INDEX IF NOT EXISTS idx_event_logs_created ON event_logs(created_at DESC);
  `);
}
