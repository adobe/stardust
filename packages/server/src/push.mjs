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
// A redesign's draft design system pushed (docs/REDESIGN.md, "Pushed"): what the design branch holds, and the prompt for the whole-site run.
//   designFiles   the draft's design/ (its files as kept), the CSS it drives as parts added to the site's stylesheets (its tokens' custom
//                 properties in styles/styles.css, then each stylesheet it adds), the approved examples as design/examples/<page type>.html
//   designPrompt  the prompt for a local agent with the stardust skills, filled with the project's facts (the site, the branch, the page types
//                 and their examples): the whole-site migration is a long task Stardust Live does not run itself (yet)
// Written by site-write.mjs writeDesign, from the extension's background (or a deployment's server).
import { draftCss, designName } from './draft.mjs';
import { slugify, designPathOk } from './site-write.mjs';

const line = (s, n) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
// a page type's file name in design/examples/
export const exampleFile = (type) => `design/examples/${slugify(type, 60) || 'page'}.html`;
// The files: [{ path, content, append }], each a path the push may write (site-write.mjs designFilesOk)
export function designFiles({ draft, examples = [] }) {
  const files = Object.entries(draft.files || {}).filter(([p]) => !p.startsWith('__') && designPathOk(`design/${p}`)).map(([p, content]) => ({ path: `design/${p}`, content: String(content), append: false }));
  // (the name goes into a comment of the site's stylesheets: cleaned here, whatever is stored, so that it can end no comment and start no rule)
  const said = `Stardust Live: the design system "${designName(draft.name) || 'A new direction'}", version ${Number(draft.version) || 1}`;
  // the tokens as the custom properties the site's CSS reads, then the draft's own part of the site's stylesheet
  const tokens = /^:root \{[\s\S]*?\n\}/m.exec(draftCss({ ...draft, css: {} }))?.[0] || '';
  const css = draft.css || {}; const styles = [tokens, css['styles/styles.css'] || ''].filter((x) => x.trim()).join('\n\n');
  if (styles) files.push({ path: 'styles/styles.css', content: `/* ${said} */\n${styles.trim()}\n`, append: true });
  for (const [p, t] of Object.entries(css)) if (p !== 'styles/styles.css' && String(t).trim()) files.push({ path: p, content: `/* ${said} */\n${String(t).trim()}\n`, append: true });
  const seen = new Set(); for (const ex of examples) { const path = exampleFile(ex.type); if (seen.has(path) || !ex.html) continue; seen.add(path); files.push({ path, content: `${String(ex.html).trim()}\n`, append: false }); }
  return files;
}
// the pull request's words
export function designBody({ draft, examples = [], site }) {
  return [`Stardust Live: the draft design system "${designName(draft.name) || 'A new direction'}" (version ${draft.version}), agreed in Stardust Live for ${site.org}/${site.site}.`, '',
    '- `design/`: the design system (DESIGN.md, tokens, contracts) as the draft has it.', '- `styles/` and block stylesheets: the CSS it drives, added after the site\'s own, each part marked.',
    examples.length ? `- \`design/examples/\`: the approved example of each page type: ${examples.map((e) => `${line(e.type, 60)} (${e.path})`).join(', ')}.` : '- No approved examples yet.', '',
    'Merging this is enough for a redesign of code only. Pages whose documents must change (blocks replaced or renamed, looks or section styles they must name) are migrated with the stardust skills: the prompt for that is in Stardust Live, with this design.'].join('\n');
}
// The prompt for the whole-site run, as DESIGNER.md gives it; setup: the install lines (a deployment may name its own)
export const DEFAULT_SETUP = 'Setup, once, in Claude Code: /plugin marketplace add adobe/skills, then /plugin install stardust@adobe-skills; the skills\n  also need the impeccable skill, Node 22+ and Playwright with Chromium.';
export function designPrompt({ siteUrl, org, site, branch, types = [], setup = DEFAULT_SETUP }) {
  const tl = types.length ? types.map((t) => `${line(t.name, 60)}: ${line(t.example, 200)}`).join(', ') : '(none chosen yet)';
  return `Apply an approved redesign to a whole website with the stardust skills.

${setup}

The site: ${siteUrl} (Edge Delivery: ${org}/${site}, content in DA at /${org}/${site}).
The approved design system: branch ${branch} of github.com/${org}/${site}, folder design/ (DESIGN.md, tokens,
contracts), with the CSS and blocks it drives.
Its page types, each with the page that stands for it: ${tl}.

1. Clone the repository at ${branch} into a new folder and work there.
2. Run stardust:prepare-migration for ${siteUrl}. Take design/ on the branch as the target design system: do not set a new
   direction; confirm the page types above and the module catalog against it. The page types' example pages were migrated and
   approved in Stardust Live (design/examples/<page type>.html on the branch): take them as the approved archetypes.
3. Run stardust:migrate for every page.
4. Run stardust:rollout to a separate site, never the original: ${org}/${site}-redesign (create it first if it does not
   exist). Preview only: never publish, never write the original site's DA or its main branch.
5. When done, list each page's preview address, the pages a gate refused and why, and what is left.`;
}
