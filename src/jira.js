import apiModule, { route } from '@forge/api';
import { assertIssueKey, buildStaleJql } from './lib/readiness.js';

// Same CJS interop unwrap as src/index.js: default may be the API object
// or the namespace carrying it under .default.
const api = apiModule.default ?? apiModule;

// Read-only by construction: the only non-GET call is Jira's search endpoint,
// which takes JQL in a POST body and writes nothing. Scope is read:jira-work.
// asUser() everywhere, so a tool can never see more than the person asking.
const FIELDS = [
  'summary', 'status', 'assignee', 'reporter', 'priority', 'description',
  'issuelinks', 'updated', 'created', 'timeoriginalestimate', 'timetracking',
  'customfield_10016', 'labels', 'issuetype', 'project',
];

async function jiraJson(response, what) {
  if (!response.ok) {
    const body = await response.text().catch(() => '');
    if (response.status === 404) throw new Error(`${what} was not found, or you do not have permission to see it.`);
    if (response.status === 401 || response.status === 403) throw new Error(`Jira refused access to ${what} (${response.status}). ReadyCheck runs as you and cannot widen that.`);
    throw new Error(`Jira returned ${response.status} for ${what}: ${body.slice(0, 300)}`);
  }
  return response.json();
}

export async function fetchIssue(issueKey) {
  const key = assertIssueKey(issueKey);
  const fields = FIELDS.join(',');
  const [issueRes, commentRes] = await Promise.all([
    api.asUser().requestJira(route`/rest/api/3/issue/${key}?fields=${fields}`, {
      headers: { Accept: 'application/json' },
    }),
    api.asUser().requestJira(route`/rest/api/3/issue/${key}/comment?maxResults=100&orderBy=created`, {
      headers: { Accept: 'application/json' },
    }),
  ]);
  const issue = await jiraJson(issueRes, key);
  const comments = await jiraJson(commentRes, `comments on ${key}`);
  issue.fields = { ...issue.fields, comment: { comments: comments.comments ?? [] } };
  issue.commentsTruncated = (comments.total ?? 0) > (comments.comments?.length ?? 0);
  return issue;
}

export async function searchStaleCandidates(projectKey, staleThresholdDays = 14) {
  const jql = buildStaleJql(projectKey, staleThresholdDays);
  // Enhanced JQL search (the old /rest/api/3/search is deprecated).
  const response = await api.asUser().requestJira(route`/rest/api/3/search/jql`, {
    method: 'POST',
    headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
    body: JSON.stringify({ jql, maxResults: 50, fields: FIELDS }),
  });
  const data = await jiraJson(response, `JQL search in ${projectKey}`);
  return { jql, issues: data.issues ?? [], truncated: data.isLast === false };
}
