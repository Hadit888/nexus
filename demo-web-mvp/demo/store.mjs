import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const ledgerId = 'base-paper-v1';
function checked(book) {
  if (!book?.market || !Array.isArray(book.history)) throw Error('Invalid paper ledger');
  return book;
}

// Local JSON file; default. Lost on hosts with an ephemeral disk (Render Free).
export function fileStore(dir) {
  mkdirSync(dir, { recursive: true });
  const file = join(dir, ledgerId + '.json');
  return {
    kind: 'file',
    async load() {
      try { return checked(JSON.parse(readFileSync(file, 'utf8'))); }
      catch (error) { if (error.code === 'ENOENT') return null; throw error; }
    },
    async save(book) {
      writeFileSync(file + '.tmp', JSON.stringify(book), { mode: 0o600 });
      renameSync(file + '.tmp', file);
    }
  };
}

// Postgres; survives restarts and redeploys. `pool` is any object with query(text, params).
export async function postgresStore(pool) {
  await pool.query('CREATE TABLE IF NOT EXISTS nexus_ledger (id text PRIMARY KEY, book jsonb NOT NULL, updated_at timestamptz NOT NULL DEFAULT now())');
  return {
    kind: 'postgres',
    async load() {
      const { rows } = await pool.query('SELECT book FROM nexus_ledger WHERE id = $1', [ledgerId]);
      return rows.length ? checked(rows[0].book) : null;
    },
    async save(book) {
      await pool.query(
        'INSERT INTO nexus_ledger (id, book) VALUES ($1, $2) ON CONFLICT (id) DO UPDATE SET book = EXCLUDED.book, updated_at = now()',
        [ledgerId, JSON.stringify(book)]);
    }
  };
}

// Forgives a pasted `psql '...'` command, quotes and spaces; never echoes the value (it holds a password).
export function cleanDatabaseUrl(raw) {
  const text = String(raw).trim().replace(/^psql\s+/i, '').trim().replace(/^(['"])(.*)\1$/s, '$2').trim();
  let url;
  try { url = new URL(text); } catch { url = null; }
  if (!url || !['postgres:', 'postgresql:'].includes(url.protocol) || !url.hostname)
    throw Error('DATABASE_URL must be a postgresql://user:password@host/dbname connection string');
  return text;
}

export async function openStore({ dir, databaseUrl }) {
  if (!databaseUrl) return fileStore(dir);
  databaseUrl = cleanDatabaseUrl(databaseUrl);
  // Imported only when DATABASE_URL is set, so file mode needs no installed dependencies.
  const { default: pg } = await import('pg');
  const pool = new pg.Pool({ connectionString: databaseUrl, max: 2 });
  pool.on('error', () => {});
  return postgresStore(pool);
}
