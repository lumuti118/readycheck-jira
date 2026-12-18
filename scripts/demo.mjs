#!/usr/bin/env node
// Local demo on INVENTED SAMPLE DATA (fixtures/sample-issues.mjs).
// This is not a Jira site, not a deployment, and not a screenshot of one.
// It runs the same pure functions the Forge handlers call.
import {
  auditIssue, buildStaleJql, formatAudit, formatStaleBlockers,
  handoverPacket, rankStaleBlockers,
} from '../src/lib/readiness.js';
import { SAMPLE_NOW, blockedIssue, readyIssue, sampleIssues } from '../fixtures/sample-issues.mjs';

const banner = (t) => console.log(`\n${'='.repeat(72)}\n${t}\n${'='.repeat(72)}`);
console.log('ReadyCheck local demo — SAMPLE DATA, fixed clock 2026-12-18, no Jira, no network.');

banner('Tool 1 · audit-issue-readiness(DEMO-101)');
console.log(formatAudit(auditIssue(readyIssue, { now: SAMPLE_NOW })));
banner('Tool 1 · audit-issue-readiness(DEMO-102)');
console.log(formatAudit(auditIssue(blockedIssue, { now: SAMPLE_NOW })));
banner('Tool 2 · handover-packet(DEMO-102)');
console.log(handoverPacket(blockedIssue, { now: SAMPLE_NOW }).markdown);
banner('Tool 3 · find-stale-blockers(DEMO)');
console.log(formatStaleBlockers('DEMO', rankStaleBlockers(sampleIssues, { now: SAMPLE_NOW }), { scanned: sampleIssues.length }));
console.log(`\nJQL the Forge handler would send: ${buildStaleJql('DEMO', 14)}`);
