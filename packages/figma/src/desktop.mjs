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
// Stardust — refine in Figma, the local part (README.md). The comment card's Figma tool hands the rewritten payload here;
// this Mac puts it on the clipboard as HTML, brings Figma Desktop forward on the file where the plugin runs, has the plugin
// clear its selection (a paste into a selected frame would nest the part), and presses ⌘V. The keystroke needs the
// Accessibility permission for the app that started the server; without it Figma still comes forward, ready for a ⌘V.
// Node only (child processes): server.mjs routes figma/open here, the shared handlers never import it.
import { execFile } from 'node:child_process'; import { writeFile, unlink } from 'node:fs/promises'; import os from 'node:os'; import path from 'node:path';

const run = (cmd, args, input) => new Promise((resolve) => { const p = execFile(cmd, args, { timeout: 8000 }, (e, out, err) => resolve({ ok: !e, out: String(out || '').trim(), err: String(err || e?.message || '').trim() })); if (input != null) p.stdin.end(input); });
const jxa = (src) => run('osascript', ['-l', 'JavaScript', '-e', src]);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
// Figma's file window: its largest (full screen, a bar along the top is a window of its own and can come first)
const FIGMA_WINDOW = "Application('System Events').processes['Figma'].windows().sort((a, b) => b.size()[0] * b.size()[1] - a.size()[0] * a.size()[1])[0]";

async function clipboard(html, text) {
  const f = path.join(os.tmpdir(), `sl-figma-${process.pid}-${Date.now()}.html`); await writeFile(f, html);
  const r = await jxa(`ObjC.import('AppKit'); const s = $.NSString.stringWithContentsOfFileEncodingError(${JSON.stringify(f)}, $.NSUTF8StringEncoding, null);
    const pb = $.NSPasteboard.generalPasteboard; pb.clearContents; pb.setStringForType(s, $.NSPasteboardTypeHTML); pb.setStringForType($(${JSON.stringify(text)}), $.NSPasteboardTypeString); 'ok'`);
  unlink(f).catch(() => {}); return r.ok && r.out === 'ok'; }

const figmaInFront = async () => /figma/i.test((await jxa(`Application('System Events').processes.whose({ frontmost: true })[0].name()`)).out);
async function untilFront(ms) { const t = Date.now(); while (Date.now() - t < ms) { if (await figmaInFront()) return true; await wait(150); } return false; }
// Getting Figma in front. With the plugin running, its file is open: the app comes forward (the figma:// link reloads the
// file, and a ⌘V during the reload is lost). Without the plugin, or when a paste didn't land, the link opens the file.
async function bringForward(file, viaLink) {
  if (viaLink && file?.key) { await run('open', [`figma://file/${file.key}`]); if (await untilFront(4000)) { await wait(2500); return 'file'; } } // the file loads
  if (await figmaInFront()) return 'app';
  // coming from another app: the window takes a moment to take clicks and menus after it is in front (a paste right away was lost)
  await run('open', ['-a', 'Figma']); if (!(await untilFront(2500))) return null; await wait(350); return 'app'; }

// A web panel (the plugin's) can hold the keyboard, and Edit → Paste then goes to it. A real right-click on the canvas
// gives the keyboard back without drawing anything (a left click draws when a frame or shape tool is active); Escape closes
// its menu. The bottom left of the canvas, clear of the panels and the toolbar; the pointer goes back where it was. A layer
// the click lands on is deselected by the plugin before the paste.
async function focusCanvas() { const w = await jxa(`const w = ${FIGMA_WINDOW}; JSON.stringify({ p: w.position(), s: w.size() })`); let b; try { b = JSON.parse(w.out); } catch { return false; }
  const x = b.p[0] + Math.max(360, Math.min(b.s[0] * 0.36, b.s[0] - 300)), y = b.p[1] + b.s[1] - 36;
  const r = await jxa(`ObjC.import('CoreGraphics'); const was = $.CGEventGetLocation($.CGEventCreate(null)); const at = $.CGPointMake(${x}, ${y});
    const ev = (t, p) => $.CGEventPost($.kCGHIDEventTap, $.CGEventCreateMouseEvent(null, t, p, $.kCGMouseButtonLeft));
    ev($.kCGEventMouseMoved, at); delay(0.05); $.CGEventPost($.kCGHIDEventTap, $.CGEventCreateMouseEvent(null, $.kCGEventRightMouseDown, at, $.kCGMouseButtonRight)); delay(0.05); $.CGEventPost($.kCGHIDEventTap, $.CGEventCreateMouseEvent(null, $.kCGEventRightMouseUp, at, $.kCGMouseButtonRight)); delay(0.25);
    Application('System Events').keyCode(53); delay(0.1); ev($.kCGEventMouseMoved, was); 'ok'`);
  return r.ok && r.out === 'ok'; }

// The layout: the page and Figma side by side in a macOS Split View, both full screen in a Space of
// their own (nothing behind them shows; the green button leaves it). The browser the card was used in (the app in front when
// the request comes) is tiled to the left from its green button's menu; macOS then offers the Space's other windows on the
// right, and the window list reports each where its thumbnail is: a click on Figma's puts it beside. Already side by side
// (both full screen): left as they are. Figma's UI is minimised (the file's name in a pill, the properties panel on the right
// while something is selected); the plugin zooms to the part once it is linked, so it fills the canvas.
// Minimised shows as an "Expand UI…" button in Figma's accessibility tree (View → Minimize UI is a toggle without a mark).
const BROWSER = /chrome|chromium|safari|arc|firefox|edge|brave|opera|vivaldi/i;
const uiMinimised = () => jxa(`${FIGMA_WINDOW}.entireContents().some((e) => { try { return /^Expand UI/.test(e.description()); } catch (x) { return false; } })`).then((r) => (r.ok ? r.out === 'true' : null)); // null: no Figma window on this Space
const frontApp = () => jxa(`Application('System Events').processes.whose({ frontmost: true })[0].name()`).then((r) => r.out);
// an app's front window (not a bubble or a popup: Chrome lists its zoom bubble as a window)
const frontWindow = (app) => `Application('System Events').processes[${JSON.stringify(app)}].windows().find((w) => { try { return w.subrole() === 'AXStandardWindow'; } catch (e) { return false; } })`;
const fullScreen = (app) => jxa(`const w = ${app === 'Figma' ? FIGMA_WINDOW : frontWindow(app)}; String(!!w && w.attributes['AXFullScreen'].value())`).then((r) => r.out === 'true');
// Figma's largest window on this Space, as the window list has it (its thumbnail while macOS offers windows to tile)
const figmaBox = () => jxa(`ObjC.import('CoreGraphics'); const l = ObjC.deepUnwrap(ObjC.castRefToObject($.CGWindowListCopyWindowInfo($.kCGWindowListOptionOnScreenOnly, 0))).filter((w) => w.kCGWindowOwnerName === 'Figma' && w.kCGWindowLayer === 0).map((w) => w.kCGWindowBounds).sort((a, b) => b.Width * b.Height - a.Width * a.Height); JSON.stringify(l[0] || null)`).then((r) => { try { return JSON.parse(r.out); } catch { return null; } });
// Figma's window on another Space, full screen: in the list of all windows, as tall as the screen and down to its bottom edge
const figmaAway = () => jxa(`ObjC.import('CoreGraphics'); ObjC.import('AppKit'); const h = $.NSScreen.screens.objectAtIndex(0).frame.size.height;
  const l = ObjC.deepUnwrap(ObjC.castRefToObject($.CGWindowListCopyWindowInfo($.kCGWindowListOptionAll, 0))).filter((w) => w.kCGWindowOwnerName === 'Figma' && w.kCGWindowLayer === 0).map((w) => w.kCGWindowBounds);
  String(l.some((b) => b.Height >= h - 40 && b.Y + b.Height >= h - 1))`).then((r) => r.out === 'true');
const click = (x, y) => jxa(`ObjC.import('CoreGraphics'); const was = $.CGEventGetLocation($.CGEventCreate(null)); const at = $.CGPointMake(${x}, ${y});
  const ev = (t, p) => $.CGEventPost($.kCGHIDEventTap, $.CGEventCreateMouseEvent(null, t, p, $.kCGMouseButtonLeft));
  ev($.kCGEventMouseMoved, at); delay(0.08); ev($.kCGEventLeftMouseDown, at); delay(0.05); ev($.kCGEventLeftMouseUp, at); delay(0.1); ev($.kCGEventMouseMoved, was); 'ok'`);
async function splitView(browser) {
  if (!BROWSER.test(browser || '')) return `no: ${browser || 'nothing'} in front`;
  if ((await fullScreen(browser)) && (await fullScreen('Figma'))) return 'kept';
  // full screen on its own (Figma left the Split View, or the designer went full screen): Figma is on another Space and tiling
  // can't reach it there, so the window goes back to the desktop first, where Figma is
  if (await fullScreen(browser)) { await jxa(`const w = ${frontWindow(browser)}; w.attributes['AXFullScreen'].value = false; 'ok'`);
    const t0 = Date.now(); while (Date.now() - t0 < 3000) { await wait(200); if (!(await fullScreen(browser)) && (await figmaBox())) break; } await wait(400); }
  // Figma full screen on its own (the Split View was left from the browser's side): its own View → Toggle Full Screen brings it
  // back to the desktop (its window can't be reached on another Space, only seen in the window list, as tall as the screen)
  if (!(await figmaBox()) && (await figmaAway())) { await jxa(`Application('System Events').processes['Figma'].menuBars[0].menuBarItems['View'].menus[0].menuItems['Toggle Full Screen'].click(); 'ok'`);
    const t0 = Date.now(); while (Date.now() - t0 < 4000) { await wait(200); if (await figmaBox()) break; } await wait(400);
    await jxa(`Application(${JSON.stringify(browser)}).activate(); 'ok'`); await wait(300); }
  const was = await figmaBox(); if (!was) return 'no: no Figma window on this Space'; // Figma comes forward as before
  const t = await jxa(`const w = ${frontWindow(browser)}; const b = w.buttons().find((x) => { try { return x.subrole() === 'AXFullScreenButton'; } catch (e) { return false; } });
    b.actions['AXShowMenu'].perform(); delay(0.4); b.uiElements[0].uiElements[0].menus[0].menuItems['Tile Window to Left of Screen'].click(); 'ok'`);
  if (t.out !== 'ok') { await jxa(`Application('System Events').keyCode(53); 'ok'`); return `no: tiling failed (${(t.err || t.out).slice(0, 120)})`; }
  // the windows on offer: Figma's shrinks to its thumbnail and settles
  let th = null, prev = null; const t0 = Date.now();
  while (Date.now() - t0 < 4000) { await wait(150); const b = await figmaBox(); if (b && b.Width < was.Width * 0.6 && prev && b.X === prev.X && b.Y === prev.Y && b.Width === prev.Width) { th = b; break; } prev = b; }
  if (th) { await click(Math.round(th.X + th.Width / 2), Math.round(th.Y + th.Height / 2)); const t1 = Date.now(); while (Date.now() - t1 < 3000) { if (await fullScreen('Figma')) return 'split'; await wait(200); } }
  // Figma wasn't offered, or didn't take its side: the browser's window leaves full screen
  await jxa(`const w = ${frontWindow(browser)}; w.attributes['AXFullScreen'].value = false; 'ok'`); return th ? `no: Figma not full screen after the click (${JSON.stringify(th)})` : `no: no thumbnail for Figma (last ${JSON.stringify(prev)}, was ${JSON.stringify(was)})`; }
async function minimiseUi(minimised) {
  let m = await minimised; if (m == null) m = await uiMinimised(); // Figma was on another Space: read again now that it is here
  if (m === false) { await jxa(`Application('System Events').processes['Figma'].menuBars[0].menuBarItems['View'].menus[0].menuItems['Minimize UI'].click(); 'ok'`); await wait(250); }
  return true; }

async function paste(checked) {
  if (!checked && !(await untilFront(1000))) { const front = await jxa(`Application('System Events').processes.whose({ frontmost: true })[0].name()`); return { pasted: false, why: `Figma is not in front (${front.out || front.err})` }; }
  // Figma's own Edit → Paste: it pastes on the canvas whatever has the keyboard inside the window (a simulated ⌘V did not
  // land reliably right after Figma came forward); the keystroke stays as the fallback
  const menu = await jxa(`Application('System Events').processes['Figma'].menuBars[0].menuBarItems['Edit'].menus[0].menuItems['Paste'].click(); 'ok'`);
  if (menu.ok && menu.out === 'ok') return { pasted: true, via: 'menu' };
  const r = await jxa(`Application('System Events').keystroke('v', { using: 'command down' }); 'ok'`);
  return r.ok ? { pasted: true, via: 'keys' } : { pasted: false, why: /not allowed|1002|assistive/i.test(r.err) ? 'no Accessibility permission for keystrokes' : r.err.slice(0, 160) }; }

// The plugin isn't running (closed, or its file reopened): Plugins → Development → <its name> starts it, and it links
// the parts already on the canvas, so the edits reach the page.
// the plugin's name in Figma's menus: its manifest's "name" (figmaNodeRoutes({ pluginName }))
let PLUGIN_NAME = 'Stardust'; export const setPluginName = (n) => { if (n) PLUGIN_NAME = String(n); }; export const pluginName = () => PLUGIN_NAME;
async function startPlugin() { const r = await jxa(`Application('System Events').processes['Figma'].menuBars[0].menuBarItems['Plugins'].menus[0].menuItems['Development'].menus[0].menuItems[${JSON.stringify(PLUGIN_NAME)}].click(); 'ok'`); return r.ok && r.out === 'ok'; }

// New plugin code: the running plugin closes itself (or, without that command yet, the file's link reloads the file, which
// closes it), then the menu starts it again; done once it checks in with a new start
export async function restartPlugin({ plugin, pluginState }) { if (process.platform !== 'darwin') return { ok: false, why: 'Figma Desktop automation runs on a Mac' };
  const t0 = Date.now(); try { plugin?.push?.({ type: 'close' }); } catch { /* its line is gone */ } await wait(1500);
  const up = async (ms) => { const t1 = Date.now(); while (Date.now() - t1 < ms) { const p = pluginState(); if (p && p.started > t0 && p.hello >= p.started) return p; await wait(300); } return null; };
  await run('open', ['-a', 'Figma']); await untilFront(2500); await wait(350); await startPlugin(); let p = await up(5000);
  // still the old one (the menu only brought it forward): reload the file, then start it
  if (!p && plugin?.file?.key) { await run('open', [`figma://file/${plugin.file.key}`]); await untilFront(4000); await wait(4000); await startPlugin(); p = await up(15000); }
  return p ? { ok: true, version: p.version || null, ms: Date.now() - t0 } : { ok: false, why: 'the plugin did not check in' }; }

// One visit to Figma for all the parts of a comment: each goes on the clipboard and is pasted; with the plugin running, a
// paste counts once the plugin has linked the part (else the file is opened by its link and the part pasted again). If
// the designer leaves Figma meanwhile, the rest waits (no pulling them back).
export async function openInFigma(body, { plugin, prepare, waitLinked }) {
  if (process.platform !== 'darwin') return { pasted: false, ready: false, why: 'Figma Desktop automation runs on a Mac' };
  const parts = (Array.isArray(body.parts) ? body.parts : [body]).filter((x) => x?.html && /\(figh2d\)/.test(x.html)); if (!parts.length) return { pasted: false, ready: false, why: 'no Figma payload' };
  const out = { ready: true, pasted: false, count: 0, parts: [] }; const start = Date.now(); let how = null; let viaLink = !plugin;
  out.split = await splitView(await frontApp()); // before Figma takes the front: the page's browser is the app there now
  const minimised = uiMinimised(); // read while the clipboard is written and Figma comes forward (after the split: it reads Figma's whole window)
  for (const [i, part] of parts.entries()) {
    if (!(await clipboard(part.html, `${part.label || 'Part'} · Stardust`))) { out.why = 'could not write the clipboard'; break; }
    if (i === 0) { how = await bringForward(plugin?.file, viaLink); if (!how) { out.why = 'Figma Desktop did not open'; break; } out.minimised = await minimiseUi(minimised); out.browserLeft = out.split === 'split' || out.split === 'kept'; } else if (!(await untilFront(400))) { out.why = 'you left Figma: the rest waits on the page'; break; }
    let landed = false; const tries = []; const t0 = Date.now();
    // Each try: a right-click on the canvas (wherever the keyboard is: the plugin's panel, the layers panel, a field, Edit →
    // Paste only lands when the canvas has it), the plugin clears the selection, Edit → Paste, and the plugin confirms.
    // A second try in place; the file's link (it reloads the file, seconds) only as the last resort.
    for (let attempt = 0; attempt < 3 && !landed; attempt += 1) {
      if (attempt === 2) { if (!plugin?.file?.key || !tries[0]?.answered) break; viaLink = true; how = await bringForward(plugin.file, true); if (!how) break; }
      const clicked = await focusCanvas(); await wait(120);
      const awake = plugin ? await prepare() : false; await wait(awake ? 120 : 500);
      const p = await paste(true); const pastedAt = Date.now() - t0; if (!p.pasted) { out.why = p.why; break; }
      landed = plugin && part.cap ? await waitLinked(part.cap, 2500) : true;
      tries.push({ via: viaLink ? 'link' : 'app', paste: p.via, canvasClick: clicked, answered: !!awake, panelHadFocus: awake?.uiFocused ?? null, landed, pastedMs: pastedAt, linkedMs: landed ? Date.now() - t0 : null }); }
    out.parts.push({ cap: part.cap || null, landed, tries }); if (!landed) { out.why = out.why || 'the paste did not land in Figma'; break; } out.count += 1; }
  out.pasted = out.count === parts.length; out.how = how; out.plugin = !!plugin;
  if (!plugin && out.count) { out.started = await startPlugin(); out.live = out.started && parts[0].cap ? await waitLinked(parts[0].cap, 8000) : false; } else out.live = !!plugin && out.count > 0;
  out.ms = Date.now() - start;
  console.log(`[figma/open] ${new Date().toISOString()} ${JSON.stringify(out)}`); return out; }
