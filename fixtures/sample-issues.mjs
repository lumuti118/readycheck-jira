// SAMPLE DATA — invented locally for the demo and tests. Not a real Jira site,
// not real people, and never presented as a deployed result.
export const SAMPLE_NOW = new Date('2026-12-18T00:00:00.000Z');

export const adf = (...paragraphs) => ({
  type: 'doc', version: 1,
  content: paragraphs.map((p) => ({
    type: 'paragraph',
    content: typeof p === 'string' ? [{ type: 'text', text: p }] : p,
  })),
});

const status = (name, key) => ({ name, statusCategory: { key } });
const person = (displayName, accountId) => ({ displayName, accountId });

export const readyIssue = {
  key: 'DEMO-101',
  fields: {
    summary: 'Add CSV export to the billing report',
    status: status('To Do', 'new'),
    assignee: person('Sample Dev', 'a1'),
    reporter: person('Sample PM', 'a2'),
    priority: { name: 'High' },
    updated: '2026-12-17T09:00:00.000Z',
    timeoriginalestimate: 14400,
    description: adf(
      'Finance retypes the billing report into a spreadsheet every Friday, which takes about an hour and has produced two wrong totals this quarter.',
      'Acceptance criteria: an Export CSV button downloads the filtered rows; totals match the on-screen totals; files over 10k rows are emailed instead.',
      [{ type: 'text', text: 'Design: ' }, { type: 'text', text: 'mock', marks: [{ type: 'link', attrs: { href: 'https://example.invalid/mock' } }] }],
    ),
    issuelinks: [],
    comment: { comments: [
      { id: '1001', author: person('Sample PM', 'a2'), created: '2026-12-16T10:00:00.000Z', body: adf('Should the CSV use semicolons for EU locales?') },
      { id: '1002', author: person('Sample Dev', 'a1'), created: '2026-12-16T11:00:00.000Z', body: adf('We decided to follow the account locale. Commas stay the default.') },
    ] },
  },
};

export const blockedIssue = {
  key: 'DEMO-102',
  fields: {
    summary: 'Migrate checkout to the new payments API',
    status: status('In Progress', 'indeterminate'),
    assignee: null,
    reporter: person('Sample PM', 'a2'),
    updated: '2026-11-02T09:00:00.000Z',
    description: adf('Swap the provider. See https://example.invalid/provider-docs.'),
    issuelinks: [
      { type: { name: 'Blocks', inward: 'is blocked by', outward: 'blocks' },
        inwardIssue: { key: 'DEMO-90', fields: { summary: 'Provider sandbox credentials', status: status('In Review', 'indeterminate') } } },
      { type: { name: 'Blocks', inward: 'is blocked by', outward: 'blocks' },
        inwardIssue: { key: 'DEMO-88', fields: { summary: 'Legal sign-off', status: status('Done', 'done') } } },
      { type: { name: 'Blocks', inward: 'is blocked by', outward: 'blocks' },
        outwardIssue: { key: 'DEMO-140', fields: { summary: 'Retire old webhook', status: status('To Do', 'new') } } },
    ],
    comment: { comments: [
      { id: '2001', author: person('Sample Dev', 'a1'), created: '2026-11-01T10:00:00.000Z', body: adf('We agreed the old webhook stays alive for 30 days.') },
      { id: '2002', author: person('Sample Dev', 'a1'), created: '2026-11-02T10:00:00.000Z', body: adf('Who owns the sandbox credentials? And do refunds need the new API too?') },
    ] },
  },
};

export const staleIssue = {
  key: 'DEMO-103',
  fields: {
    summary: 'Tidy the onboarding emails',
    status: status('To Do', 'new'),
    assignee: person('Sample Dev', 'a1'),
    updated: '2026-10-20T09:00:00.000Z',
    customfield_10016: 3,
    description: adf(
      'The three onboarding emails still name the old product and link to a help centre that was retired in September, so new users land on a 404.',
      'Done when every link resolves and the product name matches the current one.',
    ),
    issuelinks: [
      // Blocks somebody else — must NOT be reported as blocked itself.
      { type: { name: 'Blocks', inward: 'is blocked by', outward: 'blocks' },
        outwardIssue: { key: 'DEMO-150', fields: { summary: 'Launch mailer', status: status('To Do', 'new') } } },
    ],
    comment: { comments: [] },
  },
};

export const sampleIssues = [readyIssue, blockedIssue, staleIssue];
