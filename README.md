# Calculator

A web calculator that adds, subtracts, multiplies, and divides. You type a whole expression such as `12*(3+4)/2`, and the calculator applies operator precedence and parentheses. Errors such as division by zero or a missing `)` show a message instead of a wrong number.

I built this project for the HackerU AI course entrance test. All of the code, tests, and documentation were written with AI tools. [How AI was used](#how-ai-was-used) describes the process, and `TRANSCRIPT.txt` in the submission has every prompt and response.

![The calculator showing 12×(3+4)÷2 = 42](docs/screenshot.png)

## Requirements

- Node.js 22.18 or later, on release line 22, 24, or 26. Node runs the TypeScript core and its tests directly, with no build step.
- npm, for the web app only.

## Run the app

1. Install the web app's packages.

   ```sh
   cd web
   npm install
   ```

2. Start the development server.

   ```sh
   npm run dev
   ```

3. Open the URL that Vite prints, usually `http://localhost:5173`.

Click the keys, or type on the keyboard. `Enter` or `=` evaluates, `Backspace` deletes one character, and `Escape` clears. Press `d` to switch between light and dark mode.

## Run the tests

The core tests need no install. Run them from the repository root.

```sh
npm test
```

The web tests use Vitest. Run them from `web/` after `npm install`.

```sh
cd web
npm test
```

To check types and produce a production build, run `npm run build` in `web/`.

## Project layout

| Path | What it is |
|---|---|
| `src/calculator.ts` | The calculator core. A tokenizer, a recursive-descent parser, and an evaluator. No dependencies. |
| `test/calculator.test.ts` | Table-driven tests for the core, run with `node --test`. |
| `web/src/calculator-state.ts` | The UI state as a pure reducer. React only dispatches actions and renders the state. |
| `web/src/App.tsx` | The keypad and display, built with shadcn/ui components. |
| `web/src/*.test.ts*` | Reducer tests and component tests with React Testing Library. |
| `scripts/export-transcript.ts` | Turns the Claude Code session logs into `TRANSCRIPT.txt` and removes private data. |
| `PLAN.md` | The plan written before any code, kept current as each unit landed. |

## Design decisions

**The core and the UI are separate layers.** `src/calculator.ts` knows nothing about React. Its tests run on plain Node in under a second. The web app imports it through the `@calc` alias in `web/vite.config.ts`, so the UI and the tests use the same code.

**Errors are values.** `evaluate(input)` returns `{ ok: true, value }` or `{ ok: false, error }`. The error is either `divide-by-zero` or `parse`, and a parse error carries the column of the bad token. The UI uses that column to draw a caret under the problem. Nothing outside the core needs a `try`/`catch`.

**The parser accepts whole expressions.** Once input can hold more than one operator, precedence decides the answer. `2+3*4` is 14, and `8-3-2` is 3. A recursive-descent parser handles precedence, left associativity, parentheses, and unary minus in about 50 lines.

**The UI state has three modes.** The calculator is always in `editing`, `result`, or `error` mode. Each mode carries only the data it needs, so a result and an error cannot both be on screen at once. After `=`, a digit starts a new expression and an operator continues from the result.

**Numbers are JavaScript doubles.** The display rounds to 12 significant digits, so `0.1+0.2` shows `0.3`. When you continue from a result, the full unrounded value is used, so `1÷3 = ×3 =` gives exactly `1`.

## Known limits

- Results of 10²¹ or more, or below 10⁻⁶, display with an exponent, such as `1e+21`. The parser does not read exponents, so pressing an operator after such a result gives a parse error.
- A result too large for a double shows `Infinity` instead of an error.
- After you continue from a result, the expression line can show a long number, such as `0.3333333333333333×3`.
- The calculator has no memory keys, percent key, or exponent key.

## How AI was used

### Tools

I used Claude Code with Claude Opus 5.5, inside the T3 Code desktop app, together with the pstack plugin's poteto-mode workflow. The main session planned the work and reviewed every change. Subagents did focused jobs:

- A web-fetch agent read the exam page.
- Opus 5.5 subagents wrote each unit of code, each in its own git worktree.
- A Claude Sonnet 5.5 subagent did the final independent review, so the reviewer was a different model from the authors.

### Workflow

1. **Plan first.** The first prompt asked for a plan, not code. The plan in `PLAN.md` splits the work into small units. Each unit names its files, the data types to write first, and how to verify it. I approved each unit before it started.
2. **One unit, one commit.** A subagent built each unit on its own branch. The main session read the diff, ran the tests again, and checked the result before it merged to `main`. The git history follows the plan in order.
3. **Prove the tests can fail.** For each unit, I broke the code on purpose and checked that the tests failed with the expected difference. Then I restored the code. Removing the divide-by-zero check failed 4 tests. Swapping `+` and `-` failed 17. Making `=` do nothing failed 10. Removing the transcript redaction failed the redaction test.
4. **Check the real app.** For the web unit, the main session drove the running app in a browser. It clicked and typed scenarios, and read the exact text on the display. It checked light mode, dark mode, and a 375-pixel phone width.

### Where the model's output was corrected

- **I changed the direction.** The plan first proposed a command-line app. I chose a web app with shadcn/ui instead, and the plan was updated before more code was written.
- **The scaffold had a hidden problem.** The shadcn generator created a nested git repository inside `web/`. If committed as-is, the main repository would hold only a pointer, and the UI would be missing from the submission. The main session found this, and I approved deleting the nested repository.
- **Review found a precision bug.** In the first version of the web UI, `1÷3 = ×3 =` showed `0.999999999999`, because the reducer continued from the rounded display text. The main session found the bug while reading the diff. It fixed the reducer, added a regression test, and checked that the test fails on the old code.
- **The raw logs were not safe to submit.** The main session measured the raw Claude Code session log before writing the exporter. The log held my email address, account IDs, and injected context. The exporter therefore keeps only a fixed list of content types and redacts the rest. I then asked for home-folder paths to become `~` as well.
- **The AI caught its own mistake.** One mutation check searched the test output for the wrong failure marker, so it proved nothing. The main session noticed, ran the check again, and recorded the real failure.

### Independent review

Before packaging, a Claude Sonnet 5.5 subagent reviewed the full diff. It ran the tests and probed the code with its own inputs. It found no bugs in the calculator logic or the UI state. It found 5 bugs in the transcript exporter and 1 edge case in the core:

- A long tool summary was cut to 100 characters before redaction, so a cut could leave part of an email address behind.
- The username match missed other letter cases and names joined to other characters, such as `name_backup`.
- Token-shaped secrets in tool output were not redacted.
- A mention of the reminder tag in normal prose deleted the rest of that message.
- A JSON line that was not an object crashed the exporter.
- Input nested about 5,000 levels deep made `evaluate` throw a stack overflow instead of returning an error.

The main session checked each finding against the code and fixed all six. Each fix has a test that fails on the old code. The fix for nesting returns the error "Expression is too long". The main session declined 3 suggestions. It did not redact my real name, because the submission is under my name. It did not add patterns for rarer ID formats, because none of them appear in these logs. It kept the rule that the exporter runs from the repository root, because outside the root it stops with an error and cannot leak anything.

### Transcript

`TRANSCRIPT.txt` holds every prompt I typed, every visible model reply, one line per tool call with the start of its output, and the full conversation of each subagent. To regenerate it from the session logs, run this command from the repository root.

```sh
npm run transcript > TRANSCRIPT.txt
```

The model's private reasoning and the context that the tools inject are left out. Email addresses and IDs are redacted, and home-folder paths appear as `~`.
