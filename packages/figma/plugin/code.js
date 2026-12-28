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
// Stardust in Figma (README.md). A part opened from a page arrives with its capture id in the root's name. The plugin
// fetches the part's tree from Stardust, links each layer to the page node it came from (same place and size, same
// text), and records each linked layer's look as CSS: its baseline. From then on, whatever changes on a layer, its CSS is
// computed again from the layer as it is now, and what differs from the baseline goes to the page (back to the baseline
// drops the override). Every property Figma can report is classified in COVERAGE (checked against Figma's typings by
// coverage.mjs). Self-test changes each supported property on the part and checks the page's computed style. Keep the
// plugin open while refining.
figma.showUI(__html__, { width: 260, height: 84, themeColors: true });
const ui = (m) => figma.ui.postMessage(m);
const CAP = /\(sl:(c[a-z0-9]{6,32})\)/;
// What is kept by capture or by thread is kept in an object with nothing behind it: it answers only to the names it was given.
// (constructor has the form of a capture's id: such a part holds what was kept for it, as any other.)
const named = () => Object.create(null);
const waiting = named(); // cap → [root ids] waiting for their tree

/* What each property Figma reports means for the page: [status, group, note]. exact: the page gets the same value; approx:
   the closest CSS; svg: the layer is exported as SVG; structure: the page's elements move; later: not sent yet; ignore: not
   about the page. The groups say which part of the CSS a property feeds (README.md, "Coverage"). */
/* COVERAGE-START */
const COVERAGE = {
  "fills": ["exact", "fill", "solid → background-color / color; linear and radial gradients → background-image; images: the page's image"],
  "backgrounds": ["exact", "fill", "older name for a frame's fills"],
  "fillStyleId": ["exact", "fill", "a colour style: its value"],
  "backgroundStyleId": ["exact", "fill", "a colour style: its value"],
  "strokes": ["exact", "stroke", "inside → border, outside and centre → outline"],
  "strokeWeight": ["exact", "stroke", ""],
  "stokeTopWeight": ["exact", "stroke", "Figma's spelling"],
  "strokeBottomWeight": ["exact", "stroke", ""],
  "strokeLeftWeight": ["exact", "stroke", ""],
  "strokeRightWeight": ["exact", "stroke", ""],
  "strokeAlign": ["exact", "stroke", "outside / centre with a different weight per side: the largest weight"],
  "strokeStyleId": ["exact", "stroke", "a colour style: its value"],
  "dashPattern": ["approx", "stroke", "border-style: dashed; CSS can't set the dash length"],
  "strokeCap": ["svg", "vector", ""],
  "strokeJoin": ["svg", "vector", ""],
  "strokeMiterLimit": ["svg", "vector", ""],
  "cornerRadius": ["exact", "radius", ""],
  "topLeftRadius": ["exact", "radius", ""],
  "topRightRadius": ["exact", "radius", ""],
  "bottomLeftRadius": ["exact", "radius", ""],
  "bottomRightRadius": ["exact", "radius", ""],
  "cornerSmoothing": ["approx", "radius", "corner-shape: superellipse() (Chrome 139+)"],
  "effects": ["exact", "effects", "shadows → box-shadow / text-shadow; blurs → filter / backdrop-filter (radius ÷ 2)"],
  "effectStyleId": ["exact", "effects", "an effect style: its value"],
  "opacity": ["exact", "look", ""],
  "blendMode": ["exact", "look", "linear burn / dodge → plus-darker / plus-lighter"],
  "visible": ["exact", "look", "hidden → display: none (it leaves the layout, as in Figma)"],
  "clipsContent": ["exact", "look", "overflow"],
  "rotation": ["exact", "place", "rotate, around the centre"],
  "relativeTransform": ["exact", "place", "rotation, flips (scale: -1 1), and moves of the selected layer outside auto layout (not of a section in a combined frame)"],
  "x": ["exact", "place", "moves of the selected layer outside auto layout → translate"],
  "y": ["exact", "place", "moves of the selected layer outside auto layout → translate"],
  "layoutPositioning": ["approx", "place", "absolute → position: absolute at its x / y"],
  "width": ["exact", "size", "fixed → px, hug → fit-content, fill → grows / stretches"],
  "height": ["exact", "size", "fixed → px, hug → fit-content, fill → grows / stretches"],
  "minWidth": ["exact", "size", ""],
  "maxWidth": ["exact", "size", ""],
  "minHeight": ["exact", "size", ""],
  "maxHeight": ["exact", "size", ""],
  "primaryAxisSizingMode": ["exact", "size", ""],
  "counterAxisSizingMode": ["exact", "size", ""],
  "layoutGrow": ["exact", "size", ""],
  "layoutAlign": ["exact", "size", ""],
  "constraints": ["ignore", "none", "how a layer follows its frame when the frame is resized in Figma; the page's CSS decides"],
  "layoutMode": ["exact", "layout", "row / column → flex, grid → grid"],
  "layoutWrap": ["exact", "layout", ""],
  "paddingLeft": ["exact", "layout", "on a :margin wrapper: the margin of the element inside"],
  "paddingTop": ["exact", "layout", ""],
  "paddingRight": ["exact", "layout", ""],
  "paddingBottom": ["exact", "layout", ""],
  "itemSpacing": ["exact", "layout", "gap (a grid's gaps too)"],
  "counterAxisSpacing": ["exact", "layout", "the gap between wrapped rows"],
  "primaryAxisAlignItems": ["exact", "layout", "justify-content"],
  "counterAxisAlignItems": ["exact", "layout", "align-items"],
  "counterAxisAlignContent": ["exact", "layout", "align-content"],
  "gridAutoTracks": ["exact", "layout", "grid tracks → grid-template-columns / rows"],
  "gridItemsPositioning": ["exact", "layout", "where each item sits → grid-column / grid-row"],
  "itemReverseZIndex": ["later", "layout", "stacking order reversed: needs z-index per item"],
  "overflowDirection": ["ignore", "none", "scrolling in prototypes"],
  "characters": ["exact", "text", "the words"],
  "styledTextSegments": ["exact", "text", "several styles in one text → spans"],
  "fontName": ["exact", "text", "font-family, font-weight, font-style"],
  "fontSize": ["exact", "text", ""],
  "lineHeight": ["exact", "text", ""],
  "letterSpacing": ["exact", "text", ""],
  "textAlignHorizontal": ["exact", "text", ""],
  "textAlignVertical": ["approx", "text", "align-content on the text's element: shows only when it is taller than its text"],
  "textCase": ["exact", "text", "text-transform, small caps → font-variant-caps"],
  "textDecoration": ["exact", "text", "line, style, thickness, offset, colour"],
  "textStyleId": ["exact", "text", "a text style: its values"],
  "textWrapStyle": ["exact", "text", "text-wrap-style: balance / pretty"],
  "textTruncation": ["exact", "text", "line clamp"],
  "maxLines": ["exact", "text", "line clamp"],
  "leadingTrim": ["exact", "text", "text-box: trim-both cap alphabetic"],
  "openTypeFeatures": ["exact", "text", "font-feature-settings"],
  "paragraphIndent": ["approx", "text", "text-indent: the first line of the element"],
  "paragraphSpacing": ["later", "text", "space between paragraphs inside one text"],
  "listSpacing": ["later", "text", "lists"],
  "hangingList": ["later", "text", "lists"],
  "hangingPunctuation": ["approx", "text", "hanging-punctuation (Safari only)"],
  "textAutoResize": ["approx", "text", "auto width → white-space: nowrap"],
  "hyperlink": ["exact", "text", "the link's href"],
  "textBackground": ["later", "text", "highlight behind text"],
  "vectorNetwork": ["svg", "vector", "the shape is exported as SVG"],
  "pointCount": ["svg", "vector", ""],
  "arcData": ["svg", "vector", ""],
  "innerRadius": ["svg", "vector", ""],
  "booleanOperation": ["svg", "vector", ""],
  "handleMirroring": ["ignore", "none", "how curve handles are edited"],
  "isMask": ["later", "vector", "masks"],
  "maskType": ["later", "vector", "masks"],
  "parent": ["structure", "order", "in auto layout, reorder or move into another linked frame: the element moves; in a grid or free frame, reorder → z-index; grouped, framed or ungrouped: stays"],
  "type": ["later", "none", "a layer rebuilt as another kind: a component or frame keeps its link, a vector (Flatten, Outline stroke) leaves the element as it was"],
  "componentProperties": ["later", "none", "variants → block variants"],
  "componentPropertyReferences": ["later", "none", "variants → block variants"],
  "componentPropertyDefinitions": ["ignore", "none", "component set-up"],
  "animations": ["later", "none", "Figma motion → CSS animations"],
  "animationStyles": ["later", "none", "Figma motion → CSS animations"],
  "manualKeyframeTracks": ["later", "none", "Figma motion → CSS animations"],
  "name": ["ignore", "none", "layer name"],
  "pluginData": ["ignore", "none", ""],
  "locked": ["ignore", "none", ""],
  "expanded": ["ignore", "none", "layers panel"],
  "autoRename": ["ignore", "none", ""],
  "description": ["ignore", "none", ""],
  "exportSettings": ["ignore", "none", ""],
  "constrainProportions": ["ignore", "none", "resize lock in the editor"],
  "layoutGrids": ["ignore", "none", "design grids"],
  "gridStyleId": ["ignore", "none", "design grids"],
  "guides": ["ignore", "none", ""],
  "reactions": ["ignore", "none", "prototype"],
  "flowStartingPoints": ["ignore", "none", "prototype"],
  "overlayPositionType": ["ignore", "none", "prototype"],
  "overlayBackgroundInteraction": ["ignore", "none", "prototype"],
  "overlayBackground": ["ignore", "none", "prototype"],
  "prototypeStartNode": ["ignore", "none", "prototype"],
  "prototypeBackgrounds": ["ignore", "none", "prototype"],
  "mediaData": ["ignore", "none", "media in Slides"],
  "shapeType": ["ignore", "none", "FigJam"],
  "connectorStart": ["ignore", "none", "FigJam"],
  "connectorEnd": ["ignore", "none", "FigJam"],
  "connectorLineType": ["ignore", "none", "FigJam"],
  "connectorStartStrokeCap": ["ignore", "none", "FigJam"],
  "connectorEndStrokeCap": ["ignore", "none", "FigJam"],
  "codeLanguage": ["ignore", "none", "FigJam"],
  "code": ["ignore", "none", "FigJam"],
  "text": ["ignore", "none", "FigJam stickies and shapes"],
  "authorVisible": ["ignore", "none", "FigJam"],
  "authorName": ["ignore", "none", "FigJam"],
  "embedData": ["ignore", "none", "FigJam"],
  "linkUnfurlData": ["ignore", "none", "FigJam"],
  "widgetSyncedState": ["ignore", "none", "widgets"]
};
/* COVERAGE-END */

/* ---------- linking ---------- */
const LINK = new Map(); // figma id → link data (also kept in plugin data, so a restart finds it)
const PARENT = new Map(); // figma id → figma id of its parent when last seen (for moves)
const SEEN = new Map(); // figma id → its name and kind when last seen (a layer Figma replaces is known again by them)
const DETACHED = new Set(); // linked layers whose Figma parent the page doesn't have (grouped, framed or ungrouped in Figma)
// A layer's link, as the plugin wrote it in the layer's own data. A file comes from anywhere: the link is taken only when the capture
// it names has the form of an id (the one a part's name carries, whole); any other layer is one that is not linked.
const CAP_ID = /^c[a-z0-9]{6,32}$/;
const linkIn = (n) => { let d = null; try { d = JSON.parse(n.getPluginData('sl')); } catch (e) { return null; } return d && typeof d.cap === 'string' && CAP_ID.test(d.cap) ? d : null; };
function remember(n, d) { LINK.set(n.id, d); SEEN.set(n.id, { name: n.name, type: n.type }); if (n.parent) PARENT.set(n.id, n.parent.id); }
function scan() { figma.currentPage.findAll((n) => CAP.test(n.name) && !n.getPluginData('slcap')).forEach(ask); }
function ask(root) { const cap = CAP.exec(root.name)[1]; (waiting[cap] = waiting[cap] || []).push(root.id); ui({ type: 'tree', cap }); }
// linked layers already on the page (a restart); parts linked before baselines existed take the current look as theirs
async function known() { for (const n of figma.currentPage.findAll((x) => !!x.getPluginData('sl'))) { const d = linkIn(n); if (!d) continue;
  if (!d.base) { d.f = n.id; d.base = await stateOf(n, d, false); d.at = centre(n); }
  // parts linked before the delete rules: which layer is the part, and how much of it each layer covers
  if (d.root == null) { let root = n; while (root && !root.getPluginData('slcap') && root.parent && root.parent.type !== 'PAGE') root = root.parent; d.root = n === root; d.area = n.width * n.height; d.rootArea = root ? root.width * root.height : 0; }
  n.setPluginData('sl', JSON.stringify(d)); remember(n, d); } }

const TAG_HINT = { Image: ['IMG', 'PICTURE'], Link: ['A'], Paragraph: ['P'], Button: ['BUTTON', 'A'], List: ['UL', 'OL'], 'List item': ['LI'], Icon: ['SVG'], Vector: ['SVG'] };
const norm = (s) => String(s || '').replace(/\s+/g, ' ').trim();
function flatten(tree) { const R = tree.rect; const out = []; const rel = (r) => ({ x: r.x - R.x, y: r.y - R.y, w: r.width, h: r.height });
  (function walk(n, parent) {
    if (n.nodeType === 3) { if (norm(n.text)) out.push({ id: n.id, kind: 'text', r: rel(n.rect), text: norm(n.text), family: parent && parent.family, stack: parent && parent.fontStack, ptag: parent && parent.tag }); return; }
    if (n !== tree) out.push({ id: n.id, kind: 'el', tag: n.tag, r: rel(n.rect), shape: n.slShape, look: n.look });
    const ps = n.pseudo || {}; if (ps.before) out.push({ id: ps.before.id, kind: 'pseudo', tag: ps.before.tag, r: rel(ps.before.rect), shape: ps.before.slShape });
    (n.childNodes || []).forEach((c) => walk(c, n));
    if (ps.after) out.push({ id: ps.after.id, kind: 'pseudo', tag: ps.after.tag, r: rel(ps.after.rect), shape: ps.after.slShape });
  })(tree, null);
  return out; }
function relOf(n, root) { const t = n.absoluteTransform, rt = root.absoluteTransform; return { x: t[0][2] - rt[0][2], y: t[1][2] - rt[1][2], w: n.width, h: n.height }; }
// how well a layer's look fits an element's (layout, stroke sides, fill): nested elements can share one box exactly, and
// the importer may merge them into one layer (a nav and the grid inside it): the one that looks like the layer is the one
function lookCost(n, L) { if (!L) return 0; let c = 0; const lm = n.layoutMode || 'NONE'; const d = L.d || 'block';
  if (lm === 'GRID') c += /grid/.test(d) ? 0 : 1.5; else if (lm === 'HORIZONTAL' || lm === 'VERTICAL') c += /flex/.test(d) ? 0 : 1; else c += /flex|grid/.test(d) ? 0.5 : 0;
  if ('strokes' in n && n.strokes !== figma.mixed && L.b) { const vis = n.strokes.some((p) => p.visible !== false); const one = typeof n.strokeWeight === 'number' ? n.strokeWeight : 0;
    const w = vis ? ['strokeTopWeight', 'strokeRightWeight', 'strokeBottomWeight', 'strokeLeftWeight'].map((k) => (typeof n[k] === 'number' ? n[k] : one)) : [0, 0, 0, 0]; if (w.some((v, i) => Math.abs(v - L.b[i]) > 0.5)) c += 1.5; }
  if ('fills' in n && n.fills !== figma.mixed) { const has = n.fills.some((p) => p.visible !== false && p.type !== 'IMAGE'); if (has !== !!L.bg) c += 1; }
  return c; }
// how well a layer's name fits a tag: 0 best, then the hint's later tags (an Image is an IMG before a PICTURE), 2 no fit
function hintCost(name, tag) { const h = /^Heading (\d)/.exec(name); if (h) return tag === `H${h[1]}` ? 0 : 2; const k = Object.keys(TAG_HINT).find((x) => name === x || name.startsWith(`${x} `)); if (!k) return 0; const i = TAG_HINT[k].indexOf(tag); return i < 0 ? 2 : i * 0.5; }
// A page often names its font by an alias of its own (interVariable, "Inter var", proxima-nova): Figma has the font, under its plain name, and
// marks the layer's font missing. Before a part's look is recorded, each missing font becomes the same family among Figma's fonts, matched by
// its name without case, spaces, dashes or a variable suffix; its style kept, else the nearest weight of the same slant.
/* FONT-MATCH-START */
const famKey = (f) => String(f).toLowerCase().replace(/["']/g, '').replace(/[\s_-]+/g, '').replace(/(variable|var|vf)$/, '');
function fontMatch(want, available, weight) { const byKey = available.filter((f) => famKey(f.family) === famKey(want.family)); if (!byKey.length) return null;
  const family = byKey.map((f) => f.family).sort((a, b) => a.length - b.length || (a < b ? -1 : 1))[0]; // the plain name: Inter before Inter Variable
  const styles = byKey.filter((f) => f.family === family).map((f) => f.style); if (styles.indexOf(want.style) >= 0) return { family, style: want.style };
  const slant = (st) => /italic|oblique/i.test(st); const same = styles.filter((st) => slant(st) === slant(want.style)); const from = same.length ? same : styles; const w = Number(weight(want.style));
  return { family, style: from.slice().sort((a, b) => Math.abs(Number(weight(a)) - w) - Math.abs(Number(weight(b)) - w))[0] }; }
/* FONT-MATCH-END */
async function matchFonts(root) { const texts = root.findAll((n) => n.type === 'TEXT' && n.hasMissingFont); if (!texts.length) return [];
  let available; try { available = (await figma.listAvailableFontsAsync()).map((f) => f.fontName); } catch (e) { return []; }
  const have = new Set(available.map((f) => `${f.family}\u0000${f.style}`)); const swapped = [];
  for (const n of texts) { for (const seg of n.getStyledTextSegments(['fontName'])) { const fn = seg.fontName; if (have.has(`${fn.family}\u0000${fn.style}`)) continue;
    const to = fontMatch(fn, available, weightOf); if (!to) continue;
    try { await figma.loadFontAsync(to); n.setRangeFontName(seg.start, seg.end, to); const k = `${fn.family} → ${to.family}`; if (swapped.indexOf(k) < 0) swapped.push(k); } catch (e) { /* stays missing: named on the page */ } } }
  return swapped; }
// A text layer pasted at the height the page measured runs into what is below it when Figma draws it in another font (a fallback for a
// font it does not have wraps onto more lines). Before a part's look is recorded, a text layer of fixed size takes its lines' height
// (auto height, its width kept), and the auto-layout frames that hold it, up to the part, hug it where it no longer fits. A layer that
// fits stays as it is. One whose font Figma cannot load is given the height Figma draws it at, when it lets us; else it is counted.
/* TEXT-FIT-START */
async function fitText(root, loadFont) { const out = { fitted: 0, grown: 0, hugged: 0, left: 0 };
  for (const n of root.findAll((x) => x.type === 'TEXT')) { if (n.textAutoResize !== 'NONE' && n.textAutoResize !== 'TRUNCATE') continue; const was = n.height;
    try { if (n.hasMissingFont) throw new Error('its font is not in Figma');
      const one = n.fontName && typeof n.fontName === 'object' && n.fontName.family ? [n.fontName] : n.getStyledTextSegments(['fontName']).map((s) => s.fontName); for (const f of one) await loadFont(f);
      n.textAutoResize = 'HEIGHT'; out.fitted += 1; }
    catch (e) { const rb = n.absoluteRenderBounds; const need = rb ? Math.ceil(rb.height) : 0; if (need <= was + 1) { if (!rb) out.left += 1; continue; }
      try { n.resize(n.width, need); out.fitted += 1; } catch (e2) { out.left += 1; continue; } }
    if (n.height <= was + 1) continue; out.grown += 1;
    for (let p = n.parent; p && p.type !== 'PAGE' && p.type !== 'SECTION'; p = p.parent) {
      if (p.layoutMode === 'VERTICAL' || p.layoutMode === 'HORIZONTAL') { const over = (p.children || []).some((k) => k.visible !== false && k.layoutPositioning !== 'ABSOLUTE' && k.y + k.height > p.height + 0.5);
        if (over) { try { if (p.layoutMode === 'VERTICAL') p.primaryAxisSizingMode = 'AUTO'; else p.counterAxisSizingMode = 'AUTO'; out.hugged += 1; } catch (e3) { /* a frame that cannot hug stays */ } } }
      if (p === root) break; } }
  return out; }
/* TEXT-FIT-END */
// The layers of a part with no element of the page behind them (a wrapper the importer made, a shape's pieces, a layer added since): what
// is changed on them stays in Figma. They are listed (the largest first), and told apart in Figma's layers panel by their name.
/* UNLINKED-START */
const UNLINKED = ' · not linked';
function unlinkedOf(root, linked) { const out = [];
  for (const n of root.findAll(() => true)) { const marked = String(n.name).endsWith(UNLINKED);
    if (linked[n.id]) { if (marked) n.name = n.name.slice(0, -UNLINKED.length); continue; }
    out.push({ id: n.id, name: marked ? n.name.slice(0, -UNLINKED.length) : n.name, type: n.type, area: n.width * n.height }); if (!marked) n.name = `${n.name}${UNLINKED}`; }
  return out.sort((a, b) => b.area - a.area).map((x) => ({ id: x.id, name: x.name, type: x.type })); }
/* UNLINKED-END */
async function link(root, cap, tree, label, thread) { const flat = flatten(tree); const used = {}; const pairs = [[root, { id: tree.id, kind: 'el', tag: tree.tag, family: tree.family, stack: tree.fontStack }]];
  for (const n of root.findAll(() => true)) { const r = relOf(n, root); let best = null, score = 1e9;
    for (let i = 0; i < flat.length; i += 1) { const f = flat[i]; if (used[f.id]) continue;
      if (n.type === 'TEXT') { if (f.kind !== 'text' || f.text !== norm(n.characters)) continue; const s = Math.abs(f.r.x - r.x) + Math.abs(f.r.y - r.y) + i * 0.001; if (s < score) { score = s; best = f; } continue; }
      if (f.kind === 'text') continue; const g = Math.max(Math.abs(f.r.x - r.x), Math.abs(f.r.y - r.y), Math.abs(f.r.w - r.w), Math.abs(f.r.h - r.h)); if (g > 1.5) continue;
      const s = g + hintCost(n.name, f.tag) + lookCost(n, f.look) + i * 0.001; if (s < score) { score = s; best = f; } }
    if (best) { used[best.id] = 1; pairs.push([n, best]); } }
  const swapped = await matchFonts(root); // before the look is recorded: the page keeps its own font, Figma shows the same one by its name
  const fit = await fitText(root, (f) => figma.loadFontAsync(f)); // (and before it too: a text layer made taller here is the part as opened, not an edit)
  const linkedIds = {}; for (const p of pairs) linkedIds[p[0].id] = 1; const unlinked = unlinkedOf(root, linkedIds);
  root.setPluginData('slcap', cap); root.name = label || root.name.replace(CAP, '').trim();
  const rootArea = root.width * root.height;
  for (const [n, f] of pairs) { const d = { cap, n: f.id, kind: f.kind, tag: f.kind === 'text' ? f.ptag : f.tag, shape: !!f.shape, f: n.id, family: f.family || tree.family, stack: f.stack || tree.fontStack, root: n === root, area: n.width * n.height, rootArea };
    d.base = await stateOf(n, d, false); d.at = centre(n); n.setPluginData('sl', JSON.stringify(d)); remember(n, d); SENT.set(n.id, { css: {} }); } // a new part: the page has nothing from us yet
  const total = root.findAll(() => true).length + 1;
  if (thread) await besidePrevious(root, thread, label, tree.rect);
  // the designer lands on the part: selected, in view; missing fonts are named (they break the match with the page)
  figma.currentPage.selection = [root]; figma.viewport.scrollAndZoomIntoView([root]);
  const missing = [], families = []; root.findAll((n) => n.type === 'TEXT' && n.hasMissingFont).forEach((n) => { const fn = n.fontName === figma.mixed ? null : n.fontName; const k = fn ? `${fn.family} ${fn.style}` : 'mixed fonts'; if (missing.indexOf(k) < 0) missing.push(k); if (fn && families.indexOf(fn.family) < 0) families.push(fn.family); });
  ui({ type: 'linked', cap, linked: pairs.length, total, missingFonts: missing, missingFamilies: families, swappedFonts: swapped, root: root.id, unlinked: unlinked.slice(0, 40), unlinkedCount: unlinked.length, fit });
  const more = `${unlinked.length ? ` · ${unlinked.length} not linked (listed below)` : ''}${fit.grown ? ` · ${fit.grown} text layer${fit.grown === 1 ? '' : 's'} made taller to hold ${fit.grown === 1 ? 'its' : 'their'} lines` : ''}`;
  ui({ type: 'status', text: missing.length ? `Linked ${pairs.length} of ${total} layers · missing font: ${missing.join(', ')}${more}` : `Linked ${root.name}: ${pairs.length} of ${total} layers${more}` }); }

// Parts opened from one comment are placed as they sit on the page (their page boxes, relative to each other), in a Figma
// section named after the page; parts that touch on the page touch in Figma, a large gap between far parts shrinks to 80 px
let reshow = null;
const PARTS = named(); // thread → [{ id, rect }] linked for it
async function besidePrevious(root, thread, label, rect) { const list = (PARTS[thread] = (PARTS[thread] || []).filter((x) => x.id !== root.id)); list.push({ id: root.id, rect });
  const nodes = []; for (const x of list) { const n = await figma.getNodeByIdAsync(x.id); if (n && !n.removed) nodes.push([n, x.rect]); } if (nodes.length < 2) return;
  nodes.sort((a, b) => a[1].y - b[1].y || a[1].x - b[1].x); const minX = Math.min.apply(null, nodes.map((x) => x[1].x));
  let sec = nodes.map((x) => x[0].parent).find((p) => p && p.type === 'SECTION'); const pad = 40, top = 80;
  if (!sec) { const first = nodes[0][0]; sec = figma.createSection(); sec.name = `Stardust · ${String(label || '').split(' · ').pop()}`; sec.x = first.x - pad; sec.y = first.y - top; }
  let y = top, prev = null; for (const [n, r] of nodes) { if (n.parent !== sec) sec.appendChild(n);
    if (prev) { const below = r.y >= prev.r.y + prev.r.height - 1; const gap = r.y - (prev.r.y + prev.r.height); y = below ? prev.y + prev.r.height + (gap > 120 ? 80 : Math.max(0, gap)) : prev.y + (r.y - prev.r.y); }
    n.x = pad + (r.x - minX); n.y = y; prev = { r, y }; }
  sec.resizeWithoutConstraints(Math.max.apply(null, sec.children.map((k) => k.x + k.width)) + pad, Math.max.apply(null, sec.children.map((k) => k.y + k.height)) + pad); }

/* ---------- a layer's look as CSS ---------- */
const num = (v) => Math.round(v * 100) / 100;
const px = (v) => `${num(v)}px`;
const r255 = (v) => Math.round(v * 255);
const col = (c, a) => { const al = (a == null ? 1 : a) * (c.a == null ? 1 : c.a); return al >= 0.999 ? `rgb(${r255(c.r)}, ${r255(c.g)}, ${r255(c.b)})` : `rgba(${r255(c.r)}, ${r255(c.g)}, ${r255(c.b)}, ${Math.round(al * 1000) / 1000})`; };
const inv = (t) => { const a = t[0][0], b = t[0][1], c = t[0][2], d = t[1][0], e = t[1][1], f = t[1][2]; const det = a * e - b * d; return [[e / det, -b / det, (b * f - c * e) / det], [-d / det, a / det, (c * d - a * f) / det]]; };
const ap = (m, x, y) => [m[0][0] * x + m[0][1] * y + m[0][2], m[1][0] * x + m[1][1] * y + m[1][2]];
const stops = (p, at) => p.gradientStops.map((s) => `${col(s.color, p.opacity)} ${num(at(s.position) * 100)}%`).join(', ');
// Figma's gradient runs from (0, .5) to (1, .5) in gradient space; CSS's runs through the centre at an angle, over a length
// set by the box: the stops are projected onto it, so the colours land where they are in Figma
function linear(p, w, h) { const m = inv(p.gradientTransform); const s = ap(m, 0, 0.5), e = ap(m, 1, 0.5); const sx = s[0] * w, sy = s[1] * h, ex = e[0] * w, ey = e[1] * h;
  const deg = (Math.atan2(ey - sy, ex - sx) * 180) / Math.PI + 90; const a = (deg * Math.PI) / 180; const L = Math.abs(w * Math.sin(a)) + Math.abs(h * Math.cos(a)) || 1; const dx = Math.sin(a), dy = -Math.cos(a);
  return `linear-gradient(${num(deg)}deg, ${stops(p, (t) => ((sx + (ex - sx) * t - w / 2) * dx + (sy + (ey - sy) * t - h / 2) * dy) / L + 0.5)})`; }
function radial(p, w, h) { const m = inv(p.gradientTransform); const c = ap(m, 0.5, 0.5), rx = ap(m, 1, 0.5), ry = ap(m, 0.5, 1);
  const RX = Math.hypot((rx[0] - c[0]) * w, (rx[1] - c[1]) * h), RY = Math.hypot((ry[0] - c[0]) * w, (ry[1] - c[1]) * h);
  return `radial-gradient(${px(RX)} ${px(RY)} at ${px(c[0] * w)} ${px(c[1] * h)}, ${stops(p, (t) => t)})`; }
function paints(fills, w, h) { if (fills === figma.mixed) return null; const vis = (fills || []).filter((p) => p.visible !== false); let bg = 'rgba(0, 0, 0, 0)'; const layers = [];
  for (let i = vis.length - 1; i >= 0; i -= 1) { const p = vis[i];
    if (p.type === 'SOLID') { if (i === 0) bg = col(p.color, p.opacity); else layers.push(`linear-gradient(${col(p.color, p.opacity)}, ${col(p.color, p.opacity)})`); }
    else if (p.type === 'GRADIENT_LINEAR') layers.push(linear(p, w, h)); else if (p.type === 'GRADIENT_RADIAL') layers.push(radial(p, w, h));
    else if (p.type === 'IMAGE') return { image: p }; else return null; }
  return { bg, layers }; }
const BLEND = { PASS_THROUGH: 'normal', NORMAL: 'normal', DARKEN: 'darken', MULTIPLY: 'multiply', LINEAR_BURN: 'plus-darker', COLOR_BURN: 'color-burn', LIGHTEN: 'lighten', SCREEN: 'screen', LINEAR_DODGE: 'plus-lighter', COLOR_DODGE: 'color-dodge', OVERLAY: 'overlay', SOFT_LIGHT: 'soft-light', HARD_LIGHT: 'hard-light', DIFFERENCE: 'difference', EXCLUSION: 'exclusion', HUE: 'hue', SATURATION: 'saturation', COLOR: 'color', LUMINOSITY: 'luminosity' };
const ALIGN = { MIN: 'flex-start', CENTER: 'center', MAX: 'flex-end', SPACE_BETWEEN: 'space-between', BASELINE: 'baseline' };
const SELF = { MIN: 'start', CENTER: 'center', MAX: 'end' };
const WEIGHT = { thin: 100, hairline: 100, extralight: 200, ultralight: 200, light: 300, regular: 400, normal: 400, book: 400, roman: 400, medium: 500, semibold: 600, demibold: 600, bold: 700, extrabold: 800, ultrabold: 800, black: 900, heavy: 900 };
const weightOf = (style) => String(WEIGHT[style.toLowerCase().replace(/[\s_-]/g, '').replace(/italic|oblique/, '') || 'regular'] || 400);
const track = (t) => (t.type === 'FIXED' ? px(t.value || 0) : t.type === 'HUG' ? 'fit-content(100%)' : `minmax(0px, ${num(t.value || 1)}fr)`);
const flows = (n) => { const p = n.parent; return !!(p && 'layoutMode' in p && p.layoutMode !== 'NONE' && n.layoutPositioning !== 'ABSOLUTE'); };
const centre = (n) => { const m = n.relativeTransform; return { x: m[0][2] + (m[0][0] * n.width + m[0][1] * n.height) / 2, y: m[1][2] + (m[1][0] * n.width + m[1][1] * n.height) / 2 }; };
// a section of a combined frame: there it is only laid out for the designer, on the page it stays where it is
const inParts = (n) => { const pd = n.parent && linkOf(n.parent); return !!pd && pd.n === 'sl-parts'; };

function fillCss(n, d, css) { const tag = d.tag; if (tag === 'IMG' || tag === 'PICTURE' || tag === 'VIDEO') return; // the image itself: see images
  const f = paints(n.fills, n.width, n.height); if (!f || f.image) return;
  if (n.type === 'TEXT') { if (!f.layers.length) css.color = f.bg; return; }
  css['background-color'] = f.bg; css['background-image'] = f.layers.length ? f.layers.join(', ') : 'none'; }
function strokeCss(n, css) { if (!('strokes' in n) || n.strokes === figma.mixed) return;
  const vis = n.strokes.filter((p) => p.visible !== false && p.type === 'SOLID'); const c = vis.length ? col(vis[vis.length - 1].color, vis[vis.length - 1].opacity) : null;
  const one = typeof n.strokeWeight === 'number' ? n.strokeWeight : 0; const side = (k) => (typeof n[k] === 'number' ? n[k] : one);
  const w = [side('strokeTopWeight'), side('strokeRightWeight'), side('strokeBottomWeight'), side('strokeLeftWeight')];
  if (n.type === 'TEXT') { css['-webkit-text-stroke'] = c && one ? `${px(one)} ${c}` : null; return; }
  const dashed = n.dashPattern && n.dashPattern.length ? 'dashed' : 'solid';
  if (!c || !Math.max.apply(null, w)) { css['border-style'] = 'none'; css['outline-style'] = 'none'; return; }
  if (n.strokeAlign === 'INSIDE') { css['border-style'] = dashed; css['border-color'] = c; css['border-width'] = w.map(px).join(' '); css['outline-style'] = 'none'; }
  else { const W = Math.max.apply(null, w); css['border-style'] = 'none'; css['outline-style'] = dashed; css['outline-color'] = c; css['outline-width'] = px(W); css['outline-offset'] = n.strokeAlign === 'CENTER' ? px(-W / 2) : '0px'; } }
function radiusCss(n, css) { if (!('cornerRadius' in n) || n.type === 'TEXT') return;
  if (n.cornerRadius !== figma.mixed) { const r = px(n.cornerRadius); css['border-top-left-radius'] = r; css['border-top-right-radius'] = r; css['border-bottom-right-radius'] = r; css['border-bottom-left-radius'] = r; }
  else { css['border-top-left-radius'] = px(n.topLeftRadius); css['border-top-right-radius'] = px(n.topRightRadius); css['border-bottom-right-radius'] = px(n.bottomRightRadius); css['border-bottom-left-radius'] = px(n.bottomLeftRadius); }
  if ('cornerSmoothing' in n) css['corner-shape'] = n.cornerSmoothing > 0 ? `superellipse(${num(1 + n.cornerSmoothing * 2)})` : null; }
function effectsCss(n, css) { if (!('effects' in n)) return; const text = n.type === 'TEXT'; const sh = [], blur = [], back = [];
  for (const e of n.effects || []) { if (e.visible === false) continue;
    if (e.type === 'DROP_SHADOW' || (e.type === 'INNER_SHADOW' && !text)) sh.push(`${e.type === 'INNER_SHADOW' ? 'inset ' : ''}${col(e.color)} ${px(e.offset.x)} ${px(e.offset.y)} ${px(e.radius)}${text ? '' : ` ${px(e.spread || 0)}`}`);
    if (e.type === 'LAYER_BLUR') blur.push(`blur(${px(e.radius / 2)})`); if (e.type === 'BACKGROUND_BLUR') back.push(`blur(${px(e.radius / 2)})`); }
  css[text ? 'text-shadow' : 'box-shadow'] = sh.join(', ') || 'none'; css.filter = blur.join(' ') || 'none'; if (!text) css['backdrop-filter'] = back.join(' ') || 'none'; }
// display: hidden wins; otherwise a layout or a line clamp may have set it
function lookCss(n, css) { css.opacity = String(Math.round(n.opacity * 1000) / 1000); css['mix-blend-mode'] = BLEND[n.blendMode] || 'normal'; if (!n.visible) css.display = 'none'; else if (!('display' in css)) css.display = null;
  if ('clipsContent' in n && n.type !== 'TEXT' && !('overflow' in css)) css.overflow = n.clipsContent ? 'hidden' : 'visible'; }
function placeCss(n, d, css, picked) { const m = n.relativeTransform; const flip = m[0][0] * m[1][1] - m[0][1] * m[1][0] < 0;
  // a flip is a mirrored transform: scale -1 1, with the rotation that is left (a vertical flip is a horizontal one turned 180°)
  const deg = flip ? Math.atan2(-m[1][0], -m[0][0]) * 180 / Math.PI : -n.rotation; css.rotate = Math.abs(deg) > 0.01 && Math.abs(Math.abs(deg) - 360) > 0.01 ? `${num(deg)}deg` : null; css.scale = flip ? '-1 1' : null;
  if (inParts(n)) return;
  if (n.layoutPositioning === 'ABSOLUTE') { css.position = 'absolute'; css.left = px(n.x); css.top = px(n.y); }
  if (picked && !flows(n) && d.at) { const c = centre(n); const dx = c.x - d.at.x, dy = c.y - d.at.y; css.translate = Math.abs(dx) > 0.01 || Math.abs(dy) > 0.01 ? `${px(dx)} ${px(dy)}` : null; } }
function sizeCss(n, css) { if (n.type === 'TEXT') return; const p = n.parent; const pm = p && 'layoutMode' in p ? p.layoutMode : 'NONE';
  const axis = (dim, mode) => { if (mode === 'HUG') return 'fit-content'; if (mode === 'FILL') return 'auto'; return px(n[dim]); };
  const hz = n.layoutSizingHorizontal || 'FIXED', vt = n.layoutSizingVertical || 'FIXED';
  css.width = axis('width', hz); css.height = axis('height', vt);
  const grows = (pm === 'HORIZONTAL' && hz === 'FILL') || (pm === 'VERTICAL' && vt === 'FILL');
  if (pm === 'HORIZONTAL' || pm === 'VERTICAL') { css['flex-grow'] = grows ? '1' : '0'; css['flex-basis'] = grows ? '0px' : 'auto';
    // filling across: stretch, unless a max size caps it; then Figma still aligns it as its parent says, and so does 100% in CSS
    const across = (pm === 'HORIZONTAL' && vt === 'FILL') || (pm === 'VERTICAL' && hz === 'FILL'); const capped = pm === 'VERTICAL' ? n.maxWidth != null : n.maxHeight != null;
    css['align-self'] = across && !capped ? 'stretch' : 'auto'; if (across && capped) css[pm === 'VERTICAL' ? 'width' : 'height'] = '100%'; }
  css['min-width'] = n.minWidth != null ? px(n.minWidth) : null; css['max-width'] = n.maxWidth != null ? px(n.maxWidth) : null;
  css['min-height'] = n.minHeight != null ? px(n.minHeight) : null; css['max-height'] = n.maxHeight != null ? px(n.maxHeight) : null; }
function layoutCss(n, css) { if (!('layoutMode' in n) || n.layoutMode === 'NONE') return; const m = n.layoutMode;
  css['padding-top'] = px(n.paddingTop); css['padding-right'] = px(n.paddingRight); css['padding-bottom'] = px(n.paddingBottom); css['padding-left'] = px(n.paddingLeft);
  if (m === 'GRID') { css.display = 'grid'; css['column-gap'] = px(n.gridColumnGap); css['row-gap'] = px(n.gridRowGap);
    css['grid-template-columns'] = (n.gridColumnSizes || []).map(track).join(' ') || null; css['grid-template-rows'] = (n.gridRowSizes || []).map(track).join(' ') || null; return; }
  css.display = 'flex'; css['flex-direction'] = m === 'HORIZONTAL' ? 'row' : 'column'; css['flex-wrap'] = m === 'HORIZONTAL' && n.layoutWrap === 'WRAP' ? 'wrap' : 'nowrap';
  css['justify-content'] = ALIGN[n.primaryAxisAlignItems] || 'flex-start'; css['align-items'] = ALIGN[n.counterAxisAlignItems] || 'flex-start';
  css['align-content'] = n.layoutWrap === 'WRAP' && n.counterAxisAlignContent === 'SPACE_BETWEEN' ? 'space-between' : 'normal';
  const gap = n.primaryAxisAlignItems === 'SPACE_BETWEEN' ? 0 : n.itemSpacing; const cross = n.counterAxisSpacing == null ? n.itemSpacing : n.counterAxisSpacing;
  css[m === 'HORIZONTAL' ? 'column-gap' : 'row-gap'] = px(gap); if (m === 'HORIZONTAL') css['row-gap'] = n.layoutWrap === 'WRAP' ? px(cross) : '0px'; else css['column-gap'] = '0px'; }
function gridChildCss(n, css) { const p = n.parent; if (!p || p.layoutMode !== 'GRID' || !('gridColumnAnchorIndex' in n)) return;
  css['grid-column'] = `${n.gridColumnAnchorIndex + 1} / span ${n.gridColumnSpan || 1}`; css['grid-row'] = `${n.gridRowAnchorIndex + 1} / span ${n.gridRowSpan || 1}`;
  // a Fill item fills its cell whatever its alignment says (in Figma); in CSS an alignment would shrink it to its content
  css['justify-self'] = n.layoutSizingHorizontal === 'FILL' ? 'stretch' : SELF[n.gridChildHorizontalAlign] || null; css['align-self'] = n.layoutSizingVertical === 'FILL' ? 'stretch' : SELF[n.gridChildVerticalAlign] || css['align-self'] || null; }
// a :margin wrapper (the importer's stand-in for a margin) gives its padding to the element inside as margins
function marginCss(n, css) { const p = n.parent; if (!p || !/:margin$/.test(p.name) || !('paddingTop' in p)) return;
  css['margin-top'] = px(p.paddingTop); css['margin-right'] = px(p.paddingRight); css['margin-bottom'] = px(p.paddingBottom); css['margin-left'] = px(p.paddingLeft); }
function fontCss(s, d, css) { const fn = s.fontName; if (fn && fn !== figma.mixed) { const italic = /italic|oblique/i.test(fn.style);
    css['font-family'] = `"${fn.family}", ${d.stack || 'sans-serif'}`; css['font-weight'] = weightOf(fn.style); css['font-style'] = italic ? 'italic' : 'normal'; }
  if (s.fontSize !== figma.mixed && s.fontSize != null) css['font-size'] = px(s.fontSize);
  const lh = s.lineHeight; if (lh && lh !== figma.mixed) css['line-height'] = lh.unit === 'AUTO' ? 'normal' : lh.unit === 'PERCENT' ? `${num(lh.value)}%` : px(lh.value);
  const ls = s.letterSpacing; if (ls && ls !== figma.mixed) css['letter-spacing'] = ls.unit === 'PERCENT' ? `${num(ls.value / 100)}em` : px(ls.value);
  if (s.textCase && s.textCase !== figma.mixed) { css['text-transform'] = { UPPER: 'uppercase', LOWER: 'lowercase', TITLE: 'capitalize' }[s.textCase] || 'none'; css['font-variant-caps'] = { SMALL_CAPS: 'small-caps', SMALL_CAPS_FORCED: 'all-small-caps' }[s.textCase] || 'normal'; }
  if (s.textDecoration && s.textDecoration !== figma.mixed) { css['text-decoration-line'] = { UNDERLINE: 'underline', STRIKETHROUGH: 'line-through' }[s.textDecoration] || 'none';
    if (s.textDecoration !== 'NONE') { if (s.textDecorationStyle && s.textDecorationStyle !== figma.mixed) css['text-decoration-style'] = s.textDecorationStyle.toLowerCase();
      const th = s.textDecorationThickness; if (th && th !== figma.mixed) css['text-decoration-thickness'] = th.unit === 'AUTO' ? 'auto' : th.unit === 'PERCENT' ? `${num(th.value / 100)}em` : px(th.value);
      const of = s.textDecorationOffset; if (of && of !== figma.mixed) css['text-underline-offset'] = of.unit === 'AUTO' ? 'auto' : of.unit === 'PERCENT' ? `${num(of.value / 100)}em` : px(of.value);
      const tc = s.textDecorationColor; if (tc && tc !== figma.mixed) css['text-decoration-color'] = tc.value === 'AUTO' ? 'currentcolor' : col(tc.value.color, tc.value.opacity); } }
  if (s.fills && s.fills !== figma.mixed) { const f = paints(s.fills, 1, 1); if (f && !f.image && !f.layers.length) css.color = f.bg; } }
const SEG = ['fontName', 'fontSize', 'fills', 'letterSpacing', 'lineHeight', 'textDecoration', 'textCase', 'hyperlink'];
function textState(n, d, out) { const css = out.css; fontCss(n, d, css);
  css['text-align'] = { LEFT: 'left', CENTER: 'center', RIGHT: 'right', JUSTIFIED: 'justify' }[n.textAlignHorizontal] || 'left';
  css['align-content'] = { TOP: 'normal', CENTER: 'center', BOTTOM: 'end' }[n.textAlignVertical] || 'normal';
  css['text-indent'] = n.paragraphIndent !== figma.mixed ? px(n.paragraphIndent || 0) : null;
  css['text-wrap-style'] = n.textWrapStyle !== figma.mixed ? ({ BALANCE: 'balance', PRETTY: 'pretty' }[n.textWrapStyle] || 'auto') : null;
  const clamp = n.textTruncation === 'ENDING'; css['-webkit-line-clamp'] = clamp ? String(n.maxLines || 1) : null; css['-webkit-box-orient'] = clamp ? 'vertical' : null; if (clamp) { css.display = '-webkit-box'; css.overflow = 'hidden'; }
  const lt = n.leadingTrim; if (lt !== figma.mixed) { css['text-box-trim'] = lt === 'CAP_HEIGHT' ? 'trim-both' : 'none'; css['text-box-edge'] = lt === 'CAP_HEIGHT' ? 'cap alphabetic' : null; }
  const ot = n.openTypeFeatures; if (ot && ot !== figma.mixed) { const f = Object.keys(ot).map((k) => `"${k.toLowerCase()}" ${ot[k] ? 1 : 0}`); css['font-feature-settings'] = f.length ? f.join(', ') : 'normal'; }
  css['white-space'] = n.textAutoResize === 'WIDTH_AND_HEIGHT' ? 'nowrap' : null;
  out.text = n.characters;
  // several styles in one text: spans, each with its own font, size, colour…
  const segs = n.getStyledTextSegments(SEG); out.segments = segs.length > 1 ? segs.map((s) => { const c = {}; fontCss(s, d, c); return { text: s.characters, css: c }; }) : null;
  const hl = n.hyperlink; if (d.tag === 'A' && hl !== figma.mixed) out.attr = hl && hl.type === 'URL' ? { href: hl.value } : null; }

// an image fill on top: the page's image (an IMG's source, or the element's background), by Figma's image hash
const FIT = { FILL: 'cover', FIT: 'contain', CROP: 'cover', TILE: 'none' };
function imageOf(n) { if (!('fills' in n) || n.fills === figma.mixed) return null; const vis = n.fills.filter((p) => p.visible !== false); const top = vis[vis.length - 1]; return top && top.type === 'IMAGE' && top.imageHash ? { hash: top.imageHash, fit: FIT[top.scaleMode] || 'cover' } : null; }
// a new image goes to Stardust once (by hash), for the part it is in (its capture), and Stardust serves it to the page
const UPLOADED = {}; const UPLOADS = new Map(); let useq = 0;
async function upload(hash, cap) { if (UPLOADED[hash]) return UPLOADED[hash]; const img = figma.getImageByHash(hash); if (!img) return null; const bytes = await img.getBytesAsync();
  const url = await new Promise((res) => { const id = `u${++useq}`; UPLOADS.set(id, res); ui({ type: 'image', id, hash, bytes, cap }); setTimeout(() => { if (UPLOADS.has(id)) { UPLOADS.delete(id); res(null); } }, 45000); });
  if (url) UPLOADED[hash] = url; return url; }

// an image dropped from the desktop onto a linked image: Figma makes it a new layer at the file's own size, inside the image (or
// over it, in its frame). It replaces that image on the page: the new layer is set to cover the image's box, as the page shows it
// (object-fit: cover); hidden or deleted, the page has the old image again. Only layers made in this session count as drops.
// DROPS: dropped layer id → { n: the layer, t: the linked image it replaces }
const DROPS = new Map(); const FRESH = new Set();
const imageish = (n) => { const d = linkOf(n); return !!d && !svgHost(d) && (d.tag === 'IMG' || d.tag === 'PICTURE' || !!imageOf(n)); };
function dropTarget(n) { const p = n.parent; if (!p || p.type === 'PAGE' || linkOf(n) || !imageOf(n)) return null; if (imageish(p)) return p;
  const b = n.absoluteBoundingBox; if (!b || !('children' in p)) return null; let best = null, most = 0;
  for (const s of p.children) { if (s === n || !imageish(s)) continue; const r = s.absoluteBoundingBox; if (!r || !r.width || !r.height) continue;
    const w = Math.min(b.x + b.width, r.x + r.width) - Math.max(b.x, r.x), h = Math.min(b.y + b.height, r.y + r.height) - Math.max(b.y, r.y); const a = w > 0 && h > 0 ? (w * h) / (r.width * r.height) : 0; if (a > most) { most = a; best = s; } }
  return most >= 0.3 ? best : null; }
function dropped(n) { const t = dropTarget(n); if (!t) return false; DROPS.set(n.id, { n, t });
  try { if ('layoutPositioning' in n && n.parent.layoutMode && n.parent.layoutMode !== 'NONE') n.layoutPositioning = 'ABSOLUTE';
    n.fills = n.fills.map((f) => { if (f.type !== 'IMAGE') return f; const g = Object.assign({}, f, { scaleMode: 'FILL' }); delete g.imageTransform; return g; });
    n.resize(t.width, t.height); if (n.parent === t) { n.x = 0; n.y = 0; } else { n.x = t.x; n.y = t.y; } } catch (e) {}
  note(`drop${n.id}`, `${t.name}: the dropped image replaces it on the page`); touch(t, linkOf(t)); return true; }
// the image a drop puts on a linked layer (the last one dropped, while it is there and shown)
function dropOf(t) { let im = null; for (const x of DROPS.values()) if (x.t === t && !x.n.removed && x.n.visible) im = imageOf(x.n) || im; return im; }
function redrop(id) { const x = DROPS.get(id); if (x && !x.t.removed && linkOf(x.t)) touch(x.t, linkOf(x.t)); }

// a shape we converted (a coloured box with a clip-path on the page) or an SVG icon: exported as SVG, so every edit inside shows
const svgHost = (d) => !!d && (d.shape || d.tag === 'SVG');
async function svgOf(n) { try { return await n.exportAsync({ format: 'SVG_STRING', svgIdAttribute: false, svgOutlineText: true }); } catch (e) { return null; } }

async function stateOf(n, d, picked) { const out = { css: {} }; const css = out.css;
  if (n.type === 'TEXT') { textState(n, d, out); strokeCss(n, css); effectsCss(n, css); lookCss(n, css); return out; }
  if (svgHost(d)) { const svg = await svgOf(n); if (d.shape) { css['clip-path'] = 'none'; css['background-color'] = 'transparent'; css['background-image'] = svg ? `url("data:image/svg+xml,${encodeURIComponent(svg)}")` : null; css['background-size'] = '100% 100%'; css['background-repeat'] = 'no-repeat'; } else out.svg = svg; }
  else { fillCss(n, d, css); strokeCss(n, css); radiusCss(n, css); effectsCss(n, css); layoutCss(n, css); const im = dropOf(n) || imageOf(n); if (im) out.img = im; }
  lookCss(n, css); if (DETACHED.has(n.id)) return out; placeCss(n, d, css, picked); sizeCss(n, css); gridChildCss(n, css); marginCss(n, css);
  return out; }

/* ---------- what changed → the page ---------- */
const LAYOUT = ['display', 'flex-direction', 'flex-wrap', 'justify-content', 'align-items', 'align-content', 'row-gap', 'column-gap', 'grid-template-columns', 'grid-template-rows'];
const kidsOf = (n) => n.children.map((c) => { const d = linkOf(c); if (d && d.kind === 'el') return d.n; if (/:margin$/.test(c.name) && 'children' in c && c.children.length === 1) { const k = linkOf(c.children[0]); return k && k.kind === 'el' ? k.n : null; } return null; }).filter(Boolean).slice(0, 40);
const SENT = new Map(); // figma id → what the page has from us now (css key → value, text, svg…); unknown after a restart
const same = (a, b) => JSON.stringify(a == null ? null : a) === JSON.stringify(b == null ? null : b);
// lengths within a pixel of the baseline are Figma rounding its layout (104.5 → 104 after a resize), not an edit
const pxs = (v) => (typeof v === 'string' && /^-?[\d.]+px( -?[\d.]+px)*$/.test(v) ? v.split(' ').map(parseFloat) : null);
const alike = (a, b) => { if (same(a, b)) return true; const x = pxs(a), y = pxs(b); if (x && y && x.length === y.length) return x.every((v, i) => Math.abs(v - y[i]) < 1); return (a === 'none' || a == null) && y && y.every((v) => Math.abs(v) < 1); };
const EXTRA = ['text', 'segments', 'svg', 'attr', 'img'];
// with a size the outcome check pinned, if any
async function sendState(n, d, picked) { const cur = await stateOf(n, d, picked); const fix = FIX.get(n.id); if (fix) Object.assign(cur.css, fix); const base = d.base || { css: {} }; const last = SENT.get(n.id); const e = { n: d.n }; let any = false; const css = {};
  // a pinned size goes out even when it equals the baseline: the page shows something else
  for (const k of Object.keys(cur.css)) { const want = fix && k in fix ? String(fix[k]) : cur.css[k] == null || alike(cur.css[k], base.css[k]) ? null : String(cur.css[k]); if (!last || !same(last.css[k], want)) { css[k] = want; any = true; } }
  // what was sent before and no longer applies (no stroke now, no absolute position…) goes back to the page's own; moves
  // are only computed while the layer is selected, so theirs stays
  if (last) for (const k of Object.keys(last.css)) if (!(k in cur.css) && last.css[k] != null && k !== 'translate') { css[k] = null; any = true; }
  // an alignment, gap or wrap needs its layout: Figma shows plain block containers as vertical auto layout, and on the page
  // align-items does nothing to a block. The context goes with it (and goes back with it).
  // the context stays while any of those is sent (the plain diff would drop it: it equals Figma's original) and goes with them
  const depOn = ['justify-content', 'align-items', 'align-content', 'flex-wrap', 'row-gap', 'column-gap'].some((k) => (k in css ? css[k] : last ? last.css[k] : null) != null);
  for (const k of ['display', 'flex-direction']) { if (!(k in cur.css)) continue; const want = depOn && cur.css[k] != null ? String(cur.css[k]) : cur.css[k] == null || alike(cur.css[k], base.css[k]) ? null : String(cur.css[k]);
    if (last && same(last.css[k], want)) delete css[k]; else { css[k] = want; any = true; } }
  // a size from Figma is the whole box, as in Figma
  if ((css.width && css.width !== 'auto') || (css.height && css.height !== 'auto')) { css['box-sizing'] = 'border-box'; any = true; }
  if (any) e.css = css;
  // the elements its children are: a frame the importer merged from two (a section and its content wrapper) has its layout
  // on the inner one, where the children are; the page puts alignment, gaps and direction there
  if (e.css && LAYOUT.some((k) => k in e.css) && 'children' in n) e.kids = kidsOf(n);
  for (const k of EXTRA) { if (!(k in cur) && !(k in base)) continue; const want = same(cur[k], base[k]) ? null : cur[k]; if (!last || !same(last[k], want)) { e[k] = want; any = true; } }
  if (!any) return;
  if (e.img) { const src = await upload(e.img.hash, d.cap); if (!src) { note(`img${e.img.hash}`, 'The new image could not reach Stardust'); delete e.img; } else e.img = { src, fit: e.img.fit, hash: e.img.hash }; }
  const next = last || { css: {} }; if (e.css) Object.assign(next.css, e.css); for (const k of EXTRA) if (k in e) next[k] = k === 'img' && e.img ? { hash: e.img.hash, fit: e.img.fit } : e[k]; SENT.set(n.id, next);
  queueEdit(d.cap, e); scheduleCheck(d.cap, n.id); }
// the order of a linked frame's linked children. In auto layout it is the flow (and an element moved in from another frame
// moves on the page): the page puts its elements in the same order. In a grid or a free frame, cells and positions stay
// and the order is only which is in front ("Bring to front"): the page gets z-index, its elements stay where they are.
const seq = (k) => { const m = /(\d+)$/.exec(k); return m ? Number(m[1]) : 0; };
function orderOf(p, arrived) { const pd = p && LINK.get(p.id); if (!pd || pd.n === 'sl-parts' || !('children' in p)) return;
  const all = p.children.filter((c) => { const x = LINK.get(c.id); return x && x.kind === 'el' && !DETACHED.has(c.id); }); const flow = arrived || p.layoutMode === 'HORIZONTAL' || p.layoutMode === 'VERTICAL';
  // in auto layout, a layer set to absolute is out of the flow: its order there is only what is in front
  const inFlow = flow ? all.filter((c) => c.layoutPositioning !== 'ABSOLUTE') : []; const stacked = all.filter((c) => inFlow.indexOf(c) < 0);
  if (inFlow.length) queueEdit(pd.cap, { n: pd.n, order: inFlow.map((c) => LINK.get(c.id).n) });
  const dom = all.map((c) => LINK.get(c.id).n).sort((a, b) => seq(a) - seq(b)); const moved = stacked.some((c) => dom.indexOf(LINK.get(c.id).n) !== all.indexOf(c));
  stacked.forEach((c) => { const x = LINK.get(c.id); queueEdit(x.cap, { n: x.n, css: { 'z-index': moved ? String(all.indexOf(c) + 1) : null } }); }); }

const queue = named(); let timer = null; let testing = false;
/* OWN-START */
// what is queued by node is looked up as the queue's own (a node named as every object is has nothing queued)
const own = (o, k) => (Object.prototype.hasOwnProperty.call(o, k) ? o[k] : undefined);
/* OWN-END */
function queueEdit(cap, e) { const q = (queue[cap] = queue[cap] || {}); const cur = own(q, e.n) || { n: e.n }; if (e.css) cur.css = Object.assign(cur.css || {}, e.css); for (const k of EXTRA.concat(['order', 'removed', 'kids'])) if (k in e) cur[k] = e[k]; if (testing) cur.test = true; q[e.n] = cur;
  if (!timer) timer = setTimeout(flush, 40); }
function flush() { if (timer) { clearTimeout(timer); timer = null; } for (const c of Object.keys(queue)) { const edits = Object.values(queue[c]); delete queue[c]; ui({ type: 'edits', cap: c, edits }); } }

const noted = {};
const note = (key, text) => { if (noted[key]) return; noted[key] = 1; ui({ type: 'status', text }); };
const linkOf = (n) => (n && !n.removed ? LINK.get(n.id) : null);
// the layer whose CSS a change feeds: itself, the SVG it is drawn in, or (for a :margin wrapper) the element inside
function owner(n) { const d = linkOf(n); if (d) return [n, d];
  for (let p = n.parent; p && p.type !== 'PAGE'; p = p.parent) { const pd = linkOf(p); if (pd && svgHost(pd)) return [p, pd]; if (pd) break; }
  if (/:margin$/.test(n.name) && 'children' in n && n.children.length === 1 && linkOf(n.children[0])) return [n.children[0], linkOf(n.children[0])];
  return null; }
const inPart = (n) => { for (let x = n; x && x.type !== 'PAGE'; x = x.parent) if (x.getPluginData('slcap')) return true; return false; };

const dirty = new Map(); let busy = null;
function touch(n, d) { dirty.set(n.id, [n, d]); if (!busy) busy = Promise.resolve().then(drain); return busy; }
async function drain() { const picked = {}; figma.currentPage.selection.forEach((s) => { picked[s.id] = 1; });
  while (dirty.size) { const items = Array.from(dirty.values()); dirty.clear(); for (const [n, d] of items) if (!n.removed) await sendState(n, d, !!picked[n.id]); }
  busy = null; }

// Some Figma commands rebuild layers: Create component and Flatten delete a layer and create another in its place; Ungroup
// deletes a frame and moves its children up. Neither removes anything on the page: a rebuilt layer keeps the link (a
// component or frame) or is left as it was (a vector); an ungrouped frame stays, and so does where its children are.
const MAKES = ['FRAME', 'COMPONENT', 'INSTANCE'];
const COPIES = new Map(); // figma id of a linked layer → a copy of it (Duplicate, or the first half of a rebuild): if the original goes, the copy takes over
function rebuilt(n, gone) { const raw = n.getPluginData('sl'); let d = null, old = null;
  if (raw) { d = linkIn(n); if (!d) return null; old = gone.indexOf(d.f) >= 0 ? d.f : null; }
  else old = gone.find((g) => { const w = SEEN.get(g); return w && w.name === n.name && n.parent && PARENT.get(g) === n.parent.id; }) || null;
  if (!old) return null; return relink(n, d || LINK.get(old), old); }
function relink(n, d, old) { const was = SEEN.get(old) || {}; COPIES.delete(old);
  if (MAKES.indexOf(n.type) < 0 && n.type !== was.type) { note(`flat${d.n}`, `${n.name}: ${n.type.toLowerCase().replace(/_/g, ' ')} in Figma; on the page it stays as it was`); return old; }
  d.f = n.id; n.setPluginData('sl', JSON.stringify(d)); if (d.root) n.setPluginData('slcap', d.cap); LINK.delete(old); remember(n, d);
  if ('children' in n) n.children.forEach((k) => { if (LINK.has(k.id)) { PARENT.set(k.id, n.id); DETACHED.delete(k.id); } });
  if (SENT.has(old)) { SENT.set(n.id, SENT.get(old)); SENT.delete(old); } if (FIX.has(old)) { FIX.set(n.id, FIX.get(old)); FIX.delete(old); } if (DETACHED.delete(old)) DETACHED.add(n.id);
  touch(n, d); return old; }
const under = (id, set) => { for (let x = PARENT.get(id), i = 0; x && i < 40; x = PARENT.get(x), i += 1) if (set.has(x)) return true; return false; };
// a deleted linked layer with a new one of its name and kind where it was (Create component reports no new layer, only
// the old one gone and its children moved): the new one takes the link
async function standIn(old) { const w = SEEN.get(old), pid = PARENT.get(old); if (!w || !pid) return null; const p = await figma.getNodeByIdAsync(pid); if (!p || p.removed || !('children' in p)) return null;
  // its link data, if it carried it over, names the old one
  const was = (c) => { const raw = c.getPluginData('sl'); if (!raw) return true; try { return JSON.parse(raw).f === old; } catch (e) { return false; } };
  return p.children.find((c) => !c.removed && !linkOf(c) && was(c) && c.name === w.name && MAKES.indexOf(c.type) >= 0) || null; }
const TRACE = []; // while testing: what each change reported (a rebuilt layer's case shows it)
let changes = Promise.resolve();
function onChange(e) { changes = changes.then(() => handle(e)).catch(() => {}); }
async function handle(e) { let created = false; const gone = [];
  if (testing) TRACE.push(e.nodeChanges.map((c) => `${c.type}:${c.id}${c.type === 'CREATE' && !c.node.removed ? `:${c.node.type}:${c.node.getPluginData('sl') ? 'sl' : '-'}` : ''}${c.type === 'DELETE' ? (LINK.has(c.id) ? ':linked' : ':-') : ''}${c.type === 'PROPERTY_CHANGE' ? `:${c.properties.slice(0, 3).join('+')}` : ''}`).join(' ').slice(0, 300));
  for (const c of e.nodeChanges) if (c.type === 'DELETE' && LINK.has(c.id)) gone.push(c.id); else if (c.type === 'DELETE' && DROPS.has(c.id)) redrop(c.id);
  const kept0 = []; for (const id of gone) { const cp = COPIES.get(id); if (cp && !cp.removed && LINK.get(id)) { relink(cp, LINK.get(id), id); kept0.push(id); continue; }
    const si = gone.length < 20 ? await standIn(id) : null; if (testing) TRACE.push(`stand-in for ${id} (${(SEEN.get(id) || {}).name}): ${si ? `${si.type} ${si.id}` : 'none'}`); if (si && LINK.get(id)) { relink(si, LINK.get(id), id); kept0.push(id); } }
  // children moved out of a frame deleted in the same change, into one that was already there: an ungroup (into a new
  // one, made in the same change: the frame was rebuilt, e.g. as a component)
  const made = new Set(e.nodeChanges.filter((c) => c.type === 'CREATE').map((c) => c.id));
  const unwrapped = new Set(e.nodeChanges.filter((c) => c.type === 'PROPERTY_CHANGE' && !c.node.removed && c.properties.indexOf('parent') >= 0 && LINK.has(c.node.id) && gone.indexOf(PARENT.get(c.node.id)) >= 0 && !(c.node.parent && made.has(c.node.parent.id))).map((c) => PARENT.get(c.node.id)));
  const kept = new Set(unwrapped); kept0.forEach((id) => kept.add(id));
  // new layers first: a rebuilt frame is linked again before its children's moves into it are read
  for (const c of e.nodeChanges.filter((x) => x.type === 'CREATE').concat(e.nodeChanges.filter((x) => x.type === 'PROPERTY_CHANGE'))) {
    if (c.type === 'CREATE') { created = true; const n = c.node; if (n.removed) continue; const old = rebuilt(n, gone); if (old) { kept.add(old); continue; } const raw = n.getPluginData('sl');
      if (raw) { const d = linkIn(n); if (!d) continue; if (d.f === n.id) { remember(n, d); SENT.delete(n.id); if (!d.root) queueEdit(d.cap, { n: d.n, removed: null }); touch(n, d); } else { COPIES.set(d.f, n); note(`dup${d.n}`, 'Duplicated layers are not added to the page yet'); } } // undo of a delete: back on the page
      // a new layer: an image dropped on a linked one replaces it (its fill can come a moment later)
      else { FRESH.add(n.id); dropped(n); }
      continue; }
    if (c.type !== 'PROPERTY_CHANGE' || c.node.removed) continue;
    const n = c.node; const props = c.properties;
    // a dropped image moved elsewhere: the image it was on gets its own back, and the one it is on now (if any) takes it
    if (DROPS.has(n.id) && props.indexOf('parent') >= 0 && DROPS.get(n.id).t !== dropTarget(n)) { const was = DROPS.get(n.id).t; DROPS.delete(n.id); if (!was.removed && linkOf(was)) touch(was, linkOf(was)); }
    if (DROPS.has(n.id)) { redrop(n.id); continue; } if (FRESH.has(n.id) && dropped(n)) continue;
    for (const p of props) { const cov = COVERAGE[p]; if (!cov) note(`?${p}`, `Not classified yet: ${p}`); else if (cov[0] === 'later' && inPart(n)) note(`later${p}`, `Not sent to the page yet: ${p}${cov[2] ? ` (${cov[2]})` : ''}`); }
    // dragged out of its part (onto the canvas): removed on the page; dragged back: there again. Into another part: not yet
    if (props.indexOf('parent') >= 0 && LINK.get(n.id) && !LINK.get(n.id).root) { const d = LINK.get(n.id); const now = capOf(n);
      if (now !== d.cap) { if (now) note(`into${n.id}`, 'Moving a layer into another part is not sent to the page yet'); else { OUT.add(n.id); queueEdit(d.cap, { n: d.n, removed: true }); } continue; }
      if (OUT.delete(n.id)) queueEdit(d.cap, { n: d.n, removed: null }); }
    if (props.indexOf('parent') >= 0 && LINK.get(n.id)) { const was = PARENT.get(n.id); const now = n.parent && n.parent.id; PARENT.set(n.id, now); const np = n.parent;
      // grouped or framed in Figma (a parent the page doesn't have), or ungrouped: on the page it stays where it is
      const wrap = !!np && np.type !== 'PAGE' && !linkOf(np) && !/:margin$/.test(np.name) && !np.getPluginData('slcap');
      if (wrap || unwrapped.has(was)) { DETACHED.add(n.id); note(`wrap${n.id}`, wrap ? `${n.name} grouped in Figma: on the page it stays where it is` : `Ungrouped in Figma: on the page ${n.name} stays where it is`); }
      else if (DETACHED.delete(n.id)) orderOf(np);
      else { orderOf(np, !!was && was !== now); if (was && was !== now) figma.getNodeByIdAsync(was).then((p) => { if (p && !p.removed) orderOf(p); }); } }
    if (!props.some((p) => !COVERAGE[p] || (COVERAGE[p][0] !== 'ignore' && COVERAGE[p][0] !== 'later'))) continue;
    // the designer changed it: its correction (if any) goes, and the check runs again
    const o = owner(n); if (o) { FIX.delete(o[0].id); touch(o[0], o[1]); if ('children' in n && !/:margin$/.test(n.name)) n.children.forEach((k) => { const kd = linkOf(k); if (kd) touch(k, kd); }); }
    else if (inPart(n)) note(`@${n.id}`, `Not linked to the page: ${n.name}`); }
  for (const id of unwrapped) note(`unwrap${id}`, 'Ungrouped in Figma: the page keeps the element');
  const left = gone.filter((id) => !kept.has(id) && !under(id, kept)); for (const id of gone) if (kept.has(id) && LINK.get(id) && LINK.get(id).f !== id) LINK.delete(id);
  if (left.length) deleted(left);
  if (created) setTimeout(scan, 60); }
const OUT = new Set(); // layers dragged out of their part
const capOf = (n) => { for (let x = n; x && x.type !== 'PAGE'; x = x.parent) { const c = x.getPluginData('slcap'); if (c) return c; } return null; };
// Deleting the part (or a layer that is nearly all of it) means "done with this copy": the link closes and the page keeps
// everything. Deleting a layer inside the part removes that element on the page (⌘Z brings it back).
function deleted(ids) { const by = named(); for (const id of ids) { const d = LINK.get(id); (by[d.cap] = by[d.cap] || []).push([id, d]); }
  for (const cap of Object.keys(by)) { const list = by[cap]; const set = new Set(list.map((x) => x[0])); const tops = list.filter((x) => !set.has(PARENT.get(x[0])));
    const rootArea = (tops[0] && tops[0][1].rootArea) || 0; const covered = tops.reduce((sum, x) => sum + (x[1].area || 0), 0); // layers deleted together: emptying the part is closing it
    const closing = list.some((x) => x[1].root) || (rootArea > 0 && covered >= 0.9 * rootArea);
    if (closing) { ui({ type: 'closed', cap }); note(`closed${cap}`, 'Part closed in Figma: the page is unchanged'); for (const [id] of list) SENT.delete(id); continue; }
    for (const [id, d] of tops) queueEdit(cap, { n: d.n, removed: true }); for (const [id] of list) SENT.delete(id); } }

/* ---------- outcome: the page's boxes against Figma's ----------
   Mapping properties one by one misses what a property means in context (an alignment on a Fill item is nothing in Figma
   and shrinks the box in CSS). So after edits, the boxes of the layers touched, their parent and children are compared:
   Figma's (relative to their part) against the page's (the same). A clear mismatch in size (over 4 px and over 10%) gets
   the size Figma shows, pinned on the element, and is checked again; what still differs is named in the panel. */
const FIX = new Map(); const CHECK = named();
const rootOf = (n) => { let x = n; while (x.parent && x.parent.type !== 'PAGE' && !x.getPluginData('slcap')) x = x.parent; return x; };
// the box a layer is measured from: its part (one of several in a combined frame), as on the page
function anchorOf(n) { const root = rootOf(n); const rd = linkOf(root); if (rd && rd.n === 'sl-parts') { let x = n; while (x.parent && x.parent !== root) x = x.parent; return x; } return root; }
const boxOf = (n, a) => { const t = n.absoluteTransform, at = a.absoluteTransform; return { x: t[0][2] - at[0][2], y: t[1][2] - at[1][2], w: n.width, h: n.height }; };
const off = (f, p, size) => Math.abs(f - p) > Math.max(4, 0.1 * Math.max(size, 1));
function scheduleCheck(cap, id) { if (testing) return; const c = (CHECK[cap] = CHECK[cap] || { ids: new Set(), t: null }); c.ids.add(id); clearTimeout(c.t); c.t = setTimeout(() => { const ids = Array.from(c.ids); c.ids.clear(); outcome(cap, ids, 0); }, 700); }
async function measure(cap, list) { const items = list.map(([n, d]) => { const a = anchorOf(n); const ad = linkOf(a); return ad ? { n, d, a: ad.n, fig: boxOf(n, a) } : null; }).filter(Boolean); if (!items.length) return [];
  const r = await probe(cap, items[0].d.n, { rects: items.map((x) => ({ n: x.d.n, anchor: x.a })) }); return items.map((x) => Object.assign(x, { page: r.rects ? r.rects[x.d.n] : null })); }
const mismatches = (res) => res.filter((x) => x.page).map((x) => Object.assign(x, { sz: off(x.fig.w, x.page.w, x.fig.w) || off(x.fig.h, x.page.h, x.fig.h), pos: off(x.fig.x, x.page.x, x.fig.w) || off(x.fig.y, x.page.y, x.fig.h) })).filter((x) => x.sz || x.pos);
async function outcome(cap, ids, round) { const set = new Map(); const add = (n) => { const d = n && linkOf(n); if (d && d.kind === 'el' && !svgHost(d) && n.visible) set.set(n.id, [n, d]); };
  for (const id of ids) { const n = await figma.getNodeByIdAsync(id); if (!n || n.removed) continue; add(n); if (n.parent) add(n.parent); if ('children' in n) n.children.slice(0, 12).forEach(add); }
  const list = Array.from(set.values()).slice(0, 40); if (!list.length) return []; const bad = mismatches(await measure(cap, list));
  const touchedIds = new Set(ids);
  // a size is pinned where the designer touched the layer, or where Figma holds it fixed (a hugging wrapper is never pinned:
  // its content decides it)
  const fixedW = (b) => touchedIds.has(b.n.id) || b.n.layoutSizingHorizontal === 'FIXED', fixedH = (b) => touchedIds.has(b.n.id) || b.n.layoutSizingVertical === 'FIXED';
  const pinnable = bad.filter((b) => b.sz && ((off(b.fig.w, b.page.w, b.fig.w) && fixedW(b)) || (off(b.fig.h, b.page.h, b.fig.h) && fixedH(b))));
  if (pinnable.length && round === 0) { for (const b of pinnable) { const fix = Object.assign({}, FIX.get(b.n.id)); if (off(b.fig.w, b.page.w, b.fig.w) && fixedW(b)) fix.width = px(b.fig.w); if (off(b.fig.h, b.page.h, b.fig.h) && fixedH(b)) fix.height = px(b.fig.h); FIX.set(b.n.id, fix); touch(b.n, b.d); }
    await busy; flush(); await sleep(600); return outcome(cap, ids, 1); }
  if (bad.length && !testing) { const names = bad.map((b) => `${b.n.name} (${b.sz ? 'size' : 'position'})`); ui({ type: 'status', text: `Not as in Figma on the page: ${names.slice(0, 3).join(', ')}${names.length > 3 ? '…' : ''}` }); }
  return bad; }

figma.ui.onmessage = async (m) => {
  // Stardust restarts the plugin (new code): it closes, and the API starts it again from the Plugins menu
  if (m.type === 'close') { flush(); figma.closePlugin(); return; }
  // before a paste from Stardust: nothing selected, so the part lands on the canvas, not inside a selected frame
  // the panel steps aside for a moment: if it had the keyboard, ⌘V would go to it, not to the canvas
  if (m.type === 'prepare') { figma.currentPage.selection = []; figma.ui.hide(); clearTimeout(reshow); reshow = setTimeout(() => figma.ui.show(), 2500); ui({ type: 'ack', id: m.id, uiFocused: m.uiFocused }); return; }
  if (m.type === 'tree') { const ids = waiting[m.cap] || []; delete waiting[m.cap]; if (!m.tree) return ui({ type: 'status', text: m.why || `Stardust has no part ${m.cap}: open it again from the page.` });
    for (const id of ids) { const root = await figma.getNodeByIdAsync(id); if (root && !root.removed) await link(root, m.cap, m.tree, m.label, m.thread); } }
  if (m.type === 'server') { await figma.clientStorage.setAsync('api', m.api); return; }
  // the layers the panel lists as not linked: selected and in view
  if (m.type === 'select') { const ns = []; for (const id of (m.ids || []).slice(0, 60)) { const n = await figma.getNodeByIdAsync(id); if (n && !n.removed) ns.push(n); } if (ns.length) { figma.currentPage.selection = ns; figma.viewport.scrollAndZoomIntoView(ns); } return; }
  // the panel grows for its list, and goes back
  if (m.type === 'size') { figma.ui.resize(260, Math.max(84, Math.min(420, Number(m.height) || 84))); return; }
  if (m.type === 'selftest') selfTest(m.only);
  if (m.type === 'imaged') { const w = UPLOADS.get(m.id); if (w) { UPLOADS.delete(m.id); w(m.url || null); } }
  if (m.type === 'probed') { const w = PROBES.get(m.id); if (w) { PROBES.delete(m.id); w(m.result || { error: 'no answer' }); } }
};

/* ---------- self-test ---------- */
// Each supported property, changed on the part: the page's computed style must say the same, and must go back after.
const PROBES = new Map(); let pseq = 0;
const probe = (cap, n, ask) => new Promise((res) => { const id = `q${++pseq}`; PROBES.set(id, res); ui({ type: 'probe', id, cap, n, ask }); setTimeout(() => { if (PROBES.has(id)) { PROBES.delete(id); res({ error: 'no answer from the page' }); } }, 4000); });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
function matches(want, got) { if (got == null) return false; const w = String(want).trim(), g = String(got).trim(); if (w === g) return true;
  if (w.startsWith('~')) return g.toLowerCase().indexOf(w.slice(1).toLowerCase()) >= 0; if (w.endsWith('*')) return g.indexOf(w.slice(0, -1)) === 0;
  if (/^-?[\d.]+(px|deg|%)?$/.test(w) && Math.abs(parseFloat(w) - parseFloat(g)) < 0.06) return true;
  if (/^rgba?\(/.test(w) && /^rgba?\(/.test(g)) { const a = w.match(/[\d.]+/g).map(Number), b = g.match(/[\d.]+/g).map(Number); if (a.length === 3) a.push(1); if (b.length === 3) b.push(1); return a.every((x, i) => Math.abs(x - b[i]) < (i === 3 ? 0.01 : 1.01)); }
  return false; }
const askOf = (keys) => ({ props: keys.filter((k) => k[0] !== '$'), text: keys.indexOf('$text') >= 0, html: keys.indexOf('$html') >= 0, order: keys.indexOf('$order') >= 0, src: keys.indexOf('$src') >= 0 });
const valueOf = (r, k) => (k === '$text' ? r.text : k === '$html' ? r.html : k === '$order' ? r.order : k === '$src' ? r.src : (r.values || {})[k]);
const solid = (r, g, b) => [{ type: 'SOLID', color: { r: r / 255, g: g / 255, b: b / 255 } }];
const frames = (root) => [root].concat(root.findAll(() => true)).filter((n) => { const d = linkOf(n); return d && d.kind === 'el' && d.n !== 'sl-parts' && n.type === 'FRAME' && !svgHost(d) && ['IMG', 'PICTURE'].indexOf(d.tag) < 0; });
const flex = (root) => frames(root).filter((n) => n.layoutMode === 'HORIZONTAL' || n.layoutMode === 'VERTICAL');
const grids = (root) => frames(root).filter((n) => n.layoutMode === 'GRID');
const texts = (root) => root.findAll((n) => n.type === 'TEXT' && !!linkOf(n) && !n.hasMissingFont && n.fontName !== figma.mixed);
const CASES = [
  ['paddingLeft', flex, (n) => { n.paddingLeft += 7; }, (n) => ({ 'padding-left': px(n.paddingLeft) })],
  ['paddingTop', flex, (n) => { n.paddingTop += 7; }, (n) => ({ 'padding-top': px(n.paddingTop) })],
  ['paddingRight', flex, (n) => { n.paddingRight += 7; }, (n) => ({ 'padding-right': px(n.paddingRight) })],
  ['paddingBottom', flex, (n) => { n.paddingBottom += 7; }, (n) => ({ 'padding-bottom': px(n.paddingBottom) })],
  ['itemSpacing', (r) => flex(r).filter((n) => n.children.length > 1 && n.primaryAxisAlignItems !== 'SPACE_BETWEEN'), (n) => { n.itemSpacing += 5; }, (n) => ({ [n.layoutMode === 'HORIZONTAL' ? 'column-gap' : 'row-gap']: px(n.itemSpacing) })],
  ['primaryAxisAlignItems', flex, (n) => { n.primaryAxisAlignItems = n.primaryAxisAlignItems === 'CENTER' ? 'MAX' : 'CENTER'; }, (n) => ({ 'justify-content': ALIGN[n.primaryAxisAlignItems] })],
  ['counterAxisAlignItems', flex, (n) => { n.counterAxisAlignItems = n.counterAxisAlignItems === 'CENTER' ? 'MAX' : 'CENTER'; }, (n) => ({ 'align-items': ALIGN[n.counterAxisAlignItems] })],
  ['layoutWrap', (r) => flex(r).filter((n) => n.layoutMode === 'HORIZONTAL'), (n) => { n.layoutWrap = n.layoutWrap === 'WRAP' ? 'NO_WRAP' : 'WRAP'; }, (n) => ({ 'flex-wrap': n.layoutWrap === 'WRAP' ? 'wrap' : 'nowrap' })],
  ['layoutMode', flex, (n) => { n.layoutMode = n.layoutMode === 'HORIZONTAL' ? 'VERTICAL' : 'HORIZONTAL'; }, (n) => ({ 'flex-direction': n.layoutMode === 'HORIZONTAL' ? 'row' : 'column' })],
  ['grid gaps', grids, (n) => { n.gridColumnGap += 6; n.gridRowGap += 4; }, (n) => ({ 'column-gap': px(n.gridColumnGap), 'row-gap': px(n.gridRowGap) })],
  ['grid columns', (r) => grids(r).filter((n) => n.gridColumnCount > 1), (n) => { n.gridColumnSizes = n.gridColumnSizes.map((t, i) => (i === 0 ? { type: 'FIXED', value: 120 } : t)); }, () => ({ 'grid-template-columns': '120px*' })],
  ['fills', frames, (n) => { n.fills = solid(18, 52, 86); }, () => ({ 'background-color': 'rgb(18, 52, 86)' })],
  ['fills (gradient)', frames, (n) => { n.fills = [{ type: 'GRADIENT_LINEAR', gradientTransform: [[1, 0, 0], [0, 1, 0]], gradientStops: [{ position: 0, color: { r: 1, g: 0, b: 0, a: 1 } }, { position: 1, color: { r: 0, g: 0, b: 1, a: 1 } }] }]; }, () => ({ 'background-image': 'linear-gradient(90deg, rgb(255, 0, 0) 0%, rgb(0, 0, 255) 100%)' })],
  ['fillStyleId', frames, async (n) => { const s = figma.createPaintStyle(); s.name = 'sl-selftest'; s.paints = solid(120, 30, 200); await n.setFillStyleIdAsync(s.id); return () => { s.remove(); }; }, () => ({ 'background-color': 'rgb(120, 30, 200)' })],
  ['strokes (inside)', frames, (n) => { n.strokes = solid(0, 128, 0); n.strokeWeight = 3; n.strokeAlign = 'INSIDE'; }, () => ({ 'border-top-width': '3px', 'border-top-style': 'solid', 'border-top-color': 'rgb(0, 128, 0)' })],
  ['strokeAlign (outside)', frames, (n) => { n.strokes = solid(0, 128, 0); n.strokeWeight = 3; n.strokeAlign = 'OUTSIDE'; }, () => ({ 'outline-width': '3px', 'outline-style': 'solid', 'outline-offset': '0px' })],
  ['stokeTopWeight', frames, (n) => { n.strokes = solid(0, 0, 0); n.strokeAlign = 'INSIDE'; n.strokeWeight = 1; n.strokeTopWeight = 5; }, () => ({ 'border-top-width': '5px', 'border-left-width': '1px' })],
  ['dashPattern', frames, (n) => { n.strokes = solid(0, 0, 0); n.strokeAlign = 'INSIDE'; n.strokeWeight = 2; n.dashPattern = [4, 4]; }, () => ({ 'border-top-style': 'dashed' })],
  ['cornerRadius', frames, (n) => { n.cornerRadius = 12; }, () => ({ 'border-top-left-radius': '12px', 'border-bottom-right-radius': '12px' })],
  ['topRightRadius', frames, (n) => { n.topRightRadius = 20; }, () => ({ 'border-top-right-radius': '20px' })],
  ['effects (shadow)', frames, (n) => { n.effects = [{ type: 'DROP_SHADOW', color: { r: 0, g: 0, b: 0, a: 0.25 }, offset: { x: 2, y: 4 }, radius: 8, spread: 0, visible: true, blendMode: 'NORMAL' }]; }, () => ({ 'box-shadow': 'rgba(0, 0, 0, 0.25) 2px 4px 8px 0px' })],
  ['effects (layer blur)', frames, (n) => { n.effects = [{ type: 'LAYER_BLUR', radius: 8, visible: true }]; }, () => ({ filter: 'blur(4px)' })],
  ['effects (background blur)', frames, (n) => { n.effects = [{ type: 'BACKGROUND_BLUR', radius: 8, visible: true }]; }, () => ({ 'backdrop-filter': 'blur(4px)' })],
  ['opacity', frames, (n) => { n.opacity = 0.5; }, () => ({ opacity: '0.5' })],
  ['blendMode', frames, (n) => { n.blendMode = 'MULTIPLY'; }, () => ({ 'mix-blend-mode': 'multiply' })],
  ['visible', frames, (n) => { n.visible = false; }, () => ({ display: 'none' })],
  ['clipsContent', frames, (n) => { n.clipsContent = !n.clipsContent; }, (n) => ({ 'overflow-x': n.clipsContent ? 'hidden' : 'visible' })],
  ['rotation', frames, (n) => { figma.currentPage.selection = [n]; n.rotation = 10; }, () => ({ rotate: '-10deg' })],
  ['width', (r) => frames(r).filter((n) => (n.layoutSizingHorizontal || 'FIXED') === 'FIXED' && n.width > 60), (n) => { figma.currentPage.selection = [n]; n.resize(n.width - 20, n.height); }, (n) => ({ width: px(n.width) })],
  ['maxWidth', (r) => frames(r).filter((n) => n.parent && n.parent.layoutMode && n.parent.layoutMode !== 'NONE'), (n) => { n.maxWidth = n.width + 40; }, (n) => ({ 'max-width': px(n.maxWidth) })],
  ['fontSize', texts, (n) => { n.fontSize = n.fontSize + 4; }, (n) => ({ 'font-size': px(n.fontSize) })],
  ['fontName', texts, async (n) => { const styles = (await figma.listAvailableFontsAsync()).filter((f) => f.fontName.family === n.fontName.family && f.fontName.style !== n.fontName.style); if (!styles.length) return 'skip'; await figma.loadFontAsync(styles[0].fontName); n.fontName = styles[0].fontName; }, (n) => ({ 'font-weight': weightOf(n.fontName.style) })],
  ['lineHeight', texts, (n) => { n.lineHeight = { unit: 'PIXELS', value: 40 }; }, () => ({ 'line-height': '40px' })],
  ['letterSpacing', texts, (n) => { n.letterSpacing = { unit: 'PIXELS', value: 2 }; }, () => ({ 'letter-spacing': '2px' })],
  ['textCase', texts, (n) => { n.textCase = 'UPPER'; }, () => ({ 'text-transform': 'uppercase' })],
  ['textDecoration', texts, (n) => { n.textDecoration = 'UNDERLINE'; }, () => ({ 'text-decoration-line': 'underline' })],
  ['textAlignHorizontal', texts, (n) => { n.textAlignHorizontal = n.textAlignHorizontal === 'CENTER' ? 'RIGHT' : 'CENTER'; }, (n) => ({ 'text-align': n.textAlignHorizontal === 'CENTER' ? 'center' : 'right' })],
  ['paragraphIndent', texts, (n) => { n.paragraphIndent = 20; }, () => ({ 'text-indent': '20px' })],
  ['textWrapStyle', texts, (n) => { n.textWrapStyle = 'BALANCE'; }, () => ({ 'text-wrap-style': 'balance' })],
  ['maxLines', texts, (n) => { n.textTruncation = 'ENDING'; n.maxLines = 1; }, () => ({ '-webkit-line-clamp': '1' })],
  ['leadingTrim', texts, (n) => { n.leadingTrim = 'CAP_HEIGHT'; }, () => ({ 'text-box-trim': 'trim-both' })],
  ['fills (text)', texts, (n) => { n.fills = solid(200, 20, 120); }, () => ({ color: 'rgb(200, 20, 120)' })],
  ['characters', texts, (n) => { n.characters = `${n.characters} ✓`; }, () => ({ $text: '~✓' })],
  ['styledTextSegments', (r) => texts(r).filter((n) => n.characters.length > 4), (n) => { n.setRangeFontSize(0, 3, n.fontSize + 10); }, () => ({ $html: '~<span' })],
  ['fills (cut shape)', (r) => r.findAll((n) => { const o = owner(n); return n.type === 'VECTOR' && !!o && o[1].shape; }), (n) => { n.fills = solid(255, 200, 0); }, () => ({ 'background-image': '~data:image/svg+xml' })],
  ['strokes (icon)', (r) => r.findAll((n) => { const o = owner(n); return n.type === 'VECTOR' && !!o && o[1].tag === 'SVG' && !o[1].shape; }), (n) => { n.strokes = solid(255, 0, 0); }, () => ({ $html: '~#FF0000' })],
  ['fills (image)', (r) => r.findAll((n) => { const d = linkOf(n); return !!d && (d.tag === 'IMG' || d.tag === 'PICTURE') && !!imageOf(n); }), (n) => { const img = figma.createImage(figma.base64Decode('iVBORw0KGgoAAAANSUhEUgAAAAQAAAAECAIAAAAmkwkpAAAAEElEQVR4nGN4ViECRwzEcQBmshch7bOy7QAAAABJRU5ErkJggg==')); n.fills = [{ type: 'IMAGE', imageHash: img.hash, scaleMode: 'FIT' }]; }, () => ({ $src: '~/figma/img/', 'object-fit': 'contain' })],
  ['drop (an image file onto an image)', (r) => r.findAll((n) => { const d = linkOf(n); return !!d && (d.tag === 'IMG' || d.tag === 'PICTURE') && !!imageOf(n) && 'appendChild' in n; }), (n) => { const img = figma.createImage(figma.base64Decode('iVBORw0KGgoAAAANSUhEUgAAAAQAAAAECAIAAAAmkwkpAAAAEElEQVR4nGN4ViECRwzEcQBmshch7bOy7QAAAABJRU5ErkJggg==')); const x = figma.createRectangle(); x.resize(40, 30); x.fills = [{ type: 'IMAGE', imageHash: img.hash, scaleMode: 'FILL' }]; n.appendChild(x); return () => { x.remove(); }; }, () => ({ $src: '~/figma/img/', 'object-fit': 'cover' })],
  ['parent (reorder)', (r) => frames(r).filter((n) => (n.layoutMode === 'HORIZONTAL' || n.layoutMode === 'VERTICAL') && n.children && n.children.filter((c) => linkOf(c) && linkOf(c).kind === 'el').length > 1), (n) => { const first = n.children.find((c) => linkOf(c) && linkOf(c).kind === 'el'); const at = n.children.indexOf(first); n.appendChild(first); orderOf(n); return () => { n.insertChild(at, first); orderOf(n); }; }, (n) => ({ $order: n.children.map((c) => linkOf(c)).filter((x) => x && x.kind === 'el').map((x) => x.n).join(',') })],
  ['parent (in front)', (r) => frames(r).filter((n) => { const p = n.parent; if (!p || !linkOf(p) || inParts(n) || p.layoutMode === 'HORIZONTAL' || p.layoutMode === 'VERTICAL') return false; const k = p.children.filter((c) => linkOf(c) && linkOf(c).kind === 'el'); return k.length > 1 && k[k.length - 1] !== n; }), (n) => { const p = n.parent; const at = p.children.indexOf(n); p.appendChild(n); orderOf(p); return () => { p.insertChild(at, n); orderOf(p); }; }, (n) => ({ 'z-index': String(n.parent.children.filter((c) => linkOf(c) && linkOf(c).kind === 'el').length) })],
];
// The layout matrix: sizing (fill, hug, fixed) and alignment in flex, grid and free frames, where a property's meaning
// depends on its context. These are judged by the boxes (the outcome check), not by CSS strings.
const inParent = (pred) => (r) => [r].concat(r.findAll(() => true)).filter((n) => { const d = linkOf(n); return d && d.kind === 'el' && d.n !== 'sl-parts' && n.type === 'FRAME' && !svgHost(d) && n.parent && n.parent.type === 'FRAME' && pred(n.parent.layoutMode || 'NONE') && !!linkOf(n.parent); });
const inFlex = inParent((m) => m === 'HORIZONTAL' || m === 'VERTICAL'), inGrid = inParent((m) => m === 'GRID'), inFree = (r) => inParent((m) => m === 'NONE')(r).filter((n) => !inParts(n));
const attempt = (fn) => (n) => { try { return fn(n); } catch (e) { return 'skip'; } }; // a combination Figma refuses is skipped, not failed
const keepSizing = (n) => { const w = [n.layoutSizingHorizontal, n.layoutSizingVertical, n.width, n.height]; return () => { try { n.layoutSizingHorizontal = w[0]; n.layoutSizingVertical = w[1]; if (w[0] === 'FIXED' || w[1] === 'FIXED') n.resize(w[2], w[3]); } catch (e) { /* as it was */ } }; };
const across = (n) => (n.parent.layoutMode === 'VERTICAL' ? 'layoutSizingHorizontal' : 'layoutSizingVertical'), along = (n) => (n.parent.layoutMode === 'VERTICAL' ? 'layoutSizingVertical' : 'layoutSizingHorizontal');
CASES.push(
  ['grid item · fill, aligned right', inGrid, attempt((n) => { const back = keepSizing(n); const a = n.gridChildHorizontalAlign; n.layoutSizingHorizontal = 'FILL'; n.gridChildHorizontalAlign = 'MAX'; return () => { n.gridChildHorizontalAlign = a; back(); }; }), () => ({ $geom: 1 })],
  ['grid item · fill, aligned bottom', inGrid, attempt((n) => { const back = keepSizing(n); const a = n.gridChildVerticalAlign; n.layoutSizingVertical = 'FILL'; n.gridChildVerticalAlign = 'MAX'; return () => { n.gridChildVerticalAlign = a; back(); }; }), () => ({ $geom: 1 })],
  ['grid item · fixed narrower, aligned right', inGrid, attempt((n) => { const back = keepSizing(n); const a = n.gridChildHorizontalAlign; n.layoutSizingHorizontal = 'FIXED'; n.resize(Math.max(40, n.width * 0.6), n.height); n.gridChildHorizontalAlign = 'MAX'; return () => { n.gridChildHorizontalAlign = a; back(); }; }), () => ({ $geom: 1 })],
  ['flex item · fill across, parent aligned end', inFlex, attempt((n) => { const back = keepSizing(n); const p = n.parent, a = p.counterAxisAlignItems; p.counterAxisAlignItems = 'MAX'; n[across(n)] = 'FILL'; return () => { p.counterAxisAlignItems = a; back(); }; }), () => ({ $geom: 1 })],
  ['flex item · fill along', inFlex, attempt((n) => { const back = keepSizing(n); n[along(n)] = 'FILL'; return back; }), () => ({ $geom: 1 })],
  ['flex item · hug', (r) => inFlex(r).filter((n) => n.layoutMode && n.layoutMode !== 'NONE'), attempt((n) => { const back = keepSizing(n); n.layoutSizingHorizontal = 'HUG'; return back; }), () => ({ $geom: 1 })],
  ['flex item · fixed narrower, parent centred', inFlex, attempt((n) => { const back = keepSizing(n); const p = n.parent, a = p.counterAxisAlignItems; p.counterAxisAlignItems = 'CENTER'; n.layoutSizingHorizontal = 'FIXED'; n.resize(Math.max(40, n.width * 0.7), n.height); return () => { p.counterAxisAlignItems = a; back(); }; }), () => ({ $geom: 1 })],
  ['flex frame · space between', (r) => flex(r).filter((n) => n.children.length > 1 && !!linkOf(n.children[0])), attempt((n) => { const a = n.primaryAxisAlignItems; n.primaryAxisAlignItems = 'SPACE_BETWEEN'; return () => { n.primaryAxisAlignItems = a; }; }), () => ({ $geom: 1 })],
  ['free item · moved', inFree, attempt((n) => { figma.currentPage.selection = [n]; n.x += 24; n.y += 12; }), () => ({ $geom: 1 })],
);
// Commands whose meaning depends on where the layer is, and commands that rebuild layers: the page must follow what Figma
// shows, or keep what it has (never lose an element). Those marked last can't be undone by a plugin and run at the end.
const elKids = (n) => ('children' in n ? n.children.filter((c) => linkOf(c) && linkOf(c).kind === 'el') : []);
const inner = (r) => frames(r).filter((n) => n !== r && !inParts(n) && !linkOf(n).root);
const sizings = (n) => n.children.map((c) => [c, c.layoutSizingHorizontal, c.layoutSizingVertical, c.layoutPositioning]);
const resize = (ks) => ks.forEach(([c, h, v, pos]) => { try { c.layoutPositioning = pos; c.layoutSizingHorizontal = h; c.layoutSizingVertical = v; } catch (e) { /* as it was */ } });
CASES.push(
  ['relativeTransform (flip)', inner, attempt((n) => { const m = n.relativeTransform; n.relativeTransform = [[-m[0][0], m[0][1], m[0][2] + m[0][0] * n.width], [-m[1][0], m[1][1], m[1][2] + m[1][0] * n.width]]; return () => { n.relativeTransform = m; }; }), () => ({ scale: '-1 1' })],
  ['layoutMode (remove auto layout)', (r) => flex(r).filter((n) => elKids(n).length > 0), attempt((n) => { const m = n.layoutMode, ks = sizings(n); n.layoutMode = 'NONE'; return () => { n.layoutMode = m; resize(ks); }; }), () => ({ display: '=', $geom: 1 })],
  ['parent (combined frame: a section moved and brought to front)', (r) => (linkOf(r) && linkOf(r).n === 'sl-parts' && elKids(r).length > 1 ? elKids(r).slice(0, 1) : []), attempt((n) => { const p = n.parent, at = p.children.indexOf(n); figma.currentPage.selection = [n]; n.x += 60; p.appendChild(n); return () => { p.insertChild(at, n); n.x -= 60; }; }), () => ({ translate: 'none', 'z-index': 'auto' })],
  ['parent (group selection)', (r) => flex(r).filter((n) => elKids(n).length > 1), attempt((n) => { const k = elKids(n)[0], at = n.children.indexOf(k); figma.group([k], n, at); return () => { n.insertChild(at, k); }; }), () => ({ $order: '=' })],
  ['parent (frame selection)', (r) => flex(r).filter((n) => elKids(n).length > 1), attempt((n) => { const k = elKids(n)[0], at = n.children.indexOf(k); const f = figma.createFrame(); f.fills = []; n.insertChild(at, f); f.resize(Math.max(1, k.width), Math.max(1, k.height)); f.appendChild(k); k.x = 0; k.y = 0; return () => { n.insertChild(at, k); f.remove(); }; }), () => ({ $order: '=' })],
  ['type (create component, then a new fill)', (r) => inner(r).filter((n) => elKids(n).length === 0), attempt((n) => { const c = figma.createComponentFromNode(n); c.fills = [{ type: 'SOLID', color: { r: 1, g: 0, b: 0 } }]; }), () => ({ 'background-color': 'rgb(255, 0, 0)' }), { last: true }],
  ['type (flatten)', (r) => inner(r).filter((n) => elKids(n).length === 0 && n.children.length > 0), attempt((n) => { figma.flatten([n]); }), () => ({ display: '=' }), { last: true }],
  ['parent (ungroup)', (r) => inner(r).filter((n) => elKids(n).length > 1 && n.parent && linkOf(n.parent)), attempt((n) => { figma.ungroup(n); }), () => ({ display: '=', $order: '=' }), { last: true }],
);
const KEEP = ['paddingLeft', 'paddingTop', 'paddingRight', 'paddingBottom', 'itemSpacing', 'primaryAxisAlignItems', 'counterAxisAlignItems', 'layoutWrap', 'layoutMode', 'gridColumnGap', 'gridRowGap', 'gridColumnSizes', 'fills', 'strokes', 'strokeWeight', 'strokeAlign', 'strokeTopWeight', 'strokeRightWeight', 'strokeBottomWeight', 'strokeLeftWeight', 'dashPattern', 'cornerRadius', 'topLeftRadius', 'topRightRadius', 'bottomLeftRadius', 'bottomRightRadius', 'effects', 'opacity', 'blendMode', 'visible', 'clipsContent', 'rotation', 'x', 'y', 'maxWidth', 'fontSize', 'fontName', 'lineHeight', 'letterSpacing', 'textCase', 'textDecoration', 'textAlignHorizontal', 'paragraphIndent', 'textWrapStyle', 'textTruncation', 'maxLines', 'leadingTrim', 'characters', 'fillStyleId'];
function snapshot(n) { const s = {}; for (const k of KEEP) { if (!(k in n)) continue; const v = n[k]; if (v === figma.mixed) continue; s[k] = JSON.parse(JSON.stringify(v)); } s.__w = n.width; s.__h = n.height; return s; }
async function restore(n, s) { if (n.type === 'TEXT') { const fonts = n.fontName === figma.mixed ? n.getRangeAllFontNames(0, n.characters.length) : [n.fontName]; for (const f of fonts.concat(s.fontName ? [s.fontName] : [])) await figma.loadFontAsync(f); }
  if (s.fillStyleId !== undefined) { try { await n.setFillStyleIdAsync(s.fillStyleId); } catch (e) { /* gone */ } }
  for (const k of KEEP) { if (k === 'fillStyleId' || !(k in s)) continue; if (k === 'fills' && s.fillStyleId) continue; try { n[k] = s[k]; } catch (e) { /* read-only here */ } }
  if (n.type === 'TEXT' && 'fontSize' in s) n.setRangeFontSize(0, n.characters.length, s.fontSize);
  if (Math.abs(n.width - s.__w) > 0.01 || Math.abs(n.height - s.__h) > 0.01) { try { n.resize(s.__w, s.__h); } catch (e) { /* fine */ } } }
// only: just the cases whose name has it (the API's selftest/run can ask for one)
async function selfTest(only) { const cases = only ? CASES.filter((c) => c[0].indexOf(only) >= 0) : CASES; const sel = figma.currentPage.selection[0]; let root = sel; while (root && !root.getPluginData('slcap') && root.parent && root.parent.type !== 'PAGE') root = root.parent;
  if (!root || !root.getPluginData('slcap')) { const any = figma.currentPage.findAll((n) => !!n.getPluginData('slcap')); root = any[any.length - 1]; }
  if (!root) return ui({ type: 'status', text: 'Self-test: open a part from the page first' });
  const rd = LINK.get(root.id); const rows = [];
  // the page is there if it answers at all (a combined part's own frame has no element on the page)
  const ping = await probe(rd.cap, rd.n, { props: ['display'] }); if (ping.error && !/not on the page/.test(ping.error)) return ui({ type: 'status', text: `Self-test: ${ping.error}. Open the page with this part.` });
  testing = true; figma.ui.resize(320, 460); ui({ type: 'testing', on: true, total: cases.length }); const keepSel = figma.currentPage.selection.slice();
  for (const [name, pick, change, expect, opt] of cases) {
    const n = pick(root)[0]; if (!n) { rows.push({ name, status: 'skip', why: 'no layer of this kind in the part' }); ui({ type: 'testrow', row: rows[rows.length - 1] }); continue; }
    const [host, d] = owner(n) || [n, linkOf(n)]; const snap = snapshot(n);
    if (n.type === 'TEXT') await figma.loadFontAsync(n.fontName);
    const keys = Object.keys(expect(n)); const ask = askOf(keys);
    const before = await probe(d.cap, d.n, ask);
    let undo = null; let row = { name, layer: n.name, node: d.n, status: 'pass', got: {}, want: {} };
    try { undo = await change(n);
      if (undo === 'skip') { row = { name, status: 'skip', why: 'not possible on this layer' }; }
      else { if (!n.removed && n.parent && linkOf(n.parent)) touch(n.parent, linkOf(n.parent)); if (!host.removed) await touch(host, d); flush(); await sleep(450); const want = expect(n); const after = await probe(d.cap, d.n, ask);
        if (after.error) { row.status = 'fail'; row.why = after.error; }
        if (want.$geom) { const kin = [[n, linkOf(n)]].concat(n.parent && linkOf(n.parent) ? [[n.parent, linkOf(n.parent)]] : []).filter((x) => x[1]); const fixed0 = kin.some((x) => FIX.has(x[0].id));
          const bad = await outcome(d.cap, kin.map((x) => x[0].id), 0); row.want.$geom = 'the page’s boxes as in Figma'; row.got.$geom = bad.length ? bad.map((b) => `${b.n.name}: Figma ${Math.round(b.fig.w)}×${Math.round(b.fig.h)} at ${Math.round(b.fig.x)},${Math.round(b.fig.y)}, page ${Math.round(b.page.w)}×${Math.round(b.page.h)} at ${Math.round(b.page.x)},${Math.round(b.page.y)}`).join('; ') : 'ok';
          if (bad.length) row.status = 'fail'; else if (!fixed0 && kin.some((x) => FIX.has(x[0].id))) row.why = 'matched after the size was pinned'; }
        // '=': the page must show what it showed before the change (Figma rebuilt or regrouped layers; the page keeps them)
        for (const k of Object.keys(want)) { if (k === '$geom') continue; const got = valueOf(after, k); const w = want[k] === '=' ? valueOf(before, k) : want[k]; row.want[k] = w; row.got[k] = typeof got === 'string' ? got.slice(0, 140) : got; if (!matches(w, got)) row.status = 'fail'; } }
    } catch (err) { row.status = 'fail'; row.why = String((err && err.message) || err).slice(0, 160); }
    // a case that rebuilds layers can't be undone from a plugin: it runs last, and its part is a test copy
    if (opt && opt.last) { if (row.status === 'fail') row.why = `${row.why || ''} ${TRACE.slice(-4).join(' | ')}`.slice(0, 900); rows.push(row); ui({ type: 'testrow', row }); continue; }
    try { if (typeof undo === 'function') await undo(); await restore(n, snap); figma.currentPage.selection = keepSel; FIX.delete(n.id); if (n.parent) { FIX.delete(n.parent.id); const pd = linkOf(n.parent); if (pd) touch(n.parent, pd); } await touch(host, d); flush(); await sleep(450);
      const back = await probe(d.cap, d.n, ask); const drift = keys.filter((k) => String(valueOf(before, k)) !== String(valueOf(back, k)));
      if (drift.length && row.status === 'pass') { row.status = 'fail'; row.why = `did not go back: ${drift.join(', ')}`; }
    } catch (err) { if (row.status === 'pass') { row.status = 'fail'; row.why = `restore: ${String((err && err.message) || err).slice(0, 120)}`; } }
    rows.push(row); ui({ type: 'testrow', row }); }
  figma.currentPage.selection = keepSel; testing = false;
  const pass = rows.filter((r) => r.status === 'pass').length, fail = rows.filter((r) => r.status === 'fail').length, skip = rows.filter((r) => r.status === 'skip').length;
  ui({ type: 'testing', on: false, summary: { pass, fail, skip, cases: rows.length }, rows, cap: rd.cap }); }

let page = null;
async function watch() { if (page) page.off('nodechange', onChange); page = figma.currentPage; page.on('nodechange', onChange); await known(); scan(); }
figma.on('currentpagechange', watch);
watch();
const VERSION = 'v-drop-1'; // which plugin code runs (it says so when it checks in)
ui({ type: 'file', file: { key: figma.fileKey || null, name: figma.root.name }, version: VERSION });
// which Stardust: the local server (default) or the hosted one, remembered for this designer
figma.clientStorage.getAsync('api').then((api) => ui({ type: 'config', api: api || 'http://localhost:4330' }));
