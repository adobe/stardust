# Refine in Figma (optional module)

A part of a page goes to Figma as editable layers; edits made there restyle the real element on the page in about a second, and a stretch
of Figma work becomes an entry of the comment's thread, kept as a change like any other. Optional: a server without this module hides the
overlay's Figma tool.

## The flow

1. On the page, select a part (the comment card opens) and click **Figma** in its tool row.
2. Figma Desktop comes forward on the file where the plugin runs, and the part is pasted there: editable layers with auto layout. The
   plugin links each layer to the element it came from; the page says how many are linked (or names a missing font). Off the local
   server, or without the Accessibility permission for keystrokes, the part is on the clipboard: press ⌘V in Figma.
   **What the page says** comes with the server's answer (`src/handoff.mjs`): one line when it opened, else a card that stays, with
   what to do in order ("Start the … plugin in Figma (Plugins › Development › …), so your edits come back here: it is not running.",
   "Then press ⌘V in Figma: the part is on the clipboard.", "To paste by itself next time, give the app that runs Stardust's server the
   Accessibility permission…"). While a hand-off is under way a second click is answered, and a server slow to answer is said.
   A request that asks for Figma by name in a comment ("adjust in figma") opens the tool on that comment's part (`docs/AGENT.md`, the
   rule `tool`; the add-on's `handoff` hook).
3. Edit in Figma. Fills, padding, gaps, radii, borders, shadows, opacity, text (content, size, weight, letter-spacing, line height, case,
   alignment), images, icons, links and the order of a frame's children show on the page, live, and stay after a reload.
4. Reply, resolve or open Figma again: the stretch of work is kept as a change of the thread. With the card's switch at a block or variant
   level (packages/overlay, the reach switch), its styles are written from the block and reach every instance on every page; words,
   images, links, icons and moves stay on the page they were made on.

## How it works

- **Figma's importer.** Figma's own capture script (`https://mcp.figma.com/mcp/html-to-design/capture.js`, fetched and served by the host
  at `/figma/capture.js`, never kept in this repository) serialises the part; on paste, Figma turns it into layers. `addon/figma.js`
  rewrites the payload where the importer falls short (polygon `clip-path` as vectors, shapes the page never shows left out, a transparent
  part given the colour behind it) and names the root by the capture id, so the plugin finds the paste.
- **The map.** Each node of the payload gets a selector while the page is as captured, and its element a token (`data-slf`), so the
  edits keep finding it after elements move. One adopted stylesheet holds the overrides; everything remembers what it replaced.
- **The plugin** (`plugin/`, a development plugin of Figma Desktop) fetches the part's tree, links each layer to its node by place, size,
  tag and text, records each linked layer's look as CSS (its baseline) and, on every change, sends what differs from it. `plugin/COVERAGE.md`
  says which of Figma's change properties are sent; `node plugin/coverage.mjs` checks it against Figma's current typings.
- **Fonts.** The importer names a font by the page's CSS family, which is often the site's own alias (`interVariable`, `"Inter var"`,
  `proxima-nova`). Before a part's look is recorded, the plugin shows each missing font as the same family among Figma's fonts, matched by
  its name without case, spaces, dashes or a variable suffix, keeping the style or the nearest weight of the same slant; the page is not
  changed. A font Figma still lacks is named on the page: on a site whose fonts come from Adobe Fonts, with a link to activate them (Figma
  uses fonts activated through Creative Cloud); on the Node host, with an offer to make the site's font files installable, when their
  licence allows installing them on your computer.
- **The server** (`src/module.mjs`, `src/figma.mjs`) keeps captures and their accumulated edits per page and space (another visitor of the
  page does not get a designer's edits), and sends edits to the page: in memory on the Node host; on a Worker host, through the relay.

## Install

The module, on either host (`packages/server` `createHandler({ modules })`):

```js
import { figmaModule } from '@adobe/stardust-figma';
```

**Node host** (`packages/node`): the module, and the host routes for Figma's capture script, images, the add-on scripts and the routes
that act on this Mac (fonts, Figma Desktop):

```js
import { figmaNodeRoutes } from '@adobe/stardust-figma/node';
const figma = figmaNodeRoutes(); // { guard, pluginName, env }: see src/node.mjs
await startServer({ modules: [figmaModule()], routes: (req, res, url, tools) => figma(req, res, url, tools) });
```

Opening a part in Figma Desktop by itself needs macOS, Figma Desktop and the Accessibility permission for keystrokes of the app that
started the server. Fonts need Python 3 with fontTools (`pip install fonttools brotli`). Those routes answer requests from this computer
only, unless `guard` says otherwise.

**Worker host** (`packages/worker`): the module, its routes, and the relay as the module's `ctx.relay`:

```js
import { figmaWorkerRoutes } from '@adobe/stardust-figma/worker';
import { relayOf } from '@adobe/stardust-figma/relay';
makeWorker({ modules: [figmaModule()], routes: (request, env, ctx, tools) => figmaWorkerRoutes(request, env, ctx, tools),
  wrap: (h) => (req, ctx) => h(req, { ...ctx, relay: relayOf(ctx.env || {}) }) });
```

Serve `addon/figma.js` and `addon/figma-ui.js` with the overlay's other static files. The relay (`relay/`, a Worker with one Durable
Object per space + page; pages connect with a hibernating WebSocket): copy `relay/wrangler.example.jsonc` to `relay/wrangler.jsonc`, deploy
it, set `SL_RELAY_SECRET` on both Workers and `SL_RELAY_URL` (the relay's address) on the host; on the same Cloudflare account, give the
host a service binding `RELAY` to the relay (a Worker cannot fetch another Worker of its account on workers.dev).

**The extension** (`packages/extension`): build it with this folder, so the add-on scripts load from the extension:

```sh
node packages/extension/build.mjs --add packages/figma/addon
```

**The plugin:** in Figma Desktop, Plugins → Development → Import plugin from manifest, `plugin/manifest.json`: it reaches the local server
(`http://localhost:4330`). For a hosted server, build a copy that reaches it too, under your plugin's name and id:

```sh
node packages/figma/plugin/build.mjs --api https://stardust.example.com --name "Stardust" --id stardust-dev --out dist/figma-plugin
```

Give the Node host the same name (`figmaNodeRoutes({ pluginName })`): it starts the plugin from Figma's menu by that name. Development
plugins run in Figma Desktop only; Figma in the browser needs the plugin published (privately to an organisation, or publicly).

## What keeps a part true to the page

- **Its size, wherever it is opened from** (`addon/figma.js`, `scaleOf` / `unscale`). A board draws a block at its node's scale, so
  the capture's boxes came out as drawn while its styles stayed as written: a part 675 px wide with full-size text. The capture reads the
  scale the part is drawn at, at that moment (the transforms, `scale` and `zoom` of the part and of what holds it; never a number kept),
  and puts every box of the payload back to its true size. The boxes the plugin asks the page for (a move, a resize) are true sizes too.
- **Its text in another font** (`plugin/code.js`, `fitText`). A text layer pasted at the height the page measured runs into what is
  below it when Figma draws it in a fallback font that wraps onto more lines. Before a part's look is recorded, a text layer of fixed
  size takes its lines' height (auto height, its width kept), and the auto-layout frames that hold it hug it where it no longer fits.
  A layer that fits stays as it is. A layer whose font Figma does not have takes the height Figma draws it at, where Figma allows.
- **What is not linked** (`unlinkedOf`). The layers with no element of the page behind them (a wrapper the importer made, a shape's
  pieces) are listed in the plugin's panel, with **Select them**, and marked in the layers panel (their name ends in "· not linked"):
  what is changed on them stays in Figma. The page says how many.
- **Which Stardust** (`plugin/ui.html`, `findPart`). A part is kept by the Stardust it was opened from. Not found on the one the plugin
  talks to, it is looked for on the other (a plugin built with a hosted server has two): found there, the plugin switches and says so
  ("This part was opened on this Mac: switched to this Mac."); found nowhere, it says to open it again. The switch reads "this Mac" or
  "hosted (<host>)".

Inside Figma and in its panel nothing can be driven by a test: these four are taken out of their files by their marks and run on
made-up payloads and layers (`test/plugin.test.mjs`).

## Limits

- The plugin's calls hold no session: they name a capture by its id, `c` and 20 letters or digits from the browser's random source
  (`addon/figma.js`; the server and the plugin read up to 32, and the shorter ids made before). A capture is kept 7 days from its last
  write (`SL_FIGMA_CAPTURE_TTL_S`, in seconds; a site behind a login: the shorter of the two times; a capture made before captures had
  an end: from its making): past it, whatever the store still holds, the plugin is told there is no such capture, and the part is opened again from the page. Its tree and map as sent, and the edits it holds, stay within
  `SL_FIGMA_CAPTURE_MAX_CHARS` (8 million characters of JSON each). An id that is already another space's or page's capture is refused.
- An image uploaded from the plugin (`src/image.mjs`, the same on both hosts) is kept only for a capture that exists: the request names it
  (`cap`). Its name is made by the server from its content, so the same image twice is one and none is written over; it is a PNG, JPEG,
  GIF or WebP by its first bytes, at most `SL_FIGMA_IMAGE_MAX_BYTES` (8 MB), and one capture keeps at most `SL_FIGMA_IMAGES_PER_CAPTURE`
  (40) of them, for `SL_UPLOAD_TTL_S` (30 days; on the Node host the files stay). `SL_CODE`, when set, is asked for. A plugin built
  before this names no capture: its image swaps are refused (it says the image could not reach Stardust); build it again.
- An edit's image address is kept only when it is an http(s) address with no quote, bracket, backslash or space in it; the page holds
  the same where it writes the address into a style rule. The self-test's result is kept for a capture that exists, within 300,000
  characters.
- Not sent back yet: duplicated or new layers; text re-wrapping when a frame is made narrower in Figma (the page re-wraps).
- Polygon clip-paths on elements with content stay boxes. CSS without a Figma equivalent (filters other than blur, `mask-image`, 3D
  transforms) comes in as the importer decides.
- The site's font files are made installable on the Node host only, and variable fonts are not split into their weights; on a Worker host
  a missing font is named.
