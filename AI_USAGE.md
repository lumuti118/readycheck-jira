# AI usage — honest disclosure

## In the product: none

ReadyCheck calls no model, paid or free. The score is a table of constants,
acceptance detection is explicit markers, blockers come from issue links, and
decisions/questions are quoted sentences matched by markers. That is a design
choice, not a budget accident: a readiness gate an agent relies on should give
the same answer twice and show its arithmetic. The AI in the picture is the
*caller* — a Rovo agent or an MCP client — which is exactly why the tools
return reasons and quotations instead of a bare number to paraphrase.

## In building it: yes, substantially

This codebase was written with an AI coding assistant (Meta's Muse) working
for the entrant, who set the concept, the constraints (read-only, $0, no paid
LLM, three tools, no fake deployment), and the deadline. The assistant:

- checked the current Atlassian Forge documentation for `rovo:mcp`,
  `jira:issuePanel`, and the `app.rovo` metadata requirement, rather than
  writing the manifest from memory;
- wrote the pure logic, handlers, panel, fixtures, tests, and these docs;
- ran the tests and the local demo, and reported what is still unverified.

The human created the Atlassian account and API token and authorised every
external step; the assistant ran register / lint / deploy / install through
CI and verified the live panel on a real issue (RT-1, 35/100 NOT READY,
18 December 2026). Still owed by a human: invoking the tools from a Rovo
agent, and deciding whether the thresholds match how a real team works.

## Claims we are not making

- The panel IS deployed and live-verified on a real Jira site (see README).
  The Rovo MCP tools have not yet been invoked from a Rovo session.
- Fixture data is invented and labelled; the RT-1 panel verdict is live.
- No users, no measured time saved, no accuracy percentage. The only numbers
  in this repo are the scoring constants and the test results.
- Similar ideas exist in this hackathon's public gallery — readiness scoring
  panels and deterministic Rovo gates were visible while checking the docs.
  ReadyCheck's own angle is the quoted, cited handover packet plus a gate that
  a high score cannot buy past, with no storage at all. No competitor code was
  copied or read beyond public listing summaries.
