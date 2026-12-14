# Plan: HackerU AI-course entrance task (calculator)

Source: the "המשימה" section of https://ai-course-premium-exam.vercel.app/ (read 2026-12-14).

## Status (2026-12-14)

- Done: U1 `d9b3dfe`, U2a `06370a6`, U2b `f29c9f4` + `d2690b0` (chained results keep full precision), U3 `e04a072` + `4198a8f` (home paths become `~`).
- Done: U4 README `7492d3b`, independent review (Sonnet) `e1dac5c` + `d226001`, U5 packager `4479e02`.
- Next (manual): save `questionnaire.pdf` in the repo root, run `npm run package`, email `dist/submission.zip`.
- Changed from the first draft: the web app replaced the CLI (U2), and the transcript replaces the home folder and username with `~`.

## What the task asks for

The "המשימה" section asks for four things:

- A calculator app that does addition, subtraction, multiplication, and division.
- A suitable set of tests. Tests are mandatory.
- All of the work done with AI tools. The candidate picks the tool and how to use it, and those choices are graded.
- The full AI workflow (every prompt and every model response, from start to finish) documented and submitted.

The rest of the page sets the submission and grading terms:

- Submit one ZIP of 5 MB or less, emailed to the address on the page.
- The ZIP holds the code, the tests, run instructions, a `README`, a single-file `Transcript`, and the candidate questionnaire saved as a PDF.
- Grading covers five things. The code works. The prompts are clear and iterate on feedback. The model's output is checked. The transcript is complete and reliable. The README is organized.
- The page says the AI process does not have to be perfect. What counts is how you work with it.

## What changes

The empty repo becomes a TypeScript calculator in two layers, with five deliverables:

1. A calculator core (`src/calculator.ts`) that evaluates an expression (`2 + 3 * (4 - 1) / 2`) and returns typed errors. It has no dependencies, and its tests run with `node --test` and need no `npm install`. Done in U1.
2. A web app (`web/`, Vite + React + shadcn/ui) that renders a keypad and display on top of the core. It has its own component tests.
3. A script that exports the Claude Code sessions to `TRANSCRIPT.txt`, with private data removed.
4. A README.
5. A script that builds the ZIP and proves it before you email it.

## Decisions (defaults, change any before starting)

- **Language: TypeScript on Node 22.18+.** Node 26.15 is installed here. It runs `.ts` files natively and has a built-in test runner, so the core's tests need no install step. The web app needs `npm install` inside `web/`. `node_modules` is never shipped, so the ZIP stays small.
- **Surface: a web app (decided 2026-12-14, replaces the CLI).** You scaffolded it with `npx shadcn@latest init --preset bIoLlT6 --template vite --pointer`, plus `--name web --no-monorepo`. The preset gives the Vega style, a pink theme, Inter and Lucide icons, on Base UI primitives. The UI imports the core through a `@calc` alias. A prototype on 2026-12-14 showed `tsc -b`, `vite build` and the dev server all load `../src/calculator.ts` with no other config.
- **Input: expressions with precedence and parentheses.** Once input has more than one operator, precedence is part of correctness. A two-operand calculator would meet the literal requirement but would read as junior.
- **Numbers: JS doubles, rounded for display to 12 significant digits.** `0.1 + 0.2` prints `0.3`. The README records this tradeoff. A decimal library would add a dependency for no grading benefit.
- **README language: English.** Hebrew is just as acceptable. This is your call.
- **This planning session is part of the transcript.** It already exists on disk as a Claude Code session.

## Units, landing order, and dependencies

There is no git remote, so each unit is one commit on `main`. Push to GitHub later if you want a link in the questionnaire.

```
U1 core (done) ──► U2a scaffold ──► U2b web UI ──┐
U3 transcript tool ──────────────────────────────┼──► U4 README ──► U5 package ──► M1-M3 manual
                                                 │
                       (U3 is independent of U1/U2)
```

| Unit | Depends on | Files it may touch |
|---|---|---|
| U1 core + tests (done, `d9b3dfe`) | none | `src/calculator.ts`, `test/calculator.test.ts`, `package.json` |
| U2a commit the untouched scaffold | U1 | `web/**` exactly as the shadcn CLI wrote it, plus the root `package.json` test glob |
| U2b web UI + tests | U2a | `web/src/**`, `web/vite.config.ts`, `web/tsconfig.app.json`, `web/package.json`, `web/vitest.config.ts` |
| U3 transcript exporter | none | `scripts/export-transcript.ts`, `test/export-transcript.test.ts`, `test/fixtures/session.jsonl` |
| U4 README | U2b, U3 | `README.md` |
| U5 packager | U4 | `scripts/package.ts`, `.gitignore` |

---

## U1: Calculator core

- [ ] Depends on: nothing.
- [ ] Files: `src/calculator.ts`, `test/calculator.test.ts`, `package.json` (`"type": "module"`, `"test": "node --test"`, `engines.node >=22.18`).
- [ ] Change: write a tokenizer, a recursive-descent parser, and an evaluator behind one public function. Write the data shape first and the logic after it:

  ```ts
  type Op = '+' | '-' | '*' | '/';
  type Expr =
    | { kind: 'num'; value: number }
    | { kind: 'neg'; operand: Expr }
    | { kind: 'bin'; op: Op; left: Expr; right: Expr };
  type CalcError =
    | { kind: 'parse'; message: string; at: number }   // column for the caret
    | { kind: 'divide-by-zero' };
  type Result = { ok: true; value: number } | { ok: false; error: CalcError };

  export function evaluate(input: string): Result;
  export function format(value: number): string;      // 12 significant digits, trims trailing zeros
  ```

  Errors are values, not exceptions. The UI and the tests branch on `error.kind`.
- [ ] Result you see: `evaluate('2+3*4')` returns `{ ok: true, value: 14 }`, and `evaluate('1/0')` returns `{ ok: false, error: { kind: 'divide-by-zero' } }`.
- [ ] Unit verification: run `node --test`. The tests are table-driven and cover:
  - each of the four operations, with integers, decimals, and negatives
  - precedence (`2+3*4 = 14`) and left associativity (`8-3-2 = 3`, `16/4/2 = 2`)
  - parentheses and unary minus (`-(2+3) = -5`, `2*-3 = -6`)
  - division by zero, including `5/(2-2)`
  - malformed input (`2+`, `(2`, `2)`, `abc`, an empty string), each with the right `at` column
  - display rounding (`0.1+0.2` prints `0.3`)
- [ ] Mutation check, which proves the tests catch real bugs: swap `-` and `+` in the evaluator and run the tests, and the subtraction cases must fail. Remove the zero guard, and the divide-by-zero case must fail. Quote both failure diffs in the transcript, then revert. This is the "check the model's output" step that the grading asks for.

## U2a: Commit the untouched scaffold

- [ ] Depends on: U1.
- [ ] Files: everything under `web/` exactly as `shadcn init` wrote it (its nested `.git` was deleted on 2026-12-14). `web/.gitignore` already keeps `node_modules` and `dist` out. Also change the root `package.json` test script from `node --test` to `node --test "test/**/*.test.ts"`. Otherwise the root runner would also find web test files and try to run them without Vitest.
- [ ] Change: none to the generated files. With the scaffold in its own commit, U2b's diff shows only the code written for this task.
- [ ] Verification: `git ls-files web | grep -c node_modules` prints `0`. `cd web && npm run build` exits 0. The root `npm test` still reports 51 passing tests.

## U2b: Web UI

- [ ] Depends on: U2a.
- [ ] Files: `web/src/**`, `web/vite.config.ts` and `web/tsconfig.app.json` (the `@calc` alias), `web/package.json` (Vitest scripts and dev dependencies), `web/vitest.config.ts`.
- [ ] Data shape first. The UI state is a reducer in `web/src/calculator-state.ts`, kept apart from React:

  ```ts
  type Key = '0'|'1'|'2'|'3'|'4'|'5'|'6'|'7'|'8'|'9'|'.'|'+'|'-'|'*'|'/'|'('|')';
  type Action =
    | { type: 'press'; key: Key }
    | { type: 'backspace' }
    | { type: 'clear' }
    | { type: 'equals' };
  type State =
    | { mode: 'editing'; input: string }
    | { mode: 'result'; input: string; value: number }
    | { mode: 'error'; input: string; error: CalcError };
  export function reduce(state: State, action: Action): State;
  ```

  `mode` replaces a set of booleans. After `=`, typing a digit starts a new expression, and typing an operator continues from the result. Any key in `error` mode goes back to `editing`. While editing, the display shows a live preview of the result whenever the input already evaluates.
- [ ] Components:
  - shadcn `Card` around the calculator.
  - A display with the expression and the result. Errors show the message and a caret under `error.at` for parse errors, styled with semantic tokens.
  - A keypad grid of `Button`s: digits, `.`, the four operators, parentheses, `C`, `⌫`, `=`. Operators and `=` use different variants from digits.
  - Physical keyboard input mapped to the same actions: digits, operators, `Enter`/`=`, `Backspace`, `Escape`.
  - Run `npx shadcn@latest docs card button` before using a component. Add components only with `npx shadcn@latest add`.
- [ ] Result you see: in the browser, clicking `2 + 3 × 4 =` shows `14`. Typing `1/0` and pressing Enter shows a division-by-zero message. Typing `(2` and pressing Enter shows a parse error with a caret under the end of the input.
- [ ] Unit verification:
  - `web/src/calculator-state.test.ts` tests the reducer with a table of actions and the expected state, including what happens after `=`, after an error, and with backspace.
  - `web/src/App.test.tsx` uses Vitest, React Testing Library and jsdom. It clicks keypad buttons by their accessible name, types on the keyboard with `user-event`, and asserts what the display shows.
  - `cd web && npm test` passes.
- [ ] Mutation check: make `=` stay in `editing` mode. The reducer test must fail with a diff on `mode`, and the App test must fail because no result is shown. Revert afterwards.
- [ ] Live verification: run `npm run dev`, open it in the T3 browser, and run the three scenarios from "Result you see" by mouse and by keyboard. The pass condition is the exact text in the display. Check light and dark mode, and a 375 px wide viewport.
- [ ] Your review: this unit changes how the app is used, so it waits for your look at the running UI before it is merged.

## U3: Transcript exporter

- [ ] Depends on: nothing. It can run in parallel with U1 and U2.
- [ ] Files: `scripts/export-transcript.ts`, `test/export-transcript.test.ts`, `test/fixtures/session.jsonl`.
- [ ] Why it is a script: the raw session file at `~/.claude/projects/-Users-itaysidis--t3-projects-hackeru-calculator/*.jsonl` is not fit to submit. On 2026-12-14 I measured this session's file and found:
  - 17 `system-reminder` blocks
  - 3 copies of your email address
  - 6 account or organization UUID lines
  - billing and request metadata records

  Copying it by hand would leak these or lose turns.
- [ ] Change: read every `*.jsonl` file in the project's session folder, plus each session's `subagents/*.jsonl`. Order the records by timestamp and write `TRANSCRIPT.txt`. Keep only three kinds of content:
  - the text you typed
  - the model's visible text
  - one line per tool call, `[tool] Bash: <description>`, with the tool result shortened to its first ~20 lines
  
  Drop everything else: `<system-reminder>` blocks, thinking blocks, and metadata records. As a last pass, redact anything that matches an email address or a UUID, and replace the home folder, its session-folder form and the username with `~`.
- [ ] Result you see: `node scripts/export-transcript.ts > TRANSCRIPT.txt` writes a readable log, in order, with one `## Session <n> — <date>` header per session.
- [ ] Unit verification: run the exporter on a synthetic fixture that contains a reminder, an email, a UUID, a thinking block, and a tool call. Assert that the output keeps the prompt and the answer, and has no `system-reminder`, no `@`-address, and no UUID.
- [ ] Live verification: run it on the real session folder. `grep -cE '[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[a-z]+|system-reminder|[0-9a-f]{8}-[0-9a-f]{4}-' TRANSCRIPT.txt` must print `0`. The first user turn in the output must be this planning request.

## U4: README

- [ ] Depends on: U2b and U3.
- [ ] Files: `README.md`. Replace the T3 Code stub. Delete `web/README.md`, the scaffold's own README, so there is one source of documentation.
- [ ] Contents:
  - what was built, with a screenshot of the UI
  - requirements (Node 22.18+ and npm)
  - how to run it (`cd web && npm install && npm run dev`)
  - how to test it (`npm test` at the root for the core, `cd web && npm test` for the UI)
  - design decisions (a pure core plus a thin UI, expression input, typed errors, the reducer's modes, display rounding)
  - known limits (no exponent, no memory, float precision, overflow returns `Infinity` instead of an error)
  - **How AI was used:** the tool (Claude Code with the pstack/poteto-mode workflow), how the work was split into units, where you overrode or corrected the model, how output was checked (the mutation checks, the live browser runs, an independent review), and a pointer to `TRANSCRIPT.txt`
- [ ] Verification: in a fresh `git clone` of the repo into a temporary folder, run each command in the README exactly as written. Each must behave as documented.

## U5: Packager

- [ ] Depends on: U4. Run it last, after the final transcript export.
- [ ] Files: `scripts/package.ts`, `.gitignore` (add `dist/`).
- [ ] Change: build `dist/submission.zip` from `git ls-files` plus `TRANSCRIPT.txt` and `questionnaire.pdf`. Refuse to build if any of the following is true:
  - `README.md`, `TRANSCRIPT.txt`, or `questionnaire.pdf` is missing
  - the working tree is dirty
  - the ZIP is over 5 MB
- [ ] Result you see: the script prints the file list and the size, for example `submission.zip 48 KB, 11 files`.
- [ ] Verification: the script unzips the archive into a temporary folder, then runs the root `npm test` and, in `web/`, `npm ci && npm test && npm run build`. That proves the ZIP is self-contained apart from npm packages. `node_modules` and `dist` must not be in the ZIP, and it must stay under 5 MB. Also test the refusal: delete the PDF, run the script, and confirm it refuses.

## Independent review (gate before U5)

- [ ] Run a review by a different model from the one that wrote the code (`/thermos` or `/code-review`) on the full diff. Fix the findings you accept. Record which findings you rejected and why. This review goes into the transcript as evidence that the model's output was checked.

## Manual steps (yours, not the model's)

- [ ] **M1.** Fill in the questionnaire on the page and save it as `questionnaire.pdf` in the repo root.
- [ ] **M2.** Do the final transcript export after the last AI session, so the transcript includes the packaging turn, then run U5.
- [ ] **M3.** Email `dist/submission.zip` to the address on the page. This step cannot be undone, so the model will not do it.

## What stays unproven until execution

- Whether the grader's machine has Node 22.18 or later. The README states the requirement, and `engines` enforces it under npm.
- Whether `npm ci` in `web/` works on the grader's machine. It needs network access. U5 runs it from a clean unzip to prove the lockfile is complete.
- Whether T3 Code writes every turn to the same session folder. U3's live check (the first user turn is this request) settles it.
- Whether subagent turns belong in the transcript. The default includes them, because the page asks for the full process.
