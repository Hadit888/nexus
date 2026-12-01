import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { cleanDatabaseUrl, fileStore, openStore, postgresStore } from '../demo/store.mjs';

const book = { market: { block: 1 }, history: [{ at: 1, block: 1 }] };

test('Plik: brak ledgera daje null, zapis i odczyt zwracają ten sam stan', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'nexus-store-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const store = fileStore(join(dir, 'nested'));
  assert.equal(await store.load(), null);
  await store.save(book);
  assert.deepEqual(await store.load(), book);
  assert.equal(statSync(join(dir, 'nested', 'base-paper-v1.json')).mode & 0o077, 0);
});

test('Plik: uszkodzony ledger zgłasza błąd zamiast cichego nadpisania', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'nexus-store-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  writeFileSync(join(dir, 'base-paper-v1.json'), '{"history":"x"}');
  await assert.rejects(fileStore(dir).load(), /Invalid paper ledger/);
  writeFileSync(join(dir, 'base-paper-v1.json'), 'nie json');
  await assert.rejects(fileStore(dir).load());
});

function fakePool() {
  const calls = [];
  let saved = null;
  return {
    calls,
    async query(text, params = []) {
      calls.push({ text, params });
      if (text.startsWith('SELECT')) return { rows: saved ? [{ book: JSON.parse(saved) }] : [] };
      if (text.startsWith('INSERT')) saved = params[1];
      return { rows: [] };
    }
  };
}

test('Postgres: tworzy tabelę, zapisuje przez upsert i odczytuje stan', async () => {
  const pool = fakePool();
  const store = await postgresStore(pool);
  assert.match(pool.calls[0].text, /CREATE TABLE IF NOT EXISTS nexus_ledger/);
  assert.equal(await store.load(), null);
  await store.save(book);
  assert.deepEqual(await store.load(), book);
  const insert = pool.calls.find(call => call.text.startsWith('INSERT'));
  assert.match(insert.text, /ON CONFLICT \(id\) DO UPDATE/);
  assert.equal(insert.params[0], 'base-paper-v1');
});

test('Postgres: błąd zapisu jest przekazany dalej, a stan w bazie się nie zmienia', async () => {
  const pool = fakePool();
  const store = await postgresStore(pool);
  await store.save(book);
  const failing = { query: async text => { if (text.startsWith('INSERT')) throw Error('db down'); return pool.query(text); } };
  const broken = await postgresStore(failing);
  await assert.rejects(broken.save({ ...book, history: [] }), /db down/);
  assert.deepEqual(await store.load(), book);
});

test('openStore bez DATABASE_URL używa pliku', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'nexus-store-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const store = await openStore({ dir, databaseUrl: undefined });
  assert.equal(store.kind, 'file');
  await store.save(book);
  assert.equal(JSON.parse(readFileSync(join(dir, 'base-paper-v1.json'), 'utf8')).history.length, 1);
});

test('DATABASE_URL: wybacza psql, cudzysłowy i spacje, a błędny zapis odrzuca bez ujawniania wartości', () => {
  const url = 'postgresql://u:secret@ep-x.neon.tech/db?sslmode=require';
  assert.equal(cleanDatabaseUrl(url), url);
  assert.equal(cleanDatabaseUrl(`  psql '${url}'\n`), url);
  assert.equal(cleanDatabaseUrl(`"${url}"`), url);
  for (const bad of ['base', 'psql', 'https://example.com', 'postgresql://', 'postgres://u:secret@/db'])
    assert.throws(() => cleanDatabaseUrl(bad), error => /must be a postgresql:\/\//.test(error.message) && !error.message.includes('secret'));
});
