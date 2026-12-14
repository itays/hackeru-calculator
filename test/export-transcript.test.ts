import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { basename, join } from 'node:path';

const script = join(import.meta.dirname, '..', 'scripts', 'export-transcript.ts');
const fixtures = join(import.meta.dirname, 'fixtures');

function exportTranscript(dir: string) {
  return spawnSync(process.execPath, [script, dir], { encoding: 'utf8' });
}

function fixtureSessionDir(): string {
  const dir = mkdtempSync(join(tmpdir(), 'transcript-'));
  const subagents = join(dir, 'fixture-session', 'subagents');
  mkdirSync(subagents, { recursive: true });
  copyFileSync(join(fixtures, 'session.jsonl'), join(dir, 'fixture-session.jsonl'));
  copyFileSync(join(fixtures, 'subagent.jsonl'), join(subagents, 'agent-a1.jsonl'));
  writeFileSync(
    join(subagents, 'agent-a1.meta.json'),
    JSON.stringify({ description: 'Check the math', toolUseId: 'toolu_agent' }),
  );
  return dir;
}

const run = exportTranscript(fixtureSessionDir());
const out = run.stdout;

const before = (first: string, second: string) => {
  assert.ok(out.includes(first), `missing: ${first}`);
  assert.ok(out.includes(second), `missing: ${second}`);
  assert.ok(out.indexOf(first) < out.indexOf(second), `${first} should come before ${second}`);
};

test('exits 0 and writes one session header', () => {
  assert.equal(run.status, 0, run.stderr);
  assert.match(out, /^## Session 1 — 2026-01-05 10:00 UTC$/m);
});

test('keeps the typed prompt and the answer, in order', () => {
  before('USER:\nWhat is 2 + 2?', 'ASSISTANT:\nThe answer is 4.');
  before('The answer is 4.', 'USER:\nthanks');
  before('USER:\nthanks', 'ASSISTANT:\nYou are welcome.');
});

test('renders a slash command as the command and its args, and the skill body as one line', () => {
  before('USER:\n/demo-skill plan the calculator', '[skill loaded: demo-skill]');
  assert.ok(!out.includes('SKILL BODY SHOULD NOT APPEAR'));
});

test('renders one line per tool call and truncates long results', () => {
  assert.ok(out.includes('[tool] Bash: Print thirty lines'));
  assert.match(out, /\| line 20$/m);
  assert.doesNotMatch(out, /\| line 21$/m);
  assert.ok(out.includes('… (10 more lines)'));
  assert.ok(out.includes('[image]'));
});

test('drops thinking and system reminders', () => {
  assert.ok(!out.includes('THINKING TEXT'));
  assert.ok(!out.includes('REMINDER SHOULD NOT APPEAR'));
  assert.ok(!out.includes('REMINDER TEXT'));
  assert.ok(!out.includes('system-reminder'));
});

test('redacts emails and UUIDs, including session-owner ids', () => {
  assert.doesNotMatch(out, /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/);
  assert.doesNotMatch(out, /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i);
  assert.ok(out.includes('Mail [email] about run [id].'));
});

test('places the subagent transcript after the turn that launched it', () => {
  before('[tool] Agent: Check the math', '### Subagent: Check the math');
  before('### Subagent: Check the math', 'PROMPT FROM MAIN AGENT:\nVerify 2 + 2');
  before('SUBAGENT:\nVerified: 2 + 2 = 4', '### End of subagent: Check the math');
  before('### End of subagent: Check the math', 'USER:\nthanks');
});

test('renders the subagent completion notification with its result', () => {
  before('[subagent finished: Agent "Check the math" finished]', '  | Math checked: 2 + 2 = 4');
  assert.ok(!out.includes('harness note'));
});

test('replaces the home folder, its session-folder form and the username with ~', () => {
  const home = homedir();
  const dir = mkdtempSync(join(tmpdir(), 'transcript-home-'));
  const prompt = `Open ${home}/repo/a.ts and ${home.replace(/[/.]/g, '-')}--repo, user ${basename(home)}`;
  const record = { type: 'user', timestamp: '2026-01-05T10:00:00.000Z', message: { role: 'user', content: prompt } };
  writeFileSync(join(dir, 'home.jsonl'), JSON.stringify(record) + '\n');
  const result = exportTranscript(dir);
  assert.equal(result.status, 0, result.stderr);
  assert.ok(result.stdout.includes('Open ~/repo/a.ts and ~--repo, user ~'), result.stdout);
  assert.ok(!result.stdout.includes(basename(home)));
});

test('exits non-zero with a message when the directory has no sessions', () => {
  const missing = exportTranscript(join(tmpdir(), 'no-such-session-dir'));
  assert.notEqual(missing.status, 0);
  assert.match(missing.stderr, /No Claude Code sessions/);
});
