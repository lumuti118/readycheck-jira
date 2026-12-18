import { fetchIssue, searchStaleCandidates } from './jira.js';
import {
  assertProjectKey, auditIssue, formatAudit, formatStaleBlockers,
  handoverPacket, rankStaleBlockers,
} from './lib/readiness.js';

// Rovo MCP tools. Each returns plain text with the evidence inline, because
// an agent quoting a bare score is how hallucinated readiness starts.

export async function auditIssueReadiness(payload) {
  const issue = await fetchIssue(payload?.issueKey);
  return formatAudit(auditIssue(issue));
}

export async function handoverPacketTool(payload) {
  const issue = await fetchIssue(payload?.issueKey);
  return handoverPacket(issue).markdown;
}

export async function findStaleBlockers(payload) {
  const projectKey = assertProjectKey(payload?.projectKey);
  const days = payload?.staleThresholdDays == null ? 14 : Number(payload.staleThresholdDays);
  const { jql, issues, truncated } = await searchStaleCandidates(projectKey, days);
  const ranked = rankStaleBlockers(issues, { staleThresholdDays: days });
  const note = truncated ? '\n\nNote: Jira returned a first page of 50 candidates; older issues may exist beyond it.' : '';
  return `${formatStaleBlockers(projectKey, ranked, { staleThresholdDays: days, scanned: issues.length })}\n\nJQL used: ${jql}${note}`;
}
