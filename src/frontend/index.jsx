import React, { useCallback, useEffect, useState } from 'react';
import ForgeReconciler, {
  Button, CodeBlock, Heading, Inline, Link, Lozenge, SectionMessage, Spinner, Stack, Strong, Text,
} from '@forge/react';
import { invoke } from '@forge/bridge';

const App = () => {
  const [audit, setAudit] = useState(null);
  const [packet, setPacket] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setError(null);
    try {
      setAudit(await invoke('getReadiness'));
    } catch (e) {
      setError(e.message || String(e));
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const showPacket = async () => {
    setBusy(true);
    setError(null);
    try {
      const result = await invoke('getHandover');
      setPacket(result.markdown);
    } catch (e) {
      setError(e.message || String(e));
    } finally {
      setBusy(false);
    }
  };

  if (error && !audit) {
    return (
      <SectionMessage appearance="error" title="ReadyCheck could not read this issue">
        <Text>{error}</Text>
      </SectionMessage>
    );
  }
  if (!audit) return <Spinner label="Checking whether this issue can actually be started" />;

  const ready = audit.verdict === 'READY';
  const check = (label, ok, detail) => (
    <Inline key={label} space="space.100" alignBlock="center">
      <Lozenge appearance={ok ? 'success' : 'removed'}>{ok ? 'OK' : 'MISSING'}</Lozenge>
      <Text><Strong>{label}</Strong>{detail ? ` — ${detail}` : ''}</Text>
    </Inline>
  );

  return (
    <Stack space="space.200">
      <Inline space="space.100" alignBlock="center">
        <Heading size="medium">{audit.score}/100</Heading>
        <Lozenge appearance={ready ? 'success' : 'removed'}>{audit.verdict}</Lozenge>
        <Text>{audit.status} · untouched {audit.staleDays ?? '?'} day(s)</Text>
      </Inline>

      <SectionMessage appearance={ready ? 'confirmation' : 'warning'} title={ready ? 'Safe to start' : 'Do not start yet'}>
        {audit.reasons.map((reason) => <Text key={reason}>{reason}</Text>)}
      </SectionMessage>

      <Stack space="space.100">
        {check('Description', audit.checks.description.present && audit.checks.description.chars >= 80, `${audit.checks.description.chars} characters`)}
        {check('Acceptance criteria', audit.checks.acceptance.present, audit.checks.acceptance.marker || 'no explicit marker')}
        {check('Assignee', audit.checks.assignee.present, audit.assignee || 'nobody')}
        {check('Estimate', audit.checks.estimate.present, audit.checks.estimate.label || 'none found')}
        {check('Blockers', audit.checks.blockers.unresolved.length === 0,
          audit.checks.blockers.unresolved.length
            ? audit.checks.blockers.unresolved.map((b) => `${b.key} (${b.status})`).join(', ')
            : 'none unresolved')}
        {check('Open questions', audit.checks.unansweredQuestions.length === 0,
          audit.checks.unansweredQuestions.length ? `${audit.checks.unansweredQuestions.length} unanswered` : 'none')}
      </Stack>

      {audit.deductions.length > 0 && (
        <Stack space="space.050">
          <Heading size="small">Every deduction</Heading>
          {audit.deductions.map((d) => <Text key={d.reason}>-{d.points} · {d.reason}</Text>)}
        </Stack>
      )}

      {audit.checks.unansweredQuestions.map((q) => (
        <Text key={`${q.commentId}-${q.question}`}>
          “{q.question}” — {q.author}, {String(q.created || '').slice(0, 10)}
        </Text>
      ))}

      {audit.evidenceLinks.length > 0 && (
        <Stack space="space.050">
          <Heading size="small">Evidence links</Heading>
          {audit.evidenceLinks.map((url) => <Link key={url} href={url}>{url}</Link>)}
        </Stack>
      )}

      <Inline space="space.100">
        <Button appearance="primary" onClick={showPacket} isDisabled={busy}>
          {busy ? 'Building packet…' : 'Handover packet'}
        </Button>
        <Button onClick={load}>Re-check</Button>
      </Inline>

      {error && <SectionMessage appearance="error"><Text>{error}</Text></SectionMessage>}
      {packet && <CodeBlock text={packet} language="markdown" shouldWrapLongLines />}
      <Text>Read-only. Deterministic rules, no LLM, nothing stored, nothing written back.</Text>
    </Stack>
  );
};

ForgeReconciler.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
