#!/usr/bin/env node
// Offline manifest sanity check. It does NOT replace `forge lint` /
// `forge deploy`, which need an Atlassian account this repo does not have yet.
import { existsSync, readFileSync } from 'node:fs';

const m = readFileSync(new URL('../manifest.yml', import.meta.url), 'utf8');
const fail = [];
const need = (cond, msg) => { if (!cond) fail.push(msg); };

need(!/\t/.test(m), 'tabs in YAML');
need((m.match(/actionVerb: GET/g) ?? []).length === 3, 'expected exactly 3 GET actions');
need(!/write:|delete:|manage:/.test(m), 'non-read scope present');
need(m.includes('- read:jira-work'), 'read:jira-work missing');
need(m.includes('render: native'), 'UI Kit render: native missing');
need(m.includes('path: src/frontend/index.jsx'), 'frontend resource path missing');
need(existsSync(new URL('../src/frontend/index.jsx', import.meta.url)), 'frontend file missing');

const tools = [...m.matchAll(/^ {8}- ([a-z-]+)$/gm)].map((x) => x[1]);
const fn = { 'audit-issue-readiness': 'audit-readiness-fn', 'handover-packet': 'handover-packet-fn', 'find-stale-blockers': 'find-stale-blockers-fn' };
for (const [t, f] of Object.entries(fn)) {
  need(tools.includes(t), `tool ${t} not listed under rovo:mcp`);
  need(m.includes(`key: ${t}\n`), `action ${t} not defined`);
  need(m.includes(`function: ${f}`), `action ${t} has no function`);
  need(m.includes(`key: ${f}`), `function ${f} not defined`);
  need(f.length <= 23, `function key ${f} over 23 chars (forge lint)`);
}
// Forge action descriptions must be <=255 chars (lint MANIFEST_INVALID_RULE).
for (const [, block] of m.matchAll(/      description: >\n((?:        .*\n)+)/g)) {
  need(block.split('\n').map(s => s.trim()).filter(Boolean).join(' ').length <= 255, 'action description over 255 chars');
}
const index = readFileSync(new URL('../src/index.js', import.meta.url), 'utf8');
for (const h of [...m.matchAll(/handler: index\.(\w+)/g)].map((x) => x[1])) {
  need(index.includes(h), `handler index.${h} not exported from src/index.js`);
}
need(m.match(/name: (ReadyCheck MCP)/)?.[1].length <= 30, 'rovo:mcp name over 30 chars');
need(m.match(/tag: (\S+)/)?.[1].length <= 8, 'app.rovo.tag over 8 chars');
need(m.match(/description: (Audit Jira[^\n]+)/)?.[1].length <= 100, 'app.rovo.description over 100 chars');

if (fail.length) { console.error('MANIFEST CHECK FAILED:\n- ' + fail.join('\n- ')); process.exit(1); }
console.log('Manifest offline check passed (structure, limits, handlers, read-only scope).');
console.log('Still unverified until the app is registered: forge lint, forge deploy, Rovo tool discovery.');
