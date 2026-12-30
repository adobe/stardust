# @adobe/stardust-overlay

The Stardust overlay: one classic script (`src/overlay.js`, plus `src/capture.js` for saving references) that puts Stardust on any page.
It talks to a Stardust server (`packages/node` or `packages/worker`) and never edits the page's source: changes are DOM patches the
server keeps as views.

## Three ways in

**The Chrome extension** (`packages/extension`) injects it into the page and sends its API calls through the extension's background
(`transport: 'bridge'`).

**A script tag** mounts it at once:

```html
<script src="https://your-stardust-server/overlay.js" data-api="https://your-stardust-server" data-mode="viewer"></script>
```

When the page's host signs the person in and forwards the overlay's calls through a path on its own origin:

```html
<script src="/tools/stardust/overlay.js"
  data-api="https://preview.example.test/tools/stardust"
  data-mode="viewer"
  data-auth="forwarded"></script>
```

**An app** loads it with `data-manual` and mounts it when it wants to:

```html
<script src="/overlay.js" data-manual></script>
<script>
  Stardust.mount({
    api: 'https://your-stardust-server',
    mode: 'app',
    user: { name: 'Ada' },
    headers: { authorization: `Bearer ${appToken}` },   // on every API call
    // or a fetch of your own (it must return a Response; streamed replies are read from its body)
    // fetch: (url, init) => myFetch(url, init),
    // and how add-ons are loaded (the served /overlay.js brings a loader of its own; see "Add-ons")
    // load: ({ name, url, api }) => myLoad(url),
    // and how a draft's code is made to run (the starter brings its own; see "What a draft does")
    // makeCode: ({ win, js, name }) => aFunctionOf(PATCH_ID),
    off: ['versions'],
  });
</script>
```

The same forwarded-mode mount through JavaScript is:

```html
<script src="/tools/stardust/overlay.js" data-manual></script>
<script>
  Stardust.mount({
    api: 'https://preview.example.test/tools/stardust',
    mode: 'viewer',
    auth: 'forwarded',
  });
</script>
```

A second `mount()` toggles the overlay, as a second click on the extension's icon does.

A site that installs the overlay with a script tag steps aside for the Stardust extension. When the extension has marked the page
(`data-stardust-extension` on `<html>`, set before the page's scripts run), the site's copy does not mount and dispatches
`stardust:extension-wanted` on `document`. On a site the person turned on in the extension ("Always on this site"), or in a tab the
extension opened, the extension answers by putting in its own overlay, which already holds the person's sign-in. Anywhere else it answers
no (`stardust:extension-declined` on `document`) and the site's copy mounts as it does without the extension: a page never starts the
extension's overlay.
An app that calls `mount()` itself is not affected. A script tag with `data-auth="forwarded"` also keeps the page's copy: its forwarded API
path is the one the host signs in, so replacing it with the extension would lose that identity. If the forwarded copy mounted first, a later
click on the extension's icon shows and hides that copy, including its sign-in gate. If another, non-forwarded overlay mounted first, the
forwarded script leaves it as it is, does not mount, and warns once in the console. In either order, a later overlay script leaves
`window.Stardust` connected to the copy that mounted, so add-ons registered or finishing their load afterwards still run there.

## Options

| Option | | |
|---|---|---|
| `api` | string | The address the overlay's calls go to: normally a server origin; in forwarded mode, an origin and forwarding path on the page's host. Default: the origin the script was loaded from. |
| `mode` | `'extension'` \| `'viewer'` \| `'app'` | `viewer` is a page served for people without the extension (its save controls wait for a sign-in when the server asks for one). |
| `transport` | `'fetch'` \| `'bridge'` | `bridge` only inside the extension. Forwarded mode ignores `bridge`. Default `fetch`. |
| `fetch` | function | Used instead of `window.fetch` for API calls (`fetch` transport). |
| `headers` | object | Added by the fetch transport to calls made by the overlay's `api()` and streamed replies, including `kit.api`; the extension bridge does not add mount headers. In forwarded mode they are not added to `auth/me`, images, the usage beacon, add-on scripts or `kit.net`. |
| `user` | `{ name }` | The designer's name on their comments; asked for when missing (except in `viewer` mode). |
| `code` | string | The server's passcode, when it has one (`SL_CODE`). |
| `model`, `effort` | string | The model and effort for Stardust's replies, where the server lets the designer pick. |
| `board` | string | The inspiration board's id (default: this browser's space). |
| `pageUrl` | string | The page's identity when it is served from elsewhere (a hosted copy, a dev server). |
| `off` | string[] | Tools to hide, added to the ones the server switches off (`identify` → `off`). |
| `ui` | `'next'` \| `'off'` | `next`: the interface being built, behind a switch ([docs/NEXT.md](../../docs/NEXT.md)). Also the script's `data-ui`, or `?sl-ui=next` in the address for one tab. Not drawn where the server keeps it off (`identify` → `off` holds `next`). `off`: never, whatever the address says. |
| `auth` | `false` \| `'forwarded'` \| `{ signIn, required, label }` | The sign-in, instead of asking the server (`GET /api/auth/config`). |

## Sign-in

When the server asks for one (`GET /api/auth/config` → `{ required: true, signIn: 'https://…' }`), the overlay sends the designer to that
website with `back` and `state`; the website returns to `back` with `#sl-session=…&sl-state=…`, and the page keeps only that Stardust
session (`x-sl-session` on every call). Without a sign-in configured, nothing of it shows.

With `data-auth="forwarded"` or `auth: 'forwarded'`, the page's host owns the sign-in. The overlay keeps no session, sends no
`x-sl-session`, asks `auth/me` for the person, and offers no sign-in or sign-out. The host must serve the forwarding path, add the
person's sign-in when it forwards a call, and never forward an `x-sl-session` header from the page.

The forwarded server answers `auth/me` with the person, and answers `401` when the host's sign-in has ended. Only a route that wants a
passcode answers `401 {"error":"passcode"}`. Any other `401` from the API's own address replaces the overlay with a reload gate; a `401`
from another service is returned to the add-on without ending the sign-in. The gate stops the overlay's own requests to `api`, closes
add-on lines opened through `kit.net` and its sockets, and refuses calls through the add-on kit. A streamed
overlay reply is cancelled when the gate arrives while its body is being read; if its headers arrive after the gate, its body is cancelled
without being read. Images keep their own addresses as on a page without forwarded mode. With an API at a bare origin, `/api/`, the overlay
script and each exact add-on, redesign thumbnail, design image, design data or prototype address the overlay builds count as the API's. A failed API image
asks `auth/me` at most once in thirty seconds, whatever its address or the answer to the check; failures while a check is under way share
it, so a later `401` there raises the gate. If the toolbar was tucked away on a narrow page, the gate brings it back; showing the overlay
through `toggle()` or another `mount()` does too. The gate does not stop an add-on that calls the page's own `fetch`.

The start does not wait for `auth/me`. An `auth/me` failure alone leaves the person unknown while the overlay starts; `404` hides the
person button through later checks unless one answers with a person. A known person stays shown while a later check is pending. An error
from `identify`, or a network failure reaching it, shows “The overlay could not start.” with the API's words (or “The API could not be
reached.”) and a Try again button. Try again starts `identify` and `auth/me` together. An older non-`401` `auth/me` answer is ignored; an
older non-passcode `401` still brings the gate. A successful retry shows none of the earlier failure. A later `503` is an ordinary error
returned to its caller; callers that report errors may show a toast, while the shown or hidden person state changes only when an
`auth/me` check answers.

## Add-ons

A feature that lives outside the core (in another tool, or behind a service of your own) is an add-on: a script that registers itself
with `Stardust.use(addon)`. A server module names the scripts it brings (`{ name, features, overlay: ['my-addon.js'] }`, see
`createHandler({ modules })`); `identify` lists the ones whose feature is on (`addons`). The overlay never loads a script itself: whoever
starts it does.

- Inside the extension, from the extension's own files (a plugin of its background lists them in `scripts`).
- A page that includes the overlay by a script element gets `/overlay.js` as the server serves it: `overlay.js` followed by its starter
  (`src/web-start.js`, joined by `served.mjs`), which loads each add-on by a script element from the API's origin, as before.
- A host that mounts the overlay itself passes the way: `Stardust.mount({ …, load })`, where `load({ name, url, api })` returns a promise
  that settles once the add-on's script has run (`url` is its address on the API's origin; the script reads the API from `api`). Without
  `load` and without the starter, the add-ons are not loaded and the console says so.

An app may also include an add-on's script itself, before or after the overlay.

## What a draft does

A draft can have a script: a change's, a look's, a new block's module. The overlay never makes code of a text itself:

- Inside the extension the background installs it through Chrome's User Scripts API, once the person has allowed it (`docs/security.md`,
  "The extension").
- A page that includes the served `/overlay.js` gets it from the starter (`src/web-start.js`), which adds it by a script element, with the
  page's own nonce where it has one.
- A host that mounts the overlay itself may pass the way: `Stardust.mount({ …, makeCode })`, where `makeCode({ win, js, name })` returns the
  function for that code in that window (`win` is the page's, or a frame's of the board), called with the change's id as `PATCH_ID`. Without
  `makeCode` and without the starter, drafts are drawn without their behaviour and the console says so.

```js
(() => {
  const addon = { name: 'my-tool', feature: 'my-tool', css: '.reply .mt { … }',
    setup(kit) {
      return {
        tools: (thread) => '<button class="mt" title="Open in my tool">…</button>',
        card: (card, thread) => card.querySelector('.reply .mt')?.addEventListener('click', () => kit.toast('Opening…')),
      };
    } };
  (window.__slAddons = window.__slAddons || []).push(addon); window.Stardust?.use?.(addon);
})();
```

`feature` ties the add-on to the server's switches: when the server reports it off (`identify` → `off`), the add-on is not set up.
`setup(kit)` runs once, after the server has answered `identify`, and returns the hooks. Every hook is optional.

| Hook | Called | Returns |
|---|---|---|
| `tools(thread)` | building a comment card's tool row | HTML for the add-on's buttons |
| `partTools(el, thread)` | building the ask's tool row for a part: `el` is the part, `thread` its comment when it has one (today's interface calls it with no argument, for the ask card of a part with no comment yet) | HTML for the add-on's buttons, each `button[data-tool="<id>"]`: a press opens the add-on's `handoff()` of that id on the part, which becomes a comment first |
| `card(el, thread)` | after a card is built (written, in the new interface) | (wire the buttons and the add-on's entries) |
| `entry(thread, entry, acts)` | rendering an entry | HTML for an entry of the add-on's own (`acts`: the entry's switches), or `null` |
| `entryKey(entry)` | deciding whether a card needs rebuilding | a short string that changes when the add-on's entry does |
| `toggle(thread, entry)` | the folded card's switches, for an entry with no change | HTML for a switch, or `''` |
| `handoff()` | a request names a tool of Stardust's (act or ask's rule `tool`), and listing the tools the rule may hear | `{ id, name, open(thread), can?(), cannot? }`: the tool a part is handed to; `open` does what the tool's own button does |
| `keep(threadId)` | before a reply, a resolve, a save | a promise: live work in the add-on becomes a change first |
| `live()` | deciding whether the page has unsaved edits | `true` while the add-on holds live work |
| `marks({ seen, box })` | drawing the marks over the page | (`box(key, rect, className, zoomed)` places one) |
| `saved(version)` | after Save / Save as new | `'started'` when the add-on takes it further and says so itself |
| `versionSub(version)` | a version's line in the versions menu | the line's status text, or `null` |
| `versionRow(version)` | a version's row in the versions menu | HTML for buttons at the end of the row |
| `versionsMenu(menuEl)` | after the versions menu opens | (wire those buttons) |
| `ready()` | when the page's threads and versions are loaded and drawn (with the overlay as a reload left it), on every page whose rows load; on a page whose `flow` is `direct`, before its direction card opens, when it opens (a card the add-on starts gives way to it). Again each time the page's rows are loaded again (signing in, Reset this page). Not for an add-on set up after that | |
| `reset()` | Reset this page | |
| `relay(message)` | a message from another frame (a split, a wall) | `true` when it was the add-on's own |

With the new interface on (`kit.next`) the hooks are called at the same moments by its pieces. `partTools(el, thread)` fills the ask's line, also for
a part with a card (`tools` is today's card's). `card(el, thread)` gets the new card's element (`.nx-card`; the open one is `.nx-card.open`) each
time what it shows was written again, so wire with `onclick`. `entry` returns the body of the entry only: the card has the part's name, its Undo
and its Compare, and shows no face, no name and no time. `toggle` fills the folded card's line.

- `kit.say(threadId, { work } | { note } | { did, lines, note } | { failed: { what, why, now, again } })` puts a line of work, a result or a failure in the
  comment's card (`again`: what its Send again runs); about no comment it is a toast. An add-on that must run in both interfaces keeps its toast for when `kit.next` is false.
- `kit.openCard(threadId)` opens the panel at that card (a mark of the add-on's on the page).
- `kit.note(at, words, { ms })`, `kit.line(html, ms)`: words beside a control, and a passing line; toasts until their pieces are in.

`kit` is what an add-on may use of the overlay: `api(route, body, method, headers)`, `apiBase`, `assets`, `bridged`, `space`, `mode`,
`next` (true while the new interface is on: [docs/NEXT.md](../../docs/NEXT.md)),
`load(script)` (another script, the same way), `bridge(message)`, `net` (with the extension `{ json, stream }`; in forwarded mode
`{ fetch, out, json, stream, socket }`; otherwise `null`), `touch()`,
`state` (threads, views, `off`…), `patches`, `root` (the overlay's shadow root), `host`, `$(selector)`, `esc`, `ago`, `avatar`, `nameOf`,
`icons`, `showTgl`, `toast`, `startCard`, `render`, `track`, `dropDrafts`, `applyPatch`, `removePatch`, `setShown`, `selsOf`, `selectorFor`,
`labelFor`, `saveDraft`, `hashOf`, `b64of`, `signIn` (`{ isSignIn, signedOut, needed, hint }`, plus `onEnded` in forwarded mode;
`onEnded(fn)` registers `fn` for the forwarded-mode gate and returns an unsubscribe function; the add-on stops its own timers or live work in `fn`),
`versions` (`{ current, edited, apply, lit,
redraw, settled }`), `plan(version)` (a version's changes sorted into the site's code: per block, the shared styles, images, what is left)
and `reach` (`{ of(thread), label(reach), sel(element, level) }`: the level picked on a comment's card, and the selector a change is written
with at that level). An op whose target is a mark the add-on set itself (`[data-slp="…"]`) stays on its page at any level.
These are the overlay's internals as they are today, not a stable interface yet.

In forwarded mode an add-on makes its own calls through `kit.net` (or `kit.api`), and a `401` from the API's own address raises the same gate.
A call made with the page's own `fetch` is outside that gate. `kit.net.fetch()` and `kit.net.json()` accept an address as a string, a `URL` or a
`Request`, and headers as a plain object, a `Headers` object or a list of pairs; every header except `x-sl-session` is kept. `kit.net.stream()` returns `{}` when the stream ends normally and
`{ error, status }` when the answer is not OK or has no body. `kit.bridge()` answers immediately that forwarded mode has no bridge. After a
socket's first error, `kit.net.socket()` asks `auth/me`; this may raise the gate when the host sign-in ended.

### Site renderers

Where the overlay draws a site's own blocks (a block's canvas, a draft in the board's frames and in the extension's hidden frames, a block
made in a run, a block whose code came late), it decorates them with the site's own code, as the site does when a page loads. Which code
does it is chosen once per page (a frame's page counts as a page of its own), the first of:

1. **The site's own contract.** The site's `scripts/scripts.js` exports `stardustDecorate(area)`: the overlay calls it with the element to
   decorate (a section, or a `<main>` holding sections, in the page or in a frame's page) and awaits it. It should do what the site does to
   its own `<main>` on load: decorate the sections and blocks, then load the blocks (their CSS and code). A site whose pages are not built
   the Edge Delivery boilerplate's way exports it, and nothing more is needed from anyone.

   ```js
   // scripts/scripts.js of a site with a library of its own
   export async function stardustDecorate(area) {
     const { decorateArea } = await import(`${libraryBase()}/decorate.js`);
     await decorateArea(area);
   }
   ```

2. **A renderer an add-on brings**, for a site family that cannot add the contract: the first registered renderer whose `match` says yes.
3. **The default renderer**, the Edge Delivery boilerplate's way: the site's `decorateMain` (else `scripts/aem.js`'s `decorateSections` and
   `decorateBlocks`, or the older `lib-franklin.js`'s), then `loadSections` (or `loadBlock` block by block).

A renderer is registered like any add-on, with no `setup` needed:

```js
(() => {
  const addon = { name: 'my-site-family', renderer: {
    name: 'my-site-family',
    // does this page decorate its own way? (win: the page's window, the top one or a frame's)
    async match(win, kit) { return typeof (await kit.site())?.myLibrary === 'function'; },
    // the site's own code, imported in the page's realm; what decorates an area
    async load(win, kit) {
      const [lib] = await kit.import([new URL('/lib/decorate.js', win.location.origin).href]);
      return { render: (area, opts) => lib.decorateArea(area) };
    } } };
  (window.__slAddons = window.__slAddons || []).push(addon); window.Stardust?.use?.(addon);
})();
```

- `match(win, kit)` → `boolean` or a promise of one. One that throws counts as no.
- `load(win, kit)` → a promise of `{ render(area, opts), content?(area), block?(element, module) }`. A load that fails, or gives no `render`,
  is passed over (the next renderer is asked, then the default).
  - `render(area, opts)` decorates and loads `area`. `opts.block`: the block the overlay is drawing, when it draws one; `opts.beforeLoad(area)`:
    for a renderer that decorates and loads in two steps, to await between them (the overlay decorates the blocks made in a run there);
    `opts.stop()`: true once the overlay has gone.
  - `content(area)` decorates an area's default content only (buttons, icons): the blocks in it are drawn by the overlay. Optional.
  - `block(element, module)` decorates one block with its module, once its code came late. Optional: else `module.default(element)`.
- `kit`: `scripts` (the address of the page's `scripts.js`), `site()` (that module, as the page loaded it, or `null`), `import(urls)` (the
  page's modules imported in the page's own realm, under its policy; in the overlay's when the page refuses that).

The renderer runs in the overlay's world and decorates elements of the page (or of a frame's page) through modules imported in that page.
It names no address of its own: what it imports is the page's code, from the page's origin or from where the page's own code says.
Inside the extension a background plugin lists a renderer's file in `renderers` (`packages/extension/plugins.js`): the background loads it
with the overlay, and the build puts it into `see-frame.js`, so the hidden frames decorate a draft as the board does. A server module may
name it in `overlay` too, for an overlay that is not the extension's (the renderer choice waits for those).
