# Privacy — ReadyCheck for Jira

Short because there is little to disclose, and every line below is checkable
in the source.

- **Read-only.** One scope: `read:jira-work`. No write, delete, or manage
  scope is requested, and a test fails if one appears in `manifest.yml`.
  The only `POST` in the codebase is Jira's JQL search endpoint, which takes
  the query in a request body and writes nothing.
- **Runs as the asking user.** Every Jira call is `api.asUser()`. There is no
  `asApp()` call, so the panel and the MCP tools can never return an issue the
  person (or the agent acting for them) could not already open. A 404 and a
  permission denial are reported the same way, as Jira does.
- **Nothing stored.** No Forge storage, no KVS, no cache, no database, no
  analytics. Issue text exists for the length of one function invocation and
  in the response to the person who asked.
- **Nothing leaves Atlassian.** No external fetch permission is declared, no
  LLM provider, no telemetry endpoint. Scoring is arithmetic in
  `src/lib/readiness.js`.
- **What is read:** summary, status, assignee/reporter display names,
  priority, description, issue links, timestamps, estimates, labels, type,
  project, and up to 100 comments with author display name and account id
  (the account id is used only to tell "a different person replied" from "the
  same person followed up"; it is not printed).
- **What the output contains:** verbatim description and quoted comment
  sentences with date, display name, and comment id. That is the point of a
  handover packet — and the reason to treat a packet with the same care as the
  issue itself. If a Rovo agent or an external MCP client invokes a tool, the
  quoted text goes to that client under the invoking user's permissions.
  External MCP exposure is disabled by default and enabled per site by an
  admin; ReadyCheck cannot turn it on.
- **Logs:** the app logs nothing about issue content. Errors returned to the
  caller may include up to 300 characters of Jira's own error body.
- **No training, no profiling.** People are never scored. Issues are scored,
  on fields anyone with access can already see, and "no assignee" is a fact
  about the issue, not a judgement about a person.

Not deployed yet: an Atlassian account exists, but this app has not been
deployed or installed, so no site or user data has ever been processed by this
code. The fixtures and the demo video use invented sample data only.

Contact: through the public GitHub repository's issues.
