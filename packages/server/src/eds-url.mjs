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
// An Edge Delivery Services page's site from its preview or live host: <ref>--<site>--<org>.aem.page|live → { ref, site, org, doc }.
export function edsOf(url) { let u; try { u = new URL(url); } catch { return null; }
  const m = /^([a-z0-9-]+)--([a-z0-9-]+)--([a-z0-9-]+)\.aem\.(page|live)$/.exec(u.hostname); if (!m) return null;
  const doc = u.pathname.endsWith('/') ? `${u.pathname}index` : u.pathname.replace(/\.html$/, '');
  return { ref: m[1], site: m[2], org: m[3], doc }; }
