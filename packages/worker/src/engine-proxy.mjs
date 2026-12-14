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
// The engine as a Worker's request sees it (engine-do.mjs holds it): the Durable Object's RPC methods, plain data in and out. Apart from
// the object's class, so the Worker's module loads where cloudflare:workers does not (Node tests).
export const engineProxy = (env) => { if (!env.SL_ENGINE_DO || env.SL_ENGINE === 'off') return null; const stub = env.SL_ENGINE_DO.getByName('stardust');
  return { start: (o) => stub.start(o), tools: (id) => stub.tools(id), partial: (id) => stub.partial(id), wait: (id) => stub.wait(id), answer: (c, id) => stub.answer(c, id), progress: (key, since) => stub.progress(key, since) }; };
