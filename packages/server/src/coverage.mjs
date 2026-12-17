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
// A draft design system on its coverage (docs/REDESIGN.md, "Coverage"): every block on every page type, drawn with the draft, measured and
// pictured, so nothing is left in the old design; and checks in code, never a model's reading:
//   the system's own   its components' text on their ground (DESIGN.md's front matter: textColor on backgroundColor, 4.5:1 at least), the
//                      colours they name that the system does not define, and the stylesheets the draft adds against its own shapes (the
//                      corners and lifts DESIGN.md gives each role: design-pack.mjs roleFindings)
//   as drawn           measured in the board's frames (the overlay): each block decorated by the site's code, nothing spilling out sideways, its
//                      text readable on its ground; posted per page type and block, kept for the draft's version they were measured on
// Plain JavaScript (no Node or Worker dependency).
import { parsePack, frontMatterOf, shapesOf, roleFindings } from './design-pack.mjs';

const line = (s, n) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
// a colour as [r, g, b] (#rgb, #rrggbb, rgb()), else null
export function rgbOf(c) { const s = String(c || '').trim(); let m = /^#([0-9a-f]{3})$/i.exec(s); if (m) return [...m[1]].map((x) => parseInt(x + x, 16));
  m = /^#([0-9a-f]{6})([0-9a-f]{2})?$/i.exec(s); if (m) return [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16));
  m = /^rgba?\(([^)]+)\)$/i.exec(s); if (m) { const v = m[1].split(/[\s,/]+/).filter(Boolean).slice(0, 3).map(Number); return v.length === 3 && v.every(Number.isFinite) ? v : null; } return null; }
const lum = (rgb) => { const v = rgb.map((x) => { const s = x / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; }); return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]; };
// WCAG's contrast ratio of two colours, else null
export function contrast(a, b) { const x = rgbOf(a), y = rgbOf(b); if (!x || !y) return null; const p = lum(x), q = lum(y); return (Math.max(p, q) + 0.05) / (Math.min(p, q) + 0.05); }

// The checks a draft's own files answer: what to look at, each { what, where, says }
export function systemFindings(files = {}) {
  const pack = parsePack(new Map(Object.entries(files || {})), ''); const fm = frontMatterOf(pack.design?.frontMatter); const out = [];
  const colors = fm.colors && typeof fm.colors === 'object' ? fm.colors : {};
  // a reference ({colors.x}, or a token's path) resolved to a colour; undefined when it names none
  const resolve = (v) => { const s = String(v || '').trim(); const ref = /^\{([^}]+)\}$/.exec(s); if (!ref) return rgbOf(s) ? s : undefined; const [g, ...rest] = ref[1].split('.'); const k = rest.join('.');
    if (g === 'colors' && typeof colors[k] === 'string') return resolve(colors[k]); const t = pack.tokens.find((x) => x.path === ref[1] || x.path.endsWith(`.${k}`)); return t && rgbOf(t.value) ? t.value : undefined; };
  for (const [name, c] of Object.entries(fm.components && typeof fm.components === 'object' ? fm.components : {})) { if (!c || typeof c !== 'object') continue;
    for (const key of ['backgroundColor', 'textColor']) if (typeof c[key] === 'string' && resolve(c[key]) === undefined) out.push({ what: 'reference', where: name, says: `${name}'s ${key === 'textColor' ? 'text colour' : 'ground'} is ${c[key]}, which the system does not define` });
    const bg = resolve(c.backgroundColor), fg = resolve(c.textColor); if (bg && fg) { const r = contrast(fg, bg); if (r != null && r < 4.5) out.push({ what: 'contrast', where: name, says: `${name}'s text reads at ${r.toFixed(1)}:1 on its ground (4.5:1 needed)` }); } }
  // the stylesheets the draft adds, against its own shapes
  const shapes = shapesOf(pack); for (const [p, css] of Object.entries(files.__css || {})) for (const f of roleFindings(css, { shapes })) out.push({ what: 'shapes', where: p, says: line(f, 300) });
  return out.slice(0, 40);
}

// one measured cell as the overlay posts it: { type (a page type's name, or null for a block's own node), block, w, h, decorated, pictured, findings }
export function cellOf(x) { if (!x || typeof x !== 'object' || !/^[a-z0-9][a-z0-9-]{0,60}$/.test(x.block || '')) return null;
  const n = (v) => (Number.isFinite(+v) && +v >= 0 ? Math.round(Math.min(+v, 1e5)) : 0);
  return { type: x.type == null ? null : line(x.type, 60) || null, block: x.block, w: n(x.w), h: n(x.h), decorated: x.decorated !== false, pictured: x.pictured === true, findings: (Array.isArray(x.findings) ? x.findings : []).map((f) => line(f, 300)).filter(Boolean).slice(0, 8) }; }

// The coverage of a draft: every page type's blocks (its example's, from the site's map) as cells, each measured or not yet (on this
// version), the site's blocks on no page type (not covered), and the system's own findings. measured: { version, cells } as last posted.
export function coverageOf({ draft, types = [], siteBlocks = [], measured = null }) {
  const now = measured && measured.version === draft.version ? measured.cells || [] : []; const at = new Map(now.map((c) => [`${c.type ?? ''}|${c.block}`, c]));
  const rows = types.map((t) => ({ type: t.name, example: t.example, cells: (t.blocks || []).map((b) => { const m = at.get(`${t.name}|${b}`); return { block: b, measured: !!m, ...(m ? { w: m.w, h: m.h, decorated: m.decorated, pictured: m.pictured, findings: m.findings } : {}) }; }) }));
  const onTypes = new Set(types.flatMap((t) => t.blocks || [])); const uncovered = siteBlocks.filter((b) => !onTypes.has(b)).sort();
  const blocks = now.filter((c) => c.type == null);
  const system = systemFindings({ ...draft.files, __css: draft.css || {} });
  const cells = rows.flatMap((r) => r.cells); const findings = cells.reduce((k, c) => k + (c.findings?.length || 0) + (c.decorated === false ? 1 : 0), 0) + blocks.reduce((k, c) => k + c.findings.length, 0);
  return { version: draft.version, measuredOn: measured?.version ?? null, rows, blocks, uncovered, system,
    counts: { cells: cells.length, measured: cells.filter((c) => c.measured).length, findings, system: system.length, uncovered: uncovered.length } };
}
