import { readdir, readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';

const here = dirname(fileURLToPath(import.meta.url));
export const supabaseDir = join(here, '..');
export const migrationsDir = join(supabaseDir, 'migrations');

export interface Db {
  readonly pg: PGlite;
  /** 1クエリ実行して行を返す */
  query<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<T[]>;
  /** 複数文をまとめて実行 */
  exec(sql: string): Promise<void>;
  /** ロール（と JWT の sub）を切り替える */
  as(role: 'anon' | 'authenticated' | 'service_role', userId?: string): Promise<void>;
  /** 付与した権限を捨てて superuser に戻る */
  asOwner(): Promise<void>;
  /** エラーになることを前提に実行し、メッセージを返す。成功したら null */
  failure(sql: string, params?: unknown[]): Promise<string | null>;
  close(): Promise<void>;
}

export async function migrationFiles(): Promise<string[]> {
  const entries = await readdir(migrationsDir);
  return entries.filter((name) => name.endsWith('.sql')).sort();
}

/**
 * bootstrap.sql → supabase/migrations/*.sql（ファイル名順）→ 任意で seed.sql を適用した DB を作る。
 * マイグレーションが素の PostgreSQL に適用できること自体が検証のひとつ。
 */
export async function createDb(options: { seed?: boolean } = {}): Promise<Db> {
  // pgcrypto（crypt/gen_salt/digest/gen_random_bytes）を使うため contrib をロードする
  const pg = await PGlite.create({ extensions: { pgcrypto } });

  const bootstrap = await readFile(join(supabaseDir, 'pglite', 'bootstrap.sql'), 'utf8');
  await pg.exec(bootstrap);

  for (const name of await migrationFiles()) {
    const sql = await readFile(join(migrationsDir, name), 'utf8');
    try {
      await pg.exec(sql);
    } catch (error) {
      throw new Error(`migration failed: ${name}\n${String(error)}`);
    }
  }

  if (options.seed === true) {
    const seed = await readFile(join(supabaseDir, 'seed.sql'), 'utf8');
    try {
      await pg.exec(seed);
    } catch (error) {
      throw new Error(`seed failed\n${String(error)}`);
    }
  }

  const db: Db = {
    pg,
    async query<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<T[]> {
      const result = await pg.query<T>(sql, params as never);
      return result.rows;
    },
    async exec(sql: string): Promise<void> {
      await pg.exec(sql);
    },
    async as(role, userId): Promise<void> {
      await pg.exec('reset role');
      await pg.query(`select set_config('request.jwt.claim.sub', $1, false)`, [userId ?? '']);
      await pg.query(`select set_config('request.jwt.claim.role', $1, false)`, [role]);
      await pg.exec(`set role ${role}`);
    },
    async asOwner(): Promise<void> {
      await pg.exec('reset role');
      await pg.query(`select set_config('request.jwt.claim.sub', $1, false)`, ['']);
      await pg.query(`select set_config('request.jwt.claim.role', $1, false)`, ['']);
    },
    async failure(sql, params): Promise<string | null> {
      try {
        await pg.query(sql, params as never);
        return null;
      } catch (error) {
        return error instanceof Error ? error.message : String(error);
      }
    },
    async close(): Promise<void> {
      await pg.close();
    },
  };

  return db;
}

/** 設計書 12.1 の12テーブル */
export const ALL_TABLES = [
  'stores',
  'store_members',
  'tournaments',
  'teams',
  'players',
  'stages',
  'groups',
  'group_teams',
  'boards',
  'matches',
  'rank_overrides',
  'result_logs',
  'participant_sessions',
  'pin_attempts',
  'pin_attempts_tournament',
  'group_boards',
  'rank_override_items',
] as const;

/** 公開ビュー（12.5 / 13.4） */
export const PUBLIC_VIEWS = [
  'public_tournaments',
  'public_teams',
  'public_players',
  'public_stages',
  'public_groups',
  'public_group_teams',
  'public_boards',
  'public_matches',
  'public_rank_overrides',
] as const;

/** anon（参加者）が EXECUTE を持つ公開RPC（設計書 12.5）。これ以外の public 関数は anon 実行不可 */
export const ANON_RPCS = [
  'verify_pin(text, text, text)',
  'select_participant_team(text, uuid, uuid)',
  'start_match(uuid, int, text)',
  'submit_match_result(uuid, int, int, int, text)',
] as const;

/** 公開してはいけない列（12.5） */
export const PRIVATE_COLUMNS = [
  'pin_hash',
  'screen_token',
  'private_note',
  'edit_token_hash',
] as const;
