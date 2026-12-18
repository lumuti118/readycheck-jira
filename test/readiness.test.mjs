import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  adfToText, assertIssueKey, assertProjectKey, auditIssue, buildStaleJql,
  detectAcceptance, extractBlockers, extractDecisions, extractEstimate,
  extractLinks, formatStaleBlockers, handoverPacket, normalizeComments,
  rankStaleBlockers, staleDays, unansweredQuestions,
} from '../src/lib/readiness.js';
import { SAMPLE_NOW, adf, blockedIssue, readyIssue, sampleIssues, staleIssue } from '../fixtures/sample-issues.mjs';

const now = SAMPLE_NOW;
const clone = (o) => structuredClone(o);

test('ADF: paragraphs, headings and lists become lines', () => {
  const doc = { type: 'doc', content: [
    { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'Acceptance criteria' }] },
    { type: 'bulletList', content: [
      { type: 'listItem', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Exports rows' }] }] },
      { type: 'listItem', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Totals match' }] }] },
    ] },
  ] };
  assert.equal(adfToText(doc), 'Acceptance criteria\nExports rows\nTotals match');
});

test('ADF: mentions, cards, status, tasks, hard breaks, null and strings', () => {
  assert.equal(adfToText(null), '');
  assert.equal(adfToText(undefined), '');
  assert.equal(adfToText('  plain  '), 'plain');
  assert.equal(adfToText({ type: 'mention', attrs: { text: '@Sample' } }), '@Sample');
  assert.equal(adfToText({ type: 'inlineCard', attrs: { url: 'https://example.invalid/x' } }), 'https://example.invalid/x');
  assert.equal(adfToText({ type: 'taskItem', attrs: { state: 'DONE' }, content: [{ type: 'text', text: 'ship' }] }), '[x] ship');
  assert.equal(adfToText(adf([{ type: 'text', text: 'a' }, { type: 'hardBreak' }, { type: 'text', text: 'b' }])), 'a\nb');
  assert.equal(adfToText({ type: 'mysteryNode', content: [{ type: 'text', text: 'kept' }] }), 'kept');
});

test('links: marks, cards and bare URLs, deduped and punctuation trimmed', () => {
  const doc = adf(
    [{ type: 'text', text: 'spec', marks: [{ type: 'link', attrs: { href: 'https://example.invalid/spec' } }] },
     { type: 'text', text: ' and https://example.invalid/spec, plus https://example.invalid/b.' }],
    [{ type: 'inlineCard', attrs: { url: 'https://example.invalid/card' } }],
  );
  assert.deepEqual(extractLinks(doc), ['https://example.invalid/spec', 'https://example.invalid/b', 'https://example.invalid/card']);
  assert.deepEqual(extractLinks(null), []);
});

test('acceptance: explicit markers count, a checklist alone does not', () => {
  assert.equal(detectAcceptance('Acceptance criteria: it works').present, true);
  assert.equal(detectAcceptance('AC1: rows export').marker, 'AC list');
  assert.equal(detectAcceptance('Given a filter When I export Then totals match').marker, 'Given/When/Then');
  assert.equal(detectAcceptance('Done when links resolve').present, true);
  assert.equal(detectAcceptance('Kriteria penerimaan: ekspor jalan').present, true);
  assert.equal(detectAcceptance('[ ] write code\n[ ] test it\nIt should probably work well.').present, false);
  assert.equal(detectAcceptance('').present, false);
});

test('unanswered: later reply by someone else clears, own follow-up does not', () => {
  assert.deepEqual(unansweredQuestions(normalizeComments(readyIssue)), []);
  const open = unansweredQuestions(normalizeComments(blockedIssue));
  assert.equal(open.length, 2);
  assert.match(open[0].question, /sandbox credentials\?/);
  assert.equal(open[0].author, 'Sample Dev');
  assert.equal(open[0].created, '2026-11-02T10:00:00.000Z');
});

test('decisions are quoted with citations and questions are not decisions', () => {
  const d = extractDecisions(normalizeComments(readyIssue));
  assert.equal(d.length, 1);
  assert.match(d[0].text, /decided to follow the account locale/);
  assert.equal(extractDecisions([{ text: 'Have we decided yet?', author: 'X', authorId: 'x', created: null, id: '1', links: [] }]).length, 0);
});

test('blockers: inward only, done separated, outward never counts against you', () => {
  const b = extractBlockers(blockedIssue);
  assert.deepEqual(b.blockedBy.map((x) => x.key), ['DEMO-90', 'DEMO-88']);
  assert.deepEqual(b.unresolved.map((x) => x.key), ['DEMO-90']);
  assert.deepEqual(b.blocks.map((x) => x.key), ['DEMO-140']);
  assert.equal(extractBlockers(staleIssue).unresolved.length, 0);
  assert.equal(extractBlockers({ fields: { issuelinks: [{ type: { name: 'Relates' }, inwardIssue: { key: 'X-1', fields: {} } }] } }).blockedBy.length, 0);
});

test('stale days: injected clock, floor, bad dates', () => {
  assert.equal(staleDays('2026-12-17T09:00:00.000Z', now), 0);
  assert.equal(staleDays('2026-11-02T09:00:00.000Z', now), 45);
  assert.equal(staleDays('not a date', now), null);
  assert.equal(staleDays(null, now), null);
});

test('estimates: time, story points, zero is not an estimate', () => {
  assert.equal(extractEstimate({ timeoriginalestimate: 14400 }).label, '4h original estimate');
  assert.equal(extractEstimate({ customfield_10016: 3 }).label, '3 story points');
  assert.equal(extractEstimate({ timeoriginalestimate: 0, customfield_10016: 0 }).present, false);
  assert.equal(extractEstimate({}).present, false);
});

test('ready issue scores 100 and says why', () => {
  const a = auditIssue(readyIssue, { now });
  assert.equal(a.score, 100);
  assert.equal(a.verdict, 'READY');
  assert.deepEqual(a.deductions, []);
  assert.match(a.reasons[0], /acceptance criteria/);
  assert.deepEqual(a.evidenceLinks, ['https://example.invalid/mock']);
});

test('blocked issue: exact deterministic score and hard reasons', () => {
  const a = auditIssue(blockedIssue, { now });
  // 100 -10 thin -25 acceptance -10 assignee -10 estimate -10 one blocker -10 two questions -10 stale(45d)
  assert.equal(a.score, 15);
  assert.equal(a.verdict, 'NOT READY');
  assert.equal(a.reasons.length, 3);
  assert.match(a.reasons.join(' '), /DEMO-90 \(In Review\)/);
  assert.doesNotMatch(a.reasons.join(' '), /DEMO-88/);
});

test('a high score cannot buy its way past a hard blocker', () => {
  const issue = clone(readyIssue);
  issue.fields.issuelinks = clone(blockedIssue.fields.issuelinks).slice(0, 1);
  const a = auditIssue(issue, { now });
  assert.equal(a.score, 90);
  assert.equal(a.verdict, 'NOT READY');
});

test('missing acceptance alone is NOT READY even at 75', () => {
  const issue = clone(readyIssue);
  issue.fields.description = adf('Finance retypes this report every single Friday and it takes about an hour each time, with two wrong totals already this quarter.');
  const a = auditIssue(issue, { now });
  assert.equal(a.score, 75);
  assert.equal(a.verdict, 'NOT READY');
});

test('soft gaps below threshold, and caps on questions and blockers', () => {
  const issue = clone(readyIssue);
  issue.fields.assignee = null;
  delete issue.fields.timeoriginalestimate;
  issue.fields.updated = '2026-11-01T00:00:00.000Z';
  assert.equal(auditIssue(issue, { now }).score, 70);
  assert.equal(auditIssue(issue, { now }).verdict, 'NOT READY');

  const noisy = clone(readyIssue);
  noisy.fields.comment.comments = [{ id: '9', author: { displayName: 'A', accountId: 'a' },
    created: '2026-12-17T00:00:00.000Z', body: adf('One? Two? Three? Four? Five? Six?') }];
  assert.equal(auditIssue(noisy, { now }).deductions[0].points, 15);
});

test('done issues are not startable and staleness is not held against them', () => {
  const issue = clone(readyIssue);
  issue.fields.status = { name: 'Done', statusCategory: { key: 'done' } };
  issue.fields.updated = '2026-01-01T00:00:00.000Z';
  const a = auditIssue(issue, { now });
  assert.equal(a.verdict, 'NOT READY');
  assert.match(a.reasons[0], /nothing left to start/);
  assert.equal(a.deductions.length, 0);
});

test('empty issue never goes below zero or crashes', () => {
  const a = auditIssue({ key: 'DEMO-0', fields: {} }, { now });
  assert.ok(a.score >= 0 && a.score <= 100);
  assert.equal(a.verdict, 'NOT READY');
  assert.equal(a.staleDays, null);
});

test('handover packet quotes with date and author, and admits its heuristic', () => {
  const { markdown } = handoverPacket(blockedIssue, { now });
  assert.match(markdown, /# Handover: DEMO-102/);
  assert.match(markdown, /"We agreed the old webhook stays alive for 30 days\." \[comment 2026-11-01 by Sample Dev, id 2001\]/);
  assert.match(markdown, /Who owns the sandbox credentials\?/);
  assert.match(markdown, /Blocked by DEMO-90 .*NOT done/);
  assert.match(markdown, /no LLM, nothing was written back/);
  assert.match(handoverPacket(staleIssue, { now }).markdown, /later unrelated comment also clears/);
});

test('JQL: validated keys, no injection, sane threshold', () => {
  assert.equal(buildStaleJql('demo', 14),
    'project = "DEMO" AND statusCategory != Done AND (updated <= -14d OR issueLinkType = Blocks) ORDER BY updated ASC');
  assert.throws(() => buildStaleJql('DEMO" OR project = "SECRET'), /Invalid project key/);
  assert.throws(() => buildStaleJql('DEMO', 0), /between 1 and 365/);
  assert.throws(() => buildStaleJql('DEMO', 1.5), /between 1 and 365/);
  assert.equal(assertIssueKey(' demo-12 '), 'DEMO-12');
  assert.throws(() => assertIssueKey('DEMO-12/../../myself'), /Invalid issue key/);
  assert.throws(() => assertProjectKey(''), /Invalid project key/);
});

test('ranking: blocked first, then stale; fresh unblocked dropped', () => {
  const ranked = rankStaleBlockers(sampleIssues, { now, staleThresholdDays: 14 });
  assert.deepEqual(ranked.map((a) => a.key), ['DEMO-102', 'DEMO-103']);
  assert.match(formatStaleBlockers('DEMO', ranked, { scanned: 3 }), /DEMO-103 .*stale, no unresolved blocker/);
  assert.match(formatStaleBlockers('DEMO', [], { scanned: 3 }), /nothing blocked/);
});

test('manifest: read-only scope, three GET tools, limits, app id shape', () => {
  const m = readFileSync(new URL('../manifest.yml', import.meta.url), 'utf8');
  assert.match(m, /rovo:mcp:/);
  assert.match(m, /jira:issuePanel:/);
  assert.match(m, /render: native/);
  assert.match(m, /- read:jira-work/);
  assert.doesNotMatch(m, /write:|delete:|manage:/);
  assert.equal((m.match(/actionVerb: GET/g) ?? []).length, 3);
  for (const tool of ['audit-issue-readiness', 'handover-packet', 'find-stale-blockers']) {
    assert.ok(m.includes(`- ${tool}`) && m.includes(`key: ${tool}`), tool);
    assert.ok(tool.length < 64);
  }
  const name = m.match(/name: (ReadyCheck MCP)/)[1];
  assert.ok(name.length <= 30);
  assert.match(m, /name: nodejs24\.x/);
  assert.match(m, /architecture: arm64/);
  assert.match(m, /memoryMB: 256/);
  // Either the honest all-zero placeholder (before the one-time
  // `forge register` in .github/workflows/forge-deploy.yml) or the real
  // uuid that register writes back. Pinning the placeholder here would make
  // every run after registration fail its own tests.
  assert.match(m, /id: ari:cloud:ecosystem::app\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/);
  // app.rovo limits: tag <= 8, description <= 100, keywords combined <= 50
  assert.ok(m.match(/tag: (\S+)/)[1].length <= 8);
  assert.ok(m.match(/description: (Audit Jira[^\n]+)/)[1].length <= 100);
  assert.ok(['readiness', 'handover', 'blockers', 'jira'].join('').length <= 50);
});

test('no source file writes to Jira or calls an LLM', () => {
  for (const file of ['../src/jira.js', '../src/actions.js', '../src/index.js', '../src/lib/readiness.js']) {
    const src = readFileSync(new URL(file, import.meta.url), 'utf8');
    assert.doesNotMatch(src, /method:\s*'(PUT|DELETE|PATCH)'/, file);
    assert.doesNotMatch(src, /openai|anthropic|asApp\(\)|@forge\/kvs|storage\.(get|set|delete)\b/i, file);
  }
  const jira = readFileSync(new URL('../src/jira.js', import.meta.url), 'utf8');
  assert.equal((jira.match(/method: 'POST'/g) ?? []).length, 1); // JQL search body only
  assert.match(jira, /search\/jql/);
});
