import { evaluate, format, type CalcError } from "@calc"

export type Key =
  | "0"
  | "1"
  | "2"
  | "3"
  | "4"
  | "5"
  | "6"
  | "7"
  | "8"
  | "9"
  | "."
  | "+"
  | "-"
  | "*"
  | "/"
  | "("
  | ")"

export type Action =
  | { type: "press"; key: Key }
  | { type: "backspace" }
  | { type: "clear" }
  | { type: "equals" }

export type State =
  | { mode: "editing"; input: string }
  | { mode: "result"; input: string; value: number }
  | { mode: "error"; input: string; error: CalcError }

export const initialState: State = { mode: "editing", input: "" }

const KEYS = new Set<string>("0123456789.+-*/()")
const OPERATORS = new Set<Key>(["+", "-", "*", "/"])

export function reduce(state: State, action: Action): State {
  switch (action.type) {
    case "press": {
      if (state.mode !== "result") {
        return { mode: "editing", input: state.input + action.key }
      }
      const start = OPERATORS.has(action.key) ? format(state.value) : ""
      return { mode: "editing", input: start + action.key }
    }
    case "backspace":
      return { mode: "editing", input: state.input.slice(0, -1) }
    case "clear":
      return initialState
    case "equals": {
      if (state.input === "") return state
      const result = evaluate(state.input)
      return result.ok
        ? { mode: "result", input: state.input, value: result.value }
        : { mode: "error", input: state.input, error: result.error }
    }
  }
}

export function preview(state: State): string | undefined {
  if (state.mode !== "editing" || state.input === "") return undefined
  const result = evaluate(state.input)
  return result.ok ? format(result.value) : undefined
}

export function actionForKey(key: string): Action | undefined {
  if (KEYS.has(key)) return { type: "press", key: key as Key }
  if (key === "Enter" || key === "=") return { type: "equals" }
  if (key === "Backspace") return { type: "backspace" }
  if (key === "Escape") return { type: "clear" }
  return undefined
}
