import {
  useEffect,
  useReducer,
  type ComponentProps,
  type ReactNode,
} from "react"
import { DeleteIcon } from "lucide-react"
import { format } from "@calc"

import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { cn } from "@/lib/utils"
import {
  actionForKey,
  initialState,
  preview,
  reduce,
  type Action,
  type Key,
  type State,
} from "@/calculator-state"

type KeypadKey = {
  label: ReactNode
  name: string
  action: Action
  variant: ComponentProps<typeof Button>["variant"]
}

const press = (key: Key): Action => ({ type: "press", key })
const digit = (key: Key): KeypadKey => ({
  label: key,
  name: key,
  action: press(key),
  variant: "outline",
})
const operator = (key: Key, label: string, name: string): KeypadKey => ({
  label,
  name,
  action: press(key),
  variant: "secondary",
})

const KEYPAD: KeypadKey[] = [
  {
    label: "C",
    name: "clear",
    action: { type: "clear" },
    variant: "destructive",
  },
  operator("(", "(", "open parenthesis"),
  operator(")", ")", "close parenthesis"),
  operator("/", "÷", "divided by"),
  digit("7"),
  digit("8"),
  digit("9"),
  operator("*", "×", "times"),
  digit("4"),
  digit("5"),
  digit("6"),
  operator("-", "−", "minus"),
  digit("1"),
  digit("2"),
  digit("3"),
  operator("+", "+", "plus"),
  digit("0"),
  { label: ".", name: "decimal point", action: press("."), variant: "outline" },
  {
    label: <DeleteIcon />,
    name: "backspace",
    action: { type: "backspace" },
    variant: "secondary",
  },
  {
    label: "=",
    name: "equals",
    action: { type: "equals" },
    variant: "default",
  },
]

const SYMBOLS: Record<string, string> = { "*": "×", "/": "÷", "-": "−" }
const pretty = (input: string) => input.replace(/[*/-]/g, (c) => SYMBOLS[c])

function statusText(state: State): string {
  if (state.mode === "result") return format(state.value)
  if (state.mode === "editing") return ""
  return state.error.kind === "divide-by-zero"
    ? "Cannot divide by zero"
    : state.error.message
}

function Display({ state }: { state: State }) {
  const caretAt =
    state.mode === "error" && state.error.kind === "parse"
      ? state.error.at
      : undefined
  const width = Math.max(state.input.length, (caretAt ?? -1) + 1)
  const live = preview(state)

  return (
    <div className="flex flex-col gap-1 rounded-lg bg-muted p-4 text-right">
      <div className="overflow-x-auto font-mono whitespace-pre text-muted-foreground">
        <div>{pretty(state.input).padEnd(width) || "0"}</div>
        {caretAt !== undefined && (
          <div aria-hidden="true" className="text-destructive">
            {"^".padStart(caretAt + 1).padEnd(width)}
          </div>
        )}
      </div>
      <div className="flex min-h-10 flex-col justify-end">
        {live !== undefined && (
          <p className="truncate text-2xl text-muted-foreground">{live}</p>
        )}
        <p
          role="status"
          aria-live="polite"
          className={cn(
            "truncate",
            state.mode === "error"
              ? "text-base text-destructive"
              : "text-3xl font-medium"
          )}
        >
          {statusText(state)}
        </p>
      </div>
    </div>
  )
}

export function App() {
  const [state, dispatch] = useReducer(reduce, initialState)

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.metaKey || event.ctrlKey || event.altKey) return
      const action = actionForKey(event.key)
      if (!action) return
      event.preventDefault()
      dispatch(action)
    }
    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [])

  return (
    <main className="flex min-h-svh items-center justify-center p-4">
      <Card className="w-full max-w-sm">
        <CardHeader>
          <CardTitle>Calculator</CardTitle>
          <CardDescription>
            Click the keys or type. Press <kbd>d</kbd> for dark mode.
          </CardDescription>
        </CardHeader>
        <CardContent className="gap-4">
          <Display state={state} />
          <div className="grid grid-cols-4 gap-2">
            {KEYPAD.map((key) => (
              <Button
                key={key.name}
                aria-label={key.name}
                variant={key.variant}
                size="lg"
                className="h-12"
                onClick={() => dispatch(key.action)}
              >
                {key.label}
              </Button>
            ))}
          </div>
        </CardContent>
      </Card>
    </main>
  )
}

export default App
