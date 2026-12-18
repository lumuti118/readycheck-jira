// ReadyCheck pure logic. No Forge, no network, no LLM, no storage.
// Every verdict below is a deterministic function of the Jira payload and
// an injected `now`, so the exact same code runs in Forge and in node --test.

export const ISSUE_KEY_RE = /^[A-Z][A-Z0-9_]*-\d+$/;
export const PROJECT_KEY_RE = /^[A-Z][A-Z0-9_]*$/;

const DAY_MS = 86_400_000;
const URL_RE = /https?:\/\/[^\s<>"')\]]+/g;

export function assertIssueKey(value) {
  const key = String(value ?? '').trim().toUpperCase();
  if (!ISSUE_KEY_RE.test(key)) throw new Error(`Invalid issue key: ${JSON.stringify(value)} (expected e.g. PROJ-123)`);
  return key;
}

export function assertProjectKey(value) {
  const key = String(value ?? '').trim().toUpperCase();
  if (!PROJECT_KEY_RE.test(key)) throw new Error(`Invalid project key: ${JSON.stringify(value)} (expected e.g. PROJ)`);
  return key;
}

/** Extract readable text from an Atlassian Document Format (ADF) node, a plain string, or null. */
export function adfToText(node) {
  if (node == null) return '';
  if (typeof node === 'string') return node.trim();
  if (Array.isArray(node)) return node.map(adfToText).filter(Boolean).join('\n');
  if (typeof node !== 'object') return '';

  if (node.type === 'text') return node.text ?? '';
  if (node.type === 'hardBreak') return '\n';
  if (node.type === 'mention') return node.attrs?.text ?? '';
  if (node.type === 'emoji') return node.attrs?.shortName ?? node.attrs?.text ?? '';
  if (node.type === 'inlineCard' || node.type === 'blockCard') return node.attrs?.url ?? '';
  if (node.type === 'status') return node.attrs?.text ?? '';
  if (node.type === 'date') return node.attrs?.timestamp ? new Date(Number(node.attrs.timestamp)).toISOString().slice(0, 10) : '';

  const children = (node.content ?? []).map(adfToText);
  // Block-level nodes get their own line; inline runs stay glued together.
  const block = ['doc', 'bulletList', 'orderedList', 'listItem', 'blockquote', 'table', 'tableRow', 'panel', 'expand', 'nestedExpand', 'taskList'];
  if (block.includes(node.type)) return children.filter((c) => c.trim()).join('\n');
  if (node.type === 'taskItem') return `${node.attrs?.state === 'DONE' ? '[x]' : '[ ]'} ${children.join('')}`;
  if (node.type === 'tableCell' || node.type === 'tableHeader') return children.filter(Boolean).join(' ');
  return children.join(''); // paragraph, heading, codeBlock, taskList items, unknown inline
}

/** All links in ADF: link marks, inline/block cards, plus bare URLs typed as text. Deduped, order kept. */
export function extractLinks(node, found = []) {
  if (node == null) return [...new Set(found)];
  if (typeof node === 'string') {
    for (const m of node.matchAll(URL_RE)) found.push(trimUrl(m[0]));
    return [...new Set(found)];
  }
  if (Array.isArray(node)) { node.forEach((n) => extractLinks(n, found)); return [...new Set(found)]; }
  if (typeof node !== 'object') return [...new Set(found)];

  for (const mark of node.marks ?? []) {
    if (mark.type === 'link' && mark.attrs?.href) found.push(mark.attrs.href);
  }
  if ((node.type === 'inlineCard' || node.type === 'blockCard') && node.attrs?.url) found.push(node.attrs.url);
  if (node.type === 'text' && node.text) for (const m of node.text.matchAll(URL_RE)) found.push(trimUrl(m[0]));
  for (const child of node.content ?? []) extractLinks(child, found);
  return [...new Set(found)];
}

const trimUrl = (u) => u.replace(/[.,;:!?]+$/, '');

const ACCEPTANCE_PATTERNS = [
  { label: 'acceptance criteria heading', re: /acceptance\s+criteria/i },
  { label: 'acceptance heading', re: /^\s*(acceptance|kriteria\s+penerimaan|definisi\s+selesai|definition\s+of\s+done)\s*[:\-]/im },
  { label: 'AC list', re: /^\s*AC\s*\d*\s*[:\-]/m },
  { label: 'Given/When/Then', re: /\bgiven\b[\s\S]{0,400}?\bwhen\b[\s\S]{0,400}?\bthen\b/i },
  { label: 'done when', re: /\b(done|selesai)\s+(when|if|jika|ketika)\b/i },
];

/**
 * Acceptance criteria are only credited for an explicit marker, never guessed
 * from prose. A checklist alone does NOT count: to-do lists are not acceptance.
 */
export function detectAcceptance(text) {
  const body = String(text ?? '');
  for (const { label, re } of ACCEPTANCE_PATTERNS) {
    const m = body.match(re);
    if (m) {
      const start = Math.max(0, m.index - 20);
      return { present: true, marker: label, evidence: body.slice(start, m.index + m[0].length + 120).replace(/\s+/g, ' ').trim() };
    }
  }
  return { present: false, marker: null, evidence: null };
}

export function normalizeComments(issue) {
  const raw = issue?.fields?.comment?.comments ?? issue?.comments ?? [];
  return raw
    .map((c) => ({
      id: String(c.id ?? ''),
      author: c.author?.displayName ?? c.author?.name ?? 'Unknown',
      authorId: c.author?.accountId ?? c.author?.displayName ?? 'unknown',
      created: c.created ?? null,
      text: adfToText(c.body).trim(),
      links: extractLinks(c.body),
    }))
    .filter((c) => c.text || c.links.length)
    .sort((a, b) => String(a.created).localeCompare(String(b.created)));
}

const sentences = (text) => String(text).split(/(?<=[.?!])\s+|\n+/).map((s) => s.trim()).filter(Boolean);

/**
 * A question counts as unanswered when no LATER comment by a DIFFERENT author
 * exists. That is a stated heuristic, not understanding: a later unrelated
 * comment will clear it, and the packet says so instead of pretending to read minds.
 */
export function unansweredQuestions(comments) {
  const out = [];
  comments.forEach((comment, i) => {
    const answeredLater = comments.slice(i + 1).some((later) => later.authorId !== comment.authorId);
    if (answeredLater) return;
    for (const s of sentences(comment.text)) {
      if (s.includes('?')) out.push({ question: s, author: comment.author, created: comment.created, commentId: comment.id });
    }
  });
  return out;
}

const DECISION_RE = /\b(decided|decision|agreed|we will|we'll|going with|chosen|keputusan|diputuskan|disepakati|sepakat|kita pakai)\b/i;

export function extractDecisions(comments) {
  const out = [];
  for (const c of comments) {
    for (const s of sentences(c.text)) {
      if (DECISION_RE.test(s) && !s.includes('?')) {
        out.push({ text: s, author: c.author, created: c.created, commentId: c.id });
      }
    }
  }
  return out;
}

/**
 * Blockers = issues this issue is blocked BY. In Jira's payload that is the
 * inwardIssue of a link whose inward description says "is blocked by"
 * (fallback: link type named Blocks). Issues this one blocks are reported
 * separately and never counted against its own score.
 */
export function extractBlockers(issue) {
  const blockedBy = [];
  const blocks = [];
  for (const link of issue?.fields?.issuelinks ?? []) {
    const type = link.type ?? {};
    const isBlockLink = /block/i.test(`${type.name ?? ''} ${type.inward ?? ''} ${type.outward ?? ''}`);
    if (!isBlockLink) continue;
    const shape = (linked, relation) => ({
      key: linked.key,
      summary: linked.fields?.summary ?? '',
      status: linked.fields?.status?.name ?? 'Unknown',
      statusCategory: linked.fields?.status?.statusCategory?.key ?? 'unknown',
      done: linked.fields?.status?.statusCategory?.key === 'done',
      relation,
    });
    if (link.inwardIssue) blockedBy.push(shape(link.inwardIssue, type.inward ?? 'is blocked by'));
    if (link.outwardIssue) blocks.push(shape(link.outwardIssue, type.outward ?? 'blocks'));
  }
  return { blockedBy, blocks, unresolved: blockedBy.filter((b) => !b.done) };
}

export function staleDays(updated, now = new Date()) {
  const t = Date.parse(updated ?? '');
  if (Number.isNaN(t)) return null;
  return Math.max(0, Math.floor((new Date(now).getTime() - t) / DAY_MS));
}

/**
 * Estimate: time estimate if set, else story points. The story-point custom
 * field id differs per Jira site; customfield_10016 is the common default and
 * is the only site-specific assumption in this app (see README limitations).
 */
export function extractEstimate(fields = {}) {
  if (Number(fields.timeoriginalestimate) > 0) return { present: true, label: `${Math.round(fields.timeoriginalestimate / 360) / 10}h original estimate` };
  const points = fields.storyPoints ?? fields.customfield_10016;
  if (Number(points) > 0) return { present: true, label: `${points} story points` };
  if (fields.timetracking?.originalEstimate) return { present: true, label: `${fields.timetracking.originalEstimate} original estimate` };
  return { present: false, label: null };
}

export const SCORING = Object.freeze({
  descriptionMissing: 20, descriptionThin: 10, acceptanceMissing: 25,
  assigneeMissing: 10, estimateMissing: 10, blockerEach: 10, blockerCap: 20,
  questionEach: 5, questionCap: 15, stale14: 5, stale30: 10, stale60: 15,
  readyThreshold: 80, thinDescriptionChars: 80,
});

export function auditIssue(issue, { now = new Date() } = {}) {
  const f = issue?.fields ?? {};
  const description = adfToText(f.description).trim();
  const acceptance = detectAcceptance(description);
  const comments = normalizeComments(issue);
  const questions = unansweredQuestions(comments);
  const { blockedBy, blocks, unresolved } = extractBlockers(issue);
  const estimate = extractEstimate(f);
  const stale = staleDays(f.updated, now);
  const statusCategory = f.status?.statusCategory?.key ?? 'unknown';
  const done = statusCategory === 'done';
  const evidenceLinks = [...new Set([...extractLinks(f.description), ...comments.flatMap((c) => c.links)])];

  const deductions = [];
  const hardReasons = [];
  const deduct = (points, reason, hard = false) => { deductions.push({ points, reason }); if (hard) hardReasons.push(reason); };

  if (!description) deduct(SCORING.descriptionMissing, 'No description at all — the next person has only the title.', true);
  else if (description.length < SCORING.thinDescriptionChars) {
    deduct(SCORING.descriptionThin, `Description is only ${description.length} characters — too thin to start from.`, true);
  }
  if (!acceptance.present) deduct(SCORING.acceptanceMissing, 'No acceptance criteria marker (no "Acceptance criteria", AC list, Given/When/Then, or "done when").', true);
  if (!f.assignee) deduct(SCORING.assigneeMissing, 'Nobody is assigned.');
  if (!estimate.present) deduct(SCORING.estimateMissing, 'No estimate (no time estimate and no story points found).');
  if (unresolved.length) {
    deduct(Math.min(SCORING.blockerCap, unresolved.length * SCORING.blockerEach),
      `Blocked by ${unresolved.map((b) => `${b.key} (${b.status})`).join(', ')} — not done yet.`, true);
  }
  if (questions.length) {
    deduct(Math.min(SCORING.questionCap, questions.length * SCORING.questionEach),
      `${questions.length} question(s) in comments with no later reply from anyone else.`);
  }
  if (!done && stale != null) {
    if (stale >= 60) deduct(SCORING.stale60, `Untouched for ${stale} days — assume the context has moved.`);
    else if (stale >= 30) deduct(SCORING.stale30, `Untouched for ${stale} days.`);
    else if (stale >= 14) deduct(SCORING.stale14, `Untouched for ${stale} days.`);
  }

  const score = Math.max(0, Math.min(100, 100 - deductions.reduce((s, d) => s + d.points, 0)));
  const reasons = [];
  let verdict;
  if (done) { verdict = 'NOT READY'; reasons.push(`Status is ${f.status?.name ?? 'Done'} — there is nothing left to start.`); }
  else if (hardReasons.length) { verdict = 'NOT READY'; reasons.push(...hardReasons); }
  else if (score < SCORING.readyThreshold) { verdict = 'NOT READY'; reasons.push(`Score ${score}/100 is below the ${SCORING.readyThreshold} threshold.`); }
  else { verdict = 'READY'; reasons.push(`Description, acceptance criteria (${acceptance.marker}) and no unresolved blockers; score ${score}/100.`); }

  return {
    key: issue?.key ?? 'UNKNOWN',
    summary: f.summary ?? '',
    status: f.status?.name ?? 'Unknown',
    statusCategory,
    assignee: f.assignee?.displayName ?? null,
    reporter: f.reporter?.displayName ?? null,
    priority: f.priority?.name ?? null,
    updated: f.updated ?? null,
    staleDays: stale,
    score, verdict, reasons, deductions,
    checks: {
      description: { present: Boolean(description), chars: description.length },
      acceptance,
      assignee: { present: Boolean(f.assignee) },
      estimate,
      blockers: { blockedBy, blocks, unresolved },
      unansweredQuestions: questions,
    },
    evidenceLinks,
    commentCount: comments.length,
    commentsTruncated: Boolean(issue?.commentsTruncated),
    auditedAt: new Date(now).toISOString(),
  };
}

const cite = (item) => `[comment ${String(item.created ?? 'undated').slice(0, 10)} by ${item.author}${item.commentId ? `, id ${item.commentId}` : ''}]`;

/** Compact packet for the next developer or agent. Quotes, never paraphrases. */
export function handoverPacket(issue, { now = new Date() } = {}) {
  const audit = auditIssue(issue, { now });
  const comments = normalizeComments(issue);
  const decisions = extractDecisions(comments);
  const description = adfToText(issue?.fields?.description).trim();
  const lines = [
    `# Handover: ${audit.key} — ${audit.summary}`,
    '',
    `Verdict: ${audit.verdict} (${audit.score}/100) · Status: ${audit.status} · Assignee: ${audit.assignee ?? 'unassigned'} · Estimate: ${audit.checks.estimate.label ?? 'none'} · Last updated: ${audit.updated ?? 'unknown'} (${audit.staleDays ?? '?'} days ago)`,
    '',
    '## Why this verdict',
    ...audit.reasons.map((r) => `- ${r}`),
    ...(audit.deductions.length ? ['', '## Every deduction', ...audit.deductions.map((d) => `- -${d.points}: ${d.reason}`)] : []),
    '',
    '## Description (verbatim)',
    description || '_Empty in Jira._',
    '',
    '## Decisions found in comments (quoted)',
    ...(decisions.length ? decisions.map((d) => `- "${d.text}" ${cite(d)}`) : ['- None matched a decision marker (decided/agreed/we will/keputusan/…). Do not assume none were made.']),
    '',
    '## Open questions (no later reply from another author)',
    ...(audit.checks.unansweredQuestions.length
      ? audit.checks.unansweredQuestions.map((q) => `- "${q.question}" ${cite(q)}`)
      : ['- None by that rule. A later unrelated comment also clears a question, so skim the thread if this matters.']),
    '',
    '## Blockers',
    ...(audit.checks.blockers.blockedBy.length
      ? audit.checks.blockers.blockedBy.map((b) => `- Blocked by ${b.key} — ${b.summary} [${b.status}${b.done ? ', done' : ', NOT done'}]`)
      : ['- No "is blocked by" links.']),
    ...(audit.checks.blockers.blocks.length ? audit.checks.blockers.blocks.map((b) => `- This issue blocks ${b.key} [${b.status}]`) : []),
    '',
    '## Evidence links',
    ...(audit.evidenceLinks.length ? audit.evidenceLinks.map((l) => `- ${l}`) : ['- No links in the description or comments.']),
    '',
    `## Last comments (${Math.min(3, comments.length)} of ${comments.length}${audit.commentsTruncated ? ', thread truncated at the fetched page' : ''})`,
    ...(comments.slice(-3).map((c) => `- ${cite({ ...c, commentId: c.id })} ${c.text.replace(/\s+/g, ' ').slice(0, 280)}`) || []),
    ...(comments.length ? [] : ['- No comments.']),
    '',
    '_Generated read-only by ReadyCheck. Deterministic rules, no LLM, nothing was written back to Jira._',
  ];
  return { audit, decisions, markdown: lines.join('\n') };
}

export function buildStaleJql(projectKey, staleThresholdDays = 14) {
  const key = assertProjectKey(projectKey);
  const days = Number(staleThresholdDays);
  if (!Number.isInteger(days) || days < 1 || days > 365) throw new Error('staleThresholdDays must be an integer between 1 and 365');
  // issueLinkType also matches issues that BLOCK others; rankStaleBlockers()
  // post-filters to issues actually blocked by unfinished work, or stale.
  return `project = "${key}" AND statusCategory != Done AND (updated <= -${days}d OR issueLinkType = Blocks) ORDER BY updated ASC`;
}

export function rankStaleBlockers(issues, { now = new Date(), staleThresholdDays = 14 } = {}) {
  return issues
    .map((issue) => auditIssue(issue, { now }))
    .filter((a) => a.checks.blockers.unresolved.length > 0 || (a.staleDays ?? 0) >= staleThresholdDays)
    .sort((a, b) =>
      b.checks.blockers.unresolved.length - a.checks.blockers.unresolved.length
      || (b.staleDays ?? 0) - (a.staleDays ?? 0)
      || a.key.localeCompare(b.key));
}

export function formatAudit(a) {
  return [
    `${a.key} — ${a.summary}`,
    `Verdict: ${a.verdict} · Score: ${a.score}/100 · Status: ${a.status} · Stale: ${a.staleDays ?? '?'} day(s)`,
    `Assignee: ${a.assignee ?? 'unassigned'} · Estimate: ${a.checks.estimate.label ?? 'none'} · Acceptance: ${a.checks.acceptance.present ? a.checks.acceptance.marker : 'missing'}`,
    '',
    'Reasons:', ...a.reasons.map((r) => `- ${r}`),
    ...(a.deductions.length ? ['', 'Deductions:', ...a.deductions.map((d) => `- -${d.points}: ${d.reason}`)] : ['', 'No deductions.']),
    ...(a.checks.unansweredQuestions.length
      ? ['', 'Unanswered questions:', ...a.checks.unansweredQuestions.map((q) => `- "${q.question}" ${cite(q)}`)] : []),
    ...(a.evidenceLinks.length ? ['', 'Evidence links:', ...a.evidenceLinks.map((l) => `- ${l}`)] : []),
  ].join('\n');
}

export function formatStaleBlockers(projectKey, ranked, { staleThresholdDays = 14, scanned = ranked.length } = {}) {
  if (!ranked.length) return `${projectKey}: nothing blocked by unfinished work and nothing stale for ${staleThresholdDays}+ days (scanned ${scanned} candidate issue(s) from JQL).`;
  return [
    `${projectKey}: ${ranked.length} issue(s) blocked or stale for ${staleThresholdDays}+ days (scanned ${scanned} JQL candidate(s), worst first).`,
    '',
    ...ranked.map((a) => `- ${a.key} [${a.status}, ${a.score}/100, stale ${a.staleDays ?? '?'}d] ${a.summary}`
      + (a.checks.blockers.unresolved.length ? ` — blocked by ${a.checks.blockers.unresolved.map((b) => `${b.key} (${b.status})`).join(', ')}` : ' — stale, no unresolved blocker')),
  ].join('\n');
}
