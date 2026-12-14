import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const repoRoot = join(import.meta.dirname, '..');
const skip = spawnSync('git', ['--version']).status === 0 ? false : 'git is not on PATH';

const DIRTY = /uncommitted or untracked changes/;
const MISSING_PDF = /questionnaire\.pdf is missing/;
const NOT_PDF = /questionnaire\.pdf is not a PDF/;

// A committed throwaway repo holding the packager, the exporter, the real .gitignore and any extra files.
function throwawayRepo(extra: Record<string, string> = {}): string {
  const dir = mkdtempSync(join(tmpdir(), 'package-test-'));
  mkdirSync(join(dir, 'scripts'));
  for (const file of ['scripts/package.ts', 'scripts/export-transcript.ts', '.gitignore']) {
    copyFileSync(join(repoRoot, file), join(dir, file));
  }
  writeFileSync(join(dir, 'README.md'), '# Test\n');
  for (const [file, content] of Object.entries(extra)) writeFileSync(join(dir, file), content);
  const git = (...args: string[]) => {
    const result = spawnSync('git', ['-c', 'user.name=test', '-c', 'user.email=test@example.invalid', '-c', 'commit.gpgsign=false', ...args], { cwd: dir, encoding: 'utf8' });
    assert.equal(result.status, 0, result.stderr);
  };
  git('init', '-q');
  git('add', '-A');
  git('commit', '-q', '-m', 'init');
  return dir;
}

function packageIn(dir: string) {
  const sessions = mkdtempSync(join(tmpdir(), 'package-test-sessions-'));
  const result = spawnSync(process.execPath, [join(dir, 'scripts', 'package.ts')], {
    cwd: dir,
    encoding: 'utf8',
    env: { ...process.env, TRANSCRIPT_SESSION_DIR: sessions },
  });
  assert.equal(result.status, 1, result.stdout + result.stderr);
  assert.ok(!existsSync(join(dir, 'dist', 'submission.zip')), 'a refused run must not leave a ZIP');
  return result.stderr;
}

test('refuses when questionnaire.pdf is missing', { skip }, () => {
  const stderr = packageIn(throwawayRepo());
  assert.match(stderr, MISSING_PDF);
  assert.doesNotMatch(stderr, DIRTY);
});

test('refuses when questionnaire.pdf is not a PDF', { skip }, () => {
  const stderr = packageIn(throwawayRepo({ 'questionnaire.pdf': 'just text\n' }));
  assert.match(stderr, NOT_PDF);
  assert.doesNotMatch(stderr, DIRTY);
  assert.doesNotMatch(stderr, MISSING_PDF);
});

test('a stale committed TRANSCRIPT.txt does not count as a change, but an edited questionnaire does', { skip }, () => {
  const dir = throwawayRepo({ 'questionnaire.pdf': '%PDF-1.4\n', 'TRANSCRIPT.txt': 'old\n' });
  writeFileSync(join(dir, 'TRANSCRIPT.txt'), 'newer\n');
  assert.doesNotMatch(packageIn(dir), DIRTY);
  writeFileSync(join(dir, 'questionnaire.pdf'), '%PDF-1.4\n%edited\n');
  const stderr = packageIn(dir);
  assert.match(stderr, DIRTY);
  assert.match(stderr, /questionnaire\.pdf/);
  assert.doesNotMatch(stderr, /TRANSCRIPT\.txt/);
});

test('refuses when the tree has an untracked file', { skip }, () => {
  const dir = throwawayRepo({ 'questionnaire.pdf': '%PDF-1.4\n' });
  writeFileSync(join(dir, 'notes.txt'), 'draft\n');
  const stderr = packageIn(dir);
  assert.match(stderr, DIRTY);
  assert.match(stderr, /notes\.txt/);
  assert.doesNotMatch(stderr, NOT_PDF);
});

test('lists every problem in one run', { skip }, () => {
  const dir = throwawayRepo();
  writeFileSync(join(dir, 'README.md'), '# Edited\n');
  const stderr = packageIn(dir);
  assert.match(stderr, DIRTY);
  assert.match(stderr, MISSING_PDF);
  assert.match(stderr, /exporting the transcript failed: No Claude Code sessions/);
});
