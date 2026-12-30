# Site access: which sites the extension may reach

The extension holds no site when it is installed. It asks for each site the first time Stardust is used there, in a window of its own,
and works without the answer on the page where its icon was clicked. `packages/extension/access.js` is the one place that knows the
grants; `background.js` asks and checks; the options page lists, gives and removes.

## What the manifest holds

| | Hosts | Why |
|---|---|---|
| `host_permissions` (at install) | `bundles.aem.page`, `admin.da.live`, `admin.hlx.page`, `api.github.com` | what the background itself reads and writes: a page's usage data, the person's documents and previews, the site's code and design system |
| | the Stardust server the build is made for (`build.mjs --api`) | every call of the overlay goes there through the background |
| `optional_host_permissions` | `https://*/*`, `http://*/*` | so that any one site can be asked for at run time (Chrome only gives an origin that an optional pattern covers); nothing is granted by listing them, and they add no warning at install |
| `content_scripts` | none | nothing runs on a page from the start; a plugin's scripts are registered while their hosts are granted |
| `web_accessible_resources` | none in this build | the overlay and the bridge are injected by the background, never loaded by a page |

`activeTab` stays: a click on the icon gives the extension the clicked tab until the tab leaves the site, with no grant.

## The grants

- **Edge Delivery sites**: one grant for `*.aem.page`, `*.aem.live` and `*.preview.aem.new`. A site's branches, versions and variants each
  have a host of their own, and a pattern cannot name part of a host, so one site's hosts cannot be asked for apart from another's.
- **Any other site** (a production domain, a reference): one grant for that origin, nothing wider.
- **Another Stardust server** than the build's: asked for when it is saved in the options.

## When a site is asked for

Before any of this, the first click ever opens the window that says what Stardust sends (`consent.html`, `consent.js`): until the person agrees no
page is read, nothing goes into a tab and no site is asked for.

1. **The icon's click.** The overlay comes at once (activeTab). If the site is not granted and was never refused, the extension's window
   (`access.html`) opens, in three sentences: what the grant is for, which addresses it covers, what works without it; "Not now" and "Allow". Allow asks Chrome, in that click.
2. **Something that needs the site and has no click of its own**: a tab Stardust opens for the page (a variant, a version, a block's
   board), a page opened beside it, a reference followed in the background. Asked for the same way; without it the page opens
   without Stardust, and the person is told in the tab they are on.
3. **"Always on this site"** (the icon's menu): always on means coming without a click, so it needs the site; asked for even when it was
   refused before, and not turned on without it.

"Not now" and a refusal by Chrome or a policy are kept per grant and not asked again by themselves; what Stardust cannot do there is said
in the page (a toast), once a browser session. No answer in two minutes is asked again another time.

## What needs the grant, and what it answers without it

| | Without the grant |
|---|---|
| The overlay on a click | works (activeTab), until the tab leaves the site |
| The overlay by itself (a reload on a marked tab, a site turned on, a tab Stardust opened) | does not come; the tab shows the extension no address, so nothing is tried |
| A look at drafts in hidden frames (`see`) | answers that it was not given the site; the overlay checks and reviews on the board, on the screen |
| A page beside this one, a reference followed | asked for; refused, the pane opens without Stardust / the reference is not followed, and says why |
| A plugin's content scripts | not registered |
| A stylesheet or a picture of another site read by the background | read only where that site allows it to any page (CORS); else left out, as before on a failure |
| The page's usage data | unchanged: it is read from the usage data service, never from the production page |

## An update from a version that held every site

Chrome keeps granted what was granted and is still optional: after the update the extension would hold every site as before. The
background gives every site back once (`narrow`: the patterns for every site only, on the first start of a build that does not hold them
itself), so the person is asked site by site like anyone who installs today. Every site given later in Chrome's own settings for the
extension is the person's choice and stays.

## A company

Chrome documents no policy that grants an extension's optional hosts in advance. What `ExtensionSettings` does document:
`runtime_blocked_hosts` and `runtime_allowed_hosts` (where an extension may act at all: 100 patterns each, no path) and
`blocked_permissions` (a blocked optional permission is declined when asked: the look's fallback then says Chrome did not give it).
An extension installed by policy (`installation_mode: force_installed`) is reported to be given what it asks for without Chrome's
prompt; that is not documented and was not tried here. The extension's own window still asks, once per grant.

## Tests

No test can answer Chrome's prompt or click the icon in a headless browser. So the builds for tests hold their sites from the start
(`build.mjs --test-hosts`: every site, or `--test-hosts edge`: Edge Delivery's hosts only; the build's name says so), and the grant
path is tested with the build people get as far as a click can go: the window, the request made and waiting, a "Not now" kept, a grant
Chrome already holds for the profile used and removed, every site given back after an update (`test/smoke/run.mjs`, the last step;
`packages/extension/test/access.test.mjs`).
