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
// What each model call cost, for a host that traces requests (ctx.trace, set by a wrapper around the handler): nothing when none does.
export function noteLlm(ctx, m, effort) { if (!ctx?.trace || !m) return; ctx.trace.llm.push({ model: m.model, usage: m.usage, stop: m.stop ?? m.stop_reason, effort }); }
