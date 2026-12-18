import ResolverModule from '@forge/resolver';
import { fetchIssue } from './jira.js';
import { auditIssue, handoverPacket } from './lib/readiness.js';

// @forge/resolver is CommonJS with exports.default. Depending on how the
// bundler classifies this file, the default import is either the class or
// the whole namespace object ("out_namespaceObject is not a constructor"
// on the live panel). Unwrap so both work. package.json deliberately has
// no "type": "module", matching Forge templates.
const Resolver = ResolverModule.default ?? ResolverModule;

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
