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
// What the page says after a part was handed to Figma: what happened and, when Figma did not take it by itself, what to do next, from what
// the server knows (the paste was not allowed, the plugin is not running, Figma did not open, it is not this Mac's server). Words only,
// no host: the server sends them with its answer (figma/open), the page shows them; a click that seems to do nothing is never the answer.
//   result  the open's answer: { ready, pasted, count, live, plugin, why, file }
//   opts    { parts: how many were sent, pluginName: its name in Figma's menus, local: this server runs on the person's Mac, copied: the
//           part is on the clipboard (the page's own write, or this server's) }
// → { state: 'opened' | 'not-live' | 'paste' | 'failed', says, steps: [], needs: [] } (needs: paste, plugin, accessibility, figma, clipboard)
const ACCESS = /accessibility|assistive|not allowed|1002/i;
const plain = (why) => { const w = String(why || '');
  if (ACCESS.test(w)) return 'Stardust may not press keys or use menus on this Mac yet';
  if (/did not open/i.test(w)) return 'Figma Desktop did not open';
  if (/did not land/i.test(w)) return 'the paste did not land on the canvas';
  if (/not in front/i.test(w)) return 'Figma was not in front';
  if (/you left Figma/i.test(w)) return 'you left Figma before it was done';
  if (/clipboard/i.test(w)) return 'the part could not be put on the clipboard';
  if (/only with the local server|runs on a Mac/i.test(w)) return '';
  return w.slice(0, 120); };

export function handoffSaid(result = {}, { parts = 1, pluginName = 'Stardust', local = false, copied = true } = {}) {
  const r = result || {}; const n = Math.max(1, Number(parts) || 1); const count = Math.min(n, Math.max(0, Number(r.count) || 0)); const why = String(r.why || r.error || '');
  const startPlugin = `Start the ${pluginName} plugin in Figma (Plugins › Development › ${pluginName})`;
  if (r.pasted && r.live !== false) return { state: 'opened', says: n > 1 ? `Opened ${n} parts in Figma. Edits there show here.` : 'Opened in Figma. Edits there show here.', steps: [], needs: [] };
  if (r.pasted) return { state: 'not-live', says: n > 1 ? `Opened ${n} parts in Figma.` : 'Opened in Figma.', steps: [`${startPlugin}, so your edits there show here: it is not running.`], needs: ['plugin'] };
  const steps = []; const needs = []; const said = plain(why); const where = r.file?.name ? ` in “${String(r.file.name).slice(0, 60)}”` : ' in Figma';
  // in the order they are done: Figma open, its plugin running (so the paste is linked and the edits come back), then the paste
  if (/did not open/i.test(why)) { steps.push('Open Figma Desktop.'); needs.push('figma'); }
  // the plugin: known not to be running on this Mac's server; a server elsewhere cannot tell, so it is said as a thing to check
  const plugin = local ? r.plugin === false : true;
  if (plugin) { steps.push(`${startPlugin}${local ? ', so your edits come back here: it is not running.' : ', if it is not running, so your edits come back here.'}`); needs.push('plugin'); }
  if (copied && !/clipboard/i.test(why)) { steps.push(`${plugin ? 'Then press' : 'Press'} ⌘V${where}: the part is on the clipboard.`); needs.push('paste'); }
  else { steps.push('The part did not reach the clipboard: press the Figma button again.'); needs.push('clipboard'); }
  if (ACCESS.test(why)) { steps.push('To paste by itself next time, give the app that runs Stardust\'s server (Node, or the terminal it was started from) the Accessibility permission: System Settings › Privacy & Security › Accessibility.'); needs.push('accessibility'); }
  if (!local) steps.push('Figma opens and pastes by itself only with Stardust\'s server running on this Mac.');
  const says = count ? `Opened ${count} of ${n} parts in Figma${said ? `: ${said}` : ''}.` : !local && r.ready === false && !said ? 'Copied for Figma.' : `Figma did not take the part by itself${said ? `: ${said}` : ''}.`;
  return { state: copied ? 'paste' : 'failed', says, steps, needs };
}
// both readings of it, for a server that does not know whether the page's own copy went through (the page picks)
export const handoffBoth = (result, opts = {}) => ({ said: handoffSaid(result, { ...opts, copied: true }), saidNoCopy: handoffSaid(result, { ...opts, copied: false }) });
