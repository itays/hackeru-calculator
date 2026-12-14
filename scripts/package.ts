// Usage: npm run package   (from the repository root, after the last AI session)
// Builds dist/submission.zip from the committed tree plus TRANSCRIPT.txt and
// questionnaire.pdf, then unzips it and runs every test and the build from the copy.
// TRANSCRIPT_SESSION_DIR overrides the Claude Code session folder the exporter reads.
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { basename, join } from 'node:path';

const MAX_BYTES = 5 * 1024 * 1024;
const REQUIRED = ['README.md', 'TRANSCRIPT.txt', 'questionnaire.pdf', 'src/calculator.ts', 'web/package-lock.json'];
const LEAKS: [string, RegExp][] = [
  ['an email address', /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/],
  ['a UUID', /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i],
  ['"system-reminder"', /system-reminder/],
  [`the username "${basename(homedir())}"`, new RegExp(basename(homedir()).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i')],
];

const root = process.cwd();
const zipPath = join(root, 'dist', 'submission.zip');
const pdfPath = join(root, 'questionnaire.pdf');
const transcriptPath = join(root, 'TRANSCRIPT.txt');
const work = mkdtempSync(join(tmpdir(), 'submission-'));
process.on('exit', () => rmSync(work, { recursive: true, force: true }));
rmSync(zipPath, { force: true }); // a refused run must not leave an old ZIP behind to email

function run(cmd: string, args: string[], cwd: string) {
  const result = spawnSync(cmd, args, { cwd, encoding: 'utf8', maxBuffer: 1 << 28 });
  return { ok: result.status === 0, stdout: result.stdout ?? '', output: `${result.stdout ?? ''}${result.stderr ?? ''}${result.error?.message ?? ''}`.trim() };
}

function refuse(problems: string[]) {
  if (problems.length === 0) return;
  rmSync(zipPath, { force: true });
  console.error('Refusing to build dist/submission.zip:');
  for (const problem of problems) console.error(`  - ${problem.replaceAll('\n', '\n      ')}`);
  process.exit(1);
}

const failed = (checks: [boolean, string][]) => checks.filter(([bad]) => bad).map(([, problem]) => problem);

// 1. The tree, the questionnaire, and a fresh transcript.
const status = run('git', ['status', '--porcelain'], root);
// The packager rewrites TRANSCRIPT.txt itself, so a stale committed copy does not count as a change.
const changes = status.stdout.split('\n').filter((line) => line !== '' && line.slice(3) !== 'TRANSCRIPT.txt');
const pdfHead = existsSync(pdfPath) ? readFileSync(pdfPath).subarray(0, 4).toString('latin1') : undefined;
const sessionDir = process.env.TRANSCRIPT_SESSION_DIR;
const exported = run(process.execPath, [join(import.meta.dirname, 'export-transcript.ts'), ...(sessionDir ? [sessionDir] : [])], root);
if (exported.ok) writeFileSync(transcriptPath, exported.stdout);
refuse(failed([
  [!status.ok, `git status failed (is this the repository root?): ${status.output}`],
  [status.ok && changes.length > 0, `the working tree has uncommitted or untracked changes; commit them first:\n${changes.join('\n')}`],
  [pdfHead === undefined, 'questionnaire.pdf is missing from the repository root'],
  [pdfHead !== undefined && pdfHead !== '%PDF', 'questionnaire.pdf is not a PDF (it does not start with %PDF)'],
  [!exported.ok, `exporting the transcript failed: ${exported.output}`],
  ...LEAKS.map(([what, pattern]): [boolean, string] => [exported.ok && pattern.test(exported.stdout), `TRANSCRIPT.txt contains ${what}`]),
]));

// 2. Stage the committed tree, put the fresh transcript and the questionnaire
// over it (after extracting, so a committed copy cannot replace them), then zip it.
const stage = join(work, 'stage');
const tar = join(work, 'head.tar');
mkdirSync(stage);
mkdirSync(join(root, 'dist'), { recursive: true });
const step = (label: string, cmd: string, args: string[], cwd: string) => {
  const result = run(cmd, args, cwd);
  refuse(failed([[!result.ok, `${label} failed: ${result.output}`]]));
};
step('git archive', 'git', ['archive', '--format=tar', '-o', tar, 'HEAD'], root);
step('tar', 'tar', ['-xf', tar, '-C', stage], root);
copyFileSync(transcriptPath, join(stage, 'TRANSCRIPT.txt'));
copyFileSync(pdfPath, join(stage, 'questionnaire.pdf'));
step('zip', 'zip', ['-r', '-X', '-q', zipPath, '.'], stage);

// 3. The size limit, the contents, and the tests and build from a clean unzip.
const bytes = statSync(zipPath).size;
const size = bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(2)} MB` : `${Math.round(bytes / 1024)} KB`;
refuse(failed([[bytes > MAX_BYTES, `the ZIP is ${size} (${bytes} bytes), over the 5 MB limit`]]));

const unzipped = join(work, 'unzipped');
const unzip = run('unzip', ['-q', zipPath, '-d', unzipped], root);
const entries = run('unzip', ['-Z1', zipPath], root).stdout.split('\n').filter(Boolean);
const files = entries.filter((entry) => !entry.endsWith('/'));
refuse(failed([
  [!unzip.ok, `unzip failed: ${unzip.output}`],
  ...REQUIRED.map((file): [boolean, string] => [!existsSync(join(unzipped, file)), `${file} is missing from the ZIP`]),
  ...entries.map((entry): [boolean, string] => [/(^|\/)(node_modules|dist)\//.test(entry), `the ZIP contains ${entry}`]),
]));

const web = join(unzipped, 'web');
for (const [label, args, cwd] of [
  ['npm test', ['test'], unzipped],
  ['web: npm ci', ['ci'], web],
  ['web: npm test', ['test'], web],
  ['web: npm run build', ['run', 'build'], web],
] as const) {
  const step = run('npm', [...args], cwd);
  console.log(`  ${step.ok ? 'ok  ' : 'FAIL'} ${label}`);
  if (!step.ok) console.error(step.output.split('\n').slice(-40).join('\n'));
  refuse(failed([[!step.ok, `self-check step "${label}" failed in the unzipped copy`]]));
}

console.log(`dist/submission.zip  ${size}, ${files.length} files, self-check passed`);
