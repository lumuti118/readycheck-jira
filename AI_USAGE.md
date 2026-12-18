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

What a human still owes this project, and what no test here can substitute
for: `forge register` / `lint` / `deploy` /
`install`, looking at the panel on a real issue, invoking the tools from Rovo,
and deciding whether the thresholds match how a real team works.

## Claims we are not making

- Not deployed, not installed, not tested against a live Jira site or Rovo.
- The demo data is invented and labelled; the demo is not evidence of a
  working installation, only of the logic.
- No users, no measured time saved, no accuracy percentage. The only numbers
  in this repo are the scoring constants and the test results.
- Similar ideas exist in this hackathon's public gallery — readiness scoring
  panels and deterministic Rovo gates were visible while checking the docs.
  ReadyCheck's own angle is the quoted, cited handover packet plus a gate that
  a high score cannot buy past, with no storage at all. No competitor code was
  copied or read beyond public listing summaries.
