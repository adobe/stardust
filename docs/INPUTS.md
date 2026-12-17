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
| The page's usage data (Optel), its data view | the server | traffic, reach, audience, flow |
| An audiences skill (`optel-cohorts`) | the extension's sandbox | audience, flow |
| An evidence skill (`browser-module`) | the extension's sandbox | whatever the skill finds, checked |
| Friction from Optel (`friction.mjs`) | the extension's background | friction |
| A file the creator attaches as evidence | the model, on the server (`findings/attachments`) | friction, content gap, sentiment… |
| What the creator types | the run itself | the run's intent |

## Where things run

- **Skills** run in a sandbox the extension opens (an offscreen document framing `sandbox.html`, one Worker per job), with no network of
  their own. A skill's Optel requests go through the background, which accepts only the page's own bundle files and adds the key there.
- **The usage data key** is given by the server to the extension's background only (`optel/access` refuses a request from a page's
  origin); the background keeps it a few minutes and never sends it to the page.
- **Reading the site** is the browser's first: the site's map is crawled in the extension and kept a day for everyone on the site; during
  a run the page's own site is read through the browser first, the server's read the fallback; the design system is read by the
  extension with its own GitHub token, so a server without one still has it.
- **Attachments** are evidence or content: a toggle on each file, evidence by default for variants, content for a new page. Evidence is
  read into findings the creator ticks before the run.

## Not yet

The data view and Fix the page still read Optel on the server. Evidence skills are installed through the API, without a screen.
