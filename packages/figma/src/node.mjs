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
// Refine in Figma on the Node host: the routes that are not the API's JSON (startServer({ routes })). Figma's capture script; an image
// swapped in Figma (kept in the state folder for the capture it is for, under a name made from its content: image.mjs; served back); the overlay's add-on scripts (addon/); and the routes that act on
// this Mac: the site's fonts made installable for Figma (figma-fonts.py, Python with fontTools), a part pasted into Figma Desktop and the
// plugin restarted (desktop.mjs, macOS). Those last three answer only a request `guard` lets through: by default, one from this computer.
//   const figma = figmaNodeRoutes();  startServer({ modules: [figmaModule()], routes: (req, res, url, tools) => figma(req, res, url, tools) })
import path from 'node:path'; import { writeFile, mkdir } from 'node:fs/promises'; import { spawn } from 'node:child_process'; import { fileURLToPath } from 'node:url';
import { FIGMA_CAPTURE, IMG_TYPES } from './worker.mjs';
import { takeImage, imageBodyTooLong, imageTooLong } from './image.mjs';
import { inertHeaders } from '../../server/src/raw-answer.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url)); const ADDON = path.resolve(HERE, '../addon');
let capture = null;
async function figmaCapture() { if (capture && Date.now() - capture.at < 864e5) return capture.text; const r = await fetch(FIGMA_CAPTURE); if (!r.ok) throw new Error(`Figma capture script: HTTP ${r.status}`); capture = { text: await r.text(), at: Date.now() }; return capture.text; }

// guard(req, res, tools): true when it has answered (refused); env: where SL_CODE is read (a passcode the image route then asks for), and
// the limits of a picture (image.mjs)
// pluginName: the Figma plugin's name in its manifest (the plugin's build --name), how Figma Desktop's menu starts it
export function figmaNodeRoutes({ guard = null, env = process.env, pluginName = 'Stardust' } = {}) {
  import('./desktop.mjs').then((d) => d.setPluginName(pluginName)).catch(() => {});
  const local = async (req, res, tools) => { if (guard) return guard(req, res, tools); if (tools.isLocal?.(req)) return false; tools.json(res, 403, { error: 'Figma Desktop is reached from this computer only.' }); return true; };
  return async function figmaRoutes(req, res, url, tools) { const { json, readBody, sendFile, state, port, cors } = tools;
    const p = decodeURIComponent(url.pathname); const IMG = path.join(state, 'figma-img'); const FONTS = path.join(state, 'figma-fonts');
    const J = (...a) => (json(...a), true); const F = async (...a) => (await sendFile(...a), true);
    // Figma's capture script, at the path a Worker serves too
    if (p === '/api/figma/capture.js' || p === '/figma/capture.js') { try { res.writeHead(200, { 'content-type': 'text/javascript', 'cache-control': 'no-store', ...cors }); res.end(await figmaCapture()); } catch (e) { res.writeHead(502, cors); res.end(String(e.message || e)); } return true; }
    // the overlay's add-on and the capture client
    if (p === '/figma.js' || p === '/figma-ui.js') return F(req, res, path.join(ADDON, p.slice(1)));
    // an image swapped in Figma: kept for its capture, under a name made from its content (a file of that name is never written again), and served to the page
    if (p === '/api/figma/image' && req.method === 'POST') { if (imageBodyTooLong(req.headers['content-length'], env)) { req.resume(); const r = imageTooLong(env); return J(res, r.status, { error: r.error }); }
      const body = await readBody(req); if (env.SL_CODE && body.code !== env.SL_CODE) return J(res, 401, { error: 'passcode' });
      const r = await takeImage(tools.store(), env, body, async (im) => { await mkdir(IMG, { recursive: true }); await writeFile(path.join(IMG, `${im.name}.${im.ext}`), im.bytes, { flag: 'wx' }).catch((e) => { if (e?.code !== 'EEXIST') throw e; }); });
      return r.error ? J(res, r.status, { error: r.error }) : J(res, 200, { url: `http://localhost:${port}/figma/img/${r.name}.${r.ext}` }); }
    if (p.startsWith('/figma/img/')) return F(req, res, path.join(IMG, path.basename(p)), inertHeaders(IMG_TYPES[path.extname(p).slice(1).toLowerCase()]));
    if (['/api/figma/fonts', '/api/figma/open', '/api/figma/plugin/restart'].includes(p) && req.method === 'POST' && await local(req, res, tools)) return true;
    // the site's fonts for Figma: converted and renamed as Figma's importer asks for them
    if (p === '/api/figma/fonts' && req.method === 'POST') { const body = await readBody(req); const faces = (Array.isArray(body.faces) ? body.faces : []).filter((f) => /^https?:\/\//.test(String(f?.url || ''))).slice(0, 24); if (!faces.length) return J(res, 400, { error: 'no font files' });
      await mkdir(FONTS, { recursive: true }); const id = `fonts-${Date.now().toString(36)}`; const out = path.join(FONTS, `${id}.zip`);
      const r = await new Promise((resolve) => { const pr = spawn('python3', [path.join(HERE, 'figma-fonts.py')], { stdio: ['pipe', 'pipe', 'pipe'] }); let o = '', e = ''; pr.stdout.on('data', (d) => { o += d; }); pr.stderr.on('data', (d) => { e += d; }); pr.on('error', (x) => resolve({ error: String(x.message || x) })); pr.on('close', () => { try { resolve(JSON.parse(o)); } catch { resolve({ error: (e || o).slice(-300) || 'font conversion failed' }); } }); pr.stdin.end(JSON.stringify({ faces, out })); });
      return J(res, r.error ? 500 : 200, r.error ? r : { ...r, url: `http://localhost:${port}/figma/fonts/${id}.zip` }); }
    if (p.startsWith('/figma/fonts/')) return F(req, res, path.join(FONTS, path.basename(p)));
    // the comment card's Figma tool: this Mac puts the part on the clipboard and pastes it into Figma Desktop
    // (its answer carries what the page says of it: what happened and, when Figma did not take the part by itself, what to do: handoff.mjs)
    if (p === '/api/figma/open' && req.method === 'POST') { const body = await readBody(req); const { openInFigma, pluginName } = await import('./desktop.mjs'); const { pluginState, preparePlugin, waitLinked } = await import('./figma.mjs'); const { handoffBoth } = await import('./handoff.mjs');
      const parts = (Array.isArray(body.parts) ? body.parts : [body]).length; const told = (r) => ({ ...r, ...handoffBoth(r, { parts, pluginName: pluginName(), local: true }) });
      try { return J(res, 200, told(await openInFigma(body, { plugin: pluginState(), prepare: preparePlugin, waitLinked }))); } catch (e) { const error = String(e?.message || e).slice(0, 300); return J(res, 500, told({ error, ready: true, pasted: false, plugin: !!pluginState(), why: error })); } }
    // new plugin code: close the running plugin and start it again
    if (p === '/api/figma/plugin/restart' && req.method === 'POST') { const { restartPlugin } = await import('./desktop.mjs'); const { pluginState } = await import('./figma.mjs'); return J(res, 200, await restartPlugin({ plugin: pluginState(), pluginState })); }
    return false; };
}
