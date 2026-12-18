import Resolver from '@forge/resolver';
import { fetchIssue } from './jira.js';
import { auditIssue, handoverPacket } from './lib/readiness.js';

export { auditIssueReadiness, handoverPacketTool, findStaleBlockers } from './actions.js';

const resolver = new Resolver();

function issueKeyFrom(req) {
  const key = req?.context?.extension?.issue?.key ?? req?.payload?.issueKey;
  if (!key) throw new Error('No issue key in the panel context.');
  return key;
}

resolver.define('getReadiness', async (req) => {
  const issue = await fetchIssue(issueKeyFrom(req));
  return auditIssue(issue);
});

resolver.define('getHandover', async (req) => {
  const issue = await fetchIssue(issueKeyFrom(req));
  return { markdown: handoverPacket(issue).markdown };
});

export const handler = resolver.getDefinitions();
