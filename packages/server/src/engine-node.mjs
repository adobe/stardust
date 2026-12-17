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
// The engine on a Node host (engine.mjs): Pi's version (one stored file per minor version: a minor version cannot read another's
// conversations) and its SQLite storage, resolved from this package (where Pi is installed), so the host never imports Pi itself.
// Kept apart from engine.mjs so a Worker's bundle never sees node:sqlite.
import { createRequire } from 'node:module';
export const piVersion = () => createRequire(import.meta.url)('@earendil-works/pi-durable/package.json').version;
export async function nodeStorage(file) { const { openNodeSqliteStorage } = await import('@earendil-works/pi-durable/storage/sqlite/node'); return openNodeSqliteStorage(file); }
// the same, with the SQL it is kept in (for createEngine's database, which deletes a conversation's rows): { storage, database }
export async function nodeStore(file) { const [{ openNodeSqliteDatabase }, { SqliteStorage }] = await Promise.all([import('@earendil-works/pi-durable/storage/sqlite/node'), import('@earendil-works/pi-durable/storage/sqlite')]);
  const database = await openNodeSqliteDatabase(file); return { storage: await SqliteStorage.open(database), database }; }
