# Inputs: what a run starts from

A run of Stardust Live starts from findings: what is known about a page and its visitors, each with where it comes from. This note says
where they come from, and where each is read.

## Findings

One shape for every source (`packages/server/src/findings.mjs`): a kind (traffic, audience, flow, reach, friction, content gap,
sentiment…), what it says, its figures with what each is of, its sample, and its source. Each source keeps its own findings: reading a
source again replaces only that source's (`saveFindings`). The brief writes them under their source (`findingsText`).

## Sources

| Source | Read where | Kept as |
|---|---|---|
| The page's usage data (Optel), its data view | the extension's background; the server without the extension | traffic, reach, audience, flow |
| An audiences skill (`optel-cohorts`) | the extension's sandbox | audience, flow |
| An evidence skill (`browser-module`) | the extension's sandbox | whatever the skill finds, checked |
| Friction from Optel (`friction.mjs`) | the extension's background | friction |
| A block's friction across the site (`block-evidence.mjs`): the 30 most viewed pages that use it, summed | the extension's background (operation `blockEvidence`); kept by the server at block reach (`block/evidence/keep`) | friction, at block reach |
| Fix the page's read of Optel (its issues) | the extension's background; the server without the extension | the page's issues (the model, on the server) |
| A file the creator attaches as evidence | the model, on the server (`findings/attachments`) | friction, content gap, sentiment… |
| What the creator types | the run itself | the run's intent |
| A version's own visits, read with its probe (`measures.mjs`, `MEASURES.md`) | the extension's background; the server without the extension | outcome |

## Where things run

- **Skills** run in a sandbox the extension opens (an offscreen document framing `sandbox.html`, one Worker per job), with no network of
  their own. A skill's Optel requests go through the background, which accepts only the page's own bundle files and adds the key there.
- **The usage data key** is given by the server to the extension's background only (`optel/access` refuses a request from a page's
  origin); the background keeps it a few minutes and never sends it to the page.
- **Optel is read in the browser.** The page's read (`optel-pack.mjs`: its bundles, 30 days, else 90, else hour by hour, made into what
  each view saw and clicked, per device) runs in the extension's background, its bundle files fetched there with the key; the background
  keeps the read a few hours. From it the board's Usage data panel gets the data view (`signals.mjs` `dataView`, operation `data`), which
  the server checks and keeps as its own read (`variants/data/keep`: the view trimmed to its shape, its source and follow-up the
  server's, its findings by the same converter, `findings.mjs`); Fix the page gets the read itself (operation `pack`), places it on the
  page and asks the server for the issues (`optel/issues`, the model). Without the extension, or with one that has not these operations,
  the server reads it as before (`variants/data`, `optel/read`, the same module with the key it keeps).
- **Reading the site** is the browser's first: the site's map is crawled in the extension and kept a day for everyone on the site; during
  a run the page's own site is read through the browser first, the server's read the fallback; the design system is read by the
  extension with its own GitHub token, so a server without one still has it.
- **Attachments** are evidence or content: a toggle on each file, evidence by default for variants, content for a new page. Evidence is
  read into findings the creator ticks before the run.

## Installing a skill

Evidence skills (and audiences skills) are installed on a screen of their own, in the board's Usage data panel ("Evidence skills"): anyone
signed in on the site adds one (what it brings, evidence or audiences; its GitHub repository and the commit it is pinned to; its files;
a name: an address of its file at a commit pasted in fills in the rest), sees the ones there, with who added them, and removes one. The
server checks it (`skills.mjs` `skillOf`, its id made from its name when not given) and keeps only what runs (`installSkill`): one
audiences skill per site, a new one in the place of the one there; up to four evidence skills, a fifth refused; the same skill at another
commit in its own place; a browser module only in the evidence slot. Back to the usage data, the page is read again with them.
An install also records the digest of each of the skill's files (the ones it names and what they import from their repository), and the
sandbox runs a file only when what was fetched has it (`docs/security.md`, "Skills run only as installed"). A skill's files import each
other by relative paths; one that imports from another address does not load.

## Not yet

None.
