// Usage: node scripts/export-transcript.ts [sessionDir] > TRANSCRIPT.txt
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, join } from 'node:path';

type Entry =
  | { kind: 'prompt'; text: string }
  | { kind: 'skill'; name: string }
  | { kind: 'text'; text: string }
  | { kind: 'tool'; id: string; name: string; summary: string }
  | { kind: 'result'; text: string; isError: boolean }
  | { kind: 'finished'; summary: string; result: string }
  | { kind: 'subagent'; description: string; entries: Entry[] };

type Block = {
  type: string;
  text?: string;
  id?: string;
  name?: string;
  input?: Record<string, unknown>;
  content?: string | Block[];
  is_error?: boolean;
};

type RawRecord = {
  type: string;
  timestamp?: string;
  isMeta?: boolean;
  isCompactSummary?: boolean;
  message?: { content: string | Block[] };
  attachment?: { type: string; prompt?: string };
};

type Labels = { user: string; assistant: string };

const MAIN: Labels = { user: 'USER:', assistant: 'ASSISTANT:' };
const SUBAGENT: Labels = { user: 'PROMPT FROM MAIN AGENT:', assistant: 'SUBAGENT:' };
const RESULT_LINES = 20;
const NOTIFICATION_LINES = 40;

const PREAMBLE = [
  '# Claude Code transcript',
  '',
  'Exported from the raw Claude Code session logs by scripts/export-transcript.ts.',
  'Kept: typed prompts, visible model text, one line per tool call, tool output (first 20 lines), subagent transcripts.',
  'Omitted: model thinking, harness-injected context (skill bodies, reminders, metadata). Emails and ids are redacted.',
];

const stripReminders = (text: string) =>
  text.replace(/<system-reminder>[\s\S]*?<\/system-reminder>|^<system-reminder>[\s\S]*/gm, '').trim();

const tag = (text: string, name: string) =>
  text.match(new RegExp(`<${name}>([\\s\\S]*)</${name}>`))?.[1].trim();

function readRecords(file: string): RawRecord[] {
  const records: RawRecord[] = [];
  for (const line of readFileSync(file, 'utf8').split('\n')) {
    try {
      records.push(JSON.parse(line));
    } catch {
      // Blank lines, and a half-written last line while a session is still live.
    }
  }
  return records
    .filter((r) => typeof r?.timestamp === 'string')
    .sort((a, b) => a.timestamp!.localeCompare(b.timestamp!));
}

function fromUserText(raw: string): Entry[] {
  if (raw.startsWith('<task-notification>')) {
    return [{ kind: 'finished', summary: tag(raw, 'summary') ?? '', result: stripReminders(tag(raw, 'result') ?? '') }];
  }
  const command = tag(raw, 'command-name');
  const text = command ? `${command} ${tag(raw, 'command-args') ?? ''}`.trim() : stripReminders(raw);
  return text ? [{ kind: 'prompt', text }] : [];
}

function summarize(input: Record<string, unknown>): string {
  for (const value of [input.description, input.file_path]) {
    if (typeof value === 'string') return value;
  }
  const json = redact(JSON.stringify(input));
  return json.length > 100 ? `${json.slice(0, 100)}…` : json;
}

function resultText(content: Block['content']): string {
  if (typeof content === 'string') return stripReminders(content);
  return (content ?? [])
    .map((b) => (b.type === 'text' ? stripReminders(b.text ?? '') : b.type === 'image' ? '[image]' : ''))
    .filter(Boolean)
    .join('\n');
}

function fromBlock(block: Block, role: string): Entry[] {
  switch (block.type) {
    case 'text': {
      if (role === 'user') return fromUserText(block.text ?? '');
      const text = stripReminders(block.text ?? '');
      return text ? [{ kind: 'text', text }] : [];
    }
    case 'image':
      return [role === 'user' ? { kind: 'prompt', text: '[image]' } : { kind: 'text', text: '[image]' }];
    case 'tool_use':
      return [{ kind: 'tool', id: block.id ?? '', name: block.name ?? '', summary: summarize(block.input ?? {}) }];
    case 'tool_result':
      return [{ kind: 'result', text: resultText(block.content), isError: block.is_error === true }];
    default:
      return []; // thinking, redacted_thinking, tool_reference
  }
}

function fromRecord(record: RawRecord): Entry[] {
  if (record.type === 'attachment') {
    const { attachment } = record;
    return attachment?.type === 'queued_command' && attachment.prompt ? fromUserText(attachment.prompt) : [];
  }
  if ((record.type !== 'user' && record.type !== 'assistant') || !record.message || record.isCompactSummary) return [];
  const { content } = record.message;
  if (record.isMeta) {
    const text = typeof content === 'string' ? content : content.map((b) => b.text ?? '').join('\n');
    const skillDir = text.match(/^Base directory for this skill: (.+)$/m)?.[1];
    return skillDir ? [{ kind: 'skill', name: basename(skillDir.trim()) }] : [];
  }
  if (typeof content === 'string') return fromUserText(content);
  return content.flatMap((block) => fromBlock(block, record.type));
}

// Each subagent goes at the end of the main-session turn that launched it,
// matched by the launching tool_use id in its meta.json. Unmatched ones go last.
function withSubagents(entries: Entry[], subagentDir: string): Entry[] {
  if (!existsSync(subagentDir)) return entries;
  const subagents = readdirSync(subagentDir)
    .filter((f) => f.endsWith('.jsonl'))
    .map((file) => {
      const records = readRecords(join(subagentDir, file));
      const metaFile = join(subagentDir, file.replace(/\.jsonl$/, '.meta.json'));
      const meta = readMeta(metaFile);
      const entry: Entry = { kind: 'subagent', description: meta.description ?? file, entries: records.flatMap(fromRecord) };
      return { start: records[0]?.timestamp ?? '', toolUseId: meta.toolUseId, entry };
    })
    .sort((a, b) => a.start.localeCompare(b.start));
  const out = [...entries];
  for (const { toolUseId, entry } of subagents) {
    const launch = out.findIndex((e) => e.kind === 'tool' && e.id === toolUseId);
    const nextPrompt = launch < 0 ? -1 : out.findIndex((e, i) => i > launch && e.kind === 'prompt');
    out.splice(nextPrompt < 0 ? out.length : nextPrompt, 0, entry);
  }
  return out;
}

function readMeta(file: string): { description?: string; toolUseId?: string } {
  try {
    return JSON.parse(readFileSync(file, 'utf8')) ?? {};
  } catch {
    return {};
  }
}

function clip(text: string, max: number): string[] {
  if (!text) return [];
  const lines = text.split('\n');
  const kept = lines.slice(0, max).map((line) => `  | ${line}`);
  return lines.length > max ? [...kept, `  | … (${lines.length - max} more lines)`] : kept;
}

function render(entries: Entry[], labels: Labels): string[] {
  const out: string[] = [];
  let speaker = '';
  const say = (who: string) => {
    if (speaker !== who) out.push('', who);
    else if (out.at(-1) !== '') out.push('');
    speaker = who;
  };
  for (const e of entries) {
    switch (e.kind) {
      case 'prompt':
        say(labels.user);
        out.push(e.text);
        break;
      case 'skill':
        speaker = '';
        out.push(`[skill loaded: ${e.name}]`);
        break;
      case 'text':
        say(labels.assistant);
        out.push(e.text);
        break;
      case 'tool':
        if (speaker !== labels.assistant) say(labels.assistant);
        out.push(`[tool] ${e.name}: ${e.summary}`);
        break;
      case 'result':
        out.push(...clip(e.isError ? `ERROR: ${e.text}` : e.text, RESULT_LINES));
        break;
      case 'finished':
        speaker = '';
        out.push('', e.result ? `[subagent finished: ${e.summary}]` : `[background task finished: ${e.summary}]`);
        out.push(...clip(e.result, NOTIFICATION_LINES));
        break;
      case 'subagent':
        speaker = '';
        out.push('', `### Subagent: ${e.description}`, ...render(e.entries, SUBAGENT), '', `### End of subagent: ${e.description}`);
        break;
    }
  }
  return out;
}

const home = homedir();
const user = basename(home);
const literal = (text: string) => new RegExp(text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi');
const sessionFolderName = (path: string) => path.replace(/[^A-Za-z0-9]/g, '-');

const REDACTIONS: [RegExp, string][] = [
  [literal(home), '~'],
  [literal(sessionFolderName(home)), '~'],
  ...(user.length >= 3 ? [[literal(user), '~'] as [RegExp, string]] : []),
  [/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, '[email]'],
  [/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, '[id]'],
  [/\b(?:gh[pousr]_[A-Za-z0-9]{20,}|github_pat_\w{20,}|sk-[A-Za-z0-9_-]{20,}|xox[abprs]-[A-Za-z0-9-]{10,}|AKIA[0-9A-Z]{16})/g, '[secret]'],
  [/system-reminder/g, 'system reminder'],
];

function redact(text: string): string {
  return REDACTIONS.reduce((out, [pattern, replacement]) => out.replace(pattern, replacement), text);
}

const sessionDir =
  process.argv[2] ?? join(home, '.claude', 'projects', sessionFolderName(process.cwd()));
const sessionFiles = existsSync(sessionDir) ? readdirSync(sessionDir).filter((f) => f.endsWith('.jsonl')) : [];
if (sessionFiles.length === 0) {
  console.error(`No Claude Code sessions (*.jsonl) found in ${sessionDir}`);
  process.exit(1);
}

const sessions = sessionFiles
  .map((file) => {
    const records = readRecords(join(sessionDir, file));
    const subagentDir = join(sessionDir, basename(file, '.jsonl'), 'subagents');
    return { start: records[0]?.timestamp ?? '', entries: withSubagents(records.flatMap(fromRecord), subagentDir) };
  })
  .filter((s) => s.entries.length > 0)
  .sort((a, b) => a.start.localeCompare(b.start));

const lines = [...PREAMBLE];
sessions.forEach((session, i) => {
  lines.push('', `## Session ${i + 1} — ${session.start.slice(0, 16).replace('T', ' ')} UTC`, ...render(session.entries, MAIN));
});
process.stdout.write(redact(lines.join('\n')) + '\n');
