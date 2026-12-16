/*
 * Copyright 2026 Adobe. All rights reserved.
 * This file is licensed to you under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License. You may obtain a copy
 * of the License at http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software distributed under
 * the License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR REPRESENTATIONS
 * OF ANY KIND, either express or implied. See the License for the specific language
 * governing permissions and limitations under the License.
 */
// The memory's database on a Node host (memorydb.mjs): a SQLite file through node:sqlite, with the calls a Worker's D1 binding has
// (prepare(sql).bind(...).run() / .all() / .first(), and batch([...]) in one transaction), so the memory reads and writes one way on both.
// Kept apart from memorydb.mjs so a Worker's bundle never sees node:sqlite. Opened on its first use, so a server that never remembers
// anything never loads SQLite. nodeDb(':memory:') is a database only for this process (tests).
export function nodeDb(file) {
  let raw = null; const open = () => { if (raw) return raw; const { DatabaseSync } = process.getBuiltinModule('node:sqlite'); raw = new DatabaseSync(file);
    if (file !== ':memory:') raw.exec('PRAGMA journal_mode = WAL'); raw.exec('PRAGMA busy_timeout = 3000'); return raw; };
  const val = (v) => (v === undefined ? null : typeof v === 'boolean' ? (v ? 1 : 0) : v);
  const prepare = (sql) => { let args = [];
    // prepared when run, as D1 does: a batch may create the table its next statement uses
    const call = (method) => open().prepare(sql)[method](...args.map(val));
    const s = { sql, bind: (...a) => { args = a; return s; },
      runNow: () => { const r = call('run'); return { meta: { changes: Number(r.changes || 0), last_row_id: Number(r.lastInsertRowid || 0) } }; },
      run: async () => s.runNow(), all: async () => ({ results: call('all') }), first: async () => call('get') ?? null };
    return s; };
  // every statement of a batch in one transaction, with no await between them: nothing else runs in the middle
  const batch = async (list) => { const db = open(); db.exec('BEGIN'); try { const out = list.map((s) => s.runNow()); db.exec('COMMIT'); return out; } catch (e) { db.exec('ROLLBACK'); throw e; } };
  return { prepare, batch, close: () => raw?.close() };
}
