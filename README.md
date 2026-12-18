# ReadyCheck for Jira

**Is this issue actually startable — and if not, exactly why?**

An agent (or a new developer) handed a Jira key usually discovers the missing
acceptance criteria, the unanswered question from six weeks ago, and the
unfinished blocker *after* starting. ReadyCheck answers first, with rules you
can read, and quotes the evidence instead of summarising it away.

> **Status, live-verified 18 December 2026:** registered with Forge,
> linted, deployed and installed on a real Jira Cloud site
> (`lumuti118.atlassian.net`, development environment) via GitHub Actions
> run #5 — https://github.com/lumuti118/readycheck-jira/actions/runs/50250788800
> (Success, 1m 49s). On a real, empty issue **RT-1** the panel rendered
> **35/100 — NOT READY, "Do not start yet"**: MISSING description
> (0 characters, −20), acceptance criteria (−25), assignee (−10), estimate
> (−10); OK: no unresolved blockers, no open questions — with working
> "Handover packet" and "Re-check" buttons. That is the arithmetic in the
> table below, on live data, not a mock. Pure logic: `node --test`, 21/21.
> **Not yet verified:** invoking the three Rovo MCP tools from a Rovo agent
> (the `rovo:mcp` module and actions pass `forge lint` and deploy, and the
> same handlers power the live panel, but no Rovo session has called them),
> and the production-environment install behind the judges' installation
> link. Sample data in `fixtures/` remains invented and labelled.

## What it is

- **Issue panel** (`jira:issuePanel`, UI Kit, `render: native`) — score,
  verdict, six checks, every deduction, open questions, evidence links, and a
  one-click handover packet.
- **Three Rovo MCP tools** (`rovo:mcp`, all `actionVerb: GET`):

| Tool | Input | Returns |
| --- | --- | --- |
| `audit-issue-readiness` | `issueKey` | 0–100 score, `READY` / `NOT READY`, exact reasons and deductions, stale days, unanswered questions, evidence links |
| `handover-packet` | `issueKey` | Markdown packet: verbatim description, decisions and open questions **quoted with date + author + comment id**, blockers, links, last comments |
| `find-stale-blockers` | `projectKey`, `staleThresholdDays?` | JQL candidates re-checked one by one, worst first, with the JQL printed |

No paid LLM. No LLM at all. No storage, no external fetch, no writes.
Scope: `read:jira-work` only, and every call is `api.asUser()`, so a tool can
never see more than the person asking.

## The rules (all of them)

Start at 100. Deductions, from `SCORING` in `src/lib/readiness.js`:

| Gap | Points | Hard gate? |
| --- | ---: | --- |
| No description | −20 | yes |
| Description under 80 characters | −10 | yes |
| No acceptance-criteria marker | −25 | yes |
| Blocked by unfinished issues | −10 each, cap −20 | yes |
| No assignee | −10 | no |
| No estimate | −10 | no |
| Unanswered questions in comments | −5 each, cap −15 | no |
| Untouched 14 / 30 / 60+ days | −5 / −10 / −15 | no |

`READY` requires **score ≥ 80 and no hard gate**. A 90-point issue blocked by
unfinished work is `NOT READY`, and a test proves it. A Done issue is
`NOT READY` because there is nothing left to start, and staleness is not held
against it.

Decisions worth defending to a judge:

- **Acceptance is never guessed from prose.** Only an explicit marker counts:
  "Acceptance criteria", an `AC1:` list, Given/When/Then, "done when", or the
  Indonesian equivalents. A checklist alone does not count — a to-do list is
  not acceptance.
- **Blocked ≠ blocking.** Only `inwardIssue` of a Blocks link counts against
  you. `issueLinkType = Blocks` in JQL also returns issues that block others,
  so `find-stale-blockers` re-checks every candidate and drops the false
  positives instead of reporting them.
- **Quotes, not paraphrase.** Decisions and questions are copied verbatim with
  `[comment 2026-11-01 by Sample Dev, id 2001]`. An agent cannot hallucinate a
  decision it was handed as a quotation with a comment id.
- **The heuristic is printed in the output.** "Unanswered" means *no later
  comment by a different author*. A later unrelated comment clears a question,
  and the packet says so rather than pretending to understand the thread.

## Run it locally (no account, no network)

```bash
npm test        # node --test — pure logic, manifest limits, read-only guards
npm run demo    # all three tools on INVENTED sample data, fixed clock
npm run check   # syntax check + offline manifest check
```

`fixtures/sample-issues.mjs` is invented data, labelled as such everywhere it
appears. It is not a Jira site.

## Deploy it (done live in development; production is the same commands)

```bash
npm install
npx forge login          # your Atlassian account
npx forge register       # fresh copies only; this repo has a real app.id
npx forge lint
npx forge deploy
npx forge install        # pick your Jira site
```

Then open any issue for the panel. For the tools, Rovo must be activated on the
site; the tools appear to custom agents in Rovo Studio, and external MCP
exposure is off by default until a site/org admin enables it per installation.

First-deploy friction, actually hit and fixed on 18 December 2026 (all in
the public Actions history):

1. Forge CLI 16 non-interactive register needs a Developer Space first —
   `--personal` does not skip it. The workflow creates/reuses the space,
   then registers with `--developer-space-id`.
2. `forge lint`: function keys are capped at 23 characters and action
   descriptions at 255. Both limits are now guarded by tests.
3. `"type": "module"` made `@forge/resolver`'s CommonJS default arrive as a
   namespace object (`out_namespaceObject is not a constructor` in the live
   panel). Dropped it and unwrapped `.default` defensively; the panel then
   rendered the real 35/100 verdict above.

For judges: deploy to production (`forge deploy -e production`), then in the
Atlassian developer console open the app -> Distribution -> Edit -> Sharing
(not "within organization"), fill in app details, choose Jira, and copy the
installation link. Install as a Jira site admin, open any issue, and the
ReadyCheck panel is under the issue. No configuration, no API keys.

## Limitations

- Story points are read from `customfield_10016`, the common default. Sites
  that moved it will see "no estimate" unless a time estimate is set. Fixing
  this properly means a field-metadata lookup and a cache — deliberately not
  faked here.
- Comments are fetched as one page of 100, oldest first; truncation is stated
  in the packet, not hidden. Stale search reads 50 JQL candidates and says so.
- Decision/question detection is marker-based and English/Indonesian. It will
  miss a decision phrased unusually, and it would rather miss one than invent
  one.
- Thresholds are opinionated constants, not team-configurable yet. They live in
  one frozen object so a settings page is a small step, not a rewrite.

## Layout

```
manifest.yml              panel + rovo:mcp + 3 GET actions, read:jira-work only
src/lib/readiness.js      all logic, pure, clock injected — the tested part
src/jira.js               asUser() reads; the only POST is the JQL search body
src/actions.js            the three MCP tools
src/index.js              resolver + handler exports
src/frontend/index.jsx    UI Kit panel
fixtures/ test/ scripts/  sample data, node --test, demo + manifest check
```

See [`PRIVACY.md`](PRIVACY.md) (the public privacy policy for Forge
distribution), `AI_USAGE.md`, and the demo video in `media/` (live panel evidence plus labelled sample data).
